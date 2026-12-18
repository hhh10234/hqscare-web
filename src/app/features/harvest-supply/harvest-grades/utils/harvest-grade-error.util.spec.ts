import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { HarvestGradeField } from '../models/harvest-grade.model';
import { HARVEST_GRADE_ERROR_MESSAGES, parseHarvestGradeError } from './harvest-grade-error.util';

describe('parseHarvestGradeError', () => {
  it('maps validation entries to controls by code', () => {
    const entries = [
      { field: 'gradeName', code: 'HarvestGrade.GradeName.Required' },
      { field: 'gradeName', code: 'HarvestGrade.GradeName.TooLong' },
      { field: 'gradeOrder', code: 'HarvestGrade.GradeOrder.Required' },
      { field: 'gradeOrder', code: 'HarvestGrade.GradeOrder.OutOfRange' },
      { field: 'description', code: 'HarvestGrade.Description.TooLong' },
    ];

    const parsed = parseHarvestGradeError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        gradeName: [
          HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.Required'],
          HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.TooLong'],
        ],
        gradeOrder: [
          HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeOrder.Required'],
          HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeOrder.OutOfRange'],
        ],
        description: [HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.Description.TooLong']],
      },
      formErrors: [],
    });
  });

  it('maps validation entries with an unknown code to controls by wire field', () => {
    const entries = [
      { field: 'gradeOrder', code: 'Unknown.Code' },
      { field: 'gradeName', code: 'Another.Unknown.Code' },
      { field: 'description', code: 'Third.Unknown.Code' },
    ];

    const parsed = parseHarvestGradeError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        gradeOrder: ['Invalid value.'],
        gradeName: ['Invalid value.'],
        description: ['Invalid value.'],
      },
      formErrors: [],
    });
  });

  it('maps request-level validation codes to form errors', () => {
    const entries = [
      { field: 'foo', code: 'HarvestGrade.RowVersion.InvalidFormat' },
      { field: 'bar', code: 'HarvestGrade.OrchardId.Required' },
      { field: 'unknownField', code: 'Completely.Unknown.Code' },
    ];

    const parsed = parseHarvestGradeError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formErrors: [
        HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.RowVersion.InvalidFormat'],
        HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.OrchardId.Required'],
        'Invalid value.',
      ],
    });
  });

  it('maps 400 codes without entries to controls or form errors', () => {
    const fieldCodes: [string, HarvestGradeField][] = [
      ['HarvestGrade.GradeName.Required', 'gradeName'],
      ['HarvestGrade.GradeName.TooLong', 'gradeName'],
      ['HarvestGrade.GradeOrder.Required', 'gradeOrder'],
      ['HarvestGrade.GradeOrder.OutOfRange', 'gradeOrder'],
      ['HarvestGrade.Description.TooLong', 'description'],
    ];

    for (const [errorCode, field] of fieldCodes) {
      const parsed = parseHarvestGradeError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {
          [field]: [HARVEST_GRADE_ERROR_MESSAGES[errorCode]],
        },
        formErrors: [],
      });
    }

    const formCodes = [
      'HarvestGrade.OrchardId.Required',
      'HarvestGrade.VarietyId.Required',
      'HarvestGrade.Id.Required',
      'HarvestGrade.RowVersion.Required',
      'HarvestGrade.RowVersion.InvalidFormat',
      'HarvestGrade.Status.InvalidValue',
      'Common.PageNumber.OutOfRange',
      'Common.PageSize.OutOfRange',
    ];

    for (const errorCode of formCodes) {
      const parsed = parseHarvestGradeError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {},
        formErrors: [HARVEST_GRADE_ERROR_MESSAGES[errorCode]],
      });
    }
  });

  it('maps 409 DuplicateName to the grade name field', () => {
    const parsed = parseHarvestGradeError(
      new HandledHttpError({
        status: 409,
        errorCode: 'HarvestGrade.DuplicateName',
      }),
    );

    expect(parsed).toMatchObject({
      kind: 'duplicateName',
      status: 409,
      fieldErrors: {
        gradeName: [HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.DuplicateName']],
      },
      formErrors: [],
    });
  });

  it('maps each conflict and not-found code to its kind with a form message', () => {
    const cases: [string, string, number][] = [
      ['HarvestGrade.LimitExceeded', 'limitExceeded', 409],
      ['Variety.Inactive', 'varietyInactive', 409],
      ['Variety.NotFound', 'varietyNotFound', 404],
      ['HarvestGrade.NotFound', 'gradeNotFound', 404],
      ['HarvestGrade.AlreadyRetired', 'alreadyRetired', 409],
      ['HarvestGrade.CannotDeleteReferenced', 'cannotDeleteReferenced', 409],
      ['Common.ConcurrencyConflict', 'concurrency', 409],
      ['MemberOrchard.NotFound', 'orchardNotFound', 404],
    ];

    for (const [code, expectedKind, expectedStatus] of cases) {
      const parsed = parseHarvestGradeError(
        new HandledHttpError({
          status: expectedStatus,
          errorCode: code,
        }),
      );

      expect(parsed).toMatchObject({
        kind: expectedKind,
        status: expectedStatus,
        formErrors: [HARVEST_GRADE_ERROR_MESSAGES[code]],
        fieldErrors: {},
      });
    }
  });

  it('maps the MSG-63 text for CannotDeleteReferenced', () => {
    const parsed = parseHarvestGradeError(
      new HandledHttpError({
        status: 409,
        errorCode: 'HarvestGrade.CannotDeleteReferenced',
      }),
    );

    expect(parsed.kind).toBe('cannotDeleteReferenced');
    expect(parsed.formErrors[0]).toBe(
      'This harvest grade has been used in harvest data and cannot be deleted. Please retire it instead.',
    );
  });

  it('maps a bare 404 and 415 to unknown', () => {
    const bare404 = parseHarvestGradeError(new HttpErrorResponse({ status: 404 }));
    expect(bare404).toMatchObject({
      kind: 'unknown',
      status: 404,
      fieldErrors: {},
      formErrors: [],
    });

    const unsupportedMedia = parseHarvestGradeError(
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
    const forbidden = parseHarvestGradeError(new HttpErrorResponse({ status: 403 }));
    expect(forbidden).toMatchObject({
      kind: 'forbidden',
      status: 403,
      fieldErrors: {},
      formErrors: [],
    });

    const network0 = parseHarvestGradeError(new HttpErrorResponse({ status: 0 }));
    expect(network0).toMatchObject({
      kind: 'network',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });

    const network500 = parseHarvestGradeError(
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
      validationErrors: [{ field: 'gradeName', code: 'HarvestGrade.GradeName.Required' }],
    };
    const response400 = new HttpErrorResponse({ status: 400, error: problem400 });
    expect(parseHarvestGradeError(response400)).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        gradeName: [HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.Required']],
      },
      formErrors: [],
    });

    const problem409: ProblemDetails = {
      status: 409,
      errorCode: 'HarvestGrade.DuplicateName',
    };
    const response409 = new HttpErrorResponse({ status: 409, error: problem409 });
    expect(parseHarvestGradeError(response409)).toMatchObject({
      kind: 'duplicateName',
      status: 409,
      fieldErrors: {
        gradeName: [HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.DuplicateName']],
      },
      formErrors: [],
    });
  });

  it('returns discarded for cancelled attempts and unknown for other errors', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseHarvestGradeError({ name })).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
      expect(parseHarvestGradeError(new HttpErrorResponse({ error: { name } }))).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
    }

    expect(parseHarvestGradeError(new Error('Unknown generic error'))).toMatchObject({
      kind: 'unknown',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });
  });
});
