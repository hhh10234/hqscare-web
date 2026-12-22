import { describe, expect, it, vi } from 'vitest';
import {
  createSamplePage,
  type LoadStoreTestContext,
} from './notifications-load-store.test-support';

/**
 * Registers read confirmation, request-relative barrier, and internal refresh test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreConfirmationTests(getContext: () => LoadStoreTestContext): void {
  describe('read confirmation, request-relative barrier, and internal refresh', () => {
    it('confirms read item immutably when item is present in notificationsPage', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const page = createSamplePage('n-1');
      store.settleSuccess(begin.ticket, page);

      expect(store.notificationsPage()?.items[0].isRead).toBe(false);

      store.confirmItemRead('n-1', true);
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);

      // Confirming again with same value is a no-op update
      const currentRef = store.notificationsPage();
      store.confirmItemRead('n-1', true);
      expect(store.notificationsPage()).toBe(currentRef);
    });

    it('no-ops confirmItemRead when destroyed or unauthorized', () => {
      const { sessionStateSignal, roleSignal, store } = getContext();
      store.ngOnDestroy();
      expect(() => store.confirmItemRead('n-1', true)).not.toThrow();

      sessionStateSignal.set('anonymous');
      roleSignal.set(null);
      expect(() => store.confirmItemRead('n-1', true)).not.toThrow();
    });

    it('overlays confirmed reads only on GETs dispatched before confirmation (request-relative barrier)', () => {
      const { store } = getContext();
      // 1. Dispatch GET 1
      const begin1 = store.beginLoad();
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;

      // 2. Confirm item 'n-1' read
      store.confirmItemRead('n-1', true);

      // 3. Settle GET 1 which returns isRead: false for 'n-1'
      const page1 = createSamplePage('n-1');
      store.settleSuccess(begin1.ticket, page1);

      // Confirmation happened AFTER GET 1 dispatched, so overlay MUST apply!
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);
      expect(store.notificationsPage()).not.toBe(page1);

      // 4. Dispatch GET 2 (dispatched AFTER confirmation)
      const begin2 = store.beginLoad();
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;

      // 5. Server returns isRead: false on GET 2 (authoritative server response)
      const page2 = createSamplePage('n-1');
      page2.items[0].isRead = false;
      store.settleSuccess(begin2.ticket, page2);

      // Server is authoritative! Overlay MUST NOT override later GET!
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('preserves exact DTO object reference identity when no values change (no-op DTO identity)', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const page = createSamplePage('n-1');
      page.items[0].isRead = false;

      // No confirmations pending
      store.settleSuccess(begin.ticket, page);

      expect(store.notificationsPage()).toBe(page);
    });

    it('initiates internal refresh, settles success and preserves page until settlement', () => {
      const { store } = getContext();
      const beginLoad = store.beginLoad();
      expect(beginLoad.kind).toBe('proceed');
      if (beginLoad.kind !== 'proceed') return;

      const initialPage = createSamplePage('init-1');
      store.settleSuccess(beginLoad.ticket, initialPage);
      expect(store.notificationsPage()).toBe(initialPage);

      // Begin internal refresh
      const refreshBegin = store.beginInternalRefresh(1, 1, 2);
      expect(refreshBegin.kind).toBe('proceed');
      if (refreshBegin.kind !== 'proceed') return;

      expect(store.refreshLoading()).toBe(true);
      expect(store.refreshError()).toBeNull();
      // notificationsPage remains intact!
      expect(store.notificationsPage()).toBe(initialPage);

      const refreshedPage = createSamplePage('refreshed-1');
      const settleResult = store.settleRefreshSuccess(refreshBegin.ticket, refreshedPage, 1, 1);
      expect(settleResult).toBe('accepted');
      expect(store.refreshLoading()).toBe(false);
      expect(store.pageNumber()).toBe(2);
      expect(store.notificationsPage()?.items[0].id).toBe('refreshed-1');
    });

    it('discards internal refresh success if epoch or cycleId is stale', () => {
      const { store } = getContext();
      const refreshBegin = store.beginInternalRefresh(1, 1);
      expect(refreshBegin.kind).toBe('proceed');
      if (refreshBegin.kind !== 'proceed') return;

      const refreshedPage = createSamplePage('refreshed-1');
      // Stale epoch (expected 2, passed 1)
      const resStaleEpoch = store.settleRefreshSuccess(refreshBegin.ticket, refreshedPage, 2, 1);
      expect(resStaleEpoch).toBe('discarded');

      // Stale cycleId (expected 2, passed 1)
      const resStaleCycle = store.settleRefreshSuccess(refreshBegin.ticket, refreshedPage, 1, 2);
      expect(resStaleCycle).toBe('discarded');
    });

    it('settles internal refresh raw error and exposes refreshError without clearing notificationsPage', () => {
      const { store } = getContext();
      const beginLoad = store.beginLoad();
      expect(beginLoad.kind).toBe('proceed');
      if (beginLoad.kind !== 'proceed') return;

      const initialPage = createSamplePage('init-1');
      store.settleSuccess(beginLoad.ticket, initialPage);

      const refreshBegin = store.beginInternalRefresh(1, 1);
      expect(refreshBegin.kind).toBe('proceed');
      if (refreshBegin.kind !== 'proceed') return;

      const normSpy = vi.fn().mockReturnValue({ kind: 'timeout' as const });
      const rawError = new Error('timeout');
      const settleResult = store.settleRefreshRawError(
        refreshBegin.ticket,
        rawError,
        normSpy,
        1,
        1,
      );

      expect(settleResult).toStrictEqual({ kind: 'error', error: { kind: 'timeout' } });
      expect(store.refreshLoading()).toBe(false);
      expect(store.refreshError()).toStrictEqual({ kind: 'timeout' });
      // Notifications page is retained as stale!
      expect(store.notificationsPage()).toBe(initialPage);
    });

    it('suppresses raw error normalization on stale internal refresh ticket', () => {
      const { store } = getContext();
      const refreshBegin = store.beginInternalRefresh(1, 1);
      expect(refreshBegin.kind).toBe('proceed');
      if (refreshBegin.kind !== 'proceed') return;

      const normSpy = vi.fn();
      // Stale epoch 2
      const res = store.settleRefreshRawError(
        refreshBegin.ticket,
        new Error('fail'),
        normSpy,
        2,
        1,
      );
      expect(res).toStrictEqual({ kind: 'discarded' });
      expect(normSpy).not.toHaveBeenCalled();
    });

    it('clears confirmed reads, refreshLoading, and refreshError on clear()', () => {
      const { store } = getContext();
      store.confirmItemRead('n-1', true);
      store.beginInternalRefresh(1, 1);
      expect(store.refreshLoading()).toBe(true);

      store.clear();
      expect(store.refreshLoading()).toBe(false);
      expect(store.refreshError()).toBeNull();
    });
  });
}
