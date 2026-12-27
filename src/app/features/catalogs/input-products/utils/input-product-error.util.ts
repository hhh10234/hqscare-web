import { HttpErrorResponse } from '@angular/common/http';
import {
  productUnitValidationKey,
  productUnitWriteKey,
} from '@app/features/catalogs/utils/catalog-error.util';
import { ProblemDetails } from '@api/models/problem-details';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import {
  InputProductErrorKind,
  InputProductField,
  ParsedInputProductError,
} from '../models/input-product.model';

export const INPUT_PRODUCT_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'InputProduct.ProductName.Required': 'Product name is required.',
  'InputProduct.ProductName.TooLong': 'Product name must not exceed 150 characters.',
  'InputProduct.Category.Required': 'Category is required.',
  'InputProduct.Category.TooLong': 'Category must not exceed 50 characters.',
  'InputProduct.PurchasePackage.Required': 'Purchase package is required.',
  'InputProduct.PurchasePackage.TooLong': 'Purchase package must not exceed 100 characters.',
  'InputProduct.Brand.TooLong': 'Brand must not exceed 100 characters.',
  'InputProduct.Manufacturer.TooLong': 'Manufacturer must not exceed 150 characters.',
  'InputProduct.ActiveIngredient.TooLong': 'Active ingredient must not exceed 250 characters.',
  'InputProduct.RowVersion.Required':
    'The product version is missing or invalid. Reload and try again.',
  'InputProduct.RowVersion.InvalidFormat':
    'The product version is missing or invalid. Reload and try again.',
  'InputProduct.NameAlreadyExists':
    'A product with the same name and manufacturer already exists, possibly no longer in use. Change the name or manufacturer.',
  'InputProduct.InUse':
    'This product is linked to input campaigns or orchard inventory and cannot be deleted. You can stop using it.',
  'InputProduct.AlreadyInactive': 'This product is already out of use.',
  'InputProduct.AlreadyActive': 'This product is already available for use.',
  'InputProduct.NotFound': 'The product no longer exists.',
  'Common.ConcurrencyConflict': 'The product was changed by someone else. Your draft is kept.',
};

/**
 * Looks up only explicit wire codes, including protection against inherited object properties.
 * @param code - Backend wire code, if present.
 * @returns {string | undefined} English-text translation key for a known code.
 */
function messageFor(code: string | undefined): string | undefined {
  return code && Object.prototype.hasOwnProperty.call(INPUT_PRODUCT_ERROR_MESSAGES, code)
    ? INPUT_PRODUCT_ERROR_MESSAGES[code]
    : undefined;
}

/**
 * Identifies fields backed by editable product controls.
 * @param field - Backend validation field path.
 * @returns {boolean} Whether the field is a supported form control.
 */
function isInputProductField(field: string | undefined): field is InputProductField {
  return (
    field === 'productName' ||
    field === 'category' ||
    field === 'purchasePackage' ||
    field === 'brand' ||
    field === 'manufacturer' ||
    field === 'activeIngredient' ||
    field === 'registrationCode' ||
    field === 'vietGapPermittedStatus' ||
    field === 'preHarvestIntervalDays' ||
    field === 'reEntryIntervalHours' ||
    field === 'usageRestrictionNote'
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
 * @returns {ParsedInputProductError} Sanitized validation keys with preserved metadata.
 */
function parseValidation(
  entries: NonNullable<ProblemDetails['validationErrors']>,
  errorCode?: string,
  traceId?: string,
): ParsedInputProductError {
  const fieldErrors: Partial<Record<InputProductField, string[]>> = {};
  const formErrors: string[] = [];
  const linkErrors: string[] = [];
  for (const entry of entries) {
    const linkKey = productUnitValidationKey(entry.code);
    if (linkKey) {
      linkErrors.push(linkKey);
      continue;
    }
    const key = messageFor(entry.code) ?? 'Invalid value.';
    if (/^(?:\$\.)?unitLinks(?:$|\[|\.)/i.test(entry.field ?? '')) {
      (fieldErrors.unitLinks ??= []).push(key);
    } else if (isInputProductField(entry.field)) {
      (fieldErrors[entry.field] ??= []).push(key);
    } else {
      formErrors.push(key);
    }
  }
  // The editor shows the first error, so keep specific codes ahead of binding fallbacks.
  if (linkErrors.length) fieldErrors.unitLinks = [...linkErrors, ...(fieldErrors.unitLinks ?? [])];
  if (entries.length === 0) {
    const key =
      errorCode === API_ERROR_CODES.Common_ConcurrencyConflict ? undefined : messageFor(errorCode);
    formErrors.push(key ?? 'Invalid value.');
  }
  return { kind: 'validation', status: 400, errorCode, traceId, fieldErrors, formErrors };
}

/**
 * Classifies local and globally handled HTTP failures by status and domain code.
 * @param status - HTTP status code.
 * @param errorCode - Domain wire code.
 * @param traceId - Diagnostic identifier.
 * @returns {ParsedInputProductError} Contextual errors containing only translation keys.
 */
function parseHttp(status: number, errorCode?: string, traceId?: string): ParsedInputProductError {
  const key =
    errorCode === API_ERROR_CODES.Common_ConcurrencyConflict && status !== 409
      ? undefined
      : ((status === 409 ? productUnitWriteKey(status, errorCode) : undefined) ??
        messageFor(errorCode));
  let kind: InputProductErrorKind = 'unknown';
  const fieldErrors: Partial<Record<InputProductField, string[]>> = {};
  if (errorCode === 'InputProduct.NameAlreadyExists') {
    kind = 'duplicate';
    if (key) {
      fieldErrors.productName = [key];
      fieldErrors.manufacturer = [key];
    }
  } else if (status === 409 && errorCode === API_ERROR_CODES.Common_ConcurrencyConflict) {
    kind = 'conflict';
  } else if (errorCode === 'InputProduct.InUse') {
    kind = 'inUse';
  } else if (
    errorCode === 'InputProduct.AlreadyInactive' ||
    errorCode === 'InputProduct.AlreadyActive'
  ) {
    kind = 'statusChanged';
  } else if (errorCode === 'InputProduct.NotFound' || status === 404) {
    kind = 'notFound';
  } else if (status === 403) {
    kind = 'forbidden';
  } else if (status === 0 || status >= 500) {
    kind = 'network';
  }
  return { kind, status, errorCode, traceId, fieldErrors, formErrors: key ? [key] : [] };
}

/**
 * Checks the status and wire code before presenting a version conflict.
 * @param error - Parsed failure from the product service.
 * @returns {boolean} Whether the response rejected a stale product version.
 */
export function isInputProductVersionConflict(error: ParsedInputProductError): boolean {
  return (
    error.kind === 'conflict' &&
    error.status === 409 &&
    error.errorCode === API_ERROR_CODES.Common_ConcurrencyConflict
  );
}

/**
 * Normalizes interceptor errors and raw HTTP failures without displaying backend text.
 * @param err - Unknown failure from a generated API invocation.
 * @returns {ParsedInputProductError} Classified error and safe English-text i18n keys.
 */
export function parseInputProductError(err: unknown): ParsedInputProductError {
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
    if (err.status === 404 || err.status === 409) {
      return parseHttp(err.status, err.errorCode, err.traceId);
    }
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
