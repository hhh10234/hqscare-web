import { HttpErrorResponse } from '@angular/common/http';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { extractProblemDetails, HandledHttpError } from '@core/http/utils/http-error.util';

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
