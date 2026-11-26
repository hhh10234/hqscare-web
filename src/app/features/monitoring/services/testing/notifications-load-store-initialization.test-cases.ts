import { describe, expect, it } from 'vitest';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import {
  createSamplePage,
  expectFullPublicState,
  type LoadStoreTestContext,
} from './notifications-load-store.test-support';

/**
 * Registers initialization, happy-path beginLoad, and valid settlement test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreInitializationTests(getContext: () => LoadStoreTestContext): void {
  describe('initialization, happy path beginLoad, and valid settlements', () => {
    it('initializes with idle snapshot state', () => {
      const { store } = getContext();
      expectFullPublicState(store);
    });

    it('proceeds on beginLoad when authorized, clears stale page and error, transitions loading', () => {
      const { store } = getContext();
      const beginOutcome = store.beginLoad();
      expect(beginOutcome.kind).toBe('proceed');
      if (beginOutcome.kind === 'proceed') {
        expect(beginOutcome.params).toStrictEqual({ pageNumber: 1, pageSize: 20 });
        expect(beginOutcome.ticket.generation).toBe(1);
      }
      expectFullPublicState(store, { loading: true });
    });

    it('clears stale settled page and transitions to loading when initiating a new load', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad();
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;

      const page1 = createSamplePage('p1');
      expect(store.settleSuccess(begin1.ticket, page1)).toBe('accepted');
      expectFullPublicState(store, { notificationsPage: page1 }, page1);

      const begin2 = store.beginLoad();
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;
      expectFullPublicState(store, { loading: true, notificationsPage: null, error: null });
    });

    it('clears stale settled error and transitions to loading when initiating a new load', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad();
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;

      const domainError: NotificationError = { kind: 'unknown' };
      const outcome = store.settleRawError(begin1.ticket, new Error('err'), () => domainError);
      expect(outcome).toStrictEqual({ kind: 'error', error: domainError });
      expectFullPublicState(store, { error: domainError });

      const begin2 = store.beginLoad();
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;
      expectFullPublicState(store, { loading: true, notificationsPage: null, error: null });
    });

    it.each(['OrchardOwner', 'CooperativeRepresentative'] as const)(
      'permits system role %s to beginLoad',
      (role) => {
        const { roleSignal, store } = getContext();
        roleSignal.set(role);
        const outcome = store.beginLoad();
        expect(outcome.kind).toBe('proceed');
      },
    );

    it('settleSuccess transitions to success and retains exact page object reference', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const page = createSamplePage();
      const settleResult = store.settleSuccess(begin.ticket, page);
      expect(settleResult).toBe('accepted');
      expectFullPublicState(store, { notificationsPage: page }, page);
    });

    it('settleRawError transitions to error with domain error', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const domainError: NotificationError = { kind: 'unknown' };
      const outcome = store.settleRawError(begin.ticket, new Error('transport'), () => domainError);
      expect(outcome).toStrictEqual({ kind: 'error', error: domainError });
      expectFullPublicState(store, { error: domainError });
    });

    it('settleRawError resets to idle without error when normalized error is discarded', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const outcome = store.settleRawError(begin.ticket, new Error('abort'), () => ({
        kind: 'discarded',
      }));
      expect(outcome).toStrictEqual({ kind: 'discarded' });
      expectFullPublicState(store);
    });
  });
}
