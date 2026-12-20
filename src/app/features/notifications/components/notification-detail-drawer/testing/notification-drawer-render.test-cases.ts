import { describe, expect, it } from 'vitest';
import type { DrawerTestContext } from './notification-drawer.test-support';

/**
 * Registers drawer initialization and default visibility test cases.
 *
 * @param getContext - Lazy accessor returning the active DrawerTestContext.
 */
export function registerDrawerInitializationTests(getContext: () => DrawerTestContext): void {
  describe('drawer initialization and visibility state', () => {
    it('instantiates in closed state initially without silent returns', () => {
      const { getDrawerInstance } = getContext();
      const drawer = getDrawerInstance();
      expect(drawer.currentOverlayState).toBe('closed');
      expect(drawer.isEffectiveVisible).toBe(false);
    });

    it('opens and updates effectiveVisible when selectedId is set', () => {
      const { fixture, host, getDrawerInstance } = getContext();
      host.selectedId.set('notif-1');
      fixture.detectChanges();

      const drawer = getDrawerInstance();
      expect(drawer.currentOverlayState).toBe('open');
      expect(drawer.isEffectiveVisible).toBe(true);
    });

    it('renders loading state when openLoading is true', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-1');
      host.openLoading.set(true);
      fixture.detectChanges();

      const statusEl = document.querySelector('[role="status"][aria-busy="true"]');
      expect(statusEl).toBeTruthy();
    });

    it('renders generic unavailable message when detailState is unavailable or safeDetail is null', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-1');
      host.detailState.set('unavailable');
      host.safeDetail.set(null);
      fixture.detectChanges();

      const msg = document.querySelector('.unavailable-message');
      expect(msg).toBeTruthy();
      expect(msg?.textContent?.trim()).toContain('Detail unavailable');
    });
  });
}
