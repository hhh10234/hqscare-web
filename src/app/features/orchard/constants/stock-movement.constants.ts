import { MovementSourceType } from '@api/models/movement-source-type';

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
