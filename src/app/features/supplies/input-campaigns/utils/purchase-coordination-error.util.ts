import {
  extractProblemDetails,
  HandledHttpError,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { CoordinationFailure } from '../models/coordination-ui.model';
import { coordinationFailure } from './coordination-error.util';

/**
 * Maps indexed errors to the immutable submitted IDs, retaining transport and trace semantics.
 * @param error - Unknown command failure.
 * @param ids - Stable identifiers in the submitted payload order.
 * @param command - Reviewed command kind.
 * @returns {CoordinationFailure | null} Safe field/row/form errors or discarded-session marker.
 */
export function purchaseCoordinationFailure(
  error: unknown,
  ids: readonly string[] = [],
  command: 'purchase' | 'allocation' = 'purchase',
): CoordinationFailure | null {
  const base = coordinationFailure(error);
  if (!base) return null;
  const problem =
    error instanceof HandledHttpError
      ? error.problem
      : error instanceof ValidationErrors
        ? { validationErrors: error.validationErrors }
        : extractProblemDetails(error);
  const fields: Record<string, string> = {},
    rows: Record<string, Record<string, string>> = {};
  const pattern =
    command === 'purchase'
      ? /^items\[(\d+)\]\.(campaignItemId|purchasedQuantity|unitPrice|supplierReference|expectedDeliveryDate)$/
      : /^allocations\[(\d+)\]\.(demandId|allocatedQuantity)$/;
  for (const item of problem?.validationErrors ?? []) {
    const field = item.field ?? '',
      match = pattern.exec(field);
    const id = match?.[1] === undefined ? undefined : ids[Number(match[1])],
      name = match?.[2];
    const key = getBackendErrorMessageKey(item.code) ?? 'Submitted data is invalid.';
    if (id && name) rows[id] = { ...(rows[id] ?? {}), [name]: key };
    else fields[field === 'reason' || field === 'expectedVersion' ? field : ''] = key;
  }
  return { ...base, fields, rows };
}
