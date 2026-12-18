import { describe, expect, it } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { SessionState } from '@core/auth/models/auth.model';
import {
  assertPublicState,
  createDeferred,
  createSamplePage,
  type GetServiceTestContext,
  settleDeferred,
} from './notifications-get-service.test-support';

/**
 * Registers auth lifecycle and authorization boundaries test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceAuthTests(getContext: () => GetServiceTestContext): void {
  describe('auth lifecycle and authorization boundaries', () => {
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
      'returns unauthorized and masks selectors when state=$state role=$role',
      async ({ state, role }) => {
        const { sessionStateSignal, roleSignal, invokeMock, service } = getContext();
        sessionStateSignal.set(state);
        roleSignal.set(role);

        const outcome = await service.loadNotifications();
        expect(outcome).toStrictEqual({ kind: 'unauthorized' });
        expect(invokeMock).not.toHaveBeenCalled();
        assertPublicState(service, { page: null, loading: false, error: null });
      },
    );

    it('resets snapshot on intermediate checking state when observed via public selector read', async () => {
      const { sessionStateSignal, invokeMock, service } = getContext();
      const page = createSamplePage('auth-page');
      invokeMock.mockResolvedValue(page);
      await service.loadNotifications();
      assertPublicState(service, { page, loading: false, error: null });
      expect(service.notificationsPage()).toBe(page);

      sessionStateSignal.set('checking');
      assertPublicState(service, { page: null, loading: false, error: null });

      sessionStateSignal.set('authenticated');
      assertPublicState(service, { page: null, loading: false, error: null });
    });

    it.each(['resolve', 'reject'] as const)(
      'discards pending in-flight request when session state switches to checking before %s',
      async (action) => {
        const { sessionStateSignal, invokeMock, service } = getContext();
        const d = createDeferred<PaginatedListOfNotificationDto>();
        invokeMock.mockReturnValue(d.promise);

        const promise = service.loadNotifications();
        assertPublicState(service, { loading: true, page: null, error: null });

        sessionStateSignal.set('checking');
        assertPublicState(service, { loading: false, page: null, error: null });

        settleDeferred(d, action, createSamplePage('checking-settle'));
        expect(await promise).toStrictEqual({ kind: 'discarded' });
        assertPublicState(service, { loading: false, page: null, error: null });
      },
    );

    it.each(['resolve', 'reject'] as const)(
      'discards pending request when role switches A -> B -> A (%s)',
      async (action) => {
        const { roleSignal, invokeMock, service } = getContext();
        const d = createDeferred<PaginatedListOfNotificationDto>();
        invokeMock.mockReturnValue(d.promise);

        const promise = service.loadNotifications();
        assertPublicState(service, { loading: true, page: null, error: null });

        roleSignal.set('CooperativeRepresentative');
        assertPublicState(service, { loading: false, page: null, error: null });

        roleSignal.set('OrchardOwner');
        assertPublicState(service, { loading: false, page: null, error: null });

        settleDeferred(d, action, createSamplePage('role-settle'));
        expect(await promise).toStrictEqual({ kind: 'discarded' });
        assertPublicState(service, { page: null, loading: false, error: null });
      },
    );

    it.each(['resolve', 'reject'] as const)(
      'discards pending request when session epoch changes (%s)',
      async (action) => {
        const { sessionEpochSignal, invokeMock, service } = getContext();
        const d = createDeferred<PaginatedListOfNotificationDto>();
        invokeMock.mockReturnValue(d.promise);

        const promise = service.loadNotifications();
        assertPublicState(service, { loading: true, page: null, error: null });

        sessionEpochSignal.set(2);
        assertPublicState(service, { loading: false, page: null, error: null });

        settleDeferred(d, action, createSamplePage('epoch-settle'));
        expect(await promise).toStrictEqual({ kind: 'discarded' });
        assertPublicState(service, { page: null, loading: false, error: null });
      },
    );

    it('avoids meaningful API invocations and auth dependency reads when destroyed before entry', async () => {
      const {
        roleSignal,
        sessionEpochSignal,
        sessionStateSignal,
        sessionStateReads,
        roleReads,
        sessionEpochReads,
        resetReadCounts,
        invokeMock,
        service,
      } = getContext();

      service.ngOnDestroy();

      roleSignal.set('CooperativeRepresentative');
      sessionEpochSignal.set(2);
      sessionStateSignal.set('checking');

      resetReadCounts();

      const outcome = await service.loadNotifications();
      service.clear();
      service.ngOnDestroy();

      expect(outcome).toStrictEqual({ kind: 'discarded' });
      expect(invokeMock).not.toHaveBeenCalled();
      expect(sessionStateReads()).toBe(0);
      expect(roleReads()).toBe(0);
      expect(sessionEpochReads()).toBe(0);

      assertPublicState(service, { page: null, loading: false, error: null });
    });
  });
}
