import { describe, expect, it, vi } from 'vitest';
import type { SessionState } from '@core/auth/models/auth.model';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import {
  createSamplePage,
  expectFullPublicState,
  type LoadStoreTestContext,
  settleTicket,
} from './notifications-load-store.test-support';

/**
 * Registers authorization and session context invalidation test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreAuthTests(getContext: () => LoadStoreTestContext): void {
  describe('authorization and session context invalidation', () => {
    interface AuthCase {
      readonly state: SessionState;
      readonly role: string | null;
    }
    const UNAUTHORIZED_CASES: readonly AuthCase[] = [
      { state: 'checking', role: 'OrchardOwner' },
      { state: 'anonymous', role: null },
      { state: 'authenticated', role: 'Guest' },
    ];

    it.each(UNAUTHORIZED_CASES)(
      'returns unauthorized and masks populated selectors when state=$state role=$role',
      ({ state, role }) => {
        const { sessionStateSignal, roleSignal, store } = getContext();
        const begin = store.beginLoad();
        expect(begin.kind).toBe('proceed');
        if (begin.kind !== 'proceed') return;

        const page = createSamplePage();
        store.settleSuccess(begin.ticket, page);
        expect(store.notificationsPage()).toBe(page);

        sessionStateSignal.set(state);
        roleSignal.set(role);

        expect(store.beginLoad()).toStrictEqual({ kind: 'unauthorized' });
        expectFullPublicState(store, { notificationsPage: null, loading: false, error: null });
      },
    );

    it.each(['success', 'error'] as const)(
      'resets snapshot on intermediate checking state and rejects ticket (%s)',
      (action) => {
        const { sessionStateSignal, store } = getContext();
        const begin = store.beginLoad();
        expect(begin.kind).toBe('proceed');
        if (begin.kind !== 'proceed') return;

        sessionStateSignal.set('checking');
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        sessionStateSignal.set('authenticated');
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        const err: NotificationError = { kind: 'unknown' };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err);
        const res = settleTicket(store, begin.ticket, action, createSamplePage(), err, normSpy);
        expect(res).toBe('discarded');
        expect(normSpy).not.toHaveBeenCalled();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
      },
    );

    it.each(['success', 'error'] as const)(
      'discards pending request when role switches A -> B -> A (%s)',
      (action) => {
        const { roleSignal, store } = getContext();
        const begin = store.beginLoad();
        expect(begin.kind).toBe('proceed');
        if (begin.kind !== 'proceed') return;

        roleSignal.set('CooperativeRepresentative');
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        roleSignal.set('OrchardOwner');
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        const err: NotificationError = { kind: 'unknown' };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err);
        const res = settleTicket(store, begin.ticket, action, createSamplePage(), err, normSpy);
        expect(res).toBe('discarded');
        expect(normSpy).not.toHaveBeenCalled();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
      },
    );

    it.each(['success', 'error'] as const)(
      'discards pending request when session epoch changes (%s)',
      (action) => {
        const { sessionEpochSignal, store } = getContext();
        const begin = store.beginLoad();
        expect(begin.kind).toBe('proceed');
        if (begin.kind !== 'proceed') return;

        sessionEpochSignal.set(2);
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        const err: NotificationError = { kind: 'unknown' };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err);
        const res = settleTicket(store, begin.ticket, action, createSamplePage(), err, normSpy);
        expect(res).toBe('discarded');
        expect(normSpy).not.toHaveBeenCalled();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
      },
    );
  });
}
