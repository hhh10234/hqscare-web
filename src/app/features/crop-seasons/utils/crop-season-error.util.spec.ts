import { HttpErrorResponse } from '@angular/common/http';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { parseCropSeasonError } from './crop-season-error.util';

const ACTION_ID = '11111111-1111-4111-8111-111111111111';
const STAGE_ID = '22222222-2222-4222-8222-222222222222';

describe('crop-season-error.util', () => {
  it('returns discarded on SessionDiscardedError without exposing detail', () => {
    const res = parseCropSeasonError({ name: 'SessionDiscardedError', message: 'epoch' });
    expect(res.kind).toBe('discarded');
  });

  it('classifies 409 conflicts and business conflicts safely without leaking raw BE detail', () => {
    const concurrencyErr = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'Common.ConcurrencyConflict',
        traceId: 'trace-c-1',
        detail: 'RAW CONCURRENCY SENTINEL',
      },
    });
    const parsedConcurrency = parseCropSeasonError(concurrencyErr);
    expect(parsedConcurrency.kind).toBe('conflict');
    expect(parsedConcurrency.traceId).toBe('trace-c-1');
    expect(parsedConcurrency.messageKey).not.toContain('RAW CONCURRENCY');

    const mandatoryError = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'CropSeason.UnresolvedMandatoryObligations',
        detail: 'RAW SERVER DETAIL',
      },
    });
    expect(parseCropSeasonError(mandatoryError)).toMatchObject({
      kind: 'unresolvedMandatoryObligations',
      messageKey:
        'Resolve all due mandatory VietGAP obligations before transitioning stages or closing the crop season.',
    });

    const carePlanAppliedErr = new HttpErrorResponse({
      status: 409,
      error: { status: 409, errorCode: 'CropSeason.CarePlanAlreadyApplied' },
    });
    expect(parseCropSeasonError(carePlanAppliedErr).kind).toBe('carePlanAlreadyApplied');

    const alreadyPublishedErr = new HttpErrorResponse({
      status: 409,
      error: { status: 409, errorCode: 'SeasonProductionSummary.AlreadyPublished' },
    });
    expect(parseCropSeasonError(alreadyPublishedErr).kind).toBe('alreadyPublished');

    const activeExistsErr = new HttpErrorResponse({
      status: 409,
      error: { status: 409, errorCode: 'CropSeason.ActiveSeasonAlreadyExists' },
    });
    expect(parseCropSeasonError(activeExistsErr).kind).toBe('activeAlreadyExists');
  });

  it('discriminates 404 SeasonProductionSummary.NotFound from CropSeason.NotFound and MemberOrchard.NotFoundForOwner', () => {
    const summaryMissing = new HttpErrorResponse({
      status: 404,
      error: { status: 404, errorCode: 'SeasonProductionSummary.NotFound' },
    });
    expect(parseCropSeasonError(summaryMissing).kind).toBe('summaryNotFound');

    const seasonMissing = new HandledHttpError({
      status: 404,
      errorCode: 'CropSeason.NotFound',
      traceId: 'trace-404',
      problem: { status: 404, errorCode: 'CropSeason.NotFound', traceId: 'trace-404' },
    });
    expect(parseCropSeasonError(seasonMissing).kind).toBe('notFound');

    const orchardMissing = new HttpErrorResponse({
      status: 404,
      error: { status: 404, errorCode: 'MemberOrchard.NotFoundForOwner' },
    });
    expect(parseCropSeasonError(orchardMissing).kind).toBe('orchardNotFound');

    const noHarvestErr = new HttpErrorResponse({
      status: 400,
      error: { status: 400, errorCode: 'SeasonProductionSummary.NoHarvestRecords' },
    });
    expect(parseCropSeasonError(noHarvestErr).kind).toBe('noHarvestRecords');
  });

  it('maps 400 validation errors for create fields and care-plan dictionary keys', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        status: 400,
        errorCode: 'Common.ValidationFailed',
        traceId: 'trace-val-1',
        validationErrors: [
          {
            field: '$.SeasonName',
            code: 'CropSeason.SeasonName.TooLong',
            message: 'RAW SERVER TEXT',
          },
          {
            field: `oneTimeDates['${ACTION_ID.toUpperCase()}']`,
            code: 'CropSeason.OneTimeExpectedDateRequired',
          },
          {
            field: `$.ExpectedReviewDates.${STAGE_ID}`,
            code: 'CropSeason.InvalidDates',
          },
          {
            field: 'oneTimeDates[99999999-9999-4999-8999-999999999999]',
            code: 'CropSeason.InvalidCareActionInOneTimeDates',
          },
        ],
      },
    });

    const parsed = parseCropSeasonError(err, {
      knownCareActionIds: [ACTION_ID],
      knownSeasonalStageIds: [STAGE_ID],
    });

    expect(parsed.kind).toBe('validation');
    expect(parsed.fieldErrors['seasonName']).toBe('Season name must not exceed 150 characters.');
    expect(parsed.oneTimeDateErrors[ACTION_ID]).toBe(
      'Provide an expected date for every one-time care action in the initial seasonal stage.',
    );
    expect(parsed.expectedReviewDateErrors[STAGE_ID]).toBe(
      'Season end date must be on or after the start date.',
    );
    expect(parsed.unmappedErrors).toContain(
      'One or more one-time care actions do not belong to the initial seasonal stage.',
    );
  });

  it('attributes domain-level errorCode to matching form field when validationErrors omits field', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        status: 400,
        errorCode: 'CropSeason.InvalidDates',
      },
    });
    const parsed = parseCropSeasonError(err);
    expect(parsed.kind).toBe('validation');
    expect(parsed.fieldErrors['endDate']).toBe(
      'Season end date must be on or after the start date.',
    );
  });

  it('classifies UC-049 care plan read/adjustment conflicts and UC-050 stage review errors cleanly', () => {
    expect(
      parseCropSeasonError(
        new HttpErrorResponse({
          status: 409,
          error: { status: 409, errorCode: 'CropSeason.CarePlanReadLimitExceeded' },
        }),
      ).kind,
    ).toBe('readLimitExceeded');

    expect(
      parseCropSeasonError(
        new HttpErrorResponse({
          status: 404,
          error: { status: 404, errorCode: 'CropSeason.NoCarePlan' },
        }),
      ).kind,
    ).toBe('noCarePlan');

    const backdated = parseCropSeasonError(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'CropSeason.BackdatedAdjustmentConflict' },
      }),
    );
    expect(backdated.kind).toBe('backdatedAdjustmentConflict');
    expect(backdated.fieldErrors).not.toHaveProperty('effectiveDate');

    expect(
      parseCropSeasonError(
        new HttpErrorResponse({
          status: 409,
          error: { status: 409, errorCode: 'CropSeason.AdjustmentChainBlocked' },
        }),
      ).kind,
    ).toBe('adjustmentChainBlocked');

    expect(
      parseCropSeasonError(
        new HttpErrorResponse({
          status: 409,
          error: { status: 409, errorCode: 'CropSeason.AdjustmentBacklogPending' },
        }),
      ).kind,
    ).toBe('adjustmentBacklogPending');

    const sameDate = parseCropSeasonError(
      new HttpErrorResponse({
        status: 400,
        error: { status: 400, errorCode: 'CropSeason.AdjustmentAlreadyExistsForDate' },
      }),
    );
    expect(sameDate.kind).toBe('validation');
    expect(sameDate.fieldErrors).not.toHaveProperty('effectiveDate');
    expect(sameDate.messageKey).toBe(
      'An adjustment already exists for this care action on the selected effective date.',
    );

    expect(
      parseCropSeasonError(
        new HttpErrorResponse({
          status: 400,
          error: { status: 400, errorCode: 'CropSeason.UnfinishedTasksRemain' },
        }),
      ).kind,
    ).toBe('unfinishedTasksRemain');

    expect(
      parseCropSeasonError(
        new HttpErrorResponse({
          status: 400,
          error: { status: 400, errorCode: 'CropSeason.InvalidStageTransition' },
        }),
      ).kind,
    ).toBe('invalidStageTransition');

    const reviewValidation = parseCropSeasonError(
      new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            { field: '$.Reason', code: 'CropSeason.ReviewReason.Required' },
            { field: '$.NextReviewDate', code: 'CropSeason.NextReviewDate.Invalid' },
            {
              field: `nextStageOneTimeDates['${ACTION_ID.toUpperCase()}']`,
              code: 'CropSeason.OneTimeExpectedDateRequired',
            },
          ],
        },
      }),
      { knownCareActionIds: [ACTION_ID] },
    );
    expect(reviewValidation.fieldErrors['reason']).toBe(
      'Reason is required when keeping the current stage.',
    );
    expect(reviewValidation.fieldErrors['nextReviewDate']).toBe(
      'Next review date must be strictly after the review date.',
    );
    expect(reviewValidation.nextStageOneTimeDateErrors?.[ACTION_ID]).toBeDefined();
  });
});
