import { describe, expect, it } from 'vitest';
import type { OpenStoreTestContext } from './notifications-open-store.test-support';

/**
 * Registers initialization and state machine defaults test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerOpenStoreInitializationTests(getContext: () => OpenStoreTestContext): void {
  describe('initialization and state machine defaults', () => {
    it('initializes with idle selection state', () => {
      const { store } = getContext();
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
    });
  });
}
