import { describe, expect, it } from 'vitest';
import type { NotificationsGetNotifications$Params } from '@api/fn/notifications/notifications-get-notifications';
import { createIdleNotificationSnapshot } from './notification-state.util';
import { resolveNotificationQueryIntent } from './notification-intent.util';
import type { NotificationFilter } from '../models/notification-query.model';
import type {
  NotificationIntentResult,
  NotificationQueryIntent,
  NotificationQueryState,
} from '../models/notification-intent.model';

describe('resolveNotificationQueryIntent', () => {
  /**
   * Asserts valid intent result against query state and params.
   * @param res - Dispatched intent result under test.
   * @param filter - Expected active notification filter.
   * @param pageNumber - Expected one-based page number.
   * @param pageSize - Expected page size.
   * @param isRead - Expected optional read status filter.
   */
  function expectValid(
    res: NotificationIntentResult,
    filter: NotificationFilter,
    pageNumber: number,
    pageSize: number,
    isRead?: boolean,
  ): void {
    const expectedParams: NotificationsGetNotifications$Params =
      isRead !== undefined ? { pageNumber, pageSize, isRead } : { pageNumber, pageSize };
    expect(res).toStrictEqual({
      valid: true,
      filter,
      pageNumber,
      pageSize,
      params: expectedParams,
    });
    if (res.valid) {
      expect(Object.prototype.hasOwnProperty.call(res.params, 'isRead')).toBe(isRead !== undefined);
    }
  }

  /**
   * Asserts invalid pagination result and structure.
   * @param res - Dispatched intent result under test.
   */
  function expectInvalidPagination(res: NotificationIntentResult): void {
    expect(res).toStrictEqual({
      valid: false,
      error: {
        kind: 'validation',
        errorCode: null,
        traceId: null,
        validationErrors: [{ field: 'pagination', code: 'invalid' }],
      },
    });
  }

  describe('initial current from real idle factory (All, 1, 20)', () => {
    const current: NotificationQueryState = createIdleNotificationSnapshot();

    it('load refresh with no args retains All, 1, 20 and produces params without own isRead', () => {
      expectValid(resolveNotificationQueryIntent(current, { kind: 'load' }), 'All', 1, 20);
    });

    it('load with partial overrides for filter, page, and size', () => {
      const byFilter = resolveNotificationQueryIntent(current, { kind: 'load', filter: 'Unread' });
      expectValid(byFilter, 'Unread', 1, 20, false);
      expectValid(
        resolveNotificationQueryIntent(current, { kind: 'load', pageNumber: 3 }),
        'All',
        3,
        20,
      );
      expectValid(
        resolveNotificationQueryIntent(current, { kind: 'load', pageSize: 50 }),
        'All',
        1,
        50,
      );
    });
  });

  describe('nondefault current (Read, page 7, size 50)', () => {
    const current: NotificationQueryState = { filter: 'Read', pageNumber: 7, pageSize: 50 };

    it('load refresh preserves Read, page 7, size 50 and sets own isRead true', () => {
      expectValid(resolveNotificationQueryIntent(current, { kind: 'load' }), 'Read', 7, 50, true);
    });

    it('load with same explicit filter preserves page 7, while different filter resets to 1 unless explicit', () => {
      const sameFilter = resolveNotificationQueryIntent(current, { kind: 'load', filter: 'Read' });
      expectValid(sameFilter, 'Read', 7, 50, true);

      const diffFilter = resolveNotificationQueryIntent(current, {
        kind: 'load',
        filter: 'Unread',
      });
      expectValid(diffFilter, 'Unread', 1, 50, false);

      const diffWithPage = resolveNotificationQueryIntent(current, {
        kind: 'load',
        filter: 'Unread',
        pageNumber: 4,
      });
      expectValid(diffWithPage, 'Unread', 4, 50, false);
    });

    it('set-filter resets page to 1 and preserves current size 50 for different and same filter', () => {
      const diffFilter = resolveNotificationQueryIntent(current, {
        kind: 'set-filter',
        filter: 'Unread',
      });
      expectValid(diffFilter, 'Unread', 1, 50, false);

      const sameFilter = resolveNotificationQueryIntent(current, {
        kind: 'set-filter',
        filter: 'Read',
      });
      expectValid(sameFilter, 'Read', 1, 50, true);
    });

    it('set-page applies page 9 and preserves filter Read and size 50', () => {
      const res = resolveNotificationQueryIntent(current, { kind: 'set-page', pageNumber: 9 });
      expectValid(res, 'Read', 9, 50, true);
    });
  });

  describe('filter own-property contracts', () => {
    const current: NotificationQueryState = { filter: 'All', pageNumber: 1, pageSize: 20 };

    it('verifies exact own-property contract across All, Unread, and Read filters', () => {
      const allRes = resolveNotificationQueryIntent(current, { kind: 'set-filter', filter: 'All' });
      expectValid(allRes, 'All', 1, 20);

      const unreadRes = resolveNotificationQueryIntent(current, {
        kind: 'set-filter',
        filter: 'Unread',
      });
      expectValid(unreadRes, 'Unread', 1, 20, false);

      const readRes = resolveNotificationQueryIntent(current, {
        kind: 'set-filter',
        filter: 'Read',
      });
      expectValid(readRes, 'Read', 1, 20, true);
    });
  });

  describe('distinct page and size inputs and boundary checks', () => {
    const current: NotificationQueryState = { filter: 'All', pageNumber: 1, pageSize: 20 };

    it('distinct page 3 and size 50 correctly map without swapping', () => {
      const res = resolveNotificationQueryIntent(current, {
        kind: 'load',
        pageNumber: 3,
        pageSize: 50,
      });
      expectValid(res, 'All', 3, 50);
    });

    it('accepts page size 100 but rejects size 101 with pagination validation error', () => {
      const validRes = resolveNotificationQueryIntent(current, { kind: 'load', pageSize: 100 });
      expectValid(validRes, 'All', 1, 100);

      expectInvalidPagination(
        resolveNotificationQueryIntent(current, { kind: 'load', pageSize: 101 }),
      );
    });
  });

  describe('invalid positive-integer validation matrix', () => {
    const current: NotificationQueryState = { filter: 'All', pageNumber: 1, pageSize: 20 };

    it('rejects invalid page numbers and sizes including NaN and infinities', () => {
      const invalidPages = [
        0,
        -1,
        -10,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ];
      for (const n of invalidPages) {
        expectInvalidPagination(
          resolveNotificationQueryIntent(current, { kind: 'load', pageNumber: n }),
        );
      }
      const invalidSizes = [
        0,
        -5,
        20.5,
        101,
        1000,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ];
      for (const n of invalidSizes) {
        expectInvalidPagination(
          resolveNotificationQueryIntent(current, { kind: 'load', pageSize: n }),
        );
      }
    });

    it('rejects invalid values in simultaneous, set-page, and inherited size through set-filter', () => {
      expectInvalidPagination(
        resolveNotificationQueryIntent(current, { kind: 'load', pageNumber: 0, pageSize: 101 }),
      );
      expectInvalidPagination(
        resolveNotificationQueryIntent(current, { kind: 'set-page', pageNumber: -1 }),
      );
      expectInvalidPagination(
        resolveNotificationQueryIntent(
          { filter: 'All', pageNumber: 1, pageSize: 150 },
          { kind: 'set-filter', filter: 'Read' },
        ),
      );
    });
  });

  describe('frozen inputs, fresh outputs, and mutation isolation', () => {
    const current: NotificationQueryState = Object.freeze({
      filter: 'Read',
      pageNumber: 7,
      pageSize: 50,
    });
    const intent: NotificationQueryIntent = Object.freeze({
      kind: 'load',
      filter: 'Unread',
      pageNumber: 2,
      pageSize: 20,
    });

    it('does not mutate frozen current state or frozen intent and does not reuse input objects', () => {
      const res = resolveNotificationQueryIntent(current, intent);
      expect(res).not.toBe(current);
      expect(res).not.toBe(intent);
      expect(current).toStrictEqual({ filter: 'Read', pageNumber: 7, pageSize: 50 });
      expect(intent).toStrictEqual({ kind: 'load', filter: 'Unread', pageNumber: 2, pageSize: 20 });
      expectValid(res, 'Unread', 2, 20, false);
    });

    it('returns fresh params instance on each call with identical valid inputs', () => {
      const res1 = resolveNotificationQueryIntent(current, intent);
      const res2 = resolveNotificationQueryIntent(current, intent);
      expectValid(res1, 'Unread', 2, 20, false);
      expectValid(res2, 'Unread', 2, 20, false);
      if (!res1.valid || !res2.valid) {
        throw new Error('Expected both results to be valid');
      }
      expect(res1.params).toStrictEqual(res2.params);
      expect(res1.params).not.toBe(res2.params);
    });

    it('caller mutation of returned params does not affect subsequent resolver output', () => {
      const res1 = resolveNotificationQueryIntent(current, intent);
      expectValid(res1, 'Unread', 2, 20, false);
      if (!res1.valid) {
        throw new Error('Expected first result to be valid');
      }
      res1.params.pageNumber = 999;
      const res2 = resolveNotificationQueryIntent(current, intent);
      expectValid(res2, 'Unread', 2, 20, false);
      expect(current).toStrictEqual({ filter: 'Read', pageNumber: 7, pageSize: 50 });
      expect(intent).toStrictEqual({ kind: 'load', filter: 'Unread', pageNumber: 2, pageSize: 20 });
    });

    it('returns fresh error, validationErrors array, and entry objects on each invalid call without conditional bypass', () => {
      const invalidIntent: NotificationQueryIntent = Object.freeze({
        kind: 'set-page',
        pageNumber: -1,
      });
      const errRes1 = resolveNotificationQueryIntent(current, invalidIntent);
      const errRes2 = resolveNotificationQueryIntent(current, invalidIntent);
      expectInvalidPagination(errRes1);
      expectInvalidPagination(errRes2);
      expect(errRes1).toStrictEqual(errRes2);
      expect(errRes1).not.toBe(errRes2);
      if (
        errRes1.valid ||
        errRes2.valid ||
        errRes1.error.kind !== 'validation' ||
        errRes2.error.kind !== 'validation'
      ) {
        throw new Error('Expected validation error on both results');
      }
      expect(errRes1.error).not.toBe(errRes2.error);
      expect(errRes1.error.validationErrors).not.toBe(errRes2.error.validationErrors);
      expect(errRes1.error.validationErrors[0]).not.toBe(errRes2.error.validationErrors[0]);
    });
  });
});
