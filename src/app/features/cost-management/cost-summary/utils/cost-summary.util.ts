import { OperationalCostSummaryGet$Params } from '@api/fn/operational-cost-summary/operational-cost-summary-get';
import { CostBreakdownResponse as CostBreakdownDto } from '@api/models/cost-breakdown-response';
import { CostSummaryRowResponse as CostSummaryRowDto } from '@api/models/cost-summary-row-response';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { OperationalCostSummaryResponse as OperationalCostSummaryDto } from '@api/models/operational-cost-summary-response';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import {
  COST_FLAGS,
  COST_FLAG_ROW_LABELS,
  COST_FLAG_SUMMARY_MESSAGES,
  COST_FLAG_TOOLTIPS,
  ESTIMATE_REASON_GENERIC,
  ESTIMATE_REASON_INCONSISTENT,
  ESTIMATE_REASON_UNKNOWN_COST,
} from '../constants/cost-summary.constants';
import {
  CROP_SEASON_STATUS_LABELS,
  CROP_SEASON_STATUS_SEVERITY,
  EXPENSE_FILTER_MAX_DATE,
  EXPENSE_FILTER_MIN_DATE,
} from '@core/operational-expenses/constants/operational-expense.constants';
import {
  CostFlag,
  CostFlagView,
  CostSummaryFilter,
  EstimateView,
  ToolPurchaseView,
} from '../models/cost-summary.model';
import { ExpenseTagSeverity } from '@core/operational-expenses/models/operational-expense.model';
import { formatDateOnly } from '@core/operational-expenses/utils/operational-expense.util';

/**
 * Finds the first and last calendar dates in the local month.
 * @param today - Date whose local month is used.
 * @returns {{ fromDate: string; toDate: string }} Inclusive calendar date range.
 */
export function currentMonthRange(today: Date): { fromDate: string; toDate: string } {
  const year = today.getFullYear();
  const month = today.getMonth();
  const fromDate = formatLocalDate(new Date(year, month, 1));
  const toDate = formatLocalDate(new Date(year, month + 1, 0));
  if (fromDate === null || toDate === null) {
    throw new RangeError('Invalid date');
  }
  return { fromDate, toDate };
}

/**
 * Builds a paginated API query without null filter keys.
 * @param orchardId - Active orchard identifier.
 * @param filter - Scope, date range, and optional target.
 * @param pageIndex - Zero-based page index.
 * @param pageSize - Number of rows per page.
 * @returns {OperationalCostSummaryGet$Params} Generated API parameters.
 */
export function buildCostSummaryQuery(
  orchardId: string,
  filter: CostSummaryFilter,
  pageIndex: number,
  pageSize: number,
): OperationalCostSummaryGet$Params {
  const query: OperationalCostSummaryGet$Params = {
    orchardId,
    scope: filter.scope,
    pageNumber: pageIndex + 1,
    pageSize,
  };
  if (filter.fromDate !== null) query.fromDate = filter.fromDate;
  if (filter.toDate !== null) query.toDate = filter.toDate;
  if (filter.targetId !== null) query.targetId = filter.targetId;
  return query;
}

/**
 * Checks required calendar date boundaries and their order.
 * @param filter - Summary filter to validate.
 * @returns {string | null} English-text error key or null when valid.
 */
export function validateCostSummaryRange(filter: CostSummaryFilter): string | null {
  if (filter.fromDate === null) return 'The start date is required.';
  if (filter.toDate === null) return 'The end date is required.';
  if (filter.fromDate < EXPENSE_FILTER_MIN_DATE || filter.fromDate > EXPENSE_FILTER_MAX_DATE)
    return 'The start date must be between 01/01/2000 and 31/12/2100.';
  if (filter.toDate < EXPENSE_FILTER_MIN_DATE || filter.toDate > EXPENSE_FILTER_MAX_DATE)
    return 'The end date must be between 01/01/2000 and 31/12/2100.';
  if (filter.toDate < filter.fromDate) return 'The end date must be on or after the start date.';
  return null;
}

/**
 * Preserves the backend estimate and explains an unavailable value.
 * @param b - Cost breakdown or summary row.
 * @returns {EstimateView} Estimate and optional reason key.
 */
export function estimateView(b: CostBreakdownDto | CostSummaryRowDto): EstimateView {
  if (b.estimatedOperationalCost !== null)
    return { value: b.estimatedOperationalCost, reasonKey: null };
  const reasonKey = b.hasInconsistentAttribution
    ? ESTIMATE_REASON_INCONSISTENT
    : b.hasUnknownConsumableCost
      ? ESTIMATE_REASON_UNKNOWN_COST
      : ESTIMATE_REASON_GENERIC;
  return { value: null, reasonKey };
}

/**
 * Builds ordered display flags for one row or breakdown.
 * @param b - Source of data-quality flags and task count.
 * @returns {CostFlagView[]} Active flags in display order.
 */
export function rowFlags(b: CostBreakdownDto | CostSummaryRowDto): CostFlagView[] {
  const active: Record<CostFlag, boolean> = {
    unknownConsumableCost: b.hasUnknownConsumableCost,
    unrecordedLabor: b.hasUnrecordedLaborCost,
    inconsistentAttribution: b.hasInconsistentAttribution,
  };
  return COST_FLAGS.filter((flag) => active[flag]).map((flag): CostFlagView => ({
    flag,
    labelKey: COST_FLAG_ROW_LABELS[flag],
    tooltipKey: COST_FLAG_TOOLTIPS[flag],
    params: flag === 'unrecordedLabor' ? { count: String(b.unrecordedLaborTaskCount) } : {},
  }));
}

/**
 * Combines data-quality flags across the two summary breakdowns.
 * @param dto - Summary containing allocated and optional unallocated values.
 * @returns {CostFlagView[]} Active summary flags in display order.
 */
export function summaryFlags(dto: OperationalCostSummaryDto): CostFlagView[] {
  const allocated = dto.allocated;
  const unallocated = dto.unallocated;
  const active: Record<CostFlag, boolean> = {
    unknownConsumableCost:
      allocated.hasUnknownConsumableCost || (unallocated?.hasUnknownConsumableCost ?? false),
    unrecordedLabor:
      allocated.hasUnrecordedLaborCost || (unallocated?.hasUnrecordedLaborCost ?? false),
    inconsistentAttribution:
      allocated.hasInconsistentAttribution || (unallocated?.hasInconsistentAttribution ?? false),
  };
  return COST_FLAGS.filter((flag) => active[flag]).map((flag): CostFlagView => ({
    flag,
    labelKey: COST_FLAG_SUMMARY_MESSAGES[flag],
    tooltipKey: COST_FLAG_TOOLTIPS[flag],
    params:
      flag === 'unrecordedLabor'
        ? {
            count: String(
              allocated.unrecordedLaborTaskCount + (unallocated?.unrecordedLaborTaskCount ?? 0),
            ),
          }
        : {},
  }));
}

/**
 * Extracts tool purchase spending without including it in the estimate.
 * @param dto - Operational cost summary.
 * @returns {ToolPurchaseView} Amount, unknown indicator, and purchase count.
 */
export function toolPurchaseView(dto: OperationalCostSummaryDto): ToolPurchaseView {
  return {
    amount: dto.toolPurchaseSpending,
    unknown: dto.hasUnknownToolPurchaseAmount || dto.toolPurchaseSpending === null,
    count: dto.toolPurchaseCount,
  };
}

/**
 * Joins available zone identifiers for display.
 * @param row - Zone code and name from a summary row.
 * @returns {string} Zone label or a dash when both are missing.
 */
export function zoneLabel(row: Pick<CostSummaryRowDto, 'zoneName'>): string {
  return row.zoneName?.trim() || '—';
}

/**
 * Formats a crop season's available calendar date boundaries.
 * @param row - Start and end dates of the season.
 * @returns {string} Formatted period with missing ends indicated.
 */
export function seasonPeriodLabel(row: Pick<CostSummaryRowDto, 'startDate' | 'endDate'>): string {
  if (row.startDate === null && row.endDate === null) return '—';
  return `${row.startDate === null ? '…' : formatDateOnly(row.startDate)} – ${row.endDate === null ? '…' : formatDateOnly(row.endDate)}`;
}

/**
 * Maps a crop season status to the existing tag presentation.
 * @param status - Backend season status or null.
 * @returns {{ labelKey: string; severity: ExpenseTagSeverity } | null} Tag presentation when present.
 */
export function cropSeasonStatusTag(
  status: CropSeasonStatus | null,
): { labelKey: string; severity: ExpenseTagSeverity } | null {
  return status === null
    ? null
    : {
        labelKey: CROP_SEASON_STATUS_LABELS[status],
        severity: CROP_SEASON_STATUS_SEVERITY[status],
      };
}
