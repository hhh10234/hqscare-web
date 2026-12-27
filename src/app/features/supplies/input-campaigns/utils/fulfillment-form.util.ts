import { FormControl } from '@angular/forms';
import { CampaignItemResponse, InventoryItemResponse } from '@api/models';
import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { ValidationErrors, extractProblemDetails } from '@core/http/utils/http-error.util';

/** Converts quantities to exact ten-thousandths for cumulative comparisons.
 * @param value - Validated decimal quantity.
 * @returns {bigint} Scaled integer.
 */
export function scaled(value: number): bigint {
  const [whole, digits = ''] = String(value).split('.');
  if (!whole || !/^\d+$/.test(whole) || !/^\d{0,4}$/.test(digits))
    throw new Error('Invalid quantity');
  return BigInt(whole + digits.padEnd(4, '0'));
}

/** Builds a typed editor keyed by the campaign item or the handover line.
 * @param item - Verified campaign material.
 * @param id - Stable editor identity.
 * @param limit - Quantity handed over or allocated.
 * @param stock - Compatible inventory options.
 * @returns {FulfillmentRow} Editable line.
 */
export function fulfillmentRow(
  item: CampaignItemResponse,
  id: string,
  limit: number,
  stock: InventoryItemResponse[] = [],
) {
  return {
    id,
    item,
    limit,
    stock,
    quantity: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
    inventory: new FormControl('', { nonNullable: true }),
  };
}

export type FulfillmentRow = ReturnType<typeof fulfillmentRow>;

/** Maps validation paths in submitted order, preserving one fallback for unbound errors.
 * @param error - Rejected write.
 * @param fields - Visible header controls.
 * @param lines - Visible line controls in payload order.
 * @returns {boolean} Whether every error was rendered inline.
 */
export function bindFulfillmentErrors(
  error: unknown,
  fields: Map<string, FormControl<string>>,
  lines: Map<string, FormControl<string>>[],
): boolean {
  const problem = error instanceof ValidationErrors ? error : extractProblemDetails(error);
  const paths = new Map<string, string>();
  for (const path of Object.keys(problem?.errors ?? {}))
    paths.set(path, 'Submitted data is invalid.');
  for (const issue of problem?.validationErrors ?? [])
    paths.set(
      issue.field ?? '',
      getBackendErrorMessageKey(issue.code) ?? 'Submitted data is invalid.',
    );
  let bound = paths.size > 0;
  for (const [path, key] of paths) {
    const match = /^lines\[(\d+)\]\.(\w+)$/.exec(path);
    const control = match ? lines[Number(match[1])]?.get(match[2] ?? '') : fields.get(path);
    if (!control) bound = false;
    else {
      control.setErrors({ message: key });
      control.markAsTouched();
    }
  }
  return bound;
}
