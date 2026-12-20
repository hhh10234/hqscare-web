import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import {
  MATERIAL_CONSUMPTION_ERROR_MESSAGES,
  parseMaterialConsumptionError,
} from './material-consumption-error.util';

describe('parseMaterialConsumptionError', () => {
  it('maps date validation entries to dateRange by code and by wire field', () => {
    const cases = [
      [
        'MaterialConsumption.FromDate.OutOfRange',
        'The start date must be between 01/01/2000 and 31/12/2100.',
      ],
      [
        'MaterialConsumption.ToDate.OutOfRange',
        'The end date must be between 01/01/2000 and 31/12/2100.',
      ],
      [
        'MaterialConsumption.ToDate.BeforeFromDate',
        'The end date must be on or after the start date.',
      ],
    ];
    for (const [code, message] of cases) {
      expect(
        parseMaterialConsumptionError(
          new ValidationErrors([{ code }], { errorCode: 'overall', traceId: 'trace' }),
        ),
      ).toMatchObject({
        kind: 'dateRange',
        status: 400,
        errorCode: 'overall',
        traceId: 'trace',
        message,
      });
      expect(
        parseMaterialConsumptionError(new HandledHttpError({ status: 400, errorCode: code })),
      ).toMatchObject({ kind: 'dateRange', message });
    }
    for (const field of ['fromDate', 'toDate'])
      expect(
        parseMaterialConsumptionError(new ValidationErrors([{ field, code: 'Unknown' }])),
      ).toMatchObject({ kind: 'dateRange', message: 'Invalid value.' });
    expect(
      parseMaterialConsumptionError(
        new ValidationErrors([
          { code: 'Unknown' },
          { code: 'MaterialConsumption.ToDate.BeforeFromDate' },
        ]),
      ),
    ).toMatchObject({
      kind: 'dateRange',
      message: 'The end date must be on or after the start date.',
    });
  });
  it('maps InventoryItem.InvalidItemType to itemIsTool on the material filter', () => {
    const errorCode = 'InventoryItem.InvalidItemType';
    const expected = {
      kind: 'itemIsTool',
      status: 400,
      target: 'inventoryItemId',
      message: 'The selected item is a tool and has no consumption. Select a consumable material.',
    };
    expect(
      parseMaterialConsumptionError(
        new ValidationErrors([{ field: 'fromDate', code: 'Unknown' }, { code: errorCode }]),
      ),
    ).toMatchObject(expected);
    expect(
      parseMaterialConsumptionError(
        new HandledHttpError({ status: 400, errorCode, traceId: 'trace' }),
      ),
    ).toMatchObject({ ...expected, errorCode, traceId: 'trace' });
  });
  it('maps id, orchard id and paging validation codes to unknown with their message', () => {
    const cases = [
      [
        'MaterialConsumption.CropSeasonId.InvalidValue',
        'The selected item is invalid. Select it again.',
      ],
      ['MaterialConsumption.ZoneId.InvalidValue', 'The selected item is invalid. Select it again.'],
      [
        'MaterialConsumption.InventoryItemId.InvalidValue',
        'The selected item is invalid. Select it again.',
      ],
      ['MaterialConsumption.OrchardId.Required', 'The request is invalid. Reload and try again.'],
      ['Common.InvalidInputType', 'The request is invalid. Reload and try again.'],
      ['Common.PageNumber.OutOfRange', 'The page or page size is invalid.'],
      ['Common.PageSize.OutOfRange', 'The page or page size is invalid.'],
    ];
    for (const [code, message] of cases)
      expect(parseMaterialConsumptionError(new ValidationErrors([{ code }]))).toMatchObject({
        kind: 'unknown',
        status: 400,
        message,
      });
    for (const code of ['Unknown', 'toString'])
      expect(parseMaterialConsumptionError(new ValidationErrors([{ code }]))).toMatchObject({
        kind: 'unknown',
        message: 'Invalid value.',
      });
  });
  it('maps 404 Zone, CropSeason and InventoryItem NotFound to filterTargetNotFound with the filter key', () => {
    const cases = [
      ['Zone.NotFound', 'zoneId', 'The selected zone no longer exists. Select another one.'],
      [
        'CropSeason.NotFound',
        'cropSeasonId',
        'The selected crop season no longer exists. Select another one.',
      ],
      [
        'InventoryItem.NotFound',
        'inventoryItemId',
        'The selected material no longer exists. Select another one.',
      ],
    ];
    for (const [errorCode, target, message] of cases)
      expect(
        parseMaterialConsumptionError(
          new HandledHttpError({ status: 404, errorCode, traceId: 'trace' }),
        ),
      ).toMatchObject({
        kind: 'filterTargetNotFound',
        status: 404,
        errorCode,
        traceId: 'trace',
        target,
        message,
      });
  });
  it('maps 404 MemberOrchard.NotFound to orchardNotFound', () => {
    expect(
      parseMaterialConsumptionError(
        new HandledHttpError({ status: 404, errorCode: 'MemberOrchard.NotFound' }),
      ),
    ).toMatchObject({ kind: 'orchardNotFound', message: 'Orchard not found.' });
  });
  it('maps a bare 404 to unknown without a message', () => {
    expect(parseMaterialConsumptionError(new HttpErrorResponse({ status: 404 }))).toMatchObject({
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
    ] satisfies [number, string][])
      expect(
        parseMaterialConsumptionError(new HandledHttpError({ status, traceId: 'trace' })),
      ).toMatchObject({ kind, status, traceId: 'trace', message: null });
  });
  it('maps a raw HttpErrorResponse 400 and 404 with problem details', () => {
    const problem400: ProblemDetails = {
      status: 400,
      traceId: 'trace-400',
      errorCode: 'overall',
      validationErrors: [{ field: 'toDate', code: 'MaterialConsumption.ToDate.BeforeFromDate' }],
    };
    expect(
      parseMaterialConsumptionError(new HttpErrorResponse({ status: 400, error: problem400 })),
    ).toMatchObject({
      kind: 'dateRange',
      status: 400,
      errorCode: 'overall',
      traceId: 'trace-400',
      message: 'The end date must be on or after the start date.',
    });
    const problem404: ProblemDetails = {
      status: 404,
      traceId: 'trace-404',
      errorCode: 'Zone.NotFound',
    };
    expect(
      parseMaterialConsumptionError(new HttpErrorResponse({ status: 404, error: problem404 })),
    ).toMatchObject({
      kind: 'filterTargetNotFound',
      target: 'zoneId',
      status: 404,
      traceId: 'trace-404',
      message: MATERIAL_CONSUMPTION_ERROR_MESSAGES['Zone.NotFound'],
    });
    expect(
      parseMaterialConsumptionError(new HandledHttpError({ status: 404, problem: problem404 })),
    ).toMatchObject({
      kind: 'filterTargetNotFound',
      traceId: 'trace-404',
      errorCode: 'Zone.NotFound',
    });
    expect(parseMaterialConsumptionError(problem400)).toMatchObject({
      kind: 'dateRange',
      traceId: 'trace-400',
    });
  });
  it('returns discarded for cancelled attempts and unknown for other errors', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseMaterialConsumptionError({ name })).toEqual({
        kind: 'discarded',
        status: -1,
        message: null,
      });
      expect(parseMaterialConsumptionError(new HttpErrorResponse({ error: { name } }))).toEqual({
        kind: 'discarded',
        status: -1,
        message: null,
      });
    }
    expect(parseMaterialConsumptionError(new Error('unknown'))).toEqual({
      kind: 'unknown',
      status: 0,
      message: null,
    });
  });
});
