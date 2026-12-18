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
  LaborCostErrorKind,
  LaborCostField,
  ParsedLaborCostError,
} from '@core/labor-costs/models/labor-cost.model';

export const LABOR_COST_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'CareTask.TotalLaborCost.Required': 'Total labor cost is required.',
  'CareTask.TotalLaborCost.OutOfRange':
    'Total labor cost must be 0 or more with at most 2 decimal places.',
  'CareTask.InvalidLaborCost': 'Total labor cost must be 0 or more with at most 2 decimal places.',
  'CareTask.LaborCostNote.TooLong': 'Note must not exceed 500 characters.',
  'CareTask.CorrectionReason.TooLong': 'The reason must not exceed 500 characters.',
  'CareTask.LaborCostCorrectionReasonRequired': 'Enter a reason for changing the recorded cost.',
  'CareTask.LaborCostUnchanged': 'The amount and note have not changed.',
  'CareTask.LaborCostNotAllowed':
    'This task is not completed or verified, so its labor cost cannot be recorded.',
  'Common.ConcurrencyConflict':
    'The labor cost was just changed. Check the latest figures, then save again.',
  'CareTask.NotFound': 'The task no longer exists.',
  'MemberOrchard.NotFound': 'Orchard not found.',
  'CareTask.RowVersion.Required': 'The task version is missing or invalid. Reload and try again.',
  'CareTask.RowVersion.InvalidFormat':
    'The task version is missing or invalid. Reload and try again.',
  'CareTask.RowVersion.Invalid': 'The task version is missing or invalid. Reload and try again.',
  'CareTask.FromDate.OutOfRange': 'The start date must be between 01/01/2000 and 31/12/2100.',
  'CareTask.ToDate.OutOfRange': 'The end date must be between 01/01/2000 and 31/12/2100.',
  'CareTask.FromDate.GreaterThanToDate': 'The end date must be on or after the start date.',
  'CareTask.Status.InvalidValue': 'The selected status is invalid.',
  'Common.PageNumber.OutOfRange': 'The page or page size is invalid.',
  'Common.PageSize.OutOfRange': 'The page or page size is invalid.',
};

const FIELD_BY_CODE: Readonly<Record<string, LaborCostField>> = {
  'CareTask.TotalLaborCost.Required': 'totalLaborCost',
  'CareTask.TotalLaborCost.OutOfRange': 'totalLaborCost',
  'CareTask.InvalidLaborCost': 'totalLaborCost',
  'CareTask.LaborCostNote.TooLong': 'laborCostNote',
  'CareTask.CorrectionReason.TooLong': 'correctionReason',
  'CareTask.LaborCostCorrectionReasonRequired': 'correctionReason',
};

/**
 * Looks up only explicit wire codes, including protection against inherited object properties.
 * @param code - Backend wire code, if present.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(LABOR_COST_ERROR_MESSAGES, code)
    ? LABOR_COST_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Looks up the form field mapped to an error code when no structured validation entries are present.
 * @param code - Backend error code, if present.
 * @returns {LaborCostField | undefined} Associated form field, or undefined if the error is form-level.
 */
function fieldForCode(code: string | undefined): LaborCostField | undefined {
  return code && Object.prototype.hasOwnProperty.call(FIELD_BY_CODE, code)
    ? FIELD_BY_CODE[code]
    : undefined;
}

/**
 * Identifies fields backed by editable labor cost controls.
 * @param field - Backend validation field path.
 * @returns {boolean} Whether the field is a supported form control.
 */
function isLaborCostField(field: string | undefined): field is LaborCostField {
  return field === 'totalLaborCost' || field === 'laborCostNote' || field === 'correctionReason';
}

/**
 * Recognizes cancellation without exposing the error message.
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
 * @returns {ParsedLaborCostError} Sanitized validation keys with preserved metadata.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedLaborCostError {
  const fieldErrors: Partial<Record<LaborCostField, string[]>> = {};
  const formErrors: string[] = [];

  for (const entry of entries) {
    const key = messageFor(entry.code) ?? 'Invalid value.';
    if (isLaborCostField(entry.field)) {
      (fieldErrors[entry.field] ??= []).push(key);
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
 * Classifies domain conflicts and HTTP failures already notified by the interceptor.
 * @param status - HTTP status code.
 * @param errorCode - Domain wire code.
 * @param traceId - Diagnostic identifier.
 * @returns {ParsedLaborCostError} Contextual errors containing only translation keys.
 */
function parseHttp(status: number, errorCode?: string, traceId?: string): ParsedLaborCostError {
  if (status === 400) {
    if (errorCode === 'CareTask.LaborCostUnchanged') {
      const message = messageFor(errorCode) ?? 'The amount and note have not changed.';
      return {
        kind: 'unchanged',
        status: 400,
        errorCode,
        traceId,
        fieldErrors: {},
        formErrors: [message],
      };
    }
    return parseValidation([], errorCode, traceId);
  }

  let kind: LaborCostErrorKind = 'unknown';
  if (errorCode === 'CareTask.LaborCostNotAllowed') {
    kind = 'notAllowed';
  } else if (errorCode === 'Common.ConcurrencyConflict') {
    kind = 'conflict';
  } else if (errorCode === 'MemberOrchard.NotFound') {
    kind = 'orchardNotFound';
  } else if (errorCode === 'CareTask.NotFound' || status === 404) {
    kind = 'notFound';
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
 * Normalizes interceptor errors and raw HTTP failures without displaying backend text.
 * @param err - Unknown failure from a generated API invocation.
 * @returns {ParsedLaborCostError} Classified error and safe English-text i18n keys.
 */
export function parseLaborCostError(err: unknown): ParsedLaborCostError {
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
    if (err.status === 400 && problem?.errorCode === 'CareTask.LaborCostUnchanged') {
      return parseHttp(400, problem.errorCode, problem.traceId);
    }
    return err.status === 400
      ? parseValidation(extractValidationErrors(problem), problem?.errorCode, problem?.traceId)
      : parseHttp(err.status, problem?.errorCode, problem?.traceId);
  }
  return { kind: 'unknown', status: 0, fieldErrors: {}, formErrors: [] };
}
