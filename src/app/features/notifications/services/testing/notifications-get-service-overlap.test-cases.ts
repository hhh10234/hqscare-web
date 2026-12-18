import { describe, expect, it } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import {
  assertPublicState,
  createDeferred,
  createSamplePage,
  type GetServiceTestContext,
  settleDeferred,
} from './notifications-get-service.test-support';

/**
 * Registers data-driven SAME-intent overlap matrix test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceOverlapTests(getContext: () => GetServiceTestContext): void {
  describe('data-driven SAME-intent overlap matrix', () => {
    type Action = 'resolve' | 'reject';
    type Stage = 'pending' | 'success' | 'error';
    const OVERLAP_MATRIX: readonly [Action, Stage][] = [
      ['resolve', 'pending'],
      ['reject', 'pending'],
      ['resolve', 'success'],
      ['reject', 'success'],
      ['resolve', 'error'],
      ['reject', 'error'],
    ];

    it.each(OVERLAP_MATRIX)(
      'discards older request R1 when R1 does %s while newer R2 is %s without calling normalizer for stale rejection',
      async (r1Action, r2Stage) => {
        const { invokeMock, service } = getContext();
        let r1NormalizerReached = false;
        const rawError = new Error('stale-r1-network-failure');
        const r1Error = new Proxy(rawError, {
          get(target, prop, receiver) {
            r1NormalizerReached = true;
            return Reflect.get(target, prop, receiver);
          },
          getPrototypeOf(target) {
            r1NormalizerReached = true;
            return Reflect.getPrototypeOf(target);
          },
        });

        const d1 = createDeferred<PaginatedListOfNotificationDto>();
        const d2 = createDeferred<PaginatedListOfNotificationDto>();
        invokeMock.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);

        const p1 = service.loadNotifications();
        const p2 = service.loadNotifications();
        const page1 = createSamplePage('page-r1');
        const page2 = createSamplePage('page-r2');

        if (r2Stage === 'pending') {
          settleDeferred(d1, r1Action, page1, r1Error);
          expect(await p1).toStrictEqual({ kind: 'discarded' });
          if (r1Action === 'reject') {
            expect(r1NormalizerReached).toBe(false);
          }
          assertPublicState(service, { loading: true, page: null, error: null });

          d2.resolve(page2);
          const outcome2 = await p2;
          expect(outcome2).toStrictEqual({ kind: 'success', page: page2 });
          if (outcome2.kind === 'success') {
            expect(outcome2.page).toBe(page2);
          }
          assertPublicState(service, { loading: false, page: page2, error: null });
          expect(service.notificationsPage()).toBe(page2);
        } else if (r2Stage === 'success') {
          d2.resolve(page2);
          const outcome2 = await p2;
          expect(outcome2).toStrictEqual({ kind: 'success', page: page2 });
          if (outcome2.kind === 'success') {
            expect(outcome2.page).toBe(page2);
          }
          assertPublicState(service, { page: page2, loading: false, error: null });
          expect(service.notificationsPage()).toBe(page2);

          settleDeferred(d1, r1Action, page1, r1Error);
          expect(await p1).toStrictEqual({ kind: 'discarded' });
          if (r1Action === 'reject') {
            expect(r1NormalizerReached).toBe(false);
          }
          assertPublicState(service, { page: page2, loading: false, error: null });
          expect(service.notificationsPage()).toBe(page2);
        } else {
          const r2Error = new Error('error on r2');
          d2.reject(r2Error);
          expect(await p2).toStrictEqual({ kind: 'error', error: { kind: 'unknown' } });
          assertPublicState(service, { error: { kind: 'unknown' }, loading: false, page: null });

          settleDeferred(d1, r1Action, page1, r1Error);
          expect(await p1).toStrictEqual({ kind: 'discarded' });
          if (r1Action === 'reject') {
            expect(r1NormalizerReached).toBe(false);
          }
          assertPublicState(service, { error: { kind: 'unknown' }, loading: false, page: null });
        }
      },
    );
  });
}
