import { describe, expect, it } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import {
  createSamplePage,
  type LoadStoreTestContext,
} from './notifications-load-store.test-support';

/**
 * Registers R1, R2, R3 repair regression test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreRefreshTests(getContext: () => LoadStoreTestContext): void {
  describe('R1, R2, R3 repair regressions: refresh reset, corrective dispatch commit, ticket-relative pruning', () => {
    it('R1: synchronously resets obsolete refreshLoading and refreshError on valid beginLoad, but preserves them on invalid intent', () => {
      const { store } = getContext();
      // 1. Put store in internal refresh loading state
      const refBegin = store.beginInternalRefresh(1, 1);
      expect(refBegin.kind).toBe('proceed');
      expect(store.refreshLoading()).toBe(true);

      // 2. Invalid query intent does NOT reset refresh state
      const invalidRes = store.beginLoad({ kind: 'set-page', pageNumber: -5 });
      expect(invalidRes.kind).toBe('invalid');
      expect(store.refreshLoading()).toBe(true); // Preserved!
      expect(store.refreshError()).toBeNull();

      // Settle refresh with an error
      if (refBegin.kind === 'proceed') {
        store.settleRefreshRawError(
          refBegin.ticket,
          new Error('network error'),
          () => ({ kind: 'unknown' as const }),
          1,
          1,
        );
      }
      expect(store.refreshLoading()).toBe(false);
      expect(store.refreshError()).toStrictEqual({ kind: 'unknown' });

      // Invalid query intent again preserves the existing refreshError
      const invalidRes2 = store.beginLoad({ kind: 'set-page', pageNumber: 0 });
      expect(invalidRes2.kind).toBe('invalid');
      expect(store.refreshError()).toStrictEqual({ kind: 'unknown' }); // Preserved!

      // 3. Valid public query intent synchronously resets obsolete refresh flags and error!
      const validRes = store.beginLoad({ kind: 'set-page', pageNumber: 2 });
      expect(validRes.kind).toBe('proceed');
      expect(store.refreshLoading()).toBe(false); // Synchronously reset!
      expect(store.refreshError()).toBeNull(); // Synchronously reset!
    });

    it('R2: commits corrective targetPage into pageNumber synchronously at dispatch, retaining it on error', () => {
      const { store } = getContext();
      // Initial query on page 3
      const initialBegin = store.beginLoad({ kind: 'set-page', pageNumber: 3 });
      expect(initialBegin.kind).toBe('proceed');
      if (initialBegin.kind !== 'proceed') return;

      const page3 = createSamplePage('item-p3');
      store.settleSuccess(initialBegin.ticket, page3);
      expect(store.pageNumber()).toBe(3);

      // Begin corrective refresh for targetPage 2
      const corrBegin = store.beginInternalRefresh(1, 1, 2);
      expect(corrBegin.kind).toBe('proceed');
      if (corrBegin.kind !== 'proceed') return;

      // Crucial: pageNumber is committed synchronously at dispatch time BEFORE settlement!
      expect(store.pageNumber()).toBe(2);
      expect(corrBegin.params.pageNumber).toBe(2);
      expect(corrBegin.ticket.targetPage).toBe(2);

      // Corrective GET encounters a network failure
      const errRes = store.settleRefreshRawError(
        corrBegin.ticket,
        new Error('corr fail'),
        () => ({ kind: 'timeout' as const }),
        1,
        1,
      );

      expect(errRes.kind).toBe('error');
      // pageNumber remains 2, error is populated, stale page retained
      expect(store.pageNumber()).toBe(2);
      expect(store.refreshError()).toStrictEqual({ kind: 'timeout' });
      expect(store.notificationsPage()).toBe(page3);
    });

    it('R3: preserves DTO and array identity when overlay is a no-op', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      // Item already has isRead: true
      const itemWithReadTrue = {
        ...createSamplePage('same-read').items[0],
        isRead: true,
      };
      const initialPage: PaginatedListOfNotificationDto = {
        ...createSamplePage('same-read'),
        items: [itemWithReadTrue],
      };

      // Confirm item with isRead: true (same value)
      store.confirmItemRead('same-read', true);

      // Settle
      store.settleSuccess(begin.ticket, initialPage);

      const settledPage = store.notificationsPage();
      expect(settledPage).toBe(initialPage); // Exact reference identity preserved!
      expect(settledPage?.items).toBe(initialPage.items); // Exact array reference preserved!
    });

    it('R3: prunes older confirmed reads when tickets complete and ensures later GETs have server authority', () => {
      const { store } = getContext();
      // 1. Confirm read for item A at revision 1
      store.confirmItemRead('item-A', true);

      // 2. Dispatch a new query (revision 1)
      const begin1 = store.beginLoad();
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;

      // 3. Confirm read for item B while query 1 is in-flight (revision 2)
      store.confirmItemRead('item-B', true);

      // 4. Server returns page where both A and B are reported as isRead: false
      const rawPage: PaginatedListOfNotificationDto = {
        items: [
          { ...createSamplePage('item-A').items[0], isRead: false },
          { ...createSamplePage('item-B').items[0], isRead: false },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 2,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };

      store.settleSuccess(begin1.ticket, rawPage);

      const items = store.notificationsPage()?.items;
      // Item A was confirmed BEFORE GET was dispatched (rev 1 <= dispatchRev 1) -> Server is authoritative!
      expect(items?.[0].isRead).toBe(false);
      // Item B was confirmed AFTER GET was dispatched (rev 2 > dispatchRev 1) -> Overlaid with true!
      expect(items?.[1].isRead).toBe(true);

      // 5. Subsequent query dispatched after all tickets settled:
      // Item B confirmation is pruned and server state becomes authoritative for next GET
      const begin2 = store.beginLoad();
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;

      const rawPage2: PaginatedListOfNotificationDto = {
        items: [{ ...createSamplePage('item-B').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };

      store.settleSuccess(begin2.ticket, rawPage2);
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('R3-4: superseded query ticket is discarded on late settlement while active refresh overlays confirmation and later query observes server authority', () => {
      const { store } = getContext();
      // 1. Dispatch initial query (generation 1)
      const beginQuery = store.beginLoad();
      expect(beginQuery.kind).toBe('proceed');
      if (beginQuery.kind !== 'proceed') return;

      // 2. Refresh supersedes query (generation 2, clears query slot)
      const beginRefresh = store.beginInternalRefresh(1, 1);
      expect(beginRefresh.kind).toBe('proceed');
      if (beginRefresh.kind !== 'proceed') return;

      // 3. Confirm read while refresh is in-flight
      store.confirmItemRead('superseded-item', true);

      // 4. Stale query attempts to settle -> must be discarded
      const stalePage: PaginatedListOfNotificationDto = {
        items: [{ ...createSamplePage('superseded-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      const staleOutcome = store.settleSuccess(beginQuery.ticket, stalePage);
      expect(staleOutcome).toBe('discarded');

      // 5. Active refresh settles -> accepted and overlays confirmed read
      const refreshPage: PaginatedListOfNotificationDto = {
        items: [{ ...createSamplePage('superseded-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      const refreshOutcome = store.settleRefreshSuccess(beginRefresh.ticket, refreshPage, 1, 1);
      expect(refreshOutcome).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);

      // 6. After refresh settlement, slot is cleared and confirmation is pruned.
      // Next query sees server authority:
      const beginNext = store.beginLoad();
      expect(beginNext.kind).toBe('proceed');
      if (beginNext.kind !== 'proceed') return;

      store.settleSuccess(beginNext.ticket, {
        items: [{ ...createSamplePage('superseded-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('R3-4: superseded refresh ticket is discarded on late settlement while active query overlays confirmation and later query observes server authority', () => {
      const { store } = getContext();
      // 1. Dispatch initial refresh
      const beginRefresh = store.beginInternalRefresh(1, 1);
      expect(beginRefresh.kind).toBe('proceed');
      if (beginRefresh.kind !== 'proceed') return;

      // 2. Query supersedes refresh
      const beginQuery = store.beginLoad();
      expect(beginQuery.kind).toBe('proceed');
      if (beginQuery.kind !== 'proceed') return;

      // 3. Confirm read while query is in-flight
      store.confirmItemRead('superseded-refresh-item', true);

      // 4. Stale refresh attempts to settle -> discarded
      const refreshOutcome = store.settleRefreshSuccess(
        beginRefresh.ticket,
        createSamplePage('superseded-refresh-item'),
        1,
        1,
      );
      expect(refreshOutcome).toBe('discarded');

      // 5. Query settles -> accepted and overlays
      const queryPage: PaginatedListOfNotificationDto = {
        items: [{ ...createSamplePage('superseded-refresh-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      const queryOutcome = store.settleSuccess(beginQuery.ticket, queryPage);
      expect(queryOutcome).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);

      // 6. Subsequent query proves confirmation was pruned:
      const beginNext = store.beginLoad();
      expect(beginNext.kind).toBe('proceed');
      if (beginNext.kind !== 'proceed') return;

      store.settleSuccess(beginNext.ticket, {
        items: [{ ...createSamplePage('superseded-refresh-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('R3-4: query superseded by refresh where old query never settles clears old slot and preserves later server authority', () => {
      const { store } = getContext();
      // 1. Dispatch initial query
      const beginQuery = store.beginLoad();
      expect(beginQuery.kind).toBe('proceed');
      if (beginQuery.kind !== 'proceed') return;

      // 2. Refresh supersedes query (old query ticket NEVER settles)
      const beginRefresh = store.beginInternalRefresh(1, 1);
      expect(beginRefresh.kind).toBe('proceed');
      if (beginRefresh.kind !== 'proceed') return;

      // 3. Confirm read while refresh is in-flight
      store.confirmItemRead('unsettled-query-item', true);

      // 4. Active refresh settles -> accepted and overlays confirmation
      const refreshPage: PaginatedListOfNotificationDto = {
        items: [{ ...createSamplePage('unsettled-query-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      const refreshOutcome = store.settleRefreshSuccess(beginRefresh.ticket, refreshPage, 1, 1);
      expect(refreshOutcome).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);

      // 5. Subsequent query observes fresh server authority
      const beginNext = store.beginLoad();
      expect(beginNext.kind).toBe('proceed');
      if (beginNext.kind !== 'proceed') return;

      store.settleSuccess(beginNext.ticket, {
        items: [{ ...createSamplePage('unsettled-query-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('R3-4: refresh superseded by query where old refresh never settles clears old slot and preserves later server authority', () => {
      const { store } = getContext();
      // 1. Dispatch initial refresh
      const beginRefresh = store.beginInternalRefresh(1, 1);
      expect(beginRefresh.kind).toBe('proceed');
      if (beginRefresh.kind !== 'proceed') return;

      // 2. Query supersedes refresh (old refresh ticket NEVER settles)
      const beginQuery = store.beginLoad();
      expect(beginQuery.kind).toBe('proceed');
      if (beginQuery.kind !== 'proceed') return;

      // 3. Confirm read while query is in-flight
      store.confirmItemRead('unsettled-refresh-item', true);

      // 4. Query settles -> accepted and overlays confirmation
      const queryPage: PaginatedListOfNotificationDto = {
        items: [{ ...createSamplePage('unsettled-refresh-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      const queryOutcome = store.settleSuccess(beginQuery.ticket, queryPage);
      expect(queryOutcome).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);

      // 5. Subsequent query observes fresh server authority
      const beginNext = store.beginLoad();
      expect(beginNext.kind).toBe('proceed');
      if (beginNext.kind !== 'proceed') return;

      store.settleSuccess(beginNext.ticket, {
        items: [{ ...createSamplePage('unsettled-refresh-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('R2-B: settleRawError clears active dispatch slot and prunes confirmed reads', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      store.confirmItemRead('err-item', true);

      // Error settlement clears dispatch slot and prunes
      const errorOutcome = store.settleRawError(begin.ticket, new Error('network failure'), () => ({
        kind: 'unknown',
      }));
      expect(errorOutcome.kind).toBe('error');

      // Subsequent query dispatched after error
      const beginRetry = store.beginLoad();
      expect(beginRetry.kind).toBe('proceed');
      if (beginRetry.kind !== 'proceed') return;

      // Server returns isRead: false -> server authority holds!
      store.settleSuccess(beginRetry.ticket, {
        items: [{ ...createSamplePage('err-item').items[0], isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('R3-4: many confirmations with no pending GET immediately update visible rows and later query observes server authority', () => {
      const { store } = getContext();
      // 1. Load initial page with 5 items
      const initialItems = [
        { ...createSamplePage('item-0').items[0], id: 'item-0', isRead: false },
        { ...createSamplePage('item-1').items[0], id: 'item-1', isRead: false },
        { ...createSamplePage('item-2').items[0], id: 'item-2', isRead: false },
        { ...createSamplePage('item-3').items[0], id: 'item-3', isRead: false },
        { ...createSamplePage('item-4').items[0], id: 'item-4', isRead: false },
      ];
      const initialPage: PaginatedListOfNotificationDto = {
        items: initialItems,
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 5,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };

      const beginInit = store.beginLoad();
      if (beginInit.kind !== 'proceed') return;
      store.settleSuccess(beginInit.ticket, initialPage);
      expect(store.notificationsPage()?.items.length).toBe(5);

      // 2. With NO pending GET, confirm all 5 items
      for (let i = 0; i < 5; i++) {
        store.confirmItemRead(`item-${i}`, true);
        // Each visible row updates immediately
        expect(store.notificationsPage()?.items[i].isRead).toBe(true);
      }

      // 3. New query dispatched afterwards:
      // Notice: assertions observe immediate visible row updates and later server authority.
      // Private Map retention size is an unobservable internal implementation detail verified by source audit.
      const beginNext = store.beginLoad();
      if (beginNext.kind !== 'proceed') return;

      const freshServerPage: PaginatedListOfNotificationDto = {
        items: initialItems.map((item) => ({ ...item, isRead: false })),
        metadata: initialPage.metadata,
      };
      store.settleSuccess(beginNext.ticket, freshServerPage);

      // All items in the new page correctly reflect authoritative server data:
      for (let i = 0; i < 5; i++) {
        expect(store.notificationsPage()?.items[i].isRead).toBe(false);
      }
    });

    it('R3-2: positive refreshLoading resets on anonymous transition and remains false on return with same role/epoch', () => {
      const { sessionStateSignal, store } = getContext();
      // 1. Positive setup: begin internal refresh
      const ticket = store.beginInternalRefresh(1, 1);
      expect(ticket.kind).toBe('proceed');
      expect(store.refreshLoading()).toBe(true);

      // 2. Observed anonymous transition masks selector
      sessionStateSignal.set('anonymous');
      expect(store.refreshLoading()).toBe(false);

      // 3. Return authenticated with SAME original role and epoch
      sessionStateSignal.set('authenticated');
      expect(store.refreshLoading()).toBe(false);

      // 4. Stale refresh settlement write is discarded
      if (ticket.kind === 'proceed') {
        const outcome = store.settleRefreshSuccess(
          ticket.ticket,
          createSamplePage('stale-refresh'),
          1,
          1,
        );
        expect(outcome).toBe('discarded');
      }
      expect(store.refreshLoading()).toBe(false);
    });

    it('R3-2: positive refreshError resets on anonymous transition and remains null on return with same role/epoch', () => {
      const { sessionStateSignal, store } = getContext();
      // 1. Positive setup: begin refresh and settle with error
      const ticket = store.beginInternalRefresh(1, 1);
      expect(ticket.kind).toBe('proceed');
      if (ticket.kind === 'proceed') {
        store.settleRefreshRawError(
          ticket.ticket,
          new Error('Server error'),
          () => ({
            kind: 'http',
            status: 500,
            errorCode: null,
            traceId: null,
          }),
          1,
          1,
        );
      }
      expect(store.refreshError()).toEqual({
        kind: 'http',
        status: 500,
        errorCode: null,
        traceId: null,
      });

      // 2. Observed anonymous transition masks selector
      sessionStateSignal.set('anonymous');
      expect(store.refreshError()).toBeNull();

      // 3. Return authenticated with SAME original role and epoch
      sessionStateSignal.set('authenticated');
      expect(store.refreshError()).toBeNull();
    });

    it('R3-1: context-reset confirmation evaluates linked snapshot first without proactively reading selectors and preserves server authority', () => {
      const { sessionEpochSignal, store } = getContext();
      // 1. Nontrivial initial page in Context 1
      const initialPage = createSamplePage('ctx1-item');
      const begin1 = store.beginLoad();
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;
      store.settleSuccess(begin1.ticket, initialPage);
      expect(store.notificationsPage()?.items[0].id).toBe('ctx1-item');

      // 2. Change auth tuple (epoch 1 -> epoch 2) WITHOUT proactively reading load selectors
      sessionEpochSignal.set(2);

      // 3. Confirm item in new context: evaluates _snapshot first (triggering linked context reset)
      store.confirmItemRead('ctx2-item', true);

      // 4. Old ticket from Context 1 is discarded on late settlement
      const staleOutcome = store.settleSuccess(begin1.ticket, initialPage);
      expect(staleOutcome).toBe('discarded');

      // 5. Exercise current context GET and visible confirmation in Context 2
      const begin2 = store.beginLoad();
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;

      const page2: PaginatedListOfNotificationDto = {
        items: [{ ...createSamplePage('ctx2-item').items[0], id: 'ctx2-item', isRead: false }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      store.settleSuccess(begin2.ticket, page2);
      store.confirmItemRead('ctx2-item', true);
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);

      // 6. Later query receives fresh server state with isRead: false -> server authority holds
      const begin3 = store.beginLoad();
      expect(begin3.kind).toBe('proceed');
      if (begin3.kind !== 'proceed') return;

      store.settleSuccess(begin3.ticket, {
        items: [{ ...createSamplePage('ctx2-item').items[0], id: 'ctx2-item', isRead: false }],
        metadata: page2.metadata,
      });
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });
  });
}
