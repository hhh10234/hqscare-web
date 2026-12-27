import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '@core/care-tasks/constants/care-task.constants';
import {
  INSPECTION_FINDING_ERROR_MESSAGES,
  parseInspectionFindingBlobError,
  parseInspectionFindingError,
  resolveInspectionFindingErrorMessageKey,
} from './inspection-finding-error.util';

describe('inspection-finding-error.util', () => {
  it('covers every Inspection.* and Finding.* catalog code plus corrective-task codes', () => {
    const inspectionCodes = Object.values(API_ERROR_CODES).filter(
      (code) => code.startsWith('Inspection.') || code.startsWith('Finding.'),
    );
    expect(inspectionCodes.length).toBeGreaterThan(0);
    for (const code of inspectionCodes) {
      expect(INSPECTION_FINDING_ERROR_MESSAGES[code]).toBeTruthy();
      expect(resolveInspectionFindingErrorMessageKey(code, 400)).toBe(
        INSPECTION_FINDING_ERROR_MESSAGES[code],
      );
    }

    expect(
      resolveInspectionFindingErrorMessageKey(
        API_ERROR_CODES.CareTask_ExecutionDate_PastDateNotAllowed,
        400,
      ),
    ).toBe('Execution date cannot be earlier than today.');
    expect(
      resolveInspectionFindingErrorMessageKey(
        API_ERROR_CODES.CareTask_FindingRowVersion_Required,
        400,
      ),
    ).toBe('Finding version token is required. Reload the latest finding.');
    expect(
      resolveInspectionFindingErrorMessageKey(API_ERROR_CODES.CareTask_Treatment_Required, 400),
    ).toBe('Chosen treatment is required.');
    expect(resolveInspectionFindingErrorMessageKey(API_ERROR_CODES.CareAction_NotFound, 404)).toBe(
      'Selected planned care action was not found.',
    );
  });

  it('classifies session discard, concurrency conflict, already resolved, too many photos, and storage errors', () => {
    expect(parseInspectionFindingError({ name: 'SessionDiscardedError' }).kind).toBe('discarded');

    const resolved = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: API_ERROR_CODES.Finding_AlreadyResolved, traceId: 'tr-res' },
      }),
    );
    expect(resolved.kind).toBe('alreadyResolved');
    expect(resolved.traceId).toBe('tr-res');

    const conflict = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: API_ERROR_CODES.Common_ConcurrencyConflict, traceId: 'tr-cc' },
      }),
    );
    expect(conflict.kind).toBe('conflict');

    const tooMany = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 400,
        error: { errorCode: API_ERROR_CODES.Finding_TooManyPhotos },
      }),
    );
    expect(tooMany.kind).toBe('tooManyPhotos');

    const photoErr = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 422,
        error: { errorCode: CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.IdempotencyKeyPayloadMismatch },
      }),
    );
    expect(photoErr.kind).toBe('photoAttachmentError');

    const storageErr = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 503,
        error: { errorCode: API_ERROR_CODES.Storage_BlobUnavailable },
      }),
    );
    expect(storageErr.kind).toBe('storageUnavailable');
    expect(storageErr.uncertain).toBe(true);
  });

  it('maps root error codes and validationErrors paths including corrective plannedResources rows', () => {
    const futureInspection = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: API_ERROR_CODES.Inspection_FutureDateNotAllowed,
          traceId: 'tr-1',
        },
      }),
    );
    expect(futureInspection.kind).toBe('validation');
    expect(futureInspection.fieldErrors['inspectionDate']).toBe(
      'Inspection date cannot be in the future.',
    );

    const resolveObsErr = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: API_ERROR_CODES.Finding_Observation_TooLong,
        },
      }),
      { observationField: 'concludingObservation' },
    );
    expect(resolveObsErr.fieldErrors['concludingObservation']).toBe(
      'Observation must not exceed 1000 characters.',
    );

    const correctiveErr = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: API_ERROR_CODES.Common_ValidationFailed,
          validationErrors: [
            { field: '$.chosenTreatment', code: API_ERROR_CODES.CareTask_Treatment_Required },
            {
              field: 'plannedResources[0].plannedQuantity',
              code: API_ERROR_CODES.CareTask_PlannedResources_InvalidQuantity,
            },
            { field: '', code: API_ERROR_CODES.Finding_StatusFilter_Conflicting },
          ],
        },
      }),
      { plannedResourceSnapshot: [{ uid: 'row-uid-1' }] },
    );
    expect(correctiveErr.kind).toBe('validation');
    expect(correctiveErr.fieldErrors['chosenTreatment']).toBe('Chosen treatment is required.');
    expect(correctiveErr.resourceErrors['row-uid-1']?.['plannedQuantity']).toBe(
      'Planned quantity must be greater than 0 with at most 4 decimal places.',
    );
    expect(correctiveErr.unmappedErrors).toContain(
      'Unresolved-only filter cannot be combined with Resolved status.',
    );
  });

  it('keeps CareAction.NotFound as field validation error rather than page-level notFound', () => {
    const err = parseInspectionFindingError(
      new HttpErrorResponse({
        status: 404,
        error: { errorCode: API_ERROR_CODES.CareAction_NotFound },
      }),
    );
    expect(err.kind).toBe('validation');
    expect(err.fieldErrors['plannedCareActionId']).toBe(
      'Selected planned care action was not found.',
    );
  });

  it('parses bounded RFC 9457 Blob error payloads and safely ignores oversized blobs', async () => {
    const problemJson = JSON.stringify({
      status: 503,
      errorCode: API_ERROR_CODES.Storage_BlobUnavailable,
      traceId: 'blob-tr-1',
    });
    const parsedSmall = await parseInspectionFindingBlobError(
      new HttpErrorResponse({
        status: 503,
        headers: new HttpHeaders(),
        error: new Blob([problemJson], { type: 'application/problem+json' }),
      }),
    );
    expect(parsedSmall.kind).toBe('storageUnavailable');
    expect(parsedSmall.traceId).toBe('blob-tr-1');

    const oversized = new Blob([new Uint8Array(70_000)], { type: 'application/problem+json' });
    const parsedLarge = await parseInspectionFindingBlobError(
      new HttpErrorResponse({
        status: 404,
        error: oversized,
      }),
    );
    expect(parsedLarge.kind).toBe('notFound');
  });
});
