import { OperationalExpensesGetList$Params } from '@api/fn/operational-expenses/operational-expenses-get-list';
import { CareTaskSummaryResponse as CareTaskSummaryDto } from '@api/models/care-task-summary-response';
import { CreateOperationalExpenseRequest } from '@api/models/create-operational-expense-request';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { OperationalExpenseResponse as OperationalExpenseDto } from '@api/models/operational-expense-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_STATUS_SEVERITY,
  CARE_TASK_TYPE_LABELS,
} from '@core/labor-costs/constants/labor-cost.constants';
import {
  CROP_SEASON_STATUS_LABELS,
  CROP_SEASON_STATUS_SEVERITY,
  EXPENSE_AMOUNT_DECIMALS,
  EXPENSE_AMOUNT_MAX,
  EXPENSE_FILTER_MAX_DATE,
  EXPENSE_FILTER_MIN_DATE,
  EXPENSE_LINK_TYPE_LABELS,
  EXPENSE_NOTE_MAX_LENGTH,
  EXPENSE_TASK_WINDOW_DAYS,
} from '../constants/operational-expense.constants';
import {
  ExpenseLinkLabel,
  ExpenseTagSeverity,
  ExpenseTargetOption,
  OperationalExpenseField,
  OperationalExpenseFilter,
  OperationalExpenseFormValue,
} from '../models/operational-expense.model';
import { normalizeOptionalText } from '@core/labor-costs/utils/labor-cost.util';
import { hasAtMostDecimals } from '@core/inventory/utils/stock-movement-form.util';

/**
 * Builds query parameters for retrieving paginated operational expenses.
 * Omits null filter entries so that no undefined properties are passed to the API generator.
 * @param orchardId - Identifier of the active orchard.
 * @param filter - Operational expense filter containing category and date range boundaries.
 * @param pageIndex - Zero-based pagination page index.
 * @param pageSize - Requested number of items per page.
 * @returns {OperationalExpensesGetList$Params} API query parameters with pageNumber converted to 1-based index.
 */
export function buildOperationalExpenseListQuery(
  orchardId: string,
  filter: OperationalExpenseFilter,
  pageIndex: number,
  pageSize: number,
): OperationalExpensesGetList$Params {
  const query: OperationalExpensesGetList$Params = {
    orchardId,
    pageNumber: pageIndex + 1,
    pageSize,
  };

  if (filter.category !== null) {
    query.category = filter.category;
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
 * Validates the calendar date range filter boundaries (yyyy-MM-dd).
 * @param filter - Active operational expense filter containing date boundaries.
 * @returns {string | null} Error message key if invalid, otherwise null.
 */
export function validateExpenseDateRange(filter: OperationalExpenseFilter): string | null {
  if (
    filter.fromDate !== null &&
    (filter.fromDate < EXPENSE_FILTER_MIN_DATE || filter.fromDate > EXPENSE_FILTER_MAX_DATE)
  ) {
    return 'The start date must be between 01/01/2000 and 31/12/2100.';
  }
  if (
    filter.toDate !== null &&
    (filter.toDate < EXPENSE_FILTER_MIN_DATE || filter.toDate > EXPENSE_FILTER_MAX_DATE)
  ) {
    return 'The end date must be between 01/01/2000 and 31/12/2100.';
  }
  if (filter.fromDate !== null && filter.toDate !== null && filter.toDate < filter.fromDate) {
    return 'The end date must be on or after the start date.';
  }
  return null;
}

/**
 * Validates that an expense amount is positive, finite, within bounds, and has at most 2 decimal places.
 * @param value - Currency amount to test, or null if empty.
 * @returns {boolean} True if the amount is strictly positive and within precision limits.
 */
export function isValidExpenseAmount(value: number | null): boolean {
  return (
    value !== null &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= EXPENSE_AMOUNT_MAX &&
    hasAtMostDecimals(value, EXPENSE_AMOUNT_DECIMALS)
  );
}

/**
 * Validates the operational expense creation form fields.
 * @param value - Form values to inspect.
 * @returns {Partial<Record<OperationalExpenseField, string>>} Field error messages map, empty if valid.
 */
export function validateExpenseForm(
  value: OperationalExpenseFormValue,
): Partial<Record<OperationalExpenseField, string>> {
  const errors: Partial<Record<OperationalExpenseField, string>> = {};

  if (value.expenseDate === null || !isValidCalendarDateString(value.expenseDate)) {
    errors.expenseDate = 'Expense date is required.';
  }

  if (value.amount === null) {
    errors.amount = 'Amount is required.';
  } else if (!isValidExpenseAmount(value.amount)) {
    errors.amount = 'Amount must be greater than 0 with at most 2 decimal places.';
  }

  if (value.category === null) {
    errors.category = 'Expense category is required.';
  }

  if (value.note.trim().length > EXPENSE_NOTE_MAX_LENGTH) {
    errors.note = 'Note must not exceed 500 characters.';
  }

  if (value.linkType !== 'None' && !value.targetId) {
    errors.target = 'Select the linked item.';
  }

  return errors;
}

/**
 * Maps operational expense form values into an API create request DTO.
 * Guarantees all seven keys are present and that at most one target link identifier is populated.
 * @param value - Form values submitted by the user.
 * @returns {CreateOperationalExpenseRequest} Request payload containing all seven required fields.
 */
export function toCreateOperationalExpenseRequest(
  value: OperationalExpenseFormValue,
): CreateOperationalExpenseRequest {
  return {
    expenseDate: value.expenseDate,
    amount: value.amount,
    category: value.category,
    note: normalizeOptionalText(value.note),
    relatedCareTaskId: value.linkType === 'CareTask' ? value.targetId : null,
    relatedZoneId: value.linkType === 'Zone' ? value.targetId : null,
    relatedCropSeasonId: value.linkType === 'CropSeason' ? value.targetId : null,
  };
}

/**
 * Calculates a +/-30 calendar day window clamped to supported date bounds for care task lookup.
 * @param expenseDate - Base expense date string in yyyy-MM-dd format.
 * @returns {{ fromDate: string; toDate: string } | null} Clamped date window boundaries, or null if date is invalid.
 */
export function taskWindow(expenseDate: string): { fromDate: string; toDate: string } | null {
  const parsed = parseLocalDate(expenseDate);
  if (parsed === null) {
    return null;
  }

  const from = new Date(parsed.getTime());
  from.setDate(from.getDate() - EXPENSE_TASK_WINDOW_DAYS);

  const to = new Date(parsed.getTime());
  to.setDate(to.getDate() + EXPENSE_TASK_WINDOW_DAYS);

  let fromDate = formatLocalDate(from);
  let toDate = formatLocalDate(to);
  if (fromDate === null || toDate === null) {
    return null;
  }

  if (compareCalendarDates(fromDate, EXPENSE_FILTER_MIN_DATE) < 0) {
    fromDate = EXPENSE_FILTER_MIN_DATE;
  }
  if (compareCalendarDates(toDate, EXPENSE_FILTER_MAX_DATE) > 0) {
    toDate = EXPENSE_FILTER_MAX_DATE;
  }

  return { fromDate, toDate };
}

/**
 * Formats a yyyy-MM-dd calendar date string to dd/MM/yyyy without timezone conversion.
 * @param value - Calendar date string to format.
 * @returns {string} Formatted dd/MM/yyyy string, or the original value if invalid.
 */
export function formatDateOnly(value: string): string {
  if (!isValidCalendarDateString(value)) {
    return value;
  }
  return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
}

/**
 * Converts zone DTOs into target options for the dropdown selector.
 * Skips items without a valid non-empty identifier.
 * @param zones - List of orchard zone DTOs.
 * @returns {ExpenseTargetOption[]} Formatted target options preserving input order.
 */
export function toZoneOptions(zones: readonly ZoneDto[]): ExpenseTargetOption[] {
  const options: ExpenseTargetOption[] = [];

  for (const zone of zones) {
    if (!zone.id || zone.id.length === 0) {
      continue;
    }

    const text = zone.zoneName?.trim() || '—';
    options.push({
      id: zone.id,
      typeKey: null,
      text,
      subtitle: null,
      statusKey: null,
      statusSeverity: null,
      searchText: text,
    });
  }

  return options;
}

/**
 * Converts crop season summary DTOs into target options for the dropdown selector.
 * Skips items without a valid non-empty identifier.
 * @param seasons - List of crop season summary DTOs.
 * @returns {ExpenseTargetOption[]} Formatted target options preserving input order.
 */
export function toCropSeasonOptions(
  seasons: readonly CropSeasonSummaryDto[],
): ExpenseTargetOption[] {
  const options: ExpenseTargetOption[] = [];

  for (const season of seasons) {
    if (!season.id || season.id.length === 0) {
      continue;
    }

    const text = season.seasonName ?? '—';
    const subtitle = season.zoneName ?? null;
    let statusKey: string | null = null;
    let statusSeverity: ExpenseTagSeverity | null = null;

    if (season.status === 'Active' || season.status === 'Closed') {
      statusKey = CROP_SEASON_STATUS_LABELS[season.status];
      statusSeverity = CROP_SEASON_STATUS_SEVERITY[season.status];
    }

    const searchText = subtitle ? `${text} ${subtitle}` : text;

    options.push({
      id: season.id,
      typeKey: null,
      text,
      subtitle,
      statusKey,
      statusSeverity,
      searchText,
    });
  }

  return options;
}

/**
 * Converts care task summary DTOs into target options, excluding cancelled tasks.
 * @param tasks - List of care task summary DTOs.
 * @returns {ExpenseTargetOption[]} Formatted target options preserving input order.
 */
export function toCareTaskOptions(tasks: readonly CareTaskSummaryDto[]): ExpenseTargetOption[] {
  const options: ExpenseTargetOption[] = [];

  for (const task of tasks) {
    if (task.status === 'Cancelled') {
      continue;
    }

    const typeKey = CARE_TASK_TYPE_LABELS[task.taskType];
    const text = task.executionDate ? formatDateOnly(task.executionDate) : '—';
    const subtitle = task.targetDescription;
    const statusKey = CARE_TASK_STATUS_LABELS[task.status];
    const statusSeverity = CARE_TASK_STATUS_SEVERITY[task.status];
    const searchText = `${text} ${task.targetDescription ?? ''}`.trim();

    options.push({
      id: task.id,
      typeKey,
      text,
      subtitle,
      statusKey,
      statusSeverity,
      searchText,
    });
  }

  return options;
}

/**
 * Resolves the linked target label parts for an operational expense DTO.
 * Evaluates care task, then zone, then crop season in priority order.
 * @param dto - Operational expense DTO.
 * @returns {ExpenseLinkLabel | null} Formatted link label parts, or null if unlinked.
 */
export function expenseLinkLabel(dto: OperationalExpenseDto): ExpenseLinkLabel | null {
  if (dto.relatedCareTaskId) {
    return {
      kind: 'CareTask',
      kindKey: EXPENSE_LINK_TYPE_LABELS.CareTask,
      typeKey: dto.relatedCareTaskType ? CARE_TASK_TYPE_LABELS[dto.relatedCareTaskType] : null,
      text: dto.relatedCareTaskExecutionDate
        ? formatDateOnly(dto.relatedCareTaskExecutionDate)
        : '—',
    };
  }

  if (dto.relatedZoneId) {
    return {
      kind: 'Zone',
      kindKey: EXPENSE_LINK_TYPE_LABELS.Zone,
      typeKey: null,
      text: dto.relatedZoneName ?? '—',
    };
  }

  if (dto.relatedCropSeasonId) {
    return {
      kind: 'CropSeason',
      kindKey: EXPENSE_LINK_TYPE_LABELS.CropSeason,
      typeKey: null,
      text: dto.relatedCropSeasonName ?? '—',
    };
  }

  return null;
}
