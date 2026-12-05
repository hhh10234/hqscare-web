import { StockAdjustmentReason } from '@api/models/stock-adjustment-reason';
import { ToolStatusTransitionPool } from '@api/models/tool-status-transition-pool';

/** Adjustment reason without the generator's null member. */
export type AdjustmentReason = NonNullable<StockAdjustmentReason>;

/** Tool status pool selectable in UC-072, without the generator's null member. */
export type ToolPool = NonNullable<ToolStatusTransitionPool>;

export interface MaterialReceiptFormValue {
  receivedAt: Date;
  packageQuantity: number;
  packagePrice: number;
  /** Package unit of this receipt; null together with `quantityPerPackage` uses the item's default package. */
  packageUnitId: string | null;
  /** Stock units in one package of this receipt; null together with `packageUnitId` uses the item's conversion factor. */
  quantityPerPackage: number | null;
  note: string;
}

export interface ToolPurchaseFormValue {
  purchasedAt: Date;
  quantity: number;
  amount: number;
  note: string;
}

export interface StockAdjustmentFormValue {
  physicalQuantity: number;
  reason: AdjustmentReason;
  note: string;
}

export interface ToolStatusChangeFormValue {
  fromStatus: ToolPool;
  toStatus: ToolPool;
  quantity: number;
  note: string;
}

export interface StockAdjustmentPreview {
  readonly delta: number;
  readonly availableAfter: number;
  readonly noChange: boolean;
  readonly negativeAvailable: boolean;
}

export interface ToolPoolChange {
  readonly pool: ToolPool;
  readonly before: number;
  readonly after: number;
}

export interface ToolStatusPreview {
  readonly from: ToolPoolChange;
  readonly to: ToolPoolChange;
}

export type StockMovementField =
  | 'receivedAt'
  | 'packageQuantity'
  | 'packagePrice'
  | 'packageUnitId'
  | 'quantityPerPackage'
  | 'purchasedAt'
  | 'quantity'
  | 'amount'
  | 'physicalQuantity'
  | 'reason'
  | 'fromStatus'
  | 'toStatus'
  | 'note';

export type StockMovementErrorKind =
  | 'validation'
  | 'retired'
  | 'packageUnit'
  | 'conflict'
  | 'notFound'
  | 'orchardNotFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

export interface ParsedStockMovementError {
  readonly kind: StockMovementErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly fieldErrors: Readonly<Partial<Record<StockMovementField, readonly string[]>>>;
  readonly formErrors: readonly string[];
}

export type StockMovementResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ParsedStockMovementError };

export interface ReceiptEstimate {
  readonly stockQuantity: number;
  readonly totalCost: number;
  readonly stockUnitCost: number;
}
