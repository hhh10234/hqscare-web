import { describe, expect, it, vi } from 'vitest';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import type { OpenStoreTestContext } from './notifications-open-store.test-support';

/**
 * Registers error handling and clearing test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerOpenStoreErrorHandlingTests(getContext: () => OpenStoreTestContext): void {
  describe('error handling and clearing', () => {
    it('settles raw error, populates openError, and sets detailState to error', async () => {
      const { store } = getContext();
      const target: NotificationOpenTarget = {
        id: 'err-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-1',
      };

      const transportMock = vi.fn().mockRejectedValue(new Error('network boom'));

      const outcome = await store.open(target, 1, transportMock, vi.fn(), vi.fn());

      expect(outcome.kind).toBe('error');
      expect(store.detailState()).toBe('error');
      expect(store.openError()).not.toBeNull();
      expect(store.openLoading()).toBe(false);
    });

    it('clears selection state and detail state machine synchronously on clearSelection()', async () => {
      const { store } = getContext();
      const target: NotificationOpenTarget = {
        id: 'clear-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-1',
      };

      const transportMock = vi.fn().mockResolvedValue({
        id: 'clear-1',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      await store.open(target, 1, transportMock, vi.fn(), vi.fn());
      expect(store.selectedId()).toBe('clear-1');

      store.clearSelection();
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
    });

    it('resets selection state to idle when auth session state transitions', () => {
      const { sessionStateSignal, roleSignal, store } = getContext();
      store.clearSelection();
      sessionStateSignal.set('anonymous');
      roleSignal.set(null);

      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
    });
  });
}
