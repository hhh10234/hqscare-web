import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CareTaskStatus } from '@api/models/care-task-status';
import { CareTaskTargetScope } from '@api/models/care-task-target-scope';
import { CareTaskType } from '@api/models/care-task-type';
import {
  CareScheduleCareType,
  CareScheduleOperationalStateToken,
  CareScheduleStatusToken,
  CareTaskListViewMode,
  CareTaskPhotoMimeType,
  CareTaskTagSeverity,
} from '../models/care-task.model';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_STATUS_SEVERITY,
  CARE_TASK_TYPE_LABELS,
  EXECUTION_METHOD_LABELS,
  LABOR_COST_DECIMALS,
  LABOR_COST_MAX,
} from './labor-cost.constants';

/**
 * Validation and lookup bounds matching backend care task rules (`UC-051`..`UC-055`).
 */
export const CARE_TASK_LIMITS = {
  workInstructionsMaxLength: 2000,
  notesMaxLength: 1000,
  rescheduleReasonMaxLength: 1000,
  cancellationReasonMaxLength: 500,
  plantSearchMaxLength: 100,
  lookupPageSize: 100,
  quantityDecimals: 4,
  quantityExclusiveMax: 1e14,
} as const;

/**
 * Calendar bounds used by care task DatePicker controls.
 */
export const CARE_TASK_DATE_BOUNDS = {
  min: new Date(2000, 0, 1),
  max: new Date(2100, 11, 31),
} as const;

/**
 * Fixed skeleton row indices rendered while list or detail views load.
 */
export const CARE_TASK_SKELETON_ROWS: readonly number[] = [0, 1, 2, 3, 4];

/**
 * Select options for filtering scheduled care tasks by status (`UC-051`).
 */
export const CARE_TASK_STATUS_FILTER_OPTIONS: readonly {
  readonly value: CareTaskStatus;
  readonly labelKey: string;
}[] = [
  { value: 'PendingScheduling', labelKey: CARE_TASK_STATUS_LABELS.PendingScheduling },
  { value: 'Scheduled', labelKey: CARE_TASK_STATUS_LABELS.Scheduled },
  { value: 'InProgress', labelKey: CARE_TASK_STATUS_LABELS.InProgress },
  { value: 'Completed', labelKey: CARE_TASK_STATUS_LABELS.Completed },
  { value: 'Verified', labelKey: CARE_TASK_STATUS_LABELS.Verified },
  { value: 'Cancelled', labelKey: CARE_TASK_STATUS_LABELS.Cancelled },
];

/**
 * Select options for filtering care tasks by task type (`UC-051`).
 */
export const CARE_TASK_TYPE_FILTER_OPTIONS: readonly {
  readonly value: CareTaskType;
  readonly labelKey: string;
}[] = [
  { value: 'RoutineCare', labelKey: CARE_TASK_TYPE_LABELS.RoutineCare },
  { value: 'Corrective', labelKey: CARE_TASK_TYPE_LABELS.Corrective },
];

/**
 * SelectButton options for choosing care task target scope (`UC-052`).
 */
export const CARE_TASK_TARGET_SCOPE_OPTIONS: readonly {
  readonly value: CareTaskTargetScope;
  readonly labelKey: string;
}[] = [
  { value: 'Zone', labelKey: 'Zone' },
  { value: 'Row', labelKey: 'Row' },
  { value: 'Plant', labelKey: 'Single plant' },
  { value: 'SpecificPlants', labelKey: 'Specific plants' },
];

/**
 * English translation keys for care task target scopes.
 */
export const CARE_TASK_TARGET_SCOPE_LABELS: Readonly<Record<CareTaskTargetScope, string>> = {
  Zone: 'Zone',
  Row: 'Row',
  Plant: 'Single plant',
  SpecificPlants: 'Specific plants',
};

/**
 * SelectButton options for choosing care task execution method (`UC-052` / `UC-053`).
 */
export const CARE_TASK_EXECUTION_METHOD_OPTIONS: readonly {
  readonly value: CareTaskExecutionMethod;
  readonly labelKey: string;
}[] = [
  { value: 'Personal', labelKey: EXECUTION_METHOD_LABELS.Personal },
  { value: 'Worker', labelKey: EXECUTION_METHOD_LABELS.Worker },
];

/**
 * SelectButton options for toggling between Task List and Care Schedule Timeline (`UC-051`).
 */
export const CARE_TASK_VIEW_MODE_OPTIONS: readonly {
  readonly value: CareTaskListViewMode;
  readonly labelKey: string;
}[] = [
  { value: 'list', labelKey: 'Task List' },
  { value: 'timeline', labelKey: 'Schedule Timeline' },
];

/**
 * Select options for filtering care schedule timeline by care recurrence type (`UC-051`).
 */
export const CARE_SCHEDULE_CARE_TYPE_OPTIONS: readonly {
  readonly value: CareScheduleCareType;
  readonly labelKey: string;
}[] = [
  { value: 'Recurring', labelKey: 'Recurring' },
  { value: 'OneTime', labelKey: 'One-time' },
];

/**
 * MultiSelect options for filtering care schedule timeline by status (`UC-051`).
 */
export const CARE_SCHEDULE_STATUS_OPTIONS: readonly {
  readonly value: CareScheduleStatusToken;
  readonly labelKey: string;
}[] = [
  { value: 'Scheduled', labelKey: CARE_TASK_STATUS_LABELS.Scheduled },
  { value: 'InProgress', labelKey: CARE_TASK_STATUS_LABELS.InProgress },
  { value: 'Completed', labelKey: CARE_TASK_STATUS_LABELS.Completed },
  { value: 'Verified', labelKey: CARE_TASK_STATUS_LABELS.Verified },
  { value: 'Cancelled', labelKey: CARE_TASK_STATUS_LABELS.Cancelled },
  { value: 'Planned', labelKey: 'Planned' },
];

/**
 * English translation keys for Care Schedule timeline status tags (`UC-051`).
 */
export const CARE_SCHEDULE_STATUS_LABELS: Readonly<Record<CareScheduleStatusToken, string>> = {
  Scheduled: CARE_TASK_STATUS_LABELS.Scheduled,
  InProgress: CARE_TASK_STATUS_LABELS.InProgress,
  Completed: CARE_TASK_STATUS_LABELS.Completed,
  Verified: CARE_TASK_STATUS_LABELS.Verified,
  Cancelled: CARE_TASK_STATUS_LABELS.Cancelled,
  Planned: 'Planned',
};

/**
 * PrimeNG Tag severities for Care Schedule timeline status tags (`UC-051`).
 */
export const CARE_SCHEDULE_STATUS_SEVERITY: Readonly<
  Record<CareScheduleStatusToken, CareTaskTagSeverity>
> = {
  Scheduled: CARE_TASK_STATUS_SEVERITY.Scheduled,
  InProgress: CARE_TASK_STATUS_SEVERITY.InProgress,
  Completed: CARE_TASK_STATUS_SEVERITY.Completed,
  Verified: CARE_TASK_STATUS_SEVERITY.Verified,
  Cancelled: CARE_TASK_STATUS_SEVERITY.Cancelled,
  Planned: 'secondary',
};

/**
 * MultiSelect options for filtering care schedule timeline by operational state (`UC-051`).
 */
export const CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS: readonly {
  readonly value: CareScheduleOperationalStateToken;
  readonly labelKey: string;
}[] = [
  { value: 'WaitingVerification', labelKey: 'Waiting verification' },
  { value: 'Overdue', labelKey: 'Overdue' },
  { value: 'Due', labelKey: 'Due' },
  { value: 'Normal', labelKey: 'Normal schedule' },
];

/**
 * English translation keys for Care Schedule operational state tags (`UC-051`).
 */
export const CARE_SCHEDULE_OPERATIONAL_STATE_LABELS: Readonly<
  Record<CareScheduleOperationalStateToken, string>
> = {
  WaitingVerification: 'Waiting verification',
  Overdue: 'Overdue',
  Due: 'Due',
  Normal: 'Normal schedule',
};

/**
 * PrimeNG Tag severities for Care Schedule operational state tags (`UC-051`).
 */
export const CARE_SCHEDULE_OPERATIONAL_STATE_SEVERITY: Readonly<
  Record<CareScheduleOperationalStateToken, CareTaskTagSeverity>
> = {
  WaitingVerification: 'warn',
  Overdue: 'danger',
  Due: 'info',
  Normal: 'secondary',
};

/**
 * Approved bounded constants for the 14 OpenAPI-documented `CareTask.PhotoAttachment.*`
 * wire codes not yet present in `x-error-catalog` (`API_ERROR_CODES`).
 */
export const CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES = {
  AnimatedImagesNotAllowed: 'CareTask.PhotoAttachment.AnimatedImagesNotAllowed',
  DecodeFailed: 'CareTask.PhotoAttachment.DecodeFailed',
  DecodeTimeout: 'CareTask.PhotoAttachment.DecodeTimeout',
  DimensionsExceeded: 'CareTask.PhotoAttachment.DimensionsExceeded',
  IdempotencyKeyPayloadMismatch: 'CareTask.PhotoAttachment.IdempotencyKeyPayloadMismatch',
  InvalidAttachment: 'CareTask.PhotoAttachment.InvalidAttachment',
  InvalidBinaryFormat: 'CareTask.PhotoAttachment.InvalidBinaryFormat',
  InvalidImageEnvelope: 'CareTask.PhotoAttachment.InvalidImageEnvelope',
  LeaseExpired: 'CareTask.PhotoAttachment.LeaseExpired',
  LeaseFencedOut: 'CareTask.PhotoAttachment.LeaseFencedOut',
  ReusedHistoricPhoto: 'CareTask.PhotoAttachment.ReusedHistoricPhoto',
  StagingQuotaExceeded: 'CareTask.PhotoAttachment.StagingQuotaExceeded',
  UnexpectedMultipartSection: 'CareTask.PhotoAttachment.UnexpectedMultipartSection',
  UploadInProgress: 'CareTask.PhotoAttachment.UploadInProgress',
} as const;

/**
 * Allowed MIME content types for completion photo upload (`UC-057`).
 */
export const CARE_TASK_PHOTO_ALLOWED_MIME_TYPES: readonly CareTaskPhotoMimeType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

/**
 * Allowed lowercase file extensions used only as fallback when browser `File.type` is empty.
 */
export const CARE_TASK_PHOTO_ALLOWED_EXTENSIONS: readonly string[] = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
];

/**
 * Validation limits and paging defaults for execution, completion photos,
 * rework/verification, and worker rejoin queues (`UC-056`..`UC-058`).
 */
export const CARE_TASK_EXECUTION_LIMITS = {
  photoMaxBytes: 10_000_000,
  photoBlobErrorMaxBytes: 65_536,
  photoMinCount: 1,
  photoMaxCount: 10,
  completionNotesMaxLength: 500,
  reworkReasonMaxLength: 500,
  admissionReceiptIdMaxLength: 128,
  rejoinQueuePageSize: 10,
  laborCostDecimals: LABOR_COST_DECIMALS,
  laborCostMax: LABOR_COST_MAX,
} as const;

/**
 * English translation keys for worker rejoin request statuses (`UC-056`).
 * Uses `'Pending approval'` rather than `'Pending'` to avoid colliding with `'Pending' -> 'Chờ nghiệm thu'`.
 */
export const CARE_TASK_REJOIN_STATUS_LABELS: Readonly<Record<string, string>> = {
  Pending: 'Pending approval',
  Approved: 'Approved',
  Denied: 'Denied',
  Expired: 'Expired',
};

/**
 * PrimeNG Tag severities for worker rejoin request statuses (`UC-056`).
 */
export const CARE_TASK_REJOIN_STATUS_SEVERITY: Readonly<Record<string, CareTaskTagSeverity>> = {
  Pending: 'warn',
  Approved: 'success',
  Denied: 'danger',
  Expired: 'secondary',
};

/**
 * English translation keys for worker rejoin queue seat classes (`UC-056`).
 */
export const CARE_TASK_REJOIN_SEAT_CLASS_LABELS: Readonly<Record<string, string>> = {
  OwnerReserved: 'Owner-reserved seat',
  Standard: 'Standard seat',
};

/**
 * English translation keys for worker rejoin admission reservation statuses (`UC-056`).
 */
export const CARE_TASK_RESERVATION_STATUS_LABELS: Readonly<Record<string, string>> = {
  Active: 'Active reservation',
  Reserved: 'Active reservation',
  Pending: 'Waiting to join',
  Consumed: 'Used',
  Expired: 'Expired',
};
