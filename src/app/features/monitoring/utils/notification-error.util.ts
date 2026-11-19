import { SessionDiscardedError, WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import type { NotificationError } from '../models/notification-error.model';

/**
 * Normalizes an unknown runtime error or HTTP failure into a strongly typed NotificationError.
 *
 * @param error - The raw error caught during execution.
 * @returns {NotificationError} Discriminated domain error object.
 */
export function normalizeNotificationError(error: unknown): NotificationError {
  if (error instanceof SessionDiscardedError) {
    return { kind: 'discarded' };
  }

  if (error instanceof WaiterTimeoutError) {
    return { kind: 'timeout' };
  }

  if (error instanceof ValidationErrors) {
    const sanitized =
      error.validationErrors?.map((v) => {
        const entry: { field?: string; code?: string } = {};
        if (v.field !== undefined) {
          entry.field = v.field;
        }
        if (v.code !== undefined) {
          entry.code = v.code;
        }
        return entry;
      }) ?? [];

    return {
      kind: 'validation',
      errorCode: error.errorCode ?? null,
      traceId: error.traceId ?? null,
      validationErrors: sanitized,
    };
  }

  if (error instanceof HandledHttpError) {
    const status =
      typeof error.status === 'number' &&
      Number.isInteger(error.status) &&
      (error.status === 0 || (error.status >= 100 && error.status <= 599))
        ? error.status
        : null;

    return {
      kind: 'handled',
      status,
      retryAfter: error.retryAfter ?? null,
      errorCode: error.errorCode ?? null,
      traceId: error.traceId ?? null,
    };
  }

  return { kind: 'unknown' };
}
