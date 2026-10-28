/**
 * Available page sizes supported by the pagination component.
 */
export type PageSize = 12 | 25 | 50;

/**
 * Event payload emitted when the active page index or page size changes.
 */
export interface PageChangeEvent {
  /**
   * Zero-based page index.
   */
  readonly pageIndex: number;

  /**
   * Number of records displayed per page.
   */
  readonly pageSize: number;

  /**
   * Zero-based index of the first record on the page (pageIndex * pageSize).
   */
  readonly first: number;
}

/**
 * Calculated pagination display range and clamped indices for safe rendering.
 */
export interface PaginationRange {
  /**
   * 1-based start index of records on current page (0 if totalRecords is 0).
   */
  readonly from: number;

  /**
   * 1-based end index of records on current page (0 if totalRecords is 0).
   */
  readonly to: number;

  /**
   * Clamped zero-based page index guaranteed to be in valid range [0, totalPages - 1].
   */
  readonly safePageIndex: number;

  /**
   * Clamped zero-based first record offset (safePageIndex * pageSize).
   */
  readonly safeFirst: number;
}

/**
 * Select option representation for page size dropdown.
 */
export interface PageSizeOption {
  /**
   * Display label for the option.
   */
  readonly label: string;

  /**
   * Numeric page size value.
   */
  readonly value: PageSize;
}
