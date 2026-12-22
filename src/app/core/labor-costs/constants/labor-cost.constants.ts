import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CareTaskStatus } from '@api/models/care-task-status';
import { CareTaskType } from '@api/models/care-task-type';
import { LaborCostFilter } from '../models/labor-cost.model';
import { TOOL_AMOUNT_MAX } from '@core/inventory/constants/stock-movement.constants';

/** Maximum decimal places allowed for labor cost amounts. */
export const LABOR_COST_DECIMALS = 2;

/**
 * Upper bound for total labor cost.
 * The backend supports decimal(18,2) up to 9 999 999 999 999 999.99, but client validation caps
 * at 9 999 999 999 999.99 (matching TOOL_AMOUNT_MAX) to guarantee exact representation within
 * JavaScript Number (below 2^53). The backend remains authoritative (CareTask.TotalLaborCost.OutOfRange).
 */
export const LABOR_COST_MAX = TOOL_AMOUNT_MAX;

/** Maximum length for labor cost notes and correction reasons. */
export const LABOR_COST_TEXT_MAX = 500;

/** Minimum calendar date for care task execution date filter range (yyyy-MM-dd). */
export const LABOR_COST_DATE_MIN = '2000-01-01';

/** Maximum calendar date for care task execution date filter range (yyyy-MM-dd). */
export const LABOR_COST_DATE_MAX = '2100-12-31';

/** Default filter settings for executed care tasks. */
export const LABOR_COST_DEFAULT_FILTER: Readonly<LaborCostFilter> = {
  status: null,
  laborCostRecorded: null,
  fromDate: null,
  toDate: null,
};

/** English translation keys for care task types. */
export const CARE_TASK_TYPE_LABELS: Readonly<Record<CareTaskType, string>> = {
  RoutineCare: 'Routine care',
  Corrective: 'Corrective',
};

/** PrimeNG tag severity mappings for care task types. */
export const CARE_TASK_TYPE_SEVERITY: Readonly<Record<CareTaskType, 'info' | 'warn'>> = {
  RoutineCare: 'info',
  Corrective: 'warn',
};

/** English translation keys for care task execution statuses. */
export const CARE_TASK_STATUS_LABELS: Readonly<Record<CareTaskStatus, string>> = {
  PendingScheduling: 'Awaiting scheduling',
  Scheduled: 'Scheduled',
  InProgress: 'In progress',
  Completed: 'Awaiting verification',
  Verified: 'Verified',
  Cancelled: 'Cancelled',
};

/** PrimeNG tag severity mappings for care task execution statuses. */
export const CARE_TASK_STATUS_SEVERITY: Readonly<
  Record<CareTaskStatus, 'success' | 'warn' | 'secondary'>
> = {
  PendingScheduling: 'warn',
  Scheduled: 'secondary',
  InProgress: 'secondary',
  Completed: 'warn',
  Verified: 'success',
  Cancelled: 'secondary',
};

/** English translation keys for care task execution methods. */
export const EXECUTION_METHOD_LABELS: Readonly<Record<CareTaskExecutionMethod, string>> = {
  Personal: 'Done by the owner',
  Worker: 'Hired workers',
};
