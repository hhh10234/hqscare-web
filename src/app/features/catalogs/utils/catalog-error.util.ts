import { HttpErrorResponse } from '@angular/common/http';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { extractProblemDetails, HandledHttpError } from '@core/http/utils/http-error.util';

/**
 * Routes structured link validation to the editor even for missing or indexed paths.
 * @param code - Validation entry code.
 * @returns {string | undefined} Translation key for a known link issue.
 */
export function productUnitValidationKey(code?: string): string | undefined {
  switch (code) {
    case 'Unit.InputProductLinks.Duplicate':
    case 'InputProduct.UnitLinks.Duplicate':
      return 'Link each product and unit only once.';
    case 'Unit.InputProductLinks.NullItem':
    case 'Unit.InputProductId.Required':
    case 'InputProduct.UnitLinks.NullItem':
    case 'InputProduct.UnitId.Required':
      return 'Select a product and a unit for each link.';
    case 'Unit.IsStockUnit.Required':
    case 'InputProduct.IsStockUnit.Required':
    case 'Unit.IsPurchaseUnit.Required':
    case 'InputProduct.IsPurchaseUnit.Required':
    case 'Unit.IsDefaultPurchase.Required':
    case 'InputProduct.IsDefaultPurchase.Required':
      return 'Specify stock, purchase and default purchase settings for each link.';
    default:
      return undefined;
  }
}

/**
 * Distinguishes link failures from stale record versions during catalog writes.
 * @param status - HTTP response status.
 * @param code - Top-level problem code.
 * @returns {string | undefined} Safe translation key for the matching status and code.
 */
export function productUnitWriteKey(status: number, code?: string): string | undefined {
  if (status === 404 && (code === 'Unit.NotFound' || code === 'InputProduct.NotFound')) {
    return 'The product or unit no longer exists. Refresh the options and select again.';
  }
  if (status !== 409) return undefined;
  switch (code) {
    case 'ProductUnit.InvalidConfiguration':
      return 'Check the stock unit, purchase units and conversion factors.';
    case 'ProductUnit.Inactive':
      return 'The product or unit is inactive. Select an active product and unit.';
    case 'ProductUnit.InUse':
      return 'This product and unit link is in use and cannot be changed.';
    default:
      return undefined;
  }
}

/**
 * Preserves unrelated unit errors while grouping link validation under the editor.
 * @param error - Unit write failure.
 * @param conflictKey - Version conflict message for an edit.
 * @returns {FeatureError | null} Local feedback unless already handled.
 */
export function unitWriteError(error: unknown, conflictKey?: string): FeatureError | null {
  const fields = { [API_ERROR_CODES.Unit_NameAlreadyExists]: 'name' };
  const failure = catalogError(error, fields, conflictKey);
  if (!failure?.status) return failure;
  const problem = extractProblemDetails(error);
  const key = productUnitWriteKey(failure.status, problem?.errorCode);
  if (key) return { ...failure, key, fields: {}, conflict: false };
  if (failure.status !== 400 || !problem?.validationErrors) return failure;

  const paths = new Set<string>();
  let linkKey: string | undefined;
  const remaining = problem.validationErrors.filter((entry) => {
    const message = productUnitValidationKey(entry.code);
    if (!message) return true;
    paths.add(entry.field ?? '');
    linkKey ??= message;
    return false;
  });
  if (!linkKey) return failure;
  const errors = Object.fromEntries(
    Object.entries(problem.errors ?? {}).filter(([path]) => !paths.has(path)),
  );
  const other = catalogError(
    { ...problem, status: 400, validationErrors: remaining, errors },
    fields,
  );
  if (!other) return failure;
  return { ...other, fields: { ...other.fields, inputProductLinks: linkKey } };
}

export const CATALOG_EDIT_CONFLICT_MESSAGE =
  'This catalog entry changed. Your draft is still open. Load the latest version to compare.';

/**
 * Recognizes version conflicts with their actual transport status and domain code.
 * @param error - Failure returned by a catalog endpoint.
 * @returns {boolean} Whether the transport reported a catalog version conflict.
 */
export function isCatalogVersionConflict(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    extractProblemDetails(error)?.errorCode === API_ERROR_CODES.Common_ConcurrencyConflict
  );
}

/**
 * Maps catalog errors using the conflict message appropriate to the current operation.
 * @param error - Failure returned by a catalog endpoint.
 * @param businessFields - Optional mapping from domain codes to form controls.
 * @param conflictKey - Message for a version conflict owned by the current operation.
 * @returns {FeatureError | null} Sanitized error presentation data.
 */
export function catalogError(
  error: unknown,
  businessFields: Readonly<Record<string, string>> = {},
  conflictKey = 'The request could not be completed. Please try again.',
): FeatureError | null {
  const failure = featureError(error, businessFields);
  if (!failure?.conflict) return failure;
  const conflict = isCatalogVersionConflict(error);
  return {
    ...failure,
    key: conflict ? conflictKey : 'The request could not be completed. Please try again.',
    conflict,
  };
}

/**
 * Provides a local retry message even when the interceptor already announced a read failure.
 * @param error - Failure of an explicit catalog read.
 * @returns {FeatureError} The local message and diagnostic identifier where available.
 */
export function catalogReadError(error: unknown): FeatureError {
  return (
    catalogError(error) ?? {
      key: 'The request could not be completed. Please try again.',
      fields: {},
      conflict: false,
      traceId: error instanceof HandledHttpError ? error.traceId : undefined,
    }
  );
}

/**
 * Finds the safe result message for a modal write after mapped fields and recovery are handled.
 * @param error - Original write error, before conversion to view data.
 * @param failure - Sanitized failure, or null when the interceptor owns the result.
 * @param hasField - Whether the given field has inline feedback in this modal.
 * @returns {string | null} The localized key to publish, if the modal owns a form-level result.
 */
export function catalogMutationToastKey(
  error: unknown,
  failure: FeatureError | null,
  hasField: (field: string) => boolean,
): string | null {
  if (!failure || error instanceof WaiterTimeoutError) return null;
  if (failure.status === 409) return failure.conflict ? 'Data conflict.' : failure.key;
  const entries = Object.entries(failure.fields);
  if (failure.hasUnmapped || entries.length === 0) return failure.key;
  return entries.find(([field]) => !hasField(field))?.[1] ?? null;
}
