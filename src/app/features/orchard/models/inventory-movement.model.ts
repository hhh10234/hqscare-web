import { MovementType } from '@api/models/movement-type';
import { ToolStatus } from '@api/models/tool-status';

/** Tool status shown in movement history, without the generator's null member. */
export type MovementToolStatus = NonNullable<ToolStatus>;

/** Direction of a movement relative to the item's on-hand stock. */
export type MovementDirection = 'in' | 'out' | 'neutral';

/** Date filter controls of the movement history dialog. */
export type MovementField = 'fromDate' | 'toDate';

export interface MovementDateRange {
  fromDate: Date | null;
  toDate: Date | null;
}

export interface MovementPoolChange {
  readonly from: MovementToolStatus;
  readonly to: MovementToolStatus;
}

export interface MovementRow {
  readonly id: string;
  readonly movementDate: string;
  readonly type: MovementType;
  readonly direction: MovementDirection;
  /** Absolute quantity in the stock unit; the sign is carried by `direction`. */
  readonly quantity: number;
  readonly poolChange: MovementPoolChange | null;
  readonly unitPrice: number | null;
  readonly amount: number | null;
  readonly packageQuantity: number | null;
  /** Package unit name of a receipt recorded with a structured package; null for older receipts and cooperative handovers. */
  readonly packageUnitName: string | null;
  /** Stock units per package of the receipt; null when the backend did not record it. */
  readonly quantityPerPackage: number | null;
  /** English-text i18n key of the movement source. */
  readonly sourceLabel: string;
  /** Adjustment reason: an English-text i18n key when `reasonIsKey`, otherwise raw backend text; null when absent. */
  readonly reason: string | null;
  readonly reasonIsKey: boolean;
  readonly note: string | null;
}

export interface StockWarning {
  readonly negativeOnHand: boolean;
  readonly shortage: boolean;
  /** Positive amount below zero of on-hand stock; 0 when not negative. */
  readonly onHandDeficit: number;
  /** Positive amount below zero of available stock; 0 when not negative. */
  readonly availableDeficit: number;
}

export interface MovementFieldError {
  readonly field: MovementField;
  /** English-text i18n key. */
  readonly message: string;
}

export type MovementHistoryErrorKind =
  'discarded' | 'validation' | 'notFound' | 'orchardNotFound' | 'forbidden' | 'network' | 'unknown';

export interface ParsedMovementHistoryError {
  readonly kind: MovementHistoryErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  /** First message per date field (English-text i18n keys). */
  readonly fieldErrors: Partial<Record<MovementField, string>>;
  /** Form-level message key, or null when the dialog should show only its generic error title. */
  readonly formError: string | null;
}
