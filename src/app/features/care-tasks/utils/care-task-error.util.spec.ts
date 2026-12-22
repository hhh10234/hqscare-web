import { HttpErrorResponse } from '@angular/common/http';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { parseCareTaskBlobError, parseCareTaskError } from './care-task-error.util';

describe('care-task-error.util', () => {
  it('distinguishes assigned workers, rolled back rework and missing invitations', () => {
    const assigned = parseCareTaskError(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'WorkerPortal.TaskAlreadyAssigned', detail: 'private' },
      }),
    );
    expect(assigned.kind).toBe('conflict');
    expect(assigned.messageKey).toBe(
      'This task is already assigned. Check who accepted it before approving a rejoin request.',
    );
    const rollback = parseCareTaskError(
      new HandledHttpError({
        status: 503,
        errorCode: 'WorkerPortal.ProjectionUnavailable',
        problem: { status: 503, errorCode: 'WorkerPortal.ProjectionUnavailable' },
      }),
    );
    expect(rollback.kind).toBe('error');
    expect(rollback.uncertain).toBe(false);
    expect(rollback.messageKey).toBe(
      'The report is unchanged. Please try requesting rework again shortly.',
    );
    const wrongStatus = parseCareTaskError(
      new HttpErrorResponse({
        status: 503,
        error: { status: 503, errorCode: 'WorkerPortal.InvitationNotFound' },
      }),
    );
    expect(wrongStatus.kind).not.toBe('invitationNotFound');
  });

  const snapshot = [{ uid: 'row-uid-0' }, { uid: 'row-uid-1' }] as const;

  it('translates worker-only completion and upload refusals without exposing server text', () => {
    const failure = parseCareTaskError(
      new HttpErrorResponse({
        status: 403,
        error: { status: 403, errorCode: 'CareTask.OnlyWorkerCanReportCompletion', detail: 'raw' },
      }),
    );
    expect(failure.kind).toBe('forbidden');
    expect(failure.messageKey).toBe(
      'Only the worker can upload photos and submit the completion report.',
    );
  });

  it('returns discarded on SessionDiscardedError', () => {
    const res = parseCareTaskError({ name: 'SessionDiscardedError', message: 'epoch drift' });
    expect(res.kind).toBe('discarded');
  });

  it('classifies 409 conflicts, DetailsLockedAfterStart, InvalidStatusTransition, and CropSeasonNotActive without raw leaks', () => {
    const conflict = parseCareTaskError(
      new HttpErrorResponse({
        status: 409,
        error: {
          status: 409,
          errorCode: 'Common.ConcurrencyConflict',
          traceId: 'trace-c-1',
          detail: 'RAW SQL ROWVERSION MISMATCH',
        },
      }),
    );
    expect(conflict.kind).toBe('conflict');
    expect(conflict.traceId).toBe('trace-c-1');
    expect(conflict.messageKey).not.toContain('RAW SQL');

    const locked = parseCareTaskError(
      new HttpErrorResponse({
        status: 409,
        error: {
          status: 409,
          errorCode: 'CareTask.DetailsLockedAfterStart',
          traceId: 'trace-locked',
          detail: 'RAW SERVER LOCK DETAIL',
        },
      }),
    );
    expect(locked.kind).toBe('detailsLocked');
    expect(locked.messageKey).toBe(
      'This care task is no longer scheduled, so details and schedule changes are locked.',
    );
    expect(locked.messageKey).not.toContain('RAW SERVER');

    const transition = parseCareTaskError(
      new HandledHttpError({
        status: 409,
        errorCode: 'CareTask.InvalidStatusTransition',
        traceId: 'trace-trans',
        problem: {
          status: 409,
          errorCode: 'CareTask.InvalidStatusTransition',
          traceId: 'trace-trans',
        },
      }),
    );
    expect(transition.kind).toBe('invalidTransition');
    expect(transition.messageKey).toBe(
      'This operation is not allowed in the current care task status.',
    );

    const inactiveSeason = parseCareTaskError(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'CareTask.CropSeasonNotActive' },
      }),
    );
    expect(inactiveSeason.kind).toBe('cropSeasonNotActive');
    expect(inactiveSeason.fieldErrors['cropSeasonId']).toBe(
      'Routine care tasks can only be created for an active crop season.',
    );
  });

  it('maps plannedResources[i].*, specificPlantIds, and root fields accurately without leaking raw messages', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        status: 400,
        errorCode: 'Common.ValidationFailed',
        traceId: 'trace-400',
        validationErrors: [
          {
            field: '$.TargetZoneId',
            code: 'CareTask.TargetZoneId.Required',
            message: 'RAW ZONE SENTINEL',
          },
          {
            field: 'specificPlantIds[0]',
            code: 'CareTask.SpecificPlantIds.DuplicateItem',
          },
          {
            field: '$.PlannedResources[0].InventoryItemId',
            code: 'CareTask.PlannedResources.DuplicateItem',
          },
          {
            field: 'plannedResources[1].plannedQuantity',
            code: 'CareTask.PlannedResources.InvalidQuantity',
          },
          {
            field: 'plannedResources[9].plannedQuantity',
            code: 'CareTask.InvalidPlannedQuantity',
          },
          {
            field: 'cancellationReason',
            code: 'CareTask.CancellationReason.Required',
          },
        ],
      },
    });

    const parsed = parseCareTaskError(err, { plannedResourceSnapshot: snapshot });
    expect(parsed.kind).toBe('validation');
    expect(parsed.traceId).toBe('trace-400');
    expect(parsed.fieldErrors['targetZoneId']).toBe('Target zone is required.');
    expect(parsed.fieldErrors['specificPlantIds']).toBe(
      'Specific plants cannot contain duplicate selections.',
    );
    expect(parsed.fieldErrors['cancellationReason']).toBe('Cancellation reason is required.');
    expect(parsed.resourceErrors['row-uid-0']?.['inventoryItemId']).toBe(
      'Each planned inventory item can only be added once.',
    );
    expect(parsed.resourceErrors['row-uid-1']?.['plannedQuantity']).toBe(
      'Planned quantity must be greater than 0 with at most 4 decimal places.',
    );
    expect(parsed.unmappedErrors).toContain('Planned quantity must be greater than 0.');
    expect(JSON.stringify(parsed)).not.toContain('RAW ZONE SENTINEL');
  });

  it.each([
    [
      'CareTask.ExecutionDateOutsideDueWindow',
      'Execution date must be within the scheduling window.',
    ],
    ['CareTask.ExecutionDate.PastDateNotAllowed', 'Execution date cannot be earlier than today.'],
  ])('maps root and nested %s to the submitted date only', (code, message) => {
    for (const dateFieldName of ['executionDate', 'newExecutionDate'] as const) {
      for (const problem of [
        { errorCode: code },
        {
          errorCode: 'Common.ValidationFailed',
          validationErrors: [{ field: 'executionDate', code, message: 'Raw server detail' }],
        },
      ]) {
        const parsed = parseCareTaskError(
          new HttpErrorResponse({ status: 400, error: { status: 400, ...problem } }),
          { dateFieldName },
        );
        expect(parsed.fieldErrors).toEqual({ [dateFieldName]: message });
        expect(parsed.unmappedErrors).toEqual([]);
        expect(JSON.stringify(parsed)).not.toContain('Raw server detail');
      }
    }
  });

  it('attributes PastExecutionDateNotAllowed to executionDate or newExecutionDate based on dateFieldName option', () => {
    const pastErr = new HttpErrorResponse({
      status: 400,
      error: { status: 400, errorCode: 'CareTask.PastExecutionDateNotAllowed' },
    });

    const createParsed = parseCareTaskError(pastErr, { dateFieldName: 'executionDate' });
    expect(createParsed.kind).toBe('validation');
    expect(createParsed.fieldErrors['executionDate']).toBe(
      'Execution date cannot be earlier than today.',
    );

    const rescheduleParsed = parseCareTaskError(pastErr, { dateFieldName: 'newExecutionDate' });
    expect(rescheduleParsed.kind).toBe('validation');
    expect(rescheduleParsed.fieldErrors['newExecutionDate']).toBe(
      'Execution date cannot be earlier than today.',
    );
  });

  it('discriminates 404 orchardNotFound vs task notFound and 403 forbidden', () => {
    const orchard404 = parseCareTaskError(
      new HttpErrorResponse({
        status: 404,
        error: { status: 404, errorCode: 'MemberOrchard.NotFoundForOwner' },
      }),
    );
    expect(orchard404.kind).toBe('orchardNotFound');

    const task404 = parseCareTaskError(
      new HttpErrorResponse({
        status: 404,
        error: { status: 404, errorCode: 'CareTask.NotFound' },
      }),
    );
    expect(task404.kind).toBe('notFound');

    const forbidden = parseCareTaskError(
      new HttpErrorResponse({
        status: 403,
        error: { status: 403, errorCode: 'Auth.Forbidden' },
      }),
    );
    expect(forbidden.kind).toBe('forbidden');
  });

  it('classifies 503 CareSchedule.ConsistentReadUnavailable and CareSchedule filter errors cleanly (UC-051)', () => {
    const unavailable = parseCareTaskError(
      new HttpErrorResponse({
        status: 503,
        error: {
          status: 503,
          errorCode: 'CareSchedule.ConsistentReadUnavailable',
          traceId: 'trace-503',
          detail: 'RAW SNAPSHOT DETAIL',
        },
      }),
    );
    expect(unavailable.kind).toBe('consistentReadUnavailable');
    expect(unavailable.traceId).toBe('trace-503');
    expect(unavailable.uncertain).toBe(true);
    expect(unavailable.messageKey).toBe(
      'Care schedule snapshot read is temporarily unavailable. No data was changed; try again.',
    );

    const badFilter = parseCareTaskError(
      new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            { field: 'dateRange', code: 'CareSchedule.DateRange.Invalid' },
            { field: 'status', code: 'CareSchedule.Status.Invalid' },
            { field: 'operationalState', code: 'CareSchedule.OperationalState.Invalid' },
          ],
        },
      }),
    );
    expect(badFilter.kind).toBe('validation');
    expect(badFilter.fieldErrors['dateRange']).toBe('Start date must be on or before end date.');
    expect(badFilter.fieldErrors['status']).toBe('Select valid care schedule statuses.');
    expect(badFilter.fieldErrors['operationalState']).toBe('Select valid operational states.');
  });

  it('classifies WorkerPortal invitation/rejoin states, photo upload errors, verify fields, and Blob errors cleanly', async () => {
    const invNotFound = parseCareTaskError(
      new HttpErrorResponse({
        status: 404,
        error: { status: 404, errorCode: 'WorkerPortal.InvitationNotFound' },
      }),
    );
    expect(invNotFound.kind).toBe('invitationNotFound');

    const seatBusy = parseCareTaskError(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'WorkerPortal.AdmissionSeatBusy', traceId: 't-seat' },
      }),
    );
    expect(seatBusy.kind).toBe('admissionBusy');
    expect(seatBusy.traceId).toBe('t-seat');

    const expiredReq = parseCareTaskError(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'WorkerPortal.RequestExpired' },
      }),
    );
    expect(expiredReq.kind).toBe('requestNotPending');

    const leaseExpired = parseCareTaskError(
      new HttpErrorResponse({
        status: 410,
        error: { status: 410, errorCode: 'CareTask.PhotoAttachment.LeaseExpired' },
      }),
    );
    expect(leaseExpired.kind).toBe('photoAttachmentError');
    expect(leaseExpired.errorCode).toBe('CareTask.PhotoAttachment.LeaseExpired');

    const verifyErr = parseCareTaskError(
      new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            {
              field: 'resourceVerifications[0].damagedQuantity',
              code: 'CareTask.ResourceVerifications.ItemInvalid',
            },
            {
              field: 'totalLaborCost',
              code: 'CareTask.TotalLaborCost.Invalid',
            },
            {
              field: 'actualVerifiedDate',
              code: 'CareTask.ActualVerifiedDate.FutureDate',
            },
          ],
        },
      }),
      { verifiedResourceIds: ['item-tool-1'] },
    );
    expect(verifyErr.kind).toBe('validation');
    expect(verifyErr.resourceErrors['item-tool-1']?.['damagedQuantity']).toBe(
      'Resource verification quantities are invalid or exceed allowed decimal precision.',
    );
    expect(verifyErr.fieldErrors['totalLaborCost']).toBe(
      'Total labor cost must be 0 or more with at most 2 decimal places.',
    );
    expect(verifyErr.fieldErrors['actualVerifiedDate']).toBe(
      'Actual verified date cannot be in the future.',
    );

    const blobErr = new HttpErrorResponse({
      status: 503,
      error: new Blob(
        [
          JSON.stringify({
            status: 503,
            errorCode: 'Storage.BlobUnavailable',
            traceId: 'trace-blob-503',
            detail: 'RAW INTERNAL STORAGE PATH',
          }),
        ],
        { type: 'application/problem+json' },
      ),
    });
    const parsedBlob = await parseCareTaskBlobError(blobErr);
    expect(parsedBlob.kind).toBe('storageUnavailable');
    expect(parsedBlob.traceId).toBe('trace-blob-503');
    expect(parsedBlob.messageKey).toBe(
      'Photo storage service is temporarily unavailable. Try again.',
    );
    expect(parsedBlob.messageKey).not.toContain('RAW INTERNAL');
  });
});
