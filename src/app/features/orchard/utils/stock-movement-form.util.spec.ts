import { InventoryItemDto } from '@api/models/inventory-item-dto';
import {
  ADJUSTMENT_QUANTITY_MAX,
  RECEIPT_SOURCE_TYPE,
  RECEIPT_VALUE_MAX,
  STOCK_ADJUSTMENT_REASONS,
  TOOL_AMOUNT_MAX,
  TOOL_QUANTITY_MAX,
} from '../constants/stock-movement.constants';
import {
  MaterialReceiptFormValue,
  StockAdjustmentFormValue,
  ToolPurchaseFormValue,
  ToolStatusChangeFormValue,
} from '../models/stock-movement.model';
import {
  allowedTargets,
  estimateReceipt,
  estimateToolUnitPrice,
  hasAtMostDecimals,
  isExactStockQuantity,
  isInFuture,
  isNoteRequired,
  isValidPhysicalQuantity,
  isValidReceiptValue,
  isValidToolAmount,
  isValidToolQuantity,
  maxTransferQuantity,
  previewStockAdjustment,
  previewToolStatusChange,
  receiptPackageSizeError,
  toMaterialReceiptRequest,
  toStockAdjustmentRequest,
  toToolPurchaseRequest,
  toToolStatusChangeRequest,
  toolPoolQuantity,
} from './stock-movement-form.util';

describe('stock movement form mapping', () => {
  const receiptForm: MaterialReceiptFormValue = {
    receivedAt: new Date(Date.UTC(2026, 10, 9, 14, 30)),
    packageQuantity: 10,
    packagePrice: 50_000,
    packageUnitId: null,
    quantityPerPackage: null,
    note: 'Initial receipt',
  };

  const toolForm: ToolPurchaseFormValue = {
    purchasedAt: new Date(Date.UTC(2026, 10, 9, 14, 30)),
    quantity: 5,
    amount: 250_000,
    note: 'Tool set',
  };

  it('toMaterialReceiptRequest always sends PrivatePurchase', () => {
    const request = toMaterialReceiptRequest(receiptForm, '+/AQ==');
    expect(request.sourceType).toBe('PrivatePurchase');
    expect(request.sourceType).toBe(RECEIPT_SOURCE_TYPE);
  });

  it('trims note and sends null when blank', () => {
    const receiptBlank = toMaterialReceiptRequest({ ...receiptForm, note: '   ' }, '+/AQ==');
    expect(receiptBlank.note).toBeNull();
    const receiptTrimmed = toMaterialReceiptRequest({ ...receiptForm, note: '  a  ' }, '+/AQ==');
    expect(receiptTrimmed.note).toBe('a');

    const toolBlank = toToolPurchaseRequest({ ...toolForm, note: '   ' }, '+/AQ==');
    expect(toolBlank.note).toBeNull();
    const toolTrimmed = toToolPurchaseRequest({ ...toolForm, note: '  a  ' }, '+/AQ==');
    expect(toolTrimmed.note).toBe('a');
  });

  it('sends receivedAt as UTC ISO string', () => {
    const receipt = toMaterialReceiptRequest(receiptForm, '+/AQ==');
    expect(receipt.receivedAt).toBe('2026-11-09T14:30:00.000Z');

    const tool = toToolPurchaseRequest(toolForm, '+/AQ==');
    expect(tool.purchasedAt).toBe('2026-11-09T14:30:00.000Z');
  });

  it('passes rowVersion through unchanged', () => {
    const receipt = toMaterialReceiptRequest(receiptForm, 'token-123');
    expect(receipt.rowVersion).toBe('token-123');

    const tool = toToolPurchaseRequest(toolForm, 'token-456');
    expect(tool.rowVersion).toBe('token-456');
  });

  it('toToolPurchaseRequest has no sourceType', () => {
    const request = toToolPurchaseRequest(toolForm, '+/AQ==');
    expect('sourceType' in request).toBe(false);
  });

  it('hasAtMostDecimals rejects 5 decimals for receipts', () => {
    expect(hasAtMostDecimals(1.00001, 4)).toBe(false);
    expect(hasAtMostDecimals(1.0001, 4)).toBe(true);
    expect(hasAtMostDecimals(NaN, 4)).toBe(false);
    expect(hasAtMostDecimals(Infinity, 4)).toBe(false);
  });

  it('isValidReceiptValue rejects 0, negatives, values above the max and null', () => {
    expect(isValidReceiptValue(0)).toBe(false);
    expect(isValidReceiptValue(-1)).toBe(false);
    expect(isValidReceiptValue(RECEIPT_VALUE_MAX + 0.0001)).toBe(false);
    expect(isValidReceiptValue(null)).toBe(false);
  });

  it('isValidReceiptValue accepts the max', () => {
    expect(isValidReceiptValue(RECEIPT_VALUE_MAX)).toBe(true);
    expect(isValidReceiptValue(10.5)).toBe(true);
  });

  it('isValidToolQuantity rejects 0, decimals and values above int32', () => {
    expect(isValidToolQuantity(0)).toBe(false);
    expect(isValidToolQuantity(1.5)).toBe(false);
    expect(isValidToolQuantity(TOOL_QUANTITY_MAX + 1)).toBe(false);
    expect(isValidToolQuantity(-5)).toBe(false);
    expect(isValidToolQuantity(null)).toBe(false);
  });

  it('isValidToolQuantity accepts 1 and the max', () => {
    expect(isValidToolQuantity(1)).toBe(true);
    expect(isValidToolQuantity(TOOL_QUANTITY_MAX)).toBe(true);
  });

  it('accepts amount 0 for tool purchase', () => {
    expect(isValidToolAmount(0)).toBe(true);
    expect(isValidToolAmount(0.001)).toBe(false);
    expect(isValidToolAmount(-1)).toBe(false);
    expect(isValidToolAmount(TOOL_AMOUNT_MAX)).toBe(true);
  });

  it('isInFuture compares against now', () => {
    const now = new Date('2026-11-09T10:00:00.000Z');
    expect(isInFuture(now, now)).toBe(false);
    expect(isInFuture(new Date(now.getTime() + 1), now)).toBe(true);
    expect(isInFuture(new Date(now.getTime() - 1), now)).toBe(false);
  });

  it('isExactStockQuantity detects quantities needing more than 4 decimals', () => {
    expect(isExactStockQuantity(1.25, 0.333)).toBe(false);
    expect(isExactStockQuantity(4, 50)).toBe(true);
    expect(isExactStockQuantity(1.5, 0.5)).toBe(true);
    expect(isExactStockQuantity(99_999_999_999.9999, 1)).toBe(true);
  });

  it('estimateReceipt multiplies by factor and price', () => {
    expect(estimateReceipt(2, 50_000, 25)).toEqual({
      stockQuantity: 50,
      totalCost: 100_000,
      stockUnitCost: 2_000,
    });
  });

  it('estimateReceipt uses the receipt package size for quantity and cost per stock unit', () => {
    expect(estimateReceipt(4, 500_000, 25)).toEqual({
      stockQuantity: 100,
      totalCost: 2_000_000,
      stockUnitCost: 20_000,
    });
  });

  it('toMaterialReceiptRequest omits the package size when the item default is used', () => {
    const request = toMaterialReceiptRequest(receiptForm, 'v');
    expect('packageUnitId' in request).toBe(false);
    expect('quantityPerPackage' in request).toBe(false);
  });

  it('toMaterialReceiptRequest sends the package unit and size together', () => {
    const request = toMaterialReceiptRequest(
      { ...receiptForm, packageUnitId: 'unit-bag', quantityPerPackage: 25 },
      'v',
    );
    expect(request).toMatchObject({
      packageUnitId: 'unit-bag',
      quantityPerPackage: 25,
    });
  });

  it('toMaterialReceiptRequest sends neither field when only one is set', () => {
    const onlyUnit = toMaterialReceiptRequest({ ...receiptForm, packageUnitId: 'unit-bag' }, 'v');
    expect('packageUnitId' in onlyUnit).toBe(false);
    expect('quantityPerPackage' in onlyUnit).toBe(false);

    const onlySize = toMaterialReceiptRequest({ ...receiptForm, quantityPerPackage: 25 }, 'v');
    expect('packageUnitId' in onlySize).toBe(false);
    expect('quantityPerPackage' in onlySize).toBe(false);
  });

  it('receiptPackageSizeError flags a size other than 1 only for the stock unit', () => {
    expect(receiptPackageSizeError('kg', 'kg', 2)).toBe(true);
    expect(receiptPackageSizeError('kg', 'kg', 1)).toBe(false);
    expect(receiptPackageSizeError('kg', 'kg', null)).toBe(false);
    expect(receiptPackageSizeError('bag', 'kg', 2)).toBe(false);
    expect(receiptPackageSizeError(null, 'kg', 2)).toBe(false);
  });

  it('estimateToolUnitPrice returns null for quantity 0', () => {
    expect(estimateToolUnitPrice(100_000, 0)).toBeNull();
    expect(estimateToolUnitPrice(100_000, 2)).toBe(50_000);
  });

  it('isValidPhysicalQuantity accepts 0 and the max', () => {
    expect(isValidPhysicalQuantity(0)).toBe(true);
    expect(isValidPhysicalQuantity(ADJUSTMENT_QUANTITY_MAX)).toBe(true);
    expect(isValidPhysicalQuantity(12.3456)).toBe(true);
  });

  it('isValidPhysicalQuantity rejects negatives, 5 decimals, values above the max and null', () => {
    expect(isValidPhysicalQuantity(-1)).toBe(false);
    expect(isValidPhysicalQuantity(1.00001)).toBe(false);
    expect(isValidPhysicalQuantity(ADJUSTMENT_QUANTITY_MAX + 0.0001)).toBe(false);
    expect(isValidPhysicalQuantity(null)).toBe(false);
  });

  it('previewStockAdjustment computes delta and available exactly', () => {
    const preview1 = previewStockAdjustment(0.3, 0.1, 0);
    expect(preview1.delta).toBe(0.2);
    expect(preview1.availableAfter).toBe(0.3);

    const preview2 = previewStockAdjustment(30, 150, 40);
    expect(preview2.delta).toBe(-120);
    expect(preview2.availableAfter).toBe(-10);
  });

  it('previewStockAdjustment flags no change when physical equals on-hand', () => {
    const preview1 = previewStockAdjustment(150, 150, 40);
    expect(preview1.noChange).toBe(true);

    const preview2 = previewStockAdjustment(0.3, 0.1 + 0.2, 0);
    expect(preview2.noChange).toBe(true);

    const preview3 = previewStockAdjustment(150.0001, 150, 40);
    expect(preview3.noChange).toBe(false);
  });

  it('previewStockAdjustment flags negative available when physical is below reserved', () => {
    const preview1 = previewStockAdjustment(30, 150, 40);
    expect(preview1.negativeAvailable).toBe(true);

    const preview2 = previewStockAdjustment(40, 150, 40);
    expect(preview2.negativeAvailable).toBe(false);

    const preview3 = previewStockAdjustment(50, 150, 40);
    expect(preview3.negativeAvailable).toBe(false);
  });

  it('isNoteRequired only for Other', () => {
    for (const reason of STOCK_ADJUSTMENT_REASONS) {
      if (reason === 'Other') {
        expect(isNoteRequired(reason)).toBe(true);
      } else {
        expect(isNoteRequired(reason)).toBe(false);
      }
    }
    expect(isNoteRequired(null)).toBe(false);
  });

  it('toStockAdjustmentRequest trims note and sends null when blank', () => {
    const baseForm: StockAdjustmentFormValue = {
      physicalQuantity: 15,
      reason: 'CountDifference',
      note: 'Normal count',
    };
    const req1 = toStockAdjustmentRequest({ ...baseForm, note: '   ' }, 'row-1');
    expect(req1).toEqual({
      physicalQuantity: 15,
      reason: 'CountDifference',
      note: null,
      rowVersion: 'row-1',
    });

    const req2 = toStockAdjustmentRequest({ ...baseForm, note: '  a  ' }, 'row-2');
    expect(req2.note).toBe('a');
    expect(req2.rowVersion).toBe('row-2');

    const reqZero = toStockAdjustmentRequest({ ...baseForm, physicalQuantity: 0 }, 'row-3');
    expect(reqZero.physicalQuantity).toBe(0);
  });

  it('allowedTargets follows the 7-pair matrix', () => {
    expect(allowedTargets('Available')).toEqual(['Damaged', 'Lost', 'Retired']);
    expect(allowedTargets('Damaged')).toEqual(['Available', 'Retired']);
    expect(allowedTargets('Lost')).toEqual(['Available', 'Retired']);
    const totalPairs =
      allowedTargets('Available').length +
      allowedTargets('Damaged').length +
      allowedTargets('Lost').length;
    expect(totalPairs).toBe(7);
  });

  it('allowedTargets returns empty for Retired and null', () => {
    expect(allowedTargets('Retired')).toEqual([]);
    expect(allowedTargets(null)).toEqual([]);
  });

  it('toolPoolQuantity maps each pool to its DTO field', () => {
    const item = makeItem({
      availableQuantity: 11,
      damagedQuantity: 22,
      lostQuantity: 33,
      retiredQuantity: 44,
    });
    expect(toolPoolQuantity(item, 'Available')).toBe(11);
    expect(toolPoolQuantity(item, 'Damaged')).toBe(22);
    expect(toolPoolQuantity(item, 'Lost')).toBe(33);
    expect(toolPoolQuantity(item, 'Retired')).toBe(44);
  });

  it('maxTransferQuantity floors decimal pools and returns 0 below 1', () => {
    const decimalItem = makeItem({
      availableQuantity: 2.5,
      damagedQuantity: 0.4,
      lostQuantity: -1,
      retiredQuantity: 10,
    });
    expect(maxTransferQuantity(decimalItem, 'Available')).toBe(2);
    expect(maxTransferQuantity(decimalItem, 'Damaged')).toBe(0);
    expect(maxTransferQuantity(decimalItem, 'Lost')).toBe(0);
    expect(maxTransferQuantity(decimalItem, null)).toBe(0);
  });

  it('previewToolStatusChange returns before and after for both pools', () => {
    const item = makeItem({
      availableQuantity: 3,
      damagedQuantity: 1,
    });
    const preview = previewToolStatusChange(item, 'Available', 'Damaged', 2);
    expect(preview).toEqual({
      from: { pool: 'Available', before: 3, after: 1 },
      to: { pool: 'Damaged', before: 1, after: 3 },
    });
  });

  it('previewToolStatusChange returns null for invalid pairs, null inputs and non-positive quantity', () => {
    const item = makeItem({
      availableQuantity: 5,
      damagedQuantity: 2,
      lostQuantity: 1,
      retiredQuantity: 0,
    });
    expect(previewToolStatusChange(item, 'Damaged', 'Lost', 1)).toBeNull();
    expect(previewToolStatusChange(item, 'Retired', 'Available', 1)).toBeNull();
    expect(previewToolStatusChange(item, 'Available', 'Available', 1)).toBeNull();
    expect(previewToolStatusChange(item, 'Available', 'Damaged', 0)).toBeNull();
    expect(previewToolStatusChange(item, 'Available', 'Damaged', -1)).toBeNull();
    expect(previewToolStatusChange(item, null, 'Damaged', 1)).toBeNull();
    expect(previewToolStatusChange(item, 'Available', null, 1)).toBeNull();
    expect(previewToolStatusChange(item, 'Available', 'Damaged', null)).toBeNull();
  });

  it('toToolStatusChangeRequest maps fields and trims note', () => {
    const form: ToolStatusChangeFormValue = {
      fromStatus: 'Available',
      toStatus: 'Damaged',
      quantity: 3,
      note: '  Damaged on site  ',
    };
    const req = toToolStatusChangeRequest(form, 'row-999');
    expect(req).toEqual({
      fromStatus: 'Available',
      toStatus: 'Damaged',
      quantity: 3,
      note: 'Damaged on site',
      rowVersion: 'row-999',
    });

    const blankReq = toToolStatusChangeRequest({ ...form, note: '   ' }, 'row-999');
    expect(blankReq.note).toBeNull();
  });
});

/**
 * Creates an InventoryItemDto test fixture with optional property overrides.
 * @param overrides - Partial properties to overwrite on default fixture.
 * @returns {InventoryItemDto} Fully populated InventoryItemDto instance.
 */
function makeItem(overrides: Partial<InventoryItemDto> = {}): InventoryItemDto {
  return {
    id: 'item-1',
    orchardId: 'orchard-1',
    itemName: 'Sample Tool',
    itemType: 'ReusableTool',
    status: 'Active',
    stockUnitId: 'unit-1',
    stockUnitName: 'Piece',
    conversionFactor: 1,
    conversionFactorLocked: false,
    onHandQuantity: 10,
    availableQuantity: 5,
    reservedQuantity: 2,
    damagedQuantity: 2,
    lostQuantity: 1,
    retiredQuantity: 0,
    weightedAverageCost: 100_000,
    inputProductId: null,
    inputProductName: null,
    purchasePackage: null,
    purchasePackageUnitId: null,
    purchasePackageUnitName: null,
    rowVersion: 'token-123',
    ...overrides,
  };
}
