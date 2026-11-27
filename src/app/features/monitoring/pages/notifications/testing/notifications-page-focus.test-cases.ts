import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';
import { NotificationDetailDrawer } from '@app/features/monitoring/components/notification-detail-drawer/notification-detail-drawer';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

/**
 * Registers teardown, focus restoration, fallback targets, and overlay lifecycle test cases.
 *
 * @param getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageLifecycleTests(getContext: () => NotificationsPageTestContext): void {
  describe('page teardown, focus restoration, and overlay lifecycle', () => {
    it('TC-13: closes drawer and restores focus to trigger element on teardownComplete for user-dismiss (Mutant 3 & 5)', async () => {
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

      const postReq = httpTesting.expectOne((r) => r.method === 'POST' && r.url.endsWith('/open'));
      postReq.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.facade.selectedId()).toBe('notif-1');

      // Move focus away to prove onTeardownComplete restores focus to rowBtn
      const tempFocusTarget = document.createElement('button');
      document.body.appendChild(tempFocusTarget);
      tempFocusTarget.focus();
      expect(document.activeElement).toBe(tempFocusTarget);
      expect(document.activeElement).not.toBe(rowBtn);

      // Trigger close
      component.onCloseRequest();
      fixture.detectChanges();

      // Selection and cached target are cleared immediately
      expect(component.facade.selectedId()).toBeNull();
      expect(component.currentOpenTarget).toBeNull();
      expect(component.closeReason).toBe('user-dismiss');

      // Drawer emits teardownComplete
      const drawerCycle = component.closeCycleSequence;
      component.onTeardownComplete({ closeCycle: drawerCycle });
      fixture.detectChanges();

      // Focus restored to rowBtn
      expect(document.activeElement).toBe(rowBtn);
      expect(component.closeReason).toBeNull();
      tempFocusTarget.remove();
    });

    it('TC-14: falls back to #notificationsListContainer when trigger element is detached on close', async () => {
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
      postReq.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Detach rowBtn from DOM before close completes
      if (rowBtn instanceof HTMLElement) {
        rowBtn.remove();
      }

      component.onCloseRequest();
      const drawerCycle = component.closeCycleSequence;
      component.onTeardownComplete({ closeCycle: drawerCycle });
      fixture.detectChanges();

      const fallback = document.getElementById('notificationsListContainer');
      expect(document.activeElement).toBe(fallback);
    });

    it('real Page -> Drawer teardown and focus integration restores focus via template output binding', async () => {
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
      expect(rowBtn).toBeInstanceOf(HTMLElement);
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

      const drawerDebug = fixture.debugElement.query(By.directive(NotificationDetailDrawer));
      expect(drawerDebug).toBeTruthy();
      const rawComp = drawerDebug.componentInstance;
      expect(rawComp instanceof NotificationDetailDrawer).toBe(true);
      if (!(rawComp instanceof NotificationDetailDrawer)) {
        throw new Error('Expected NotificationDetailDrawer');
      }
      const drawerComp = rawComp;

      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawerComp.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() ===
            drawerComp.instanceId
        ) {
          mask = child;
          break;
        }
      }
      expect(container).toBeInstanceOf(HTMLElement);
      expect(mask).toBeInstanceOf(HTMLElement);
      if (!(container instanceof HTMLElement) || !(mask instanceof HTMLElement)) {
        throw new Error('Expected container and mask');
      }

      drawerComp.onDrawerShow();
      expect(drawerComp.hasValidOwnedRefs).toBe(true);

      const closeBtnCandidate =
        container.querySelector('button.p-drawer-close-button') ??
        container.querySelector('button');
      expect(closeBtnCandidate).toBeInstanceOf(HTMLElement);
      if (!(closeBtnCandidate instanceof HTMLButtonElement)) {
        throw new Error('Expected close button in drawer');
      }
      const closeBtn = closeBtnCandidate;

      // Move focus inside the drawer to prove focus moves away from trigger before close
      closeBtn.focus();
      expect(document.activeElement).toBe(closeBtn);
      expect(document.activeElement).not.toBe(rowBtn);

      // Click actual installed PrimeNG close control
      closeBtn.click();
      expect(drawerComp.currentOverlayState).toBe('closing');
      expect(container.isConnected).toBe(true);
      expect(component.closeReason).toBe('user-dismiss');
      expect(document.activeElement).not.toBe(rowBtn);

      // Detach container to trigger MutationObserver in drawer and owned mask cleanup
      container.remove();

      // Wait for MutationObserver and teardownComplete emission through Angular template output binding
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 50));
      fixture.detectChanges();

      expect(mask.isConnected).toBe(false);
      expect(document.activeElement).toBe(rowBtn);
      expect(component.closeReason).toBeNull();
      expect(component.pendingCloseCycle).toBeNull();
    });

    it('real Page -> Drawer teardown falls back to #notificationsListContainer when trigger button is detached', async () => {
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
      post1.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      const drawerDebug = fixture.debugElement.query(By.directive(NotificationDetailDrawer));
      const rawComp = drawerDebug.componentInstance;
      expect(rawComp instanceof NotificationDetailDrawer).toBe(true);
      if (!(rawComp instanceof NotificationDetailDrawer)) {
        throw new Error('Expected NotificationDetailDrawer');
      }
      const drawerComp = rawComp;

      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawerComp.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() ===
            drawerComp.instanceId
        ) {
          mask = child;
          break;
        }
      }
      expect(container).toBeInstanceOf(HTMLElement);
      expect(mask).toBeInstanceOf(HTMLElement);
      if (!(container instanceof HTMLElement) || !(mask instanceof HTMLElement)) {
        throw new Error('Expected container and mask');
      }

      drawerComp.onDrawerShow();
      expect(drawerComp.hasValidOwnedRefs).toBe(true);

      const closeBtnCandidate =
        container.querySelector('button.p-drawer-close-button') ??
        container.querySelector('button');
      expect(closeBtnCandidate).toBeInstanceOf(HTMLElement);
      if (!(closeBtnCandidate instanceof HTMLButtonElement)) {
        throw new Error('Expected close button in drawer');
      }
      const closeBtn = closeBtnCandidate;

      // Move focus inside the drawer to prove focus away from trigger
      closeBtn.focus();
      expect(document.activeElement).toBe(closeBtn);
      expect(document.activeElement).not.toBe(rowBtn);

      // Detach trigger element before close to test fallback path
      if (rowBtn instanceof HTMLElement) {
        rowBtn.remove();
      }
      expect(rowBtn.isConnected).toBe(false);

      // Click actual installed PrimeNG close control
      closeBtn.click();

      expect(drawerComp.currentOverlayState).toBe('closing');
      expect(container.isConnected).toBe(true);
      expect(component.closeReason).toBe('user-dismiss');

      const fallback = document.getElementById('notificationsListContainer');
      expect(fallback).toBeInstanceOf(HTMLElement);
      expect(document.activeElement).not.toBe(fallback);

      // Detach container to trigger MutationObserver in drawer and owned mask cleanup
      container.remove();

      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 50));
      fixture.detectChanges();

      expect(mask.isConnected).toBe(false);
      expect(document.activeElement).toBe(fallback);
      expect(component.closeReason).toBeNull();
      expect(component.pendingCloseCycle).toBeNull();
    });

    it('suppresses focus restoration on teardownComplete when closeReason is context-reset', () => {
      const { component } = getContext();
      component.closeReason = 'context-reset';
      component.pendingCloseCycle = 5;
      const testBtn = document.createElement('button');
      document.body.appendChild(testBtn);
      component.activeTriggerElement = testBtn;

      component.onTeardownComplete({ closeCycle: 5 });

      expect(document.activeElement).not.toBe(testBtn);
      expect(component.closeReason).toBeNull();
      expect(component.pendingCloseCycle).toBeNull();
      testBtn.remove();
    });

    it('rejects teardownComplete when component is destroyed', () => {
      const { component } = getContext();
      component.closeReason = 'user-dismiss';
      component.pendingCloseCycle = 1;
      component.ngOnDestroy();

      component.onTeardownComplete({ closeCycle: 1 });
      expect(component.pendingCloseCycle).toBeNull();
    });

    it('rejects teardownComplete when selection is currently active', async () => {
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
      post1.flush({ targetAvailability: 'Unavailable' });
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      expect(component.facade.selectedId()).toBe('notif-1');
      component.closeReason = 'user-dismiss';
      const cycle = component.closeCycleSequence;
      component.pendingCloseCycle = cycle;

      // Emitting teardownComplete while selectedId is active must be rejected
      component.onTeardownComplete({ closeCycle: cycle });
      expect(component.pendingCloseCycle).toBe(cycle);
      expect(component.closeReason).toBe('user-dismiss');
    });

    it('rejects teardownComplete when pendingCloseCycle is null', () => {
      const { component } = getContext();
      component.pendingCloseCycle = null;
      component.closeReason = 'user-dismiss';

      component.onTeardownComplete({ closeCycle: 1 });
      expect(component.closeReason).toBe('user-dismiss');
    });

    it('TC-Focus-03: closing drawer via Escape key from close control completes teardown, restores trigger focus, and emits 0 extra POST requests', async () => {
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
      expect(rowBtn).toBeInstanceOf(HTMLElement);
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

      const drawerDebug = fixture.debugElement.query(By.directive(NotificationDetailDrawer));
      expect(drawerDebug).toBeTruthy();
      const rawComp = drawerDebug.componentInstance;
      expect(rawComp instanceof NotificationDetailDrawer).toBe(true);
      if (!(rawComp instanceof NotificationDetailDrawer)) {
        throw new Error('Expected NotificationDetailDrawer');
      }
      const drawerComp = rawComp;

      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawerComp.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() ===
            drawerComp.instanceId
        ) {
          mask = child;
          break;
        }
      }
      expect(container).toBeInstanceOf(HTMLElement);
      expect(mask).toBeInstanceOf(HTMLElement);
      if (!(container instanceof HTMLElement) || !(mask instanceof HTMLElement)) {
        throw new Error('Expected container and mask');
      }

      drawerComp.onDrawerShow();
      expect(drawerComp.hasValidOwnedRefs).toBe(true);

      const closeBtnCandidate =
        container.querySelector('button.p-drawer-close-button') ??
        container.querySelector('button');
      expect(closeBtnCandidate).toBeInstanceOf(HTMLElement);
      if (!(closeBtnCandidate instanceof HTMLButtonElement)) {
        throw new Error('Expected close button in drawer');
      }
      const closeBtn = closeBtnCandidate;

      // Verify initial focus was moved to close control automatically
      expect(document.activeElement).toBe(closeBtn);
      expect(document.activeElement).not.toBe(rowBtn);

      // Dispatch Escape keydown from child close control
      const escapeEvent = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      closeBtn.dispatchEvent(escapeEvent);
      fixture.detectChanges();

      expect(escapeEvent.defaultPrevented).toBe(true);
      expect(drawerComp.currentOverlayState).toBe('closing');
      expect(component.closeReason).toBe('user-dismiss');

      // Detach container to trigger MutationObserver in drawer and complete teardown
      container.remove();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 50));
      fixture.detectChanges();

      // Focus restored to row trigger button
      expect(mask.isConnected).toBe(false);
      expect(document.activeElement).toBe(rowBtn);
      expect(component.closeReason).toBeNull();
      expect(component.pendingCloseCycle).toBeNull();

      // Assert strictly 0 additional POST requests were dispatched
      httpTesting.expectNone((r) => r.method === 'POST');
    });
  });
}
