import { describe, expect, it, vi } from 'vitest';
import {
  NotificationsRefreshScheduler,
  type RefreshSchedulerHooks,
} from './notifications-refresh.scheduler';

/**
 * Creates a deferred execution handle for asynchronous flow coordination.
 *
 * @returns Object containing the promise and its resolve trigger.
 */
function createDeferredExecution(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {
    throw new Error('Unassigned resolve');
  };
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('NotificationsRefreshScheduler', () => {
  /**
   * Creates mock scheduler hooks and spy references for testing revalidation scheduling.
   *
   * @param overrides - Hook overrides.
   * @returns Mock hooks and spies.
   */
  function createMockSchedulerHooks(overrides: Partial<RefreshSchedulerHooks> = {}) {
    const executeSpy = overrides.executeCycle ?? vi.fn().mockResolvedValue(undefined);
    const authToken = {};
    const hooks: RefreshSchedulerHooks = {
      executeCycle: executeSpy,
      getAuthContextToken: () => authToken,
      getUserQueryEpoch: () => 1,
      isAuthorized: () => true,
      isDestroyed: () => false,
      ...overrides,
    };
    return { hooks, executeSpy, authToken };
  }

  it('initializes in clean state', () => {
    const scheduler = new NotificationsRefreshScheduler();
    expect(scheduler.activeCycleId).toBeNull();
    expect(scheduler.isDirty).toBe(false);
  });

  it('cancels active cycle and clears dirty state', () => {
    const scheduler = new NotificationsRefreshScheduler();
    const { hooks } = createMockSchedulerHooks();
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.activeCycleId).not.toBeNull();
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.isDirty).toBe(true);
    scheduler.cancelActiveCycle();
    expect(scheduler.activeCycleId).toBeNull();
    expect(scheduler.isDirty).toBe(false);
  });

  const INELIGIBLE_CASES = [
    ['destroyed', { isDestroyed: () => true }, 1, false, true, 'Unread' as const],
    ['unauthorized', { isAuthorized: () => false }, 1, false, true, 'Unread' as const],
    ['epoch mismatch', { getUserQueryEpoch: () => 2 }, 1, false, true, 'Unread' as const],
    ['filter is All', {}, 1, false, true, 'All' as const],
    ['not leaving Unread filter', {}, 1, true, true, 'Unread' as const],
    ['not leaving Read filter', {}, 1, false, false, 'Read' as const],
  ] as const;

  it.each(INELIGIBLE_CASES)(
    'ignores membership change when %s',
    (_, overrides, epoch, orig, conf, filter) => {
      const scheduler = new NotificationsRefreshScheduler();
      const { hooks, executeSpy } = createMockSchedulerHooks(overrides);
      scheduler.onMembershipConfirmed(epoch, orig, conf, filter, hooks);
      expect(scheduler.activeCycleId).toBeNull();
      expect(executeSpy).not.toHaveBeenCalled();
    },
  );

  const LEAVING_CASES = [
    ['leaves Read filter', true, false, 'Read' as const],
    ['leaves Unread filter', false, true, 'Unread' as const],
  ] as const;

  it.each(LEAVING_CASES)('dispatches cycle when item %s', async (_, orig, conf, filter) => {
    const scheduler = new NotificationsRefreshScheduler();
    const { hooks, executeSpy, authToken } = createMockSchedulerHooks();
    scheduler.onMembershipConfirmed(1, orig, conf, filter, hooks);
    expect(scheduler.activeCycleId).toBe(1);
    await vi.waitFor(() => {
      expect(executeSpy).toHaveBeenCalledWith(1, 1, authToken);
    });
  });

  it('marks cycle dirty when another confirmation occurs during active cycle with same auth', () => {
    const scheduler = new NotificationsRefreshScheduler();
    const { hooks } = createMockSchedulerHooks();
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    const initialCycleId = scheduler.activeCycleId;
    expect(initialCycleId).not.toBeNull();
    expect(scheduler.isDirty).toBe(false);
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.activeCycleId).toBe(initialCycleId);
    expect(scheduler.isDirty).toBe(true);
  });

  it('cancels active cycle when another confirmation arrives with different auth token', () => {
    const scheduler = new NotificationsRefreshScheduler();
    let token = {};
    const { hooks } = createMockSchedulerHooks({ getAuthContextToken: () => token });
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    const firstCycleId = scheduler.activeCycleId;
    expect(firstCycleId).not.toBeNull();
    token = {};
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.activeCycleId).not.toBe(firstCycleId);
  });

  const PRE_EXECUTE_CASES = [
    [
      'epoch changes',
      () => ({
        getUserQueryEpoch: vi.fn().mockReturnValueOnce(1).mockReturnValue(2),
      }),
    ],
    [
      'auth token changes',
      () => ({
        getAuthContextToken: vi.fn().mockReturnValueOnce({}).mockReturnValue({}),
      }),
    ],
  ] as const;

  it.each(PRE_EXECUTE_CASES)(
    'aborts execution when %s before runCycle executes',
    (_, hookFactory) => {
      const scheduler = new NotificationsRefreshScheduler();
      const { hooks, executeSpy } = createMockSchedulerHooks(hookFactory());
      scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
      expect(scheduler.activeCycleId).toBeNull();
      expect(executeSpy).not.toHaveBeenCalled();
    },
  );

  it('executes follow-up cycle when cycle was marked dirty during execution', async () => {
    const scheduler = new NotificationsRefreshScheduler();
    const { hooks, executeSpy } = createMockSchedulerHooks();
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.isDirty).toBe(true);
    await vi.waitFor(() => {
      expect(executeSpy).toHaveBeenCalledTimes(2);
    });
    expect(scheduler.activeCycleId).toBeNull();
    expect(scheduler.isDirty).toBe(false);
  });

  const SUPPRESSION_CASES = [
    [
      'epoch mismatch',
      (ctx: { epoch: number }) => {
        ctx.epoch = 2;
      },
    ],
    [
      'auth token mismatch',
      (ctx: { token: object }) => {
        ctx.token = {};
      },
    ],
    [
      'destroyed',
      (ctx: { destroyed: boolean }) => {
        ctx.destroyed = true;
      },
    ],
    [
      'unauthorized',
      (ctx: { authorized: boolean }) => {
        ctx.authorized = false;
      },
    ],
  ] as const;

  it.each(SUPPRESSION_CASES)('suppresses follow-up when %s at completion', async (_, mutator) => {
    const scheduler = new NotificationsRefreshScheduler();
    const ctx = {
      authorized: true,
      destroyed: false,
      epoch: 1,
      token: {},
    };
    const executionDeferred = createDeferredExecution();
    const executeSpy = vi.fn().mockReturnValue(executionDeferred.promise);
    const { hooks } = createMockSchedulerHooks({
      executeCycle: executeSpy,
      getAuthContextToken: () => ctx.token,
      getUserQueryEpoch: () => ctx.epoch,
      isAuthorized: () => ctx.authorized,
      isDestroyed: () => ctx.destroyed,
    });

    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.activeCycleId).toBe(1);
    expect(scheduler.isDirty).toBe(false);

    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.activeCycleId).toBe(1);
    expect(scheduler.isDirty).toBe(true);

    mutator(ctx);
    executionDeferred.resolve();

    await vi.waitFor(() => {
      expect(scheduler.activeCycleId).toBeNull();
    });
    expect(executeSpy).toHaveBeenCalledTimes(1);
    expect(scheduler.isDirty).toBe(false);
  });

  it('preserves newer active cycle when old cycle finally settles after auth transition', async () => {
    const scheduler = new NotificationsRefreshScheduler();
    const cycle1Deferred = createDeferredExecution();
    const cycle2Deferred = createDeferredExecution();
    const executeSpy = vi
      .fn()
      .mockReturnValueOnce(cycle1Deferred.promise)
      .mockReturnValueOnce(cycle2Deferred.promise);

    let currentToken = {};
    const { hooks } = createMockSchedulerHooks({
      executeCycle: executeSpy,
      getAuthContextToken: () => currentToken,
    });

    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.activeCycleId).toBe(1);

    currentToken = {};
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(scheduler.activeCycleId).toBe(2);

    cycle1Deferred.resolve();
    await cycle1Deferred.promise;
    expect(scheduler.activeCycleId).toBe(2);

    cycle2Deferred.resolve();
    await vi.waitFor(() => {
      expect(scheduler.activeCycleId).toBeNull();
    });
  });

  it('catches and handles unhandled rejection in executeCycle', async () => {
    const scheduler = new NotificationsRefreshScheduler();
    const { hooks } = createMockSchedulerHooks({
      executeCycle: vi.fn().mockRejectedValue(new Error('Unexpected cycle error')),
    });
    scheduler.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    await vi.waitFor(() => {
      expect(scheduler.activeCycleId).toBeNull();
    });
  });
});
