import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { notificationsGetNotifications } from '@api/fn/notifications/notifications-get-notifications';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationQueryIntent } from '@app/features/notifications/models/notification-intent.model';
import { NotificationsGetService } from '../notifications-get.service';
import { NotificationsLoadStore } from '../notifications-load.store';
import { NotificationsOpenStore } from '../notifications-open.store';
import {
  assertPublicState,
  createDeferred,
  createSamplePage,
  type GetServiceTestContext,
} from './notifications-get-service.test-support';

/**
 * Registers query intent forwarding, pagination, and invalid intent isolation test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceQueryTests(getContext: () => GetServiceTestContext): void {
  describe('query intent forwarding, pagination, and invalid intent isolation', () => {
    it.each([
      { filter: 'All' as const, expectIsReadInParams: false, isRead: undefined },
      { filter: 'Unread' as const, expectIsReadInParams: true, isRead: false },
      { filter: 'Read' as const, expectIsReadInParams: true, isRead: true },
    ])(
      'forwards filter $filter intent to api.invoke with corresponding parameters',
      async ({ filter, expectIsReadInParams, isRead }) => {
        const { invokeMock, service } = getContext();
        const samplePage = createSamplePage(`page-${filter}`);
        invokeMock.mockResolvedValueOnce(samplePage);

        const outcome = await service.loadNotifications({ kind: 'set-filter', filter });
        expect(outcome).toStrictEqual({ kind: 'success', page: samplePage });
        if (outcome.kind === 'success') {
          expect(outcome.page).toBe(samplePage);
        }

        expect(invokeMock).toHaveBeenCalledTimes(1);
        const [action, params] = invokeMock.mock.calls[0];
        expect(action).toBe(notificationsGetNotifications);
        expect('isRead' in params).toBe(expectIsReadInParams);
        if (expectIsReadInParams) {
          expect(params.isRead).toBe(isRead);
        }
        expect(params.pageNumber).toBe(1);
        expect(params.pageSize).toBe(20);

        assertPublicState(service, {
          page: samplePage,
          loading: false,
          filter,
          pageNumber: 1,
          pageSize: 20,
        });
        expect(service.notificationsPage()).toBe(samplePage);
      },
    );

    it('resets page to 1 on set-filter while preserving non-default pageSize', async () => {
      const { invokeMock, service } = getContext();
      const page1 = createSamplePage('page-pg4');
      invokeMock.mockResolvedValueOnce(page1);

      const outcome1 = await service.loadNotifications({
        kind: 'load',
        pageNumber: 4,
        pageSize: 50,
      });
      expect(outcome1).toStrictEqual({ kind: 'success', page: page1 });
      assertPublicState(service, { page: page1, pageNumber: 4, pageSize: 50 });

      const page2 = createSamplePage('page-filter-reset');
      invokeMock.mockResolvedValueOnce(page2);

      const outcome2 = await service.loadNotifications({ kind: 'set-filter', filter: 'Read' });
      expect(outcome2).toStrictEqual({ kind: 'success', page: page2 });
      if (outcome2.kind === 'success') {
        expect(outcome2.page).toBe(page2);
      }

      expect(invokeMock).toHaveBeenCalledTimes(2);
      expect(invokeMock.mock.calls[1][1]).toStrictEqual({
        pageNumber: 1,
        pageSize: 50,
        isRead: true,
      });

      assertPublicState(service, {
        page: page2,
        loading: false,
        filter: 'Read',
        pageNumber: 1,
        pageSize: 50,
      });
      expect(service.notificationsPage()).toBe(page2);
    });

    it('resets page to 1 when reselecting the same filter from a higher page', async () => {
      const { invokeMock, service } = getContext();
      const page1 = createSamplePage('page-pg5');
      invokeMock.mockResolvedValueOnce(page1);

      await service.loadNotifications({ kind: 'set-page', pageNumber: 5 });
      assertPublicState(service, { page: page1, pageNumber: 5 });

      const page2 = createSamplePage('page-reselect');
      invokeMock.mockResolvedValueOnce(page2);

      const outcome = await service.loadNotifications({ kind: 'set-filter', filter: 'All' });
      expect(outcome).toStrictEqual({ kind: 'success', page: page2 });

      expect(invokeMock).toHaveBeenCalledTimes(2);
      expect(invokeMock.mock.calls[1][1]).toStrictEqual({ pageNumber: 1, pageSize: 20 });
      assertPublicState(service, {
        page: page2,
        loading: false,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });
    });

    it('preserves chosen filter and pageSize when navigating via set-page', async () => {
      const { invokeMock, service } = getContext();
      invokeMock.mockResolvedValueOnce(createSamplePage('page-unread'));
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });

      const page2 = createSamplePage('page-unread-pg3');
      invokeMock.mockResolvedValueOnce(page2);

      const outcome = await service.loadNotifications({ kind: 'set-page', pageNumber: 3 });
      expect(outcome).toStrictEqual({ kind: 'success', page: page2 });
      if (outcome.kind === 'success') {
        expect(outcome.page).toBe(page2);
      }

      expect(invokeMock).toHaveBeenCalledTimes(2);
      expect(invokeMock.mock.calls[1][1]).toStrictEqual({
        pageNumber: 3,
        pageSize: 20,
        isRead: false,
      });
      assertPublicState(service, {
        page: page2,
        loading: false,
        filter: 'Unread',
        pageNumber: 3,
        pageSize: 20,
      });
    });

    it('forwards explicit load overrides with custom query parameters', async () => {
      const { invokeMock, service } = getContext();
      const page = createSamplePage('page-explicit');
      invokeMock.mockResolvedValueOnce(page);

      const explicitIntent: NotificationQueryIntent = {
        kind: 'load',
        filter: 'Read',
        pageNumber: 7,
        pageSize: 35,
      };
      const outcome = await service.loadNotifications(explicitIntent);
      expect(outcome).toStrictEqual({ kind: 'success', page });

      expect(invokeMock).toHaveBeenCalledTimes(1);
      expect(invokeMock.mock.calls[0][1]).toStrictEqual({
        pageNumber: 7,
        pageSize: 35,
        isRead: true,
      });
      assertPublicState(service, {
        page,
        loading: false,
        filter: 'Read',
        pageNumber: 7,
        pageSize: 35,
      });
    });

    it('settles empty paginated list successfully with exact object reference', async () => {
      const { invokeMock, service } = getContext();
      const emptyPage: PaginatedListOfNotificationDto = {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      invokeMock.mockResolvedValueOnce(emptyPage);

      const outcome = await service.loadNotifications({ kind: 'set-filter', filter: 'Read' });
      expect(outcome).toStrictEqual({ kind: 'success', page: emptyPage });
      if (outcome.kind === 'success') {
        expect(outcome.page).toBe(emptyPage);
      }

      assertPublicState(service, {
        page: emptyPage,
        loading: false,
        filter: 'Read',
        pageNumber: 1,
        pageSize: 20,
      });
      expect(service.notificationsPage()).toBe(emptyPage);
    });

    it('returns typed invalid error without api call or state mutation from populated page', async () => {
      const { invokeMock, service } = getContext();
      const samplePage = createSamplePage('pop-page');
      invokeMock.mockResolvedValueOnce(samplePage);
      await service.loadNotifications();
      assertPublicState(service, { page: samplePage });

      const invalidOutcome = await service.loadNotifications({
        kind: 'set-page',
        pageNumber: 0,
      });

      expect(invalidOutcome).toStrictEqual({
        kind: 'invalid',
        error: {
          kind: 'validation',
          errorCode: null,
          traceId: null,
          validationErrors: [{ field: 'pagination', code: 'invalid' }],
        },
      });

      expect(invokeMock).toHaveBeenCalledTimes(1);
      assertPublicState(service, { page: samplePage });
      expect(service.notificationsPage()).toBe(samplePage);
    });

    it('returns typed invalid error without api call or state mutation from error state', async () => {
      const { invokeMock, service } = getContext();
      const netError = new Error('simulated network failure');
      invokeMock.mockRejectedValueOnce(netError);
      const errOutcome = await service.loadNotifications();
      expect(errOutcome.kind).toBe('error');
      assertPublicState(service, { error: { kind: 'unknown' } });

      const invalidOutcome = await service.loadNotifications({
        kind: 'load',
        pageSize: 150,
      });

      expect(invalidOutcome).toStrictEqual({
        kind: 'invalid',
        error: {
          kind: 'validation',
          errorCode: null,
          traceId: null,
          validationErrors: [{ field: 'pagination', code: 'invalid' }],
        },
      });

      expect(invokeMock).toHaveBeenCalledTimes(1);
      assertPublicState(service, { error: { kind: 'unknown' } });
    });

    it('preserves valid pending request ownership and settles success after invalid intent', async () => {
      const { invokeMock, service } = getContext();
      const d1 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d1.promise);

      const p1 = service.loadNotifications({ kind: 'set-filter', filter: 'Read' });
      assertPublicState(service, { loading: true, filter: 'Read' });

      const pInvalid = service.loadNotifications({ kind: 'set-page', pageNumber: -1 });
      const invalidOutcome = await pInvalid;
      expect(invalidOutcome.kind).toBe('invalid');

      expect(invokeMock).toHaveBeenCalledTimes(1);
      assertPublicState(service, { loading: true, filter: 'Read' });

      const page1 = createSamplePage('resolved-after-invalid');
      d1.resolve(page1);

      const outcome1 = await p1;
      expect(outcome1).toStrictEqual({ kind: 'success', page: page1 });
      if (outcome1.kind === 'success') {
        expect(outcome1.page).toBe(page1);
      }

      assertPublicState(service, {
        page: page1,
        loading: false,
        filter: 'Read',
        pageNumber: 1,
        pageSize: 20,
      });
      expect(service.notificationsPage()).toBe(page1);
    });

    it('preserves valid pending request ownership and settles error after invalid intent', async () => {
      const { invokeMock, service } = getContext();
      const d1 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d1.promise);

      const p1 = service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });
      assertPublicState(service, { loading: true, filter: 'Unread' });

      const pInvalid = service.loadNotifications({ kind: 'load', pageNumber: 1.5 });
      const invalidOutcome = await pInvalid;
      expect(invalidOutcome.kind).toBe('invalid');

      expect(invokeMock).toHaveBeenCalledTimes(1);
      assertPublicState(service, { loading: true, filter: 'Unread' });

      d1.reject(new Error('transport network drop'));
      const outcome1 = await p1;
      expect(outcome1.kind).toBe('error');

      assertPublicState(service, {
        error: { kind: 'unknown' },
        loading: false,
        filter: 'Unread',
        pageNumber: 1,
        pageSize: 20,
      });
    });

    it('supersedes previous ticket on changed intent and discards stale rejection', async () => {
      const { invokeMock, service } = getContext();
      const d1 = createDeferred<PaginatedListOfNotificationDto>();
      const d2 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);

      const p1 = service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });
      assertPublicState(service, { loading: true, filter: 'Unread', pageNumber: 1 });

      const p2 = service.loadNotifications({ kind: 'set-page', pageNumber: 2 });
      assertPublicState(service, { loading: true, filter: 'Unread', pageNumber: 2 });

      d1.reject(new Error('stale network error'));
      const outcome1 = await p1;
      expect(outcome1).toStrictEqual({ kind: 'discarded' });

      const page2 = createSamplePage('page-2-success');
      d2.resolve(page2);
      const outcome2 = await p2;
      expect(outcome2).toStrictEqual({ kind: 'success', page: page2 });
      if (outcome2.kind === 'success') {
        expect(outcome2.page).toBe(page2);
      }

      assertPublicState(service, {
        page: page2,
        loading: false,
        filter: 'Unread',
        pageNumber: 2,
        pageSize: 20,
      });
      expect(service.notificationsPage()).toBe(page2);
    });

    it('resets query parameters to default idle state when auth session epoch changes', async () => {
      const { sessionEpochSignal, invokeMock, service } = getContext();
      const page = createSamplePage('page-auth-epoch');
      invokeMock.mockResolvedValueOnce(page);

      await service.loadNotifications({
        kind: 'load',
        filter: 'Read',
        pageNumber: 4,
        pageSize: 50,
      });
      assertPublicState(service, {
        page,
        filter: 'Read',
        pageNumber: 4,
        pageSize: 50,
      });

      sessionEpochSignal.set(2);
      assertPublicState(service);
    });

    it('isolates query parameters and lifecycle across independent child injectors', async () => {
      const { invokeMock } = getContext();
      const parentInjector = TestBed.inject(EnvironmentInjector);
      const child1 = createEnvironmentInjector(
        [NotificationsGetService, NotificationsLoadStore, NotificationsOpenStore],
        parentInjector,
      );
      const child2 = createEnvironmentInjector(
        [NotificationsGetService, NotificationsLoadStore, NotificationsOpenStore],
        parentInjector,
      );

      const s1 = child1.get(NotificationsGetService);
      const s2 = child2.get(NotificationsGetService);

      const d1 = createDeferred<PaginatedListOfNotificationDto>();
      const d2 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);

      const p1 = s1.loadNotifications({ kind: 'set-filter', filter: 'Read' });
      const p2 = s2.loadNotifications({ kind: 'set-page', pageNumber: 3 });

      assertPublicState(s1, { loading: true, filter: 'Read', pageNumber: 1 });
      assertPublicState(s2, { loading: true, filter: 'All', pageNumber: 3 });

      child1.destroy();
      assertPublicState(s1, {
        loading: true,
        page: null,
        error: null,
        filter: 'Read',
        pageNumber: 1,
        pageSize: 20,
      });
      assertPublicState(s2, {
        loading: true,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 3,
        pageSize: 20,
      });

      d1.resolve(createSamplePage('child1-discarded'));
      const outcome1 = await p1;
      expect(outcome1).toStrictEqual({ kind: 'discarded' });

      const page2 = createSamplePage('child2-page3');
      d2.resolve(page2);
      const outcome2 = await p2;
      expect(outcome2).toStrictEqual({ kind: 'success', page: page2 });
      if (outcome2.kind === 'success') {
        expect(outcome2.page).toBe(page2);
      }

      assertPublicState(s2, {
        page: page2,
        loading: false,
        filter: 'All',
        pageNumber: 3,
        pageSize: 20,
      });
      expect(s2.notificationsPage()).toBe(page2);

      child2.destroy();
    });
  });
}
