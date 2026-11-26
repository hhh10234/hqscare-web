import { describe, expect, it, vi } from 'vitest';
import type { DrawerTestContext, ObserveCallRecord } from './notification-drawer.test-support';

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
  });
}
