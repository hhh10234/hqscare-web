import type { NotificationsGetNotifications$Params } from '@api/fn/notifications/notifications-get-notifications';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';

/**
 * Ticket tracking state for an in-flight refresh request.
 */
export interface RefreshRequestTicket {
  readonly contextToken: object;
  readonly generation: number;
  readonly dispatchRevision: number;
  readonly userQueryEpoch: number;
  readonly cycleId: number;
  readonly targetPage: number;
}

/**
 * Outcome of attempting to begin an internal refresh request.
 */
export type BeginRefreshOutcome =
  | {
      readonly kind: 'proceed';
      readonly ticket: RefreshRequestTicket;
      readonly params: NotificationsGetNotifications$Params;
    }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

/**
 * Outcome of settling a refresh success in the store.
 */
export type SettleOutcome = 'accepted' | 'discarded' | 'unauthorized';

/**
 * Callbacks and accessors provided to the refresh cycle executor to run bounded revalidation sequences.
 */
export interface CycleExecutionHooks {
  isAuthorized(): boolean;
  isCurrentCycle(cycleId: number): boolean;
  getUserQueryEpoch(): number;
  getAuthContextToken(): object;
  beginInternalRefresh(epoch: number, cycleId: number, targetPage?: number): BeginRefreshOutcome;
  fetchNotifications(
    params: NotificationsGetNotifications$Params,
  ): Promise<PaginatedListOfNotificationDto>;
  settleRefreshSuccess(
    ticket: RefreshRequestTicket,
    page: PaginatedListOfNotificationDto,
    epoch: number,
    cycleId: number,
  ): SettleOutcome;
  settleRefreshRawError(
    ticket: RefreshRequestTicket,
    rawError: unknown,
    epoch: number,
    cycleId: number,
  ): void;
}

/**
 * Stateless executor coordinating bounded two-phase revalidation cycles (First GET + at most 1 corrective GET).
 */
export class NotificationsRefreshCycleExecutor {
  /**
   * Executes a bounded internal refresh cycle consisting of at most 1 first GET and 1 corrective GET.
   *
   * @param cycleId - Monotonic cycle identifier for this execution.
   * @param epoch - Expected user query epoch.
   * @param cycleAuthToken - Auth context token captured when cycle was dispatched.
   * @param hooks - Execution hooks for store and transport interactions.
   * @returns Resolves when the bounded cycle execution settles.
   */
  async executeCycle(
    cycleId: number,
    epoch: number,
    cycleAuthToken: object,
    hooks: CycleExecutionHooks,
  ): Promise<void> {
    let targetPage: number | undefined;

    for (let attempt = 0; attempt < 2; attempt++) {
      if (
        !hooks.isCurrentCycle(cycleId) ||
        !hooks.isAuthorized() ||
        hooks.getUserQueryEpoch() !== epoch ||
        hooks.getAuthContextToken() !== cycleAuthToken
      ) {
        return;
      }

      const begin =
        attempt === 0
          ? hooks.beginInternalRefresh(epoch, cycleId)
          : hooks.beginInternalRefresh(epoch, cycleId, targetPage);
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

      if (hooks.settleRefreshSuccess(begin.ticket, page, epoch, cycleId) !== 'accepted') {
        return;
      }

      if (attempt !== 0 || page.items.length > 0 || begin.ticket.targetPage <= 1) {
        break;
      }

      const reported = page.metadata?.totalPages;
      targetPage =
        Number.isSafeInteger(reported) && reported >= 0
          ? Math.max(1, Math.min(begin.ticket.targetPage - 1, Math.max(1, reported)))
          : 1;
    }
  }
}
