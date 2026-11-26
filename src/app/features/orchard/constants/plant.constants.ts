import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { RegisterPlantsRegistrationMode } from '@api/models/register-plants-registration-mode';
import { PlantTagSeverity } from '../models/plant.model';

/**
 * Validation and lookup bounds matching backend plant domain rules (`UC-037`..`UC-040`, `UC-043`).
 */
export const PLANT_LIMITS = {
  notesMaxLength: 500,
  reasonMaxLength: 500,
  searchTermMaxLength: 100,
  maxBatchPositions: 500,
  lookupPageSize: 100,
} as const;

/**
 * Calendar bounds used by plant DatePicker controls.
 */
export const PLANT_DATE_BOUNDS = {
  min: new Date(2000, 0, 1),
  max: new Date(2100, 11, 31),
} as const;

/**
 * Fixed skeleton row indices rendered while plant list, detail, or history views load.
 */
export const PLANT_SKELETON_ROWS: readonly number[] = [0, 1, 2, 3, 4];

/**
 * SelectButton options for choosing plant registration mode (`UC-037`).
 */
export const PLANT_REGISTER_MODE_OPTIONS: readonly {
  readonly value: RegisterPlantsRegistrationMode;
  readonly labelKey: string;
}[] = [
  { value: 'AllEmptyInRow', labelKey: 'All empty positions in row' },
  { value: 'SelectedPositions', labelKey: 'Selected positions' },
];

/**
 * English translation keys for plant lifecycle statuses (collision-safe against `'Active'` crop/master keys).
 */
export const PLANT_LIFECYCLE_STATUS_LABEL_KEYS: Readonly<Record<PlantLifecycleStatus, string>> = {
  Active: 'Active plant',
  Dead: 'Dead',
  Removed: 'Removed',
  Ended: 'Ended',
};

/**
 * PrimeNG Tag severities for plant lifecycle statuses.
 */
export const PLANT_LIFECYCLE_STATUS_SEVERITIES: Readonly<
  Record<PlantLifecycleStatus, PlantTagSeverity>
> = {
  Active: 'success',
  Dead: 'danger',
  Removed: 'warn',
  Ended: 'secondary',
};

/**
 * Selectable lifecycle filter options for plant search (`PlantWorkspace`).
 */
export const PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS: readonly {
  readonly value: PlantLifecycleStatus;
  readonly labelKey: string;
}[] = [
  { value: 'Active', labelKey: PLANT_LIFECYCLE_STATUS_LABEL_KEYS.Active },
  { value: 'Dead', labelKey: PLANT_LIFECYCLE_STATUS_LABEL_KEYS.Dead },
  { value: 'Removed', labelKey: PLANT_LIFECYCLE_STATUS_LABEL_KEYS.Removed },
  { value: 'Ended', labelKey: PLANT_LIFECYCLE_STATUS_LABEL_KEYS.Ended },
];

/**
 * Selectable initial status options for registering plants (`UC-037`).
 */
export const PLANT_INITIAL_STATUS_OPTIONS: readonly {
  readonly value: PlantLifecycleStatus;
  readonly labelKey: string;
}[] = PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS;

/**
 * Strictly constrained status options for `UC-039` (`Plants_ChangeStatus`):
 * backend rejects any value other than `'Dead'` or `'Removed'` (`Plant.NewStatus.InvalidValue`).
 */
export const PLANT_CHANGE_STATUS_OPTIONS: readonly {
  readonly value: Extract<PlantLifecycleStatus, 'Dead' | 'Removed'>;
  readonly labelKey: string;
}[] = [
  { value: 'Dead', labelKey: PLANT_LIFECYCLE_STATUS_LABEL_KEYS.Dead },
  { value: 'Removed', labelKey: PLANT_LIFECYCLE_STATUS_LABEL_KEYS.Removed },
];

/**
 * English translation keys for plant linked finding statuses (`PlantDetailDto.linkedHistory.findings`).
 */
export const PLANT_FINDING_STATUS_LABEL_KEYS: Readonly<Record<string, string>> = {
  OpenMonitoring: 'Open monitoring',
  UnderTreatment: 'Under treatment',
  Resolved: 'Resolved',
};

/**
 * English translation keys for plant linked inspection outcomes (`PlantDetailDto.linkedHistory.inspections`).
 */
export const PLANT_INSPECTION_OUTCOME_LABEL_KEYS: Readonly<Record<string, string>> = {
  NoAbnormality: 'No abnormality',
  AbnormalityFound: 'Abnormality found',
};
