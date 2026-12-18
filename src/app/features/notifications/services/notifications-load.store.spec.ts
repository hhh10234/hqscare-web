import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { AuthService } from '@core/auth/auth.service';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import { NotificationReadBarrier } from './notification-read-barrier';
import {
  type BeginLoadOutcome,
  type BeginRefreshOutcome,
  NotificationsLoadStore,
} from './notifications-load.store';

const samplePage: PaginatedListOfNotificationDto = {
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

function requireProceed(outcome: BeginLoadOutcome): Extract<BeginLoadOutcome, { kind: 'proceed' }> {
  expect(outcome.kind).toBe('proceed');
  if (outcome.kind !== 'proceed') {
    throw new Error(`Expected proceed outcome but received ${outcome.kind}`);
  }
  return outcome;
}

describe('NotificationsLoadStore (Primary Lifecycle 3A)', () => {
  let store: NotificationsLoadStore;
  let sessionState: ReturnType<typeof signal<string>>;
  let role: ReturnType<typeof signal<string | null>>;
  let sessionEpoch: ReturnType<typeof signal<number>>;

  beforeEach(() => {
    sessionState = signal('authenticated');
    role = signal<string | null>('CooperativeRepresentative');
    sessionEpoch = signal(1);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        NotificationsLoadStore,
        {
          provide: AuthService,
          useValue: {
            sessionState: () => sessionState(),
            role: () => role(),
            sessionEpoch: () => sessionEpoch(),
          },
        },
      ],
    });
    store = TestBed.inject(NotificationsLoadStore);
  });

  describe('initialization and role authorization', () => {
    it('initializes with idle public state when authenticated under an allowed system role', () => {
      expect(store.notificationsPage()).toBeNull();
      expect(store.loading()).toBe(false);
      expect(store.filter()).toBe('All');
      expect(store.pageNumber()).toBe(1);
      expect(store.pageSize()).toBe(20);
    });

    it('permits authorized access under OrchardOwner role', () => {
      role.set('OrchardOwner');
      expect(requireProceed(store.beginLoad()).ticket.generation).toBe(1);
      expect(store.loading()).toBe(true);
    });

    it.each([
      { state: 'checking', role: 'OrchardOwner' },
      { state: 'anonymous', role: null },
      { state: 'authenticated', role: 'SystemAdmin' },
    ] as const)('masks protected selectors when state=$state role=$role', ({ state, role: r }) => {
      sessionState.set(state);
      role.set(r);
      expect(store.notificationsPage()).toBeNull();
      expect(store.loading()).toBe(false);
      expect(store.beginLoad().kind).toBe('unauthorized');
    });

    it('masks populated notificationsPage when auth session is lost or changed to unauthorized role', () => {
      const { ticket: ticket1 } = requireProceed(store.beginLoad());
      expect(store.settleSuccess(ticket1, samplePage)).toBe('accepted');
      expect(store.notificationsPage()).toBe(samplePage);

      sessionState.set('checking');
      expect(store.notificationsPage()).toBeNull();

      sessionState.set('authenticated');
      const { ticket: ticket2 } = requireProceed(store.beginLoad());
      expect(store.settleSuccess(ticket2, samplePage)).toBe('accepted');
      expect(store.notificationsPage()).toBe(samplePage);

      role.set('SystemAdmin');
      expect(store.notificationsPage()).toBeNull();
    });
  });

  describe('beginLoad and intent validation', () => {
    it('initiates load lifecycle and returns proceed with valid params and ticket', () => {
      const defaultLoad = requireProceed(store.beginLoad());
      expect(defaultLoad.params).toEqual({ pageNumber: 1, pageSize: 20 });
      expect(Object.prototype.hasOwnProperty.call(defaultLoad.params, 'isRead')).toBe(false);

      const { ticket, params } = requireProceed(
        store.beginLoad({ kind: 'load', filter: 'Unread', pageNumber: 2, pageSize: 10 }),
      );
      expect(params).toEqual({ isRead: false, pageNumber: 2, pageSize: 10 });
      expect(ticket.generation).toBe(2);
      expect(ticket.contextToken).toBeDefined();
      expect(store.loading()).toBe(true);
      expect(store.filter()).toBe('Unread');
      expect(store.pageNumber()).toBe(2);
      expect(store.pageSize()).toBe(10);
    });

    it('rejects invalid query intent without corrupting in-flight ticket or query state', () => {
      const { ticket } = requireProceed(
        store.beginLoad({ kind: 'load', filter: 'Read', pageNumber: 3, pageSize: 15 }),
      );
      expect(store.beginLoad({ kind: 'load', pageSize: 0 }).kind).toBe('invalid');
      expect(store.loading()).toBe(true);
      expect(store.filter()).toBe('Read');
      expect(store.pageNumber()).toBe(3);
      expect(store.pageSize()).toBe(15);

      expect(store.settleSuccess(ticket, samplePage)).toBe('accepted');
      expect(store.loading()).toBe(false);
      expect(store.notificationsPage()).toBe(samplePage);
    });

    it('returns unauthorized when unauthenticated and discarded when destroyed', () => {
      sessionState.set('anonymous');
      expect(store.beginLoad().kind).toBe('unauthorized');
      expect(store.loading()).toBe(false);

      sessionState.set('authenticated');
      store.ngOnDestroy();
      expect(store.beginLoad().kind).toBe('discarded');
    });
  });

  describe('settleSuccess and generation staleness', () => {
    it('settles success, updates notificationsPage, and discards older generation', () => {
      const { ticket: ticket1 } = requireProceed(store.beginLoad());
      const { ticket: ticket2 } = requireProceed(store.beginLoad());
      expect(store.settleSuccess(ticket1, samplePage)).toBe('discarded');
      expect(store.loading()).toBe(true);

      expect(store.settleSuccess(ticket2, samplePage)).toBe('accepted');
      expect(store.loading()).toBe(false);
      expect(store.notificationsPage()).toBe(samplePage);
    });
  });

  describe('auth transitions and contextToken invalidation', () => {
    const TRANSITIONS = [
      {
        name: 'intermediate checking',
        s1: () => sessionState.set('checking'),
        s2: () => sessionState.set('authenticated'),
      },
      {
        name: 'role A -> B -> A',
        s1: () => role.set('OrchardOwner'),
        s2: () => role.set('CooperativeRepresentative'),
      },
      {
        name: 'epoch advance',
        s1: () => sessionEpoch.set(2),
        s2: () => sessionEpoch.set(2),
      },
    ] as const;

    it.each(TRANSITIONS)('discards in-flight ticket on $name', ({ s1, s2 }) => {
      const { ticket } = requireProceed(store.beginLoad());
      s1();
      expect(store.notificationsPage()).toBeNull();
      expect(store.loading()).toBe(false);
      s2();
      expect(store.notificationsPage()).toBeNull();
      expect(store.loading()).toBe(false);

      expect(store.settleSuccess(ticket, samplePage)).toBe('discarded');
      expect(store.notificationsPage()).toBeNull();
      expect(store.loading()).toBe(false);
    });
  });

  describe('clear and ngOnDestroy', () => {
    it('clear resets loading and page while preserving query parameters and invalidating ticket', () => {
      const { ticket } = requireProceed(store.beginLoad({ kind: 'set-filter', filter: 'Read' }));
      expect(store.settleSuccess(ticket, samplePage)).toBe('accepted');
      expect(store.filter()).toBe('Read');
      expect(store.notificationsPage()).toBe(samplePage);

      store.clear();
      expect(store.notificationsPage()).toBeNull();
      expect(store.loading()).toBe(false);
      expect(store.filter()).toBe('Read');
      expect(store.settleSuccess(ticket, samplePage)).toBe('discarded');
    });

    it('ngOnDestroy marks store destroyed and invalidates in-flight tickets', () => {
      const { ticket } = requireProceed(store.beginLoad());
      store.ngOnDestroy();
      expect(store.settleSuccess(ticket, samplePage)).toBe('discarded');
    });
  });

  describe('error settlement (3B Lifecycle)', () => {
    const dummyHttpError: NotificationError = {
      kind: 'http',
      status: 500,
      errorCode: 'INTERNAL_ERROR',
      traceId: 'trace-123',
    };
    const dummyDiscardedError: NotificationError = {
      kind: 'discarded',
    };

    it('settles error and updates error signal while resetting loading and page', () => {
      const { ticket } = requireProceed(
        store.beginLoad({ kind: 'load', filter: 'Read', pageNumber: 3, pageSize: 15 }),
      );
      expect(store.loading()).toBe(true);
      expect(store.filter()).toBe('Read');
      expect(store.pageNumber()).toBe(3);
      expect(store.pageSize()).toBe(15);

      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue(dummyHttpError);
      const rawErr = new Error('Transport failure');

      const outcome = store.settleRawError(ticket, rawErr, normalize);
      expect(outcome).toEqual({ kind: 'error', error: dummyHttpError });
      if (outcome.kind === 'error') {
        expect(outcome.error).toBe(dummyHttpError);
      }
      expect(normalize).toHaveBeenCalledTimes(1);
      expect(normalize).toHaveBeenCalledWith(rawErr);

      expect(store.loading()).toBe(false);
      expect(store.notificationsPage()).toBeNull();
      expect(store.error()).toBe(dummyHttpError);
      expect(store.filter()).toBe('Read');
      expect(store.pageNumber()).toBe(3);
      expect(store.pageSize()).toBe(15);
    });

    it('settles discarded error by resetting loading, page, and error while returning discarded', () => {
      const { ticket } = requireProceed(store.beginLoad());
      expect(store.loading()).toBe(true);

      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue(dummyDiscardedError);
      const rawErr = new Error('Session discarded');

      const outcome = store.settleRawError(ticket, rawErr, normalize);
      expect(outcome).toEqual({ kind: 'discarded' });
      expect(normalize).toHaveBeenCalledTimes(1);
      expect(normalize).toHaveBeenCalledWith(rawErr);

      expect(store.loading()).toBe(false);
      expect(store.notificationsPage()).toBeNull();
      expect(store.error()).toBeNull();
    });

    it('discards stale error from older generation while newer request is pending or accepted', () => {
      const { ticket: ticket1 } = requireProceed(store.beginLoad());
      const { ticket: ticket2 } = requireProceed(store.beginLoad());

      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue(dummyHttpError);
      const rawErr = {
        get message(): string {
          throw new Error('Raw error property should not be accessed on stale ticket');
        },
      };

      // Older ticket1 arrives while ticket2 is pending
      expect(store.settleRawError(ticket1, rawErr, normalize)).toEqual({ kind: 'discarded' });
      expect(normalize).not.toHaveBeenCalled();
      expect(store.loading()).toBe(true);
      expect(store.error()).toBeNull();

      // Settle newer ticket2 with success
      expect(store.settleSuccess(ticket2, samplePage)).toBe('accepted');
      expect(store.notificationsPage()).toBe(samplePage);
      expect(store.loading()).toBe(false);
      expect(store.error()).toBeNull();

      // Late ticket1 arrives after ticket2 has already settled with success
      expect(store.settleRawError(ticket1, rawErr, normalize)).toEqual({ kind: 'discarded' });
      expect(normalize).not.toHaveBeenCalled();
      expect(store.notificationsPage()).toBe(samplePage);
      expect(store.error()).toBeNull();
    });

    describe('auth transitions and error state invalidation', () => {
      const ERROR_TRANSITIONS = [
        {
          name: 'intermediate checking',
          s1: () => sessionState.set('checking'),
          s2: () => sessionState.set('authenticated'),
        },
        {
          name: 'role A -> B -> A',
          s1: () => role.set('OrchardOwner'),
          s2: () => role.set('CooperativeRepresentative'),
        },
        {
          name: 'epoch advance',
          s1: () => sessionEpoch.set(2),
          s2: () => sessionEpoch.set(2),
        },
      ] as const;

      it.each(ERROR_TRANSITIONS)(
        'resets active error and discards in-flight error ticket on $name',
        ({ s1, s2 }) => {
          const { ticket } = requireProceed(store.beginLoad());
          const normalize = vi
            .fn<(raw: unknown) => NotificationError>()
            .mockReturnValue(dummyHttpError);
          expect(store.settleRawError(ticket, new Error('err'), normalize)).toEqual({
            kind: 'error',
            error: dummyHttpError,
          });
          expect(store.error()).toBe(dummyHttpError);

          s1();
          expect(store.error()).toBeNull();
          expect(store.loading()).toBe(false);

          s2();
          expect(store.error()).toBeNull();
          expect(store.loading()).toBe(false);

          const lateNormalize = vi
            .fn<(raw: unknown) => NotificationError>()
            .mockReturnValue(dummyHttpError);
          expect(store.settleRawError(ticket, new Error('late'), lateNormalize)).toEqual({
            kind: 'discarded',
          });
          expect(lateNormalize).not.toHaveBeenCalled();
          expect(store.error()).toBeNull();
        },
      );
    });

    it('discards old error ticket on anonymous session without invoking normalize', () => {
      const { ticket } = requireProceed(store.beginLoad());
      sessionState.set('anonymous');

      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue(dummyHttpError);
      expect(store.settleRawError(ticket, new Error('fail'), normalize)).toEqual({
        kind: 'discarded',
      });
      expect(normalize).not.toHaveBeenCalled();
      expect(store.error()).toBeNull();
    });

    it('discards in-flight error ticket after ngOnDestroy without invoking normalize', () => {
      const { ticket } = requireProceed(store.beginLoad());
      store.ngOnDestroy();

      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue(dummyHttpError);
      expect(store.settleRawError(ticket, new Error('destroy'), normalize)).toEqual({
        kind: 'discarded',
      });
      expect(normalize).not.toHaveBeenCalled();
    });

    it('preserves pending load ticket and active error across invalid query intents', () => {
      const { ticket } = requireProceed(store.beginLoad({ kind: 'set-filter', filter: 'Unread' }));
      expect(store.loading()).toBe(true);

      // Invalid query intent (pageNumber 0 is invalid)
      const invalid = store.beginLoad({ kind: 'set-page', pageNumber: 0 });
      expect(invalid.kind).toBe('invalid');
      expect(store.loading()).toBe(true);
      expect(store.filter()).toBe('Unread');

      // Original in-flight ticket can still settle error
      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue(dummyHttpError);
      expect(store.settleRawError(ticket, new Error('transport fail'), normalize)).toEqual({
        kind: 'error',
        error: dummyHttpError,
      });
      expect(store.error()).toBe(dummyHttpError);
      expect(store.loading()).toBe(false);

      // Subsequent invalid intent preserves populated error
      const invalid2 = store.beginLoad({ kind: 'set-page', pageNumber: -1 });
      expect(invalid2.kind).toBe('invalid');
      expect(store.error()).toBe(dummyHttpError);
      expect(store.loading()).toBe(false);

      // Genuine beginLoad clears error and enters loading
      const proceed = requireProceed(store.beginLoad({ kind: 'load' }));
      expect(store.error()).toBeNull();
      expect(store.loading()).toBe(true);
      expect(store.settleSuccess(proceed.ticket, samplePage)).toBe('accepted');
    });

    it('clear resets error state while preserving query parameters and invalidating ticket', () => {
      const { ticket } = requireProceed(store.beginLoad({ kind: 'set-filter', filter: 'Read' }));
      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue(dummyHttpError);
      expect(store.settleRawError(ticket, new Error('fail'), normalize)).toEqual({
        kind: 'error',
        error: dummyHttpError,
      });
      expect(store.error()).toBe(dummyHttpError);
      expect(store.filter()).toBe('Read');

      store.clear();
      expect(store.error()).toBeNull();
      expect(store.filter()).toBe('Read');
      expect(store.loading()).toBe(false);

      expect(store.settleRawError(ticket, new Error('late'), normalize)).toEqual({
        kind: 'discarded',
      });
    });

    it('propagates exception when normalize callback throws without writing erroneous state', () => {
      const { ticket } = requireProceed(store.beginLoad());
      const normalizeErr = new Error('Normalizer unexpected crash');
      const normalize = vi.fn<(raw: unknown) => NotificationError>().mockImplementation(() => {
        throw normalizeErr;
      });

      expect(() => store.settleRawError(ticket, 'raw', normalize)).toThrow(normalizeErr);
      expect(store.loading()).toBe(true);
      expect(store.error()).toBeNull();
    });
  });

  describe('read confirmation barrier (3C Lifecycle)', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function createSamplePageWithItems(
      items: { id: string; isRead: boolean }[],
    ): PaginatedListOfNotificationDto {
      return {
        items: items.map((item) => ({
          id: item.id,
          isRead: item.isRead,
          content: 'Test content ' + item.id,
          createdAt: '2026-11-14T00:00:00Z',
          eventType: 'System',
          referenceRecordId: null,
          referenceRecordType: null,
        })),
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: items.length,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
    }

    describe('auth transitions and read barrier reset', () => {
      it.each([
        {
          name: 'intermediate checking',
          transition: () => sessionState.set('checking'),
        },
        {
          name: 'role A -> B -> A',
          transition: () => {
            role.set('OrchardOwner');
            store.filter();
            role.set('CooperativeRepresentative');
          },
        },
        {
          name: 'epoch advance',
          transition: () => sessionEpoch.set(2),
        },
      ] as const)(
        'resets read barrier on $name while preserving monotonic revision sequence',
        ({ transition }) => {
          const resetSpy = vi.spyOn(NotificationReadBarrier.prototype, 'reset');
          store.filter();
          resetSpy.mockClear();

          store.confirmItemRead('notif-1', true);

          transition();
          expect(store.filter()).toBe('All');
          expect(store.notificationsPage()).toBeNull();
          expect(resetSpy).toHaveBeenCalled();
        },
      );

      it('retains fresh confirmation when confirmItemRead is called immediately after auth change before selector reads', () => {
        store.confirmItemRead('notif-0', true);
        const initialRev = requireProceed(store.beginLoad()).ticket.dispatchRevision;
        expect(initialRev).toBeGreaterThanOrEqual(1);

        sessionEpoch.set(2);
        store.confirmItemRead('notif-1', true);

        const { ticket } = requireProceed(store.beginLoad());
        expect(ticket.dispatchRevision).toBeGreaterThan(initialRev);

        const rawPage = createSamplePageWithItems([{ id: 'notif-1', isRead: false }]);
        expect(store.settleSuccess(ticket, rawPage)).toBe('accepted');
        expect(store.notificationsPage()?.items[0].isRead).toBe(false);
      });
    });

    it.each([
      { state: 'anonymous', role: null },
      { state: 'checking', role: 'CooperativeRepresentative' },
      { state: 'authenticated', role: 'SystemAdmin' },
    ] as const)('ignores confirmItemRead when state=$state role=$role', ({ state, role: r }) => {
      const recordSpy = vi.spyOn(NotificationReadBarrier.prototype, 'recordConfirmation');
      sessionState.set(state);
      role.set(r);

      store.confirmItemRead('notif-1', true);
      expect(recordSpy).not.toHaveBeenCalled();
      expect(store.notificationsPage()).toBeNull();
    });

    it('ignores confirmItemRead after ngOnDestroy', () => {
      const recordSpy = vi.spyOn(NotificationReadBarrier.prototype, 'recordConfirmation');
      store.ngOnDestroy();

      store.confirmItemRead('notif-1', true);
      expect(recordSpy).not.toHaveBeenCalled();
    });

    it('overlays confirmed read on in-flight load request when confirmation occurred after dispatch', () => {
      const { ticket } = requireProceed(store.beginLoad());
      expect(ticket.dispatchRevision).toBe(0);

      store.confirmItemRead('notif-1', true);

      const rawPage = createSamplePageWithItems([{ id: 'notif-1', isRead: false }]);
      expect(store.settleSuccess(ticket, rawPage)).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);
      expect(rawPage.items[0].isRead).toBe(false);
    });

    it('treats load request dispatched after confirmation as server-authoritative without overlay', () => {
      store.confirmItemRead('notif-1', true);

      const { ticket } = requireProceed(store.beginLoad());
      expect(ticket.dispatchRevision).toBe(1);

      const rawPage = createSamplePageWithItems([{ id: 'notif-1', isRead: false }]);
      expect(store.settleSuccess(ticket, rawPage)).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);
    });

    it('discards older success without clearing newer active dispatch or corrupting newer overlay', () => {
      const { ticket: ticket1 } = requireProceed(store.beginLoad());
      const { ticket: ticket2 } = requireProceed(store.beginLoad());

      store.confirmItemRead('notif-1', true);

      const page1 = createSamplePageWithItems([{ id: 'notif-old', isRead: false }]);
      expect(store.settleSuccess(ticket1, page1)).toBe('discarded');
      expect(store.loading()).toBe(true);

      const page2 = createSamplePageWithItems([{ id: 'notif-1', isRead: false }]);
      expect(store.settleSuccess(ticket2, page2)).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);
      expect(store.loading()).toBe(false);
    });

    it('discards stale error from older dispatch without clearing active dispatch or pruning confirmation overlay', () => {
      const { ticket: ticket1 } = requireProceed(store.beginLoad());
      const { ticket: ticket2 } = requireProceed(store.beginLoad());

      store.confirmItemRead('notif-1', true);

      const normalize = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue({ kind: 'http', status: 500, errorCode: null, traceId: null });

      const outcome = store.settleRawError(ticket1, new Error('old error'), normalize);
      expect(outcome).toEqual({ kind: 'discarded' });
      expect(normalize).not.toHaveBeenCalled();
      expect(store.loading()).toBe(true);

      const rawPage = createSamplePageWithItems([{ id: 'notif-1', isRead: false }]);
      expect(store.settleSuccess(ticket2, rawPage)).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);
      expect(rawPage.items[0].isRead).toBe(false);
      expect(store.loading()).toBe(false);
    });

    it('resets read barrier on clear and ngOnDestroy with fresh GET being server-authoritative', () => {
      const resetSpy = vi.spyOn(NotificationReadBarrier.prototype, 'reset');
      store.filter();
      resetSpy.mockClear();

      store.confirmItemRead('notif-1', true);

      store.clear();
      expect(resetSpy).toHaveBeenCalled();

      const { ticket } = requireProceed(store.beginLoad());
      const rawPage = createSamplePageWithItems([{ id: 'notif-1', isRead: false }]);
      expect(store.settleSuccess(ticket, rawPage)).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(false);

      resetSpy.mockClear();
      store.ngOnDestroy();
      expect(resetSpy).toHaveBeenCalled();
    });

    it('immutably updates page items on confirmItemRead preserving unaffected item and metadata references', () => {
      const { ticket } = requireProceed(store.beginLoad());
      const rawPage = createSamplePageWithItems([
        { id: 'notif-1', isRead: false },
        { id: 'notif-2', isRead: false },
      ]);
      expect(store.settleSuccess(ticket, rawPage)).toBe('accepted');

      const beforePage = store.notificationsPage();
      expect(beforePage).toBe(rawPage);
      if (beforePage === null) {
        throw new Error('Expected notificationsPage to be populated');
      }
      const beforeItem2 = beforePage.items[1];
      const beforeMetadata = beforePage.metadata;

      store.confirmItemRead('notif-1', true);

      const afterPage = store.notificationsPage();
      expect(afterPage).not.toBeNull();
      if (afterPage === null) {
        throw new Error('Expected notificationsPage to remain populated');
      }
      expect(afterPage).not.toBe(beforePage);
      expect(afterPage.items).not.toBe(beforePage.items);
      expect(afterPage.items[0]).not.toBe(rawPage.items[0]);
      expect(afterPage.items[0].isRead).toBe(true);
      expect(afterPage.items[1]).toBe(beforeItem2);
      expect(afterPage.metadata).toBe(beforeMetadata);
      expect(rawPage.items[0].isRead).toBe(false);

      // No-op confirmation preserves BOTH page and items references
      store.confirmItemRead('notif-1', true);
      expect(store.notificationsPage()).toBe(afterPage);
      expect(store.notificationsPage()?.items).toBe(afterPage.items);

      // Non-matching ID preserves BOTH page and items references
      store.confirmItemRead('non-matching-id', true);
      expect(store.notificationsPage()).toBe(afterPage);
      expect(store.notificationsPage()?.items).toBe(afterPage.items);
    });

    it('preserves active GET dispatch and confirmation overlay across invalid query intent', () => {
      const { ticket } = requireProceed(store.beginLoad());
      store.confirmItemRead('notif-1', true);

      const invalid = store.beginLoad({ kind: 'set-page', pageNumber: 0 });
      expect(invalid.kind).toBe('invalid');
      expect(store.loading()).toBe(true);

      const rawPage = createSamplePageWithItems([{ id: 'notif-1', isRead: false }]);
      expect(store.settleSuccess(ticket, rawPage)).toBe('accepted');
      expect(store.notificationsPage()?.items[0].isRead).toBe(true);
      expect(store.loading()).toBe(false);
    });

    it('clears active dispatch on current error or discarded settlement but not on stale error', () => {
      const clearSpy = vi.spyOn(NotificationReadBarrier.prototype, 'clearActiveDispatch');

      // 1. Current error clears active dispatch
      const { ticket: ticket1 } = requireProceed(store.beginLoad());
      const normalize1 = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue({ kind: 'http', status: 500, errorCode: null, traceId: null });
      expect(store.settleRawError(ticket1, new Error('fail'), normalize1)).toEqual({
        kind: 'error',
        error: { kind: 'http', status: 500, errorCode: null, traceId: null },
      });
      expect(clearSpy).toHaveBeenCalledWith(ticket1.dispatchRevision);

      // 2. Current discarded clears active dispatch
      clearSpy.mockClear();
      const { ticket: ticket2 } = requireProceed(store.beginLoad());
      const normalize2 = vi
        .fn<(raw: unknown) => NotificationError>()
        .mockReturnValue({ kind: 'discarded' });
      expect(store.settleRawError(ticket2, new Error('discard'), normalize2)).toEqual({
        kind: 'discarded',
      });
      expect(clearSpy).toHaveBeenCalledWith(ticket2.dispatchRevision);

      // 3. Stale error does NOT clear active dispatch
      clearSpy.mockClear();
      const { ticket: ticketStale } = requireProceed(store.beginLoad());
      const { ticket: ticketActive } = requireProceed(store.beginLoad());
      expect(store.settleRawError(ticketStale, new Error('stale'), normalize1)).toEqual({
        kind: 'discarded',
      });
      expect(clearSpy).not.toHaveBeenCalled();
      expect(store.loading()).toBe(true);

      // Settle active ticket
      expect(store.settleSuccess(ticketActive, samplePage)).toBe('accepted');
      expect(clearSpy).toHaveBeenCalledWith(ticketActive.dispatchRevision);
    });
  });

  describe('refresh success lifecycle and contract (3D1 Lifecycle)', () => {
    /**
     * Asserts that beginInternalRefresh returned a proceed outcome and narrows type.
     *
     * @param outcome - The begin refresh outcome.
     * @returns The narrowed proceed outcome.
     */
    function requireRefreshProceed(
      outcome: BeginRefreshOutcome,
    ): Extract<BeginRefreshOutcome, { kind: 'proceed' }> {
      expect(outcome.kind).toBe('proceed');
      if (outcome.kind !== 'proceed') {
        throw new Error(`Expected proceed outcome but received ${outcome.kind}`);
      }
      return outcome;
    }

    /**
     * Creates a single-item PaginatedListOfNotificationDto test fixture.
     *
     * @param id - Item ID.
     * @param isRead - Read state.
     * @returns Test page fixture.
     */
    function createSamplePageWithItem(id: string, isRead: boolean): PaginatedListOfNotificationDto {
      return {
        items: [
          {
            id,
            isRead,
            content: 'Refresh item ' + id,
            createdAt: '2026-11-15T00:00:00Z',
            eventType: 'System',
            referenceRecordId: null,
            referenceRecordType: null,
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
    }

    describe('beginInternalRefresh parameter generation, targetPage validation, and query preservation', () => {
      it('proceeds with valid query params and ticket omitting isRead when filter is All', () => {
        const begin = requireRefreshProceed(store.beginInternalRefresh(1, 10));
        expect(begin.params).toEqual({ pageNumber: 1, pageSize: 20 });
        expect(Object.prototype.hasOwnProperty.call(begin.params, 'isRead')).toBe(false);
        expect(begin.ticket.generation).toBe(1);
        expect(begin.ticket.userQueryEpoch).toBe(1);
        expect(begin.ticket.cycleId).toBe(10);
        expect(begin.ticket.targetPage).toBe(1);
        expect(store.refreshLoading()).toBe(true);
      });

      it('builds params with isRead false when current filter is Unread and true when filter is Read', () => {
        const loadOutcomeUnread = store.beginLoad({ kind: 'set-filter', filter: 'Unread' });
        const { ticket: ticketUnread } = requireProceed(loadOutcomeUnread);
        expect(store.settleSuccess(ticketUnread, samplePage)).toBe('accepted');

        const beginUnread = requireRefreshProceed(store.beginInternalRefresh(1, 11));
        expect(beginUnread.params.isRead).toBe(false);

        const loadOutcomeRead = store.beginLoad({ kind: 'set-filter', filter: 'Read' });
        const { ticket: ticketRead } = requireProceed(loadOutcomeRead);
        expect(store.settleSuccess(ticketRead, samplePage)).toBe('accepted');

        const beginRead = requireRefreshProceed(store.beginInternalRefresh(1, 12));
        expect(beginRead.params.isRead).toBe(true);
      });

      it.each([0, -1, NaN, Infinity])(
        'discards beginInternalRefresh with invalid targetPage=%s before generation bump or barrier dispatch',
        (invalidPage) => {
          expect(store.refreshLoading()).toBe(false);
          expect(store.beginInternalRefresh(1, 14, invalidPage).kind).toBe('discarded');
          expect(store.refreshLoading()).toBe(false);

          const validBegin = requireRefreshProceed(store.beginInternalRefresh(1, 15));
          expect(store.refreshLoading()).toBe(true);
          const currentGen = validBegin.ticket.generation;

          expect(store.beginInternalRefresh(1, 16, invalidPage).kind).toBe('discarded');
          expect(store.refreshLoading()).toBe(true);

          // Valid in-flight ticket can still settle successfully
          const refreshPage = createSamplePageWithItem('notif-valid', false);
          expect(store.settleRefreshSuccess(validBegin.ticket, refreshPage, 1, 15)).toBe(
            'accepted',
          );
          expect(validBegin.ticket.generation).toBe(currentGen);
        },
      );

      it('carries corrective targetPage in ticket and params without mutating displayed pageNumber prematurely', () => {
        const loadOutcome = store.beginLoad({ kind: 'load', pageNumber: 3, pageSize: 15 });
        const { ticket: loadTicket } = requireProceed(loadOutcome);
        expect(store.settleSuccess(loadTicket, samplePage)).toBe('accepted');
        expect(store.pageNumber()).toBe(3);

        const begin = requireRefreshProceed(store.beginInternalRefresh(1, 12, 1));
        expect(begin.params.pageNumber).toBe(1);
        expect(begin.ticket.targetPage).toBe(1);
        expect(store.pageNumber()).toBe(3);
        expect(store.refreshLoading()).toBe(true);
      });
    });

    describe('settleRefreshSuccess and 5-point guards', () => {
      it('settles success, commits targetPage, applies overlay, and resets refreshLoading', () => {
        const loadOutcome = store.beginLoad({ kind: 'load', pageNumber: 3, pageSize: 15 });
        const { ticket: loadTicket } = requireProceed(loadOutcome);
        expect(store.settleSuccess(loadTicket, samplePage)).toBe('accepted');
        expect(store.pageNumber()).toBe(3);

        const begin = requireRefreshProceed(store.beginInternalRefresh(1, 20, 1));
        expect(store.pageNumber()).toBe(3);
        expect(store.refreshLoading()).toBe(true);

        store.confirmItemRead('notif-ref-1', true);

        const refreshPage = createSamplePageWithItem('notif-ref-1', false);
        const outcome = store.settleRefreshSuccess(begin.ticket, refreshPage, 1, 20);
        expect(outcome).toBe('accepted');
        expect(store.pageNumber()).toBe(1);
        expect(store.notificationsPage()?.items[0].isRead).toBe(true);
        expect(store.refreshLoading()).toBe(false);
      });

      it.each([
        { name: 'userQueryEpoch mismatch', epoch: 2, cycleId: 20 },
        { name: 'cycleId mismatch', epoch: 1, cycleId: 21 },
        { name: 'activeCycleId null', epoch: 1, cycleId: null },
      ] as const)('discards settleRefreshSuccess on $name', ({ epoch, cycleId }) => {
        const begin = requireRefreshProceed(store.beginInternalRefresh(1, 20));
        const refreshPage = createSamplePageWithItem('notif-ref-1', false);
        expect(store.settleRefreshSuccess(begin.ticket, refreshPage, epoch, cycleId)).toBe(
          'discarded',
        );
      });

      it('discards settleRefreshSuccess on stale generation after genuine user load', () => {
        const begin = requireRefreshProceed(store.beginInternalRefresh(1, 25));
        requireProceed(store.beginLoad({ kind: 'load' }));

        const refreshPage = createSamplePageWithItem('notif-ref-stale', false);
        expect(store.settleRefreshSuccess(begin.ticket, refreshPage, 1, 25)).toBe('discarded');
      });

      it('discards settleRefreshSuccess when context altered, destroyed, or unauthenticated', () => {
        const begin1 = requireRefreshProceed(store.beginInternalRefresh(1, 30));
        sessionEpoch.set(2);
        const refreshPage = createSamplePageWithItem('notif-ref-1', false);
        expect(store.settleRefreshSuccess(begin1.ticket, refreshPage, 1, 30)).toBe('discarded');

        sessionEpoch.set(1);
        const begin2 = requireRefreshProceed(store.beginInternalRefresh(1, 31));
        sessionState.set('anonymous');
        expect(store.settleRefreshSuccess(begin2.ticket, refreshPage, 1, 31)).toBe('discarded');

        sessionState.set('authenticated');
        const begin3 = requireRefreshProceed(store.beginInternalRefresh(1, 32));
        store.ngOnDestroy();
        expect(store.settleRefreshSuccess(begin3.ticket, refreshPage, 1, 32)).toBe('discarded');
      });
    });

    describe('cross-lifecycle read barrier overlay and dispatch ownership', () => {
      it('applies confirmed read overlay on in-flight refresh request without mutating raw DTO', () => {
        const begin = requireRefreshProceed(store.beginInternalRefresh(1, 35));
        store.confirmItemRead('notif-ref-1', true);

        const rawPage = createSamplePageWithItem('notif-ref-1', false);
        expect(store.settleRefreshSuccess(begin.ticket, rawPage, 1, 35)).toBe('accepted');
        expect(store.notificationsPage()?.items[0].isRead).toBe(true);
        expect(rawPage.items[0].isRead).toBe(false);
      });

      it('discards older refresh success without clearing active dispatch of newer in-flight GET', () => {
        const refreshBegin = requireRefreshProceed(store.beginInternalRefresh(1, 46));
        const { ticket: getTicket } = requireProceed(store.beginLoad());

        store.confirmItemRead('notif-1', true);

        const refreshPage = createSamplePageWithItem('notif-old-ref', false);
        expect(store.settleRefreshSuccess(refreshBegin.ticket, refreshPage, 1, 46)).toBe(
          'discarded',
        );

        const rawPage = createSamplePageWithItem('notif-1', false);
        expect(store.settleSuccess(getTicket, rawPage)).toBe('accepted');
        expect(store.notificationsPage()?.items[0].isRead).toBe(true);
      });
    });

    describe('user load isolation, invalid query preservation, and auth masking on populated states', () => {
      it('resets in-flight refreshLoading upon genuine beginLoad', () => {
        requireRefreshProceed(store.beginInternalRefresh(1, 50));
        expect(store.refreshLoading()).toBe(true);

        const proceed = requireProceed(store.beginLoad({ kind: 'load' }));
        expect(store.refreshLoading()).toBe(false);
        expect(store.settleSuccess(proceed.ticket, samplePage)).toBe('accepted');
      });

      it('preserves pending refreshLoading and allows in-flight refresh ticket to settle across invalid query intent', () => {
        const begin = requireRefreshProceed(store.beginInternalRefresh(1, 51));
        expect(store.refreshLoading()).toBe(true);

        const invalid = store.beginLoad({ kind: 'set-page', pageNumber: 0 });
        expect(invalid.kind).toBe('invalid');
        expect(store.refreshLoading()).toBe(true);

        const refreshPage = createSamplePageWithItem('notif-ref-1', false);
        expect(store.settleRefreshSuccess(begin.ticket, refreshPage, 1, 51)).toBe('accepted');
        expect(store.refreshLoading()).toBe(false);
      });

      it.each([
        { state: 'anonymous', role: null },
        { state: 'checking', role: 'CooperativeRepresentative' },
        { state: 'authenticated', role: 'SystemAdmin' },
      ] as const)(
        'masks populated refreshLoading when state=$state role=$role and linked-resets on return',
        ({ state, role: r }) => {
          requireRefreshProceed(store.beginInternalRefresh(1, 60));
          expect(store.refreshLoading()).toBe(true);

          // Transition to unauthorized state: masks selectors
          sessionState.set(state);
          role.set(r);
          expect(store.refreshLoading()).toBe(false);
          expect(store.beginInternalRefresh(1, 61).kind).toBe('unauthorized');

          // Return to authorized state: linkedSignal computation resets state to idle
          sessionState.set('authenticated');
          role.set('CooperativeRepresentative');
          store.filter(); // trigger linked computation
          expect(store.refreshLoading()).toBe(false);
        },
      );

      it('clear and ngOnDestroy reset populated refreshLoading and invalidate in-flight tickets', () => {
        const begin1 = requireRefreshProceed(store.beginInternalRefresh(1, 70));
        expect(store.refreshLoading()).toBe(true);

        store.clear();
        expect(store.refreshLoading()).toBe(false);

        const refreshPage = createSamplePageWithItem('notif-ref-1', false);
        expect(store.settleRefreshSuccess(begin1.ticket, refreshPage, 1, 70)).toBe('discarded');

        const begin2 = requireRefreshProceed(store.beginInternalRefresh(1, 71));
        expect(store.refreshLoading()).toBe(true);

        store.ngOnDestroy();
        expect(store.refreshLoading()).toBe(false);

        expect(store.settleRefreshSuccess(begin2.ticket, refreshPage, 1, 71)).toBe('discarded');
        expect(store.beginInternalRefresh(1, 72).kind).toBe('discarded');
      });
    });
  });
});
