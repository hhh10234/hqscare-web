import { describe, expect, it, vi } from 'vitest';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import type { OpenStoreTestContext } from './notifications-open-store.test-support';

/**
 * Registers guards and early returns test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerOpenStoreGuardTests(getContext: () => OpenStoreTestContext): void {
  describe('guards and early returns', () => {
    it('returns unauthorized when session is not authenticated or role is not allowed', async () => {
      const { sessionStateSignal, roleSignal, store } = getContext();
      sessionStateSignal.set('anonymous');
      roleSignal.set(null);

      const target: NotificationOpenTarget = {
        id: 'n-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-1',
      };

      const outcome = await store.open(target, 1, vi.fn(), vi.fn(), vi.fn());

      expect(outcome).toStrictEqual({ kind: 'unauthorized' });
      expect(store.selectedId()).toBeNull();
    });

    it('returns discarded when store is destroyed before open', async () => {
      const { store } = getContext();
      store.ngOnDestroy();

      const target: NotificationOpenTarget = {
        id: 'n-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-1',
      };

      const outcome = await store.open(target, 1, vi.fn(), vi.fn(), vi.fn());

      expect(outcome).toStrictEqual({ kind: 'discarded' });
    });

    it.each([
      null,
      undefined,
      { id: '', isRead: false, referenceRecordType: null, referenceRecordId: null },
      { id: '   ', isRead: false, referenceRecordType: null, referenceRecordId: null },
    ])('returns invalid-id without state mutation for malformed target (%s)', async (badTarget) => {
      const { store } = getContext();
      const outcome = await store.open(badTarget, 1, vi.fn(), vi.fn(), vi.fn());

      expect(outcome).toStrictEqual({ kind: 'invalid-id' });
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
    });
  });
}
