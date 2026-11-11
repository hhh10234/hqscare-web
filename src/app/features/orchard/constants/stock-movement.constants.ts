import { MovementSourceType } from '@api/models/movement-source-type';
import { AdjustmentReason, ToolPool } from '../models/stock-movement.model';

export const STOCK_MOVEMENT_LIMITS = { note: 500 } as const;
export const RECEIPT_DECIMALS = 4;

/**
 * Upper bound for package quantity and package price in material receipts.
 * The backend supports decimal(18,4) with a higher ceiling, but client validation caps
 * at 99 999 999 999.9999 to guarantee exact representation within JavaScript Number (below 2^53),
 * which is more than sufficient for orchard operations. The backend remains authoritative (*.OutOfRange).
 */
export const RECEIPT_VALUE_MAX = 99_999_999_999.9999;

export const TOOL_AMOUNT_DECIMALS = 2;

/**
 * Upper bound for tool purchase total amount.
 * The backend supports decimal(18,2) with a higher ceiling, but client validation caps
 * at 9 999 999 999 999.99 to guarantee exact representation within JavaScript Number (below 2^53),
 * which is more than sufficient for orchard operations. The backend remains authoritative (*.OutOfRange).
 */
export const TOOL_AMOUNT_MAX = 9_999_999_999_999.99;

export const TOOL_QUANTITY_MAX = 2_147_483_647;

/**
 * Fixed source type for consumable receipts in UC-069.
 * The backend currently accepts only PrivatePurchase; cooperative intake is handled in a separate use case.
 */
export const RECEIPT_SOURCE_TYPE: MovementSourceType = 'PrivatePurchase';

/**
 * Maximum decimal places allowed for physical quantity adjustments.
 */
export const ADJUSTMENT_DECIMALS = 4;

/**
 * Upper bound for physical quantity in stock adjustments.
 * The backend supports decimal(18,4) with a higher ceiling, but client validation caps
 * at 99 999 999 999.9999 to guarantee exact representation within JavaScript Number (below 2^53),
 * which is more than sufficient for orchard operations. The backend remains authoritative (*.OutOfRange).
 */
export const ADJUSTMENT_QUANTITY_MAX = 99_999_999_999.9999;

/**
 * Stock adjustment reasons supported by the backend in UC-071.
 */
export const STOCK_ADJUSTMENT_REASONS: readonly AdjustmentReason[] = [
  'CountDifference',
  'Spoilage',
  'Damaged',
  'Lost',
  'UnrecordedPriorUsage',
  'DataEntryCorrection',
  'Other',
];

/**
 * English-text i18n keys for stock adjustment reasons.
 */
export const STOCK_ADJUSTMENT_REASON_LABELS: Readonly<Record<AdjustmentReason, string>> = {
  CountDifference: 'Count difference',
  Spoilage: 'Spoiled or expired',
  Damaged: 'Damaged goods',
  Lost: 'Lost or missing',
  UnrecordedPriorUsage: 'Used earlier but not recorded',
  DataEntryCorrection: 'Data entry correction',
  Other: 'Other reason',
};

/**
 * Source pools eligible for status transitions in UC-072 (Retired has no outgoing transitions so it is excluded).
 */
export const TOOL_SOURCE_POOLS: readonly ToolPool[] = ['Available', 'Damaged', 'Lost'];

/**
 * Valid transitions between tool status pools in UC-072 (7 valid pairs; Reserved is managed by care tasks only; Retired is a terminal state).
 */
export const TOOL_STATUS_TRANSITIONS: Readonly<Record<ToolPool, readonly ToolPool[]>> = {
  Available: ['Damaged', 'Lost', 'Retired'],
  Damaged: ['Available', 'Retired'],
  Lost: ['Available', 'Retired'],
  Retired: [],
};

/**
 * English-text i18n keys for tool status pools.
 */
export const TOOL_POOL_LABELS: Readonly<Record<ToolPool, string>> = {
  Available: 'Available',
  Damaged: 'Damaged',
  Lost: 'Lost',
  Retired: 'Disposed',
};
