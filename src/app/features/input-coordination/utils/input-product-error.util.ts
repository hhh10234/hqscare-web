import { HttpErrorResponse } from '@angular/common/http';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { extractProblemDetails, HandledHttpError } from '@core/http/utils/http-error.util';

/** Safe presentation state independent of raw backend messages. */
export interface ProductFailure {
  readonly key: string;
  readonly traceId?: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly notFound: boolean;
}

/**
 * Retains filter failures even when the global interceptor has already shown a toast.
 * @param error - Unknown client rejection or globally handled HTTP error.
 * @returns {ProductFailure | null} Safe metadata, or null for a discarded session.
 */
export function inputProductFailure(error: unknown): ProductFailure | null {
  if (error instanceof SessionDiscardedError) return null;
  const status =
    error instanceof HttpErrorResponse || error instanceof HandledHttpError
      ? error.status
      : undefined;
  const problem = error instanceof HandledHttpError ? error.problem : extractProblemDetails(error);
  const fields: Record<string, string> = {};
  for (const item of problem?.validationErrors ?? []) {
    if (item.field === 'searchTerm' || item.field === 'category' || item.field === 'status') {
      fields[item.field] = getBackendErrorMessageKey(item.code) ?? 'Submitted data is invalid.';
    }
  }
  return {
    key:
      status === 0
        ? NETWORK_ERROR_MESSAGE
        : status === 404
          ? 'This input product is no longer available.'
          : (getBackendErrorMessageKey(problem?.errorCode) ??
            (status !== undefined ? getHttpStatusMessageKey(status) : undefined) ??
            'The input product catalog could not be loaded. Please try again.'),
    traceId: problem?.traceId,
    fields,
    notFound: status === 404,
  };
}
