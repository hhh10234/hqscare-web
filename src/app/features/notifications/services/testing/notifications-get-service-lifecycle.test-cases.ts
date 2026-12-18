import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import { NotificationsGetService } from '../notifications-get.service';
import { NotificationsLoadStore } from '../notifications-load.store';
import {
  assertPublicState,
  createDeferred,
  createSamplePage,
  type GetServiceTestContext,
  settleDeferred,
} from './notifications-get-service.test-support';

/**
 * Registers invalidation, destroy, and dual child injector isolation test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceLifecycleTests(getContext: () => GetServiceTestContext): void {
  describe('invalidation, destroy, and dual child injector isolation', () => {
    it('directly clears populated settled page state and remains idle on repeated clear', async () => {
      const { invokeMock, service } = getContext();
      const page = createSamplePage('settled-clear');
      invokeMock.mockResolvedValue(page);
      await service.loadNotifications();
      assertPublicState(service, { page, loading: false, error: null });
      expect(service.notificationsPage()).toBe(page);

      service.clear();
      assertPublicState(service, { page: null, loading: false, error: null, filter: 'All' });

      service.clear();
      assertPublicState(service, { page: null, loading: false, error: null, filter: 'All' });
    });

    it('directly clears populated settled error state and remains idle on repeated clear', async () => {
      const { invokeMock, service } = getContext();
      const error = new HandledHttpError({
        status: 404,
        retryAfter: null,
        errorCode: 'NOT_FOUND',
        traceId: 'trace-clear-err',
      });
      const expectedDomainError: NotificationError = {
        kind: 'handled',
        status: 404,
        retryAfter: null,
        errorCode: 'NOT_FOUND',
        traceId: 'trace-clear-err',
      };

      invokeMock.mockRejectedValue(error);
      const outcome = await service.loadNotifications();
      expect(outcome).toStrictEqual({ kind: 'error', error: expectedDomainError });
      assertPublicState(service, { error: expectedDomainError, page: null, loading: false });

      service.clear();
      assertPublicState(service, { page: null, loading: false, error: null, filter: 'All' });

      service.clear();
      assertPublicState(service, { page: null, loading: false, error: null, filter: 'All' });
    });

    it.each(['resolve', 'reject'] as const)(
      'clears snapshot and discards pending request on live clear (%s)',
      async (action) => {
        const { invokeMock, service } = getContext();
        const d = createDeferred<PaginatedListOfNotificationDto>();
        invokeMock.mockReturnValue(d.promise);

        const promise = service.loadNotifications();
        assertPublicState(service, { loading: true, page: null, error: null });

        service.clear();
        assertPublicState(service, { loading: false, page: null, error: null, filter: 'All' });

        settleDeferred(d, action, createSamplePage('clear-settle'));
        expect(await promise).toStrictEqual({ kind: 'discarded' });
        assertPublicState(service, { loading: false, page: null, error: null });
      },
    );

    it.each(['resolve', 'reject'] as const)(
      'discards pending request when destroyed before %s',
      async (action) => {
        const { invokeMock, service } = getContext();
        const d = createDeferred<PaginatedListOfNotificationDto>();
        invokeMock.mockReturnValue(d.promise);

        const promise = service.loadNotifications();
        assertPublicState(service, { loading: true, page: null, error: null });

        service.ngOnDestroy();
        assertPublicState(service, {
          loading: true,
          page: null,
          error: null,
          filter: 'All',
          pageNumber: 1,
          pageSize: 20,
        });

        expect(() => service.clear()).not.toThrow();
        expect(() => service.ngOnDestroy()).not.toThrow();
        assertPublicState(service, {
          loading: true,
          page: null,
          error: null,
          filter: 'All',
          pageNumber: 1,
          pageSize: 20,
        });

        settleDeferred(d, action, createSamplePage('destroy-settle'));
        expect(await promise).toStrictEqual({ kind: 'discarded' });

        assertPublicState(service, {
          loading: true,
          page: null,
          error: null,
          filter: 'All',
          pageNumber: 1,
          pageSize: 20,
        });

        expect(() => service.clear()).not.toThrow();
        expect(() => service.ngOnDestroy()).not.toThrow();
        assertPublicState(service, {
          loading: true,
          page: null,
          error: null,
          filter: 'All',
          pageNumber: 1,
          pageSize: 20,
        });
      },
    );

    it('guards post-destroy execution of loadNotifications, clear, and repeated destroy', async () => {
      const { invokeMock, service } = getContext();
      service.ngOnDestroy();

      const outcome = await service.loadNotifications();
      expect(outcome).toStrictEqual({ kind: 'discarded' });
      expect(invokeMock).not.toHaveBeenCalled();

      expect(() => service.clear()).not.toThrow();
      expect(() => service.ngOnDestroy()).not.toThrow();
      assertPublicState(service, { page: null, loading: false, error: null });
    });

    it('isolates lifecycle between independent child injectors with real childInjector.destroy()', async () => {
      const { invokeMock } = getContext();
      const parentInjector = TestBed.inject(EnvironmentInjector);
      const child1 = createEnvironmentInjector(
        [NotificationsLoadStore, NotificationsGetService],
        parentInjector,
      );
      const child2 = createEnvironmentInjector(
        [NotificationsLoadStore, NotificationsGetService],
        parentInjector,
      );

      const s1 = child1.get(NotificationsGetService);
      const s2 = child2.get(NotificationsGetService);

      assertPublicState(s1, { page: null, loading: false, error: null });
      assertPublicState(s2, { page: null, loading: false, error: null });

      const d1 = createDeferred<PaginatedListOfNotificationDto>();
      const d2 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);

      const p1 = s1.loadNotifications();
      const p2 = s2.loadNotifications();

      assertPublicState(s1, { loading: true, page: null, error: null });
      assertPublicState(s2, { loading: true, page: null, error: null });

      child1.destroy();
      assertPublicState(s1, {
        loading: true,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });
      assertPublicState(s2, {
        loading: true,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });

      d1.resolve(createSamplePage('child-1-page'));
      const outcome1 = await p1;
      expect(outcome1).toStrictEqual({ kind: 'discarded' });

      assertPublicState(s1, {
        loading: true,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });
      assertPublicState(s2, {
        loading: true,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });

      const page2 = createSamplePage('child-2-page');
      d2.resolve(page2);
      const outcome2 = await p2;
      expect(outcome2).toStrictEqual({ kind: 'success', page: page2 });
      if (outcome2.kind === 'success') {
        expect(outcome2.page).toBe(page2);
      }
      assertPublicState(s2, { page: page2, loading: false, error: null });
      expect(s2.notificationsPage()).toBe(page2);

      assertPublicState(s1, {
        loading: true,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });

      const d3 = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockReturnValueOnce(d3.promise);
      const p3 = s2.loadNotifications();
      assertPublicState(s2, { loading: true, page: null, error: null });

      const page3 = createSamplePage('child-2-refresh');
      d3.resolve(page3);
      const outcome3 = await p3;
      expect(outcome3).toStrictEqual({ kind: 'success', page: page3 });
      if (outcome3.kind === 'success') {
        expect(outcome3.page).toBe(page3);
      }
      assertPublicState(s2, { page: page3, loading: false, error: null });
      expect(s2.notificationsPage()).toBe(page3);

      assertPublicState(s1, {
        loading: true,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });

      child2.destroy();
    });
  });
}
