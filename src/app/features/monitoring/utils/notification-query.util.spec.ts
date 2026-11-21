import { describe, expect, it } from 'vitest';
import { buildNotificationsQueryParams } from './notification-query.util';

describe('buildNotificationsQueryParams', () => {
  describe('filter mapping', () => {
    it("omits the own 'isRead' property completely when filter is 'All'", () => {
      const params = buildNotificationsQueryParams('All', 1, 10);

      expect(params).not.toBeNull();
      expect(params).toEqual({ pageNumber: 1, pageSize: 10 });
      expect(Object.prototype.hasOwnProperty.call(params, 'isRead')).toBe(false);
      expect('isRead' in (params ?? {})).toBe(false);
      expect(Object.keys(params ?? {})).not.toContain('isRead');
    });

    it("sets 'isRead' to boolean false when filter is 'Unread'", () => {
      const params = buildNotificationsQueryParams('Unread', 1, 10);

      expect(params).not.toBeNull();
      expect(params?.isRead).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(params, 'isRead')).toBe(true);
    });

    it("sets 'isRead' to boolean true when filter is 'Read'", () => {
      const params = buildNotificationsQueryParams('Read', 1, 10);

      expect(params).not.toBeNull();
      expect(params?.isRead).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(params, 'isRead')).toBe(true);
    });
  });

  describe('exact parameters and distinct values', () => {
    it('returns exact parameters without extraneous keys for each filter', () => {
      const allParams = buildNotificationsQueryParams('All', 3, 25);
      expect(allParams).toEqual({ pageNumber: 3, pageSize: 25 });
      expect(Object.keys(allParams ?? {}).sort()).toEqual(['pageNumber', 'pageSize'].sort());

      const unreadParams = buildNotificationsQueryParams('Unread', 2, 50);
      expect(unreadParams).toEqual({ pageNumber: 2, pageSize: 50, isRead: false });
      expect(Object.keys(unreadParams ?? {}).sort()).toEqual(
        ['isRead', 'pageNumber', 'pageSize'].sort(),
      );

      const readParams = buildNotificationsQueryParams('Read', 5, 100);
      expect(readParams).toEqual({ pageNumber: 5, pageSize: 100, isRead: true });
      expect(Object.keys(readParams ?? {}).sort()).toEqual(
        ['isRead', 'pageNumber', 'pageSize'].sort(),
      );
    });

    it('maps distinct pageNumber and pageSize correctly', () => {
      const paramsA = buildNotificationsQueryParams('All', 10, 15);
      expect(paramsA?.pageNumber).toBe(10);
      expect(paramsA?.pageSize).toBe(15);

      const paramsB = buildNotificationsQueryParams('Unread', 42, 99);
      expect(paramsB?.pageNumber).toBe(42);
      expect(paramsB?.pageSize).toBe(99);
    });
  });

  describe('optional numeric parameters', () => {
    it('omits both pageNumber and pageSize when both are omitted', () => {
      const allParams = buildNotificationsQueryParams('All');
      expect(allParams).toEqual({});
      expect(Object.keys(allParams ?? {})).toHaveLength(0);
      expect(Object.prototype.hasOwnProperty.call(allParams, 'pageNumber')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(allParams, 'pageSize')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(allParams, 'isRead')).toBe(false);

      const unreadParams = buildNotificationsQueryParams('Unread');
      expect(unreadParams).toEqual({ isRead: false });
      expect(Object.prototype.hasOwnProperty.call(unreadParams, 'pageNumber')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(unreadParams, 'pageSize')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(unreadParams, 'isRead')).toBe(true);

      const readParams = buildNotificationsQueryParams('Read');
      expect(readParams).toEqual({ isRead: true });
      expect(Object.prototype.hasOwnProperty.call(readParams, 'pageNumber')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(readParams, 'pageSize')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(readParams, 'isRead')).toBe(true);
    });

    it('includes only pageNumber when pageSize is omitted', () => {
      const allParams = buildNotificationsQueryParams('All', 7);
      expect(allParams).toEqual({ pageNumber: 7 });
      expect(Object.prototype.hasOwnProperty.call(allParams, 'pageNumber')).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(allParams, 'pageSize')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(allParams, 'isRead')).toBe(false);

      const unreadParams = buildNotificationsQueryParams('Unread', 3);
      expect(unreadParams).toEqual({ pageNumber: 3, isRead: false });
      expect(Object.prototype.hasOwnProperty.call(unreadParams, 'pageNumber')).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(unreadParams, 'pageSize')).toBe(false);
    });

    it('includes only pageSize when pageNumber is omitted', () => {
      const allParams = buildNotificationsQueryParams('All', undefined, 20);
      expect(allParams).toEqual({ pageSize: 20 });
      expect(Object.prototype.hasOwnProperty.call(allParams, 'pageSize')).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(allParams, 'pageNumber')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(allParams, 'isRead')).toBe(false);

      const readParams = buildNotificationsQueryParams('Read', undefined, 30);
      expect(readParams).toEqual({ pageSize: 30, isRead: true });
      expect(Object.prototype.hasOwnProperty.call(readParams, 'pageSize')).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(readParams, 'pageNumber')).toBe(false);
    });
  });

  describe('immutability and cross-call isolation', () => {
    it('returns a fresh object reference on every invocation', () => {
      const first = buildNotificationsQueryParams('All', 1, 10);
      const second = buildNotificationsQueryParams('All', 1, 10);

      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      expect(first).not.toBe(second);
      expect(first).toEqual(second);
    });

    it('isolates mutations across calls', () => {
      const first = buildNotificationsQueryParams('Unread', 1, 10);
      expect(first).not.toBeNull();

      if (first) {
        first.pageNumber = 999;
        first.pageSize = 888;
        first.isRead = true;
      }

      const second = buildNotificationsQueryParams('Unread', 1, 10);
      expect(second).toEqual({ pageNumber: 1, pageSize: 10, isRead: false });
    });
  });

  describe('numeric parameter validation', () => {
    const invalidNumbers = [0, -1, -50, 1.5, 0.75, NaN, Infinity, -Infinity];

    it.each(invalidNumbers)('returns null when pageNumber is invalid (%s)', (invalidVal) => {
      expect(buildNotificationsQueryParams('All', invalidVal, 10)).toBeNull();
      expect(buildNotificationsQueryParams('Unread', invalidVal, 10)).toBeNull();
      expect(buildNotificationsQueryParams('Read', invalidVal, 10)).toBeNull();
      expect(buildNotificationsQueryParams('All', invalidVal)).toBeNull();
    });

    it.each(invalidNumbers)('returns null when pageSize is invalid (%s)', (invalidVal) => {
      expect(buildNotificationsQueryParams('All', 1, invalidVal)).toBeNull();
      expect(buildNotificationsQueryParams('Unread', 1, invalidVal)).toBeNull();
      expect(buildNotificationsQueryParams('Read', 1, invalidVal)).toBeNull();
      expect(buildNotificationsQueryParams('All', undefined, invalidVal)).toBeNull();
    });

    it('returns null when both pageNumber and pageSize are invalid', () => {
      expect(buildNotificationsQueryParams('All', 0, 0)).toBeNull();
      expect(buildNotificationsQueryParams('Unread', -1, 1.5)).toBeNull();
      expect(buildNotificationsQueryParams('Read', NaN, Infinity)).toBeNull();
    });
  });
});
