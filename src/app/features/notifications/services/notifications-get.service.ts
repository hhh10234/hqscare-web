import { inject, Injectable, linkedSignal, OnDestroy, Signal } from '@angular/core';
import { Api } from '@api/api';
import { notificationsGetNotifications } from '@api/fn/notifications/notifications-get-notifications';
import { notificationsOpenNotification } from '@api/fn/notifications/notifications-open-notification';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { AuthService } from '@core/auth/auth.service';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationQueryIntent } from '../models/notification-intent.model';
import type { DetailState, NotificationOpenTarget } from '../models/notification-open.model';
import type { NotificationFilter } from '../models/notification-query.model';
import { normalizeNotificationError } from '../utils/notification-error.util';
import type { ResolvedSafeBranch } from '../utils/notification-safe-branch.util';
import { MonitoringDevSampleService } from '@core/monitoring/services/monitoring-dev-sample.service';
import { NotificationsLoadStore } from './notifications-load.store';
import { NotificationsOpenStore, type OpenNotificationOutcome } from './notifications-open.store';
import { NotificationsRefreshCoordinator } from './notifications-refresh.coordinator';

/**
 * Result outcome of executing loadNotifications.
 */
export type LoadNotificationsOutcome =
  | { readonly kind: 'success'; readonly page: PaginatedListOfNotificationDto }
  | { readonly kind: 'invalid'; readonly error: NotificationError }
  | { readonly kind: 'error'; readonly error: NotificationError }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

export type { OpenNotificationOutcome };

/**
 * Component-scoped adapter service coordinating notification queries and detail selection,
 * forwarding reactive store selectors, owning transport, and delegating lifecycle operations.
 */
@Injectable()
export class NotificationsGetService implements OnDestroy {
  private readonly _store = inject(NotificationsLoadStore);
  private readonly _openStore = inject(NotificationsOpenStore);
  private readonly _api = inject(Api);
  private readonly _auth = inject(AuthService);
  private readonly _devSample = inject(MonitoringDevSampleService, { optional: true });

  private readonly _authContextToken = linkedSignal({
    source: () => ({
      state: this._auth.sessionState(),
      role: this._auth.role(),
      epoch: this._auth.sessionEpoch(),
    }),
    computation: () => ({}),
  });

  private _userQueryEpoch = 0;
  private _isDestroyed = false;
  private readonly _refreshCoordinator = new NotificationsRefreshCoordinator();

  readonly notificationsPage: Signal<PaginatedListOfNotificationDto | null> =
    this._store.notificationsPage;
  readonly loading: Signal<boolean> = this._store.loading;
  readonly error: Signal<NotificationError | null> = this._store.error;
  readonly filter: Signal<NotificationFilter> = this._store.filter;
  readonly pageNumber: Signal<number> = this._store.pageNumber;
  readonly pageSize: Signal<number> = this._store.pageSize;

  readonly refreshLoading: Signal<boolean> = this._store.refreshLoading;
  readonly refreshError: Signal<NotificationError | null> = this._store.refreshError;

  readonly selectedId: Signal<string | null> = this._openStore.selectedId;
  readonly detailState: Signal<DetailState> = this._openStore.detailState;
  readonly safeDetail: Signal<ResolvedSafeBranch | null> = this._openStore.safeDetail;
  readonly openError: Signal<NotificationError | null> = this._openStore.openError;
  readonly openLoading: Signal<boolean> = this._openStore.openLoading;

  /**
   * Resets active loading, page, error, and detail selection state by delegating to stores.
   */
  clear(): void {
    if (this._isDestroyed) {
      return;
    }
    this._userQueryEpoch++;
    this._refreshCoordinator.cancelActiveCycle();
    this._openStore.clearSelection();
    this._store.clear();
  }

  /**
   * Cleans up pending requests, cancels active cycles, and marks the service and stores as destroyed.
   */
  ngOnDestroy(): void {
    if (this._isDestroyed) {
      return;
    }
    this._isDestroyed = true;
    this._refreshCoordinator.cancelActiveCycle();
    this._openStore.ngOnDestroy();
    this._store.ngOnDestroy();
  }

  /**
   * Initiates a notification load request for the supplied query intent, queries the backend API,
   * and settles the result into the load store.
   *
   * @param intent - The notification query intent to execute (defaults to `{ kind: 'load' }`).
   * @returns {Promise<LoadNotificationsOutcome>} Outcome discriminant with page data or error status.
   */
  async loadNotifications(
    intent: NotificationQueryIntent = { kind: 'load' },
  ): Promise<LoadNotificationsOutcome> {
    const begin = this._store.beginLoad(intent);
    if (begin.kind !== 'proceed') {
      return begin;
    }

    this._userQueryEpoch++;
    this._refreshCoordinator.cancelActiveCycle();
    this._openStore.clearSelection();

    let page: PaginatedListOfNotificationDto;
    try {
      page = await this._api.invoke(notificationsGetNotifications, begin.params);
    } catch (err: unknown) {
      return this._store.settleRawError(begin.ticket, err, (raw) =>
        normalizeNotificationError(raw),
      );
    }

    const outcome = this._store.settleSuccess(begin.ticket, page);
    if (outcome === 'accepted') {
      return { kind: 'success', page };
    }
    return { kind: outcome };
  }

  /**
   * Dispatches or shares an in-flight open notification request, returning directly the shared Promise.
   *
   * @param target - Open target descriptor containing the notification ID and reference metadata.
   * @returns {Promise<OpenNotificationOutcome>} Promise resolving to the exact outcome.
   */
  openNotification(target: NotificationOpenTarget): Promise<OpenNotificationOutcome> {
    return this._openStore.open(
      target,
      this._userQueryEpoch,
      (targetCopy) => this._api.invoke(notificationsOpenNotification, { id: targetCopy.id }),
      (id, isRead) => this._store.confirmItemRead(id, isRead),
      (requestEpoch, originalIsRead, confirmedIsRead) =>
        this._onMembershipConfirmed(requestEpoch, originalIsRead, confirmedIsRead),
    );
  }

  /**
   * Clears the current notification detail selection by delegating to the open store.
   * Does not modify user query epoch, active refresh cycles, or notification list state.
   */
  closeSelection(): void {
    this._openStore.clearSelection();
  }

  /**
   * Coordinates bounded internal revalidation when a notification read status change is confirmed.
   *
   * @param requestEpoch - User query epoch captured at dispatch time.
   * @param originalIsRead - Original read status before open response.
   * @param confirmedIsRead - Confirmed read status returned by server.
   */
  private _onMembershipConfirmed(
    requestEpoch: number,
    originalIsRead: boolean,
    confirmedIsRead: boolean,
  ): void {
    this._refreshCoordinator.onMembershipConfirmed(
      requestEpoch,
      originalIsRead,
      confirmedIsRead,
      this._store.filter(),
      {
        isAuthorized: () => this.isAuthorized(),
        isDestroyed: () => this._isDestroyed,
        getUserQueryEpoch: () => this._userQueryEpoch,
        getAuthContextToken: () => this._authContextToken(),
        beginInternalRefresh: (epoch, cycleId, targetPage) =>
          this._store.beginInternalRefresh(epoch, cycleId, targetPage),
        fetchNotifications: (params) => this._api.invoke(notificationsGetNotifications, params),
        settleRefreshSuccess: (ticket, page, epoch, cycleId) =>
          this._store.settleRefreshSuccess(ticket, page, epoch, cycleId),
        settleRefreshRawError: (ticket, rawError, epoch, cycleId) =>
          this._store.settleRefreshRawError(
            ticket,
            rawError,
            normalizeNotificationError,
            epoch,
            cycleId,
          ),
      },
    );
  }

  /**
   * Determines whether the current auth session state and role are permitted to query notifications.
   *
   * @returns {boolean} True if authenticated under a permitted system role; otherwise false.
   */
  private isAuthorized(): boolean {
    if (this._devSample?.isSampleModeActive()) {
      return false;
    }
    const state = this._auth.sessionState();
    const role = this._auth.role();
    return (
      state === 'authenticated' && role !== null && SYSTEM_ROLES.some((allowed) => allowed === role)
    );
  }
}
