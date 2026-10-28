import { describe, expect, it } from 'vitest';
import {
  calculatePaginationRange,
  calculateTotalPages,
  clampPageIndex,
  isValidPageSize,
} from './pagination.util';

describe('pagination.util', () => {
  describe('isValidPageSize', () => {
    it('should return true for strictly allowed page sizes (12, 25, 50)', () => {
      expect(isValidPageSize(12)).toBe(true);
      expect(isValidPageSize(25)).toBe(true);
      expect(isValidPageSize(50)).toBe(true);
    });

    it('should return false for unsupported or invalid page sizes', () => {
      expect(isValidPageSize(0)).toBe(false);
      expect(isValidPageSize(10)).toBe(false);
      expect(isValidPageSize(20)).toBe(false);
      expect(isValidPageSize(100)).toBe(false);
      expect(isValidPageSize(-12)).toBe(false);
      expect(isValidPageSize(Number.NaN)).toBe(false);
    });
  });

  describe('calculateTotalPages', () => {
    it('should return 0 when totalRecords is 0', () => {
      expect(calculateTotalPages(0, 12)).toBe(0);
    });

    it('should calculate correct total pages when divisible and non-divisible', () => {
      expect(calculateTotalPages(120, 12)).toBe(10);
      expect(calculateTotalPages(121, 12)).toBe(11);
      expect(calculateTotalPages(25, 12)).toBe(3);
      expect(calculateTotalPages(1, 12)).toBe(1);
    });

    it('should throw an explicit error when totalRecords is negative or non-safe-integer', () => {
      expect(() => calculateTotalPages(-10, 12)).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );
      expect(() => calculateTotalPages(120.5, 12)).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );
      expect(() => calculateTotalPages(Number.NaN, 12)).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );
      expect(() => calculateTotalPages(Number.POSITIVE_INFINITY, 12)).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );
    });

    it('should throw an explicit error when pageSize is not 12, 25, or 50', () => {
      expect(() => calculateTotalPages(120, 0)).toThrow(
        '[AppPagination] pageSize must be 12, 25, or 50.',
      );
      expect(() => calculateTotalPages(120, 10)).toThrow(
        '[AppPagination] pageSize must be 12, 25, or 50.',
      );
      expect(() => calculateTotalPages(120, -12)).toThrow(
        '[AppPagination] pageSize must be 12, 25, or 50.',
      );
      expect(() => calculateTotalPages(120, Number.NaN)).toThrow(
        '[AppPagination] pageSize must be 12, 25, or 50.',
      );
    });
  });

  describe('clampPageIndex', () => {
    it('should return 0 when totalRecords is 0', () => {
      expect(clampPageIndex(5, 12, 0)).toBe(0);
      expect(clampPageIndex(0, 12, 0)).toBe(0);
    });

    it('should clamp negative safe integer page indices to 0', () => {
      expect(clampPageIndex(-1, 12, 120)).toBe(0);
      expect(clampPageIndex(-100, 12, 120)).toBe(0);
    });

    it('should throw an explicit error for non-safe-integer page indices', () => {
      expect(() => clampPageIndex(2.7, 12, 120)).toThrow(
        '[AppPagination] pageIndex must be a safe integer.',
      );
      expect(() => clampPageIndex(Number.NaN, 12, 120)).toThrow(
        '[AppPagination] pageIndex must be a safe integer.',
      );
      expect(() => clampPageIndex(Number.POSITIVE_INFINITY, 12, 120)).toThrow(
        '[AppPagination] pageIndex must be a safe integer.',
      );
    });

    it('should preserve valid page indices within [0, totalPages - 1]', () => {
      expect(clampPageIndex(0, 12, 120)).toBe(0);
      expect(clampPageIndex(5, 12, 120)).toBe(5);
      expect(clampPageIndex(9, 12, 120)).toBe(9);
    });

    it('should clamp out-of-bounds pageIndex to the maximum available page index', () => {
      // 120 records / 12 = 10 pages -> indices 0..9. Page index 15 should clamp to 9
      expect(clampPageIndex(15, 12, 120)).toBe(9);

      // 25 records / 12 = 3 pages -> indices 0..2. Page index 4 should clamp to 2
      expect(clampPageIndex(4, 12, 25)).toBe(2);
    });
  });

  describe('calculatePaginationRange', () => {
    it('should return all zeros when totalRecords is 0', () => {
      const rangeZero = calculatePaginationRange(0, 12, 0);
      expect(rangeZero).toEqual({
        from: 0,
        to: 0,
        safePageIndex: 0,
        safeFirst: 0,
      });
    });

    it('should throw an explicit error when totalRecords is negative or float', () => {
      expect(() => calculatePaginationRange(0, 12, -50)).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );
      expect(() => calculatePaginationRange(0, 12, 120.5)).toThrow(
        '[AppPagination] totalRecords must be a non-negative safe integer.',
      );
    });

    it('should throw an explicit error when pageIndex is not a safe integer', () => {
      expect(() => calculatePaginationRange(1.5, 12, 120)).toThrow(
        '[AppPagination] pageIndex must be a safe integer.',
      );
    });

    it('should throw an explicit error when pageSize is not valid', () => {
      expect(() => calculatePaginationRange(0, 10, 120)).toThrow(
        '[AppPagination] pageSize must be 12, 25, or 50.',
      );
    });

    it('should calculate first page correctly (120 records, size 12 -> from 1 to 12)', () => {
      const range = calculatePaginationRange(0, 12, 120);
      expect(range).toEqual({
        from: 1,
        to: 12,
        safePageIndex: 0,
        safeFirst: 0,
      });
    });

    it('should calculate middle page correctly (120 records, size 12, page 1 -> from 13 to 24)', () => {
      const range = calculatePaginationRange(1, 12, 120);
      expect(range).toEqual({
        from: 13,
        to: 24,
        safePageIndex: 1,
        safeFirst: 12,
      });
    });

    it('should calculate last page correctly with size 25 (120 records, page 4 -> from 101 to 120)', () => {
      const range = calculatePaginationRange(4, 25, 120);
      expect(range).toEqual({
        from: 101,
        to: 120,
        safePageIndex: 4,
        safeFirst: 100,
      });
    });

    it('should calculate partial last page correctly (25 records, size 12, page 2 -> from 25 to 25)', () => {
      const range = calculatePaginationRange(2, 12, 25);
      expect(range).toEqual({
        from: 25,
        to: 25,
        safePageIndex: 2,
        safeFirst: 24,
      });
    });

    it('should safely clamp when pageIndex is out of bounds due to decreased totalRecords', () => {
      // Parent was on pageIndex = 4, but totalRecords dropped to 25 with pageSize = 12
      // Valid pages are 0, 1, 2. Clamped pageIndex = 2.
      const range = calculatePaginationRange(4, 12, 25);
      expect(range).toEqual({
        from: 25,
        to: 25,
        safePageIndex: 2,
        safeFirst: 24,
      });
    });
  });
});
