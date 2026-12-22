import {
  HarvestMassUnitCode,
  HarvestSeasonStatus,
  HarvestTagSeverity,
} from '../models/harvest-record.model';

/** Conversion factors to kilograms for harvest entry mass units. */
export const HARVEST_MASS_UNIT_FACTORS: Readonly<Record<HarvestMassUnitCode, number>> = {
  KG: 1,
  TA: 100,
  TAN: 1000,
};

/** Display ordering of mass units in dropdown selections. */
export const HARVEST_MASS_UNIT_ORDER: readonly HarvestMassUnitCode[] = ['KG', 'TA', 'TAN'];

/** Maximum decimal precision allowed for entered and calculated harvest quantities. */
export const HARVEST_QUANTITY_MAX_FRACTION_DIGITS = 4;

/** 10^4 — quantities are compared and summed as integers of 1/10000 to avoid floating-point drift. */
export const HARVEST_QUANTITY_SCALE = 10_000;

/** Maximum allowed character length for harvest correction reasons. */
export const HARVEST_CORRECTION_REASON_MAX_LENGTH = 500;

/** Maximum number of harvest grade lines permitted for a record. */
export const HARVEST_GRADE_LINES_MAX = 50;

/** Default page size for paginated harvest record listings. */
export const HARVEST_RECORD_PAGE_SIZE = 20;

/** Page size used when querying the crop season catalog. */
export const HARVEST_SEASON_PAGE_SIZE = 100;

/** Maximum number of pages fetched from the crop season catalog. */
export const HARVEST_SEASON_MAX_PAGES = 10;

/** Page size used when querying unit catalog items. */
export const HARVEST_UNIT_PAGE_SIZE = 100;

/** Canonical IANA time zone identifier for Vietnam local time calculations. */
export const HARVEST_VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** English translation keys for crop season statuses. */
export const HARVEST_SEASON_STATUS_LABELS: Readonly<Record<HarvestSeasonStatus, string>> = {
  Active: 'Season in progress',
  Closed: 'Season closed',
  Cancelled: 'Season cancelled',
};

/** PrimeNG severity mappings for crop season status tags. */
export const HARVEST_SEASON_STATUS_SEVERITY: Readonly<
  Record<HarvestSeasonStatus, HarvestTagSeverity>
> = {
  Active: 'success',
  Closed: 'secondary',
  Cancelled: 'secondary',
};
