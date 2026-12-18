import { describe, expect, it, vi } from 'vitest';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import type { OpenStoreTestContext } from './notifications-open-store.test-support';

/**
 * Registers envelope validation test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerOpenStoreEnvelopeValidationTests(
  getContext: () => OpenStoreTestContext,
): void {
  describe('envelope validation', () => {
    it.each([
      null,
      undefined,
      'string-response',
      { id: 'wrong-id', isRead: true },
      { id: 'env-1', isRead: 'true' },
    ])('fails envelope on invalid or mismatched response (%j)', async (badResponse) => {
      const { store } = getContext();
      const target: NotificationOpenTarget = {
        id: 'env-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-1',
      };

      const transportMock = vi.fn().mockResolvedValue(badResponse);
      const onConfirmRead = vi.fn();

      const outcome = await store.open(target, 1, transportMock, onConfirmRead, vi.fn());

      expect(outcome.kind).toBe('envelope-error');
      expect(store.detailState()).toBe('unavailable');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()?.kind).toBe('unknown');
      expect(onConfirmRead).not.toHaveBeenCalled();
    });
  });
}
