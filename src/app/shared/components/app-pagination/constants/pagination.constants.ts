import { PageSize, PageSizeOption } from '../models/pagination.model';

/**
 * Default page size when not explicitly provided by the parent.
 */
export const DEFAULT_PAGE_SIZE: PageSize = 12;

/**
 * Allowed page size values strictly supported by the pagination component.
 */
export const PAGE_SIZE_OPTIONS: readonly PageSize[] = [12, 25, 50] as const;

/**
 * Select options passed to the PrimeNG Select component.
 */
export const PAGE_SIZE_SELECT_OPTIONS: readonly PageSizeOption[] = [
  { label: '12', value: 12 },
  { label: '25', value: 25 },
  { label: '50', value: 50 },
] as const;

/**
 * Default number of page link buttons displayed in the paginator bar.
 */
export const DEFAULT_PAGE_LINK_SIZE = 5;
