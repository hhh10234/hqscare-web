import { HttpErrorResponse } from '@angular/common/http';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import {
  extractProblemDetails,
  HandledHttpError,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { CoordinationFailure } from '../models/coordination-ui.model';

/**
 * Maps transport and validation failures without exposing backend prose or reordering row errors.
 * @param error - Unknown command or read rejection.
 * @param rowKeys - Stable row identifiers in the submitted request order.
 * @param acceptsOfferedQuantity - Whether the quantity field is rendered in the submitted mode.
 * @returns {CoordinationFailure | null} Safe failure presentation, or null for discarded sessions.
 */
export function coordinationFailure(
  error: unknown,
  rowKeys: readonly string[] = [],
  acceptsOfferedQuantity = true,
): CoordinationFailure | null {
  if (error instanceof SessionDiscardedError) return null;
  const problem =
    error instanceof HandledHttpError
      ? error.problem
      : error instanceof ValidationErrors
        ? {
            validationErrors: error.validationErrors,
            errors: error.errors,
            errorCode: error.errorCode,
            traceId: error.traceId,
          }
        : extractProblemDetails(error);
  const status =
    error instanceof HttpErrorResponse || error instanceof HandledHttpError
      ? error.status
      : error instanceof ValidationErrors
        ? 400
        : (problem?.status ?? undefined);
  const fields: Record<string, string> = {};
  const rows: Record<string, Record<string, string>> = {};
  const validation = problem?.validationErrors ?? [];
  const paths = new Map<string, string>();
  for (const field of Object.keys(problem?.errors ?? {})) {
    paths.set(field, 'Submitted data is invalid.');
  }
  for (const item of validation) {
    paths.set(
      item.field ?? '',
      getBackendErrorMessageKey(item.code) ?? 'Submitted data is invalid.',
    );
  }
  for (const [field, key] of paths) {
    const match =
      /^items\[(0|[1-9]\d*)\]\.(inputProductId|unitId|estimatedUnitPrice|offeredQuantity)$/.exec(
        field,
      );
    const rowKey = match?.[1] !== undefined ? rowKeys[Number(match[1])] : undefined;
    const rowField = match?.[2];
    if (rowKey && rowField && (rowField !== 'offeredQuantity' || acceptsOfferedQuantity)) {
      const current = rows[rowKey] ?? {};
      current[rowField] = key;
      rows[rowKey] = current;
    } else if (
      [
        'campaignName',
        'supplierArrangement',
        'registrationDeadline',
        'registrationStartDate',
        'expectedDeliveryDate',
        'deliveryWindowNote',
        'notes',
        'mode',
        'requestedQuantity',
        'reason',
        'searchTerm',
        'status',
      ].includes(field)
    )
      fields[field] = key;
    else fields[''] = key;
  }
  const uncertain = status === undefined || status === 0 || status >= 500;
  return {
    key:
      error instanceof HandledHttpError
        ? 'The request failed. Review the current state before continuing.'
        : (getBackendErrorMessageKey(problem?.errorCode) ??
          'The request could not be completed. Review your entries and try again.'),
    code: problem?.errorCode,
    traceId: problem?.traceId,
    status,
    fields,
    rows,
    conflict: status === 409,
    uncertain,
  };
}

/**
 * Selects a safe form-level key when inline errors do not explain the modal write failure.
 * @param error - Original rejection used to respect interceptor ownership.
 * @param failure - Classified failure from the write.
 * @param editableFields - Server fields with inline presentation.
 * @returns {string | null} The key to notify, or null when the caller should remain silent.
 */
export function modalCoordinationToastKey(
  error: unknown,
  failure: CoordinationFailure,
  editableFields: readonly string[],
): string | null {
  if (error instanceof HandledHttpError) return null;
  if (failure.status === 409) return failure.key;
  const unbound = Object.entries(failure.fields).find(([field]) => !editableFields.includes(field));
  if (unbound) return unbound[1];
  const hasInlineError =
    Object.keys(failure.rows).length > 0 || Object.keys(failure.fields).length > 0;
  return hasInlineError ? null : failure.key;
}
