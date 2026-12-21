import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import {
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import {
  ExpenseTargetKind,
  OperationalExpenseErrorKind,
  OperationalExpenseField,
  ParsedOperationalExpenseError,
} from '@core/operational-expenses/models/operational-expense.model';

export const OPERATIONAL_EXPENSE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'OperationalExpense.ExpenseDate.Required': 'Expense date is required.',
  'OperationalExpense.Amount.Required': 'Amount is required.',
  'OperationalExpense.Amount.OutOfRange':
    'Amount must be greater than 0 with at most 2 decimal places.',
  'OperationalExpense.Category.Required': 'Expense category is required.',
  'OperationalExpense.Category.InvalidValue': 'The selected expense category is invalid.',
  'OperationalExpense.Note.TooLong': 'Note must not exceed 500 characters.',
  'OperationalExpense.RelatedCareTaskId.InvalidValue':
    'The linked item is invalid. Select it again.',
  'OperationalExpense.RelatedZoneId.InvalidValue': 'The linked item is invalid. Select it again.',
  'OperationalExpense.RelatedCropSeasonId.InvalidValue':
    'The linked item is invalid. Select it again.',
  'OperationalExpense.RelatedTarget.MultipleNotAllowed':
    'An expense can be linked to at most one task, zone or crop season.',
  'OperationalExpense.OrchardId.Required': 'The request is invalid. Reload and try again.',
  'OperationalExpense.Id.Required': 'The request is invalid. Reload and try again.',
  'OperationalExpense.FromDate.OutOfRange':
    'The start date must be between 01/01/2000 and 31/12/2100.',
  'OperationalExpense.ToDate.OutOfRange': 'The end date must be between 01/01/2000 and 31/12/2100.',
  'OperationalExpense.ToDate.BeforeFromDate': 'The end date must be on or after the start date.',
  'Common.PageNumber.OutOfRange': 'The page or page size is invalid.',
  'Common.PageSize.OutOfRange': 'The page or page size is invalid.',
  'CareTask.NotFound': 'The selected task no longer exists. Select another one.',
  'Zone.NotFound': 'The selected zone no longer exists. Select another one.',
  'CropSeason.NotFound': 'The selected crop season no longer exists. Select another one.',
  'OperationalExpense.RelatedCareTaskCancelled':
    'The selected task was cancelled, so the expense cannot be linked to it. Select another task.',
  'OperationalExpense.NotFound': 'This expense no longer exists.',
  'MemberOrchard.NotFound': 'Orchard not found.',
};

const FIELD_BY_CODE: Readonly<Record<string, OperationalExpenseField>> = {
  'OperationalExpense.ExpenseDate.Required': 'expenseDate',
  'OperationalExpense.Amount.Required': 'amount',
  'OperationalExpense.Amount.OutOfRange': 'amount',
  'OperationalExpense.Category.Required': 'category',
  'OperationalExpense.Category.InvalidValue': 'category',
  'OperationalExpense.Note.TooLong': 'note',
  'OperationalExpense.RelatedCareTaskId.InvalidValue': 'target',
  'OperationalExpense.RelatedZoneId.InvalidValue': 'target',
  'OperationalExpense.RelatedCropSeasonId.InvalidValue': 'target',
  'OperationalExpense.RelatedTarget.MultipleNotAllowed': 'linkType',
  'OperationalExpense.FromDate.OutOfRange': 'dateRange',
  'OperationalExpense.ToDate.OutOfRange': 'dateRange',
  'OperationalExpense.ToDate.BeforeFromDate': 'dateRange',
};

const FIELD_BY_WIRE: Readonly<Record<string, OperationalExpenseField>> = {
  expenseDate: 'expenseDate',
  amount: 'amount',
  category: 'category',
  note: 'note',
  relatedCareTaskId: 'target',
  relatedZoneId: 'target',
  relatedCropSeasonId: 'target',
  relatedTarget: 'linkType',
  fromDate: 'dateRange',
  toDate: 'dateRange',
};

const TARGET_BY_NOT_FOUND_CODE: Readonly<Record<string, ExpenseTargetKind>> = {
  'CareTask.NotFound': 'CareTask',
  'Zone.NotFound': 'Zone',
  'CropSeason.NotFound': 'CropSeason',
};

/**
 * Looks up only explicit wire codes, protecting against inherited object properties.
 * @param code - Backend error code, if present.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(OPERATIONAL_EXPENSE_ERROR_MESSAGES, code)
    ? OPERATIONAL_EXPENSE_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Looks up the form control mapped to an error code when no structured validation entries are present.
 * @param code - Backend error code, if present.
 * @returns {OperationalExpenseField | undefined} Associated form field, or undefined if the error is form-level.
 */
function fieldForCode(code: string | undefined): OperationalExpenseField | undefined {
  return code && Object.prototype.hasOwnProperty.call(FIELD_BY_CODE, code)
    ? FIELD_BY_CODE[code]
    : undefined;
}

/**
 * Resolves the destination form field from a validation entry via code or wire field name.
 * @param entry - Structured validation entry containing code and wire field path.
 * @returns {OperationalExpenseField | undefined} Mapped form field, or undefined if unmapped.
 */
function fieldForEntry(entry: {
  field?: string;
  code?: string;
}): OperationalExpenseField | undefined {
  return (
    fieldForCode(entry.code) ??
    (entry.field && Object.prototype.hasOwnProperty.call(FIELD_BY_WIRE, entry.field)
      ? FIELD_BY_WIRE[entry.field]
      : undefined)
  );
}

/**
 * Recognizes cancellation without exposing internal error messages.
 * @param err - Unknown error or nested HTTP error payload.
 * @returns {boolean} Whether the request belongs to a discarded attempt or session.
 */
function isDiscarded(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err.name === 'SessionDiscardedError' || err.name === 'AttemptCancelledError')
  );
}

/**
 * Routes structured validation entries or 400 error codes to controls or the form banner.
 * @param entries - Structured API validation entries.
 * @param errorCode - Overall error code.
 * @param traceId - Diagnostic identifier, if supplied.
 * @returns {ParsedOperationalExpenseError} Sanitized validation keys with preserved metadata.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedOperationalExpenseError {
  const fieldErrors: Partial<Record<OperationalExpenseField | 'reason', string[]>> = {};
  const formErrors: string[] = [];

  for (const entry of entries) {
    const key = messageFor(entry.code) ?? 'Invalid value.';
    const field = entry.field === 'reason' ? 'reason' : fieldForEntry(entry);
    if (field) {
      (fieldErrors[field] ??= []).push(key);
    } else {
      formErrors.push(key);
    }
  }

  if (entries.length === 0) {
    const key = messageFor(errorCode) ?? 'Invalid value.';
    const field = fieldForCode(errorCode);
    if (field) {
      (fieldErrors[field] ??= []).push(key);
    } else {
      formErrors.push(key);
    }
  }

  return {
    kind: 'validation',
    status: 400,
    errorCode,
    traceId,
    fieldErrors,
    formErrors,
  };
}

/**
 * Classifies HTTP failures and domain conflicts into operational expense error structures.
 * @param status - HTTP status code.
 * @param errorCode - Domain wire code.
 * @param traceId - Diagnostic identifier.
 * @returns {ParsedOperationalExpenseError} Contextual errors containing only translation keys.
 */
function parseHttp(
  status: number,
  errorCode?: string,
  traceId?: string,
): ParsedOperationalExpenseError {
  if (status === 400) {
    return parseValidation([], errorCode, traceId);
  }

  if (errorCode === 'OperationalExpense.RelatedCareTaskCancelled') {
    const message =
      messageFor(errorCode) ??
      'The selected task was cancelled, so the expense cannot be linked to it. Select another task.';
    return {
      kind: 'taskCancelled',
      status,
      errorCode,
      traceId,
      target: 'CareTask',
      fieldErrors: { target: [message] },
      formErrors: [],
    };
  }

  if (errorCode && Object.prototype.hasOwnProperty.call(TARGET_BY_NOT_FOUND_CODE, errorCode)) {
    const target = TARGET_BY_NOT_FOUND_CODE[errorCode];
    const message = messageFor(errorCode) ?? 'The selected item no longer exists.';
    return {
      kind: 'targetNotFound',
      status,
      errorCode,
      traceId,
      target,
      fieldErrors: { target: [message] },
      formErrors: [],
    };
  }

  let kind: OperationalExpenseErrorKind = 'unknown';
  if (errorCode === 'MemberOrchard.NotFound') {
    kind = 'orchardNotFound';
  } else if (errorCode === 'OperationalExpense.NotFound') {
    kind = 'expenseNotFound';
  } else if (status === 403) {
    kind = 'forbidden';
  } else if (status === 0 || status >= 500) {
    kind = 'network';
  }

  const key = messageFor(errorCode);
  return {
    kind,
    status,
    errorCode,
    traceId,
    fieldErrors: {},
    formErrors: key ? [key] : [],
  };
}

/**
 * Normalizes interceptor errors and raw HTTP failures into safe, sanitized error representations.
 * @param err - Unknown failure from a generated API invocation.
 * @returns {ParsedOperationalExpenseError} Classified error and safe English-text i18n keys.
 */
export function parseOperationalExpenseError(err: unknown): ParsedOperationalExpenseError {
  if (isDiscarded(err) || (err instanceof HttpErrorResponse && isDiscarded(err.error))) {
    return { kind: 'discarded', status: -1, fieldErrors: {}, formErrors: [] };
  }
  if (err instanceof ValidationErrors) {
    return parseValidation(err.validationErrors, err.errorCode, err.traceId);
  }
  if (err instanceof HandledHttpError) {
    return parseHttp(
      err.status,
      err.errorCode ?? err.problem?.errorCode,
      err.traceId ?? err.problem?.traceId,
    );
  }
  if (!(err instanceof HttpErrorResponse) && isProblemDetails(err)) {
    return parseValidation(extractValidationErrors(err), err.errorCode, err.traceId);
  }
  if (err instanceof HttpErrorResponse) {
    const problem = extractProblemDetails(err);
    return err.status === 400
      ? parseValidation(extractValidationErrors(problem), problem?.errorCode, problem?.traceId)
      : parseHttp(err.status, problem?.errorCode, problem?.traceId);
  }
  return { kind: 'unknown', status: 0, fieldErrors: {}, formErrors: [] };
}
