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
import {
  createIdleNotificationSnapshot,
  transitionToLoading,
  transitionToSuccess,
} from '../utils/notification-state.util';
import type { SettleOutcome } from './notifications-refresh-cycle.executor';

/**
 * Ticket tracking state for an in-flight notification load request.
 */
export interface LoadRequestTicket {
  readonly contextToken: object;
  readonly generation: number;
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

export type { SettleOutcome };

/**
 * Reactive load store managing notification queries, pagination, and loading states
 * for the primary successful list lifecycle of the monitoring notifications feature.
 */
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
    computation: () => createIdleNotificationSnapshot(),
  });

  private _requestGeneration = 0;
  private _isDestroyed = false;

  readonly notificationsPage: Signal<PaginatedListOfNotificationDto | null> = computed(() =>
    this.isAuthorized() ? this._snapshot().notificationsPage : null,
  );
  readonly loading: Signal<boolean> = computed(() =>
    this.isAuthorized() ? this._snapshot().loading : false,
  );
  readonly filter: Signal<NotificationFilter> = computed(() => this._snapshot().filter);
  readonly pageNumber: Signal<number> = computed(() => this._snapshot().pageNumber);
  readonly pageSize: Signal<number> = computed(() => this._snapshot().pageSize);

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
    const ticket: LoadRequestTicket = { contextToken, generation };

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
   * Settles a pending load request with successful paginated notification data.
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
    this._snapshot.set(transitionToSuccess(this._snapshot(), page));
    return 'accepted';
  }

  /**
   * Resets active loading and page state while preserving query parameters and context.
   */
  clear(): void {
    if (this._isDestroyed) {
      return;
    }
    this._requestGeneration++;
    this._snapshot.set({
      ...this._snapshot(),
      loading: false,
      notificationsPage: null,
      error: null,
    });
  }

  /**
   * Lifecycle cleanup hook marking the store as destroyed and invalidating in-flight tickets.
   */
  ngOnDestroy(): void {
    if (this._isDestroyed) {
      return;
    }
    this._isDestroyed = true;
    this._requestGeneration++;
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
