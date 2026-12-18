import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import {
  HARVEST_RECORD_ERROR_MESSAGES,
  HARVEST_RECORD_MSG64,
  parseHarvestRecordError,
} from './harvest-record-error.util';

describe('parseHarvestRecordError', () => {
  it('maps validation entries to dialog fields by code', () => {
    const entries = [
      { field: 'harvestDate', code: 'HarvestRecord.HarvestDate.Required' },
      { field: 'harvestDate', code: 'HarvestRecord.HarvestDate.InFuture' },
      { field: 'harvestDate', code: 'HarvestRecord.HarvestDateBeforeSeasonStart' },
      { field: 'measurementUnitId', code: 'HarvestRecord.MeasurementUnitId.Required' },
      { field: 'measurementUnitId', code: 'HarvestRecord.InvalidMassUnit' },
      { field: 'enteredQuantity', code: 'HarvestRecord.EnteredQuantity.Required' },
      { field: 'enteredQuantity', code: 'HarvestRecord.EnteredQuantityMustBePositive' },
      { field: 'enteredQuantity', code: 'HarvestRecord.EnteredQuantityScaleExceeded' },
      { field: 'enteredQuantity', code: 'HarvestRecord.EnteredQuantityExceedsAllowedRange' },
      { field: 'enteredQuantity', code: 'HarvestRecord.NormalizedQuantityOverflow' },
      {
        field: 'estimatedDiscardedQuantityKg',
        code: 'HarvestRecord.DiscardedQuantityMustBeNonNegative',
      },
      {
        field: 'estimatedDiscardedQuantityKg',
        code: 'HarvestRecord.DiscardedQuantityScaleExceeded',
      },
      {
        field: 'estimatedDiscardedQuantityKg',
        code: 'HarvestRecord.DiscardedQuantityExceedsAllowedRange',
      },
      { field: 'correctionReason', code: 'HarvestRecord.CorrectionReason.Required' },
      { field: 'correctionReason', code: 'HarvestRecord.CorrectionReason.TooLong' },
    ];

    const parsed = parseHarvestRecordError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        harvestDate: [
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDate.Required'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDate.InFuture'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDateBeforeSeasonStart'],
        ],
        measurementUnitId: [
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.MeasurementUnitId.Required'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.InvalidMassUnit'],
        ],
        enteredQuantity: [
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantity.Required'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityMustBePositive'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityScaleExceeded'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityExceedsAllowedRange'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.NormalizedQuantityOverflow'],
        ],
        estimatedDiscardedQuantityKg: [
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.DiscardedQuantityMustBeNonNegative'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.DiscardedQuantityScaleExceeded'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.DiscardedQuantityExceedsAllowedRange'],
        ],
        correctionReason: [
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.Required'],
          HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.TooLong'],
        ],
      },
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
  });

  it('maps grade line validation entries to the sent grade id by index', () => {
    const entries = [
      {
        field: 'gradeQuantities[1].quantityKg',
        code: 'HarvestRecord.GradeQuantitiesQuantityKg.Required',
      },
    ];

    const parsed = parseHarvestRecordError(new ValidationErrors(entries), {
      sentGradeIds: ['g1', 'g2'],
    });

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      gradeLineErrors: {
        g2: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantitiesQuantityKg.Required']],
      },
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
  });

  it('falls back to the grade block when a grade line index is unknown', () => {
    const entries = [
      {
        field: 'gradeQuantities[5].quantityKg',
        code: 'HarvestRecord.GradeQuantitiesQuantityKg.Required',
      },
      {
        field: 'gradeQuantities[0].quantityKg',
        code: 'HarvestRecord.GradeQuantitiesQuantityKg.Required',
      },
    ];

    const parsed = parseHarvestRecordError(new ValidationErrors(entries), {
      sentGradeIds: ['g1'],
    });

    expect(parsed.gradeLineErrors).toEqual({
      g1: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantitiesQuantityKg.Required']],
    });
    expect(parsed.gradesErrors).toEqual([
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantitiesQuantityKg.Required'],
    ]);
  });

  it('maps grade domain codes to the grade block and flags changed grades', () => {
    const validationParsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 400,
        errorCode: 'HarvestRecord.GradeQuantityMustBePositive',
      }),
    );
    expect(validationParsed).toMatchObject({
      kind: 'validation',
      status: 400,
      gradesErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeQuantityMustBePositive']],
      formErrors: [],
    });

    const varietyMismatchParsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 400,
        errorCode: 'HarvestRecord.GradeVarietyMismatch',
      }),
    );
    expect(varietyMismatchParsed).toMatchObject({
      kind: 'gradesChanged',
      status: 400,
      gradesErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.GradeVarietyMismatch']],
      formErrors: [],
    });

    const retiredGradeParsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 400,
        errorCode: 'HarvestRecord.RetiredGradeNotAllowedForNewSelection',
      }),
    );
    expect(retiredGradeParsed).toMatchObject({
      kind: 'gradesChanged',
      status: 400,
      gradesErrors: [
        HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.RetiredGradeNotAllowedForNewSelection'],
      ],
      formErrors: [],
    });
  });

  it('maps balance codes to the balance box', () => {
    const exceedsParsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 400,
        errorCode: 'HarvestRecord.ExceedsTotalHarvested',
      }),
    );
    expect(exceedsParsed).toMatchObject({
      kind: 'validation',
      status: 400,
      balanceErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.ExceedsTotalHarvested']],
      formErrors: [],
    });

    const overflowParsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 400,
        errorCode: 'HarvestRecord.AccumulationOverflow',
      }),
    );
    expect(overflowParsed).toMatchObject({
      kind: 'validation',
      status: 400,
      balanceErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.AccumulationOverflow']],
      formErrors: [],
    });
  });

  it('uses MSG-64 for a missing correction reason only when the season is closed', () => {
    const openParsed = parseHarvestRecordError(
      new ValidationErrors([
        { field: 'correctionReason', code: 'HarvestRecord.CorrectionReason.Required' },
      ]),
      { seasonClosed: false },
    );
    expect(openParsed.fieldErrors.correctionReason).toEqual([
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.Required'],
    ]);

    const closedParsed = parseHarvestRecordError(
      new ValidationErrors([
        { field: 'correctionReason', code: 'HarvestRecord.CorrectionReason.Required' },
      ]),
      { seasonClosed: true },
    );
    expect(closedParsed.fieldErrors.correctionReason).toEqual([HARVEST_RECORD_MSG64]);
  });

  it('maps request-level validation codes to form errors', () => {
    const entries = [
      { field: 'rowVersion', code: 'HarvestRecord.RowVersion.InvalidFormat' },
      { field: 'cropSeasonId', code: 'HarvestRecord.CropSeasonId.Required' },
      { field: 'someRandomField', code: 'Unknown.Code' },
    ];

    const parsed = parseHarvestRecordError(new ValidationErrors(entries));
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formErrors: [
        HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.RowVersion.InvalidFormat'],
        HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CropSeasonId.Required'],
        'Invalid value.',
      ],
    });
  });

  it('maps 409 SeasonClosed, ConcurrencyConflict and 404 CropSeason/HarvestRecord not found to their kinds with a form message', () => {
    const cases: [string, string, number][] = [
      ['HarvestRecord.SeasonClosed', 'seasonClosed', 409],
      ['Common.ConcurrencyConflict', 'concurrency', 409],
      ['CropSeason.NotFound', 'seasonNotFound', 404],
      ['HarvestRecord.NotFound', 'recordNotFound', 404],
    ];

    for (const [code, expectedKind, expectedStatus] of cases) {
      const parsed = parseHarvestRecordError(
        new HandledHttpError({
          status: expectedStatus,
          errorCode: code,
        }),
      );

      expect(parsed).toMatchObject({
        kind: expectedKind,
        status: expectedStatus,
        formErrors: [HARVEST_RECORD_ERROR_MESSAGES[code]],
        fieldErrors: {},
      });
    }
  });

  it('maps 409 MeasurementUnitInactive and 404 Unit.NotFound to the unit field with their kinds', () => {
    const inactiveParsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 409,
        errorCode: 'HarvestRecord.MeasurementUnitInactive',
      }),
    );
    expect(inactiveParsed).toMatchObject({
      kind: 'unitInactive',
      status: 409,
      fieldErrors: {
        measurementUnitId: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.MeasurementUnitInactive']],
      },
      formErrors: [],
    });

    const notFoundParsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 404,
        errorCode: 'Unit.NotFound',
      }),
    );
    expect(notFoundParsed).toMatchObject({
      kind: 'unitNotFound',
      status: 404,
      fieldErrors: {
        measurementUnitId: [HARVEST_RECORD_ERROR_MESSAGES['Unit.NotFound']],
      },
      formErrors: [],
    });
  });

  it('maps 404 HarvestGrade.NotFound to gradesChanged with a grade block message', () => {
    const parsed = parseHarvestRecordError(
      new HandledHttpError({
        status: 404,
        errorCode: 'HarvestGrade.NotFound',
      }),
    );

    expect(parsed).toMatchObject({
      kind: 'gradesChanged',
      status: 404,
      gradesErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestGrade.NotFound']],
      fieldErrors: {},
      formErrors: [],
    });
  });

  it('maps a bare 404 and 415 to unknown', () => {
    const bare404 = parseHarvestRecordError(new HttpErrorResponse({ status: 404 }));
    expect(bare404).toMatchObject({
      kind: 'unknown',
      status: 404,
      fieldErrors: {},
      formErrors: [],
    });

    const unsupportedMedia = parseHarvestRecordError(
      new HandledHttpError({ status: 415, errorCode: 'Common.UnsupportedMediaType' }),
    );
    expect(unsupportedMedia).toMatchObject({
      kind: 'unknown',
      status: 415,
      fieldErrors: {},
      formErrors: [],
    });
  });

  it('maps 403 to forbidden and 0/500 to network with traceId', () => {
    const forbidden = parseHarvestRecordError(new HttpErrorResponse({ status: 403 }));
    expect(forbidden).toMatchObject({
      kind: 'forbidden',
      status: 403,
      fieldErrors: {},
      formErrors: [],
    });

    const network0 = parseHarvestRecordError(new HttpErrorResponse({ status: 0 }));
    expect(network0).toMatchObject({
      kind: 'network',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });

    const network500 = parseHarvestRecordError(
      new HandledHttpError({
        status: 500,
        traceId: 'trace-500',
      }),
    );
    expect(network500).toMatchObject({
      kind: 'network',
      status: 500,
      traceId: 'trace-500',
      fieldErrors: {},
      formErrors: [],
    });
  });

  it('maps a raw HttpErrorResponse 400 and 409 with problem details', () => {
    const problem400: ProblemDetails = {
      status: 400,
      validationErrors: [
        { field: 'enteredQuantity', code: 'HarvestRecord.EnteredQuantity.Required' },
      ],
    };
    const response400 = new HttpErrorResponse({ status: 400, error: problem400 });
    expect(parseHarvestRecordError(response400)).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        enteredQuantity: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantity.Required']],
      },
      formErrors: [],
    });

    const problem409: ProblemDetails = {
      status: 409,
      errorCode: 'HarvestRecord.SeasonClosed',
    };
    const response409 = new HttpErrorResponse({ status: 409, error: problem409 });
    expect(parseHarvestRecordError(response409)).toMatchObject({
      kind: 'seasonClosed',
      status: 409,
      formErrors: [HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.SeasonClosed']],
      fieldErrors: {},
    });
  });

  it('returns discarded for cancelled attempts and unknown for other errors', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseHarvestRecordError({ name })).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
      expect(parseHarvestRecordError(new HttpErrorResponse({ error: { name } }))).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
    }

    expect(parseHarvestRecordError(new Error('Unknown generic error'))).toMatchObject({
      kind: 'unknown',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });
  });
});
