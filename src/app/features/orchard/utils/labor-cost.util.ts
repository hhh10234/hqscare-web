import { CareTasksGetExecutedTasks$Params } from '@api/fn/care-tasks/care-tasks-get-executed-tasks';
import { CareTaskStatus } from '@api/models/care-task-status';
import { ExecutedCareTaskDto } from '@api/models/executed-care-task-dto';
import { RecordTaskLaborCostRequest } from '@api/models/record-task-labor-cost-request';
import { TaskLaborCostDto } from '@api/models/task-labor-cost-dto';
import {
  LABOR_COST_DATE_MAX,
  LABOR_COST_DATE_MIN,
  LABOR_COST_DECIMALS,
  LABOR_COST_MAX,
} from '../constants/labor-cost.constants';
import { LaborCostFilter, LaborCostFormValue, TargetLabel } from '../models/labor-cost.model';
import { hasAtMostDecimals } from './stock-movement-form.util';

/**
 * Builds API query parameters for retrieving executed care tasks.
 * Omits null filter fields and ensures false boolean values are explicitly sent.
 * @param orchardId - Identifier of the active orchard.
 * @param filter - User-specified filter options.
 * @param pageIndex - Zero-based pagination page index.
 * @param pageSize - Requested items per page.
 * @returns {CareTasksGetExecutedTasks$Params} API query parameters.
 */
export function buildExecutedTasksQuery(
  orchardId: string,
  filter: LaborCostFilter,
  pageIndex: number,
  pageSize: number,
): CareTasksGetExecutedTasks$Params {
  const query: CareTasksGetExecutedTasks$Params = {
    orchardId,
    pageNumber: pageIndex + 1,
    pageSize,
  };

  if (filter.status !== null) {
    query.status = filter.status;
  }
  if (filter.laborCostRecorded !== null) {
    query.laborCostRecorded = filter.laborCostRecorded;
  }
  if (filter.fromDate !== null) {
    query.fromDate = filter.fromDate;
  }
  if (filter.toDate !== null) {
    query.toDate = filter.toDate;
  }

  return query;
}

/**
 * Validates the calendar date range string boundaries (yyyy-MM-dd).
 * @param filter - Active labor cost filter containing date boundaries.
 * @returns {string | null} Error message key if invalid, otherwise null.
 */
export function validateLaborCostDateRange(filter: LaborCostFilter): string | null {
  if (
    filter.fromDate !== null &&
    (filter.fromDate < LABOR_COST_DATE_MIN || filter.fromDate > LABOR_COST_DATE_MAX)
  ) {
    return 'The start date must be between 01/01/2000 and 31/12/2100.';
  }
  if (
    filter.toDate !== null &&
    (filter.toDate < LABOR_COST_DATE_MIN || filter.toDate > LABOR_COST_DATE_MAX)
  ) {
    return 'The end date must be between 01/01/2000 and 31/12/2100.';
  }
  if (filter.fromDate !== null && filter.toDate !== null && filter.toDate < filter.fromDate) {
    return 'The end date must be on or after the start date.';
  }
  return null;
}

/**
 * Composes a descriptive target label key and interpolation parameters for an executed care task.
 * Falls back to the zone label when granular scope properties are missing.
 * @param task - Executed care task DTO.
 * @returns {TargetLabel} Translation key and parameters for display.
 */
export function targetLabel(task: ExecutedCareTaskDto): TargetLabel {
  const defaultZoneLabel: TargetLabel = {
    key: 'Zone {{zoneCode}} · {{zoneName}}',
    params: { zoneCode: task.zoneCode, zoneName: task.zoneName },
  };

  switch (task.targetScope) {
    case 'Zone':
      return defaultZoneLabel;
    case 'Row':
      if (task.rowCode !== null) {
        return {
          key: 'Row {{rowCode}} · Zone {{zoneCode}}',
          params: { rowCode: task.rowCode, zoneCode: task.zoneCode },
        };
      }
      return defaultZoneLabel;
    case 'Plant':
      if (task.plantPositionCode !== null) {
        if (task.rowCode !== null) {
          return {
            key: 'Plant at position {{position}} · Row {{rowCode}}',
            params: { position: task.plantPositionCode, rowCode: task.rowCode },
          };
        }
        return {
          key: 'Plant at position {{position}} · Zone {{zoneCode}}',
          params: { position: task.plantPositionCode, zoneCode: task.zoneCode },
        };
      }
      return defaultZoneLabel;
    case 'SpecificPlants':
      if (task.targetPlantCount !== null) {
        if (task.rowCode !== null) {
          return {
            key: '{{count}} plants · Zone {{zoneCode}} · Row {{rowCode}}',
            params: {
              count: task.targetPlantCount,
              zoneCode: task.zoneCode,
              rowCode: task.rowCode,
            },
          };
        }
        return {
          key: '{{count}} plants · Zone {{zoneCode}}',
          params: { count: task.targetPlantCount, zoneCode: task.zoneCode },
        };
      }
      return defaultZoneLabel;
  }
}

/**
 * Validates a non-negative labor cost amount within precision and upper bounds.
 * @param value - Entered currency amount, or null if empty.
 * @returns {boolean} True if the amount is non-negative, at most max ceiling, and at most 2 decimal places.
 */
export function isValidLaborCost(value: number | null): boolean {
  return (
    value !== null &&
    value >= 0 &&
    value <= LABOR_COST_MAX &&
    hasAtMostDecimals(value, LABOR_COST_DECIMALS)
  );
}

/**
 * Trims optional user input text and normalizes blank strings to null.
 * @param value - Input string to normalize.
 * @returns {string | null} Trimmed non-empty string or null.
 */
export function normalizeOptionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Checks whether recording labor cost is an update/correction to an existing recorded cost.
 * @param current - Current labor cost state from backend.
 * @returns {boolean} True if a labor cost has already been recorded for this task.
 */
export function isCorrection(current: TaskLaborCostDto): boolean {
  return current.totalLaborCost !== null;
}

/**
 * Checks whether a care task status permits recording labor costs.
 * @param status - Care task status to inspect.
 * @returns {boolean} True if the task is Completed or Verified.
 */
export function canRecordLaborCost(status: CareTaskStatus): boolean {
  return status === 'Completed' || status === 'Verified';
}

/**
 * Converts a floating-point currency amount to integer cents to avoid binary precision artifacts.
 * @param amount - Currency amount to convert.
 * @returns {number} Integer cents rounded to nearest whole unit.
 */
function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/**
 * Compares entered values against current labor cost to detect unchanged submissions.
 * @param totalLaborCost - Entered cost amount, or null if invalid.
 * @param laborCostNote - Entered note text.
 * @param current - Existing labor cost state from backend.
 * @returns {boolean} True if this is a correction and neither amount (in cents) nor note has changed.
 */
export function isLaborCostUnchanged(
  totalLaborCost: number | null,
  laborCostNote: string,
  current: TaskLaborCostDto,
): boolean {
  if (!isCorrection(current) || totalLaborCost === null || current.totalLaborCost === null) {
    return false;
  }

  const centsMatch = toCents(totalLaborCost) === toCents(current.totalLaborCost);
  const noteMatch = normalizeOptionalText(laborCostNote) === (current.laborCostNote ?? null);

  return centsMatch && noteMatch;
}

/**
 * Maps form values into the wire request DTO for recording or correcting labor costs.
 * @param value - Form input values.
 * @param current - Existing labor cost state containing rowVersion and correction status.
 * @returns {RecordTaskLaborCostRequest} API request body.
 */
export function toRecordLaborCostRequest(
  value: LaborCostFormValue,
  current: TaskLaborCostDto,
): RecordTaskLaborCostRequest {
  return {
    totalLaborCost: value.totalLaborCost,
    laborCostNote: normalizeOptionalText(value.laborCostNote),
    correctionReason: isCorrection(current) ? normalizeOptionalText(value.correctionReason) : null,
    rowVersion: current.rowVersion,
  };
}
