import { ExpenseCategory } from '@api/models/expense-category';

/** Kind of link chosen in the create dialog; at most one target is sent. */
export type ExpenseLinkType = 'None' | 'CareTask' | 'Zone' | 'CropSeason';

/** Linked target kinds (excludes 'None'). */
export type ExpenseTargetKind = Exclude<ExpenseLinkType, 'None'>;

/** PrimeNG tag severities used by this feature. */
export type ExpenseTagSeverity = 'success' | 'warn' | 'secondary' | 'info';

/** Controls/areas of the create dialog and list filter that can receive field errors. */
export type OperationalExpenseField =
  'expenseDate' | 'amount' | 'category' | 'note' | 'target' | 'linkType' | 'dateRange';

/** Filter criteria for the operational expense list. */
export interface OperationalExpenseFilter {
  category: ExpenseCategory | null;
  fromDate: string | null; // yyyy-MM-dd
  toDate: string | null; // yyyy-MM-dd
}

/** Form value submitted or edited in the operational expense creation dialog. */
export interface OperationalExpenseFormValue {
  expenseDate: string | null; // yyyy-MM-dd
  amount: number | null;
  category: ExpenseCategory | null;
  note: string;
  linkType: ExpenseLinkType;
  targetId: string | null;
}

/** One option of the Task / Zone / Crop season dropdown. */
export interface ExpenseTargetOption {
  readonly id: string;
  /** English-text i18n key of the task type shown before `text`, or null when there is none. */
  readonly typeKey: string | null;
  /** Plain (untranslated) first-line text. */
  readonly text: string;
  /** Plain (untranslated) second line, or null. */
  readonly subtitle: string | null;
  readonly statusKey: string | null;
  readonly statusSeverity: ExpenseTagSeverity | null;
  /** Plain text matched by the dropdown filter. */
  readonly searchText: string;
}

/** Display parts of the target an expense is linked to (list column and detail dialog). */
export interface ExpenseLinkLabel {
  readonly kind: ExpenseTargetKind;
  /** English-text i18n key of the link kind ('Task', 'Zone', 'Crop season'). */
  readonly kindKey: string;
  /** English-text i18n key of the task type, or null. */
  readonly typeKey: string | null;
  /** Plain text: task execution date dd/MM/yyyy, zone name or crop season name ('—' when missing). */
  readonly text: string;
}

/** Categorization of operational expense errors for UI routing. */
export type OperationalExpenseErrorKind =
  | 'validation'
  | 'targetNotFound'
  | 'taskCancelled'
  | 'orchardNotFound'
  | 'expenseNotFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

/** Normalized error structure for operational expense operations. */
export interface ParsedOperationalExpenseError {
  readonly kind: OperationalExpenseErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  /** Set for 'targetNotFound' and 'taskCancelled'. */
  readonly target?: ExpenseTargetKind;
  readonly fieldErrors: Readonly<Partial<Record<OperationalExpenseField, readonly string[]>>>;
  readonly formErrors: readonly string[];
}

/** Result wrapper for operational expense async actions. */
export type OperationalExpenseResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: ParsedOperationalExpenseError;
      readonly globallyHandled?: boolean;
      readonly ownsScope?: () => boolean;
    };
