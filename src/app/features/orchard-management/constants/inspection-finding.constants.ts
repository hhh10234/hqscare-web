import { FindingStatus } from '@api/models/finding-status';
import { InspectionOutcome } from '@api/models/inspection-outcome';
import { InspectionScope } from '@api/models/inspection-scope';
import {
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_EXECUTION_LIMITS,
} from '@core/care-tasks/constants/care-task.constants';
import { InspectionFindingTagSeverity } from '../models/inspection-finding.model';

/**
 * Validation and lookup bounds matching backend inspection and finding rules (`UC-063`..`UC-066`).
 */
export const INSPECTION_FINDING_LIMITS = {
  notesMaxLength: 1000,
  descriptionMaxLength: 1000,
  observationMaxLength: 1000,
  chosenTreatmentMaxLength: 500,
  workInstructionsMaxLength: 2000,
  plantSearchMaxLength: 100,
  lookupPageSize: 100,
  photoMaxCount: CARE_TASK_EXECUTION_LIMITS.photoMaxCount,
  photoMaxBytes: CARE_TASK_EXECUTION_LIMITS.photoMaxBytes,
  photoBlobErrorMaxBytes: CARE_TASK_EXECUTION_LIMITS.photoBlobErrorMaxBytes,
} as const;

/**
 * Calendar bounds shared across inspection and finding PrimeNG DatePicker controls.
 */
export const INSPECTION_FINDING_DATE_BOUNDS = CARE_TASK_DATE_BOUNDS;

/**
 * Fixed skeleton row indices rendered while inspection or finding pages load.
 */
export const INSPECTION_FINDING_SKELETON_ROWS: readonly number[] = [0, 1, 2, 3, 4];

/**
 * Zero UUID sentinel explicitly rejected by `Inspection.PlannedCareActionId.Invalid`.
 */
export const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * Select and SelectButton options for inspection and finding target scopes (`UC-063` / `UC-064`).
 */
export const INSPECTION_SCOPE_OPTIONS: readonly {
  readonly value: InspectionScope;
  readonly labelKey: string;
}[] = [
  { value: 'Zone', labelKey: 'Zone' },
  { value: 'Row', labelKey: 'Row' },
  { value: 'Plant', labelKey: 'Single plant' },
];

/**
 * English translation keys for inspection/finding scope tokens.
 */
export const INSPECTION_SCOPE_LABEL_KEYS: Readonly<Record<InspectionScope, string>> = {
  Zone: 'Zone',
  Row: 'Row',
  Plant: 'Single plant',
};

/**
 * Select and SelectButton options for inspection outcome (`UC-063`).
 */
export const INSPECTION_OUTCOME_OPTIONS: readonly {
  readonly value: InspectionOutcome;
  readonly labelKey: string;
}[] = [
  { value: 'NoAbnormality', labelKey: 'No abnormality' },
  { value: 'AbnormalityFound', labelKey: 'Abnormality found' },
];

/**
 * English translation keys for inspection outcomes (`InspectionOutcome`).
 */
export const INSPECTION_OUTCOME_LABEL_KEYS: Readonly<Record<InspectionOutcome, string>> = {
  NoAbnormality: 'No abnormality',
  AbnormalityFound: 'Abnormality found',
};

/**
 * PrimeNG Tag severities for inspection outcomes.
 */
export const INSPECTION_OUTCOME_SEVERITIES: Readonly<
  Record<InspectionOutcome, InspectionFindingTagSeverity>
> = {
  NoAbnormality: 'success',
  AbnormalityFound: 'warn',
};

/**
 * Select options for filtering abnormal findings by lifecycle status (`UC-064`).
 */
export const FINDING_STATUS_OPTIONS: readonly {
  readonly value: FindingStatus;
  readonly labelKey: string;
}[] = [
  { value: 'OpenMonitoring', labelKey: 'Open monitoring' },
  { value: 'UnderTreatment', labelKey: 'Under treatment' },
  { value: 'Resolved', labelKey: 'Resolved' },
  { value: 'Cancelled', labelKey: 'Cancelled' },
];

/**
 * English translation keys for abnormal finding lifecycle statuses (`FindingStatus`).
 */
export const FINDING_STATUS_LABEL_KEYS: Readonly<Record<FindingStatus, string>> = {
  OpenMonitoring: 'Open monitoring',
  UnderTreatment: 'Under treatment',
  Resolved: 'Resolved',
  Cancelled: 'Cancelled',
};

/**
 * PrimeNG Tag severities for abnormal finding statuses.
 */
export const FINDING_STATUS_SEVERITIES: Readonly<
  Record<FindingStatus, InspectionFindingTagSeverity>
> = {
  OpenMonitoring: 'warn',
  UnderTreatment: 'info',
  Resolved: 'success',
  Cancelled: 'secondary',
};
