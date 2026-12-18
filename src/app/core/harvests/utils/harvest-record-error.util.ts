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
  HarvestErrorParseOptions,
  HarvestRecordErrorKind,
  HarvestRecordField,
  ParsedHarvestRecordError,
} from '../models/harvest-record.model';

/** Reason requirement message for closed crop seasons (MSG-64). */
export const HARVEST_RECORD_MSG64 =
  'A reason is required when correcting data of a closed crop season.';

/** Template message shown when allocated harvest quantities exceed total recorded mass. */
export const HARVEST_RECORD_BALANCE_EXCEEDED =
  'Graded and discarded quantities ({{allocated}} kg) exceed the total harvested quantity ({{total}} kg).';

/** Complete mapping of backend and validation error codes to English translation keys. */
export const HARVEST_RECORD_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'HarvestRecord.HarvestDate.Required': 'Choose the harvest date.',
  'HarvestRecord.HarvestDate.InFuture': 'The harvest date cannot be after today.',
  'HarvestRecord.HarvestDateBeforeSeasonStart':
    'The harvest date cannot be before the crop season start date.',
  'HarvestRecord.MeasurementUnitId.Required': 'Choose a unit.',
  'HarvestRecord.InvalidMassUnit': 'Choose kg, quintal or tonne.',
  'Unit.NotFound': 'This unit no longer exists. The unit list has been reloaded.',
  'HarvestRecord.MeasurementUnitInactive': 'This unit is no longer in use. Choose another unit.',
  'HarvestRecord.EnteredQuantity.Required': 'Enter the total harvested quantity.',
  'HarvestRecord.EnteredQuantityMustBePositive':
    'The total harvested quantity must be greater than 0.',
  'HarvestRecord.EnteredQuantityScaleExceeded': 'Use at most 4 decimal places.',
  'HarvestRecord.DiscardedQuantityScaleExceeded': 'Use at most 4 decimal places.',
  'HarvestRecord.EnteredQuantityExceedsAllowedRange': 'The total harvested quantity is too large.',
  'HarvestRecord.NormalizedQuantityOverflow': 'The total harvested quantity is too large.',
  'HarvestRecord.DiscardedQuantityMustBeNonNegative': 'The discarded quantity cannot be negative.',
  'HarvestRecord.DiscardedQuantityExceedsAllowedRange': 'The discarded quantity is too large.',
  'HarvestRecord.GradeQuantitiesQuantityKg.Required':
    'Quantity must be greater than 0; leave it blank if none.',
  'HarvestRecord.GradeQuantityMustBePositive':
    'Quantity must be greater than 0; leave it blank if none.',
  'HarvestRecord.GradeQuantityScaleExceeded': 'Grade quantities allow at most 4 decimal places.',
  'HarvestRecord.GradeQuantityExceedsAllowedRange': 'A grade quantity is too large.',
  'HarvestRecord.GradeQuantities.TooMany': 'At most 50 grade lines are allowed.',
  'HarvestRecord.GradeQuantitiesHarvestGradeId.Required':
    'The grade list is invalid. Reload and try again.',
  'HarvestRecord.GradeQuantitiesHarvestGradeId.Duplicate':
    'The grade list is invalid. Reload and try again.',
  'HarvestRecord.GradeVarietyMismatch':
    'The grade list has changed. It has been reloaded; please check again.',
  'HarvestRecord.RetiredGradeNotAllowedForNewSelection':
    'The grade list has changed. It has been reloaded; please check again.',
  'HarvestGrade.NotFound': 'The grade list has changed. It has been reloaded; please check again.',
  'HarvestRecord.ExceedsTotalHarvested':
    'Graded and discarded quantities exceed the total harvested quantity.',
  'HarvestRecord.AccumulationOverflow': 'The quantities are too large to add up.',
  'HarvestRecord.CorrectionReason.Required': 'Enter the correction reason.',
  'HarvestRecord.CorrectionReason.TooLong': 'The correction reason must not exceed 500 characters.',
  'HarvestRecord.RowVersion.Required': 'The request is invalid. Reload and try again.',
  'HarvestRecord.RowVersion.InvalidFormat': 'The request is invalid. Reload and try again.',
  'HarvestRecord.Id.Required': 'The request is invalid. Reload and try again.',
  'HarvestRecord.CropSeasonId.Required': 'The request is invalid. Reload and try again.',
  'Common.PageNumber.OutOfRange': 'The page or page size is invalid.',
  'Common.PageSize.OutOfRange': 'The page or page size is invalid.',
  'HarvestRecord.SeasonClosed':
    'The crop season is closed, so new harvests cannot be recorded. You can still correct recorded harvests.',
  'CropSeason.NotFound': 'The crop season no longer exists or does not belong to your orchard.',
  'HarvestRecord.NotFound': 'This harvest record no longer exists.',
  'Common.ConcurrencyConflict':
    'This harvest record was changed elsewhere. The latest figures have been loaded and your draft is kept. Check and save again.',
};

const FIELD_BY_CODE: Readonly<Record<string, HarvestRecordField>> = {
  'HarvestRecord.HarvestDate.Required': 'harvestDate',
  'HarvestRecord.HarvestDate.InFuture': 'harvestDate',
  'HarvestRecord.HarvestDateBeforeSeasonStart': 'harvestDate',
  'HarvestRecord.MeasurementUnitId.Required': 'measurementUnitId',
  'HarvestRecord.InvalidMassUnit': 'measurementUnitId',
  'Unit.NotFound': 'measurementUnitId',
  'HarvestRecord.MeasurementUnitInactive': 'measurementUnitId',
  'HarvestRecord.EnteredQuantity.Required': 'enteredQuantity',
  'HarvestRecord.EnteredQuantityMustBePositive': 'enteredQuantity',
  'HarvestRecord.EnteredQuantityScaleExceeded': 'enteredQuantity',
  'HarvestRecord.EnteredQuantityExceedsAllowedRange': 'enteredQuantity',
  'HarvestRecord.NormalizedQuantityOverflow': 'enteredQuantity',
  'HarvestRecord.DiscardedQuantityMustBeNonNegative': 'estimatedDiscardedQuantityKg',
  'HarvestRecord.DiscardedQuantityScaleExceeded': 'estimatedDiscardedQuantityKg',
  'HarvestRecord.DiscardedQuantityExceedsAllowedRange': 'estimatedDiscardedQuantityKg',
  'HarvestRecord.CorrectionReason.Required': 'correctionReason',
  'HarvestRecord.CorrectionReason.TooLong': 'correctionReason',
};

const FIELD_BY_WIRE: Readonly<Record<string, HarvestRecordField>> = {
  harvestDate: 'harvestDate',
  measurementUnitId: 'measurementUnitId',
  enteredQuantity: 'enteredQuantity',
  estimatedDiscardedQuantityKg: 'estimatedDiscardedQuantityKg',
  correctionReason: 'correctionReason',
};

const GRADES_CODES: ReadonlySet<string> = new Set([
  'HarvestRecord.GradeQuantityMustBePositive',
  'HarvestRecord.GradeQuantityScaleExceeded',
  'HarvestRecord.GradeQuantityExceedsAllowedRange',
  'HarvestRecord.GradeQuantities.TooMany',
  'HarvestRecord.GradeQuantitiesHarvestGradeId.Required',
  'HarvestRecord.GradeQuantitiesHarvestGradeId.Duplicate',
  'HarvestRecord.GradeVarietyMismatch',
  'HarvestRecord.RetiredGradeNotAllowedForNewSelection',
  'HarvestGrade.NotFound',
]);

const GRADES_CHANGED_CODES: ReadonlySet<string> = new Set([
  'HarvestRecord.GradeVarietyMismatch',
  'HarvestRecord.RetiredGradeNotAllowedForNewSelection',
  'HarvestGrade.NotFound',
]);

const BALANCE_CODES: ReadonlySet<string> = new Set([
  'HarvestRecord.ExceedsTotalHarvested',
  'HarvestRecord.AccumulationOverflow',
]);

const KIND_BY_CODE: Readonly<Record<string, HarvestRecordErrorKind>> = {
  'HarvestRecord.SeasonClosed': 'seasonClosed',
  'CropSeason.NotFound': 'seasonNotFound',
  'HarvestRecord.NotFound': 'recordNotFound',
  'Common.ConcurrencyConflict': 'concurrency',
  'HarvestRecord.MeasurementUnitInactive': 'unitInactive',
  'Unit.NotFound': 'unitNotFound',
  'HarvestGrade.NotFound': 'gradesChanged',
};

const GRADE_LINE_REGEX = /^gradeQuantities\[(\d+)\]\.quantityKg$/;

interface ErrorBuckets {
  readonly fieldErrors: Partial<Record<HarvestRecordField, string[]>>;
  readonly gradeLineErrors: Record<string, string[]>;
  readonly gradesErrors: string[];
  readonly balanceErrors: string[];
  readonly formErrors: string[];
}

/**
 * Looks up only explicit wire codes, with MSG-64 substitution for closed seasons.
 * @param code - Backend error code, if present.
 * @param options - Context options for error parsing.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(
  code: string | undefined,
  options: HarvestErrorParseOptions = {},
): string | undefined {
  if (!code) {
    return undefined;
  }
  if (code === 'HarvestRecord.CorrectionReason.Required' && options.seasonClosed === true) {
    return HARVEST_RECORD_MSG64;
  }
  return Object.prototype.hasOwnProperty.call(HARVEST_RECORD_ERROR_MESSAGES, code)
    ? HARVEST_RECORD_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Looks up the form control mapped to an error code.
 * @param code - Backend error code, if present.
 * @returns {HarvestRecordField | undefined} Associated form field, or undefined if unmapped.
 */
function fieldForCode(code: string | undefined): HarvestRecordField | undefined {
  return code && Object.prototype.hasOwnProperty.call(FIELD_BY_CODE, code)
    ? FIELD_BY_CODE[code]
    : undefined;
}

/**
 * Resolves the destination form field from a validation entry via code or wire field name.
 * @param entry - Structured validation entry containing code and wire field path.
 * @returns {HarvestRecordField | undefined} Mapped form field, or undefined if unmapped.
 */
function fieldForEntry(entry: { field?: string; code?: string }): HarvestRecordField | undefined {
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
 * Places an error message into the appropriate bucket based on code, wire path, and context.
 * @param code - Error code, if present.
 * @param key - Localized message key to insert.
 * @param field - Wire field name or path, if present.
 * @param buckets - Destination error collection containers.
 * @param options - Error parsing options providing grade mapping context.
 */
function place(
  code: string | undefined,
  key: string,
  field: string | undefined,
  buckets: ErrorBuckets,
  options: HarvestErrorParseOptions,
): void {
  if (field) {
    const match = GRADE_LINE_REGEX.exec(field);
    if (match && match[1]) {
      const idx = Number.parseInt(match[1], 10);
      const gradeId = options.sentGradeIds?.[idx];
      if (gradeId) {
        (buckets.gradeLineErrors[gradeId] ??= []).push(key);
        return;
      }
    }
  }

  const targetField = fieldForEntry({ field, code });
  if (targetField) {
    (buckets.fieldErrors[targetField] ??= []).push(key);
    return;
  }

  if ((code && GRADES_CODES.has(code)) || (field && field.startsWith('gradeQuantities'))) {
    buckets.gradesErrors.push(key);
    return;
  }

  if (code && BALANCE_CODES.has(code)) {
    buckets.balanceErrors.push(key);
    return;
  }

  buckets.formErrors.push(key);
}

/**
 * Routes structured validation entries or 400 error codes to controls or appropriate buckets.
 * @param entries - Structured API validation entries.
 * @param errorCode - Overall error code.
 * @param traceId - Diagnostic identifier, if supplied.
 * @param options - Context options for error parsing.
 * @returns {ParsedHarvestRecordError} Sanitized validation keys with preserved metadata.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
  options: HarvestErrorParseOptions = {},
): ParsedHarvestRecordError {
  const buckets: ErrorBuckets = {
    fieldErrors: {},
    gradeLineErrors: {},
    gradesErrors: [],
    balanceErrors: [],
    formErrors: [],
  };

  for (const entry of entries) {
    const key = messageFor(entry.code, options) ?? 'Invalid value.';
    place(entry.code, key, entry.field, buckets, options);
  }

  if (entries.length === 0) {
    const key = messageFor(errorCode, options) ?? 'Invalid value.';
    place(errorCode, key, undefined, buckets, options);
  }

  const hasGradesChanged =
    (errorCode && GRADES_CHANGED_CODES.has(errorCode)) ||
    entries.some((e) => e.code && GRADES_CHANGED_CODES.has(e.code));
  const kind: HarvestRecordErrorKind = hasGradesChanged ? 'gradesChanged' : 'validation';

  return {
    kind,
    status: 400,
    errorCode,
    traceId,
    fieldErrors: buckets.fieldErrors,
    gradeLineErrors: buckets.gradeLineErrors,
    gradesErrors: buckets.gradesErrors,
    balanceErrors: buckets.balanceErrors,
    formErrors: buckets.formErrors,
  };
}

/**
 * Classifies HTTP failures and domain conflicts into harvest record error structures.
 * @param status - HTTP status code.
 * @param errorCode - Domain wire code.
 * @param traceId - Diagnostic identifier.
 * @param options - Context options for error parsing.
 * @returns {ParsedHarvestRecordError} Contextual errors containing only translation keys.
 */
function parseHttp(
  status: number,
  errorCode?: string,
  traceId?: string,
  options: HarvestErrorParseOptions = {},
): ParsedHarvestRecordError {
  if (status === 400) {
    return parseValidation([], errorCode, traceId, options);
  }

  if (errorCode && Object.prototype.hasOwnProperty.call(KIND_BY_CODE, errorCode)) {
    const kind = KIND_BY_CODE[errorCode];
    const buckets: ErrorBuckets = {
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };
    const key = messageFor(errorCode, options);
    if (key) {
      place(errorCode, key, undefined, buckets, options);
    }
    return {
      kind,
      status,
      errorCode,
      traceId,
      fieldErrors: buckets.fieldErrors,
      gradeLineErrors: buckets.gradeLineErrors,
      gradesErrors: buckets.gradesErrors,
      balanceErrors: buckets.balanceErrors,
      formErrors: buckets.formErrors,
    };
  }

  let kind: HarvestRecordErrorKind = 'unknown';
  if (status === 403) {
    kind = 'forbidden';
  } else if (status === 0 || status >= 500) {
    kind = 'network';
  }

  const key = messageFor(errorCode, options);
  return {
    kind,
    status,
    errorCode,
    traceId,
    fieldErrors: {},
    gradeLineErrors: {},
    gradesErrors: [],
    balanceErrors: [],
    formErrors: key ? [key] : [],
  };
}

/**
 * Normalizes interceptor errors and raw HTTP failures into safe, sanitized harvest record error representations.
 * @param err - Unknown failure from a generated API invocation.
 * @param options - Parsing options including season status and sent grade identifiers.
 * @returns {ParsedHarvestRecordError} Classified error and safe English-text i18n keys.
 */
export function parseHarvestRecordError(
  err: unknown,
  options: HarvestErrorParseOptions = {},
): ParsedHarvestRecordError {
  if (isDiscarded(err) || (err instanceof HttpErrorResponse && isDiscarded(err.error))) {
    return {
      kind: 'discarded',
      status: -1,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    };
  }
  if (err instanceof ValidationErrors) {
    return parseValidation(err.validationErrors, err.errorCode, err.traceId, options);
  }
  if (err instanceof HandledHttpError) {
    return parseHttp(
      err.status,
      err.errorCode ?? err.problem?.errorCode,
      err.traceId ?? err.problem?.traceId,
      options,
    );
  }
  if (!(err instanceof HttpErrorResponse) && isProblemDetails(err)) {
    return parseValidation(extractValidationErrors(err), err.errorCode, err.traceId, options);
  }
  if (err instanceof HttpErrorResponse) {
    const problem = extractProblemDetails(err);
    return err.status === 400
      ? parseValidation(
          extractValidationErrors(problem),
          problem?.errorCode,
          problem?.traceId,
          options,
        )
      : parseHttp(err.status, problem?.errorCode, problem?.traceId, options);
  }
  return {
    kind: 'unknown',
    status: 0,
    fieldErrors: {},
    gradeLineErrors: {},
    gradesErrors: [],
    balanceErrors: [],
    formErrors: [],
  };
}
