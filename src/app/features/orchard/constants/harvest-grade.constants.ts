import { HarvestGradeStatus } from '@api/models/harvest-grade-status';
import { HarvestGradeStatusFilter, HarvestGradeTagSeverity } from '../models/harvest-grade.model';

/** Maximum character length allowed for harvest grade name. */
export const HARVEST_GRADE_NAME_MAX_LENGTH = 50;

/** Maximum character length allowed for harvest grade description. */
export const HARVEST_GRADE_DESCRIPTION_MAX_LENGTH = 500;

/** Minimum allowed value for grade order. */
export const HARVEST_GRADE_ORDER_MIN = 1;

/** Maximum allowed value for grade order. */
export const HARVEST_GRADE_ORDER_MAX = 1000;

/** Maximum total number of grades permitted per variety across all statuses. */
export const HARVEST_GRADE_LIMIT = 50;

/** Default page size when fetching varieties for the dropdown (backend limit 1-100). */
export const HARVEST_GRADE_VARIETY_PAGE_SIZE = 100;

/** Maximum number of variety pages fetched to cap client loading. */
export const HARVEST_GRADE_VARIETY_MAX_PAGES = 10;

/** English translation keys for harvest grade statuses. */
export const HARVEST_GRADE_STATUS_LABELS: Readonly<Record<HarvestGradeStatus, string>> = {
  Active: 'Grade active',
  Retired: 'Retired',
};

/** PrimeNG tag severity per harvest grade status. */
export const HARVEST_GRADE_STATUS_SEVERITY: Readonly<
  Record<HarvestGradeStatus, HarvestGradeTagSeverity>
> = {
  Active: 'success',
  Retired: 'secondary',
};

/** Options for the harvest grade status filter control. */
export const HARVEST_GRADE_STATUS_FILTER_OPTIONS: readonly {
  readonly value: HarvestGradeStatusFilter;
  readonly label: string;
}[] = [
  { value: 'All', label: 'All' },
  { value: 'Active', label: 'Grade active' },
  { value: 'Retired', label: 'Retired' },
];
