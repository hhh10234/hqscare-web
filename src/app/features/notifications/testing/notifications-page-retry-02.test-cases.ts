import { describe, expect, it } from 'vitest';
import type { NotificationResponse as NotificationDto } from '@api/models/notification-response';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers target identity verification, stale reference rejection, and event guard test cases.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageGuardsTests(getContext: () => NotificationsPageTestContext): void {
  describe('page reference guards and retry branch verification', () => {
    it('retries detail retrieval when reference identity matches', async () => {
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
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
      }
      fixture.detectChanges();

      const post1 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post1.flush({ title: '500' }, { status: 500, statusText: 'Error' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Click retry on drawer
      component.onRetryDetail();
      fixture.detectChanges();

      const post2 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      expect(post2).toBeTruthy();
      post2.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
    });

    it('closes selection when retrying a stale/deleted notification reference', async () => {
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
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
      }
      fixture.detectChanges();

      const post1 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post1.flush({ title: '500' }, { status: 500, statusText: 'Error' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Simulate page items changing (item deleted)
      component.onPageChange(2);
      fixture.detectChanges();
      const req2 = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('pageNumber') === '2',
      );
      req2.flush(createSampleNotificationsPage(0));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Now retrying will detect item missing and close selection
      component.onRetryDetail();
      expect(component.facade.selectedId()).toBeNull();
    });

    it('ignores teardownComplete with mismatched close cycle token without restoring focus', async () => {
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
      if (rowBtn instanceof HTMLElement) {
        rowBtn.focus();
        rowBtn.click();
      }
      fixture.detectChanges();

      const post1 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post1.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      component.onCloseRequest();
      fixture.detectChanges();

      // Emit mismatched cycle token (e.g. 999 instead of closeCycleSequence)
      component.onTeardownComplete({ closeCycle: 999 });
      fixture.detectChanges();

      // pendingCloseCycle must remain intact and closeReason not cleared
      expect(component.pendingCloseCycle).toBe(component.closeCycleSequence);
      expect(component.closeReason).toBe('user-dismiss');
    });

    it('handles onRetryDetail guard branches: null target, refType mismatch, refId mismatch', async () => {
      const { component, fixture, httpTesting } = getContext();
      // Branch 1: target is null
      component.currentOpenTarget = null;
      component.onRetryDetail();
      expect(component.facade.selectedId()).toBeNull();

      // Setup page with item
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Branch 2: selectedId !== target.id
      component.currentOpenTarget = {
        id: 'notif-999',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ref-1',
      };
      component.onRetryDetail();
      expect(component.closeReason).toBe('context-reset');
      expect(component.currentOpenTarget).toBeNull();

      // Branch 3: referenceRecordType mismatch
      const rowBtn = fixture.nativeElement.querySelector('button.notification-item-button');
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
      }
      fixture.detectChanges();
      const post1 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post1.flush({ title: '500' }, { status: 500, statusText: 'Error' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.currentOpenTarget?.id).toBe('notif-1');
      // Tamper target referenceRecordType
      component.currentOpenTarget = {
        id: 'notif-1',
        isRead: false,
        referenceRecordType: 'MismatchedType',
        referenceRecordId: 'ref-1',
      };
      component.onRetryDetail();
      expect(component.closeReason).toBe('context-reset');
      expect(component.facade.selectedId()).toBeNull();

      // Branch 4: referenceRecordId mismatch
      if (rowBtn instanceof HTMLElement) {
        rowBtn.click();
      }
      fixture.detectChanges();
      const post2 = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      post2.flush({ title: '500' }, { status: 500, statusText: 'Error' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      component.currentOpenTarget = {
        id: 'notif-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'mismatched-ref-id',
      };
      component.onRetryDetail();
      expect(component.closeReason).toBe('context-reset');
      expect(component.facade.selectedId()).toBeNull();
    });

    it('sets activeTriggerElement to null when event.currentTarget is not an HTMLElement', () => {
      const { component, httpTesting } = getContext();
      const item: NotificationDto = {
        id: 'notif-1',
        content: 'test',
        createdAt: '2026-11-09T08:00:00Z',
        eventType: 'SystemAlert',
        isRead: false,
        referenceRecordId: 'ref-1',
        referenceRecordType: 'CareTask',
      };
      const syntheticEvent = new MouseEvent('click');
      component.onOpen(item, syntheticEvent);
      expect(component.activeTriggerElement).toBeNull();
      const req = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      req.flush({ targetAvailability: 'Unavailable' });
    });
  });
}
