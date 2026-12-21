import { CreateCampaignInput } from '@api/models/create-campaign-input';
import { CampaignItemInput } from '@api/models/campaign-item-input';
import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { UnitLinkResponse } from '@api/models';
import { CampaignDraftRow, CampaignUnit } from '../models/coordination-ui.model';
import { coordinationNumber } from './coordination-number.util';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { isRecordId } from '@core/routing/utils/route-url.util';

export type CampaignRowField = 'product' | 'unit' | 'price' | 'offered';

export interface CampaignFieldError {
  readonly key: string;
  readonly number?: number;
}

interface CampaignRowValidation {
  readonly key: string;
  readonly errors: Readonly<Partial<Record<CampaignRowField, CampaignFieldError>>>;
  readonly item: CampaignItemInput | null;
}

export const CAMPAIGN_TEXT_LIMITS = { campaignName: 200, supplierArrangement: 250 };

/**
 * Restricts configured products to active purchase links. Only pending links use the legacy catalog.
 * @param product - Selected catalog product.
 * @returns {UnitLinkResponse[] | null} Eligible links, an empty list for unusable configurations, or null for legacy products.
 */
export function campaignPurchaseLinks(
  product: CampaignDraftRow['product'],
): UnitLinkResponse[] | null {
  const links = product?.unitLinks ?? [];
  if (
    links.every(
      (link) =>
        link.isStockUnit === false &&
        link.isPurchaseUnit === false &&
        link.conversionFactor === null &&
        link.isDefaultPurchase === false,
    )
  )
    return null;
  const stock = links.filter((link) => link.isStockUnit);
  if (
    stock.length !== 1 ||
    stock[0]?.status !== 'Active' ||
    stock[0].conversionFactor !== 1 ||
    links.some(
      (link) => !isRecordId(link.unitId) || (link.isDefaultPurchase && !link.isPurchaseUnit),
    ) ||
    new Set(links.map((link) => link.unitId.toLowerCase())).size !== links.length ||
    links.filter((link) => link.isDefaultPurchase).length > 1
  )
    return [];
  for (const link of links) {
    if (link.isStockUnit) continue;
    const factor = link.conversionFactor;
    if (!link.isPurchaseUnit) {
      if (factor !== null) return [];
    } else if (
      typeof factor !== 'number' ||
      !Number.isFinite(factor) ||
      factor < 0.0001 ||
      factor >= 1e14 ||
      !/^\d+(?:\.\d{1,4})?$/.test(String(factor))
    )
      return [];
  }
  return links.filter((link) => link.isPurchaseUnit && link.status === 'Active');
}

/**
 * Projects a purchase link without inventing catalog metadata.
 * @param link - Eligible product-specific unit.
 * @returns {CampaignUnit} Unit fields used by the draft.
 */
export function campaignUnit(link: UnitLinkResponse): CampaignUnit {
  return { id: link.unitId, name: link.unitName, status: link.status };
}

/**
 * Checks the current unit against the same rules used by the picker.
 * @param links - Eligible purchase links, or null for the legacy catalog.
 * @param unit - Selected unit.
 * @returns {boolean} Whether the selection is eligible.
 */
export function acceptsCampaignUnit(
  links: readonly UnitLinkResponse[] | null,
  unit: CampaignUnit,
): boolean {
  if (unit.status !== 'Active' || !isRecordId(unit.id)) return false;
  return (
    links === null || links.some((link) => link.unitId.toLowerCase() === unit.id.toLowerCase())
  );
}

/**
 * Checks a required campaign text field after trimming its boundaries.
 * @param raw - Original campaign text.
 * @param limit - Maximum length after trimming.
 * @returns {'required' | 'maxlength' | null} Validation error for the trimmed text.
 */
export function campaignTextError(raw: string, limit: number): 'required' | 'maxlength' | null {
  const length = raw.trim().length;
  if (!length) return 'required';
  return length > limit ? 'maxlength' : null;
}

/**
 * Validates each row and records the first displayed use of each product.
 * @param rows - Rows in their current visible order.
 * @param mode - Campaign mode determining whether offer quantities apply.
 * @param locale - Decimal input locale.
 * @returns {CampaignRowValidation[]} Field errors and eligible payload items keyed by row.
 */
export function validateCampaignRows(
  rows: readonly CampaignDraftRow[],
  mode: InputCampaignMode,
  locale: string,
): CampaignRowValidation[] {
  const firstProductRow = new Map<string, number>();
  const syntaxError = locale.startsWith('vi')
    ? 'Use a comma for decimals, without grouping separators.'
    : 'Use a dot for decimals, without grouping separators.';
  return rows.map((row, index) => {
    const errors: Partial<Record<CampaignRowField, CampaignFieldError>> = {};
    const { product, unit } = row;
    if (!product) errors.product = { key: 'Please choose an input product.' };
    else if (product.status !== 'Active' || !isRecordId(product.id)) {
      errors.product = { key: 'Choose an active input product again.' };
    } else {
      const id = product.id.toLowerCase();
      const first = firstProductRow.get(id);
      if (first === undefined) firstProductRow.set(id, index + 1);
      else
        errors.product = {
          key: 'This input product was already selected in row {{number}}.',
          number: first,
        };
    }
    const links = campaignPurchaseLinks(product);
    if (links?.length === 0) {
      errors.unit = {
        key: 'This product has no valid active purchase unit. Check its unit configuration.',
      };
    } else if (!unit) errors.unit = { key: 'Please choose a unit of measure.' };
    else if (unit.status !== 'Active' || !isRecordId(unit.id)) {
      errors.unit = { key: 'Choose an active unit of measure again.' };
    } else if (!acceptsCampaignUnit(links, unit)) {
      errors.unit = { key: 'Choose a purchase unit configured for this product.' };
    }

    const price = coordinationNumber(row.price, locale, 'price');
    const offered =
      mode === 'QuantityLimitedOffer' ? coordinationNumber(row.offered, locale, 'quantity') : null;
    if (!price.ok) {
      errors.price = {
        key: !row.price.trim()
          ? 'Please enter an estimated unit price.'
          : price.key === 'Enter a decimal without grouping separators.'
            ? syntaxError
            : price.key,
      };
    }
    if (offered && !offered.ok) {
      errors.offered = {
        key: !row.offered.trim()
          ? 'Enter a positive quantity with at most four decimal places.'
          : offered.key === 'Enter a decimal without grouping separators.'
            ? syntaxError
            : offered.key,
      };
    }
    const item =
      product && unit && !errors.product && !errors.unit && price.ok && (!offered || offered.ok)
        ? {
            inputProductId: product.id,
            unitId: unit.id,
            estimatedUnitPrice: price.value,
            offeredQuantity: offered?.value ?? null,
          }
        : null;
    return { key: row.key, errors, item };
  });
}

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
  if (
    campaignTextError(info.campaignName, CAMPAIGN_TEXT_LIMITS.campaignName) ||
    campaignTextError(info.supplierArrangement, CAMPAIGN_TEXT_LIMITS.supplierArrangement) ||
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
  const items: CampaignItemInput[] = [];
  for (const row of validateCampaignRows(rows, info.mode, locale)) {
    if (!row.item) return null;
    items.push(row.item);
  }
  return {
    campaignName: info.campaignName.trim(),
    supplierArrangement: info.supplierArrangement.trim(),
    registrationStartDate: info.registrationStartDate,
    registrationDeadline: info.registrationDeadline,
    expectedDeliveryDate: info.expectedDeliveryDate || null,
    mode: info.mode,
    deliveryWindowNote: info.deliveryWindowNote.trim() || null,
    notes: info.notes.trim() || null,
    items,
  };
}
