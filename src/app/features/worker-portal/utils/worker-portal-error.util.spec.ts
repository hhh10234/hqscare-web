import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '@core/http/constants/http-error.constants';
import { WORKER_PORTAL_BLOB_ERROR_MAX_BYTES } from '../constants/worker-portal.constants';
import {
  isWorkerPortalCommitUnknownError,
  parseWorkerPortalError,
  parseWorkerPortalErrorAsync,
  readBoundedProblemBlob,
} from './worker-portal-error.util';

describe('worker-portal-error.util', () => {
  it('detects CommitUnknown across RxJS TimeoutError, status 0, 502, 504, and 503 CommitAmbiguous', () => {
    expect(isWorkerPortalCommitUnknownError(new TimeoutError())).toBe(true);
    expect(isWorkerPortalCommitUnknownError(new HttpErrorResponse({ status: 0 }))).toBe(true);
    expect(isWorkerPortalCommitUnknownError(new HttpErrorResponse({ status: 502 }))).toBe(true);
    expect(isWorkerPortalCommitUnknownError(new HttpErrorResponse({ status: 504 }))).toBe(true);
    expect(
      isWorkerPortalCommitUnknownError(
        new HttpErrorResponse({
          status: 503,
          error: { errorCode: API_ERROR_CODES.WorkerPortal_CommitAmbiguous },
        }),
        API_ERROR_CODES.WorkerPortal_CommitAmbiguous,
      ),
    ).toBe(true);
    expect(
      isWorkerPortalCommitUnknownError(
        new HttpErrorResponse({ status: 503 }),
        API_ERROR_CODES.WorkerPortal_CoordinationUnavailable,
      ),
    ).toBe(false);
  });

  it('bounds Retry-After header parsing to [0, 300] and returns null when missing or invalid without inventing 60s', () => {
    const valid = parseWorkerPortalError(
      new HttpErrorResponse({
        status: 429,
        headers: new HttpHeaders({ 'Retry-After': '45' }),
        error: { errorCode: API_ERROR_CODES.Common_TooManyRequests, status: 429, traceId: 'tr-1' },
      }),
    );
    expect(valid.kind).toBe('rateLimited');
    expect(valid.retryAfterSeconds).toBe(45);
    expect(valid.traceId).toBe('tr-1');

    const upperBound = parseWorkerPortalError(
      new HttpErrorResponse({
        status: 429,
        headers: new HttpHeaders({ 'Retry-After': '300' }),
        error: { errorCode: API_ERROR_CODES.Common_TooManyRequests, status: 429 },
      }),
    );
    expect(upperBound.retryAfterSeconds).toBe(300);

    const outOfRange = parseWorkerPortalError(
      new HttpErrorResponse({
        status: 429,
        headers: new HttpHeaders({ 'Retry-After': '900' }),
        error: { errorCode: API_ERROR_CODES.Common_TooManyRequests, status: 429 },
      }),
    );
    expect(outOfRange.retryAfterSeconds).toBeNull();

    const missingHeader = parseWorkerPortalError(
      new HttpErrorResponse({
        status: 429,
        error: { errorCode: API_ERROR_CODES.Common_TooManyRequests, status: 429 },
      }),
    );
    expect(missingHeader.retryAfterSeconds).toBeNull();
  });

  it('maps camelCase validationErrors to fields and keeps DuplicateField/UnknownField on banner without exposing raw detail', () => {
    const parsed = parseWorkerPortalError(
      new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          detail: 'Raw internal SQL trace',
          traceId: 'tr-val',
          validationErrors: [
            { field: 'Name', code: API_ERROR_CODES.WorkerPortal_Name_Required },
            { field: 'PhoneNumber', code: API_ERROR_CODES.WorkerPortal_PhoneNumber_MaxLength },
            { field: 'Name', code: API_ERROR_CODES.WorkerPortal_DuplicateField },
          ],
        },
      }),
    );

    expect(parsed.kind).toBe('validation');
    expect(parsed.fieldErrors.name).toBe('Worker name is required.');
    expect(parsed.fieldErrors.phoneNumber).toBe('Phone number must not exceed 20 characters.');
    expect(parsed.messageKey).not.toContain('Raw internal SQL trace');
    expect(parsed.traceId).toBe('tr-val');
  });

  it('classifies photo attachment upload lease/idempotency errors cleanly', () => {
    const leaseExpired = parseWorkerPortalError(
      new HttpErrorResponse({
        status: 410,
        error: { errorCode: CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseExpired, status: 410 },
      }),
    );
    expect(leaseExpired.kind).toBe('leaseExpired');

    const mismatch = parseWorkerPortalError(
      new HttpErrorResponse({
        status: 422,
        error: {
          errorCode: CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.IdempotencyKeyPayloadMismatch,
          status: 422,
        },
      }),
    );
    expect(mismatch.kind).toBe('idempotencyMismatch');
  });

  it('parses ProblemDetails from Blob <= 65_536 bytes and rejects oversized Blobs fail-closed', async () => {
    const smallBlob = new Blob(
      [
        JSON.stringify({
          status: 503,
          errorCode: API_ERROR_CODES.Storage_BlobUnavailable,
          traceId: 'tr-blob',
        }),
      ],
      { type: 'application/problem+json' },
    );
    const parsedSmall = await parseWorkerPortalErrorAsync(
      new HttpErrorResponse({ status: 503, error: smallBlob }),
    );
    expect(parsedSmall.kind).toBe('unavailable');
    expect(parsedSmall.messageKey).toBe(
      'Photo storage service is temporarily unavailable. Try again.',
    );
    expect(parsedSmall.traceId).toBe('tr-blob');

    const oversizedPayload = 'a'.repeat(WORKER_PORTAL_BLOB_ERROR_MAX_BYTES + 10);
    const oversizedBlob = new Blob([oversizedPayload], { type: 'application/json' });
    expect(await readBoundedProblemBlob(oversizedBlob)).toBeNull();
    const parsedLarge = await parseWorkerPortalErrorAsync(
      new HttpErrorResponse({ status: 503, error: oversizedBlob }),
    );
    expect(parsedLarge.kind).toBe('unavailable');
    expect(parsedLarge.traceId).toBeUndefined();
  });

  it('classifies HTTP status and domain error codes across 401/403/404/413/415/507/400/unknown branches', () => {
    expect(parseWorkerPortalError(new HttpErrorResponse({ status: 401 })).kind).toBe(
      'credentialRejected',
    );
    expect(parseWorkerPortalError(new HttpErrorResponse({ status: 403 })).kind).toBe('forbidden');
    expect(parseWorkerPortalError(new HttpErrorResponse({ status: 404 })).kind).toBe('notFound');
    expect(parseWorkerPortalError(new HttpErrorResponse({ status: 413 })).kind).toBe('validation');
    expect(parseWorkerPortalError(new HttpErrorResponse({ status: 415 })).kind).toBe('validation');
    expect(parseWorkerPortalError(new HttpErrorResponse({ status: 507 })).kind).toBe('unavailable');
    expect(parseWorkerPortalError(new HttpErrorResponse({ status: 400 })).kind).toBe('validation');
    expect(parseWorkerPortalError(new Error('unexpected')).kind).toBe('unknown');

    expect(
      parseWorkerPortalError(
        new HttpErrorResponse({
          status: 409,
          error: { errorCode: API_ERROR_CODES.CareTask_InvalidStatusTransition, status: 409 },
        }),
      ).kind,
    ).toBe('invalidStatusTransition');

    expect(
      parseWorkerPortalError(
        new HttpErrorResponse({
          status: 503,
          error: { errorCode: API_ERROR_CODES.WorkerPortal_ProjectionUnavailable, status: 503 },
        }),
      ).kind,
    ).toBe('projectionUnavailable');

    expect(
      parseWorkerPortalError(
        new HttpErrorResponse({
          status: 409,
          error: { errorCode: CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseFencedOut, status: 409 },
        }),
      ).kind,
    ).toBe('leaseFencedOut');

    expect(
      parseWorkerPortalError(
        new HttpErrorResponse({
          status: 409,
          error: {
            errorCode: CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.UploadInProgress,
            status: 409,
          },
        }),
      ).kind,
    ).toBe('uploadInProgress');
  });
});
