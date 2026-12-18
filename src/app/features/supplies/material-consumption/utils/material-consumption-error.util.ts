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
  MaterialConsumptionErrorKind,
  MaterialConsumptionFilterKey,
  ParsedMaterialConsumptionError,
} from '../models/material-consumption.model';

/** English-text i18n keys for material consumption backend error codes. */
export const MATERIAL_CONSUMPTION_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'MaterialConsumption.FromDate.OutOfRange':
    'The start date must be between 01/01/2000 and 31/12/2100.',
  'MaterialConsumption.ToDate.OutOfRange':
    'The end date must be between 01/01/2000 and 31/12/2100.',
  'MaterialConsumption.ToDate.BeforeFromDate': 'The end date must be on or after the start date.',
  'MaterialConsumption.CropSeasonId.InvalidValue': 'The selected item is invalid. Select it again.',
  'MaterialConsumption.ZoneId.InvalidValue': 'The selected item is invalid. Select it again.',
  'MaterialConsumption.InventoryItemId.InvalidValue':
    'The selected item is invalid. Select it again.',
  'MaterialConsumption.OrchardId.Required': 'The request is invalid. Reload and try again.',
  'Common.InvalidInputType': 'The request is invalid. Reload and try again.',
  'Common.PageNumber.OutOfRange': 'The page or page size is invalid.',
  'Common.PageSize.OutOfRange': 'The page or page size is invalid.',
  'InventoryItem.InvalidItemType':
    'The selected item is a tool and has no consumption. Select a consumable material.',
  'Zone.NotFound': 'The selected zone no longer exists. Select another one.',
  'CropSeason.NotFound': 'The selected crop season no longer exists. Select another one.',
  'InventoryItem.NotFound': 'The selected material no longer exists. Select another one.',
  'MemberOrchard.NotFound': 'Orchard not found.',
};

const DATE_RANGE_CODES: ReadonlySet<string> = new Set([
  'MaterialConsumption.FromDate.OutOfRange',
  'MaterialConsumption.ToDate.OutOfRange',
  'MaterialConsumption.ToDate.BeforeFromDate',
]);
const DATE_RANGE_WIRE_FIELDS: ReadonlySet<string> = new Set(['fromDate', 'toDate']);
const ITEM_IS_TOOL_CODE = 'InventoryItem.InvalidItemType';
const TARGET_BY_NOT_FOUND_CODE: Readonly<Record<string, MaterialConsumptionFilterKey>> = {
  'Zone.NotFound': 'zoneId',
  'CropSeason.NotFound': 'cropSeasonId',
  'InventoryItem.NotFound': 'inventoryItemId',
};

/**
 * Looks up an error message without accessing inherited properties.
 * @param code - Backend error code, if present.
 * @returns {string | undefined} English-text i18n key when known.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(MATERIAL_CONSUMPTION_ERROR_MESSAGES, code)
    ? MATERIAL_CONSUMPTION_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Recognizes discarded sessions and cancelled attempts.
 * @param err - Unknown error or nested HTTP payload.
 * @returns {boolean} Whether the attempt was discarded.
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
 * Identifies date validation by code or wire field.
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
 * Classifies validation entries and preserves diagnostic metadata.
 * @param entries - Structured validation entries.
 * @param errorCode - Overall backend error code.
 * @param traceId - Diagnostic identifier.
 * @returns {ParsedMaterialConsumptionError} Safe validation classification and message.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedMaterialConsumptionError {
  if (
    entries.some((entry) => entry.code === ITEM_IS_TOOL_CODE) ||
    (entries.length === 0 && errorCode === ITEM_IS_TOOL_CODE)
  )
    return {
      kind: 'itemIsTool',
      status: 400,
      errorCode,
      traceId,
      target: 'inventoryItemId',
      message: messageFor(ITEM_IS_TOOL_CODE) ?? null,
    };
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
 * @returns {ParsedMaterialConsumptionError} Safe classification and message.
 */
function parseHttp(
  status: number,
  errorCode?: string,
  traceId?: string,
): ParsedMaterialConsumptionError {
  if (status === 400) return parseValidation([], errorCode, traceId);
  let kind: MaterialConsumptionErrorKind = 'unknown';
  let target: MaterialConsumptionFilterKey | undefined;
  if (
    errorCode !== undefined &&
    Object.prototype.hasOwnProperty.call(TARGET_BY_NOT_FOUND_CODE, errorCode)
  ) {
    kind = 'filterTargetNotFound';
    target = TARGET_BY_NOT_FOUND_CODE[errorCode];
  } else if (errorCode === 'MemberOrchard.NotFound') kind = 'orchardNotFound';
  else if (status === 403) kind = 'forbidden';
  else if (status === 0 || status >= 500) kind = 'network';
  return {
    kind,
    status,
    errorCode,
    traceId,
    ...(target === undefined ? {} : { target }),
    message: messageFor(errorCode) ?? null,
  };
}

/**
 * Normalizes validation, handled HTTP, and raw request errors.
 * @param err - Unknown failure from a generated API invocation.
 * @returns {ParsedMaterialConsumptionError} Classified error with safe message and metadata.
 */
export function parseMaterialConsumptionError(err: unknown): ParsedMaterialConsumptionError {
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
