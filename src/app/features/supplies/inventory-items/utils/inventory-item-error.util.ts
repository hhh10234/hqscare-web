import { HttpErrorResponse } from '@angular/common/http';
import { CreateInventoryItemRequest } from '@api/models/create-inventory-item-request';
import { ProblemDetails } from '@api/models/problem-details';
import {
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import {
  InventoryItemErrorKind,
  InventoryItemField,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';

export type InventoryItemUnitSelection = Pick<
  CreateInventoryItemRequest,
  'stockUnitId' | 'purchasePackageUnitId'
>;

export const INVENTORY_ITEM_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'InventoryItem.ItemType.Required': 'Item type is required.',
  'InventoryItem.ItemType.InvalidValue': 'Item type is invalid.',
  'InventoryItem.ItemName.Required': 'Item name is required.',
  'InventoryItem.ItemNameRequired': 'Item name is required.',
  'InventoryItem.ItemName.TooLong': 'Item name must not exceed 150 characters.',
  'InventoryItem.StockUnitId.Required': 'Stock unit is required.',
  'InventoryItem.InputProductId.InvalidValue': 'The selected shared product is invalid.',
  'InventoryItem.PurchasePackageUnitId.InvalidValue': 'Invalid value.',
  'InventoryItem.ConversionFactor.RequiresPackageUnit': 'Choose a unit',
  'InventoryItem.InvalidPackageSize': 'Invalid value.',
  'InventoryItem.DuplicateName': 'This name is already in use.',
  'InventoryItem.ConversionFactorLocked': 'Choose once; it cannot be changed later.',
  'InventoryItem.PackageUnitInactive': 'This unit is no longer in use. Choose another unit.',
  'InventoryItem.ConversionFactor.OutOfRange':
    'Conversion factor must be greater than 0 with at most 4 decimal places.',
  'InventoryItem.InvalidConversionFactor':
    'Conversion factor must be greater than 0 with at most 4 decimal places.',
  'InventoryItem.InvalidItemType':
    'Tools cannot be linked to a shared product, have a purchase package or a conversion factor other than 1.',
  'InventoryItem.RowVersion.Required':
    'The item version is missing or invalid. Reload and try again.',
  'InventoryItem.RowVersion.InvalidFormat':
    'The item version is missing or invalid. Reload and try again.',
  'InventoryItem.ProductAlreadyMapped':
    'This shared product is already linked to another item of this orchard (including retired items). Choose another product or remove the link.',
  'InventoryItem.InputProductInactive':
    'The shared product was just retired. Choose another product.',
  'InputProduct.NotFound': 'The product no longer exists.',
  'InventoryItem.StockUnitInactive': 'The stock unit was just retired. Choose another unit.',
  'Unit.NotFound': 'A selected unit no longer exists. Check the stock and package units.',
  'InventoryItem.UnitCannotBeChanged':
    'This item already has stock movements, so its stock unit cannot be changed.',
  'InventoryItem.ItemRetired': 'This item is retired and cannot be edited. Reactivate it first.',
  'InventoryItem.AlreadyRetired': 'The item is already retired.',
  'InventoryItem.AlreadyActive': 'The item is already active.',
  'InventoryItem.NotFound': 'The item no longer exists.',
  'MemberOrchard.NotFound': 'Orchard not found.',
  'Common.ConcurrencyConflict': 'The item was changed by someone else. Your draft is kept.',
};

/**
 * Looks up only explicit wire codes, including protection against inherited object properties.
 * @param code - Backend wire code, if present.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(INVENTORY_ITEM_ERROR_MESSAGES, code)
    ? INVENTORY_ITEM_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Identifies fields backed by editable inventory controls.
 * @param field - Backend validation field path.
 * @returns {boolean} Whether the field is a supported form control.
 */
function isInventoryItemField(field: string | undefined): field is InventoryItemField {
  return (
    field === 'itemType' ||
    field === 'itemName' ||
    field === 'stockUnitId' ||
    field === 'inputProductId' ||
    field === 'purchasePackageUnitId' ||
    field === 'conversionFactor'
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
 * Routes structured validation entries to controls or the form banner.
 * @param entries - Structured API validation entries.
 * @param errorCode - Overall error code.
 * @param traceId - Diagnostic identifier, if supplied.
 * @returns {ParsedInventoryItemError} Sanitized validation keys with preserved metadata.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedInventoryItemError {
  const fieldErrors: Partial<Record<InventoryItemField, string[]>> = {};
  const formErrors: string[] = [];
  for (const entry of entries) {
    const key = messageFor(entry.code) ?? 'Invalid value.';
    const field =
      entry.code === 'InventoryItem.ConversionFactor.RequiresPackageUnit'
        ? 'purchasePackageUnitId'
        : entry.field;
    if (isInventoryItemField(field)) {
      (fieldErrors[field] ??= []).push(key);
    } else {
      formErrors.push(key);
    }
  }
  if (entries.length === 0) {
    const key = messageFor(errorCode) ?? 'Invalid value.';
    if (errorCode === 'InventoryItem.ItemNameRequired') fieldErrors.itemName = [key];
    else if (errorCode === 'InventoryItem.InvalidConversionFactor')
      fieldErrors.conversionFactor = [key];
    else if (errorCode === 'InventoryItem.InvalidPackageSize')
      fieldErrors.purchasePackageUnitId = [key];
    else formErrors.push(key);
  }
  return {
    kind: 'validation',
    status: 400,
    errorCode,
    traceId,
    fieldErrors,
    formErrors,
    reloadLookups: false,
  };
}

/**
 * Classifies domain conflicts and HTTP failures already notified by the interceptor.
 * @param status - HTTP status code.
 * @param errorCode - Domain wire code.
 * @param traceId - Diagnostic identifier.
 * @param units - Unit identifiers sent with the failed create or update request.
 * @returns {ParsedInventoryItemError} Contextual errors containing only translation keys.
 */
function parseHttp(
  status: number,
  errorCode?: string,
  traceId?: string,
  units?: InventoryItemUnitSelection,
): ParsedInventoryItemError {
  if (status === 400) return parseValidation([], errorCode, traceId);
  const key = messageFor(errorCode);
  let kind: InventoryItemErrorKind = 'unknown';
  let reloadLookups = false;
  const fieldErrors: Partial<Record<InventoryItemField, string[]>> = {};
  if (
    errorCode === 'InventoryItem.ProductAlreadyMapped' ||
    errorCode === 'InventoryItem.InputProductInactive' ||
    errorCode === 'InputProduct.NotFound'
  ) {
    kind = 'mapping';
    reloadLookups = errorCode !== 'InventoryItem.ProductAlreadyMapped';
    if (key) fieldErrors.inputProductId = [key];
  } else if (errorCode === 'InventoryItem.StockUnitInactive') {
    kind = 'unit';
    reloadLookups = true;
    if (key) fieldErrors.stockUnitId = [key];
  } else if (errorCode === 'Unit.NotFound') {
    kind = 'unit';
    reloadLookups = true;
    if (
      units?.stockUnitId &&
      (units.purchasePackageUnitId === null ||
        units.purchasePackageUnitId.toLowerCase() === units.stockUnitId.toLowerCase())
    ) {
      fieldErrors.stockUnitId = ['The stock unit no longer exists. Choose another unit.'];
    }
  } else if (errorCode === 'InventoryItem.PackageUnitInactive') {
    kind = 'unit';
    reloadLookups = true;
    if (key) fieldErrors.purchasePackageUnitId = [key];
  } else if (errorCode === 'InventoryItem.DuplicateName') {
    kind = 'validation';
    if (key) fieldErrors.itemName = [key];
  } else if (errorCode === 'InventoryItem.ConversionFactorLocked') {
    kind = 'unitLocked';
    if (key) fieldErrors.conversionFactor = [key];
  } else if (errorCode === 'InventoryItem.UnitCannotBeChanged') {
    kind = 'unitLocked';
    if (key) fieldErrors.stockUnitId = [key];
  } else if (errorCode === 'InventoryItem.ItemRetired') kind = 'retired';
  else if (
    errorCode === 'InventoryItem.AlreadyRetired' ||
    errorCode === 'InventoryItem.AlreadyActive'
  )
    kind = 'statusChanged';
  else if (errorCode === 'Common.ConcurrencyConflict') kind = 'conflict';
  else if (errorCode === 'MemberOrchard.NotFound') kind = 'orchardNotFound';
  else if (errorCode === 'InventoryItem.NotFound' || status === 404) kind = 'notFound';
  else if (status === 403) kind = 'forbidden';
  else if (status === 0 || status >= 500) kind = 'network';
  return {
    kind,
    status,
    errorCode,
    traceId,
    fieldErrors,
    formErrors: key && Object.keys(fieldErrors).length === 0 ? [key] : [],
    reloadLookups,
  };
}

/**
 * Normalizes interceptor errors and raw HTTP failures without displaying backend text.
 * @param err - Unknown failure from a generated API invocation.
 * @param units - Unit identifiers sent with the failed create or update request.
 * @returns {ParsedInventoryItemError} Classified error and safe English-text i18n keys.
 */
export function parseInventoryItemError(
  err: unknown,
  units?: InventoryItemUnitSelection,
): ParsedInventoryItemError {
  if (isDiscarded(err) || (err instanceof HttpErrorResponse && isDiscarded(err.error))) {
    return { kind: 'discarded', status: -1, fieldErrors: {}, formErrors: [], reloadLookups: false };
  }
  if (err instanceof ValidationErrors) {
    return parseValidation(err.validationErrors, err.errorCode, err.traceId);
  }
  if (err instanceof HandledHttpError) {
    return parseHttp(
      err.status,
      err.errorCode ?? err.problem?.errorCode,
      err.traceId ?? err.problem?.traceId,
      units,
    );
  }
  if (!(err instanceof HttpErrorResponse) && isProblemDetails(err)) {
    return parseValidation(extractValidationErrors(err), err.errorCode, err.traceId);
  }
  if (err instanceof HttpErrorResponse) {
    const problem = extractProblemDetails(err);
    return err.status === 400
      ? parseValidation(extractValidationErrors(problem), problem?.errorCode, problem?.traceId)
      : parseHttp(err.status, problem?.errorCode, problem?.traceId, units);
  }
  return { kind: 'unknown', status: 0, fieldErrors: {}, formErrors: [], reloadLookups: false };
}
