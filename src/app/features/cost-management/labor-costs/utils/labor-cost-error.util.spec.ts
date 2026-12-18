import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { LaborCostField } from '@core/labor-costs/models/labor-cost.model';
import { LABOR_COST_ERROR_MESSAGES, parseLaborCostError } from './labor-cost-error.util';

describe('parseLaborCostError', () => {
  it('maps field codes from validation entries to their controls', () => {
    const entries = [
      { field: 'totalLaborCost', code: 'CareTask.TotalLaborCost.Required' },
      { field: 'laborCostNote', code: 'CareTask.LaborCostNote.TooLong' },
      { field: 'correctionReason', code: 'CareTask.CorrectionReason.TooLong' },
    ];

    const parsed = parseLaborCostError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        totalLaborCost: [LABOR_COST_ERROR_MESSAGES['CareTask.TotalLaborCost.Required']],
        laborCostNote: [LABOR_COST_ERROR_MESSAGES['CareTask.LaborCostNote.TooLong']],
        correctionReason: [LABOR_COST_ERROR_MESSAGES['CareTask.CorrectionReason.TooLong']],
      },
      formErrors: [],
    });
  });

  it('maps 400 codes without entries to controls', () => {
    const fieldCodes: [string, LaborCostField][] = [
      ['CareTask.TotalLaborCost.OutOfRange', 'totalLaborCost'],
      ['CareTask.InvalidLaborCost', 'totalLaborCost'],
      ['CareTask.LaborCostCorrectionReasonRequired', 'correctionReason'],
      ['CareTask.CorrectionReason.TooLong', 'correctionReason'],
      ['CareTask.LaborCostNote.TooLong', 'laborCostNote'],
    ];

    for (const [errorCode, field] of fieldCodes) {
      const parsed = parseLaborCostError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {
          [field]: [LABOR_COST_ERROR_MESSAGES[errorCode]],
        },
        formErrors: [],
      });
    }
  });

  it('maps LaborCostUnchanged to the unchanged kind with a form message', () => {
    const code = 'CareTask.LaborCostUnchanged';
    const message = LABOR_COST_ERROR_MESSAGES[code];

    const fromHandled = parseLaborCostError(new HandledHttpError({ status: 400, errorCode: code }));
    expect(fromHandled).toMatchObject({
      kind: 'unchanged',
      status: 400,
      fieldErrors: {},
      formErrors: [message],
    });

    const fromHttp = parseLaborCostError(
      new HttpErrorResponse({
        status: 400,
        error: { errorCode: code },
      }),
    );
    expect(fromHttp).toMatchObject({
      kind: 'unchanged',
      status: 400,
      fieldErrors: {},
      formErrors: [message],
    });
  });

  it('maps RowVersion codes and unknown fields to form errors', () => {
    const rowVersionCodes = [
      'CareTask.RowVersion.Required',
      'CareTask.RowVersion.InvalidFormat',
      'CareTask.RowVersion.Invalid',
    ];

    for (const code of rowVersionCodes) {
      const parsed = parseLaborCostError(new HandledHttpError({ status: 400, errorCode: code }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {},
        formErrors: [LABOR_COST_ERROR_MESSAGES[code]],
      });
    }

    const validationEntries = [
      { field: 'foo', code: 'CareTask.RowVersion.Required' },
      { field: '', code: 'CareTask.Status.InvalidValue' },
    ];
    const parsedValidation = parseLaborCostError(new ValidationErrors(validationEntries));
    expect(parsedValidation).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formErrors: [
        LABOR_COST_ERROR_MESSAGES['CareTask.RowVersion.Required'],
        LABOR_COST_ERROR_MESSAGES['CareTask.Status.InvalidValue'],
      ],
    });
  });

  it('maps 409 LaborCostNotAllowed and ConcurrencyConflict', () => {
    const notAllowed = parseLaborCostError(
      new HandledHttpError({ status: 409, errorCode: 'CareTask.LaborCostNotAllowed' }),
    );
    expect(notAllowed).toMatchObject({
      kind: 'notAllowed',
      status: 409,
      formErrors: [LABOR_COST_ERROR_MESSAGES['CareTask.LaborCostNotAllowed']],
      fieldErrors: {},
    });

    const conflict = parseLaborCostError(
      new HandledHttpError({ status: 409, errorCode: 'Common.ConcurrencyConflict' }),
    );
    expect(conflict).toMatchObject({
      kind: 'conflict',
      status: 409,
      formErrors: [LABOR_COST_ERROR_MESSAGES['Common.ConcurrencyConflict']],
      fieldErrors: {},
    });
  });

  it('maps 404 CareTask.NotFound, MemberOrchard.NotFound and a bare 404', () => {
    const taskNotFound = parseLaborCostError(
      new HandledHttpError({ status: 404, errorCode: 'CareTask.NotFound' }),
    );
    expect(taskNotFound).toMatchObject({
      kind: 'notFound',
      status: 404,
      formErrors: [LABOR_COST_ERROR_MESSAGES['CareTask.NotFound']],
      fieldErrors: {},
    });

    const orchardNotFound = parseLaborCostError(
      new HandledHttpError({ status: 404, errorCode: 'MemberOrchard.NotFound' }),
    );
    expect(orchardNotFound).toMatchObject({
      kind: 'orchardNotFound',
      status: 404,
      formErrors: [LABOR_COST_ERROR_MESSAGES['MemberOrchard.NotFound']],
      fieldErrors: {},
    });

    const bare404 = parseLaborCostError(new HttpErrorResponse({ status: 404 }));
    expect(bare404).toMatchObject({
      kind: 'notFound',
      status: 404,
      formErrors: [],
      fieldErrors: {},
    });
  });

  it('maps 403 to forbidden and 0/500 to network with traceId', () => {
    const forbidden = parseLaborCostError(new HttpErrorResponse({ status: 403 }));
    expect(forbidden).toMatchObject({
      kind: 'forbidden',
      status: 403,
    });

    const network0 = parseLaborCostError(new HttpErrorResponse({ status: 0 }));
    expect(network0).toMatchObject({
      kind: 'network',
      status: 0,
    });

    const network500 = parseLaborCostError(
      new HandledHttpError({
        status: 500,
        traceId: 'trace-500',
      }),
    );
    expect(network500).toMatchObject({
      kind: 'network',
      status: 500,
      traceId: 'trace-500',
    });
  });

  it('maps a raw HttpErrorResponse 400 with problem details', () => {
    const problem: ProblemDetails = {
      status: 400,
      validationErrors: [{ field: 'totalLaborCost', code: 'CareTask.TotalLaborCost.Required' }],
    };
    const responseObj = new HttpErrorResponse({ status: 400, error: problem });
    expect(parseLaborCostError(responseObj)).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        totalLaborCost: [LABOR_COST_ERROR_MESSAGES['CareTask.TotalLaborCost.Required']],
      },
      formErrors: [],
    });

    const responseJsonStr = new HttpErrorResponse({
      status: 400,
      error: JSON.stringify({ errorCode: 'CareTask.RowVersion.Required' }),
    });
    expect(parseLaborCostError(responseJsonStr)).toMatchObject({
      kind: 'validation',
      status: 400,
      formErrors: [LABOR_COST_ERROR_MESSAGES['CareTask.RowVersion.Required']],
      fieldErrors: {},
    });
  });

  it('returns discarded for cancelled attempts and unknown for other errors', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseLaborCostError({ name })).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
      expect(parseLaborCostError(new HttpErrorResponse({ error: { name } }))).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
    }

    expect(parseLaborCostError(new Error('Unknown generic failure'))).toMatchObject({
      kind: 'unknown',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });
  });

  it('falls back to Invalid value for unknown codes and ignores inherited keys', () => {
    for (const code of ['Future.Code', 'toString', 'constructor']) {
      const parsed = parseLaborCostError(new ValidationErrors([{ field: 'laborCostNote', code }]));
      expect(parsed.fieldErrors.laborCostNote).toEqual(['Invalid value.']);

      const parsed400 = parseLaborCostError(new HandledHttpError({ status: 400, errorCode: code }));
      expect(parsed400.formErrors).toEqual(['Invalid value.']);
    }
  });

  it('routes query parameter error codes to form errors on 400', () => {
    const queryCodes = [
      'CareTask.FromDate.OutOfRange',
      'CareTask.ToDate.OutOfRange',
      'CareTask.FromDate.GreaterThanToDate',
      'CareTask.Status.InvalidValue',
      'Common.PageNumber.OutOfRange',
      'Common.PageSize.OutOfRange',
    ];

    for (const errorCode of queryCodes) {
      const parsed = parseLaborCostError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {},
        formErrors: [LABOR_COST_ERROR_MESSAGES[errorCode]],
      });
    }
  });
});
