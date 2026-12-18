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
  HarvestGradeErrorKind,
  HarvestGradeField,
  ParsedHarvestGradeError,
} from '../models/harvest-grade.model';

export const HARVEST_GRADE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'HarvestGrade.GradeName.Required': 'Enter the grade name.',
  'HarvestGrade.GradeName.TooLong': 'Grade name must not exceed 50 characters.',
  'HarvestGrade.DuplicateName':
    'This grade name already exists for the variety (including retired grades).',
  'HarvestGrade.GradeOrder.Required': 'Enter the grade order.',
  'HarvestGrade.GradeOrder.OutOfRange': 'Grade order must be a whole number from 1 to 1000.',
  'HarvestGrade.Description.TooLong': 'Description must not exceed 500 characters.',
  'HarvestGrade.OrchardId.Required': 'The request is invalid. Reload and try again.',
  'HarvestGrade.VarietyId.Required': 'The request is invalid. Reload and try again.',
  'HarvestGrade.Id.Required': 'The request is invalid. Reload and try again.',
  'HarvestGrade.RowVersion.Required': 'The request is invalid. Reload and try again.',
  'HarvestGrade.RowVersion.InvalidFormat': 'The request is invalid. Reload and try again.',
  'HarvestGrade.Status.InvalidValue': 'The request is invalid. Reload and try again.',
  'Common.PageNumber.OutOfRange': 'The page or page size is invalid.',
  'Common.PageSize.OutOfRange': 'The page or page size is invalid.',
  'HarvestGrade.LimitExceeded':
    'This variety already has the maximum of 50 grades (including retired grades). Delete an unused grade to add a new one.',
  'Variety.Inactive': 'This variety is no longer in use, so new grades cannot be added.',
  'Variety.NotFound': 'The variety is no longer in the catalog. Choose another variety.',
  'HarvestGrade.NotFound': 'This grade no longer exists.',
  'HarvestGrade.AlreadyRetired': 'This grade was already retired.',
  'HarvestGrade.CannotDeleteReferenced':
    'This harvest grade has been used in harvest data and cannot be deleted. Please retire it instead.',
  'Common.ConcurrencyConflict':
    'This grade was changed elsewhere. The data has been reloaded; please try again.',
  'MemberOrchard.NotFound': 'Orchard not found.',
};

const FIELD_BY_CODE: Readonly<Record<string, HarvestGradeField>> = {
  'HarvestGrade.GradeName.Required': 'gradeName',
  'HarvestGrade.GradeName.TooLong': 'gradeName',
  'HarvestGrade.GradeOrder.Required': 'gradeOrder',
  'HarvestGrade.GradeOrder.OutOfRange': 'gradeOrder',
  'HarvestGrade.Description.TooLong': 'description',
};

const FIELD_BY_WIRE: Readonly<Record<string, HarvestGradeField>> = {
  gradeName: 'gradeName',
  gradeOrder: 'gradeOrder',
  description: 'description',
};

const KIND_BY_CODE: Readonly<Record<string, HarvestGradeErrorKind>> = {
  'HarvestGrade.LimitExceeded': 'limitExceeded',
  'Variety.Inactive': 'varietyInactive',
  'Variety.NotFound': 'varietyNotFound',
  'HarvestGrade.NotFound': 'gradeNotFound',
  'HarvestGrade.AlreadyRetired': 'alreadyRetired',
  'HarvestGrade.CannotDeleteReferenced': 'cannotDeleteReferenced',
  'Common.ConcurrencyConflict': 'concurrency',
  'MemberOrchard.NotFound': 'orchardNotFound',
};

/**
 * Looks up only explicit wire codes, protecting against inherited object properties.
 * @param code - Backend error code, if present.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(HARVEST_GRADE_ERROR_MESSAGES, code)
    ? HARVEST_GRADE_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Looks up the form control mapped to an error code when no structured validation entries are present.
 * @param code - Backend error code, if present.
 * @returns {HarvestGradeField | undefined} Associated form field, or undefined if the error is form-level.
 */
function fieldForCode(code: string | undefined): HarvestGradeField | undefined {
  return code && Object.prototype.hasOwnProperty.call(FIELD_BY_CODE, code)
    ? FIELD_BY_CODE[code]
    : undefined;
}

/**
 * Resolves the destination form field from a validation entry via code or wire field name.
 * @param entry - Structured validation entry containing code and wire field path.
 * @returns {HarvestGradeField | undefined} Mapped form field, or undefined if unmapped.
 */
function fieldForEntry(entry: { field?: string; code?: string }): HarvestGradeField | undefined {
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
 * @returns {ParsedHarvestGradeError} Sanitized validation keys with preserved metadata.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedHarvestGradeError {
  const fieldErrors: Partial<Record<HarvestGradeField, string[]>> = {};
  const formErrors: string[] = [];

  for (const entry of entries) {
    const key = messageFor(entry.code) ?? 'Invalid value.';
    const field = fieldForEntry(entry);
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
 * Classifies HTTP failures and domain conflicts into harvest grade error structures.
 * @param status - HTTP status code.
 * @param errorCode - Domain wire code.
 * @param traceId - Diagnostic identifier.
 * @returns {ParsedHarvestGradeError} Contextual errors containing only translation keys.
 */
function parseHttp(status: number, errorCode?: string, traceId?: string): ParsedHarvestGradeError {
  if (status === 400) {
    return parseValidation([], errorCode, traceId);
  }

  if (errorCode === 'HarvestGrade.DuplicateName') {
    const message =
      messageFor(errorCode) ??
      'This grade name already exists for the variety (including retired grades).';
    return {
      kind: 'duplicateName',
      status,
      errorCode,
      traceId,
      fieldErrors: { gradeName: [message] },
      formErrors: [],
    };
  }

  if (errorCode && Object.prototype.hasOwnProperty.call(KIND_BY_CODE, errorCode)) {
    const kind = KIND_BY_CODE[errorCode];
    const message = messageFor(errorCode);
    return {
      kind,
      status,
      errorCode,
      traceId,
      fieldErrors: {},
      formErrors: message ? [message] : [],
    };
  }

  let kind: HarvestGradeErrorKind = 'unknown';
  if (status === 403) {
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
 * @returns {ParsedHarvestGradeError} Classified error and safe English-text i18n keys.
 */
export function parseHarvestGradeError(err: unknown): ParsedHarvestGradeError {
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
