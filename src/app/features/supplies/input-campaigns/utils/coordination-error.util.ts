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
 * @returns {CoordinationFailure | null} Safe failure presentation, or null for discarded sessions.
 */
export function coordinationFailure(
  error: unknown,
  rowKeys: readonly string[] = [],
): CoordinationFailure | null {
  if (error instanceof SessionDiscardedError) return null;
  const problem =
    error instanceof HandledHttpError
      ? error.problem
      : error instanceof ValidationErrors
        ? {
            validationErrors: error.validationErrors,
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
  for (const item of problem?.validationErrors ?? []) {
    const key = getBackendErrorMessageKey(item.code) ?? 'Submitted data is invalid.';
    const field = item.field ?? '';
    const match =
      /^items\[(\d+)\]\.(inputProductId|unitId|estimatedUnitPrice|offeredQuantity)$/.exec(field);
    const rowKey = match?.[1] !== undefined ? rowKeys[Number(match[1])] : undefined;
    const rowField = match?.[2];
    if (rowKey && rowField) {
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
