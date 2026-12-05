import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { StockMovementField } from '../models/stock-movement.model';
import {
  parseStockMovementError,
  STOCK_MOVEMENT_ERROR_MESSAGES,
} from './stock-movement-error.util';

describe('parseStockMovementError', () => {
  it('maps PackagePrice.OutOfRange to packagePrice field', () => {
    const code = 'InventoryItem.PackagePrice.OutOfRange';
    const message = STOCK_MOVEMENT_ERROR_MESSAGES[code];

    const fromValidation = parseStockMovementError(
      new ValidationErrors([{ field: 'packagePrice', code }]),
    );
    expect(fromValidation).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { packagePrice: [message] },
      formErrors: [],
    });

    const fromHttp = parseStockMovementError(
      new HandledHttpError({ status: 400, errorCode: code }),
    );
    expect(fromHttp).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { packagePrice: [message] },
      formErrors: [],
    });
  });

  it('maps Amount.OutOfRange to amount field', () => {
    const code = 'InventoryItem.Amount.OutOfRange';
    const message = STOCK_MOVEMENT_ERROR_MESSAGES[code];

    const fromValidation = parseStockMovementError(
      new ValidationErrors([{ field: 'amount', code }]),
    );
    expect(fromValidation).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { amount: [message] },
      formErrors: [],
    });

    const fromHttp = parseStockMovementError(
      new HandledHttpError({ status: 400, errorCode: code }),
    );
    expect(fromHttp).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { amount: [message] },
      formErrors: [],
    });
  });

  it('maps every field code to its control', () => {
    const fieldCodes: [string, StockMovementField][] = [
      ['InventoryItem.ReceivedAt.Required', 'receivedAt'],
      ['InventoryItem.ReceivedAt.OutOfRange', 'receivedAt'],
      ['InventoryItem.PackageQuantity.Required', 'packageQuantity'],
      ['InventoryItem.PackageQuantity.OutOfRange', 'packageQuantity'],
      ['InventoryItem.PackagePrice.Required', 'packagePrice'],
      ['InventoryItem.PackagePrice.OutOfRange', 'packagePrice'],
      ['InventoryItem.PurchasedAt.Required', 'purchasedAt'],
      ['InventoryItem.PurchasedAt.OutOfRange', 'purchasedAt'],
      ['InventoryItem.Quantity.Required', 'quantity'],
      ['InventoryItem.Quantity.OutOfRange', 'quantity'],
      ['InventoryItem.Amount.Required', 'amount'],
      ['InventoryItem.Amount.OutOfRange', 'amount'],
      ['InventoryItem.Note.TooLong', 'note'],
    ];

    for (const [errorCode, field] of fieldCodes) {
      const parsed = parseStockMovementError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {
          [field]: [STOCK_MOVEMENT_ERROR_MESSAGES[errorCode]],
        },
        formErrors: [],
      });
    }
  });

  it('maps ReceiptValueOutOfRange and ToolPurchaseValueOutOfRange to form errors', () => {
    for (const errorCode of [
      'InventoryItem.ReceiptValueOutOfRange',
      'InventoryItem.ToolPurchaseValueOutOfRange',
    ]) {
      const parsed = parseStockMovementError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES[errorCode]],
        fieldErrors: {},
      });
    }
  });

  it('routes unknown fields and empty field to form errors', () => {
    const entries = [
      { field: 'sourceType', code: 'InventoryItem.SourceType.Required' },
      { field: '', code: 'InventoryItem.RowVersion.Required' },
      { field: 'foo', code: 'InventoryItem.InvalidItemType' },
    ];
    const parsed = parseStockMovementError(new ValidationErrors(entries));
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formErrors: [
        STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.SourceType.Required'],
        STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.RowVersion.Required'],
        STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.InvalidItemType'],
      ],
    });
  });

  it('falls back to Invalid value for unknown codes and ignores inherited keys', () => {
    for (const code of ['Future.Code', 'toString', 'constructor']) {
      const parsed = parseStockMovementError(new ValidationErrors([{ field: 'note', code }]));
      expect(parsed.fieldErrors.note).toEqual(['Invalid value.']);

      const parsed400 = parseStockMovementError(
        new HandledHttpError({ status: 400, errorCode: code }),
      );
      expect(parsed400.formErrors).toEqual(['Invalid value.']);
    }
  });

  it('maps ConcurrencyConflict to conflict kind', () => {
    const parsed = parseStockMovementError(
      new HandledHttpError({ status: 409, errorCode: 'Common.ConcurrencyConflict' }),
    );
    expect(parsed).toMatchObject({
      kind: 'conflict',
      status: 409,
      formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES['Common.ConcurrencyConflict']],
      fieldErrors: {},
    });
  });

  it('maps ItemRetired to retired kind', () => {
    const parsed = parseStockMovementError(
      new HandledHttpError({ status: 409, errorCode: 'InventoryItem.ItemRetired' }),
    );
    expect(parsed).toMatchObject({
      kind: 'retired',
      status: 409,
      formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.ItemRetired']],
      fieldErrors: {},
    });
  });

  it('maps MemberOrchard.NotFound to orchardNotFound', () => {
    const parsed = parseStockMovementError(
      new HandledHttpError({ status: 404, errorCode: 'MemberOrchard.NotFound' }),
    );
    expect(parsed).toMatchObject({
      kind: 'orchardNotFound',
      status: 404,
      formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES['MemberOrchard.NotFound']],
      fieldErrors: {},
    });
  });

  it('maps InventoryItem.NotFound and bare 404 to notFound', () => {
    const withCode = parseStockMovementError(
      new HandledHttpError({ status: 404, errorCode: 'InventoryItem.NotFound' }),
    );
    expect(withCode).toMatchObject({
      kind: 'notFound',
      status: 404,
      formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.NotFound']],
      fieldErrors: {},
    });

    const bare = parseStockMovementError(new HttpErrorResponse({ status: 404 }));
    expect(bare).toMatchObject({
      kind: 'notFound',
      status: 404,
      formErrors: [],
      fieldErrors: {},
    });
  });

  it('maps 403 to forbidden and 0 or 5xx to network', () => {
    expect(parseStockMovementError(new HttpErrorResponse({ status: 403 }))).toMatchObject({
      kind: 'forbidden',
      status: 403,
    });
    expect(parseStockMovementError(new HttpErrorResponse({ status: 0 }))).toMatchObject({
      kind: 'network',
      status: 0,
    });
    expect(parseStockMovementError(new HttpErrorResponse({ status: 500 }))).toMatchObject({
      kind: 'network',
      status: 500,
    });
    expect(parseStockMovementError(new HttpErrorResponse({ status: 503 }))).toMatchObject({
      kind: 'network',
      status: 503,
    });
  });

  it('keeps traceId and errorCode from HandledHttpError problem', () => {
    const parsed = parseStockMovementError(
      new HandledHttpError({
        status: 400,
        problem: {
          errorCode: 'InventoryItem.PackagePrice.OutOfRange',
          traceId: 'trace-1234',
        },
      }),
    );
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.PackagePrice.OutOfRange',
      traceId: 'trace-1234',
      fieldErrors: {
        packagePrice: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.PackagePrice.OutOfRange']],
      },
    });
  });

  it('returns discarded for SessionDiscardedError and AttemptCancelledError', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseStockMovementError({ name })).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
      expect(parseStockMovementError(new HttpErrorResponse({ error: { name } }))).toMatchObject({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
    }
  });

  it('parses raw HttpErrorResponse 400 problem+json', () => {
    const problem: ProblemDetails = {
      status: 400,
      validationErrors: [
        { field: 'packageQuantity', code: 'InventoryItem.PackageQuantity.OutOfRange' },
      ],
    };
    const responseObj = new HttpErrorResponse({ status: 400, error: problem });
    expect(parseStockMovementError(responseObj)).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        packageQuantity: [
          STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.PackageQuantity.OutOfRange'],
        ],
      },
      formErrors: [],
    });

    const responseJsonStr = new HttpErrorResponse({
      status: 400,
      error: JSON.stringify({ errorCode: 'InventoryItem.ReceiptValueOutOfRange' }),
    });
    expect(parseStockMovementError(responseJsonStr)).toMatchObject({
      kind: 'validation',
      status: 400,
      formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.ReceiptValueOutOfRange']],
      fieldErrors: {},
    });
  });

  it('maps Note.RequiredForOtherReason to note field', () => {
    const code = 'InventoryItem.Note.RequiredForOtherReason';
    const message = STOCK_MOVEMENT_ERROR_MESSAGES[code];

    const fromValidation = parseStockMovementError(new ValidationErrors([{ field: 'note', code }]));
    expect(fromValidation).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { note: [message] },
      formErrors: [],
    });

    const fromHttp = parseStockMovementError(
      new HandledHttpError({ status: 400, errorCode: code }),
    );
    expect(fromHttp).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { note: [message] },
      formErrors: [],
    });
  });

  it('maps AdjustmentNoChange to physicalQuantity', () => {
    const code = 'InventoryItem.AdjustmentNoChange';
    const message = STOCK_MOVEMENT_ERROR_MESSAGES[code];

    const fromHttp = parseStockMovementError(
      new HandledHttpError({ status: 400, errorCode: code }),
    );
    expect(fromHttp).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { physicalQuantity: [message] },
      formErrors: [],
    });
  });

  it('maps InsufficientSourcePool to quantity', () => {
    const code = 'InventoryItem.InsufficientSourcePool';
    const message = STOCK_MOVEMENT_ERROR_MESSAGES[code];

    const fromHttp = parseStockMovementError(
      new HandledHttpError({ status: 400, errorCode: code }),
    );
    expect(fromHttp).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: { quantity: [message] },
      formErrors: [],
    });
  });

  it('maps InvalidTransition, AdjustmentValueOutOfRange and ToolStatusValueOutOfRange to form errors', () => {
    const codes = [
      'InventoryItem.InvalidTransition',
      'InventoryItem.AdjustmentValueOutOfRange',
      'InventoryItem.ToolStatusValueOutOfRange',
    ];
    for (const errorCode of codes) {
      const parsed = parseStockMovementError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES[errorCode]],
        fieldErrors: {},
      });
    }
  });

  it('maps every UC-071 and UC-072 field code to its control', () => {
    const fieldCodes: [string, StockMovementField][] = [
      ['InventoryItem.PhysicalQuantity.Required', 'physicalQuantity'],
      ['InventoryItem.PhysicalQuantity.OutOfRange', 'physicalQuantity'],
      ['InventoryItem.Reason.Required', 'reason'],
      ['InventoryItem.Reason.InvalidValue', 'reason'],
      ['InventoryItem.FromStatus.Required', 'fromStatus'],
      ['InventoryItem.FromStatus.InvalidValue', 'fromStatus'],
      ['InventoryItem.ToStatus.Required', 'toStatus'],
      ['InventoryItem.ToStatus.InvalidValue', 'toStatus'],
      ['InventoryItem.Note.RequiredForOtherReason', 'note'],
      ['InventoryItem.AdjustmentNoChange', 'physicalQuantity'],
    ];

    for (const [errorCode, field] of fieldCodes) {
      const parsed = parseStockMovementError(new HandledHttpError({ status: 400, errorCode }));
      expect(parsed).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: {
          [field]: [STOCK_MOVEMENT_ERROR_MESSAGES[errorCode]],
        },
        formErrors: [],
      });
    }
  });

  it('accepts physicalQuantity, reason, fromStatus and toStatus validation fields', () => {
    const entries = [
      { field: 'physicalQuantity', code: 'InventoryItem.PhysicalQuantity.Required' },
      { field: 'reason', code: 'InventoryItem.Reason.Required' },
      { field: 'fromStatus', code: 'InventoryItem.FromStatus.Required' },
      { field: 'toStatus', code: 'InventoryItem.ToStatus.Required' },
    ];
    const parsed = parseStockMovementError(new ValidationErrors(entries));
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      fieldErrors: {
        physicalQuantity: [
          STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.PhysicalQuantity.Required'],
        ],
        reason: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.Reason.Required']],
        fromStatus: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.FromStatus.Required']],
        toStatus: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.ToStatus.Required']],
      },
      formErrors: [],
    });
  });

  it('maps receipt package size codes to their controls', () => {
    const pairs: [string, StockMovementField][] = [
      ['InventoryItem.PackageUnitId.Required', 'packageUnitId'],
      ['InventoryItem.PackageUnitId.InvalidValue', 'packageUnitId'],
      ['InventoryItem.QuantityPerPackage.Required', 'quantityPerPackage'],
      ['InventoryItem.QuantityPerPackage.OutOfRange', 'quantityPerPackage'],
    ];

    for (const [code, field] of pairs) {
      const expectedMessage = STOCK_MOVEMENT_ERROR_MESSAGES[code];
      const fromValidation = parseStockMovementError(new ValidationErrors([{ field, code }]));
      expect(fromValidation).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: { [field]: [expectedMessage] },
        formErrors: [],
      });

      const fromHttp = parseStockMovementError(
        new HandledHttpError({ status: 400, errorCode: code }),
      );
      expect(fromHttp).toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: { [field]: [expectedMessage] },
        formErrors: [],
      });
    }
  });

  it('maps a domain InvalidPackageSize 400 to stock units per package', () => {
    const code = 'InventoryItem.InvalidPackageSize';
    const message = STOCK_MOVEMENT_ERROR_MESSAGES[code];
    const parsed = parseStockMovementError(new HandledHttpError({ status: 400, errorCode: code }));
    expect(parsed).toMatchObject({
      kind: 'validation',
      fieldErrors: { quantityPerPackage: [message] },
      formErrors: [],
    });
  });

  it('keeps the dialog open for a retired or missing package unit', () => {
    const cases: [string, number][] = [
      ['InventoryItem.PackageUnitInactive', 409],
      ['Unit.NotFound', 404],
    ];

    for (const [code, status] of cases) {
      const message = STOCK_MOVEMENT_ERROR_MESSAGES[code];
      const parsed = parseStockMovementError(new HandledHttpError({ status, errorCode: code }));
      expect(parsed).toMatchObject({
        kind: 'packageUnit',
        fieldErrors: { packageUnitId: [message] },
        formErrors: [],
      });
    }
  });

  it('still maps a missing item 404 to notFound', () => {
    const parsed = parseStockMovementError(
      new HandledHttpError({ status: 404, errorCode: 'InventoryItem.NotFound' }),
    );
    expect(parsed).toMatchObject({
      kind: 'notFound',
      formErrors: ['The item no longer exists.'],
    });
  });

  it('accepts packageUnitId and quantityPerPackage validation fields', () => {
    const parsed = parseStockMovementError(
      new ValidationErrors([
        { field: 'packageUnitId', code: 'X.Unknown' },
        { field: 'quantityPerPackage', code: 'X.Unknown' },
      ]),
    );
    expect(parsed).toMatchObject({
      kind: 'validation',
      fieldErrors: {
        packageUnitId: ['Invalid value.'],
        quantityPerPackage: ['Invalid value.'],
      },
      formErrors: [],
    });
  });
});
