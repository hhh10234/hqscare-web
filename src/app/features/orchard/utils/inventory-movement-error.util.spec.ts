import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import {
  MOVEMENT_HISTORY_ERROR_MESSAGES,
  parseMovementHistoryError,
} from './inventory-movement-error.util';

describe('inventory-movement-error.util', () => {
  it('parseMovementHistoryError maps FromDate.OutOfRange to fromDate', () => {
    const code = 'InventoryItem.FromDate.OutOfRange';
    const parsed = parseMovementHistoryError(new ValidationErrors([{ field: 'fromDate', code }]));
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { fromDate: MOVEMENT_HISTORY_ERROR_MESSAGES[code] },
      formError: null,
    });
  });

  it('maps ToDate.BeforeFromDate to toDate', () => {
    const code = 'InventoryItem.ToDate.BeforeFromDate';
    const parsed = parseMovementHistoryError(new ValidationErrors([{ field: 'toDate', code }]));
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { toDate: MOVEMENT_HISTORY_ERROR_MESSAGES[code] },
      formError: null,
    });
  });

  it('maps ToDate.OutOfRange to toDate and keeps the first message per field', () => {
    const firstCode = 'InventoryItem.ToDate.OutOfRange';
    const secondCode = 'InventoryItem.ToDate.BeforeFromDate';
    const parsed = parseMovementHistoryError(
      new ValidationErrors([
        { field: 'toDate', code: firstCode },
        { field: 'toDate', code: secondCode },
      ]),
    );
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { toDate: MOVEMENT_HISTORY_ERROR_MESSAGES[firstCode] },
      formError: null,
    });
  });

  it('maps unknown fields and blank field to the form error', () => {
    const parsed = parseMovementHistoryError(
      new ValidationErrors([
        { field: 'otherField', code: 'Common.PageNumber.OutOfRange' },
        { field: '', code: 'Common.PageSize.OutOfRange' },
      ]),
    );
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formError: MOVEMENT_HISTORY_ERROR_MESSAGES['Common.PageNumber.OutOfRange'],
    });
  });

  it('maps PageSize.OutOfRange without entries to the form error', () => {
    const code = 'Common.PageSize.OutOfRange';
    const parsed = parseMovementHistoryError(
      new HandledHttpError({ status: 400, errorCode: code }),
    );
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formError: MOVEMENT_HISTORY_ERROR_MESSAGES[code],
    });
  });

  it('maps InventoryItem.NotFound and MemberOrchard.NotFound to notFound and orchardNotFound', () => {
    const itemNotFound = parseMovementHistoryError(
      new HandledHttpError({
        status: 404,
        errorCode: 'InventoryItem.NotFound',
      }),
    );
    expect(itemNotFound).toMatchObject({
      kind: 'notFound',
      status: 404,
      fieldErrors: {},
      formError: null,
    });

    const orchardNotFound = parseMovementHistoryError(
      new HandledHttpError({
        status: 404,
        errorCode: 'MemberOrchard.NotFound',
      }),
    );
    expect(orchardNotFound).toMatchObject({
      kind: 'orchardNotFound',
      status: 404,
      fieldErrors: {},
      formError: null,
    });

    const bareNotFound = parseMovementHistoryError(new HttpErrorResponse({ status: 404 }));
    expect(bareNotFound).toMatchObject({
      kind: 'notFound',
      status: 404,
      fieldErrors: {},
      formError: null,
    });
  });

  it('maps 403 to forbidden and 500 to network with traceId', () => {
    const forbidden = parseMovementHistoryError(
      new HandledHttpError({
        status: 403,
        problem: { traceId: 'trace-403' },
      }),
    );
    expect(forbidden).toMatchObject({
      kind: 'forbidden',
      status: 403,
      traceId: 'trace-403',
      fieldErrors: {},
      formError: null,
    });

    const network500 = parseMovementHistoryError(
      new HandledHttpError({
        status: 500,
        problem: { traceId: 'trace-500' },
      }),
    );
    expect(network500).toMatchObject({
      kind: 'network',
      status: 500,
      traceId: 'trace-500',
      fieldErrors: {},
      formError: null,
    });

    const network0 = parseMovementHistoryError(
      new HandledHttpError({
        status: 0,
        traceId: 'trace-0',
      }),
    );
    expect(network0).toMatchObject({
      kind: 'network',
      status: 0,
      traceId: 'trace-0',
      fieldErrors: {},
      formError: null,
    });
  });

  it('maps raw HttpErrorResponse 400 with problem details', () => {
    const problem: ProblemDetails = {
      status: 400,
      validationErrors: [{ field: 'fromDate', code: 'InventoryItem.FromDate.OutOfRange' }],
    };
    const responseObj = new HttpErrorResponse({ status: 400, error: problem });
    expect(parseMovementHistoryError(responseObj)).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        fromDate: MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.FromDate.OutOfRange'],
      },
      formError: null,
    });
  });

  it('returns discarded for cancelled attempts', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseMovementHistoryError({ name })).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formError: null,
      });
      expect(parseMovementHistoryError(new HttpErrorResponse({ error: { name } }))).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formError: null,
      });
    }
  });

  it('returns unknown for non-HTTP errors', () => {
    expect(parseMovementHistoryError(new Error('Unexpected failure'))).toMatchObject({
      kind: 'unknown',
      status: 0,
      fieldErrors: {},
      formError: null,
    });
    expect(parseMovementHistoryError(null)).toMatchObject({
      kind: 'unknown',
      status: 0,
      fieldErrors: {},
      formError: null,
    });
  });
});
