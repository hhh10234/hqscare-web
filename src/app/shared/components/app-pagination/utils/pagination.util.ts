import { PAGE_SIZE_OPTIONS } from '../constants/pagination.constants';
import { PageSize, PaginationRange } from '../models/pagination.model';

/**
 * Checks whether a given numeric value is one of the strictly supported page sizes (12, 25, 50).
 * @param size - Candidate numeric page size.
 * @returns {boolean} True if the size matches an allowed PageSize.
 */
export function isValidPageSize(size: number): size is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === size);
}

/**
 * Calculates the total number of pages given total record count and page size.
 * Throws an explicit error if totalRecords is negative or non-safe-integer, or if pageSize is invalid.
 * @param totalRecords - Non-negative safe integer total number of records.
 * @param pageSize - Valid PageSize (12, 25, 50).
 * @returns {number} The total number of pages (0 if totalRecords is 0).
 */
export function calculateTotalPages(totalRecords: number, pageSize: number): number {
  if (!Number.isSafeInteger(totalRecords) || totalRecords < 0) {
    throw new Error('[AppPagination] totalRecords must be a non-negative safe integer.');
  }
  if (!isValidPageSize(pageSize)) {
    throw new Error('[AppPagination] pageSize must be 12, 25, or 50.');
  }
  if (totalRecords === 0) {
    return 0;
  }
  return Math.ceil(totalRecords / pageSize);
}

/**
 * Clamps a given zero-based page index to the valid range [0, totalPages - 1].
 * Negative integers are clamped to 0. Out-of-bounds indices are clamped to totalPages - 1.
 * Throws an explicit error if pageIndex is not a safe integer or if configuration is invalid.
 * @param pageIndex - Zero-based safe integer candidate page index.
 * @param pageSize - Valid PageSize (12, 25, 50).
 * @param totalRecords - Non-negative safe integer total number of records.
 * @returns {number} The clamped zero-based page index.
 */
export function clampPageIndex(pageIndex: number, pageSize: number, totalRecords: number): number {
  if (!Number.isSafeInteger(pageIndex)) {
    throw new Error('[AppPagination] pageIndex must be a safe integer.');
  }
  const totalPages = calculateTotalPages(totalRecords, pageSize);
  if (totalPages <= 0) {
    return 0;
  }
  if (pageIndex <= 0) {
    return 0;
  }
  const maxPageIndex = totalPages - 1;
  return Math.min(pageIndex, maxPageIndex);
}

/**
 * Calculates 1-based display range (from, to) and safe offsets for pagination rendering.
 * Throws an explicit error if configuration or pageIndex is invalid.
 * @param pageIndex - Zero-based safe integer candidate page index.
 * @param pageSize - Valid PageSize (12, 25, 50).
 * @param totalRecords - Non-negative safe integer total number of records.
 * @returns {PaginationRange} Object containing 1-based from/to and clamped zero-based pageIndex and first offset.
 */
export function calculatePaginationRange(
  pageIndex: number,
  pageSize: number,
  totalRecords: number,
): PaginationRange {
  if (!Number.isSafeInteger(pageIndex)) {
    throw new Error('[AppPagination] pageIndex must be a safe integer.');
  }
  if (!Number.isSafeInteger(totalRecords) || totalRecords < 0) {
    throw new Error('[AppPagination] totalRecords must be a non-negative safe integer.');
  }
  if (!isValidPageSize(pageSize)) {
    throw new Error('[AppPagination] pageSize must be 12, 25, or 50.');
  }
  if (totalRecords === 0) {
    return {
      from: 0,
      to: 0,
      safePageIndex: 0,
      safeFirst: 0,
    };
  }

  const safePageIndex = clampPageIndex(pageIndex, pageSize, totalRecords);
  const safeFirst = safePageIndex * pageSize;
  const from = safeFirst + 1;
  const to = Math.min(totalRecords, (safePageIndex + 1) * pageSize);

  return {
    from,
    to,
    safePageIndex,
    safeFirst,
  };
}
