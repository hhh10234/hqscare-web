import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CareTaskStatus } from '@api/models/care-task-status';
import { CareTaskTargetScope } from '@api/models/care-task-target-scope';
import { CareTaskType } from '@api/models/care-task-type';
import {
  CareScheduleCareType,
  CareScheduleOperationalStateToken,
  CareScheduleStatusToken,
  CareTaskListViewMode,
  CareTaskTagSeverity,
} from '../models/care-task.model';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_STATUS_SEVERITY,
  CARE_TASK_TYPE_LABELS,
  EXECUTION_METHOD_LABELS,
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
