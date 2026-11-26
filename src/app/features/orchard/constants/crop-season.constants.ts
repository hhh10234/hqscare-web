import { CropSeasonTagSeverity } from '../models/crop-season.model';

/**
 * Validation and lookup bounds matching backend crop season rules.
 */
export const CROP_SEASON_LIMITS = {
  seasonNameMaxLength: 150,
  lookupPageSize: 100,
} as const;

/**
 * Calendar bounds used by crop season DatePicker controls.
 */
export const CROP_SEASON_DATE_BOUNDS = {
  min: new Date(2000, 0, 1),
  max: new Date(2100, 11, 31),
} as const;

/**
 * Fixed skeleton row indices rendered while list or detail views load.
 */
export const CROP_SEASON_SKELETON_ROWS: readonly number[] = [0, 1, 2, 3, 4];

/**
 * Select options for filtering crop seasons by status.
 */
export const CROP_SEASON_STATUS_FILTER_OPTIONS: readonly {
  readonly value: 'Active' | 'Closed';
  readonly labelKey: string;
}[] = [
  { value: 'Active', labelKey: 'Season in progress' },
  { value: 'Closed', labelKey: 'Season ended' },
];

/**
 * English translation keys for crop season status badges.
 */
export const CROP_SEASON_STATUS_LABEL_KEYS: Readonly<Record<'Active' | 'Closed', string>> = {
  Active: 'Season in progress',
  Closed: 'Season ended',
};

/**
 * PrimeNG Tag severities for crop season status badges.
 */
export const CROP_SEASON_STATUS_SEVERITIES: Readonly<
  Record<'Active' | 'Closed', CropSeasonTagSeverity>
> = {
  Active: 'success',
  Closed: 'secondary',
};

/**
 * English translation keys for crop season stage statuses (`CropSeasonStageDto.status`).
 */
export const CROP_SEASON_STAGE_STATUS_LABEL_KEYS: Readonly<Record<string, string>> = {
  Active: 'Active',
  NotStarted: 'Not started',
  Closed: 'Closed',
};

/**
 * PrimeNG Tag severities for crop season stage statuses (`CropSeasonStageDto.status`).
 */
export const CROP_SEASON_STAGE_STATUS_SEVERITIES: Readonly<Record<string, CropSeasonTagSeverity>> =
  {
    Active: 'success',
    NotStarted: 'secondary',
    Closed: 'info',
  };

/**
 * English translation keys for expected care recurrence badges.
 */
export const CARE_RECURRENCE_LABEL_KEYS: Readonly<Record<string, string>> = {
  Recurring: 'Recurring',
  OneTime: 'One-time',
};
