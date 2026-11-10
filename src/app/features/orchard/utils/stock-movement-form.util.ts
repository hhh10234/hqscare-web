import { RecordMaterialStockReceiptRequest } from '@api/models/record-material-stock-receipt-request';
import { RecordToolPurchaseRequest } from '@api/models/record-tool-purchase-request';
import {
  RECEIPT_DECIMALS,
  RECEIPT_SOURCE_TYPE,
  RECEIPT_VALUE_MAX,
  TOOL_AMOUNT_DECIMALS,
  TOOL_AMOUNT_MAX,
  TOOL_QUANTITY_MAX,
} from '../constants/stock-movement.constants';
import {
  MaterialReceiptFormValue,
  ReceiptEstimate,
  ToolPurchaseFormValue,
} from '../models/stock-movement.model';

/**
 * Validates whether a numeric value has at most the specified decimal places.
 * @param value - Number to test.
 * @param decimals - Maximum allowed fractional digits.
 * @returns {boolean} True if the value has at most the specified fractional precision.
 */
export function hasAtMostDecimals(value: number, decimals: number): boolean {
  return Number.isFinite(value) && Number(value.toFixed(decimals)) === value;
}

/**
 * Validates a positive material receipt value (quantity or package price) within bounds and precision.
 * @param value - Receipt quantity or unit price, or null if empty.
 * @returns {boolean} True if the value is within limits and has at most 4 decimal places.
 */
export function isValidReceiptValue(value: number | null): boolean {
  return (
    value !== null &&
    value > 0 &&
    value <= RECEIPT_VALUE_MAX &&
    hasAtMostDecimals(value, RECEIPT_DECIMALS)
  );
}

/**
 * Validates tool purchase quantity as a positive 32-bit integer.
 * @param value - Entered tool count, or null if empty.
 * @returns {boolean} True if the value is an integer between 1 and 2,147,483,647.
 */
export function isValidToolQuantity(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= TOOL_QUANTITY_MAX;
}

/**
 * Validates total purchase amount for tools (allows zero for gifts or zero-cost items).
 * @param value - Entered total amount, or null if empty.
 * @returns {boolean} True if the value is non-negative and has at most 2 decimal places.
 */
export function isValidToolAmount(value: number | null): boolean {
  return (
    value !== null &&
    value >= 0 &&
    value <= TOOL_AMOUNT_MAX &&
    hasAtMostDecimals(value, TOOL_AMOUNT_DECIMALS)
  );
}

/**
 * Checks if the specified date is in the future compared to the reference timestamp.
 * @param date - Date to test.
 * @param now - Reference current time.
 * @returns {boolean} True if the tested date is strictly after now.
 */
export function isInFuture(date: Date, now: Date): boolean {
  return date.getTime() > now.getTime();
}

/**
 * Scales a 4-decimal float into an exact 10^4 integer BigInt representation.
 * @param value - Non-negative number with at most 4 fractional digits.
 * @returns {bigint} Scaled integer as BigInt.
 */
function toScaledBigInt(value: number): bigint {
  return BigInt(value.toFixed(4).replace('.', ''));
}

/**
 * Checks whether the product of package quantity and conversion factor fits in 4 decimal places.
 * @param packageQuantity - Positive package quantity.
 * @param conversionFactor - Positive item conversion factor.
 * @returns {boolean} True if the product has at most 4 decimal places.
 */
export function isExactStockQuantity(packageQuantity: number, conversionFactor: number): boolean {
  const q = toScaledBigInt(packageQuantity);
  const f = toScaledBigInt(conversionFactor);
  return (q * f) % 10_000n === 0n;
}

/**
 * Estimates stock quantity addition and total receipt cost for preview purposes.
 * @param packageQuantity - Package quantity entered in the form.
 * @param packagePrice - Price per package entered in the form.
 * @param conversionFactor - Item conversion factor to stock unit.
 * @returns {ReceiptEstimate} Display estimate of stock added and total cost.
 */
export function estimateReceipt(
  packageQuantity: number,
  packagePrice: number,
  conversionFactor: number,
): ReceiptEstimate {
  return {
    stockQuantity: packageQuantity * conversionFactor,
    totalCost: packageQuantity * packagePrice,
  };
}

/**
 * Calculates estimated unit price for a tool purchase.
 * @param amount - Total purchase amount.
 * @param quantity - Purchased tool quantity.
 * @returns {number | null} Computed unit price or null when quantity is zero or invalid.
 */
export function estimateToolUnitPrice(amount: number, quantity: number): number | null {
  return quantity > 0 ? amount / quantity : null;
}

/**
 * Maps form values and concurrency token to the backend material stock receipt request payload.
 * @param value - Validated form input.
 * @param rowVersion - Concurrency token from the inventory item.
 * @returns {RecordMaterialStockReceiptRequest} Request payload for the API.
 */
export function toMaterialReceiptRequest(
  value: MaterialReceiptFormValue,
  rowVersion: string,
): RecordMaterialStockReceiptRequest {
  return {
    receivedAt: value.receivedAt.toISOString(),
    packageQuantity: value.packageQuantity,
    packagePrice: value.packagePrice,
    sourceType: RECEIPT_SOURCE_TYPE,
    note: value.note.trim() || null,
    rowVersion,
  };
}

/**
 * Maps form values and concurrency token to the backend tool purchase request payload.
 * @param value - Validated form input.
 * @param rowVersion - Concurrency token from the inventory item.
 * @returns {RecordToolPurchaseRequest} Request payload for the API.
 */
export function toToolPurchaseRequest(
  value: ToolPurchaseFormValue,
  rowVersion: string,
): RecordToolPurchaseRequest {
  return {
    purchasedAt: value.purchasedAt.toISOString(),
    quantity: value.quantity,
    amount: value.amount,
    note: value.note.trim() || null,
    rowVersion,
  };
}
