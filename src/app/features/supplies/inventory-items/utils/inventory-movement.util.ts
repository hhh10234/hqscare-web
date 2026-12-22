import { InventoryItemsGetMovements$Params } from '@api/fn/inventory-items/inventory-items-get-movements';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { InventoryMovementResponse as InventoryMovementDto } from '@api/models/inventory-movement-response';
import { MovementType } from '@api/models/movement-type';
import {
  MOVEMENT_PAGE_SIZE,
  MOVEMENT_SOURCE_LABELS,
  movementDateMax,
  movementDateMin,
} from '../constants/inventory-movement.constants';
import { STOCK_ADJUSTMENT_REASON_LABELS } from '@core/inventory/constants/stock-movement.constants';
import {
  MovementDateRange,
  MovementDirection,
  MovementFieldError,
  MovementRow,
  StockWarning,
} from '../models/inventory-movement.model';
import { AdjustmentReason } from '@core/inventory/models/stock-movement.model';
import { MOVEMENT_HISTORY_ERROR_MESSAGES } from './inventory-movement-error.util';

/**
 * Computes an integer scalar representing a calendar date (YYYYMMDD) ignoring time components.
 * @param date - Date instance to convert.
 * @returns {number} Numeric date representation for equality and comparison checks.
 */
function dayNumber(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/**
 * Type guard for supported stock adjustment reasons, guarded against inherited prototype keys.
 * @param value - Candidate reason string from backend movement data.
 * @returns {boolean} True if the value matches a known stock adjustment reason.
 */
function isAdjustmentReason(value: string): value is AdjustmentReason {
  return Object.prototype.hasOwnProperty.call(STOCK_ADJUSTMENT_REASON_LABELS, value);
}

/**
 * Determines the movement direction relative to physical on-hand stock.
 * @param type - Movement type defined by backend domain models.
 * @param quantity - Delta quantity of the movement.
 * @returns {MovementDirection} Direction classification ('in', 'out', or 'neutral').
 */
export function movementDirection(type: MovementType, quantity: number): MovementDirection {
  switch (type) {
    case 'Receipt':
    case 'ToolPurchase':
    case 'Return':
      return 'in';
    case 'Consumption':
      return 'out';
    case 'Adjustment':
      return quantity > 0 ? 'in' : quantity < 0 ? 'out' : 'neutral';
    case 'ReceiptCorrection':
    case 'Reservation':
    case 'Release':
    case 'ToolStatusChange':
      return 'neutral';
  }
}

/**
 * Transforms an inventory movement DTO from the API into a table display row.
 * @param dto - Raw movement data from the backend.
 * @returns {MovementRow} Normalized row model for table rendering.
 */
export function toMovementRow(dto: InventoryMovementDto): MovementRow {
  const direction = movementDirection(dto.movementType, dto.quantity);
  const poolChange =
    dto.fromToolStatus !== null && dto.toToolStatus !== null
      ? { from: dto.fromToolStatus, to: dto.toToolStatus }
      : null;

  let reason: string | null = null;
  let reasonIsKey = false;
  if (dto.reason !== null) {
    if (isAdjustmentReason(dto.reason)) {
      reason = STOCK_ADJUSTMENT_REASON_LABELS[dto.reason];
      reasonIsKey = true;
    } else {
      reason = dto.reason;
      reasonIsKey = false;
    }
  }

  return {
    id: dto.id,
    movementDate: dto.movementDate,
    type: dto.movementType,
    direction,
    quantity: Math.abs(dto.quantity),
    poolChange,
    unitPrice: dto.unitPrice,
    amount: dto.amount,
    packageQuantity: dto.packageQuantity,
    sourceLabel: MOVEMENT_SOURCE_LABELS[dto.sourceType],
    reason,
    reasonIsKey,
    note: dto.note,
  };
}

/**
 * Formats a Date object into a yyyy-MM-dd date query string using local date parts.
 * Avoids toISOString to prevent date shifts across time zones.
 * @param date - Date to format.
 * @returns {string} Formatted yyyy-MM-dd date string.
 */
export function toDateParam(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validates a movement history date range filter against supported boundaries and logical ordering.
 * @param range - Date range with optional fromDate and toDate.
 * @returns {MovementFieldError | null} Validation error description, or null if valid.
 */
export function validateDateRange(range: MovementDateRange): MovementFieldError | null {
  const minDay = dayNumber(movementDateMin());
  const maxDay = dayNumber(movementDateMax());

  if (range.fromDate !== null) {
    const fromDay = dayNumber(range.fromDate);
    if (fromDay < minDay || fromDay > maxDay) {
      return {
        field: 'fromDate',
        message: MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.FromDate.OutOfRange'],
      };
    }
  }

  if (range.toDate !== null) {
    const toDay = dayNumber(range.toDate);
    if (toDay < minDay || toDay > maxDay) {
      return {
        field: 'toDate',
        message: MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.ToDate.OutOfRange'],
      };
    }
  }

  if (range.fromDate !== null && range.toDate !== null) {
    if (dayNumber(range.toDate) < dayNumber(range.fromDate)) {
      return {
        field: 'toDate',
        message: MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.ToDate.BeforeFromDate'],
      };
    }
  }

  return null;
}

/**
 * Constructs the query parameter object for fetching inventory movements.
 * Omits date keys entirely when they are null to avoid sending undefined values.
 * @param orchardId - Identifier of the active orchard.
 * @param itemId - Identifier of the target inventory item.
 * @param range - Applied date filter range.
 * @param pageIndex - Zero-based pagination page index.
 * @returns {InventoryItemsGetMovements$Params} API query parameters.
 */
export function buildMovementsQuery(
  orchardId: string,
  itemId: string,
  range: MovementDateRange,
  pageIndex: number,
): InventoryItemsGetMovements$Params {
  const query: InventoryItemsGetMovements$Params = {
    orchardId,
    itemId,
    pageNumber: pageIndex + 1,
    pageSize: MOVEMENT_PAGE_SIZE,
  };

  if (range.fromDate !== null) {
    query.fromDate = toDateParam(range.fromDate);
  }
  if (range.toDate !== null) {
    query.toDate = toDateParam(range.toDate);
  }

  return query;
}

/**
 * Computes warning flags and stock deficits from an inventory item DTO.
 * @param item - Target inventory item data.
 * @returns {StockWarning} Calculated warning flags and deficits.
 */
export function stockWarning(item: InventoryItemDto): StockWarning {
  const negativeOnHand = item.onHandQuantity < 0;
  const shortage = item.availableQuantity < 0;

  return {
    negativeOnHand,
    shortage,
    onHandDeficit: negativeOnHand ? -item.onHandQuantity : 0,
    availableDeficit: shortage ? -item.availableQuantity : 0,
  };
}
