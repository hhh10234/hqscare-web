import { describe, expect, it } from 'vitest';
import { notificationsOpenNotification } from '@api/fn/notifications/notifications-open-notification';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import {
  createDeferred,
  type GetServiceTestContext,
} from './notifications-get-service.test-support';

/**
 * Registers openNotification integration and safe detail projection test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceProjectionTests(getContext: () => GetServiceTestContext): void {
  describe('openNotification integration and safe detail projection', () => {
    it('dispatches open POST via Api.invoke and updates selection and safe detail upon success', async () => {
      const { invokeMock, service } = getContext();
      const openResult: OpenNotificationResultDto = {
        id: 'notif-open-1',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-100',
          recordType: 'CareTask',
          status: 'Pending',
          title: 'Irrigation Check',
          careTask: createCareTaskBranch('task-100', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Pending',
            taskName: 'Irrigation',
            totalLaborCost: 100000,
          }),
        },
      };

      invokeMock.mockResolvedValueOnce(openResult);

      const target: NotificationOpenTarget = {
        id: 'notif-open-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-100',
      };

      const outcome = await service.openNotification(target);

      expect(invokeMock).toHaveBeenCalledTimes(1);
      expect(invokeMock).toHaveBeenCalledWith(notificationsOpenNotification, {
        id: 'notif-open-1',
      });

      expect(outcome.kind).toBe('success');
      if (outcome.kind === 'success') {
        expect(outcome.isRead).toBe(true);
        expect(outcome.target?.recordId).toBe('task-100');
        expect(outcome.target?.recordType).toBe('CareTask');
      }

      expect(service.selectedId()).toBe('notif-open-1');
      expect(service.detailState()).toBe('available');
      expect(service.safeDetail()?.recordId).toBe('task-100');
      expect(service.openLoading()).toBe(false);
      expect(service.openError()).toBeNull();
    });

    it('returns exact same shared Promise instance on concurrent invocations with the same ID', async () => {
      const { invokeMock, service } = getContext();
      const d = createDeferred<OpenNotificationResultDto>();
      invokeMock.mockReturnValue(d.promise);

      const target: NotificationOpenTarget = {
        id: 'notif-dedup',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-dedup',
      };

      const p1 = service.openNotification(target);
      const p2 = service.openNotification(target);

      expect(p1).toBe(p2);
      expect(invokeMock).toHaveBeenCalledTimes(1);

      d.resolve({
        id: 'notif-dedup',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      const [res1, res2] = await Promise.all([p1, p2]);
      expect(res1).toStrictEqual({ kind: 'success', isRead: true, target: null });
      expect(res2).toStrictEqual({ kind: 'success', isRead: true, target: null });
      expect(service.detailState()).toBe('unavailable');
    });

    it('acknowledges read status on items in current notificationsPage', async () => {
      const { invokeMock, service } = getContext();
      const initialPage: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'notif-ack',
            content: 'Read me',
            createdAt: '2026-11-08T00:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'rec-1',
            referenceRecordType: 'Harvest',
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };

      invokeMock.mockResolvedValueOnce(initialPage);
      await service.loadNotifications();
      expect(service.notificationsPage()?.items[0].isRead).toBe(false);

      const openResult: OpenNotificationResultDto = {
        id: 'notif-ack',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      };
      invokeMock.mockResolvedValueOnce(openResult);

      const target: NotificationOpenTarget = {
        id: 'notif-ack',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-1',
      };

      await service.openNotification(target);

      expect(service.notificationsPage()?.items[0].isRead).toBe(true);
    });

    it('settles error and exposes openError when transport fails', async () => {
      const { invokeMock, service } = getContext();
      invokeMock.mockRejectedValueOnce(new Error('transport network timeout'));

      const target: NotificationOpenTarget = {
        id: 'notif-err',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-1',
      };

      const outcome = await service.openNotification(target);

      expect(outcome.kind).toBe('error');
      expect(service.detailState()).toBe('error');
      expect(service.openError()).not.toBeNull();
      expect(service.openLoading()).toBe(false);
    });
  });
}
