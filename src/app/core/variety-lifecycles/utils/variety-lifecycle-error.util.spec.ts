import { HttpErrorResponse } from '@angular/common/http';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { LifecycleSnapshotKeys } from '../models/variety-lifecycle.model';
import { parseVarietyLifecycleError } from './variety-lifecycle-error.util';

describe('variety-lifecycle-error.util', () => {
  const snapshot: LifecycleSnapshotKeys = {
    stages: [
      {
        uid: 'stage-uid-0',
        seasonalStages: [
          {
            uid: 'seasonal-uid-0',
            careActions: [{ uid: 'action-uid-0' }, { uid: 'action-uid-1' }],
          },
        ],
      },
    ],
  };

  it('returns discarded for SessionDiscardedError', () => {
    const res = parseVarietyLifecycleError({ name: 'SessionDiscardedError', message: 'epoch' });
    expect(res.kind).toBe('discarded');
  });

  it('classifies 409 Common.ConcurrencyConflict as conflict with traceId', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'Common.ConcurrencyConflict',
        traceId: 'trace-409-1',
        detail: 'Raw database concurrency token mismatch',
      },
    });
    const res = parseVarietyLifecycleError(err, snapshot);
    expect(res.kind).toBe('conflict');
    expect(res.traceId).toBe('trace-409-1');
    expect(res.messageKey).toBe(
      'This lifecycle template was updated by another session. Reload the latest version before saving.',
    );
    expect(res.messageKey).not.toContain('Raw database');
  });

  it('classifies 409 VarietyLifecycle.CannotUpdateHistoricalVersion as historicalReadOnly', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'VarietyLifecycle.CannotUpdateHistoricalVersion',
        traceId: 'trace-hist',
        detail: 'RAW SENTINEL SHOULD NOT LEAK',
      },
    });
    const res = parseVarietyLifecycleError(err, snapshot);
    expect(res.kind).toBe('historicalReadOnly');
    expect(res.messageKey).toBe(
      'Historical lifecycle versions are read-only and cannot be updated.',
    );
    expect(res.messageKey).not.toContain('RAW SENTINEL');
  });

  it('classifies 409 VarietyLifecycle.ActiveLifecycleAlreadyExists as activeAlreadyExists', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'VarietyLifecycle.ActiveLifecycleAlreadyExists',
      },
    });
    const res = parseVarietyLifecycleError(err);
    expect(res.kind).toBe('activeAlreadyExists');
    expect(res.messageKey).toBe(
      'An active lifecycle template already exists for this variety in the orchard.',
    );
  });

  it('maps 400 and 422 nested array paths via stable submit-time UIDs', () => {
    const err = new HttpErrorResponse({
      status: 422,
      error: {
        status: 422,
        errorCode: 'Common.ValidationFailed',
        traceId: 'trace-val-422',
        validationErrors: [
          {
            field: '$.EffectiveDate',
            code: 'VarietyLifecycle.EffectiveDatePrecedesCurrent',
            message: 'Raw server text',
          },
          {
            field: '$.Stages[0].StageOrder',
            code: 'VarietyLifecycle.StageOrder.Duplicate',
          },
          {
            field: 'stages[0].seasonalStages[0].stageName',
            code: 'VarietyLifecycle.SeasonalStageName.Required',
          },
          {
            field: 'stages[0].seasonalStages[0].careActions[1].milestone',
            code: 'VarietyLifecycle.OneTimeRule.Invalid',
          },
          {
            field: 'stages[99].stageName',
            code: 'VarietyLifecycle.StageName.TooLong',
          },
        ],
      },
    });

    const res = parseVarietyLifecycleError(err, snapshot);
    expect(res.kind).toBe('validation');
    expect(res.traceId).toBe('trace-val-422');
    expect(res.rootFieldErrors['effectiveDate']).toBe(
      'New version effective date must be on or after the current version effective date.',
    );
    expect(res.nodeErrors['stage-uid-0']?.['stageOrder']).toBe(
      'Growth stage order must be unique within the lifecycle.',
    );
    expect(res.nodeErrors['seasonal-uid-0']?.['stageName']).toBe(
      'Seasonal stage name is required.',
    );
    expect(res.nodeErrors['action-uid-1']?.['milestone']).toBe(
      'One-time care actions require a milestone (up to 150 characters) and must not set a cycle interval.',
    );
    expect(res.unmappedErrors).toContain('Growth stage name must not exceed 100 characters.');
  });

  it('maps action-level recurrence errors even when backend omits the property suffix', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        status: 400,
        errorCode: 'Common.ValidationFailed',
        validationErrors: [
          {
            field: 'stages[0].seasonalStages[0].careActions[0]',
            code: 'VarietyLifecycle.RecurringRule.Invalid',
          },
        ],
      },
    });

    const res = parseVarietyLifecycleError(err, snapshot);
    expect(res.nodeErrors['action-uid-0']?.['cycleIntervalDays']).toBe(
      'Recurring care actions require a positive cycle interval (days) and must not set a milestone.',
    );
  });

  it('discriminates 404 orchardNotFound vs template notFound and handles HandledHttpError', () => {
    const orchardErr = new HttpErrorResponse({
      status: 404,
      error: { status: 404, errorCode: 'MemberOrchard.NotFoundForOwner' },
    });
    expect(parseVarietyLifecycleError(orchardErr).kind).toBe('orchardNotFound');

    const lifecycleErr = new HandledHttpError({
      status: 404,
      errorCode: 'VarietyLifecycle.NotFound',
      traceId: 'trace-404',
      problem: { status: 404, errorCode: 'VarietyLifecycle.NotFound', traceId: 'trace-404' },
    });
    const parsed = parseVarietyLifecycleError(lifecycleErr);
    expect(parsed.kind).toBe('notFound');
    expect(parsed.messageKey).toBe('Variety lifecycle template was not found.');

    const networkErr = new HttpErrorResponse({ status: 0, error: null });
    const parsedNet = parseVarietyLifecycleError(networkErr);
    expect(parsedNet.kind).toBe('error');
    expect(parsedNet.uncertain).toBe(true);
    expect(parsedNet.messageKey).toBe(
      'Could not connect to server. Please check your network connection.',
    );
  });
});
