import { MovementSourceType } from '@api/models/movement-source-type';
import { MovementType } from '@api/models/movement-type';
import { MovementToolStatus } from '../models/inventory-movement.model';

/**
 * Fixed page size for the movement history dialog (20 items per page according to D4).
 */
export const MOVEMENT_PAGE_SIZE = 20;

/**
 * English-text i18n keys for movement types.
 */
export const MOVEMENT_TYPE_LABELS: Readonly<Record<MovementType, string>> = {
  Receipt: 'Stock receipt',
  ReceiptCorrection: 'Receipt price correction',
  ToolPurchase: 'Tool purchase',
  Reservation: 'Reservation',
  Release: 'Reservation release',
  Consumption: 'Consumption',
  Return: 'Return to stock',
  Adjustment: 'Stock count adjustment',
  ToolStatusChange: 'Tool status change',
};

/**
 * Severity assigned to each movement type tag in UI presentation.
 */
export const MOVEMENT_TYPE_SEVERITY: Readonly<
  Record<MovementType, 'success' | 'warn' | 'info' | 'secondary'>
> = {
  Receipt: 'success',
  ReceiptCorrection: 'info',
  ToolPurchase: 'success',
  Return: 'success',
  Consumption: 'warn',
  Adjustment: 'info',
  Reservation: 'secondary',
  Release: 'secondary',
  ToolStatusChange: 'secondary',
};

/**
 * English-text i18n keys for tool status pools in movement history.
 */
export const MOVEMENT_TOOL_STATUS_LABELS: Readonly<Record<MovementToolStatus, string>> = {
  Available: 'Available',
  Reserved: 'Reserved',
  InUse: 'In use by tasks',
  Damaged: 'Damaged',
  Lost: 'Lost',
  Retired: 'Disposed',
};

/**
 * English-text i18n keys for movement source types.
 */
export const MOVEMENT_SOURCE_LABELS: Readonly<Record<MovementSourceType, string>> = {
  PrivatePurchase: 'Private purchase',
  CooperativeHandover: 'Cooperative handover',
  TaskUsage: 'Task usage',
  StockCorrection: 'Stock correction',
};

/**
 * Earliest date the backend accepts for the movement filter (2000-01-01, local midnight).
 * @returns {Date} A new Date instance so callers cannot mutate a shared value.
 */
export function movementDateMin(): Date {
  return new Date(2000, 0, 1);
}

/**
 * Latest date the backend accepts for the movement filter (2100-12-31, local midnight).
 * @returns {Date} A new Date instance so callers cannot mutate a shared value.
 */
export function movementDateMax(): Date {
  return new Date(2100, 11, 31);
}
