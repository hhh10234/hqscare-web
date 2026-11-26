import { CareActionRecurrence } from '@api/models/care-action-recurrence';

/**
 * Validation and lookup bounds matching backend variety lifecycle rules.
 */
export const VARIETY_LIFECYCLE_LIMITS = {
  stageNameMaxLength: 100,
  seasonalStageNameMaxLength: 100,
  careTypeMaxLength: 100,
  milestoneMaxLength: 150,
  reasonMaxLength: 500,
  technicalGuidanceMaxLength: 2000,
  instructionsMaxLength: 2000,
  int32Max: 2_147_483_647,
  quantityDecimals: 4,
  /**
   * Exclusive JS Number upper limit matching backend decimal(18,4) safety without precision loss.
   */
  quantityExclusiveMax: 100_000_000_000_000,
  lookupPageSize: 100,
} as const;

/**
 * Calendar bounds used by effective date DatePicker controls.
 */
export const VARIETY_LIFECYCLE_DATE_BOUNDS = {
  min: new Date(2000, 0, 1),
  max: new Date(2100, 11, 31),
} as const;

/**
 * SelectButton options for care action recurrence rules.
 */
export const CARE_ACTION_RECURRENCE_OPTIONS: readonly {
  readonly value: CareActionRecurrence;
  readonly labelKey: string;
}[] = [
  { value: 'Recurring', labelKey: 'Recurring' },
  { value: 'OneTime', labelKey: 'One-time' },
];

/**
 * Fixed skeleton row indices rendered while list or detail views are loading.
 */
export const VARIETY_LIFECYCLE_SKELETON_ROWS: readonly number[] = [0, 1, 2, 3, 4];
