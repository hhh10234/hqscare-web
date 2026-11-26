import { describe, expect, it, vi } from 'vitest';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import type { LoadStoreTestContext } from './notifications-load-store.test-support';

/**
 * Registers guarded error normalization test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreErrorsTests(getContext: () => LoadStoreTestContext): void {
  describe('guarded error normalization', () => {
    it('invokes normalizer exactly once with raw error on owning authorized settlement', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const normSpy = vi.fn().mockReturnValue({ kind: 'unknown' as const });
      const rawErr = new Error('transport failure');
      const res = store.settleRawError(begin.ticket, rawErr, normSpy);

      expect(res).toStrictEqual({ kind: 'error', error: { kind: 'unknown' } });
      expect(normSpy).toHaveBeenCalledTimes(1);
      expect(normSpy).toHaveBeenCalledWith(rawErr);
    });

    it('discards old ticket without invoking normalizer when session transitions to anonymous', () => {
      const { sessionStateSignal, roleSignal, store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      sessionStateSignal.set('anonymous');
      roleSignal.set(null);

      const normSpy = vi.fn<(raw: unknown) => NotificationError>();
      const res = store.settleRawError(begin.ticket, new Error('transport failure'), normSpy);

      expect(res).toStrictEqual({ kind: 'discarded' });
      expect(normSpy).not.toHaveBeenCalled();
    });
  });
}
