import { describe, expect, it } from 'vitest';
import { notificationsGetNotifications } from '@api/fn/notifications/notifications-get-notifications';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import {
  assertPublicState,
  createDeferred,
  createSamplePage,
  type GetServiceTestContext,
} from './notifications-get-service.test-support';

/**
 * Registers initialization and happy path load test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceInitializationTests(
  getContext: () => GetServiceTestContext,
): void {
  describe('initialization and happy path load', () => {
    it('initializes with idle snapshot state from real store forwarding all 6 selectors', () => {
      const { service } = getContext();
      assertPublicState(service, {
        page: null,
        loading: false,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });
    });

    it('loads notifications with current query params and settles on success with exact page identity', async () => {
      const { invokeMock, service } = getContext();
      const d = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValue(d.promise);

      const loadPromise = service.loadNotifications();
      assertPublicState(service, { loading: true, page: null, error: null });
      expect(invokeMock).toHaveBeenCalledWith(notificationsGetNotifications, {
        pageNumber: 1,
        pageSize: 20,
      });

      const samplePage = createSamplePage('happy-page-1');
      d.resolve(samplePage);

      const outcome = await loadPromise;
      expect(outcome).toStrictEqual({ kind: 'success', page: samplePage });
      if (outcome.kind === 'success') {
        expect(outcome.page).toBe(samplePage);
      }
      assertPublicState(service, {
        page: samplePage,
        loading: false,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });
      expect(service.notificationsPage()).toBe(samplePage);
    });

    it('clears stale page and error when executing refresh load from settled page', async () => {
      const { invokeMock, service } = getContext();
      const page1 = createSamplePage('page-1');
      invokeMock.mockResolvedValueOnce(page1);

      const outcome1 = await service.loadNotifications();
      expect(outcome1).toStrictEqual({ kind: 'success', page: page1 });
      if (outcome1.kind === 'success') {
        expect(outcome1.page).toBe(page1);
      }
      assertPublicState(service, { page: page1, loading: false, error: null });
      expect(service.notificationsPage()).toBe(page1);

      const d2 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d2.promise);

      const refreshPromise = service.loadNotifications();
      assertPublicState(service, { loading: true, page: null, error: null });

      const page2 = createSamplePage('page-2');
      d2.resolve(page2);

      const outcome2 = await refreshPromise;
      expect(outcome2).toStrictEqual({ kind: 'success', page: page2 });
      if (outcome2.kind === 'success') {
        expect(outcome2.page).toBe(page2);
      }
      assertPublicState(service, { page: page2, loading: false, error: null });
      expect(service.notificationsPage()).toBe(page2);
    });

    it('clears stale error and settles fresh page when executing refresh load from settled error', async () => {
      const { invokeMock, service } = getContext();
      const initialError = new HandledHttpError({
        status: 500,
        retryAfter: 30,
        errorCode: 'SERVER_ERROR',
        traceId: 'trace-refresh-err',
      });
      const expectedDomainError: NotificationError = {
        kind: 'handled',
        status: 500,
        retryAfter: 30,
        errorCode: 'SERVER_ERROR',
        traceId: 'trace-refresh-err',
      };

      invokeMock.mockRejectedValueOnce(initialError);

      const outcome1 = await service.loadNotifications();
      expect(outcome1).toStrictEqual({ kind: 'error', error: expectedDomainError });
      assertPublicState(service, { error: expectedDomainError, page: null, loading: false });

      const d2 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d2.promise);

      const refreshPromise = service.loadNotifications();
      assertPublicState(service, { loading: true, page: null, error: null });

      const freshPage = createSamplePage('fresh-page-after-err');
      d2.resolve(freshPage);

      const outcome2 = await refreshPromise;
      expect(outcome2).toStrictEqual({ kind: 'success', page: freshPage });
      if (outcome2.kind === 'success') {
        expect(outcome2.page).toBe(freshPage);
      }
      assertPublicState(service, { page: freshPage, loading: false, error: null });
      expect(service.notificationsPage()).toBe(freshPage);
    });

    it.each(['OrchardOwner', 'CooperativeRepresentative'])(
      'permits authorized system role %s to load notifications with complete six-state before and after',
      async (role) => {
        const { roleSignal, invokeMock, service } = getContext();
        roleSignal.set(role);
        assertPublicState(service, { page: null, loading: false, error: null });

        const sample = createSamplePage(`role-page-${role}`);
        invokeMock.mockResolvedValue(sample);

        const outcome = await service.loadNotifications();
        expect(outcome).toStrictEqual({ kind: 'success', page: sample });
        if (outcome.kind === 'success') {
          expect(outcome.page).toBe(sample);
        }
        assertPublicState(service, { page: sample, loading: false, error: null });
        expect(service.notificationsPage()).toBe(sample);
      },
    );
  });
}
