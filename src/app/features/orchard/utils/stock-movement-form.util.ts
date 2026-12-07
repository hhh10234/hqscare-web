import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { RecordMaterialStockReceiptRequest } from '@api/models/record-material-stock-receipt-request';
import { RecordStockAdjustmentRequest } from '@api/models/record-stock-adjustment-request';
import { RecordToolPurchaseRequest } from '@api/models/record-tool-purchase-request';
import { RecordToolStatusChangeRequest } from '@api/models/record-tool-status-change-request';
import {
  ADJUSTMENT_DECIMALS,
  ADJUSTMENT_QUANTITY_MAX,
  RECEIPT_DECIMALS,
  RECEIPT_SOURCE_TYPE,
  RECEIPT_VALUE_MAX,
  TOOL_AMOUNT_DECIMALS,
  TOOL_AMOUNT_MAX,
  TOOL_QUANTITY_MAX,
  TOOL_STATUS_TRANSITIONS,
} from '../constants/stock-movement.constants';
import {
  AdjustmentReason,
  MaterialReceiptFormValue,
  ReceiptEstimate,
  StockAdjustmentFormValue,
  StockAdjustmentPreview,
  ToolPool,
  ToolPurchaseFormValue,
  ToolStatusChangeFormValue,
  ToolStatusPreview,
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
 * Validates a positive material receipt value (package quantity, package price or stock units per package) within bounds and precision.
 * @param value - Receipt quantity, package price or stock units per package, or null if empty.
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
 * @param value - Finite number with at most 4 fractional digits.
 * @returns {bigint} Scaled integer as BigInt.
 */
function toScaledBigInt(value: number): bigint {
  return BigInt(value.toFixed(4).replace('.', ''));
}

/**
 * Adds two 4-decimal numbers exactly using BigInt scaling.
 * @param a - First summand.
 * @param b - Second summand.
 * @returns {number} Exact sum as number.
 */
function addExact(a: number, b: number): number {
  return Number(toScaledBigInt(a) + toScaledBigInt(b)) / 10_000;
}

/**
 * Subtracts two 4-decimal numbers exactly using BigInt scaling.
 * @param a - Minuend.
 * @param b - Subtrahend.
 * @returns {number} Exact difference as number.
 */
function subtractExact(a: number, b: number): number {
  return Number(toScaledBigInt(a) - toScaledBigInt(b)) / 10_000;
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
 * Checks the receipt package size rule: a package unit equal to the stock unit must hold exactly one stock unit.
 * @param packageUnitId - Selected receipt package unit id, or null.
 * @param stockUnitId - Stock unit id of the item.
 * @param quantityPerPackage - Entered stock units per package, or null.
 * @returns {boolean} True when the package unit is the stock unit and the size is set to a value other than 1.
 */
export function receiptPackageSizeError(
  packageUnitId: string | null,
  stockUnitId: string,
  quantityPerPackage: number | null,
): boolean {
  return packageUnitId === stockUnitId && quantityPerPackage !== null && quantityPerPackage !== 1;
}

/**
 * Estimates stock quantity, total cost and cost per stock unit of a receipt for preview purposes.
 * @param packageQuantity - Package quantity entered in the form.
 * @param packagePrice - Price per package entered in the form.
 * @param quantityPerPackage - Stock units in one package: the receipt's own package size or the item conversion factor.
 * @returns {ReceiptEstimate} Display estimate of stock added, total cost and cost per stock unit.
 */
export function estimateReceipt(
  packageQuantity: number,
  packagePrice: number,
  quantityPerPackage: number,
): ReceiptEstimate {
  return {
    stockQuantity: packageQuantity * quantityPerPackage,
    totalCost: packageQuantity * packagePrice,
    stockUnitCost: packagePrice / quantityPerPackage,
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
 * Sends the receipt package size only when both the package unit and the stock units per package are set.
 * @param value - Validated form input.
 * @param rowVersion - Concurrency token from the inventory item.
 * @returns {RecordMaterialStockReceiptRequest} Request payload for the API.
 */
export function toMaterialReceiptRequest(
  value: MaterialReceiptFormValue,
  rowVersion: string,
): RecordMaterialStockReceiptRequest {
  const request: RecordMaterialStockReceiptRequest = {
    receivedAt: value.receivedAt.toISOString(),
    packageQuantity: value.packageQuantity,
    packagePrice: value.packagePrice,
    sourceType: RECEIPT_SOURCE_TYPE,
    note: value.note.trim() || null,
    rowVersion,
  };
  if (value.packageUnitId === null || value.quantityPerPackage === null) {
    return request;
  }
  return {
    ...request,
    packageUnitId: value.packageUnitId,
    quantityPerPackage: value.quantityPerPackage,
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

/**
 * Validates a physical stock adjustment quantity within bounds and precision.
 * @param value - Counted quantity, or null if empty.
 * @returns {boolean} True if the value is non-negative, at most the maximum ceiling, and has at most 4 decimal places.
 */
export function isValidPhysicalQuantity(value: number | null): boolean {
  return (
    value !== null &&
    value >= 0 &&
    value <= ADJUSTMENT_QUANTITY_MAX &&
    hasAtMostDecimals(value, ADJUSTMENT_DECIMALS)
  );
}

/**
 * Computes preview quantities and flags for a physical stock adjustment.
 * @param physicalQuantity - Counted physical quantity.
 * @param onHandQuantity - Current on-hand quantity.
 * @param reservedQuantity - Reserved quantity held for tasks.
 * @returns {StockAdjustmentPreview} Computed delta, projected available stock, and state flags.
 */
export function previewStockAdjustment(
  physicalQuantity: number,
  onHandQuantity: number,
  reservedQuantity: number,
): StockAdjustmentPreview {
  const delta = subtractExact(physicalQuantity, onHandQuantity);
  const availableAfter = subtractExact(physicalQuantity, reservedQuantity);
  const noChange = delta === 0;
  const negativeAvailable = availableAfter < 0;
  return {
    delta,
    availableAfter,
    noChange,
    negativeAvailable,
  };
}

/**
 * Determines whether a note is mandatory for the specified adjustment reason.
 * @param reason - Selected adjustment reason, or null if none selected.
 * @returns {boolean} True if the reason requires an explanatory note (Other).
 */
export function isNoteRequired(reason: AdjustmentReason | null): boolean {
  return reason === 'Other';
}

/**
 * Maps form values and concurrency token to the backend stock adjustment request payload.
 * @param value - Validated form input.
 * @param rowVersion - Concurrency token from the inventory item.
 * @returns {RecordStockAdjustmentRequest} Request payload for the API.
 */
export function toStockAdjustmentRequest(
  value: StockAdjustmentFormValue,
  rowVersion: string,
): RecordStockAdjustmentRequest {
  return {
    physicalQuantity: value.physicalQuantity,
    reason: value.reason,
    note: value.note.trim() || null,
    rowVersion,
  };
}

/**
 * Extracts the current quantity for a specific tool status pool from an inventory item.
 * @param item - Inventory item DTO.
 * @param pool - Tool status pool.
 * @returns {number} Current quantity in the specified pool.
 */
export function toolPoolQuantity(item: InventoryItemDto, pool: ToolPool): number {
  switch (pool) {
    case 'Available':
      return item.availableQuantity;
    case 'Damaged':
      return item.damagedQuantity;
    case 'Lost':
      return item.lostQuantity;
    case 'Retired':
      return item.retiredQuantity;
  }
}

/**
 * Returns allowed destination pools for a given source tool status pool.
 * @param from - Selected source pool, or null if not yet chosen.
 * @returns {readonly ToolPool[]} Allowed destination pools according to transition rules.
 */
export function allowedTargets(from: ToolPool | null): readonly ToolPool[] {
  return from === null ? [] : TOOL_STATUS_TRANSITIONS[from];
}

/**
 * Calculates the maximum whole number of tools that can be transitioned from the source pool.
 * @param item - Inventory item DTO.
 * @param from - Selected source pool, or null.
 * @returns {number} Maximum allowable transfer count as a non-negative integer.
 */
export function maxTransferQuantity(item: InventoryItemDto, from: ToolPool | null): number {
  if (from === null) {
    return 0;
  }
  return Math.max(0, Math.min(Math.floor(toolPoolQuantity(item, from)), TOOL_QUANTITY_MAX));
}

/**
 * Computes preview quantities for a tool status transition.
 * @param item - Inventory item DTO.
 * @param from - Source tool status pool.
 * @param to - Destination tool status pool.
 * @param quantity - Desired transfer quantity.
 * @returns {ToolStatusPreview | null} Before and after quantities for both pools, or null if inputs are invalid.
 */
export function previewToolStatusChange(
  item: InventoryItemDto,
  from: ToolPool | null,
  to: ToolPool | null,
  quantity: number | null,
): ToolStatusPreview | null {
  if (
    from === null ||
    to === null ||
    quantity === null ||
    quantity <= 0 ||
    !allowedTargets(from).includes(to)
  ) {
    return null;
  }
  const b1 = toolPoolQuantity(item, from);
  const b2 = toolPoolQuantity(item, to);
  return {
    from: { pool: from, before: b1, after: subtractExact(b1, quantity) },
    to: { pool: to, before: b2, after: addExact(b2, quantity) },
  };
}

/**
 * Maps form values and concurrency token to the backend tool status change request payload.
 * @param value - Validated form input.
 * @param rowVersion - Concurrency token from the inventory item.
 * @returns {RecordToolStatusChangeRequest} Request payload for the API.
 */
export function toToolStatusChangeRequest(
  value: ToolStatusChangeFormValue,
  rowVersion: string,
): RecordToolStatusChangeRequest {
  return {
    quantity: value.quantity,
    fromStatus: value.fromStatus,
    toStatus: value.toStatus,
    note: value.note.trim() || null,
    rowVersion,
  };
}
