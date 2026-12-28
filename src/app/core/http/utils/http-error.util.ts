import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { isRecord } from '@shared/utils/type-guards.util';
import { TranslateService } from '@ngx-translate/core';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  INCOMPLETE_LIST_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  PASSWORD_CHANGE_REQUIRED_DETAIL_SENTINEL,
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
  UNKNOWN_ERROR_MESSAGE,
} from '../constants/http-error.constants';

/**
 * Checks whether an HTTP 403 ProblemDetails payload represents Backend's temporary-password access gate
 * (`Auth.Forbidden` with `"Password change is required before accessing other resources."`).
 *
 * @param problem - Parsed ProblemDetails or compatible error metadata.
 * @param status - Explicit HTTP status code override when available.
 * @returns {boolean} True when the error indicates the user must change their temporary password first.
 */
export function isPasswordChangeRequiredProblem(
  problem:
    { status?: number | null; errorCode?: string; detail?: string | null } | null | undefined,
  status?: number | null,
): boolean {
  if (!problem) {
    return false;
  }
  const effectiveStatus = status ?? problem.status;
  if (effectiveStatus !== undefined && effectiveStatus !== null && effectiveStatus !== 403) {
    return false;
  }
  if (problem.errorCode !== undefined && problem.errorCode !== 'Auth.Forbidden') {
    return false;
  }
  return problem.detail?.trim() === PASSWORD_CHANGE_REQUIRED_DETAIL_SENTINEL;
}

/**
 * Concrete error class representing field-level and form-level API validation failures (HTTP 400).
 * Encapsulates structured validationErrors from OpenAPI generated models and preserves RFC 9457 traceId.
 */
export class ValidationErrors extends Error {
  readonly validationErrors: NonNullable<ProblemDetails['validationErrors']>;
  readonly errors?: ProblemDetails['errors'];
  readonly traceId?: string;
  readonly errorCode?: string;
  readonly detail?: string | null;

  constructor(
    validationErrors: NonNullable<ProblemDetails['validationErrors']>,
    options?: {
      traceId?: string;
      errors?: ProblemDetails['errors'];
      errorCode?: string;
      detail?: string | null;
      message?: string;
    },
  ) {
    super(options?.message ?? 'Validation failed');
    this.name = 'ValidationErrors';
    this.validationErrors = validationErrors;
    this.errors = options?.errors;
    this.traceId = options?.traceId;
    this.errorCode = options?.errorCode;
    this.detail = options?.detail;
  }
}

/**
 * Raised when a list has more pages than the client reads, so showing it would silently hide rows.
 */
export class IncompleteListError extends Error {
  constructor() {
    super(INCOMPLETE_LIST_MESSAGE);
    this.name = 'IncompleteListError';
  }
}

/**
 * Concrete error class representing HTTP errors already handled and notified centrally via global toast.
 * Encapsulates status code, traceId, retryAfter cooldown duration, and errorCode.
 * Allows asynchronous operations to terminate as failed without triggering success callbacks or duplicate form banners.
 */
export class HandledHttpError extends Error {
  readonly status: number;
  readonly traceId?: string;
  readonly retryAfter?: number | null;
  readonly errorCode?: string;
  readonly problem?: ProblemDetails | null;

  constructor(options: {
    status: number;
    traceId?: string;
    retryAfter?: number | null;
    errorCode?: string;
    problem?: ProblemDetails | null;
    message?: string;
  }) {
    super(options.message ?? `HTTP error ${options.status} handled globally`);
    this.name = 'HandledHttpError';
    this.status = options.status;
    this.traceId = options.traceId;
    this.retryAfter = options.retryAfter;
    this.errorCode = options.errorCode;
    this.problem = options.problem;
  }
}

/**
 * Parses the HTTP Retry-After header value into an integer number of seconds.
 * Accepts non-negative integer strings within the range 0 to 300 seconds; returns null if missing, non-numeric, malformed, or outside this range.
 *
 * @param headerValue - The raw Retry-After header string, or null/undefined if absent.
 * @returns The parsed delay in seconds (0-300), or null if missing, invalid, or out of range.
 */
export function parseRetryAfterHeader(headerValue: string | null | undefined): number | null {
  if (!headerValue) {
    return null;
  }
  const trimmed = headerValue.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = parseInt(trimmed, 10);
  if (isNaN(parsed) || parsed < 0 || parsed > 300) {
    return null;
  }
  return parsed;
}

/**
 * Extracts and normalizes RFC 9457 ProblemDetails data from an unknown error or HttpErrorResponse.
 * Handles JSON parsing of string error payloads and structures validationErrors and field errors.
 *
 * @param error - The raw error object, HttpErrorResponse, or payload to inspect.
 * @returns The structured ProblemDetails object, or null if unparseable or absent.
 */
export function extractProblemDetails(error: unknown): ProblemDetails | null {
  if (!isRecord(error)) {
    return null;
  }

  let errorObj = error instanceof HttpErrorResponse ? error.error : error;
  if (typeof errorObj === 'string') {
    try {
      errorObj = JSON.parse(errorObj);
    } catch {
      return null;
    }
  }
  if (!isRecord(errorObj)) {
    return null;
  }

  const detail = typeof errorObj['detail'] === 'string' ? errorObj['detail'] : null;
  const errorCode = typeof errorObj['errorCode'] === 'string' ? errorObj['errorCode'] : undefined;
  const instance = typeof errorObj['instance'] === 'string' ? errorObj['instance'] : null;
  const status = typeof errorObj['status'] === 'number' ? errorObj['status'] : null;
  const title = typeof errorObj['title'] === 'string' ? errorObj['title'] : null;
  const traceId = typeof errorObj['traceId'] === 'string' ? errorObj['traceId'] : undefined;
  const type = typeof errorObj['type'] === 'string' ? errorObj['type'] : null;

  let validationErrors: { field?: string; code?: string; message?: string }[] | undefined;
  const rawValidationErrors = errorObj['validationErrors'];
  if (Array.isArray(rawValidationErrors)) {
    validationErrors = [];
    for (const item of rawValidationErrors) {
      if (isRecord(item)) {
        validationErrors.push({
          field: typeof item['field'] === 'string' ? item['field'] : undefined,
          code: typeof item['code'] === 'string' ? item['code'] : undefined,
          message: typeof item['message'] === 'string' ? item['message'] : undefined,
        });
      }
    }
  }

  let errors: Record<string, string[]> | undefined;
  const rawErrors = errorObj['errors'];
  if (isRecord(rawErrors)) {
    const entries: [string, string[]][] = [];
    for (const [key, val] of Object.entries(rawErrors)) {
      if (Array.isArray(val)) {
        const strList: string[] = [];
        for (const str of val) {
          if (typeof str === 'string') {
            strList.push(str);
          }
        }
        entries.push([key, strList]);
      }
    }
    errors = Object.fromEntries(entries);
  }

  if (
    errorCode !== undefined ||
    traceId !== undefined ||
    validationErrors !== undefined ||
    errors !== undefined ||
    title !== null ||
    detail !== null ||
    status !== null
  ) {
    const problem: ProblemDetails = {
      detail,
      errorCode,
      errors,
      instance,
      status,
      title,
      traceId,
      type,
      validationErrors,
    };
    return problem;
  }

  return null;
}

/**
 * Normalizes validation error entries from a ProblemDetails object into a flat list of field error objects.
 * Prefers structured validationErrors over legacy dictionary errors if both exist.
 *
 * @param problem - The ProblemDetails object containing validation failure information, or null.
 * @returns Array of normalized validation error objects.
 */
export function extractValidationErrors(
  problem: ProblemDetails | null,
): { field?: string; code?: string; message?: string }[] {
  if (!problem) {
    return [];
  }

  if (problem.validationErrors && problem.validationErrors.length > 0) {
    return problem.validationErrors;
  }

  if (problem.errors) {
    const list: { field?: string; code?: string; message?: string }[] = [];
    for (const [field, messages] of Object.entries(problem.errors)) {
      for (const message of messages) {
        list.push({ field, message });
      }
    }
    return list;
  }

  return [];
}

/**
 * Resolves a user-friendly localized error message for an HTTP error or ProblemDetails payload.
 * Follows a cascade: BACKEND_ERROR_MESSAGES[errorCode] -> HTTP_STATUS_MESSAGES[status] -> NETWORK_ERROR_MESSAGE -> UNKNOWN_ERROR_MESSAGE.
 *
 * @param problem - The extracted ProblemDetails object, if available.
 * @param status - The HTTP response status code, or null/undefined.
 * @param translate - The TranslateService instance for i18n lookup, or null/undefined.
 * @returns The localized error message string ready for user presentation.
 */
export function resolveErrorMessage(
  problem: ProblemDetails | null,
  status: number | null | undefined,
  translate: TranslateService | null | undefined,
): string {
  if (!translate) {
    return '';
  }

  let baseMessage: string | null = null;

  // 0. Distinguish temporary-password 403 gate before generic Auth.Forbidden lookup
  if (isPasswordChangeRequiredProblem(problem, status)) {
    baseMessage = translate.instant(PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY);
  }

  // 1. Try backend errorCode mapping
  if (!baseMessage && problem?.errorCode) {
    const englishKey = getBackendErrorMessageKey(problem.errorCode);
    if (englishKey) {
      baseMessage = translate.instant(englishKey);
    }
  }

  // 2. Fallback to HTTP status mapping
  if (!baseMessage && status !== null && status !== undefined && status > 0) {
    const englishKey = getHttpStatusMessageKey(status);
    if (englishKey) {
      baseMessage = translate.instant(englishKey);
    }
  }

  // 3. Fallback for network error (status 0)
  if (!baseMessage && status === 0) {
    baseMessage = translate.instant(NETWORK_ERROR_MESSAGE);
  }

  // 4. Fallback to unexpected error
  const message: unknown = baseMessage || translate.instant(UNKNOWN_ERROR_MESSAGE);
  return typeof message === 'string' && message.length > 0 ? message : UNKNOWN_ERROR_MESSAGE;
}

/**
 * Translates a single validation error entry using its error code or standard validation fallback.
 *
 * @param vErr - The validation error object containing optional field, code, and message.
 * @param translate - The TranslateService instance for i18n lookup, or null/undefined.
 * @returns The localized validation error message string.
 */
export function translateValidationErrorMessage(
  vErr: { field?: string; code?: string; message?: string },
  translate: TranslateService | null | undefined,
): string {
  if (!translate) {
    return '';
  }
  if (vErr.code) {
    const englishKey = getBackendErrorMessageKey(vErr.code);
    if (englishKey) {
      return translate.instant(englishKey);
    }
  }
  const fallbackKey =
    getBackendErrorMessageKey('Common.ValidationFailed') ?? 'Submitted data is invalid.';
  return translate.instant(fallbackKey);
}

/**
 * Creates a safe fallback ProblemDetails object from an HTTP status code and optional status text or traceId.
 * Ensures server internals, raw HTML, and stack traces are not leaked into the user interface.
 *
 * @param status - The HTTP status code.
 * @param statusText - Optional HTTP status text.
 * @param traceId - Optional trace identifier extracted from response headers.
 * @returns A sanitized ProblemDetails conforming to RFC 9457.
 */
export function createSafeProblemFallback(
  status: number | null,
  statusText?: string | null,
  traceId?: string,
): ProblemDetails {
  return {
    status,
    title: statusText || 'HTTP Error',
    detail: null,
    traceId,
  };
}

/**
 * Type guard verifying whether an unknown value conforms strictly to the generated ProblemDetails interface.
 * Validates that the value is a non-null object (not an Error instance) containing at least one recognized
 * RFC 9457 / API model property with a valid value, and that every present recognized property conforms strictly
 * to its expected type.
 *
 * @param value - The unknown error or payload to inspect.
 * @returns True if value conforms strictly to ProblemDetails, otherwise false.
 */
export function isProblemDetails(value: unknown): value is ProblemDetails {
  if (!isRecord(value) || value instanceof Error) {
    return false;
  }
  const c = value;

  const hasRecognizedProp =
    (c['errorCode'] !== undefined && typeof c['errorCode'] === 'string') ||
    (c['traceId'] !== undefined && typeof c['traceId'] === 'string') ||
    (c['status'] !== undefined && (typeof c['status'] === 'number' || c['status'] === null)) ||
    (c['title'] !== undefined && (typeof c['title'] === 'string' || c['title'] === null)) ||
    (c['detail'] !== undefined && (typeof c['detail'] === 'string' || c['detail'] === null)) ||
    (c['type'] !== undefined && (typeof c['type'] === 'string' || c['type'] === null)) ||
    (c['instance'] !== undefined &&
      (typeof c['instance'] === 'string' || c['instance'] === null)) ||
    (c['validationErrors'] !== undefined && Array.isArray(c['validationErrors'])) ||
    (c['errors'] !== undefined &&
      typeof c['errors'] === 'object' &&
      c['errors'] !== null &&
      !Array.isArray(c['errors']));

  if (!hasRecognizedProp) {
    return false;
  }

  if (c['errorCode'] !== undefined && typeof c['errorCode'] !== 'string') return false;
  if (c['traceId'] !== undefined && typeof c['traceId'] !== 'string') return false;
  if (c['status'] !== undefined && c['status'] !== null && typeof c['status'] !== 'number')
    return false;
  if (c['title'] !== undefined && c['title'] !== null && typeof c['title'] !== 'string')
    return false;
  if (c['detail'] !== undefined && c['detail'] !== null && typeof c['detail'] !== 'string')
    return false;
  if (c['type'] !== undefined && c['type'] !== null && typeof c['type'] !== 'string') return false;
  if (c['instance'] !== undefined && c['instance'] !== null && typeof c['instance'] !== 'string')
    return false;

  if (c['validationErrors'] !== undefined) {
    if (!Array.isArray(c['validationErrors'])) return false;
    for (const item of c['validationErrors']) {
      if (!isRecord(item) || Array.isArray(item)) return false;
      if (item['field'] !== undefined && typeof item['field'] !== 'string') return false;
      if (item['code'] !== undefined && typeof item['code'] !== 'string') return false;
      if (item['message'] !== undefined && typeof item['message'] !== 'string') return false;
    }
  }

  if (c['errors'] !== undefined) {
    if (!isRecord(c['errors']) || Array.isArray(c['errors'])) return false;
    for (const val of Object.values(c['errors'])) {
      if (!Array.isArray(val) || val.some((v) => typeof v !== 'string')) return false;
    }
  }

  return true;
}
