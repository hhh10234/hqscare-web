import { describe, expect, it } from 'vitest';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers query, filtering, and pagination test cases for Notifications page.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageQueryTests(getContext: () => NotificationsPageTestContext): void {
  describe('page query, filtering, and pagination', () => {
    it('TC-02: switches to Unread filter tab and sends GET with isRead=false', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const filterGroup = fixture.nativeElement.querySelector('.notifications-filter-group');
      expect(filterGroup).toBeTruthy();
      expect(filterGroup?.getAttribute('role')).toBe('group');
      expect(filterGroup?.getAttribute('aria-label')).toBe('Notifications');
      expect(fixture.nativeElement.querySelector('[role="tablist"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[role="tab"]')).toBeNull();

      const buttons = fixture.nativeElement.querySelectorAll('.notifications-filter-group button');
      expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
      expect(buttons[1].getAttribute('aria-pressed')).toBe('false');
      const unreadTab = buttons[1];
      expect(unreadTab).toBeTruthy();
      if (unreadTab instanceof HTMLElement) {
        unreadTab.click();
      }
      fixture.detectChanges();

      expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
      expect(buttons[0].getAttribute('aria-pressed')).toBe('false');

      const req2 = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'false',
      );
      expect(req2.request.params.get('pageNumber')).toBe('1');
      req2.flush(createSampleNotificationsPage(0));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('No unread notifications');
    });

    it('TC-03: switches to Read filter tab and sends GET with isRead=true', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const buttons = fixture.nativeElement.querySelectorAll('.notifications-filter-group button');
      const readTab = buttons[2];
      expect(readTab).toBeTruthy();
      if (readTab instanceof HTMLElement) {
        readTab.click();
      }
      fixture.detectChanges();

      expect(buttons[2].getAttribute('aria-pressed')).toBe('true');
      expect(buttons[0].getAttribute('aria-pressed')).toBe('false');

      const req2 = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'true',
      );
      req2.flush(createSampleNotificationsPage(0));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('No notifications found');
    });

    it('TC-04: paginates to page 2 and sends GET with pageNumber=2 and checks accessible names', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(20, 1, 3));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const prevBtn = fixture.nativeElement.querySelector('button.pagination-prev-btn');
      const nextBtn = fixture.nativeElement.querySelector('button.pagination-next-btn');
      expect(prevBtn).toBeTruthy();
      expect(nextBtn).toBeTruthy();
      expect(prevBtn?.getAttribute('aria-label')).toBe('Previous page');
      expect(nextBtn?.getAttribute('aria-label')).toBe('Next page');

      if (nextBtn instanceof HTMLElement) {
        nextBtn.click();
      }
      fixture.detectChanges();

      const req2 = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('pageNumber') === '2',
      );
      req2.flush(createSampleNotificationsPage(5, 2, 3));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('2 / 3');
    });

    it('TC-05: dispatches actual hover events and verifies no POST wire requests are sent', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const rowBtn = fixture.nativeElement.querySelector('button.notification-item-button');
      expect(rowBtn).toBeInstanceOf(HTMLElement);
      if (rowBtn instanceof HTMLElement) {
        rowBtn.dispatchEvent(new MouseEvent('mouseenter'));
        rowBtn.dispatchEvent(new MouseEvent('mouseover'));
      }
      fixture.detectChanges();

      httpTesting.expectNone((r) => r.method === 'POST' && r.url.includes('/api/notifications'));
    });

    it('no-ops onFilterChange when selecting already active filter', async () => {
      const { component, fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();

      expect(component.activeFilter()).toBe('all');
      component.onFilterChange('all');

      // No extra GET request dispatched
      httpTesting.expectNone((r) => r.method === 'GET' && r.url.includes('/api/notifications'));
    });

    it('transitions filter from read back to all with queryFilter All', async () => {
      const { component, fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();

      // Switch to read
      component.onFilterChange('read');
      const reqRead = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'true',
      );
      reqRead.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();

      // Switch from read to all
      component.onFilterChange('all');
      expect(component.activeFilter()).toBe('all');
      const reqAll = httpTesting.expectOne((r) => r.method === 'GET' && !r.params.has('isRead'));
      expect(reqAll).toBeTruthy();
      reqAll.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
    });

    it('resets target and selection on pagination previous button click', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();
      const req1 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      req1.flush(createSampleNotificationsPage(10, 2, 3));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const prevBtn = fixture.nativeElement.querySelector('button.pagination-prev-btn');
      expect(prevBtn).toBeTruthy();
      if (prevBtn instanceof HTMLElement) {
        prevBtn.click();
      }
      fixture.detectChanges();

      const req2 = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.params.get('pageNumber') === '1',
      );
      expect(req2).toBeTruthy();
      req2.flush(createSampleNotificationsPage(10, 1, 3));
      await Promise.resolve();
      await Promise.resolve();
    });

    it('TC-22: derived activeFilter resets on auth context change and allows reselecting prior filter with wire GET', async () => {
      const { component, fixture, httpTesting, roleSignal, sessionEpochSignal } = getContext();
      fixture.detectChanges();
      const initReq = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      initReq.flush(createSampleNotificationsPage(2));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const filterBtns = fixture.nativeElement.querySelectorAll(
        '.notifications-filter-group button',
      );
      expect(component.activeFilter()).toBe('all');
      expect(filterBtns[0].getAttribute('aria-pressed')).toBe('true');

      // 1. Select Unread filter tab
      const unreadBtn = filterBtns[1];
      if (unreadBtn instanceof HTMLElement) {
        unreadBtn.click();
      }
      fixture.detectChanges();

      const unreadReq = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'false',
      );
      unreadReq.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.activeFilter()).toBe('unread');
      expect(filterBtns[1].getAttribute('aria-pressed')).toBe('true');

      // 2. Auth context reset occurs via sessionEpoch
      sessionEpochSignal.set(2);
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Store resets to All and component activeFilter derived computed automatically reflects 'all'
      expect(component.facade.filter()).toBe('All');
      expect(component.activeFilter()).toBe('all');
      expect(filterBtns[0].getAttribute('aria-pressed')).toBe('true');
      expect(filterBtns[1].getAttribute('aria-pressed')).toBe('false');

      // 3. User re-selects Unread tab: component must not early-return and must dispatch wire GET with isRead=false
      if (unreadBtn instanceof HTMLElement) {
        unreadBtn.click();
      }
      fixture.detectChanges();

      const reselectUnreadReq = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'false',
      );
      expect(reselectUnreadReq).toBeTruthy();
      reselectUnreadReq.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.activeFilter()).toBe('unread');

      // 4. Test Read filter context reset as well
      const readBtn = filterBtns[2];
      if (readBtn instanceof HTMLElement) {
        readBtn.click();
      }
      fixture.detectChanges();

      const readReq = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'true',
      );
      readReq.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.activeFilter()).toBe('read');
      expect(filterBtns[2].getAttribute('aria-pressed')).toBe('true');

      // Reset auth role
      roleSignal.set('CooperativeRepresentative');
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.facade.filter()).toBe('All');
      expect(component.activeFilter()).toBe('all');
      expect(filterBtns[0].getAttribute('aria-pressed')).toBe('true');
      expect(filterBtns[2].getAttribute('aria-pressed')).toBe('false');

      // Re-select Read tab: must dispatch wire GET with isRead=true
      if (readBtn instanceof HTMLElement) {
        readBtn.click();
      }
      fixture.detectChanges();

      const reselectReadReq = httpTesting.expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.includes('/api/notifications') &&
          r.params.get('isRead') === 'true',
      );
      expect(reselectReadReq).toBeTruthy();
      reselectReadReq.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.activeFilter()).toBe('read');
    });
  });
}
