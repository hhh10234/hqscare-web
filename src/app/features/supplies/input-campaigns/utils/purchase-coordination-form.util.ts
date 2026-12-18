import { ConfirmPurchaseInput } from '@api/models/confirm-purchase-input';
import { SetAllocationsInput } from '@api/models/set-allocations-input';
import { PurchaseItemInput } from '@api/models/purchase-item-input';
import { AllocationInput } from '@api/models/allocation-input';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { AllocationRawRow, PurchaseRawRow } from '../models/purchase-coordination.model';
import { COORDINATION_COMMAND_LIMIT } from '../constants/purchase-coordination.constants';
import { coordinationNumber } from './coordination-number.util';

/**
 * Builds one complete purchase command without defaulting blank inputs or rounding decimals.
 * @param rows - Raw typed form values in visible review order.
 * @param itemIds - Complete authoritative campaign item set.
 * @param version - Campaign version explicitly reviewed.
 * @param locale - Decimal input locale fixed for this draft.
 * @returns {ConfirmPurchaseInput | null} Exact generated payload or invalid marker.
 */
export function purchaseCommand(
  rows: readonly PurchaseRawRow[],
  itemIds: readonly string[],
  version: string,
  locale: string,
): ConfirmPurchaseInput | null {
  if (
    !version ||
    rows.length < 1 ||
    rows.length > COORDINATION_COMMAND_LIMIT ||
    rows.length !== itemIds.length ||
    new Set(itemIds).size !== itemIds.length ||
    new Set(rows.map((row) => row.campaignItemId)).size !== rows.length
  )
    return null;
  const items: PurchaseItemInput[] = [];
  for (const row of rows) {
    const quantity = coordinationNumber(row.purchasedQuantity, locale, 'nonnegativeQuantity');
    const price = coordinationNumber(row.unitPrice, locale, 'price');
    const supplierReference = row.supplierReference.trim();
    const expectedDeliveryDate = formatLocalDate(row.expectedDeliveryDate);
    if (
      !itemIds.includes(row.campaignItemId) ||
      !quantity.ok ||
      !price.ok ||
      !supplierReference ||
      supplierReference.length > 100 ||
      !expectedDeliveryDate
    )
      return null;
    items.push({
      campaignItemId: row.campaignItemId,
      purchasedQuantity: quantity.value,
      unitPrice: price.value,
      supplierReference,
      expectedDeliveryDate,
    });
  }
  return { expectedVersion: version, items };
}
/**
 * Serializes selected allocation edits only; omitted rows remain untouched on the server.
 * @param rows - Explicitly selected draft rows including those outside the current page.
 * @param reason - User explanation.
 * @param version - Reviewed campaign version, never a demand token.
 * @param locale - Decimal input locale fixed for this draft.
 * @param reasonRequired - Whether the selected patch changes an allocation already recorded.
 * @returns {SetAllocationsInput | null} Exact patch or invalid marker.
 */
export function allocationCommand(
  rows: readonly AllocationRawRow[],
  reason: string,
  version: string,
  locale: string,
  reasonRequired = true,
): SetAllocationsInput | null {
  const trimmed = reason.trim();
  if (
    !version ||
    (reasonRequired && !trimmed) ||
    trimmed.length > 500 ||
    rows.length < 1 ||
    rows.length > COORDINATION_COMMAND_LIMIT ||
    new Set(rows.map((row) => row.demandId)).size !== rows.length
  )
    return null;
  const allocations: AllocationInput[] = [];
  for (const row of rows) {
    const number = coordinationNumber(row.allocatedQuantity, locale, 'nonnegativeQuantity');
    if (!number.ok) return null;
    allocations.push({ demandId: row.demandId, allocatedQuantity: number.value });
  }
  return { expectedVersion: version, reason: trimmed || null, allocations };
}
