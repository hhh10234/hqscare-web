import { describe, expect, it } from 'vitest';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers initialization, event type mapping, and date formatting test cases for Notifications page.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageInitializationTests(
  getContext: () => NotificationsPageTestContext,
): void {
  describe('page initialization and formatting', () => {
    it('TC-01: initializes page, sends 1 wire GET and displays skeleton before flushing items', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();

      // Verify wire GET was dispatched
      const req = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      expect(req.request.params.get('pageNumber')).toBe('1');
      expect(req.request.params.get('pageSize')).toBe('20');
      expect(req.request.params.has('isRead')).toBe(false);

      // Skeleton is visible while loading
      const skeleton = fixture.nativeElement.querySelector('[role="status"][aria-busy="true"]');
      expect(skeleton).toBeTruthy();

      req.flush(createSampleNotificationsPage(2));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Skeletons removed, notifications list rendered with mapped event types
      const list = fixture.nativeElement.querySelector('#notificationsListContainer');
      expect(list).toBeTruthy();
      expect(fixture.nativeElement.textContent).toContain('Notification message 1');
      expect(fixture.nativeElement.textContent).toContain('Notification message 2');
      expect(fixture.nativeElement.textContent).toContain('System Alert');
    });

    it('safely maps event types including prototype property names and unknown strings', () => {
      const { component } = getContext();
      expect(component.getEventTypeName(null)).toBe('');
      expect(component.getEventTypeName(undefined)).toBe('');
      expect(component.getEventTypeName('')).toBe('');
      expect(component.getEventTypeName('SystemAlert')).toBe('System Alert');
      expect(component.getEventTypeName('CareTaskAssigned')).toBe('Care Task Assigned');
      expect(component.getEventTypeName('CareTaskUpdated')).toBe('Care Task Updated');
      expect(component.getEventTypeName('CampaignPublished')).toBe('Campaign Published');
      expect(component.getEventTypeName('FindingReported')).toBe('Finding Reported');
      expect(component.getEventTypeName('ContractUpdated')).toBe('Contract Updated');
      // Prototype names must not crash or resolve prototype methods
      expect(component.getEventTypeName('toString')).toBe('toString');
      expect(component.getEventTypeName('constructor')).toBe('constructor');
      expect(component.getEventTypeName('UnknownCustomType')).toBe('UnknownCustomType');
    });

    it('formats date time with fallback for empty and invalid values', () => {
      const { component } = getContext();
      expect(component.formatDateTime(null)).toBe('—');
      expect(component.formatDateTime(undefined)).toBe('—');
      expect(component.formatDateTime('')).toBe('—');
      expect(component.formatDateTime('invalid-iso-date')).toBe('invalid-iso-date');
      const formatted = component.formatDateTime('2026-11-09T08:00:00Z');
      expect(formatted).toContain('2026');
    });
  });
}
