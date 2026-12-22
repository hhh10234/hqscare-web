import { TestBed } from '@angular/core/testing';
import { PrimeNG } from 'primeng/config';
import { describe, expect, it, vi } from 'vitest';
import type { DrawerTestContext, ObserveCallRecord } from './notification-drawer.test-support';

/**
 * Sends a cancelable Escape through the drawer's native event path.
 * @param target - Element from which the key event originates.
 * @returns {KeyboardEvent} The dispatched event for cancellation assertions.
 */
function dispatchEscape(target: HTMLElement): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    code: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

/**
 * Registers drawer overlay lifecycle, teardown completion, and modal cleanup test cases.
 *
 * @param getContext - Lazy accessor returning the active DrawerTestContext.
 */
export function registerDrawerLifecycleTests(getContext: () => DrawerTestContext): void {
  describe('drawer overlay lifecycle and teardown barrier', () => {
    it('emits teardownComplete with captured page close cycle token when container and mask are detached', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      host.closeCycle.set(42);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      drawer.onDrawerShow();
      drawer.beginClose(true);

      container.remove();
      mask.remove();

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(host.lastTeardownCycle).toBe(42);
      expect(host.teardownCallCount).toBe(1);
      expect(drawer.currentOverlayState).toBe('closed');
    });

    it('waits for container detachment before mask detachment (container-connected barrier)', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      host.closeCycle.set(10);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      const foreignMask = document.createElement('div');
      foreignMask.className = 'foreign-test-mask';
      document.body.appendChild(foreignMask);

      drawer.onDrawerShow();
      drawer.beginClose(true);

      // While container is still connected, teardown must NOT complete (connected-container barrier)
      expect(container.isConnected).toBe(true);
      expect(host.lastTeardownCycle).toBeNull();
      expect(drawer.currentOverlayState).toBe('closing');

      // Real container detachment: MutationObserver detects disconnection, destroyModal removes owned mask, leaves foreign mask untouched
      container.remove();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 30));

      expect(mask.isConnected).toBe(false);
      expect(foreignMask.isConnected).toBe(true);
      foreignMask.remove();
      expect(host.lastTeardownCycle).toBe(10);
      expect(drawer.currentOverlayState).toBe('closed');
    });

    it('serializes visual reopen when A -> B -> A selection occurs while closing', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-A');
      host.closeCycle.set(1);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      drawer.onDrawerShow();
      drawer.beginClose(true);

      // Switch to B then back to A while closing
      host.selectedId.set('notif-B');
      fixture.detectChanges();
      host.selectedId.set('notif-A');
      fixture.detectChanges();

      expect(drawer.isEffectiveVisible).toBe(false);

      container.remove();
      mask.remove();

      await new Promise((resolve) => setTimeout(resolve, 50));

      // Pending reopen suppresses teardownComplete emission to prevent stealing focus
      expect(host.lastTeardownCycle).toBeNull();
      expect(drawer.isEffectiveVisible).toBe(true);
      expect(drawer.currentOverlayState).toBe('open');
    });

    it('arms close cycle before hiding effective visibility when selectedId transitions from open to null', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-order-null');
      host.closeCycle.set(401);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(true);
      expect(drawer.isEffectiveVisible).toBe(true);
      expect(drawer.currentOverlayState).toBe('open');

      const capturedCalls: ObserveCallRecord[] = [];
      const originalObserve = MutationObserver.prototype.observe;
      const observeSpy = vi
        .spyOn(MutationObserver.prototype, 'observe')
        .mockImplementation(function (
          this: MutationObserver,
          target: Node,
          options?: MutationObserverInit,
        ) {
          if (target === document.body) {
            capturedCalls.push({
              target,
              options,
              isEffectiveVisible: drawer.isEffectiveVisible,
              hasValidOwnedRefs: drawer.hasValidOwnedRefs,
              currentOverlayState: drawer.currentOverlayState,
              cachedContainerRef: drawer.cachedContainerRef,
              cachedMaskRef: drawer.cachedMaskRef,
            });
          }
          return originalObserve.call(this, target, options);
        });

      try {
        host.selectedId.set(null);
        fixture.detectChanges();

        expect(capturedCalls.length).toBeGreaterThanOrEqual(1);
        const callAtArm = capturedCalls[0];
        expect(callAtArm.isEffectiveVisible).toBe(true);
        expect(callAtArm.currentOverlayState).toBe('closing');
        expect(callAtArm.hasValidOwnedRefs).toBe(true);
        expect(callAtArm.cachedContainerRef).toBe(container);
        expect(callAtArm.cachedMaskRef).toBe(mask);
      } finally {
        observeSpy.mockRestore();
      }

      expect(drawer.isEffectiveVisible).toBe(false);
      expect(drawer.currentOverlayState).toBe('closing');
      expect(host.closeRequestEmitted).toBe(false);

      container.remove();
      mask.remove();

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(host.lastTeardownCycle).toBe(401);
      expect(drawer.currentOverlayState).toBe('closed');
      expect(drawer.hasValidOwnedRefs).toBe(false);
      expect(drawer.cachedContainerRef).toBeNull();
      expect(drawer.cachedMaskRef).toBeNull();
    });

    it('arms close cycle before hiding effective visibility when selectedId transitions from open to different ID', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-order-diff-1');
      host.closeCycle.set(402);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(true);
      expect(drawer.isEffectiveVisible).toBe(true);
      expect(drawer.currentOverlayState).toBe('open');

      const capturedCalls: ObserveCallRecord[] = [];
      const originalObserve = MutationObserver.prototype.observe;
      const observeSpy = vi
        .spyOn(MutationObserver.prototype, 'observe')
        .mockImplementation(function (
          this: MutationObserver,
          target: Node,
          options?: MutationObserverInit,
        ) {
          if (target === document.body) {
            capturedCalls.push({
              target,
              options,
              isEffectiveVisible: drawer.isEffectiveVisible,
              hasValidOwnedRefs: drawer.hasValidOwnedRefs,
              currentOverlayState: drawer.currentOverlayState,
              cachedContainerRef: drawer.cachedContainerRef,
              cachedMaskRef: drawer.cachedMaskRef,
            });
          }
          return originalObserve.call(this, target, options);
        });

      try {
        host.selectedId.set('notif-order-diff-2');
        fixture.detectChanges();

        expect(capturedCalls.length).toBeGreaterThanOrEqual(1);
        const callAtArm = capturedCalls[0];
        expect(callAtArm.isEffectiveVisible).toBe(true);
        expect(callAtArm.currentOverlayState).toBe('closing');
        expect(callAtArm.hasValidOwnedRefs).toBe(true);
        expect(callAtArm.cachedContainerRef).toBe(container);
        expect(callAtArm.cachedMaskRef).toBe(mask);
      } finally {
        observeSpy.mockRestore();
      }

      expect(drawer.isEffectiveVisible).toBe(false);
      expect(drawer.currentOverlayState).toBe('closing');
      expect(host.closeRequestEmitted).toBe(false);

      container.remove();
      mask.remove();

      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(host.lastTeardownCycle).toBeNull();
      expect(drawer.isEffectiveVisible).toBe(true);
      expect(drawer.currentOverlayState).toBe('open');
    });

    it('fails closed on mask ownership mismatch in checkDisconnection without destroying modal or emitting completion', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      host.closeCycle.set(77);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      drawer.onDrawerShow();
      drawer.beginClose(true);

      // Tamper with primeDrawer mask reference to create an ownership mismatch
      const foreignMask = document.createElement('div');
      const primeDrawer = drawer.primeDrawerRef;
      if (primeDrawer) {
        primeDrawer.mask = foreignMask;
      }

      container.remove();
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Must fail closed without emitting teardown
      expect(host.lastTeardownCycle).toBeNull();
      foreignMask.remove();
      mask.remove();
    });

    it('destroy while OPEN leaves neither owned mask nor body-lock residue and emits no completion', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(true);

      // Destroy component while OPEN
      drawer.ngOnDestroy();

      expect(mask.isConnected).toBe(false);
      expect(document.body.classList.contains('p-overflow-hidden')).toBe(false);
      expect(host.lastTeardownCycle).toBeNull();

      // Late onDrawerShow callback must not repopulate refs
      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(false);
      expect(drawer.cachedContainerRef).toBeNull();
    });

    it('destroy while CLOSING leaves neither owned mask nor body-lock residue and emits no completion', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      host.closeCycle.set(99);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      let mask: HTMLElement | null = null;
      for (const child of Array.from(document.body.children)) {
        if (
          child instanceof HTMLElement &&
          child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === drawer.instanceId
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

      drawer.onDrawerShow();
      drawer.beginClose(true);

      // Destroy component while CLOSING
      drawer.ngOnDestroy();

      expect(mask.isConnected).toBe(false);
      expect(document.body.classList.contains('p-overflow-hidden')).toBe(false);
      expect(host.lastTeardownCycle).toBeNull();
    });

    it('onDrawerShow does nothing when overlayState is closed', () => {
      const { getDrawerInstance } = getContext();
      const drawer = getDrawerInstance();
      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(false);
    });

    it('cleans up resources and disconnects active observer on ngOnDestroy', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      drawer.onDrawerShow();

      drawer.ngOnDestroy();
      expect(drawer.currentOverlayState).toBe('closed');
      expect(drawer.cachedContainerRef).toBeNull();
      expect(drawer.cachedMaskRef).toBeNull();
    });

    it('TC-Focus-01: focuses the shell for valid ownership and preserves opener focus for ambiguous ownership', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      const drawer = getDrawerInstance();
      const containerClass = 'app-notif-detail-drawer-container-' + drawer.instanceId;
      const opener = document.createElement('button');
      const duplicate = document.createElement('div');
      duplicate.className = containerClass;
      document.body.append(opener);

      try {
        opener.focus();
        host.selectedId.set('notif-focus-01');
        await fixture.whenStable();

        const shell = document.body.querySelector<HTMLElement>('.' + containerClass);
        if (!shell) throw new Error('Expected the drawer shell');
        expect(drawer.hasValidOwnedRefs).toBe(true);
        expect(drawer.cachedContainerRef).toBe(shell);
        expect(drawer.cachedMaskRef?.isConnected).toBe(true);
        expect(drawer.boundContainerRef).toBe(shell);
        expect(drawer.isContainerKeydownListenerActive).toBe(true);
        expect(shell.getAttribute('tabindex')).toBe('-1');
        expect(document.activeElement).toBe(shell);

        host.selectedId.set(null);
        await fixture.whenStable();
        await vi.waitFor(() => expect(drawer.currentOverlayState).toBe('closed'));

        document.body.append(duplicate);
        opener.focus();
        host.selectedId.set('notif-focus-01-ambiguous');
        await fixture.whenStable();

        expect(document.body.querySelectorAll('.' + containerClass)).toHaveLength(2);
        expect(drawer.isEffectiveVisible).toBe(true);
        expect(drawer.hasValidOwnedRefs).toBe(false);
        expect(drawer.boundContainerRef).toBeNull();
        expect(drawer.isContainerKeydownListenerActive).toBe(false);
        expect(document.activeElement).toBe(opener);
      } finally {
        duplicate.remove();
        opener.remove();
      }
    });

    it('TC-Focus-02: captures Escape before it reaches the child close control and requests close once', async () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-focus-02');
      await fixture.whenStable();

      const drawer = getDrawerInstance();
      const shell = drawer.cachedContainerRef;
      const closeButton = shell?.querySelector<HTMLButtonElement>('.p-drawer-close-button button');
      if (!shell || !closeButton) throw new Error('Expected the owned shell and its close button');

      expect(drawer.hasValidOwnedRefs).toBe(true);
      expect(drawer.currentOverlayState).toBe('open');
      expect(document.activeElement).toBe(shell);
      closeButton.focus();
      expect(document.activeElement).toBe(closeButton);

      const childKeydown = vi.fn();
      const closeRequest = vi.spyOn(drawer.closeRequest, 'emit');
      closeButton.addEventListener('keydown', childKeydown);
      try {
        expect(dispatchEscape(closeButton).defaultPrevented).toBe(true);
        expect(childKeydown).not.toHaveBeenCalled();
        expect(drawer.currentOverlayState).toBe('closing');
        expect(host.closeRequestEmitted).toBe(true);

        dispatchEscape(closeButton);
        expect(childKeydown).toHaveBeenCalledTimes(1);
        expect(closeRequest).toHaveBeenCalledTimes(1);
      } finally {
        closeButton.removeEventListener('keydown', childKeydown);
        closeRequest.mockRestore();
      }
    });

    it.each(['self', 'body'])(
      'TC-Focus-04: releases the old shell on close, focuses the reopened shell, and cleans up on destroy (append to %s)',
      async (appendTo) => {
        const { fixture, host, getDrawerInstance } = getContext();
        const drawer = getDrawerInstance();
        TestBed.inject(PrimeNG).overlayAppendTo.set(appendTo);
        host.closeCycle.set(404);
        host.selectedId.set('notif-focus-04');
        await fixture.whenStable();

        const shell = drawer.cachedContainerRef;
        const mask = drawer.cachedMaskRef;
        if (!shell || !mask) throw new Error('Expected the owned shell and mask');
        expect(shell.parentElement === document.body).toBe(appendTo === 'body');
        expect(document.activeElement).toBe(shell);
        expect(drawer.isContainerKeydownListenerActive).toBe(true);
        expect(drawer.boundContainerRef).toBe(shell);

        host.selectedId.set(null);
        await fixture.whenStable();
        await vi.waitFor(() => expect(host.lastTeardownCycle).toBe(404));

        expect(host.teardownCallCount).toBe(1);
        expect(drawer.currentOverlayState).toBe('closed');
        expect(shell.isConnected).toBe(false);
        expect(mask.isConnected).toBe(false);
        expect(drawer.isContainerKeydownListenerActive).toBe(false);
        expect(drawer.boundContainerRef).toBeNull();
        expect(dispatchEscape(shell).defaultPrevented).toBe(false);
        expect(host.closeRequestEmitted).toBe(false);

        host.selectedId.set('notif-focus-04');
        await fixture.whenStable();

        const reopenedShell = drawer.cachedContainerRef;
        const reopenedMask = drawer.cachedMaskRef;
        if (!reopenedShell || !reopenedMask)
          throw new Error('Expected the reopened shell and mask');
        expect(reopenedShell).not.toBe(shell);
        expect(drawer.hasValidOwnedRefs).toBe(true);
        expect(document.activeElement).toBe(reopenedShell);
        expect(reopenedShell.getAttribute('tabindex')).toBe('-1');
        expect(drawer.isContainerKeydownListenerActive).toBe(true);
        expect(drawer.boundContainerRef).toBe(reopenedShell);
        expect(dispatchEscape(shell).defaultPrevented).toBe(false);
        expect(drawer.currentOverlayState).toBe('open');

        fixture.destroy();

        expect(reopenedShell.isConnected).toBe(false);
        expect(reopenedMask.isConnected).toBe(false);
        expect(drawer.isContainerKeydownListenerActive).toBe(false);
        expect(drawer.boundContainerRef).toBeNull();
        expect(dispatchEscape(reopenedShell).defaultPrevented).toBe(false);
        expect(host.closeRequestEmitted).toBe(false);
        expect(host.teardownCallCount).toBe(1);
      },
    );
  });
}
