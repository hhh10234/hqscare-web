import { describe, expect, it, vi } from 'vitest';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import { createDeferred, type OpenStoreTestContext } from './notifications-open-store.test-support';

/**
 * Registers selection generation rebinding and race resolution test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerOpenStoreRebindingTests(getContext: () => OpenStoreTestContext): void {
  describe('selection generation rebinding and race resolution (A -> B -> A)', () => {
    it('rebounds flight A to new generation when user reselects A, discarding stale flight B', async () => {
      const { store } = getContext();
      const dA = createDeferred<OpenNotificationResultDto>();
      const dB = createDeferred<OpenNotificationResultDto>();

      const transportMock = vi.fn().mockImplementation((t: NotificationOpenTarget) => {
        return t.id === 'item-A' ? dA.promise : dB.promise;
      });

      const targetA: NotificationOpenTarget = {
        id: 'item-A',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-A',
      };

      const targetB: NotificationOpenTarget = {
        id: 'item-B',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-B',
      };

      const onConfirmRead = vi.fn();
      const onMembershipConfirmed = vi.fn();

      // 1. User opens A
      const pA1 = store.open(targetA, 1, transportMock, onConfirmRead, onMembershipConfirmed);
      expect(store.selectedId()).toBe('item-A');

      // 2. User opens B while A is still in-flight
      const pB = store.open(targetB, 1, transportMock, onConfirmRead, onMembershipConfirmed);
      expect(store.selectedId()).toBe('item-B');

      // 3. User re-selects A while both are in-flight (rebinds A to latest generation)
      const pA2 = store.open(targetA, 1, transportMock, onConfirmRead, onMembershipConfirmed);
      expect(pA1).toBe(pA2); // Same underlying Promise
      expect(store.selectedId()).toBe('item-A');

      // 4. B finishes first
      dB.resolve({
        id: 'item-B',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-B',
          recordType: 'CareTask',
          status: 'Pending',
          title: 'Task B Title',
          careTask: createCareTaskBranch('task-B', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Pending',
            taskName: 'Task B',
            totalLaborCost: 100000,
          }),
        },
      });

      const outcomeB = await pB;
      // Because selection was moved back to A, B is STALE and MUST be discarded!
      expect(outcomeB).toStrictEqual({ kind: 'discarded' });
      // B did acknowledge read because context was valid
      expect(onConfirmRead).toHaveBeenCalledWith('item-B', true);
      // But selected detail was NOT overwritten with B!
      expect(store.selectedId()).toBe('item-A');
      expect(store.safeDetail()).toBeNull();

      // 5. A finishes
      dA.resolve({
        id: 'item-A',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-A',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Task A Title',
          careTask: createCareTaskBranch('task-A', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'Task A',
            totalLaborCost: 100000,
          }),
        },
      });

      const outcomeA = await pA1;
      expect(outcomeA.kind).toBe('success');
      if (outcomeA.kind === 'success') {
        expect(outcomeA.isRead).toBe(true);
        expect(outcomeA.target?.recordId).toBe('task-A');
      }
      expect(store.selectedId()).toBe('item-A');
      expect(store.detailState()).toBe('available');
      expect(store.safeDetail()?.recordId).toBe('task-A');
    });
  });
}
