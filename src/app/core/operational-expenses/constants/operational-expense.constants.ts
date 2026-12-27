import { ExpenseCategory } from '@api/models/expense-category';
import {
  ExpenseLinkType,
  ExpenseTagSeverity,
  OperationalExpenseFilter,
} from '../models/operational-expense.model';
import { TOOL_AMOUNT_MAX } from '@core/inventory/constants/stock-movement.constants';

/** Maximum decimal places allowed for operational expense amounts. */
export const EXPENSE_AMOUNT_DECIMALS = 2;

/**
 * Upper bound for operational expense amounts.
 * The backend accepts decimal(18,2) up to 9 999 999 999 999 999.99, but client validation caps
 * at 9 999 999 999 999.99 (matching TOOL_AMOUNT_MAX) to guarantee exact representation within
 * JavaScript Number (below 2^53). The backend remains authoritative (OperationalExpense.Amount.OutOfRange).
 */
export const EXPENSE_AMOUNT_MAX = TOOL_AMOUNT_MAX;

/** Maximum character length allowed for operational expense notes. */
export const EXPENSE_NOTE_MAX_LENGTH = 500;

/** Minimum calendar date string for expense date filtering (yyyy-MM-dd). */
export const EXPENSE_FILTER_MIN_DATE = '2000-01-01';

/** Maximum calendar date string for expense date filtering (yyyy-MM-dd). */
export const EXPENSE_FILTER_MAX_DATE = '2100-12-31';

/** Window radius in calendar days to look up care tasks around an expense date. */
export const EXPENSE_TASK_WINDOW_DAYS = 30;

/** Page size used when fetching target lookup options. */
export const EXPENSE_LOOKUP_PAGE_SIZE = 100;

/** Default operational expense filter settings. */
export const OPERATIONAL_EXPENSE_DEFAULT_FILTER: Readonly<OperationalExpenseFilter> = {
  category: null,
  fromDate: null,
  toDate: null,
};

/** All available expense category values. */
export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'Transport',
  'ExternalService',
  'EquipmentRental',
  'Other',
];

/** English translation keys for expense categories. */
export const EXPENSE_CATEGORY_LABELS: Readonly<Record<ExpenseCategory, string>> = {
  Transport: 'Transport',
  ExternalService: 'External service',
  EquipmentRental: 'Equipment rental',
  Other: 'Other',
};

/** All selectable link types for an expense. */
export const EXPENSE_LINK_TYPES: readonly ExpenseLinkType[] = [
  'None',
  'CareTask',
  'Zone',
  'CropSeason',
];

/** English translation keys for expense link types. */
export const EXPENSE_LINK_TYPE_LABELS: Readonly<Record<ExpenseLinkType, string>> = {
  None: 'No link',
  CareTask: 'Task',
  Zone: 'Zone',
  CropSeason: 'Crop season',
};

/** English translation keys for crop season statuses. */
export const CROP_SEASON_STATUS_LABELS: Readonly<
  Record<'Active' | 'Closed' | 'Cancelled', string>
> = {
  Cancelled: 'Cancelled',
  Active: 'Season in progress',
  Closed: 'Season ended',
};

/** PrimeNG tag severity mapping for crop season statuses. */
export const CROP_SEASON_STATUS_SEVERITY: Readonly<
  Record<'Active' | 'Closed' | 'Cancelled', ExpenseTagSeverity>
> = {
  Cancelled: 'secondary',
  Active: 'success',
  Closed: 'secondary',
};
