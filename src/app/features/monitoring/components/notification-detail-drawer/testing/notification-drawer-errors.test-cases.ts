import { describe, expect, it } from 'vitest';
import type { DrawerTestContext } from './notification-drawer.test-support';

/**
 * Registers drawer error rendering, message mapping, and retry request test cases.
 *
 * @param getContext - Lazy accessor returning the active DrawerTestContext.
 */
export function registerDrawerErrorsTests(getContext: () => DrawerTestContext): void {
  describe('drawer error states and retry request dispatch', () => {
    it('renders error state and emits retryRequest on retry click for retryable error', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-1');
      host.openError.set({ kind: 'http', status: 500, errorCode: 'InternalError', traceId: null });
      fixture.detectChanges();

      expect(document.body.querySelector('p-message')).toBeTruthy();
      expect(document.body.textContent).toContain('Failed to load details');
      const retryBtn = document.body.querySelector('button.p-button-outlined');
      expect(retryBtn).toBeTruthy();
      expect(retryBtn instanceof HTMLElement).toBe(true);
      if (retryBtn instanceof HTMLElement) {
        retryBtn.click();
      }
      expect(host.retryRequestEmitted).toBe(true);
    });

    it('renders non-retryable error without retry button for unauthorized/forbidden', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-1');
      host.openError.set({
        kind: 'http',
        status: 403,
        errorCode: 'FORBIDDEN',
        traceId: null,
      });
      fixture.detectChanges();

      expect(document.body.textContent).toContain(
        'You do not have permission to view this notification',
      );
      const retryBtn = document.body.querySelector('button.p-button-outlined');
      expect(retryBtn).toBeNull();
    });

    it('maps timeout and rate-limited error variants', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-1');
      host.openError.set({ kind: 'timeout' });
      fixture.detectChanges();
      expect(document.body.textContent).toContain('Request timed out');

      host.openError.set({
        kind: 'handled',
        status: 429,
        retryAfter: 5,
        errorCode: 'RATE_LIMIT',
        traceId: null,
      });
      fixture.detectChanges();
      expect(document.body.textContent).toContain('Too many requests, please try again later');
    });
  });
}
