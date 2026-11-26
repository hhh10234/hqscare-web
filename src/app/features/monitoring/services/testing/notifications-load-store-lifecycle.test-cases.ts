import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import { NotificationsLoadStore } from '../notifications-load.store';
import {
  createSamplePage,
  expectFullPublicState,
  type LoadStoreTestContext,
  settleTicket,
} from './notifications-load-store.test-support';

/**
 * Registers lifecycle, clear, destroy, and dual injector isolation test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerLoadStoreLifecycleTests(getContext: () => LoadStoreTestContext): void {
  describe('lifecycle, clear, destroy, and dual injector isolation', () => {
    it.each(['success', 'error'] as const)(
      'clears active snapshot and discards pending ticket on live clear (%s)',
      (action) => {
        const { store } = getContext();
        const begin = store.beginLoad();
        expect(begin.kind).toBe('proceed');
        if (begin.kind !== 'proceed') return;

        store.clear();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        const err: NotificationError = { kind: 'unknown' };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err);
        const res = settleTicket(store, begin.ticket, action, createSamplePage(), err, normSpy);
        expect(res).toBe('discarded');
        expect(normSpy).not.toHaveBeenCalled();

        store.clear();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
      },
    );

    it('directly clears populated settled page state and remains idle on repeated clear', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const page = createSamplePage('direct-clear-page');
      expect(store.settleSuccess(begin.ticket, page)).toBe('accepted');
      expectFullPublicState(store, { notificationsPage: page, loading: false, error: null }, page);

      store.clear();
      expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

      store.clear();
      expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
    });

    it('directly clears populated settled error state and remains idle on repeated clear', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const err: NotificationError = {
        kind: 'handled',
        status: 500,
        retryAfter: null,
        errorCode: 'SERVER_ERROR',
        traceId: 'trace-clear-err',
      };
      const res = store.settleRawError(begin.ticket, new Error('backend 500'), () => err);
      expect(res).toStrictEqual({ kind: 'error', error: err });
      expectFullPublicState(store, { error: err, loading: false, notificationsPage: null });

      store.clear();
      expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

      store.clear();
      expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
    });

    it.each(['success', 'error'] as const)(
      'clear with in-flight pending ticket after settled page preserves query state and invalidates ticket (%s)',
      (action) => {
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
        expectFullPublicState(store, { loading: true });

        store.clear();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        const err: NotificationError = { kind: 'unknown' };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err);
        const res = settleTicket(
          store,
          begin2.ticket,
          action,
          createSamplePage('p2'),
          err,
          normSpy,
        );
        expect(res).toBe('discarded');
        expect(normSpy).not.toHaveBeenCalled();

        store.clear();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
      },
    );

    it.each(['success', 'error'] as const)(
      'clear with in-flight pending ticket after settled error preserves query state and invalidates ticket (%s)',
      (action) => {
        const { store } = getContext();
        const begin1 = store.beginLoad();
        expect(begin1.kind).toBe('proceed');
        if (begin1.kind !== 'proceed') return;

        const err1: NotificationError = { kind: 'timeout' };
        const resErr = store.settleRawError(begin1.ticket, new Error('timeout'), () => err1);
        expect(resErr).toStrictEqual({ kind: 'error', error: err1 });
        expectFullPublicState(store, { error: err1 });

        const begin2 = store.beginLoad();
        expect(begin2.kind).toBe('proceed');
        if (begin2.kind !== 'proceed') return;
        expectFullPublicState(store, { loading: true });

        store.clear();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });

        const err2: NotificationError = { kind: 'unknown' };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err2);
        const res = settleTicket(
          store,
          begin2.ticket,
          action,
          createSamplePage('p2'),
          err2,
          normSpy,
        );
        expect(res).toBe('discarded');
        expect(normSpy).not.toHaveBeenCalled();

        store.clear();
        expectFullPublicState(store, { loading: false, notificationsPage: null, error: null });
      },
    );

    it.each(['success', 'error'] as const)(
      'discards pending ticket when store is destroyed (%s)',
      (action) => {
        const { store } = getContext();
        const begin = store.beginLoad();
        expect(begin.kind).toBe('proceed');
        if (begin.kind !== 'proceed') return;

        store.ngOnDestroy();
        const err: NotificationError = { kind: 'unknown' };
        const normSpy = vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(err);
        const res = settleTicket(store, begin.ticket, action, createSamplePage(), err, normSpy);
        expect(res).toBe('discarded');
        expect(normSpy).not.toHaveBeenCalled();
      },
    );

    it('guards destroyed entry before reading auth or snapshot, and safely no-ops on clear/destroy', () => {
      const { sessionStateSignal, roleSignal, sessionStateGetter, store } = getContext();
      sessionStateSignal.set('anonymous');
      roleSignal.set(null);
      sessionStateGetter.mockClear();

      store.ngOnDestroy();
      expect(sessionStateGetter).not.toHaveBeenCalled();

      const beginOutcome = store.beginLoad();
      expect(beginOutcome).toStrictEqual({ kind: 'discarded' });
      expect(sessionStateGetter).not.toHaveBeenCalled();

      expect(() => store.clear()).not.toThrow();
      expect(() => store.ngOnDestroy()).not.toThrow();
      expect(sessionStateGetter).not.toHaveBeenCalled();
    });

    it('leaves established public state unchanged on post-destroy clear and repeated destroy', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const page = createSamplePage('established');
      expect(store.settleSuccess(begin.ticket, page)).toBe('accepted');
      expectFullPublicState(store, { notificationsPage: page }, page);

      store.ngOnDestroy();
      store.clear();
      store.ngOnDestroy();

      expectFullPublicState(store, { notificationsPage: page }, page);
    });

    it('leaves established error state unchanged on post-destroy clear and repeated destroy', () => {
      const { store } = getContext();
      const begin = store.beginLoad();
      expect(begin.kind).toBe('proceed');
      if (begin.kind !== 'proceed') return;

      const err: NotificationError = { kind: 'timeout' };
      const outcome = store.settleRawError(begin.ticket, new Error('timeout'), () => err);
      expect(outcome).toStrictEqual({ kind: 'error', error: err });
      expectFullPublicState(store, { error: err });

      store.ngOnDestroy();
      store.clear();
      store.ngOnDestroy();

      expectFullPublicState(store, { error: err });
    });

    it('isolates lifecycle between independent child injector store instances', () => {
      const parentInjector = TestBed.inject(Injector);
      const childInjector1 = Injector.create({
        providers: [NotificationsLoadStore],
        parent: parentInjector,
      });
      const childInjector2 = Injector.create({
        providers: [NotificationsLoadStore],
        parent: parentInjector,
      });

      const s1 = childInjector1.get(NotificationsLoadStore);
      const s2 = childInjector2.get(NotificationsLoadStore);

      s1.ngOnDestroy();
      expect(s1.beginLoad()).toStrictEqual({ kind: 'discarded' });
      expect(s2.beginLoad().kind).toBe('proceed');
    });
  });
}
