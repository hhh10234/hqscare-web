import { describe, expect, it } from 'vitest';
import type { NotificationResponse as NotificationDto } from '@api/models/notification-response';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers authentication state change, session epoch, and role change test cases for Notifications page.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageAuthTests(getContext: () => NotificationsPageTestContext): void {
  describe('page auth lifecycle and session resets', () => {
    it('clears selection and currentOpenTarget on auth unauthenticated state', async () => {
      const { component, fixture, httpTesting, sessionEpochSignal, sessionStateSignal } =
        getContext();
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
      }
      fixture.detectChanges();

      const post1 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post1.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.facade.selectedId()).toBe('notif-1');
      expect(component.currentOpenTarget).not.toBeNull();

      // Auth state changes to anonymous
      sessionStateSignal.set('anonymous');
      sessionEpochSignal.set(2);
      fixture.detectChanges();

      expect(component.facade.selectedId()).toBeNull();
      expect(component.currentOpenTarget).toBeNull();
      expect(component.closeReason).toBe('context-reset');
    });

    it('resets context and target on auth role change and session epoch change', async () => {
      const { component, fixture, httpTesting, roleSignal, sessionEpochSignal } = getContext();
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
      }
      fixture.detectChanges();

      const post1 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post1.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.currentOpenTarget).not.toBeNull();

      // Role changes to CooperativeRepresentative
      roleSignal.set('CooperativeRepresentative');
      fixture.detectChanges();
      expect(component.closeReason).toBe('context-reset');
      expect(component.currentOpenTarget).toBeNull();
      expect(component.activeTriggerElement).toBeNull();
      expect(component.pendingCloseCycle).toBeNull();

      // Reopen and test epoch increment
      const sampleItem: NotificationDto = {
        id: 'notif-1',
        content: 'test',
        createdAt: '2026-11-08T00:00:00Z',
        eventType: 'SystemAlert',
        isRead: false,
        referenceRecordId: 'ref-1',
        referenceRecordType: 'Task',
      };
      const mockClick = new MouseEvent('click');
      component.onOpen(sampleItem, mockClick);
      fixture.detectChanges();
      await Promise.resolve();
      await Promise.resolve();
      const post2 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post2.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.currentOpenTarget).not.toBeNull();
      sessionEpochSignal.set(99);
      fixture.detectChanges();

      expect(component.closeReason).toBe('context-reset');
      expect(component.currentOpenTarget).toBeNull();
    });
  });
}
