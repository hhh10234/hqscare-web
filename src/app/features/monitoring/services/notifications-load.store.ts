import { computed, inject, Injectable, linkedSignal, OnDestroy, Signal } from '@angular/core';
import type { NotificationsGetNotifications$Params } from '@api/fn/notifications/notifications-get-notifications';
import type { PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-dto';
import { AuthService } from '@core/auth/auth.service';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import type { NotificationError } from '../models/notification-error.model';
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
import type {
  BeginRefreshOutcome,
  RefreshRequestTicket,
  SettleOutcome,
} from './notifications-refresh-cycle.executor';

/**
 * Ticket tracking state for an in-flight notification load request.
 */
export interface LoadRequestTicket {
  readonly contextToken: object;
  readonly generation: number;
  readonly dispatchRevision: number;
}

/**
 * Outcome of attempting to begin a load request.
 */
export type BeginLoadOutcome =
  | {
      readonly kind: 'proceed';
      readonly ticket: LoadRequestTicket;
      readonly params: NotificationsGetNotifications$Params;
    }
  | { readonly kind: 'invalid'; readonly error: NotificationError }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

export type { BeginRefreshOutcome, RefreshRequestTicket, SettleOutcome };

/**
 * Detailed outcome of settling a load request with an error.
 */
export type SettleRawErrorOutcome =
  | { readonly kind: 'error'; readonly error: NotificationError }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

/**
 * Reactive load store managing notification queries, pagination, loading, error, read confirmation barrier,
 * and background refresh success lifecycle states for the notifications feature.
 */
@Injectable()
export class NotificationsLoadStore implements OnDestroy {
  private readonly _auth = inject(AuthService);
  private readonly _readBarrier = new NotificationReadBarrier();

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

  private readonly _refreshLoading = linkedSignal<
    { state: string; role: string | null; epoch: number },
    boolean
  >({
    source: () => this._authTuple(),
    computation: () => false,
  });

  private _requestGeneration = 0;
  private _isDestroyed = false;

  readonly notificationsPage: Signal<PaginatedListOfNotificationDto | null> = computed(() =>
    this.isAuthorized() ? this._snapshot().notificationsPage : null,
  );
  readonly loading: Signal<boolean> = computed(() =>
    this.isAuthorized() ? this._snapshot().loading : false,
  );
  readonly error: Signal<NotificationError | null> = computed(() =>
    this.isAuthorized() ? this._snapshot().error : null,
  );
  readonly filter: Signal<NotificationFilter> = computed(() => this._snapshot().filter);
  readonly pageNumber: Signal<number> = computed(() => this._snapshot().pageNumber);
  readonly pageSize: Signal<number> = computed(() => this._snapshot().pageSize);

  readonly refreshLoading: Signal<boolean> = computed(() =>
    this.isAuthorized() ? this._refreshLoading() : false,
  );

  /**
   * Initiates a load request lifecycle transition for the supplied query intent if authorized and not destroyed.
   *
   * @param intent - The notification query intent to resolve (defaults to `{ kind: 'load' }`).
   * @returns Outcome discriminant with request ticket and params, or early termination status.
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

    this._refreshLoading.set(false);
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
   * Initiates an internal refresh query without altering user pagination or resetting existing data.
   *
   * @param userQueryEpoch - User query epoch captured at cycle start.
   * @param cycleId - Refresh cycle identifier.
   * @param targetPage - Target page override or undefined to use current page number.
   * @returns Outcome discriminant with refresh ticket and query parameters.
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

    this._refreshLoading.set(true);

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
   * @returns Outcome of the settlement: accepted, discarded, or unauthorized.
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

    this._refreshLoading.set(false);

    const overlayedPage = this._readBarrier.applyOverlay(page, ticket.dispatchRevision);
    this._readBarrier.clearActiveDispatch(ticket.dispatchRevision);

    this._snapshot.set(transitionToSuccess(this._snapshot(), overlayedPage));
    return 'accepted';
  }

  /**
   * Settles an internal refresh query with successful response data and preserves current pagination.
   *
   * @param ticket - The immutable refresh ticket created during beginInternalRefresh.
   * @param page - Paginated notification payload returned by the server.
   * @param currentEpoch - Current user query epoch from facade coordinator.
   * @param activeCycleId - Active refresh cycle ID from facade coordinator.
   * @returns Settle outcome: 'accepted', 'discarded', or 'unauthorized'.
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

    this._refreshLoading.set(false);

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
   * @returns Detailed outcome of error settlement with normalized error or discarded/unauthorized kind.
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
    this._readBarrier.reset();
    this._requestGeneration++;
    this._refreshLoading.set(false);
    this._snapshot.set({
      ...this._snapshot(),
      loading: false,
      notificationsPage: null,
      error: null,
    });
  }

  /**
   * Lifecycle cleanup hook marking the store as destroyed, resetting refresh loading and invalidating in-flight tickets.
   */
  ngOnDestroy(): void {
    if (this._isDestroyed) {
      return;
    }
    this._readBarrier.reset();
    this._isDestroyed = true;
    this._requestGeneration++;
    this._refreshLoading.set(false);
  }

  /**
   * Evaluates whether the current auth session state and role are permitted to access notifications.
   *
   * @returns True if authenticated under a permitted system role; otherwise false.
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
