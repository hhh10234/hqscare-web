import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-dto';
import { AuthService } from '@core/auth/auth.service';
import type { NotificationError } from '../models/notification-error.model';
import { type BeginLoadOutcome, NotificationsLoadStore } from './notifications-load.store';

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
});
