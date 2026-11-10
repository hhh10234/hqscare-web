import {
  RECEIPT_SOURCE_TYPE,
  RECEIPT_VALUE_MAX,
  TOOL_AMOUNT_MAX,
  TOOL_QUANTITY_MAX,
} from '../constants/stock-movement.constants';
import { MaterialReceiptFormValue, ToolPurchaseFormValue } from '../models/stock-movement.model';
import {
  estimateReceipt,
  estimateToolUnitPrice,
  hasAtMostDecimals,
  isExactStockQuantity,
  isInFuture,
  isValidReceiptValue,
  isValidToolAmount,
  isValidToolQuantity,
  toMaterialReceiptRequest,
  toToolPurchaseRequest,
} from './stock-movement-form.util';

describe('stock movement form mapping', () => {
  const receiptForm: MaterialReceiptFormValue = {
    receivedAt: new Date(Date.UTC(2026, 10, 9, 14, 30)),
    packageQuantity: 10,
    packagePrice: 50_000,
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
    });
  });

  it('estimateToolUnitPrice returns null for quantity 0', () => {
    expect(estimateToolUnitPrice(100_000, 0)).toBeNull();
    expect(estimateToolUnitPrice(100_000, 2)).toBe(50_000);
  });
});
