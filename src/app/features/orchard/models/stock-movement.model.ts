export interface MaterialReceiptFormValue {
  receivedAt: Date;
  packageQuantity: number;
  packagePrice: number;
  note: string;
}

export interface ToolPurchaseFormValue {
  purchasedAt: Date;
  quantity: number;
  amount: number;
  note: string;
}

export type StockMovementField =
  | 'receivedAt'
  | 'packageQuantity'
  | 'packagePrice'
  | 'purchasedAt'
  | 'quantity'
  | 'amount'
  | 'note';

export type StockMovementErrorKind =
  | 'validation'
  | 'retired'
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
}
