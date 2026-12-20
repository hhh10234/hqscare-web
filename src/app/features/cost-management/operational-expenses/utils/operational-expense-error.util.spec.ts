import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { OperationalExpenseField } from '@core/operational-expenses/models/operational-expense.model';
import {
  OPERATIONAL_EXPENSE_ERROR_MESSAGES,
  parseOperationalExpenseError,
} from './operational-expense-error.util';

describe('parseOperationalExpenseError', () => {
  it('maps validation entries to controls by code', () => {
    const entries = [
      { field: 'expenseDate', code: 'OperationalExpense.ExpenseDate.Required' },
      { field: 'amount', code: 'OperationalExpense.Amount.OutOfRange' },
      { field: 'category', code: 'OperationalExpense.Category.Required' },
      { field: 'note', code: 'OperationalExpense.Note.TooLong' },
      { field: 'target', code: 'OperationalExpense.RelatedCareTaskId.InvalidValue' },
      { field: 'linkType', code: 'OperationalExpense.RelatedTarget.MultipleNotAllowed' },
      { field: 'dateRange', code: 'OperationalExpense.ToDate.BeforeFromDate' },
    ];

    const parsed = parseOperationalExpenseError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        expenseDate: [
          OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.ExpenseDate.Required'],
        ],
        amount: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.Amount.OutOfRange']],
        category: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.Category.Required']],
        note: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.Note.TooLong']],
        target: [
          OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.RelatedCareTaskId.InvalidValue'],
        ],
        linkType: [
          OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.RelatedTarget.MultipleNotAllowed'],
        ],
        dateRange: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.ToDate.BeforeFromDate']],
      },
      formErrors: [],
    });
  });

  it('maps validation entries with an unknown code to controls by wire field', () => {
    const entries = [
      { field: 'relatedZoneId', code: 'Unknown.Code' },
      { field: 'expenseDate', code: 'Another.Unknown.Code' },
    ];

    const parsed = parseOperationalExpenseError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        target: ['Invalid value.'],
        expenseDate: ['Invalid value.'],
      },
      formErrors: [],
    });
  });

  it('maps entries without a known code or field to form errors', () => {
    const entries = [
      { field: 'foo', code: 'OperationalExpense.OrchardId.Required' },
      { field: 'unknownField', code: 'Completely.Unknown.Code' },
    ];

    const parsed = parseOperationalExpenseError(new ValidationErrors(entries));

    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formErrors: [
        OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.OrchardId.Required'],
        'Invalid value.',
      ],
    });
  });

  it('maps 400 codes without entries to controls or form errors', () => {
    const fieldCodes: [string, OperationalExpenseField][] = [
      ['OperationalExpense.ExpenseDate.Required', 'expenseDate'],
      ['OperationalExpense.Amount.Required', 'amount'],
      ['OperationalExpense.Amount.OutOfRange', 'amount'],
      ['OperationalExpense.Category.Required', 'category'],
      ['OperationalExpense.Category.InvalidValue', 'category'],
      ['OperationalExpense.Note.TooLong', 'note'],
      ['OperationalExpense.RelatedZoneId.InvalidValue', 'target'],
      ['OperationalExpense.RelatedTarget.MultipleNotAllowed', 'linkType'],
      ['OperationalExpense.FromDate.OutOfRange', 'dateRange'],
      ['OperationalExpense.ToDate.OutOfRange', 'dateRange'],
      ['OperationalExpense.ToDate.BeforeFromDate', 'dateRange'],
    ];

    for (const [errorCode, field] of fieldCodes) {
      const parsed = parseOperationalExpenseError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {
          [field]: [OPERATIONAL_EXPENSE_ERROR_MESSAGES[errorCode]],
        },
        formErrors: [],
      });
    }

    const formCodes = [
      'OperationalExpense.OrchardId.Required',
      'Common.PageNumber.OutOfRange',
      'Common.PageSize.OutOfRange',
    ];

    for (const errorCode of formCodes) {
      const parsed = parseOperationalExpenseError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {},
        formErrors: [OPERATIONAL_EXPENSE_ERROR_MESSAGES[errorCode]],
      });
    }
  });

  it('maps 409 RelatedCareTaskCancelled to taskCancelled on the target field', () => {
    const parsed = parseOperationalExpenseError(
      new HandledHttpError({
        status: 409,
        errorCode: 'OperationalExpense.RelatedCareTaskCancelled',
      }),
    );

    expect(parsed).toMatchObject({
      kind: 'taskCancelled',
      status: 409,
      target: 'CareTask',
      fieldErrors: {
        target: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.RelatedCareTaskCancelled']],
      },
      formErrors: [],
    });
  });

  it('maps 404 CareTask, Zone and CropSeason NotFound to targetNotFound with the target kind', () => {
    const taskNotFound = parseOperationalExpenseError(
      new HandledHttpError({ status: 404, errorCode: 'CareTask.NotFound' }),
    );
    expect(taskNotFound).toMatchObject({
      kind: 'targetNotFound',
      status: 404,
      target: 'CareTask',
      fieldErrors: {
        target: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['CareTask.NotFound']],
      },
      formErrors: [],
    });

    const zoneNotFound = parseOperationalExpenseError(
      new HandledHttpError({ status: 404, errorCode: 'Zone.NotFound' }),
    );
    expect(zoneNotFound).toMatchObject({
      kind: 'targetNotFound',
      status: 404,
      target: 'Zone',
      fieldErrors: {
        target: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['Zone.NotFound']],
      },
      formErrors: [],
    });

    const seasonNotFound = parseOperationalExpenseError(
      new HandledHttpError({ status: 404, errorCode: 'CropSeason.NotFound' }),
    );
    expect(seasonNotFound).toMatchObject({
      kind: 'targetNotFound',
      status: 404,
      target: 'CropSeason',
      fieldErrors: {
        target: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['CropSeason.NotFound']],
      },
      formErrors: [],
    });
  });

  it('maps 404 MemberOrchard.NotFound and OperationalExpense.NotFound', () => {
    const orchardNotFound = parseOperationalExpenseError(
      new HandledHttpError({ status: 404, errorCode: 'MemberOrchard.NotFound' }),
    );
    expect(orchardNotFound).toMatchObject({
      kind: 'orchardNotFound',
      status: 404,
      formErrors: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['MemberOrchard.NotFound']],
      fieldErrors: {},
    });

    const expenseNotFound = parseOperationalExpenseError(
      new HandledHttpError({ status: 404, errorCode: 'OperationalExpense.NotFound' }),
    );
    expect(expenseNotFound).toMatchObject({
      kind: 'expenseNotFound',
      status: 404,
      formErrors: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.NotFound']],
      fieldErrors: {},
    });
  });

  it('maps a bare 404 and 415 to unknown', () => {
    const bare404 = parseOperationalExpenseError(new HttpErrorResponse({ status: 404 }));
    expect(bare404).toMatchObject({
      kind: 'unknown',
      status: 404,
      fieldErrors: {},
      formErrors: [],
    });

    const unsupportedMedia = parseOperationalExpenseError(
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
    const forbidden = parseOperationalExpenseError(new HttpErrorResponse({ status: 403 }));
    expect(forbidden).toMatchObject({
      kind: 'forbidden',
      status: 403,
      fieldErrors: {},
      formErrors: [],
    });

    const network0 = parseOperationalExpenseError(new HttpErrorResponse({ status: 0 }));
    expect(network0).toMatchObject({
      kind: 'network',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });

    const network500 = parseOperationalExpenseError(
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
      validationErrors: [{ field: 'amount', code: 'OperationalExpense.Amount.Required' }],
    };
    const response400 = new HttpErrorResponse({ status: 400, error: problem400 });
    expect(parseOperationalExpenseError(response400)).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        amount: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.Amount.Required']],
      },
      formErrors: [],
    });

    const problem409: ProblemDetails = {
      status: 409,
      errorCode: 'OperationalExpense.RelatedCareTaskCancelled',
    };
    const response409 = new HttpErrorResponse({ status: 409, error: problem409 });
    expect(parseOperationalExpenseError(response409)).toMatchObject({
      kind: 'taskCancelled',
      status: 409,
      target: 'CareTask',
      fieldErrors: {
        target: [OPERATIONAL_EXPENSE_ERROR_MESSAGES['OperationalExpense.RelatedCareTaskCancelled']],
      },
      formErrors: [],
    });
  });

  it('returns discarded for cancelled attempts and unknown for other errors', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseOperationalExpenseError({ name })).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
      expect(
        parseOperationalExpenseError(new HttpErrorResponse({ error: { name } })),
      ).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
    }

    expect(parseOperationalExpenseError(new Error('Unknown generic error'))).toMatchObject({
      kind: 'unknown',
      status: 0,
      fieldErrors: {},
      formErrors: [],
    });
  });
});
