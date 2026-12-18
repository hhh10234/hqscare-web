import type { NotificationsGetNotifications$Params } from '@api/fn/notifications/notifications-get-notifications';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationFilter } from '../models/notification-query.model';
import type {
  BeginRefreshOutcome,
  RefreshRequestTicket,
  SettleOutcome,
  SettleRawErrorOutcome,
} from './notifications-load.store';

/**
 * Callbacks and accessors provided to the refresh coordinator to execute bounded revalidation cycles.
 */
export interface RefreshExecutionHooks {
  /** Checks whether the owning service/session is currently authorized. */
  isAuthorized(): boolean;
  /** Checks whether the owning service has been destroyed. */
  isDestroyed(): boolean;
  /** Returns the current active user query epoch from facade. */
  getUserQueryEpoch(): number;
  /** Returns the current auth context token object. */
  getAuthContextToken(): object;
  /** Initiates internal refresh in the load store. */
  beginInternalRefresh(epoch: number, cycleId: number, targetPage?: number): BeginRefreshOutcome;
  /** Performs the transport GET query for notifications. */
  fetchNotifications(
    params: NotificationsGetNotifications$Params,
  ): Promise<PaginatedListOfNotificationDto>;
  /** Settles successful refresh data in the load store. */
  settleRefreshSuccess(
    ticket: RefreshRequestTicket,
    page: PaginatedListOfNotificationDto,
    epoch: number,
    cycleId: number,
  ): SettleOutcome;
  /** Settles refresh transport errors in the load store. */
  settleRefreshRawError(
    ticket: RefreshRequestTicket,
    rawError: unknown,
    epoch: number,
    cycleId: number,
  ): SettleRawErrorOutcome;
}

/**
 * Coordinates bounded internal revalidation cycles and coalescing when notification read states are confirmed.
 */
export class NotificationsRefreshCoordinator {
  private _activeCycleId: number | null = null;
  private _activeCycleAuthToken: object | null = null;
  private _cycleDirty = false;
  private _nextCycleId = 0;

  /**
   * The currently active refresh cycle ID, or null if no cycle is running.
   *
   * @returns {number | null} Active cycle identifier or null.
   */
  get activeCycleId(): number | null {
    return this._activeCycleId;
  }

  /**
   * Whether a follow-up revalidation cycle is queued due to concurrent confirmation.
   *
   * @returns {boolean} True if cycle is dirty.
   */
  get isDirty(): boolean {
    return this._cycleDirty;
  }

  /**
   * Cancels any active internal refresh sequence and clears dirty follow-up flags.
   */
  cancelActiveCycle(): void {
    this._activeCycleId = null;
    this._activeCycleAuthToken = null;
    this._cycleDirty = false;
  }

  /**
   * Evaluates confirmed read membership changes and schedules or coalesces an internal refresh cycle.
   *
   * @param requestEpoch - User query epoch captured at dispatch time.
   * @param originalIsRead - Original read status before open response.
   * @param confirmedIsRead - Confirmed read status returned by server.
   * @param currentFilter - Current active notification filter.
   * @param hooks - Execution hooks for store and transport interactions.
   */
  onMembershipConfirmed(
    requestEpoch: number,
    originalIsRead: boolean,
    confirmedIsRead: boolean,
    currentFilter: NotificationFilter,
    hooks: RefreshExecutionHooks,
  ): void {
    if (hooks.isDestroyed() || !hooks.isAuthorized()) {
      return;
    }

    if (requestEpoch !== hooks.getUserQueryEpoch()) {
      return;
    }

    const isLeaving =
      (currentFilter === 'Unread' && confirmedIsRead === true && originalIsRead === false) ||
      (currentFilter === 'Read' && confirmedIsRead === false && originalIsRead === true);

    if (!isLeaving) {
      return;
    }

    const currentAuthToken = hooks.getAuthContextToken();
    if (this._activeCycleId !== null) {
      if (this._activeCycleAuthToken !== currentAuthToken) {
        this.cancelActiveCycle();
      } else {
        this._cycleDirty = true;
        return;
      }
    }

    const cycleId = ++this._nextCycleId;
    this._activeCycleId = cycleId;
    this._activeCycleAuthToken = currentAuthToken;
    void this.executeRefreshCycle(cycleId, requestEpoch, currentAuthToken, hooks).catch(
      () => undefined,
    );
  }

  /**
   * Executes a bounded internal refresh cycle consisting of at most 1 first GET and 1 corrective GET.
   *
   * @param cycleId - Monotonic cycle identifier for this execution.
   * @param epoch - Expected user query epoch.
   * @param cycleAuthToken - Auth context token captured when cycle was dispatched.
   * @param hooks - Execution hooks for store and transport interactions.
   * @returns {Promise<void>}
   */
  async executeRefreshCycle(
    cycleId: number,
    epoch: number,
    cycleAuthToken: object,
    hooks: RefreshExecutionHooks,
  ): Promise<void> {
    try {
      if (
        this._activeCycleId !== cycleId ||
        hooks.getUserQueryEpoch() !== epoch ||
        hooks.getAuthContextToken() !== cycleAuthToken
      ) {
        return;
      }

      const begin = hooks.beginInternalRefresh(epoch, cycleId);
      if (begin.kind !== 'proceed') {
        return;
      }

      let page: PaginatedListOfNotificationDto;
      try {
        page = await hooks.fetchNotifications(begin.params);
      } catch (rawError: unknown) {
        hooks.settleRefreshRawError(begin.ticket, rawError, epoch, cycleId);
        return;
      }

      const settleResult = hooks.settleRefreshSuccess(begin.ticket, page, epoch, cycleId);
      if (settleResult !== 'accepted') {
        return;
      }

      if (page.items.length === 0 && begin.ticket.targetPage > 1) {
        const reported = page.metadata?.totalPages;
        const isValidTotalPages =
          typeof reported === 'number' && Number.isSafeInteger(reported) && reported >= 0;
        const targetPage = isValidTotalPages
          ? Math.max(1, Math.min(begin.ticket.targetPage - 1, Math.max(1, reported)))
          : 1;

        if (
          this._activeCycleId === cycleId &&
          hooks.getUserQueryEpoch() === epoch &&
          hooks.getAuthContextToken() === cycleAuthToken
        ) {
          const corrBegin = hooks.beginInternalRefresh(epoch, cycleId, targetPage);
          if (corrBegin.kind === 'proceed') {
            try {
              const corrPage = await hooks.fetchNotifications(corrBegin.params);
              hooks.settleRefreshSuccess(corrBegin.ticket, corrPage, epoch, cycleId);
            } catch (corrErr: unknown) {
              hooks.settleRefreshRawError(corrBegin.ticket, corrErr, epoch, cycleId);
            }
          }
        }
      }
    } finally {
      if (this._activeCycleId === cycleId) {
        this._activeCycleId = null;
        this._activeCycleAuthToken = null;
        const isSameContext = hooks.getAuthContextToken() === cycleAuthToken;
        const isSameEpoch = hooks.getUserQueryEpoch() === epoch;
        const shouldFollowup = isSameContext && isSameEpoch && this._cycleDirty;
        this._cycleDirty = false;
        if (shouldFollowup && !hooks.isDestroyed() && hooks.isAuthorized()) {
          const nextCycleId = ++this._nextCycleId;
          this._activeCycleId = nextCycleId;
          this._activeCycleAuthToken = cycleAuthToken;
          void this.executeRefreshCycle(nextCycleId, epoch, cycleAuthToken, hooks).catch(
            () => undefined,
          );
        }
      }
    }
  }
}
