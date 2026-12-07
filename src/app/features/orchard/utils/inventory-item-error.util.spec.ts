import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { InventoryItemErrorKind } from '../models/inventory-item.model';
import {
  INVENTORY_ITEM_ERROR_MESSAGES,
  parseInventoryItemError,
} from './inventory-item-error.util';

describe('parseInventoryItemError', () => {
  it('maps ProductAlreadyMapped to inputProductId with kind mapping', () => {
    const errorCode = 'InventoryItem.ProductAlreadyMapped';
    expect(parseInventoryItemError(new HandledHttpError({ status: 409, errorCode }))).toMatchObject(
      {
        kind: 'mapping',
        fieldErrors: { inputProductId: [INVENTORY_ITEM_ERROR_MESSAGES[errorCode]] },
        reloadLookups: false,
      },
    );
  });

  it('flags reloadLookups for inactive or missing product and unit', () => {
    for (const errorCode of [
      'InventoryItem.InputProductInactive',
      'InputProduct.NotFound',
      'InventoryItem.StockUnitInactive',
    ]) {
      const product =
        errorCode === 'InventoryItem.InputProductInactive' || errorCode === 'InputProduct.NotFound';
      const parsed = parseInventoryItemError(
        new HandledHttpError({ status: errorCode.endsWith('NotFound') ? 404 : 409, errorCode }),
      );
      expect(parsed).toMatchObject({
        kind: product ? 'mapping' : 'unit',
        reloadLookups: true,
        fieldErrors: {
          [product ? 'inputProductId' : 'stockUnitId']: [INVENTORY_ITEM_ERROR_MESSAGES[errorCode]],
        },
      });
    }
  });

  it('maps UnitCannotBeChanged to stockUnitId with kind unitLocked', () => {
    expect(
      parseInventoryItemError(
        new HandledHttpError({ status: 409, errorCode: 'InventoryItem.UnitCannotBeChanged' }),
      ),
    ).toMatchObject({
      kind: 'unitLocked',
      fieldErrors: {
        stockUnitId: [INVENTORY_ITEM_ERROR_MESSAGES['InventoryItem.UnitCannotBeChanged']],
      },
      reloadLookups: false,
    });
  });

  it('maps MemberOrchard.NotFound to orchardNotFound and ItemRetired to retired', () => {
    const cases: [string, InventoryItemErrorKind, number][] = [
      ['MemberOrchard.NotFound', 'orchardNotFound', 404],
      ['InventoryItem.ItemRetired', 'retired', 409],
      ['InventoryItem.AlreadyRetired', 'statusChanged', 409],
      ['InventoryItem.AlreadyActive', 'statusChanged', 409],
      ['Common.ConcurrencyConflict', 'conflict', 409],
      ['InventoryItem.NotFound', 'notFound', 404],
    ];
    for (const [errorCode, kind, status] of cases) {
      expect(parseInventoryItemError(new HandledHttpError({ status, errorCode }))).toMatchObject({
        kind,
        status,
        formErrors: [INVENTORY_ITEM_ERROR_MESSAGES[errorCode]],
        reloadLookups: false,
      });
    }
  });

  it('maps every validation control and routes unknown fields to the form', () => {
    const entries = [
      { field: 'itemType', code: 'InventoryItem.ItemType.Required' },
      { field: 'itemType', code: 'InventoryItem.ItemType.InvalidValue' },
      { field: 'itemName', code: 'InventoryItem.ItemName.Required' },
      { field: 'itemName', code: 'InventoryItem.ItemName.TooLong' },
      { field: 'stockUnitId', code: 'InventoryItem.StockUnitId.Required' },
      { field: 'inputProductId', code: 'InventoryItem.InputProductId.InvalidValue' },
      {
        field: 'purchasePackageUnitId',
        code: 'InventoryItem.PurchasePackageUnitId.InvalidValue',
      },
      { field: 'conversionFactor', code: 'InventoryItem.ConversionFactor.OutOfRange' },
      { field: 'rowVersion', code: 'InventoryItem.RowVersion.Required' },
      { field: '', code: 'Unknown.Code' },
      { field: 'items[0].itemName' },
    ];
    const parsed = parseInventoryItemError(
      new ValidationErrors(entries, { errorCode: 'Common.ValidationFailed', traceId: 'trace-1' }),
    );
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      traceId: 'trace-1',
      reloadLookups: false,
    });
    for (const field of [
      'itemType',
      'itemName',
      'stockUnitId',
      'inputProductId',
      'purchasePackageUnitId',
      'conversionFactor',
    ]) {
      expect(parsed.fieldErrors).toHaveProperty(field);
    }
    expect(parsed.fieldErrors.purchasePackageUnitId).toEqual([
      'The selected package unit is invalid.',
    ]);
    expect(parsed.fieldErrors.itemName).toEqual([
      'Item name is required.',
      'Item name must not exceed 150 characters.',
    ]);
    expect(parsed.formErrors).toEqual([
      'The item version is missing or invalid. Reload and try again.',
      'Invalid value.',
      'Invalid value.',
    ]);
  });

  it('routes domain 400 codes to their control or form banner', () => {
    for (const errorCode of [
      'InventoryItem.ItemNameRequired',
      'InventoryItem.InvalidConversionFactor',
    ]) {
      const problem = { status: 400, errorCode } satisfies ProblemDetails;
      for (const error of [
        problem,
        new ValidationErrors([], problem),
        new HttpErrorResponse({ status: 400, error: problem }),
        new HandledHttpError({ status: 400, errorCode }),
      ]) {
        expect(parseInventoryItemError(error)).toMatchObject({
          kind: 'validation',
          formErrors: [],
          fieldErrors: {
            [errorCode === 'InventoryItem.ItemNameRequired' ? 'itemName' : 'conversionFactor']: [
              INVENTORY_ITEM_ERROR_MESSAGES[errorCode],
            ],
          },
        });
      }
    }
    for (const errorCode of [
      'InventoryItem.InvalidItemType',
      'InventoryItem.RowVersion.Required',
      'InventoryItem.RowVersion.InvalidFormat',
    ]) {
      expect(parseInventoryItemError({ status: 400, errorCode })).toMatchObject({
        formErrors: [INVENTORY_ITEM_ERROR_MESSAGES[errorCode]],
      });
    }
  });

  it('never uses the backend message text', () => {
    const problem = {
      status: 400,
      title: 'BACKEND_SENTINEL',
      detail: 'BACKEND_SENTINEL',
      validationErrors: [{ field: 'itemName', code: 'toString', message: 'BACKEND_SENTINEL' }],
    } satisfies ProblemDetails;
    for (const error of [
      new ValidationErrors(problem.validationErrors, problem),
      new HttpErrorResponse({ status: 400, error: problem }),
      new HandledHttpError({ status: 409, problem, message: 'BACKEND_SENTINEL' }),
      problem,
    ]) {
      expect(JSON.stringify(parseInventoryItemError(error))).not.toContain('BACKEND_SENTINEL');
    }
    expect(parseInventoryItemError(problem).fieldErrors.itemName).toEqual(['Invalid value.']);
    expect(
      parseInventoryItemError({ status: 400, errors: { stockUnitId: ['BACKEND_SENTINEL'] } })
        .fieldErrors.stockUnitId,
    ).toEqual(['Invalid value.']);
  });

  it('handles HTTP fallbacks, metadata precedence, JSON payloads and discarded requests', () => {
    const cases: [number, InventoryItemErrorKind][] = [
      [404, 'notFound'],
      [403, 'forbidden'],
      [0, 'network'],
      [503, 'network'],
      [429, 'unknown'],
    ];
    for (const [status, kind] of cases) {
      expect(parseInventoryItemError(new HttpErrorResponse({ status }))).toMatchObject({
        status,
        kind,
        reloadLookups: false,
      });
    }
    expect(
      parseInventoryItemError(
        new HandledHttpError({
          status: 409,
          errorCode: 'Common.ConcurrencyConflict',
          traceId: 'outer',
          problem: { errorCode: 'InventoryItem.ItemRetired', traceId: 'inner' },
        }),
      ),
    ).toMatchObject({ kind: 'conflict', traceId: 'outer' });
    expect(
      parseInventoryItemError(
        new HttpErrorResponse({
          status: 404,
          error: JSON.stringify({ errorCode: 'MemberOrchard.NotFound' }),
        }),
      ),
    ).toMatchObject({ kind: 'orchardNotFound' });
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      for (const error of [{ name }, new HttpErrorResponse({ error: { name } })])
        expect(parseInventoryItemError(error)).toMatchObject({ kind: 'discarded', status: -1 });
    }
    expect(parseInventoryItemError(new Error('private'))).toMatchObject({
      kind: 'unknown',
      formErrors: [],
    });
    expect(parseInventoryItemError({ status: 400, errorCode: 'Future.Code' })).toMatchObject({
      kind: 'validation',
      formErrors: ['Invalid value.'],
    });
  });

  it('shows a missing unit on the banner and reloads lookups', () => {
    expect(
      parseInventoryItemError(new HandledHttpError({ status: 404, errorCode: 'Unit.NotFound' })),
    ).toMatchObject({
      kind: 'unit',
      reloadLookups: true,
      fieldErrors: {},
      formErrors: [INVENTORY_ITEM_ERROR_MESSAGES['Unit.NotFound']],
    });
  });

  it('maps PackageUnitInactive to the package unit and reloads lookups', () => {
    const code = 'InventoryItem.PackageUnitInactive';
    expect(
      parseInventoryItemError(new HandledHttpError({ status: 409, errorCode: code })),
    ).toMatchObject({
      kind: 'unit',
      reloadLookups: true,
      fieldErrors: { purchasePackageUnitId: [INVENTORY_ITEM_ERROR_MESSAGES[code]] },
      formErrors: [],
    });
  });

  it('maps ConversionFactorLocked to conversionFactor with kind factorLocked', () => {
    const code = 'InventoryItem.ConversionFactorLocked';
    expect(
      parseInventoryItemError(new HandledHttpError({ status: 409, errorCode: code })),
    ).toMatchObject({
      kind: 'factorLocked',
      fieldErrors: { conversionFactor: [INVENTORY_ITEM_ERROR_MESSAGES[code]] },
      formErrors: [],
      reloadLookups: false,
    });
  });

  it('maps DuplicateName to itemName with kind duplicateName', () => {
    const code = 'InventoryItem.DuplicateName';
    expect(
      parseInventoryItemError(new HandledHttpError({ status: 409, errorCode: code })),
    ).toMatchObject({
      kind: 'duplicateName',
      fieldErrors: { itemName: [INVENTORY_ITEM_ERROR_MESSAGES[code]] },
      formErrors: [],
    });
  });

  it('routes a domain InvalidPackageSize 400 to the conversion factor', () => {
    const code = 'InventoryItem.InvalidPackageSize';
    expect(
      parseInventoryItemError(new HandledHttpError({ status: 400, errorCode: code })),
    ).toMatchObject({
      kind: 'validation',
      fieldErrors: { conversionFactor: [INVENTORY_ITEM_ERROR_MESSAGES[code]] },
    });
  });

  it('maps new validation codes to their message keys', () => {
    const code = 'InventoryItem.ConversionFactor.RequiresPackageUnit';
    const parsed = parseInventoryItemError(
      new ValidationErrors([{ field: 'conversionFactor', code, message: 'x' }], {
        errorCode: 'Common.ValidationFailed',
      }),
    );
    expect(parsed.fieldErrors.conversionFactor).toEqual([INVENTORY_ITEM_ERROR_MESSAGES[code]]);
  });

  it('no longer maps the removed PurchasePackage.TooLong code', () => {
    const parsed = parseInventoryItemError(
      new ValidationErrors(
        [{ field: 'itemName', code: 'InventoryItem.PurchasePackage.TooLong', message: 'x' }],
        { errorCode: 'Common.ValidationFailed' },
      ),
    );
    expect(parsed.fieldErrors.itemName).toEqual(['Invalid value.']);
  });
});
