import { describe, expect, it } from 'vitest';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers error banner rendering, mapping, and retry test cases for Notifications page.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageErrorsTests(getContext: () => NotificationsPageTestContext): void {
  describe('page error rendering and retry dispatch', () => {
    it('TC-09: renders error banner in drawer on POST 500 error and asserts DOM content', async () => {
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

      const postReq = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      postReq.flush(
        { title: 'Server Error' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.facade.openError()).not.toBeNull();
      // Concrete DOM verification
      expect(document.body.textContent).toContain('Failed to load details');
      const retryBtn = document.body.querySelector('button.p-button-outlined');
      expect(retryBtn).toBeTruthy();
    });

    it('maps getErrorMessage and isRetryableError for all NotificationError variants', () => {
      const { component } = getContext();
      expect(component.getErrorMessage(null)).toBe('Failed to load notifications');
      expect(component.isRetryableError(null)).toBe(true);

      const timeoutErr: NotificationError = { kind: 'timeout' };
      expect(component.getErrorMessage(timeoutErr)).toBe('Request timed out');
      expect(component.isRetryableError(timeoutErr)).toBe(true);

      const valErr: NotificationError = {
        kind: 'validation',
        errorCode: '400',
        traceId: null,
        validationErrors: [],
      };
      expect(component.getErrorMessage(valErr)).toBe('Notification data is invalid');
      expect(component.isRetryableError(valErr)).toBe(true);

      const handled429: NotificationError = {
        kind: 'handled',
        status: 429,
        retryAfter: 3,
        errorCode: '429',
        traceId: null,
      };
      expect(component.getErrorMessage(handled429)).toBe(
        'Too many requests, please try again later',
      );
      expect(component.isRetryableError(handled429)).toBe(true);

      const handled500: NotificationError = {
        kind: 'handled',
        status: 500,
        retryAfter: null,
        errorCode: '500',
        traceId: null,
      };
      expect(component.getErrorMessage(handled500)).toBe('Failed to load notifications');
      expect(component.isRetryableError(handled500)).toBe(true);

      const http401: NotificationError = {
        kind: 'http',
        status: 401,
        errorCode: '401',
        traceId: null,
      };
      expect(component.getErrorMessage(http401)).toBe(
        'You do not have permission to view this notification',
      );
      expect(component.isRetryableError(http401)).toBe(false);

      const http403: NotificationError = {
        kind: 'http',
        status: 403,
        errorCode: '403',
        traceId: null,
      };
      expect(component.getErrorMessage(http403)).toBe(
        'You do not have permission to view this notification',
      );
      expect(component.isRetryableError(http403)).toBe(false);

      const http404: NotificationError = {
        kind: 'http',
        status: 404,
        errorCode: '404',
        traceId: null,
      };
      expect(component.getErrorMessage(http404)).toBe('Notification not found');
      expect(component.isRetryableError(http404)).toBe(false);

      const http500: NotificationError = {
        kind: 'http',
        status: 500,
        errorCode: '500',
        traceId: null,
      };
      expect(component.getErrorMessage(http500)).toBe('Failed to load notifications');
      expect(component.isRetryableError(http500)).toBe(true);

      const discErr: NotificationError = { kind: 'discarded' };
      expect(component.getErrorMessage(discErr)).toBe('Failed to load notifications');
      expect(component.isRetryableError(discErr)).toBe(false);

      const unkErr: NotificationError = { kind: 'unknown' };
      expect(component.getErrorMessage(unkErr)).toBe('Failed to load notifications');
      expect(component.isRetryableError(unkErr)).toBe(true);
    });

    it('renders load error banner and retries load on click', async () => {
      const { component, fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush({ title: 'Server Error' }, { status: 500, statusText: 'Server Error' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const banner = fixture.nativeElement.querySelector('p-message');
      expect(banner).toBeTruthy();
      expect(banner?.textContent).toContain('Failed to load notifications');

      const retryBtn = banner?.querySelector('button');
      expect(retryBtn).toBeTruthy();
      if (retryBtn instanceof HTMLElement) {
        retryBtn.click();
      }
      fixture.detectChanges();

      const req2 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      expect(req2).toBeTruthy();
      req2.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.facade.error()).toBeNull();
    });
  });
}
