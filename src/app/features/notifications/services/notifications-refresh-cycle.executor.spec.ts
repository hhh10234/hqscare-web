import { describe, expect, it, vi } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import {
  NotificationsRefreshCycleExecutor,
  type BeginRefreshOutcome,
  type CycleExecutionHooks,
  type SettleOutcome,
} from './notifications-refresh-cycle.executor';

describe('NotificationsRefreshCycleExecutor', () => {
  const executor = new NotificationsRefreshCycleExecutor();

  /**
   * Creates a mock paginated notification list DTO conforming strictly to generated contract.
   *
   * @param count - Item count.
   * @param page - Page number.
   * @param total - Total pages.
   * @returns Mocked notification page with distinct item references.
   */
  function createSamplePage(count = 1, page = 1, total = 1): PaginatedListOfNotificationDto {
    return {
      items: Array.from({ length: count }, (_, idx) => ({
        content: 'Notification item',
        createdAt: '2026-11-10T10:00:00Z',
        eventType: 'Alert',
        id: `notif-${idx + 1}`,
        isRead: false,
        referenceRecordId: null,
        referenceRecordType: null,
      })),
      metadata: {
        hasNextPage: page < total,
        hasPreviousPage: page > 1,
        pageNumber: page,
        pageSize: 10,
        totalCount: count,
        totalPages: total,
      },
    };
  }

  /**
   * Creates a typed proceed outcome for internal refresh begin mocking.
   *
   * @param targetPage - Target page number.
   * @param gen - Generation number.
   * @returns Typed proceed outcome with matching ticket and params.
   */
  function createProceedOutcome(
    targetPage = 1,
    gen = 1,
  ): Extract<BeginRefreshOutcome, { kind: 'proceed' }> {
    return {
      kind: 'proceed',
      params: { pageNumber: targetPage, pageSize: 10 },
      ticket: {
        contextToken: {},
        cycleId: 1,
        dispatchRevision: 0,
        generation: gen,
        targetPage,
        userQueryEpoch: 1,
      },
    };
  }

  interface MockHooksConfig {
    corrError?: unknown;
    corrOutcome?: BeginRefreshOutcome;
    corrPage?: PaginatedListOfNotificationDto;
    emptyFirst?: boolean | { targetPage: number; totalPages?: number };
    fetchNotifications?: CycleExecutionHooks['fetchNotifications'];
    firstError?: unknown;
    firstOutcome?: BeginRefreshOutcome;
    firstPage?: PaginatedListOfNotificationDto;
    firstSettle?: SettleOutcome;
    state?: { authorized?: boolean; epoch?: number; isCurrent?: boolean; token?: object };
  }

  /**
   * Creates mock execution hooks and spy references for refresh testing.
   *
   * @param config - Hook and outcome configurations.
   * @returns Mock hooks and spies.
   */
  function createMockHooks(config: MockHooksConfig = {}) {
    const emptyTarget = typeof config.emptyFirst === 'object' ? config.emptyFirst.targetPage : 2;
    const emptyTotal =
      typeof config.emptyFirst === 'object' ? (config.emptyFirst.totalPages ?? 1) : 1;
    const firstOutcome =
      config.firstOutcome ?? createProceedOutcome(config.emptyFirst ? emptyTarget : 1, 1);
    const beginSpy = vi.fn().mockReturnValue(firstOutcome);
    if (config.corrOutcome) {
      beginSpy.mockReturnValueOnce(firstOutcome).mockReturnValueOnce(config.corrOutcome);
    }

    const firstPage =
      config.firstPage ??
      createSamplePage(config.emptyFirst ? 0 : 1, config.emptyFirst ? emptyTarget : 1, emptyTotal);
    const fetchSpy = vi.fn().mockResolvedValue(firstPage);
    if (config.fetchNotifications) {
      fetchSpy.mockImplementation(config.fetchNotifications);
    } else if (config.firstError) {
      fetchSpy.mockRejectedValue(config.firstError);
    } else if (config.corrError) {
      fetchSpy.mockResolvedValueOnce(firstPage).mockRejectedValueOnce(config.corrError);
    } else if (config.corrPage) {
      fetchSpy.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(config.corrPage);
    }

    const settleSuccessSpy = vi.fn().mockReturnValue(config.firstSettle ?? 'accepted');
    const settleErrorSpy = vi.fn();
    const authToken = {};
    const hooks: CycleExecutionHooks = {
      beginInternalRefresh: beginSpy,
      fetchNotifications: fetchSpy,
      getAuthContextToken: () => config.state?.token ?? authToken,
      getUserQueryEpoch: () => config.state?.epoch ?? 1,
      isAuthorized: () => config.state?.authorized ?? true,
      isCurrentCycle: () => config.state?.isCurrent ?? true,
      settleRefreshRawError: settleErrorSpy,
      settleRefreshSuccess: settleSuccessSpy,
    };
    return { hooks, fetchSpy, beginSpy, settleSuccessSpy, settleErrorSpy };
  }

  const GUARD_CASES = [
    ['pre-execution cancelled cycle', 'pre', 'cancelled', 0, 0],
    ['pre-execution unauthorized', 'pre', 'unauthorized', 0, 0],
    ['pre-execution epoch mismatch', 'pre', 'epoch', 0, 0],
    ['pre-execution auth mismatch', 'pre', 'auth', 0, 0],
    ['in-flight cycle cancelled', 'inflight', 'cancelled', 1, 1],
    ['in-flight unauthorized', 'inflight', 'unauthorized', 1, 1],
    ['in-flight epoch mismatch', 'inflight', 'epoch', 1, 1],
    ['in-flight auth token mismatch', 'inflight', 'auth', 1, 1],
  ] as const;

  it.each(GUARD_CASES)(
    'guards against stale invocation and in-flight mutation: %s',
    async (_, phase, condition, expectedBegins, expectedFetches) => {
      const cycleToken = {};
      const state = {
        authorized: condition !== 'unauthorized' || phase === 'inflight',
        epoch: condition === 'epoch' && phase === 'pre' ? 2 : 1,
        isCurrent: condition !== 'cancelled' || phase === 'inflight',
        token: condition === 'auth' && phase === 'pre' ? {} : cycleToken,
      };

      const emptyPage = createSamplePage(0, 2, 1);
      const { hooks, beginSpy, fetchSpy } = createMockHooks({
        emptyFirst: true,
        fetchNotifications: async () => {
          state.isCurrent = condition !== 'cancelled';
          state.authorized = condition !== 'unauthorized';
          state.epoch = condition === 'epoch' ? 2 : 1;
          state.token = condition === 'auth' ? {} : cycleToken;
          return emptyPage;
        },
        state,
      });

      await executor.executeCycle(1, 1, cycleToken, hooks);
      expect(beginSpy).toHaveBeenCalledTimes(expectedBegins);
      expect(fetchSpy).toHaveBeenCalledTimes(expectedFetches);
    },
  );

  const NON_PROCEED_CASES = [
    ['first begin returns discarded', 'first', 'discarded', 1, 0],
    ['first begin returns unauthorized', 'first', 'unauthorized', 1, 0],
    ['corrective begin returns discarded', 'corrective', 'discarded', 2, 1],
    ['corrective begin returns unauthorized', 'corrective', 'unauthorized', 2, 1],
  ] as const;

  it.each(NON_PROCEED_CASES)(
    'aborts without fetching when beginInternalRefresh returns non-proceed: %s',
    async (_, phase, kind, expectedBegins, expectedFetches) => {
      const { hooks, fetchSpy, beginSpy } = createMockHooks(
        phase === 'first'
          ? { firstOutcome: { kind } }
          : { corrOutcome: { kind }, emptyFirst: true },
      );
      await executor.executeCycle(1, 1, hooks.getAuthContextToken(), hooks);
      expect(beginSpy).toHaveBeenCalledTimes(expectedBegins);
      expect(fetchSpy).toHaveBeenCalledTimes(expectedFetches);
    },
  );

  const TRANSPORT_ERRORS = [
    ['first fetch rejects', new Error('First error'), false],
    ['corrective fetch rejects', new Error('Corr error'), true],
  ] as const;

  it.each(TRANSPORT_ERRORS)(
    'settles raw error and aborts on transport failure: %s',
    async (_, rawError, isCorrective) => {
      const targetOutcome = createProceedOutcome(1, isCorrective ? 2 : 1);
      const { hooks, settleErrorSpy, settleSuccessSpy } = createMockHooks(
        isCorrective
          ? { corrError: rawError, corrOutcome: targetOutcome, emptyFirst: true }
          : { firstError: rawError, firstOutcome: targetOutcome },
      );
      await executor.executeCycle(1, 1, hooks.getAuthContextToken(), hooks);
      expect(settleSuccessSpy).toHaveBeenCalledTimes(isCorrective ? 1 : 0);
      expect(settleErrorSpy).toHaveBeenCalledWith(targetOutcome.ticket, rawError, 1, 1);
      expect(settleErrorSpy.mock.calls[0][0]).toBe(targetOutcome.ticket);
    },
  );

  it.each(['discarded', 'unauthorized'] as const)(
    'aborts without corrective GET when first settlement returns %s',
    async (outcome) => {
      const { hooks, beginSpy } = createMockHooks({ emptyFirst: true, firstSettle: outcome });
      await executor.executeCycle(1, 1, hooks.getAuthContextToken(), hooks);
      expect(beginSpy).toHaveBeenCalledTimes(1);
    },
  );

  it('completes single GET when page has items on targetPage > 1', async () => {
    const { hooks, fetchSpy, beginSpy } = createMockHooks({
      firstOutcome: createProceedOutcome(2, 1),
      firstPage: createSamplePage(3, 2, 5),
    });
    await executor.executeCycle(1, 1, hooks.getAuthContextToken(), hooks);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(beginSpy).toHaveBeenCalledTimes(1);
  });

  it('executes corrective second GET when items are empty on targetPage > 1', async () => {
    const { hooks, fetchSpy, beginSpy } = createMockHooks({
      corrOutcome: createProceedOutcome(1, 2),
      corrPage: createSamplePage(3, 1, 1),
      emptyFirst: true,
    });
    await executor.executeCycle(1, 1, hooks.getAuthContextToken(), hooks);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(beginSpy).toHaveBeenCalledTimes(2);
    expect(beginSpy).toHaveBeenNthCalledWith(2, 1, 1, 1);
  });

  const NUMERIC_EDGE_CASES = [
    ['negative', -1, 1],
    ['NaN', Number.NaN, 1],
    ['non-integer', 2.5, 1],
    ['zero', 0, 1],
    ['unsafe integer', Number.MAX_SAFE_INTEGER + 1, 1],
    ['bounded upper clamp (reported < targetPage - 1)', 2, 2],
    ['valid targetPage - 1 clamp', 10, 3],
  ] as const;

  it.each(NUMERIC_EDGE_CASES)(
    'validates and clamps totalPages metadata on corrective second GET: %s',
    async (_, totalPages, expectedTargetPage) => {
      const { hooks, beginSpy, fetchSpy } = createMockHooks({
        corrOutcome: createProceedOutcome(expectedTargetPage, 2),
        emptyFirst: { targetPage: 4, totalPages },
      });
      await executor.executeCycle(1, 1, hooks.getAuthContextToken(), hooks);
      expect(beginSpy).toHaveBeenCalledTimes(2);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(beginSpy).toHaveBeenNthCalledWith(2, 1, 1, expectedTargetPage);
    },
  );

  it('propagates synchronous fault from beginInternalRefresh without catch', async () => {
    const syncError = new Error('Sync fault');
    const { hooks } = createMockHooks();
    vi.mocked(hooks.beginInternalRefresh).mockImplementation(() => {
      throw syncError;
    });
    await expect(executor.executeCycle(1, 1, hooks.getAuthContextToken(), hooks)).rejects.toBe(
      syncError,
    );
  });
});
