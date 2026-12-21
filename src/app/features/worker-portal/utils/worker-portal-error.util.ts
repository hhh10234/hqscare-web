import { HttpErrorResponse } from '@angular/common/http';
import { WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES,
  getBackendErrorMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import {
  extractProblemDetails,
  extractValidationErrors,
  parseRetryAfterHeader,
} from '@core/http/utils/http-error.util';
import { WorkerPortalAuthIsolationError } from '@core/http/utils/http-url.util';
import { TimeoutError } from 'rxjs';
import { WORKER_PORTAL_BLOB_ERROR_MAX_BYTES } from '../constants/worker-portal.constants';
import {
  isRecord,
  WorkerPortalFieldErrors,
  WorkerPortalFieldName,
  WorkerPortalParsedError,
} from '../models/worker-portal.model';

const FIELD_MAP: Readonly<Record<string, WorkerPortalFieldName>> = {
  name: 'name',
  phonenumber: 'phoneNumber',
  note: 'note',
  issueflag: 'issueFlag',
  completionnotes: 'completionNotes',
  photoattachmentids: 'photoAttachmentIds',
};

const BANNER_ERROR_CODES = new Set<string>([
  API_ERROR_CODES.WorkerPortal_DuplicateField,
  API_ERROR_CODES.WorkerPortal_UnknownField,
  API_ERROR_CODES.Common_ValidationFailed,
  API_ERROR_CODES.Common_InvalidJsonFormat,
  API_ERROR_CODES.Common_InvalidInputType,
  API_ERROR_CODES.Common_InvalidInput,
]);

/**
 * Checks whether an HTTP error or error code indicates an ambiguous commit state (`CommitUnknown`, `ADR-FE-009` `R3`).
 *
 * @param {unknown} err - Unknown error object caught from an HTTP/RxJS pipeline.
 * @param {string | undefined} errorCode - Parsed backend `errorCode`, if available.
 * @returns {boolean} True when the mutation outcome on SQL Server is unknown and must not auto-retry.
 */
export function isWorkerPortalCommitUnknownError(err: unknown, errorCode?: string): boolean {
  if (err instanceof TimeoutError || err instanceof WaiterTimeoutError) {
    return true;
  }
  if (isRecord(err) && err['name'] === 'TimeoutError') {
    return true;
  }
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0 || err.status === 502 || err.status === 504) {
      return true;
    }
    if (
      err.status === 503 &&
      (errorCode === API_ERROR_CODES.WorkerPortal_CommitAmbiguous ||
        errorCode === API_ERROR_CODES.Storage_CommitAmbiguous)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Extracts HTTP `Retry-After` seconds via shared `parseRetryAfterHeader` (`0..300`) (`Q3`).
 * Returns `null` when header is absent, malformed, or out of range — never fabricates a fallback countdown.
 *
 * @param {HttpErrorResponse} err - HTTP error response carrying optional `Retry-After` header.
 * @returns {number | null} Validated delay in seconds (`0..300`), or `null` when unavailable.
 */
export function parseWorkerPortalRetryAfter(err: HttpErrorResponse): number | null {
  return parseRetryAfterHeader(err.headers?.get('Retry-After'));
}

/**
 * Safely parses `ProblemDetails` JSON from a `Blob` error body up to `65_536` bytes (`FE-WP-012`).
 * Rejects oversized blobs fail-closed without loading unbounded payloads into memory.
 *
 * @param {Blob} blob - Error response Blob returned by `workerPortalGetPhoto$*`.
 * @returns {Promise<unknown>} Parsed JSON payload when `size <= 65_536` bytes and valid JSON, else `null`.
 */
export async function readBoundedProblemBlob(blob: Blob): Promise<unknown> {
  if (blob.size <= 0 || blob.size > WORKER_PORTAL_BLOB_ERROR_MAX_BYTES) {
    return null;
  }
  try {
    const rawText = await blob.text();
    if (rawText.length > WORKER_PORTAL_BLOB_ERROR_MAX_BYTES) {
      return null;
    }
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

/**
 * Normalizes backend validation error field names to Worker Portal form field names.
 *
 * @param {string | undefined} rawField - Raw field identifier from `ProblemDetails.validationErrors`.
 * @returns {WorkerPortalFieldName | null} Typed Worker Portal form field key, or `null` for banner-only entries.
 */
function normalizeValidationField(rawField: string | undefined): WorkerPortalFieldName | null {
  if (!rawField) {
    return null;
  }
  const normalized = rawField.trim().toLowerCase();
  if (!normalized || !Object.prototype.hasOwnProperty.call(FIELD_MAP, normalized)) {
    return null;
  }
  return FIELD_MAP[normalized] ?? null;
}

/**
 * Maps synchronous or parsed `HttpErrorResponse` payloads to structured Worker Portal errors (`FE-WP-015`).
 * Never exposes raw untranslated `ProblemDetails.detail` or `title`; preserves `traceId` separately.
 *
 * @param {unknown} err - Caught error or `HttpErrorResponse`.
 * @param {unknown} [decodedBodyOverride] - Pre-decoded JSON payload when `err.error` was an async `Blob`.
 * @returns {WorkerPortalParsedError} Classified and localized error result.
 */
export function parseWorkerPortalError(
  err: unknown,
  decodedBodyOverride?: unknown,
): WorkerPortalParsedError {
  if (err instanceof WorkerPortalAuthIsolationError) {
    return {
      kind: 'credentialRejected',
      messageKey: 'Worker session security verification failed. Open the invitation link again.',
      retryAfterSeconds: null,
      fieldErrors: {},
      status: null,
    };
  }

  const effectiveError =
    err instanceof HttpErrorResponse && decodedBodyOverride !== undefined
      ? new HttpErrorResponse({
          error: decodedBodyOverride,
          headers: err.headers,
          status: err.status,
          statusText: err.statusText,
          url: err.url ?? undefined,
        })
      : err;

  const problem = extractProblemDetails(effectiveError);
  const errorCode = problem?.errorCode;
  const traceId = problem?.traceId;
  const status = effectiveError instanceof HttpErrorResponse ? effectiveError.status : null;
  const retryAfterSeconds =
    effectiveError instanceof HttpErrorResponse
      ? parseWorkerPortalRetryAfter(effectiveError)
      : null;

  if (isWorkerPortalCommitUnknownError(effectiveError, errorCode)) {
    const mappedCommitKey =
      (errorCode ? getBackendErrorMessageKey(errorCode) : undefined) ??
      (status === 0
        ? NETWORK_ERROR_MESSAGE
        : 'The server action outcome could not be confirmed. Refresh status before retrying.');
    return {
      kind: 'commitUnknown',
      messageKey: mappedCommitKey,
      traceId,
      retryAfterSeconds,
      fieldErrors: {},
      errorCode,
      status,
    };
  }

  const fieldErrors: WorkerPortalFieldErrors = {};
  const validationItems = extractValidationErrors(problem);
  for (const item of validationItems) {
    const itemKey = getBackendErrorMessageKey(item.code) ?? UNKNOWN_ERROR_MESSAGE;
    const isBannerCode = item.code ? BANNER_ERROR_CODES.has(item.code) : false;
    const mappedField = isBannerCode ? null : normalizeValidationField(item.field);
    if (mappedField && !fieldErrors[mappedField]) {
      fieldErrors[mappedField] = itemKey;
    }
  }

  const mappedCodeMessage = errorCode ? getBackendErrorMessageKey(errorCode) : undefined;

  if (status === 429) {
    return {
      kind: 'rateLimited',
      messageKey:
        mappedCodeMessage ?? 'System is busy due to too many requests. Please try again later.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_InvitationRejected) {
    return {
      kind: 'invitationRejected',
      messageKey:
        mappedCodeMessage ??
        'This worker invitation link is invalid, revoked, or no longer active.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_CredentialRejected || status === 401) {
    return {
      kind: 'credentialRejected',
      messageKey:
        mappedCodeMessage ??
        'Your worker session is invalid or has expired. Open the invitation link again.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (status === 409 && errorCode === API_ERROR_CODES.WorkerPortal_TaskAlreadyAssigned) {
    return {
      kind: 'taskAlreadyAssigned',
      messageKey: 'This task is already assigned. Contact the orchard owner to check your access.',
      retryAfterSeconds: null,
      fieldErrors: {},
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_AdmissionRequiresExplicitRejoin) {
    return {
      kind: 'explicitRejoinRequired',
      messageKey:
        mappedCodeMessage ?? 'Your previous join attempt requires an explicit rejoin request.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_JoinIntentMismatch) {
    return {
      kind: 'joinIntentMismatch',
      messageKey:
        mappedCodeMessage ??
        'Your name or phone number does not match your earlier join attempt. Open a new invitation link.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_RejoinNotReady) {
    return {
      kind: 'rejoinNotReady',
      messageKey:
        mappedCodeMessage ?? 'Your rejoin request is still waiting for orchard owner approval.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_RejoinDenied) {
    return {
      kind: 'rejoinDenied',
      messageKey: mappedCodeMessage ?? 'The orchard owner denied your rejoin request.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_RequestExpired) {
    return {
      kind: 'requestExpired',
      messageKey:
        mappedCodeMessage ?? 'This rejoin request has expired. Open the invitation link again.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_RequestNotFound) {
    return {
      kind: 'requestNotFound',
      messageKey: mappedCodeMessage ?? 'The worker rejoin request was not found.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.Common_ConcurrencyConflict) {
    return {
      kind: 'concurrencyConflict',
      messageKey: mappedCodeMessage ?? 'Concurrency conflict. Please try again.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.CareTask_InvalidStatusTransition) {
    return {
      kind: 'invalidStatusTransition',
      messageKey:
        mappedCodeMessage ?? 'This operation is not allowed in the current care task status.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (status === 410 || errorCode === CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseExpired) {
    return {
      kind: 'leaseExpired',
      messageKey:
        mappedCodeMessage ?? 'The photo upload session expired. Retry to start a new upload.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (
    status === 422 ||
    errorCode === CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.IdempotencyKeyPayloadMismatch
  ) {
    return {
      kind: 'idempotencyMismatch',
      messageKey:
        mappedCodeMessage ??
        'Upload retry key did not match the previous file. Retry with a fresh upload attempt.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseFencedOut) {
    return {
      kind: 'leaseFencedOut',
      messageKey: mappedCodeMessage ?? 'The photo upload was superseded by a newer request.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.UploadInProgress) {
    return {
      kind: 'uploadInProgress',
      messageKey:
        mappedCodeMessage ??
        'This photo upload is already in progress. Wait a moment before retrying.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (errorCode === API_ERROR_CODES.WorkerPortal_ProjectionUnavailable) {
    return {
      kind: 'projectionUnavailable',
      messageKey:
        mappedCodeMessage ??
        'Completion history data is temporarily unavailable. Try again shortly.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (status === 403) {
    return {
      kind: 'forbidden',
      messageKey: mappedCodeMessage ?? 'You do not have permission to perform this action.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (status === 404) {
    return {
      kind: 'notFound',
      messageKey: mappedCodeMessage ?? 'Requested resource not found.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (status === 413 || errorCode === API_ERROR_CODES.Storage_PayloadTooLarge) {
    return {
      kind: 'validation',
      messageKey: mappedCodeMessage ?? 'Selected photo exceeds the maximum allowed size of 10 MB.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (status === 415) {
    return {
      kind: 'validation',
      messageKey: mappedCodeMessage ?? 'Unsupported media type.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  if (status === 503 || status === 507) {
    return {
      kind: 'unavailable',
      messageKey:
        mappedCodeMessage ?? 'The service is temporarily unavailable. Please try again shortly.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  const firstFieldMessage = Object.values(fieldErrors).find(
    (msg): msg is string => typeof msg === 'string' && msg.length > 0,
  );
  if (status === 400 || Object.keys(fieldErrors).length > 0) {
    return {
      kind: 'validation',
      messageKey: mappedCodeMessage ?? firstFieldMessage ?? 'Submitted data is invalid.',
      traceId,
      retryAfterSeconds,
      fieldErrors,
      errorCode,
      status,
    };
  }

  return {
    kind: 'unknown',
    messageKey: mappedCodeMessage ?? UNKNOWN_ERROR_MESSAGE,
    traceId,
    retryAfterSeconds,
    fieldErrors,
    errorCode,
    status,
  };
}

/**
 * Asynchronous Worker Portal error parser supporting `Blob`-encoded `ProblemDetails` responses (`<= 65_536` bytes).
 *
 * @param {unknown} err - Caught HTTP or runtime error.
 * @returns {Promise<WorkerPortalParsedError>} Resolved localized error object.
 */
export async function parseWorkerPortalErrorAsync(err: unknown): Promise<WorkerPortalParsedError> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    const decoded = await readBoundedProblemBlob(err.error);
    return parseWorkerPortalError(err, decoded);
  }
  return parseWorkerPortalError(err);
}
