import { beforeEach, describe, expect, it } from 'vitest';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import {
  type GetServiceHttpBackendContext,
  setupGetServiceHttpBackendContext,
} from './notifications-get-service.test-support';

/**
 * Registers real HTTP boundary tests using HttpTestingController.
 *
 * @param getContext - Optional lazy accessor returning the HTTP backend context.
 */
export function registerGetServiceHttpTests(getContext?: () => GetServiceHttpBackendContext): void {
  describe('real HTTP boundary with HttpTestingController', () => {
    let localCtx: GetServiceHttpBackendContext;

    beforeEach(() => {
      localCtx = getContext ? getContext() : setupGetServiceHttpBackendContext();
    });

    it('executes real HTTP POST to /api/notifications/{id}/open via generated method', async () => {
      const { httpTestingController, realHttpService } = localCtx;
      const openPromise = realHttpService.openNotification({
        id: 'http-notif-99',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-99',
      });

      const req = httpTestingController.expectOne('/api/notifications/http-notif-99/open');
      expect(req.request.method).toBe('POST');

      const mockResponse: OpenNotificationResultDto = {
        id: 'http-notif-99',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'ct-99',
          recordType: 'CareTask',
          status: 'Done',
          title: 'HTTP Task',
          careTask: createCareTaskBranch('ct-99', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'HTTP Task',
            totalLaborCost: 100000,
          }),
        },
      };

      req.flush(mockResponse);

      const outcome = await openPromise;
      expect(outcome.kind).toBe('success');
      if (outcome.kind === 'success') {
        expect(outcome.isRead).toBe(true);
        expect(outcome.target?.recordId).toBe('ct-99');
      }

      expect(realHttpService.selectedId()).toBe('http-notif-99');
      expect(realHttpService.detailState()).toBe('available');
      httpTestingController.verify();
    });

    it('closeSelection delegates to openStore.clearSelection, clearing selection signals without affecting query state', async () => {
      const { httpTestingController, realHttpService } = localCtx;
      const openPromise = realHttpService.openNotification({
        id: 'close-test-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-1',
      });

      expect(realHttpService.selectedId()).toBe('close-test-1');
      expect(realHttpService.openLoading()).toBe(true);

      realHttpService.closeSelection();

      expect(realHttpService.selectedId()).toBeNull();
      expect(realHttpService.detailState()).toBe('idle');
      expect(realHttpService.safeDetail()).toBeNull();
      expect(realHttpService.openError()).toBeNull();
      expect(realHttpService.openLoading()).toBe(false);

      const req = httpTestingController.expectOne('/api/notifications/close-test-1/open');
      expect(req.request.method).toBe('POST');
      req.flush({
        id: 'close-test-1',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'ct-1',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Closed Task',
          careTask: {
            executionDate: '2026-11-10T08:00:00Z',
            id: 'ct-1',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'Closed Task',
            totalLaborCost: 50000,
          },
        },
      });

      const outcome = await openPromise;
      expect(outcome.kind).toBe('discarded');
      expect(realHttpService.selectedId()).toBeNull();
      expect(realHttpService.detailState()).toBe('idle');
      httpTestingController.verify();
    });
  });
}
