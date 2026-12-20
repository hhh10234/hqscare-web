import { describe, expect, it, vi } from 'vitest';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import { createDeferred, type OpenStoreTestContext } from './notifications-open-store.test-support';

/**
 * Registers single-flight deduplication and shared Promise identity test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerOpenStoreSingleFlightTests(getContext: () => OpenStoreTestContext): void {
  describe('single-flight deduplication and shared Promise identity', () => {
    it('shares exact Promise instance for concurrent requests to the same notification ID', async () => {
      const { store } = getContext();
      const d = createDeferred<OpenNotificationResultDto>();
      const transportMock = vi.fn().mockReturnValue(d.promise);

      const target: NotificationOpenTarget = {
        id: 'notif-flight-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-1',
      };

      const p1 = store.open(target, 1, transportMock, vi.fn(), vi.fn());
      const p2 = store.open(target, 1, transportMock, vi.fn(), vi.fn());

      expect(p1).toBe(p2);
      expect(transportMock).toHaveBeenCalledTimes(1);

      expect(store.selectedId()).toBe('notif-flight-1');
      expect(store.detailState()).toBe('loading');
      expect(store.openLoading()).toBe(true);

      d.resolve({
        id: 'notif-flight-1',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      const outcome1 = await p1;
      const outcome2 = await p2;

      expect(outcome1).toStrictEqual({ kind: 'success', isRead: true, target: null });
      expect(outcome2).toStrictEqual({ kind: 'success', isRead: true, target: null });
    });

    it('allows explicit retry dispatching a new request after prior flight completed', async () => {
      const { store } = getContext();
      const target: NotificationOpenTarget = {
        id: 'retry-notif',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-1',
      };

      const d1 = createDeferred<OpenNotificationResultDto>();
      const transportMock = vi.fn().mockReturnValueOnce(d1.promise);

      const p1 = store.open(target, 1, transportMock, vi.fn(), vi.fn());
      d1.resolve({
        id: 'retry-notif',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });
      await p1;

      const d2 = createDeferred<OpenNotificationResultDto>();
      transportMock.mockReturnValueOnce(d2.promise);

      const p2 = store.open(target, 1, transportMock, vi.fn(), vi.fn());
      expect(p1).not.toBe(p2);
      expect(transportMock).toHaveBeenCalledTimes(2);

      d2.resolve({
        id: 'retry-notif',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });
      await p2;
    });
  });
}
