import { describe, expect, it } from 'vitest';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers background refresh and revalidation test cases for Notifications page.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageRefreshTests(getContext: () => NotificationsPageTestContext): void {
  describe('page background refresh and revalidation', () => {
    it('TC-08: opens unread notification on Unread tab and triggers background refresh GET on 200', async () => {
      const { component, fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Switch to unread tab
      component.onFilterChange('unread');
      fixture.detectChanges();

      const req2 = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'false',
      );
      req2.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Open notification
      const rowBtn = fixture.nativeElement.querySelector('button.notification-item-button');
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
      }
      fixture.detectChanges();

      const postReq = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      const responseDto: OpenNotificationResultDto = {
        id: 'notif-1',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordType: 'CareTask',
          recordId: 'ref-1',
          status: 'Open',
          title: 'Task 1',
          careTask: createCareTaskBranch('ref-1', {
            taskName: 'Task 1',
            executionDate: '2026-11-09T08:00:00Z',
            priority: 'Normal',
            status: 'Open',
            materialsCount: 1,
            totalLaborCost: 100000,
          }),
        },
      };
      postReq.flush(responseDto);
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Wire background GET is dispatched because filter was 'unread' and item became read
      const bgReq = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'false',
      );
      bgReq.flush(createSampleNotificationsPage(0));
      await Promise.resolve();
      await Promise.resolve();
    });

    it('TC-19: creates real background refresh failure and asserts refresh error banner and retry in DOM', async () => {
      const { component, fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Switch to unread filter
      component.onFilterChange('unread');
      fixture.detectChanges();
      const req2 = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'false',
      );
      req2.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Open notification: 200 response marks it read and fires background refresh
      const rowBtn = fixture.nativeElement.querySelector('button.notification-item-button');
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
      }
      fixture.detectChanges();

      const postReq = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      postReq.flush({
        id: 'notif-1',
        isRead: true,
        targetAvailability: 'Unavailable',
      });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // The background refresh GET fails with 500
      const bgReq = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'false',
      );
      bgReq.flush({ title: 'Server Error' }, { status: 500, statusText: 'Error' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Real refresh error is populated
      expect(component.facade.refreshError()).not.toBeNull();

      // Refresh error banner is rendered in DOM
      const banner = fixture.nativeElement.querySelector('p-message');
      expect(banner).toBeTruthy();
      expect(banner?.textContent).toContain('Failed to load notifications');

      // Click retry on the refresh error banner
      const retryBtn = banner?.querySelector('button');
      expect(retryBtn).toBeTruthy();
      if (retryBtn instanceof HTMLElement) {
        retryBtn.click();
      }
      fixture.detectChanges();

      // Verify retry GET request is emitted
      const retryReq = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      expect(retryReq).toBeTruthy();
      retryReq.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.facade.refreshError()).toBeNull();
    });
  });
}
