import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import {
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { CostSummaryErrorKind, ParsedCostSummaryError } from '../models/cost-summary.model';

/** English-text i18n keys for cost summary backend error codes. */
export const COST_SUMMARY_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'OperationalCostSummary.FromDate.Required': 'The start date is required.',
  'OperationalCostSummary.ToDate.Required': 'The end date is required.',
  'OperationalCostSummary.FromDate.OutOfRange':
    'The start date must be between 01/01/2000 and 31/12/2100.',
  'OperationalCostSummary.ToDate.OutOfRange':
    'The end date must be between 01/01/2000 and 31/12/2100.',
  'OperationalCostSummary.ToDate.BeforeFromDate':
    'The end date must be on or after the start date.',
  'OperationalCostSummary.Scope.Required': 'The selected view is invalid. Reload and try again.',
  'OperationalCostSummary.Scope.InvalidValue':
    'The selected view is invalid. Reload and try again.',
  'OperationalCostSummary.TargetId.InvalidValue': 'The selected item is invalid. Select it again.',
  'OperationalCostSummary.OrchardId.Required': 'The request is invalid. Reload and try again.',
  'Common.InvalidInputType': 'The request is invalid. Reload and try again.',
  'Common.PageNumber.OutOfRange': 'The page or page size is invalid.',
  'Common.PageSize.OutOfRange': 'The page or page size is invalid.',
  'CareTask.NotFound': 'The selected task no longer exists. Select another one.',
  'Zone.NotFound': 'The selected zone no longer exists. Select another one.',
  'CropSeason.NotFound': 'The selected crop season no longer exists. Select another one.',
  'MemberOrchard.NotFound': 'Orchard not found.',
};

const DATE_RANGE_CODES: ReadonlySet<string> = new Set([
  'OperationalCostSummary.FromDate.Required',
  'OperationalCostSummary.ToDate.Required',
  'OperationalCostSummary.FromDate.OutOfRange',
  'OperationalCostSummary.ToDate.OutOfRange',
  'OperationalCostSummary.ToDate.BeforeFromDate',
]);
const DATE_RANGE_WIRE_FIELDS: ReadonlySet<string> = new Set(['fromDate', 'toDate']);
const TARGET_NOT_FOUND_CODES: ReadonlySet<string> = new Set([
  'CareTask.NotFound',
  'Zone.NotFound',
  'CropSeason.NotFound',
]);

/**
 * Looks up a known error code without reading inherited properties.
 * @param code - Backend error code, if present.
 * @returns {string | undefined} English-text i18n key when known.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(COST_SUMMARY_ERROR_MESSAGES, code)
    ? COST_SUMMARY_ERROR_MESSAGES[code]
    : undefined;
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
 * Identifies date filter validation by code or wire field.
 * @param entry - Structured validation entry.
 * @returns {boolean} Whether the entry applies to the date range.
 */
function isDateRangeEntry(entry: { field?: string; code?: string }): boolean {
  return (
    (entry.code !== undefined && DATE_RANGE_CODES.has(entry.code)) ||
    (entry.field !== undefined && DATE_RANGE_WIRE_FIELDS.has(entry.field))
  );
}

/**
 * Classifies validation entries while preserving diagnostic metadata.
 * @param entries - Structured validation entries.
 * @param errorCode - Overall backend error code.
 * @param traceId - Diagnostic identifier.
 * @returns {ParsedCostSummaryError} Safe validation classification and message.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedCostSummaryError {
  const dateEntry = entries.find(isDateRangeEntry);
  const kind =
    dateEntry ||
    (entries.length === 0 && errorCode !== undefined && DATE_RANGE_CODES.has(errorCode))
      ? 'dateRange'
      : 'unknown';
  const code = dateEntry ? dateEntry.code : entries.length > 0 ? entries[0]?.code : errorCode;
  return { kind, status: 400, errorCode, traceId, message: messageFor(code) ?? 'Invalid value.' };
}

/**
 * Classifies an HTTP status and domain error code.
 * @param status - HTTP status code.
 * @param errorCode - Backend domain code, if supplied.
 * @param traceId - Diagnostic identifier, if supplied.
 * @returns {ParsedCostSummaryError} Safe classification and message.
 */
function parseHttp(status: number, errorCode?: string, traceId?: string): ParsedCostSummaryError {
  if (status === 400) return parseValidation([], errorCode, traceId);
  let kind: CostSummaryErrorKind = 'unknown';
  if (errorCode !== undefined && TARGET_NOT_FOUND_CODES.has(errorCode)) kind = 'targetNotFound';
  else if (errorCode === 'MemberOrchard.NotFound') kind = 'orchardNotFound';
  else if (status === 403) kind = 'forbidden';
  else if (status === 0 || status >= 500) kind = 'network';
  return { kind, status, errorCode, traceId, message: messageFor(errorCode) ?? null };
}

/**
 * Normalizes validation, handled HTTP, and raw request errors.
 * @param err - Unknown failure from a generated API invocation.
 * @returns {ParsedCostSummaryError} Classified error with safe i18n message and metadata.
 */
export function parseCostSummaryError(err: unknown): ParsedCostSummaryError {
  if (isDiscarded(err) || (err instanceof HttpErrorResponse && isDiscarded(err.error)))
    return { kind: 'discarded', status: -1, message: null };
  if (err instanceof ValidationErrors)
    return parseValidation(err.validationErrors, err.errorCode, err.traceId);
  if (err instanceof HandledHttpError)
    return parseHttp(
      err.status,
      err.errorCode ?? err.problem?.errorCode,
      err.traceId ?? err.problem?.traceId,
    );
  if (!(err instanceof HttpErrorResponse) && isProblemDetails(err))
    return parseValidation(extractValidationErrors(err), err.errorCode, err.traceId);
  if (err instanceof HttpErrorResponse) {
    const problem = extractProblemDetails(err);
    return err.status === 400
      ? parseValidation(extractValidationErrors(problem), problem?.errorCode, problem?.traceId)
      : parseHttp(err.status, problem?.errorCode, problem?.traceId);
  }
  return { kind: 'unknown', status: 0, message: null };
}
