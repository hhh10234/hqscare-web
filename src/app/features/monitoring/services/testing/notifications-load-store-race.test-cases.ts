import { describe, expect, it, vi } from 'vitest';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import {
  createSamplePage,
  expectFullPublicState,
  type LoadStoreTestContext,
  settleTicket,
} from './notifications-load-store.test-support';

/**
 * Registers ticket ownership and race prevention test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreRaceTests(getContext: () => LoadStoreTestContext): void {
  describe('ticket ownership and race prevention', () => {
    type Action = 'success' | 'error';
    type Stage = 'pending' | 'success' | 'error';
    const OVERLAP_MATRIX: readonly [Action, Stage][] = [
      ['success', 'pending'],
      ['error', 'pending'],
      ['success', 'success'],
      ['error', 'success'],
      ['success', 'error'],
      ['error', 'error'],
    ];

    it.each(OVERLAP_MATRIX)(
      'discards older ticket when older performs %s and newer request is %s',
      (action, stage) => {
        const { store } = getContext();
        const begin1 = store.beginLoad();
        const begin2 = store.beginLoad();
        expect(begin1.kind).toBe('proceed');
        expect(begin2.kind).toBe('proceed');
        if (begin1.kind !== 'proceed' || begin2.kind !== 'proceed') return;

        const page1 = createSamplePage('p1');
        const page2 = createSamplePage('p2');
        const err1: NotificationError = { kind: 'unknown' };
        const err2: NotificationError = {
          kind: 'handled',
          status: 500,
          retryAfter: null,
          errorCode: 'SERVER_ERROR',
          traceId: 'trace-r2',
        };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err1);

        if (stage === 'pending') {
          const res1 = settleTicket(store, begin1.ticket, action, page1, err1, normSpy);
          expect(res1).toBe('discarded');
          expect(normSpy).not.toHaveBeenCalled();
          expectFullPublicState(store, { loading: true, notificationsPage: null, error: null });

          const res2 = store.settleSuccess(begin2.ticket, page2);
          expect(res2).toBe('accepted');
          expectFullPublicState(store, { notificationsPage: page2, loading: false }, page2);
        } else if (stage === 'success') {
          const res2 = store.settleSuccess(begin2.ticket, page2);
          expect(res2).toBe('accepted');
          expectFullPublicState(store, { notificationsPage: page2, loading: false }, page2);

          const res1 = settleTicket(store, begin1.ticket, action, page1, err1, normSpy);
          expect(res1).toBe('discarded');
          expect(normSpy).not.toHaveBeenCalled();
          expectFullPublicState(
            store,
            { notificationsPage: page2, loading: false, error: null },
            page2,
          );
        } else {
          const normSpy2 = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err2);
          const res2 = store.settleRawError(begin2.ticket, new Error('r2 error'), normSpy2);
          expect(res2).toStrictEqual({ kind: 'error', error: err2 });
          expect(normSpy2).toHaveBeenCalledTimes(1);
          expectFullPublicState(store, { error: err2, loading: false, notificationsPage: null });

          const res1 = settleTicket(store, begin1.ticket, action, page1, err1, normSpy);
          expect(res1).toBe('discarded');
          expect(normSpy).not.toHaveBeenCalled();
          expectFullPublicState(store, { error: err2, loading: false, notificationsPage: null });
        }
      },
    );
  });
}
