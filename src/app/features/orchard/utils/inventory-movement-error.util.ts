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
  MovementField,
  MovementHistoryErrorKind,
  ParsedMovementHistoryError,
} from '../models/inventory-movement.model';

/**
 * English-text i18n keys for movement history error codes according to UC-073 backend specifications.
 */
export const MOVEMENT_HISTORY_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'InventoryItem.FromDate.OutOfRange': 'The start date must be between 01/01/2000 and 31/12/2100.',
  'InventoryItem.ToDate.OutOfRange': 'The end date must be between 01/01/2000 and 31/12/2100.',
  'InventoryItem.ToDate.BeforeFromDate': 'The end date must be on or after the start date.',
  'Common.PageNumber.OutOfRange': 'The page or page size is invalid.',
  'Common.PageSize.OutOfRange': 'The page or page size is invalid.',
};

/**
 * Looks up wire error codes in known movement history error messages.
 * @param code - Backend error code, if present.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(MOVEMENT_HISTORY_ERROR_MESSAGES, code)
    ? MOVEMENT_HISTORY_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Checks whether a validation field belongs to movement history date filters.
 * @param field - Field name from backend validation error.
 * @returns {boolean} True if the field is fromDate or toDate.
 */
function isMovementField(field: string | undefined): field is MovementField {
  return field === 'fromDate' || field === 'toDate';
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
 * Routes validation errors to date controls or the form-level error message.
 * @param entries - Validation errors from ProblemDetails.
 * @param errorCode - Overall wire error code.
 * @param traceId - Diagnostic trace ID.
 * @returns {ParsedMovementHistoryError} Parsed validation error.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedMovementHistoryError {
  const fieldErrors: Partial<Record<MovementField, string>> = {};
  let formError: string | null = null;
  for (const entry of entries) {
    const key = messageFor(entry.code) ?? 'Invalid value.';
    if (isMovementField(entry.field)) {
      if (!fieldErrors[entry.field]) {
        fieldErrors[entry.field] = key;
      }
    } else {
      formError ??= key;
    }
  }
  if (entries.length === 0) {
    formError = messageFor(errorCode) ?? 'Invalid value.';
  }
  return {
    kind: 'validation',
    status: 400,
    errorCode,
    traceId,
    fieldErrors,
    formError,
  };
}

/**
 * Classifies domain and HTTP errors for movement history queries.
 * @param status - HTTP response status.
 * @param errorCode - Domain wire error code.
 * @param traceId - Diagnostic trace ID.
 * @returns {ParsedMovementHistoryError} Parsed HTTP error.
 */
function parseHttp(
  status: number,
  errorCode?: string,
  traceId?: string,
): ParsedMovementHistoryError {
  if (status === 400) {
    return parseValidation([], errorCode, traceId);
  }
  let kind: MovementHistoryErrorKind = 'unknown';
  if (errorCode === 'MemberOrchard.NotFound') {
    kind = 'orchardNotFound';
  } else if (errorCode === 'InventoryItem.NotFound' || status === 404) {
    kind = 'notFound';
  } else if (status === 403) {
    kind = 'forbidden';
  } else if (status === 0 || status >= 500) {
    kind = 'network';
  }
  return {
    kind,
    status,
    errorCode,
    traceId,
    fieldErrors: {},
    formError: messageFor(errorCode) ?? null,
  };
}

/**
 * Normalizes API errors into structured movement history errors.
 * @param err - Unknown error caught from API invocation.
 * @returns {ParsedMovementHistoryError} Parsed movement history error.
 */
export function parseMovementHistoryError(err: unknown): ParsedMovementHistoryError {
  if (isDiscarded(err) || (err instanceof HttpErrorResponse && isDiscarded(err.error))) {
    return { kind: 'discarded', status: -1, fieldErrors: {}, formError: null };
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
  return { kind: 'unknown', status: 0, fieldErrors: {}, formError: null };
}
