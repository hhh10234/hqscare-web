import { computed, inject, Injectable, linkedSignal, OnDestroy, Signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import type { NotificationsGetNotifications$Params } from '@api/fn/notifications/notifications-get-notifications';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationQueryIntent } from '../models/notification-intent.model';
import type { NotificationFilter } from '../models/notification-query.model';
import type { NotificationStateSnapshot } from '../models/notification-state.model';
import { resolveNotificationQueryIntent } from '../utils/notification-intent.util';
import { buildNotificationsQueryParams } from '../utils/notification-query.util';
import {
  createIdleNotificationSnapshot,
  transitionToError,
  transitionToLoading,
  transitionToSuccess,
} from '../utils/notification-state.util';
import { NotificationReadBarrier } from './notification-read-barrier';

export interface LoadRequestTicket {
  readonly contextToken: object;
  readonly generation: number;
  readonly dispatchRevision: number;
}

export interface RefreshRequestTicket {
  readonly contextToken: object;
  readonly generation: number;
  readonly dispatchRevision: number;
  readonly userQueryEpoch: number;
  readonly cycleId: number;
  readonly targetPage: number;
}

export type BeginLoadOutcome =
  | {
      readonly kind: 'proceed';
      readonly ticket: LoadRequestTicket;
      readonly params: NotificationsGetNotifications$Params;
    }
  | { readonly kind: 'invalid'; readonly error: NotificationError }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

export type BeginRefreshOutcome =
  | {
      readonly kind: 'proceed';
      readonly ticket: RefreshRequestTicket;
      readonly params: NotificationsGetNotifications$Params;
    }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

export type SettleOutcome = 'accepted' | 'discarded' | 'unauthorized';

export type SettleRawErrorOutcome =
  | { readonly kind: 'error'; readonly error: NotificationError }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

interface RefreshState {
  readonly loading: boolean;
  readonly error: NotificationError | null;
}

@Injectable()
export class NotificationsLoadStore implements OnDestroy {
  private readonly _auth = inject(AuthService);

  private readonly _authTuple = computed(() => ({
    state: this._auth.sessionState(),
    role: this._auth.role(),
    epoch: this._auth.sessionEpoch(),
  }));

  private readonly _snapshot = linkedSignal<
    { state: string; role: string | null; epoch: number },
    NotificationStateSnapshot
  >({
    source: () => this._authTuple(),
    computation: () => {
      this._readBarrier.reset();
      return createIdleNotificationSnapshot();
    },
  });

  private readonly _refreshState = linkedSignal<
    { state: string; role: string | null; epoch: number },
    RefreshState
  >({
    source: () => this._authTuple(),
    computation: () => ({ loading: false, error: null }),
  });

  private _requestGeneration = 0;
  private _isDestroyed = false;
  private readonly _readBarrier = new NotificationReadBarrier();

  readonly notificationsPage: Signal<PaginatedListOfNotificationDto | null> = computed(() => {
    const page = this._snapshot().notificationsPage;
    return this.isAuthorized() ? page : null;
  });
  readonly loading: Signal<boolean> = computed(() => {
    const loading = this._snapshot().loading;
    return this.isAuthorized() ? loading : false;
  });
  readonly error: Signal<NotificationError | null> = computed(() => {
    const error = this._snapshot().error;
    return this.isAuthorized() ? error : null;
  });
  readonly filter: Signal<NotificationFilter> = computed(() => this._snapshot().filter);
  readonly pageNumber: Signal<number> = computed(() => this._snapshot().pageNumber);
  readonly pageSize: Signal<number> = computed(() => this._snapshot().pageSize);

  readonly refreshLoading: Signal<boolean> = computed(() => {
    const refreshState = this._refreshState();
    return this.isAuthorized() ? refreshState.loading : false;
  });
  readonly refreshError: Signal<NotificationError | null> = computed(() => {
    const refreshState = this._refreshState();
    return this.isAuthorized() ? refreshState.error : null;
  });

  /**
   * Initiates a load request lifecycle transition for the supplied query intent if authorized and not destroyed.
   *
   * @param intent - The notification query intent to resolve (defaults to `{ kind: 'load' }`).
   * @returns {BeginLoadOutcome} Outcome discriminant with request ticket and params, or early termination status.
   */
  beginLoad(intent: NotificationQueryIntent = { kind: 'load' }): BeginLoadOutcome {
    if (this._isDestroyed) {
      return { kind: 'discarded' };
    }
    if (!this.isAuthorized()) {
      return { kind: 'unauthorized' };
    }

    const intentResult = resolveNotificationQueryIntent(this._snapshot(), intent);
    if (!intentResult.valid) {
      return { kind: 'invalid', error: intentResult.error };
    }

    const generation = ++this._requestGeneration;
    const contextToken = this._snapshot().contextToken;
    const dispatchRevision = this._readBarrier.confirmationRevision;
    const ticket: LoadRequestTicket = { contextToken, generation, dispatchRevision };

    this._refreshState.set({ loading: false, error: null });
    this._readBarrier.beginDispatch(dispatchRevision);

    this._snapshot.set(
      transitionToLoading(
        this._snapshot(),
        intentResult.filter,
        intentResult.pageNumber,
        intentResult.pageSize,
      ),
    );

    return { kind: 'proceed', ticket, params: intentResult.params };
  }

  /**
   * Initiates a background internal refresh request lifecycle transition without resetting notificationsPage.
   *
   * @param userQueryEpoch - User query epoch active when refresh was scheduled.
   * @param cycleId - Monotonic cycle identifier for this refresh sequence.
   * @param targetPage - Optional target page for corrective re-request.
   * @returns {BeginRefreshOutcome} Proceed outcome with refresh ticket and params, or discarded/unauthorized.
   */
  beginInternalRefresh(
    userQueryEpoch: number,
    cycleId: number,
    targetPage?: number,
  ): BeginRefreshOutcome {
    if (this._isDestroyed) {
      return { kind: 'discarded' };
    }
    if (!this.isAuthorized()) {
      return { kind: 'unauthorized' };
    }

    const snapshot = this._snapshot();
    const effectivePage = targetPage !== undefined ? targetPage : snapshot.pageNumber;
    const params = buildNotificationsQueryParams(snapshot.filter, effectivePage, snapshot.pageSize);
    if (params === null) {
      return { kind: 'discarded' };
    }

    this._refreshState.set({ loading: true, error: null });

    const contextToken = snapshot.contextToken;
    const generation = ++this._requestGeneration;
    const dispatchRevision = this._readBarrier.confirmationRevision;

    this._readBarrier.beginDispatch(dispatchRevision);

    const ticket: RefreshRequestTicket = {
      contextToken,
      generation,
      dispatchRevision,
      userQueryEpoch,
      cycleId,
      targetPage: effectivePage,
    };

    return { kind: 'proceed', ticket, params };
  }

  /**
   * Settles a pending load request with successful paginated notification data, applying confirmed reads overlay.
   *
   * @param ticket - The immutable load ticket created during beginLoad.
   * @param page - The paginated notification list DTO received from the backend.
   * @returns {SettleOutcome} Outcome of the settlement: accepted, discarded, or unauthorized.
   */
  settleSuccess(ticket: LoadRequestTicket, page: PaginatedListOfNotificationDto): SettleOutcome {
    if (
      this._isDestroyed ||
      this._snapshot().contextToken !== ticket.contextToken ||
      this._requestGeneration !== ticket.generation
    ) {
      return 'discarded';
    }
    if (!this.isAuthorized()) {
      return 'unauthorized';
    }

    const overlayedPage = this._readBarrier.applyOverlay(page, ticket.dispatchRevision);
    this._readBarrier.clearActiveDispatch(ticket.dispatchRevision);

    this._snapshot.set(transitionToSuccess(this._snapshot(), overlayedPage));
    return 'accepted';
  }

  /**
   * Settles a pending internal refresh request with successful paginated notification data.
   *
   * @param ticket - The immutable refresh ticket created during beginInternalRefresh.
   * @param page - The paginated notification list DTO received from the backend.
   * @param currentEpoch - Current user query epoch from facade coordinator.
   * @param activeCycleId - Active refresh cycle ID from facade coordinator.
   * @returns {SettleOutcome} Outcome of the refresh settlement.
   */
  settleRefreshSuccess(
    ticket: RefreshRequestTicket,
    page: PaginatedListOfNotificationDto,
    currentEpoch: number,
    activeCycleId: number | null,
  ): SettleOutcome {
    if (
      this._isDestroyed ||
      this._snapshot().contextToken !== ticket.contextToken ||
      this._requestGeneration !== ticket.generation ||
      ticket.userQueryEpoch !== currentEpoch ||
      ticket.cycleId !== activeCycleId
    ) {
      return 'discarded';
    }
    if (!this.isAuthorized()) {
      return 'unauthorized';
    }

    this._refreshState.set({ loading: false, error: null });

    const overlayedPage = this._readBarrier.applyOverlay(page, ticket.dispatchRevision);
    this._readBarrier.clearActiveDispatch(ticket.dispatchRevision);

    const currentSnapshot = this._snapshot();
    this._snapshot.set({
      ...currentSnapshot,
      pageNumber: ticket.targetPage,
      notificationsPage: overlayedPage,
      loading: false,
      error: null,
    });

    return 'accepted';
  }

  /**
   * Settles a pending load request with an error after running guarded normalization.
   *
   * @param ticket - The immutable load ticket created during beginLoad.
   * @param rawError - The unknown raw error payload from the transport layer.
   * @param normalize - Pure synchronous callback normalizing the raw error into a domain error.
   * @returns {SettleRawErrorOutcome} Detailed outcome of error settlement with normalized error or discarded/unauthorized kind.
   */
  settleRawError(
    ticket: LoadRequestTicket,
    rawError: unknown,
    normalize: (raw: unknown) => NotificationError,
  ): SettleRawErrorOutcome {
    if (
      this._isDestroyed ||
      this._snapshot().contextToken !== ticket.contextToken ||
      this._requestGeneration !== ticket.generation
    ) {
      return { kind: 'discarded' };
    }
    if (!this.isAuthorized()) {
      return { kind: 'unauthorized' };
    }

    this._readBarrier.clearActiveDispatch(ticket.dispatchRevision);

    const error = normalize(rawError);
    if (error.kind === 'discarded') {
      this._snapshot.set({
        ...this._snapshot(),
        loading: false,
        notificationsPage: null,
        error: null,
      });
      return { kind: 'discarded' };
    }

    this._snapshot.set(transitionToError(this._snapshot(), error));
    return { kind: 'error', error };
  }

  /**
   * Settles a pending internal refresh request with an error after running guarded normalization.
   *
   * @param ticket - The immutable refresh ticket created during beginInternalRefresh.
   * @param rawError - The unknown raw error payload from the transport layer.
   * @param normalize - Pure synchronous callback normalizing the raw error into a domain error.
   * @param currentEpoch - Current user query epoch from facade coordinator.
   * @param activeCycleId - Active refresh cycle ID from facade coordinator.
   * @returns {SettleRawErrorOutcome} Detailed outcome of refresh error settlement.
   */
  settleRefreshRawError(
    ticket: RefreshRequestTicket,
    rawError: unknown,
    normalize: (raw: unknown) => NotificationError,
    currentEpoch: number,
    activeCycleId: number | null,
  ): SettleRawErrorOutcome {
    if (
      this._isDestroyed ||
      this._snapshot().contextToken !== ticket.contextToken ||
      this._requestGeneration !== ticket.generation ||
      ticket.userQueryEpoch !== currentEpoch ||
      ticket.cycleId !== activeCycleId
    ) {
      return { kind: 'discarded' };
    }
    if (!this.isAuthorized()) {
      return { kind: 'unauthorized' };
    }

    this._readBarrier.clearActiveDispatch(ticket.dispatchRevision);

    const error = normalize(rawError);
    if (error.kind === 'discarded') {
      this._refreshState.set({ loading: false, error: null });
      return { kind: 'discarded' };
    }

    this._refreshState.set({ loading: false, error });
    return { kind: 'error', error };
  }

  /**
   * Confirms a read acknowledgement for a specific notification ID, immutably updating snapshot items if present.
   *
   * @param notificationId - Unique identifier of the confirmed notification.
   * @param isRead - Read status confirmed by the server response.
   */
  confirmItemRead(notificationId: string, isRead: boolean): void {
    if (this._isDestroyed || !this.isAuthorized()) {
      return;
    }

    const currentSnapshot = this._snapshot();

    this._readBarrier.recordConfirmation(notificationId, isRead);

    const currentPage = currentSnapshot.notificationsPage;
    if (!currentPage || !currentPage.items || currentPage.items.length === 0) {
      this._readBarrier.prune();
      return;
    }

    const itemIndex = currentPage.items.findIndex((item) => item.id === notificationId);
    if (itemIndex === -1 || currentPage.items[itemIndex].isRead === isRead) {
      this._readBarrier.prune();
      return;
    }

    const updatedItems = [...currentPage.items];
    updatedItems[itemIndex] = { ...updatedItems[itemIndex], isRead };
    const updatedPage: PaginatedListOfNotificationDto = {
      ...currentPage,
      items: updatedItems,
    };

    this._snapshot.set({
      ...currentSnapshot,
      notificationsPage: updatedPage,
    });

    this._readBarrier.prune();
  }

  /**
   * Resets active loading, page, and error state while preserving query parameters and context.
   */
  clear(): void {
    if (this._isDestroyed) {
      return;
    }
    const currentSnapshot = this._snapshot();
    this._requestGeneration++;
    this._readBarrier.reset();
    this._refreshState.set({ loading: false, error: null });
    this._snapshot.set({
      ...currentSnapshot,
      loading: false,
      notificationsPage: null,
      error: null,
    });
  }

  ngOnDestroy(): void {
    if (this._isDestroyed) {
      return;
    }
    this._isDestroyed = true;
    this._requestGeneration++;
    this._readBarrier.reset();
    this._refreshState.set({ loading: false, error: null });
  }

  /**
   * Evaluates whether the current auth session state and role are permitted to access notifications.
   *
   * @returns {boolean} True if authenticated under a permitted system role; otherwise false.
   */
  private isAuthorized(): boolean {
    const tuple = this._authTuple();
    const role = tuple.role;
    return (
      tuple.state === 'authenticated' &&
      role !== null &&
      SYSTEM_ROLES.some((allowed) => allowed === role)
    );
  }
}
