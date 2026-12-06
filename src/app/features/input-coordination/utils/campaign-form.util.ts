import { CreateCampaignInput } from '@api/models/create-campaign-input';
import { CampaignItemInput } from '@api/models/campaign-item-input';
import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { CampaignDraftRow } from '../models/coordination-ui.model';
import { coordinationNumber } from './coordination-number.util';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { isRecordId } from '@core/routing/utils/route-url.util';

/**
 * Builds a validated immutable creation snapshot without inferring unit conversions.
 * @param info - General campaign fields.
 * @param rows - Stable local draft rows.
 * @param locale - Decimal input locale.
 * @param minimumDate - Current local calendar day supplied by the caller.
 * @returns {CreateCampaignInput | null} Generated payload or null when validation fails.
 */
export function campaignCreation(
  info: {
    campaignName: string;
    supplierArrangement: string;
    registrationStartDate: string;
    registrationDeadline: string;
    expectedDeliveryDate: string;
    deliveryWindowNote: string;
    notes: string;
    mode: InputCampaignMode;
  },
  rows: readonly CampaignDraftRow[],
  locale: string,
  minimumDate: string,
): CreateCampaignInput | null {
  const name = info.campaignName.trim(),
    supplier = info.supplierArrangement.trim();
  if (
    !name ||
    name.length > 200 ||
    !supplier ||
    supplier.length > 250 ||
    info.deliveryWindowNote.trim().length > 500 ||
    info.notes.trim().length > 1000 ||
    !isValidCalendarDateString(minimumDate) ||
    info.registrationStartDate < minimumDate ||
    info.registrationDeadline < minimumDate ||
    !isValidCalendarDateString(info.registrationDeadline) ||
    !isValidCalendarDateString(info.registrationStartDate) ||
    info.registrationStartDate > info.registrationDeadline ||
    (info.expectedDeliveryDate !== '' &&
      (!isValidCalendarDateString(info.expectedDeliveryDate) ||
        info.expectedDeliveryDate < info.registrationDeadline ||
        info.expectedDeliveryDate < minimumDate)) ||
    rows.length < 1 ||
    rows.length > 100
  )
    return null;
  const seen = new Set<string>();
  const items: CampaignItemInput[] = [];
  for (const row of rows) {
    if (
      !row.product ||
      !row.unit ||
      row.product.status !== 'Active' ||
      row.unit.status !== 'Active' ||
      !isRecordId(row.product.id) ||
      !isRecordId(row.unit.id) ||
      seen.has(row.product.id.toLowerCase())
    )
      return null;
    seen.add(row.product.id.toLowerCase());
    const price = coordinationNumber(row.price, locale, 'price');
    const offered =
      info.mode === 'QuantityLimitedOffer'
        ? coordinationNumber(row.offered, locale, 'quantity')
        : null;
    if (!price.ok || (offered && !offered.ok)) return null;
    items.push({
      inputProductId: row.product.id,
      unitId: row.unit.id,
      estimatedUnitPrice: price.value,
      offeredQuantity: offered?.ok ? offered.value : null,
    });
  }
  return {
    campaignName: name,
    supplierArrangement: supplier,
    registrationStartDate: info.registrationStartDate,
    registrationDeadline: info.registrationDeadline,
    expectedDeliveryDate: info.expectedDeliveryDate || null,
    mode: info.mode,
    deliveryWindowNote: info.deliveryWindowNote.trim() || null,
    notes: info.notes.trim() || null,
    items,
  };
}
