import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationQueryIntent } from '@app/features/notifications/models/notification-intent.model';
import { NotificationsLoadStore } from '../notifications-load.store';
import {
  createSamplePage,
  expectFullPublicState,
  type LoadStoreTestContext,
} from './notifications-load-store.test-support';

/**
 * Registers query intent transitions and invalid intent isolation test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreQueryTests(getContext: () => LoadStoreTestContext): void {
  describe('query intent transitions and invalid intent isolation', () => {
    it.each([
      { filter: 'All' as const, expectIsReadInParams: false, isRead: undefined },
      { filter: 'Unread' as const, expectIsReadInParams: true, isRead: false },
      { filter: 'Read' as const, expectIsReadInParams: true, isRead: true },
    ])(
      'maps filter $filter to correct generated query parameters',
      ({ filter, expectIsReadInParams, isRead }) => {
        const { store } = getContext();
        const begin = store.beginLoad({ kind: 'set-filter', filter });
        expect(begin.kind).toBe('proceed');
        if (begin.kind !== 'proceed') return;

        expect('isRead' in begin.params).toBe(expectIsReadInParams);
        if (expectIsReadInParams) {
          expect(begin.params.isRead).toBe(isRead);
        }
        expect(begin.params.pageNumber).toBe(1);
        expect(begin.params.pageSize).toBe(20);
        expectFullPublicState(store, { loading: true, filter, pageNumber: 1, pageSize: 20 });
      },
    );

    it('resets page to 1 on set-filter while preserving non-default pageSize', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad({ kind: 'load', pageNumber: 4, pageSize: 50 });
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;
      expectFullPublicState(store, { loading: true, pageNumber: 4, pageSize: 50 });

      const page1 = createSamplePage('p-pg4');
      expect(store.settleSuccess(begin1.ticket, page1)).toBe('accepted');
      expectFullPublicState(
        store,
        { notificationsPage: page1, pageNumber: 4, pageSize: 50 },
        page1,
      );

      const begin2 = store.beginLoad({ kind: 'set-filter', filter: 'Read' });
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;

      expect(begin2.params).toStrictEqual({ pageNumber: 1, pageSize: 50, isRead: true });
      expectFullPublicState(store, {
        loading: true,
        notificationsPage: null,
        filter: 'Read',
        pageNumber: 1,
        pageSize: 50,
      });
    });

    it('resets page to 1 when reselecting the same filter from a higher page number', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad({ kind: 'set-page', pageNumber: 5 });
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;
      expectFullPublicState(store, { loading: true, pageNumber: 5 });

      const page1 = createSamplePage('p-pg5');
      expect(store.settleSuccess(begin1.ticket, page1)).toBe('accepted');
      expectFullPublicState(store, { notificationsPage: page1, pageNumber: 5 }, page1);

      const begin2 = store.beginLoad({ kind: 'set-filter', filter: 'All' });
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;

      expect(begin2.params).toStrictEqual({ pageNumber: 1, pageSize: 20 });
      expectFullPublicState(store, {
        loading: true,
        notificationsPage: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });
    });

    it('preserves chosen filter and pageSize when set-page navigates to another page', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad({ kind: 'set-filter', filter: 'Unread' });
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;
      expect(store.settleSuccess(begin1.ticket, createSamplePage('p-unread'))).toBe('accepted');

      const begin2 = store.beginLoad({ kind: 'set-page', pageNumber: 3 });
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;

      expect(begin2.params).toStrictEqual({ pageNumber: 3, pageSize: 20, isRead: false });
      expectFullPublicState(store, {
        loading: true,
        notificationsPage: null,
        filter: 'Unread',
        pageNumber: 3,
        pageSize: 20,
      });
    });

    it('supports explicit load overrides with custom filter, pageNumber, and pageSize', () => {
      const { store } = getContext();
      const explicitIntent: NotificationQueryIntent = {
        kind: 'load',
        filter: 'Read',
        pageNumber: 7,
        pageSize: 35,
      };
      const begin = store.beginLoad(explicitIntent);
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      expect(begin.params).toStrictEqual({ pageNumber: 7, pageSize: 35, isRead: true });
      expectFullPublicState(store, {
        loading: true,
        filter: 'Read',
        pageNumber: 7,
        pageSize: 35,
      });
    });

    it('settles empty paginated list successfully with exact object reference', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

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

      expect(store.settleSuccess(begin.ticket, emptyPage)).toBe('accepted');
      expectFullPublicState(store, { notificationsPage: emptyPage, loading: false }, emptyPage);
    });

    it('returns typed invalid error without state mutations when called from populated page state', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad();
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;

      const page1 = createSamplePage('pop-page');
      expect(store.settleSuccess(begin1.ticket, page1)).toBe('accepted');
      expectFullPublicState(store, { notificationsPage: page1 }, page1);

      const invalidBegin = store.beginLoad({ kind: 'set-page', pageNumber: 0 });
      expect(invalidBegin).toStrictEqual({
        kind: 'invalid',
        error: {
          kind: 'validation',
          errorCode: null,
          traceId: null,
          validationErrors: [{ field: 'pagination', code: 'invalid' }],
        },
      });

      expectFullPublicState(store, { notificationsPage: page1 }, page1);
    });

    it('returns typed invalid error without state mutations when called from error state', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad();
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;

      const domainError: NotificationError = {
        kind: 'handled',
        status: 429,
        retryAfter: 5,
        errorCode: null,
        traceId: null,
      };
      store.settleRawError(begin1.ticket, new Error('rate-limit'), () => domainError);
      expectFullPublicState(store, { error: domainError });

      const invalidBegin = store.beginLoad({ kind: 'load', pageSize: 101 });
      expect(invalidBegin).toStrictEqual({
        kind: 'invalid',
        error: {
          kind: 'validation',
          errorCode: null,
          traceId: null,
          validationErrors: [{ field: 'pagination', code: 'invalid' }],
        },
      });

      expectFullPublicState(store, { error: domainError });
    });

    it('preserves valid pending request ownership and settles success after invalid intent', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad({ kind: 'set-filter', filter: 'Read' });
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;
      expectFullPublicState(store, { loading: true, filter: 'Read' });

      const invalidBegin = store.beginLoad({ kind: 'set-page', pageNumber: -1 });
      expect(invalidBegin.kind).toBe('invalid');

      expectFullPublicState(store, { loading: true, filter: 'Read' });

      const page1 = createSamplePage('page-after-invalid');
      const settleResult = store.settleSuccess(begin1.ticket, page1);
      expect(settleResult).toBe('accepted');

      expectFullPublicState(
        store,
        { notificationsPage: page1, loading: false, filter: 'Read' },
        page1,
      );
    });

    it('preserves valid pending request ownership and settles error after invalid intent', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad({ kind: 'set-filter', filter: 'Unread' });
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;
      expectFullPublicState(store, { loading: true, filter: 'Unread' });

      const invalidBegin = store.beginLoad({ kind: 'load', pageNumber: 1.5 });
      expect(invalidBegin.kind).toBe('invalid');

      expectFullPublicState(store, { loading: true, filter: 'Unread' });

      const domainError: NotificationError = { kind: 'unknown' };
      const normSpy = vi.fn().mockReturnValue(domainError);
      const settleResult = store.settleRawError(begin1.ticket, new Error('fail'), normSpy);
      expect(settleResult).toStrictEqual({ kind: 'error', error: domainError });
      expect(normSpy).toHaveBeenCalledTimes(1);

      expectFullPublicState(store, { error: domainError, loading: false, filter: 'Unread' });
    });

    it('supersedes previous ticket on changed intent and suppresses stale rejection normalizer', () => {
      const { store } = getContext();
      const begin1 = store.beginLoad({ kind: 'set-filter', filter: 'Unread' });
      expect(begin1.kind).toBe('proceed');
      if (begin1.kind !== 'proceed') return;

      const begin2 = store.beginLoad({ kind: 'set-page', pageNumber: 2 });
      expect(begin2.kind).toBe('proceed');
      if (begin2.kind !== 'proceed') return;

      const staleNormSpy = vi.fn();
      const settle1Outcome = store.settleRawError(
        begin1.ticket,
        new Error('stale err'),
        staleNormSpy,
      );
      expect(settle1Outcome).toStrictEqual({ kind: 'discarded' });
      expect(staleNormSpy).not.toHaveBeenCalled();

      const page2 = createSamplePage('page-2-valid');
      expect(store.settleSuccess(begin2.ticket, page2)).toBe('accepted');
      expectFullPublicState(
        store,
        {
          notificationsPage: page2,
          loading: false,
          filter: 'Unread',
          pageNumber: 2,
        },
        page2,
      );
    });

    it('resets changed query parameters and state when auth session epoch advances', () => {
      const { sessionEpochSignal, store } = getContext();
      const begin = store.beginLoad({ kind: 'load', filter: 'Read', pageNumber: 3, pageSize: 50 });
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;
      const pageAuth = createSamplePage('p-auth');
      expect(store.settleSuccess(begin.ticket, pageAuth)).toBe('accepted');

      expectFullPublicState(
        store,
        {
          notificationsPage: pageAuth,
          filter: 'Read',
          pageNumber: 3,
          pageSize: 50,
        },
        pageAuth,
      );

      sessionEpochSignal.set(2);
      expectFullPublicState(store);
    });

    it('isolates query parameters and lifecycle across independent child injectors', () => {
      const parentInjector = TestBed.inject(Injector);
      const child1 = Injector.create({
        providers: [NotificationsLoadStore],
        parent: parentInjector,
      });
      const child2 = Injector.create({
        providers: [NotificationsLoadStore],
        parent: parentInjector,
      });

      const s1 = child1.get(NotificationsLoadStore);
      const s2 = child2.get(NotificationsLoadStore);

      const begin1 = s1.beginLoad({ kind: 'set-filter', filter: 'Read' });
      expect(begin1.kind).toBe('proceed');
      expectFullPublicState(s1, { loading: true, filter: 'Read' });
      expectFullPublicState(s2, { loading: false, filter: 'All' });

      s1.ngOnDestroy();
      expect(s1.beginLoad()).toStrictEqual({ kind: 'discarded' });

      const begin2 = s2.beginLoad({ kind: 'set-page', pageNumber: 3 });
      expect(begin2.kind).toBe('proceed');
      expectFullPublicState(s2, { loading: true, pageNumber: 3 });
    });
  });
}
