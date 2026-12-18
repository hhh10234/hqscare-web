import { describe, expect, it } from 'vitest';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers target freezing, wire POST emission, and click deduplication test cases for Notifications page.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageOverlapTests(getContext: () => NotificationsPageTestContext): void {
  describe('page open target and single-flight request overlap', () => {
    it('TC-06: clicks notification row button, creates frozen target, and emits wire POST (Mutant 1)', async () => {
      const { component, fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const rowBtn = fixture.nativeElement.querySelector('button.notification-item-button');
      expect(rowBtn).toBeTruthy();
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
      }
      fixture.detectChanges();

      // Verify frozen 4-tuple target
      expect(component.currentOpenTarget).not.toBeNull();
      expect(Object.isFrozen(component.currentOpenTarget)).toBe(true);
      expect(component.currentOpenTarget?.id).toBe('notif-1');
      expect(component.currentOpenTarget?.referenceRecordType).toBe('CareTask');
      expect(component.currentOpenTarget?.referenceRecordId).toBe('ref-1');

      // Oracle: exactly 1 POST wire request to /api/notifications/notif-1/open
      const postReq = httpTesting.expectOne(
        (r) => r.method === 'POST' && r.url.endsWith('/api/notifications/notif-1/open'),
      );
      expect(postReq).toBeTruthy();
      postReq.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();
    });

    it('TC-07: deduplicates consecutive clicks on same row into a single in-flight wire POST', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const rowBtn = fixture.nativeElement.querySelector('button.notification-item-button');
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
        rowBtn.click();
        rowBtn.click();
      }
      fixture.detectChanges();

      // Single-flight ensures only 1 POST request is emitted
      const postReq = httpTesting.expectOne(
        (r) => r.method === 'POST' && r.url.endsWith('/api/notifications/notif-1/open'),
      );
      postReq.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
    });
  });
}
