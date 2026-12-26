import { CropSeasonTagSeverity, StageReviewDecision } from '../models/crop-season.model';

/**
 * Validation and lookup bounds matching backend crop season rules (`UC-047`..`UC-050`).
 */
export const CROP_SEASON_LIMITS = {
  seasonNameMaxLength: 150,
  lookupPageSize: 100,
  adjustedRuleMaxLength: 500,
  adjustmentReasonMaxLength: 500,
  observationsMaxLength: 1000,
  reviewReasonMaxLength: 500,
  adjustmentsPageLimit: 10,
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
  readonly value: 'Active' | 'Closed' | 'Cancelled';
  readonly labelKey: string;
}[] = [
  { value: 'Active', labelKey: 'Season in progress' },
  { value: 'Cancelled', labelKey: 'Cancelled' },
  { value: 'Closed', labelKey: 'Season ended' },
];

/**
 * English translation keys for crop season status badges.
 */
export const CROP_SEASON_STATUS_LABEL_KEYS: Readonly<
  Record<'Active' | 'Closed' | 'Cancelled', string>
> = {
  Active: 'Season in progress',
  Closed: 'Season ended',
  Cancelled: 'Cancelled',
};

/**
 * PrimeNG Tag severities for crop season status badges.
 */
export const CROP_SEASON_STATUS_SEVERITIES: Readonly<
  Record<'Active' | 'Closed' | 'Cancelled', CropSeasonTagSeverity>
> = {
  Active: 'success',
  Closed: 'secondary',
  Cancelled: 'danger',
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

/**
 * English translation keys for care plan adjustment lifecycle statuses (`UC-049`).
 * Uses contextual key `'Pending application'` to avoid colliding with `'Pending'` in `vi.json`.
 */
export const CARE_PLAN_ADJUSTMENT_STATUS_LABEL_KEYS: Readonly<Record<string, string>> = {
  Pending: 'Pending application',
  Applied: 'Applied',
  Superseded: 'Superseded',
  Failed: 'Failed',
};

/**
 * PrimeNG Tag severities for care plan adjustment statuses (`UC-049`).
 */
export const CARE_PLAN_ADJUSTMENT_STATUS_SEVERITIES: Readonly<
  Record<string, CropSeasonTagSeverity>
> = {
  Pending: 'warn',
  Applied: 'success',
  Superseded: 'secondary',
  Failed: 'danger',
};

/**
 * SelectButton options for stage review decisions (`UC-050`).
 */
export const STAGE_REVIEW_DECISION_OPTIONS: readonly {
  readonly value: StageReviewDecision;
  readonly labelKey: string;
}[] = [
  { value: 'Keep', labelKey: 'Keep current stage' },
  { value: 'Transition', labelKey: 'Transition to next stage' },
];
