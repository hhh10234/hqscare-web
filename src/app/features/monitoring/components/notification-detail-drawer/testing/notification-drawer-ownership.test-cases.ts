import { describe, expect, it } from 'vitest';
import type { DrawerTestContext } from './notification-drawer.test-support';

/**
 * Registers drawer reference capture, fail-closed guards, and dismiss deduplication test cases.
 *
 * @param getContext - Lazy accessor returning the active DrawerTestContext.
 */
export function registerDrawerGuardsTests(getContext: () => DrawerTestContext): void {
  describe('drawer owned reference guards and dismiss idempotency', () => {
    it('captures exact 2 owned references on onDrawerShow when matching elements exist', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      expect(container).toBeInstanceOf(HTMLElement);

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
      expect(mask).toBeInstanceOf(HTMLElement);

      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(true);
      expect(drawer.cachedContainerRef).toBe(container);
      expect(drawer.cachedMaskRef).toBe(mask);
    });

    it('fails closed when owned references are ambiguous (multiple masks)', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      fixture.detectChanges();

      const drawer = getDrawerInstance();

      const extraMask = document.createElement('div');
      extraMask.style.setProperty('--app-notif-detail-mask-id', drawer.instanceId);
      document.body.appendChild(extraMask);

      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(false);
      expect(drawer.cachedContainerRef).toBeNull();
      expect(drawer.cachedMaskRef).toBeNull();
    });

    it('fails closed when container is missing', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      const container = document.body.querySelector(
        `.app-notif-detail-drawer-container-${drawer.instanceId}`,
      );
      expect(container).toBeInstanceOf(HTMLElement);
      container?.remove();

      drawer.onDrawerShow();
      expect(drawer.hasValidOwnedRefs).toBe(false);
      expect(drawer.cachedContainerRef).toBeNull();
      expect(drawer.cachedMaskRef).toBeNull();
    });

    it('emits closeRequest at most once on beginClose and handles duplicate onHide/visibleChange', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      fixture.detectChanges();

      const drawer = getDrawerInstance();

      drawer.beginClose(true);
      expect(host.closeRequestEmitted).toBe(true);
      expect(drawer.currentOverlayState).toBe('closing');
      expect(drawer.isEffectiveVisible).toBe(false);

      // Duplicate beginClose or onHide calls must not re-emit closeRequest
      host.closeRequestEmitted = false;
      drawer.beginClose(true);
      drawer.onPrimeDrawerHide();
      drawer.onVisibleChange(false);
      expect(host.closeRequestEmitted).toBe(false);
    });

    it('does not dismiss when selection is unchanged upon incidental input reevaluation', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      host.closeCycle.set(1);
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      expect(drawer.currentOverlayState).toBe('open');

      // Incidental closeCycle re-evaluation with same selectedId
      host.closeCycle.set(2);
      fixture.detectChanges();

      expect(drawer.currentOverlayState).toBe('open');
      expect(host.closeRequestEmitted).toBe(false);
    });
  });
}
