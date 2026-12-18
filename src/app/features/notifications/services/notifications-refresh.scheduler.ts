import type { NotificationFilter } from '../models/notification-query.model';

/**
 * Callbacks and accessors provided to the refresh scheduler to evaluate eligibility and dispatch cycles.
 */
export interface RefreshSchedulerHooks {
  isAuthorized(): boolean;
  isDestroyed(): boolean;
  getUserQueryEpoch(): number;
  getAuthContextToken(): object;
  executeCycle(cycleId: number, epoch: number, cycleAuthToken: object): Promise<void>;
}

/**
 * Manages revalidation scheduling, membership evaluation, and cycle coalescing when notification read states are confirmed.
 */
export class NotificationsRefreshScheduler {
  private _activeCycleId: number | null = null;
  private _activeCycleAuthToken: object | null = null;
  private _cycleDirty = false;
  private _nextCycleId = 0;

  /**
   * The currently active refresh cycle ID, or null if no cycle is running.
   */
  get activeCycleId(): number | null {
    return this._activeCycleId;
  }

  /**
   * Whether a follow-up revalidation cycle is queued due to concurrent confirmation.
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
   * @param hooks - Execution hooks for store and lifecycle interactions.
   */
  onMembershipConfirmed(
    requestEpoch: number,
    originalIsRead: boolean,
    confirmedIsRead: boolean,
    currentFilter: NotificationFilter,
    hooks: RefreshSchedulerHooks,
  ): void {
    if (
      hooks.isDestroyed() ||
      !hooks.isAuthorized() ||
      requestEpoch !== hooks.getUserQueryEpoch()
    ) {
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
    void this.runCycle(cycleId, requestEpoch, currentAuthToken, hooks).catch(() => undefined);
  }

  /**
   * Runs the bounded refresh cycle lifecycle, handling stale invocation guards and dirty follow-up coalescing.
   *
   * @param cycleId - Monotonic cycle identifier for this execution.
   * @param epoch - Expected user query epoch.
   * @param cycleAuthToken - Auth context token captured when cycle was dispatched.
   * @param hooks - Execution hooks for lifecycle and cycle execution.
   * @returns Resolves when the current cycle invocation completes.
   */
  private async runCycle(
    cycleId: number,
    epoch: number,
    cycleAuthToken: object,
    hooks: RefreshSchedulerHooks,
  ): Promise<void> {
    try {
      if (
        this._activeCycleId !== cycleId ||
        hooks.getUserQueryEpoch() !== epoch ||
        hooks.getAuthContextToken() !== cycleAuthToken
      ) {
        return;
      }
      await hooks.executeCycle(cycleId, epoch, cycleAuthToken);
    } finally {
      if (this._activeCycleId === cycleId) {
        this._activeCycleId = null;
        this._activeCycleAuthToken = null;
        const isSame =
          hooks.getAuthContextToken() === cycleAuthToken && hooks.getUserQueryEpoch() === epoch;
        const shouldFollowup = isSame && this._cycleDirty;
        this._cycleDirty = false;
        if (shouldFollowup && !hooks.isDestroyed() && hooks.isAuthorized()) {
          const nextCycleId = ++this._nextCycleId;
          this._activeCycleId = nextCycleId;
          this._activeCycleAuthToken = cycleAuthToken;
          void this.runCycle(nextCycleId, epoch, cycleAuthToken, hooks).catch(() => undefined);
        }
      }
    }
  }
}
