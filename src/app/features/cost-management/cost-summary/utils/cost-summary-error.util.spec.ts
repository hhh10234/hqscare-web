import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { COST_SUMMARY_ERROR_MESSAGES, parseCostSummaryError } from './cost-summary-error.util';

describe('parseCostSummaryError', () => {
  it('maps date validation entries to dateRange by code', () => {
    const cases = [
      ['OperationalCostSummary.FromDate.Required', 'The start date is required.'],
      ['OperationalCostSummary.ToDate.Required', 'The end date is required.'],
      [
        'OperationalCostSummary.FromDate.OutOfRange',
        'The start date must be between 01/01/2000 and 31/12/2100.',
      ],
      [
        'OperationalCostSummary.ToDate.OutOfRange',
        'The end date must be between 01/01/2000 and 31/12/2100.',
      ],
      [
        'OperationalCostSummary.ToDate.BeforeFromDate',
        'The end date must be on or after the start date.',
      ],
    ];
    for (const [code, message] of cases) {
      expect(
        parseCostSummaryError(
          new ValidationErrors([{ field: 'other', code }], {
            errorCode: 'overall',
            traceId: 'trace',
          }),
        ),
      ).toMatchObject({
        kind: 'dateRange',
        status: 400,
        errorCode: 'overall',
        traceId: 'trace',
        message,
      });
    }
    expect(
      parseCostSummaryError(
        new ValidationErrors([
          { code: 'OperationalCostSummary.Scope.Required' },
          { code: 'OperationalCostSummary.ToDate.Required' },
        ]),
      ),
    ).toMatchObject({ kind: 'dateRange', message: 'The end date is required.' });
  });
  it('maps a validation entry on fromDate or toDate with an unknown code to dateRange', () => {
    for (const field of ['fromDate', 'toDate'])
      expect(
        parseCostSummaryError(new ValidationErrors([{ field, code: 'Unknown' }])),
      ).toMatchObject({ kind: 'dateRange', message: 'Invalid value.' });
  });
  it('maps scope, target id, orchard id and paging validation codes to unknown with their message', () => {
    const cases = [
      [
        'OperationalCostSummary.Scope.Required',
        'The selected view is invalid. Reload and try again.',
      ],
      [
        'OperationalCostSummary.Scope.InvalidValue',
        'The selected view is invalid. Reload and try again.',
      ],
      [
        'OperationalCostSummary.TargetId.InvalidValue',
        'The selected item is invalid. Select it again.',
      ],
      [
        'OperationalCostSummary.OrchardId.Required',
        'The request is invalid. Reload and try again.',
      ],
      ['Common.PageNumber.OutOfRange', 'The page or page size is invalid.'],
      ['Common.PageSize.OutOfRange', 'The page or page size is invalid.'],
      ['Common.InvalidInputType', 'The request is invalid. Reload and try again.'],
    ];
    for (const [code, message] of cases)
      expect(parseCostSummaryError(new ValidationErrors([{ code }]))).toMatchObject({
        kind: 'unknown',
        status: 400,
        message,
      });
    expect(parseCostSummaryError(new ValidationErrors([{ code: 'toString' }]))).toMatchObject({
      kind: 'unknown',
      message: 'Invalid value.',
    });
  });
  it('maps 400 codes without entries by error code', () => {
    expect(
      parseCostSummaryError(
        new HandledHttpError({
          status: 400,
          errorCode: 'OperationalCostSummary.FromDate.Required',
          traceId: 'trace',
        }),
      ),
    ).toMatchObject({
      kind: 'dateRange',
      status: 400,
      errorCode: 'OperationalCostSummary.FromDate.Required',
      traceId: 'trace',
      message: 'The start date is required.',
    });
    expect(
      parseCostSummaryError(
        new HandledHttpError({ status: 400, errorCode: 'OperationalCostSummary.Scope.Required' }),
      ),
    ).toMatchObject({
      kind: 'unknown',
      message: 'The selected view is invalid. Reload and try again.',
    });
    expect(
      parseCostSummaryError(new HandledHttpError({ status: 400, errorCode: 'Unknown' })),
    ).toMatchObject({ kind: 'unknown', message: 'Invalid value.' });
  });
  it('maps 404 CareTask, Zone and CropSeason NotFound to targetNotFound with their messages', () => {
    const cases = [
      ['CareTask.NotFound', 'The selected task no longer exists. Select another one.'],
      ['Zone.NotFound', 'The selected zone no longer exists. Select another one.'],
      ['CropSeason.NotFound', 'The selected crop season no longer exists. Select another one.'],
    ];
    for (const [errorCode, message] of cases)
      expect(
        parseCostSummaryError(new HandledHttpError({ status: 404, errorCode, traceId: 'trace' })),
      ).toMatchObject({
        kind: 'targetNotFound',
        status: 404,
        errorCode,
        traceId: 'trace',
        message,
      });
  });
  it('maps 404 MemberOrchard.NotFound to orchardNotFound', () => {
    expect(
      parseCostSummaryError(
        new HandledHttpError({ status: 404, errorCode: 'MemberOrchard.NotFound' }),
      ),
    ).toMatchObject({ kind: 'orchardNotFound', message: 'Orchard not found.' });
  });
  it('maps a bare 404 to unknown without a message', () => {
    expect(parseCostSummaryError(new HttpErrorResponse({ status: 404 }))).toMatchObject({
      kind: 'unknown',
      status: 404,
      message: null,
    });
  });
  it('maps 403 to forbidden and 0/500 to network with traceId', () => {
    for (const [status, kind] of [
      [403, 'forbidden'],
      [0, 'network'],
      [500, 'network'],
    ] satisfies [number, string][]) {
      expect(
        parseCostSummaryError(new HandledHttpError({ status, traceId: 'trace' })),
      ).toMatchObject({ kind, status, traceId: 'trace', message: null });
    }
  });
  it('maps a raw HttpErrorResponse 400 and 404 with problem details', () => {
    const problem400: ProblemDetails = {
      status: 400,
      traceId: 'trace-400',
      errorCode: 'overall',
      validationErrors: [{ field: 'toDate', code: 'OperationalCostSummary.ToDate.Required' }],
    };
    expect(
      parseCostSummaryError(new HttpErrorResponse({ status: 400, error: problem400 })),
    ).toMatchObject({
      kind: 'dateRange',
      status: 400,
      errorCode: 'overall',
      traceId: 'trace-400',
      message: 'The end date is required.',
    });
    const problem404: ProblemDetails = {
      status: 404,
      traceId: 'trace-404',
      errorCode: 'Zone.NotFound',
    };
    expect(
      parseCostSummaryError(new HttpErrorResponse({ status: 404, error: problem404 })),
    ).toMatchObject({
      kind: 'targetNotFound',
      status: 404,
      traceId: 'trace-404',
      message: COST_SUMMARY_ERROR_MESSAGES['Zone.NotFound'],
    });
    expect(
      parseCostSummaryError(new HandledHttpError({ status: 404, problem: problem404 })),
    ).toMatchObject({ kind: 'targetNotFound', traceId: 'trace-404', errorCode: 'Zone.NotFound' });
    expect(parseCostSummaryError(problem400)).toMatchObject({
      kind: 'dateRange',
      traceId: 'trace-400',
    });
  });
  it('returns discarded for cancelled attempts and unknown for other errors', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseCostSummaryError({ name })).toEqual({
        kind: 'discarded',
        status: -1,
        message: null,
      });
      expect(parseCostSummaryError(new HttpErrorResponse({ error: { name } }))).toEqual({
        kind: 'discarded',
        status: -1,
        message: null,
      });
    }
    expect(parseCostSummaryError(new Error('unknown'))).toEqual({
      kind: 'unknown',
      status: 0,
      message: null,
    });
  });
});
