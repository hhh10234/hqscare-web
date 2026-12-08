import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import {
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import {
  ParsedStockMovementError,
  StockMovementErrorKind,
  StockMovementField,
} from '../models/stock-movement.model';

export const STOCK_MOVEMENT_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'InventoryItem.ReceivedAt.Required': 'Receipt time is required.',
  'InventoryItem.ReceivedAt.OutOfRange': 'Receipt time cannot be in the future.',
  'InventoryItem.PackageQuantity.Required': 'Package quantity is required.',
  'InventoryItem.PackageQuantity.OutOfRange':
    'Package quantity must be greater than 0 with at most 4 decimal places.',
  'InventoryItem.PackagePrice.Required': 'Package price is required.',
  'InventoryItem.PackagePrice.OutOfRange':
    'Package price must be greater than 0 with at most 4 decimal places.',
  'InventoryItem.PackageUnitId.Required': 'Choose a package unit.',
  'InventoryItem.PackageUnitId.InvalidValue': 'The selected package unit is invalid.',
  'InventoryItem.QuantityPerPackage.Required': 'Stock units per package is required.',
  'InventoryItem.QuantityPerPackage.OutOfRange':
    'Stock units per package must be greater than 0 with at most 4 decimal places.',
  'InventoryItem.InvalidPackageSize':
    'When the package unit is the stock unit, stock units per package must be 1.',
  'InventoryItem.PackageUnitInactive': 'The package unit was just retired. Choose another unit.',
  'Unit.NotFound': 'The selected unit no longer exists. Choose another unit.',
  'InventoryItem.PurchasedAt.Required': 'Purchase time is required.',
  'InventoryItem.PurchasedAt.OutOfRange': 'Purchase time cannot be in the future.',
  'InventoryItem.Quantity.Required': 'Quantity is required.',
  'InventoryItem.Quantity.OutOfRange': 'Quantity must be a whole number of at least 1.',
  'InventoryItem.Amount.Required': 'Total amount is required.',
  'InventoryItem.Amount.OutOfRange':
    'Total amount must be 0 or more with at most 2 decimal places.',
  'InventoryItem.Note.TooLong': 'Note must not exceed 500 characters.',
  'InventoryItem.SourceType.Required': 'The receipt source is invalid. Reload and try again.',
  'InventoryItem.SourceType.InvalidValue': 'The receipt source is invalid. Reload and try again.',
  'InventoryItem.RowVersion.Required':
    'The item version is missing or invalid. Reload and try again.',
  'InventoryItem.RowVersion.InvalidFormat':
    'The item version is missing or invalid. Reload and try again.',
  'InventoryItem.InvalidItemType': 'This action is not available for this item type.',
  'InventoryItem.InvalidConversionFactor':
    "The item's conversion factor is invalid. Edit the item, then try again.",
  'InventoryItem.InvalidReceiptPrice': 'The package price is invalid for this item.',
  'InventoryItem.ReceiptValueOutOfRange':
    'The received quantity or total value is out of range. Check the package quantity and price.',
  'InventoryItem.InvalidToolQuantity': 'The quantity is invalid for this tool.',
  'InventoryItem.InvalidToolPrice': 'The total amount is invalid for this tool.',
  'InventoryItem.ToolPurchaseValueOutOfRange':
    'The purchase value is out of range. Check the quantity and total amount.',
  'InventoryItem.PhysicalQuantity.Required': 'Physical quantity is required.',
  'InventoryItem.PhysicalQuantity.OutOfRange':
    'Physical quantity must be 0 or more with at most 4 decimal places.',
  'InventoryItem.Reason.Required': 'Choose an adjustment reason.',
  'InventoryItem.Reason.InvalidValue': 'Choose an adjustment reason.',
  'InventoryItem.Note.RequiredForOtherReason': 'Enter a note when the reason is Other.',
  'InventoryItem.AdjustmentNoChange':
    'The physical quantity equals the current stock. There is nothing to adjust.',
  'InventoryItem.AdjustmentValueOutOfRange':
    'The adjustment is outside the range the system can store. Check the physical quantity.',
  'InventoryItem.FromStatus.Required': 'Choose the current status.',
  'InventoryItem.FromStatus.InvalidValue': 'Choose the current status.',
  'InventoryItem.ToStatus.Required': 'Choose the new status.',
  'InventoryItem.ToStatus.InvalidValue': 'Choose the new status.',
  'InventoryItem.InvalidTransition': 'This status change is not allowed. Choose another pair.',
  'InventoryItem.InsufficientSourcePool': 'The quantity exceeds the tools in the selected status.',
  'InventoryItem.ToolStatusValueOutOfRange':
    'The status change is outside the range the system can store.',
  'InventoryItem.ItemRetired': 'This item was retired. Recording is no longer available.',
  'InventoryItem.NotFound': 'The item no longer exists.',
  'MemberOrchard.NotFound': 'Orchard not found.',
  'Common.ConcurrencyConflict':
    'The item was just changed. Check the latest figures, then save again.',
};

const FIELD_BY_CODE: Readonly<Record<string, StockMovementField>> = {
  'InventoryItem.ReceivedAt.Required': 'receivedAt',
  'InventoryItem.ReceivedAt.OutOfRange': 'receivedAt',
  'InventoryItem.PackageQuantity.Required': 'packageQuantity',
  'InventoryItem.PackageQuantity.OutOfRange': 'packageQuantity',
  'InventoryItem.PackagePrice.Required': 'packagePrice',
  'InventoryItem.PackagePrice.OutOfRange': 'packagePrice',
  'InventoryItem.PackageUnitId.Required': 'packageUnitId',
  'InventoryItem.PackageUnitId.InvalidValue': 'packageUnitId',
  'InventoryItem.QuantityPerPackage.Required': 'quantityPerPackage',
  'InventoryItem.QuantityPerPackage.OutOfRange': 'quantityPerPackage',
  'InventoryItem.InvalidPackageSize': 'quantityPerPackage',
  'InventoryItem.PurchasedAt.Required': 'purchasedAt',
  'InventoryItem.PurchasedAt.OutOfRange': 'purchasedAt',
  'InventoryItem.Quantity.Required': 'quantity',
  'InventoryItem.Quantity.OutOfRange': 'quantity',
  'InventoryItem.Amount.Required': 'amount',
  'InventoryItem.Amount.OutOfRange': 'amount',
  'InventoryItem.PhysicalQuantity.Required': 'physicalQuantity',
  'InventoryItem.PhysicalQuantity.OutOfRange': 'physicalQuantity',
  'InventoryItem.AdjustmentNoChange': 'physicalQuantity',
  'InventoryItem.Reason.Required': 'reason',
  'InventoryItem.Reason.InvalidValue': 'reason',
  'InventoryItem.Note.RequiredForOtherReason': 'note',
  'InventoryItem.FromStatus.Required': 'fromStatus',
  'InventoryItem.FromStatus.InvalidValue': 'fromStatus',
  'InventoryItem.ToStatus.Required': 'toStatus',
  'InventoryItem.ToStatus.InvalidValue': 'toStatus',
  'InventoryItem.InsufficientSourcePool': 'quantity',
  'InventoryItem.Note.TooLong': 'note',
};

/**
 * Looks up only explicit wire codes, including protection against inherited object properties.
 * @param code - Backend wire code, if present.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(STOCK_MOVEMENT_ERROR_MESSAGES, code)
    ? STOCK_MOVEMENT_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Looks up the form field mapped to an error code when no structured validation entries are present.
 * @param code - Backend error code, if present.
 * @returns {StockMovementField | undefined} Associated form field, or undefined if the error is form-level.
 */
function fieldForCode(code: string | undefined): StockMovementField | undefined {
  return code && Object.prototype.hasOwnProperty.call(FIELD_BY_CODE, code)
    ? FIELD_BY_CODE[code]
    : undefined;
}

/**
 * Identifies fields backed by editable stock movement controls.
 * @param field - Backend validation field path.
 * @returns {boolean} Whether the field is a supported form control.
 */
function isStockMovementField(field: string | undefined): field is StockMovementField {
  return (
    field === 'receivedAt' ||
    field === 'packageQuantity' ||
    field === 'packagePrice' ||
    field === 'packageUnitId' ||
    field === 'quantityPerPackage' ||
    field === 'purchasedAt' ||
    field === 'quantity' ||
    field === 'amount' ||
    field === 'physicalQuantity' ||
    field === 'reason' ||
    field === 'fromStatus' ||
    field === 'toStatus' ||
    field === 'note'
  );
}

/**
 * Recognizes cancellation without exposing the error message.
 * @param err - Unknown error or nested HTTP error payload.
 * @returns {boolean} Whether the request belongs to a discarded attempt or session.
 */
function isDiscarded(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err.name === 'SessionDiscardedError' || err.name === 'AttemptCancelledError')
  );
}

/**
 * Routes structured validation entries or 400 error codes to controls or the form banner.
 * @param entries - Structured API validation entries.
 * @param errorCode - Overall error code.
 * @param traceId - Diagnostic identifier, if supplied.
 * @returns {ParsedStockMovementError} Sanitized validation keys with preserved metadata.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedStockMovementError {
  const fieldErrors: Partial<Record<StockMovementField, string[]>> = {};
  const formErrors: string[] = [];
  for (const entry of entries) {
    const key = messageFor(entry.code) ?? 'Invalid value.';
    if (isStockMovementField(entry.field)) {
      (fieldErrors[entry.field] ??= []).push(key);
    } else {
      formErrors.push(key);
    }
  }
  if (entries.length === 0) {
    const key = messageFor(errorCode) ?? 'Invalid value.';
    const field = fieldForCode(errorCode);
    if (field) {
      (fieldErrors[field] ??= []).push(key);
    } else {
      formErrors.push(key);
    }
  }
  return {
    kind: 'validation',
    status: 400,
    errorCode,
    traceId,
    fieldErrors,
    formErrors,
  };
}

/**
 * Classifies domain conflicts and HTTP failures already notified by the interceptor.
 * @param status - HTTP status code.
 * @param errorCode - Domain wire code.
 * @param traceId - Diagnostic identifier.
 * @returns {ParsedStockMovementError} Contextual errors containing only translation keys.
 */
function parseHttp(status: number, errorCode?: string, traceId?: string): ParsedStockMovementError {
  if (status === 400) return parseValidation([], errorCode, traceId);
  let kind: StockMovementErrorKind = 'unknown';
  if (errorCode === 'InventoryItem.ItemRetired') {
    kind = 'retired';
  } else if (errorCode === 'Common.ConcurrencyConflict') {
    kind = 'conflict';
  } else if (errorCode === 'MemberOrchard.NotFound') {
    kind = 'orchardNotFound';
  } else if (errorCode === 'InventoryItem.PackageUnitInactive' || errorCode === 'Unit.NotFound') {
    // A retired or deleted receipt package unit keeps the dialog open; a 404 here is not a missing item.
    kind = 'packageUnit';
  } else if (errorCode === 'InventoryItem.NotFound' || status === 404) {
    kind = 'notFound';
  } else if (status === 403) {
    kind = 'forbidden';
  } else if (status === 0 || status >= 500) {
    kind = 'network';
  }
  const key = messageFor(errorCode);
  if (kind === 'packageUnit') {
    return {
      kind,
      status,
      errorCode,
      traceId,
      fieldErrors: key ? { packageUnitId: [key] } : {},
      formErrors: [],
    };
  }
  return {
    kind,
    status,
    errorCode,
    traceId,
    fieldErrors: {},
    formErrors: key ? [key] : [],
  };
}

/**
 * Normalizes interceptor errors and raw HTTP failures without displaying backend text.
 * @param err - Unknown failure from a generated API invocation.
 * @returns {ParsedStockMovementError} Classified error and safe English-text i18n keys.
 */
export function parseStockMovementError(err: unknown): ParsedStockMovementError {
  if (isDiscarded(err) || (err instanceof HttpErrorResponse && isDiscarded(err.error))) {
    return { kind: 'discarded', status: -1, fieldErrors: {}, formErrors: [] };
  }
  if (err instanceof ValidationErrors) {
    return parseValidation(err.validationErrors, err.errorCode, err.traceId);
  }
  if (err instanceof HandledHttpError) {
    return parseHttp(
      err.status,
      err.errorCode ?? err.problem?.errorCode,
      err.traceId ?? err.problem?.traceId,
    );
  }
  if (!(err instanceof HttpErrorResponse) && isProblemDetails(err)) {
    return parseValidation(extractValidationErrors(err), err.errorCode, err.traceId);
  }
  if (err instanceof HttpErrorResponse) {
    const problem = extractProblemDetails(err);
    return err.status === 400
      ? parseValidation(extractValidationErrors(problem), problem?.errorCode, problem?.traceId)
      : parseHttp(err.status, problem?.errorCode, problem?.traceId);
  }
  return { kind: 'unknown', status: 0, fieldErrors: {}, formErrors: [] };
}
