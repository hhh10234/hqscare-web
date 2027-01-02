import { AbstractControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import {
  OutputContractItemResponse as OutputContractItemDto,
  PaginationMetadata,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { isHarvestMassUnitCode } from '@core/harvests/utils/harvest-record.util';
import { IncompleteListError } from '@core/http/utils/http-error.util';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { ContractLookups, LookupOption } from '../models/contract-lookups.model';

/** Page size used when reading whole lookup lists (backend maximum is 100). */
export const LOOKUP_PAGE_SIZE = 100;

/** Maximum length of a change, closure or correction reason (AMENDMENT-v0.5 §0). */
export const REASON_MAX_LENGTH = 500;

/**
 * Rejects an empty or whitespace-only value with the standard `required` key.
 * @param control - Text control.
 * @returns {ValidationErrors | null} `required` when blank.
 */
export function notBlank(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim() ? null : { required: true };
}

/** Validators of a mandatory reason: not blank, at most 500 characters. */
export const REASON_VALIDATORS: ValidatorFn[] = [notBlank, Validators.maxLength(REASON_MAX_LENGTH)];

/** Largest delivery tolerance of a contract item, in percent (GBR-147). */
export const MAX_TOLERANCE_PERCENT = 20;

/**
 * Units a contract item may use: orchards deliver from harvests kept in kilograms, so only units of mass work (GBR-133).
 * @param units - Units of the catalog.
 * @param current - Unit already on the item; it stays selectable even when it is not a unit of mass.
 * @returns {LookupOption[]} Active units of mass, plus the current one.
 */
export function massUnits(units: readonly LookupOption[], current?: string | null): LookupOption[] {
  return units.filter(
    (u) => u.id === current || (u.active && isHarvestMassUnitCode(u.shortLabel ?? '')),
  );
}

/**
 * Whether a delivery deadline falls after the contract expires.
 * @param deadline - Delivery deadline of an item.
 * @param expiry - Expiry date of the contract.
 * @returns {boolean} False while either date is missing.
 */
export function isAfterExpiry(deadline: unknown, expiry: unknown): boolean {
  if (!(deadline instanceof Date) || !(expiry instanceof Date)) return false;
  const a = formatLocalDate(deadline);
  const b = formatLocalDate(expiry);
  return !!a && !!b && a > b;
}

/** Validators of a delivery tolerance: a percentage from 0 to 20 with at most two decimals. */
export const TOLERANCE_VALIDATORS: ValidatorFn[] = [
  Validators.required,
  decimalValidator({ scale: 2, allowZero: true }),
  (control) => {
    const value = parseDecimal(String(control.value ?? ''));
    return value !== null && value > MAX_TOLERANCE_PERCENT ? { max: true } : null;
  },
];

/** Upper bound of pages read for one lookup list, to keep a runaway list bounded. */
export const LOOKUP_MAX_PAGES = 20;

/** PrimeNG tag severities used by status badges. */
export type StatusSeverity = 'success' | 'info' | 'warn' | 'danger' | 'secondary';

/**
 * Reads every page of a paged endpoint, up to a fixed bound.
 * @param fetch - Reads one 1-based page.
 * @param maxPages - Highest page number to read.
 * @returns {Promise<T[]>} Items of all pages in order.
 * @throws {IncompleteListError} When pages remain after the bound, so no row is left out silently.
 */
export async function collectPages<T>(
  fetch: (pageNumber: number) => Promise<{ items: T[]; metadata: PaginationMetadata }>,
  maxPages: number = LOOKUP_MAX_PAGES,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const result = await fetch(page);
    items.push(...result.items);
    if (!result.metadata.hasNextPage) return items;
  }
  throw new IncompleteListError();
}

/**
 * Resolves the display label of a lookup record.
 * @param options - Lookup entries.
 * @param id - Record ID, possibly absent.
 * @returns {string} The label, or an em dash when unknown.
 */
export function labelOf(options: readonly LookupOption[], id: string | null | undefined): string {
  if (!id) return '—';
  return options.find((option) => option.id === id)?.label ?? '—';
}

/**
 * Resolves the compact label of a lookup record, used next to quantities ("5.000 KG").
 * @param options - Lookup entries.
 * @param id - Record ID, possibly absent.
 * @returns {string} The short label, the full label when none is set, or an empty string when unknown.
 */
export function shortLabelOf(
  options: readonly LookupOption[],
  id: string | null | undefined,
): string {
  const option = id ? options.find((o) => o.id === id) : undefined;
  return option ? (option.shortLabel ?? option.label) : '';
}

function shortCriteria(criteria: string): string {
  const text = criteria.trim();
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

/**
 * Builds the short product label of a contract item from its catalogs.
 * @param item - Contract item, possibly absent.
 * @param lookups - Loaded catalogs.
 * @param siblings - Items of the same contract; an item that shares fruit and variety with one of them also shows its criteria.
 * @returns {string} "Fruit · Variety", with unknown parts left out.
 */
export function contractItemLabel(
  item: OutputContractItemDto | undefined,
  lookups: ContractLookups,
  siblings: readonly OutputContractItemDto[] = [],
): string {
  if (!item) return '—';
  const parts = [labelOf(lookups.fruitTypes, item.fruitTypeId)];
  if (item.varietyId) parts.push(labelOf(lookups.varieties, item.varietyId));
  const alike = (other: OutputContractItemDto): boolean =>
    other.id !== item.id &&
    other.fruitTypeId === item.fruitTypeId &&
    other.varietyId === item.varietyId;
  if (siblings.some(alike)) parts.push(shortCriteria(item.qualityCriteria));
  return parts.join(' · ');
}

/**
 * Maps a contract status to its translation key.
 * @param status - Backend contract status.
 * @returns {string} English i18n key.
 */
export function contractStatusLabel(status: string | null | undefined): string {
  if (status === 'Open') return 'Contract open';
  if (status === 'Completed') return 'Contract completed';
  if (status === 'ClosedShort') return 'Contract closed short';
  if (status === 'Cancelled') return 'Contract cancelled';
  return 'Unknown status';
}

/**
 * Maps a contract status to a tag severity.
 * @param status - Backend contract status.
 * @returns {StatusSeverity} Badge severity.
 */
export function contractStatusSeverity(status: string | null | undefined): StatusSeverity {
  if (status === 'Open') return 'info';
  if (status === 'Completed') return 'success';
  if (status === 'ClosedShort') return 'warn';
  if (status === 'Cancelled') return 'danger';
  return 'secondary';
}

/**
 * Maps a supply request status to its translation key.
 * @param status - Backend supply request status.
 * @returns {string} English i18n key.
 */
export function supplyStatusLabel(status: string | null | undefined): string {
  if (status === 'Draft') return 'Draft';
  if (status === 'Published') return 'Published';
  if (status === 'Closed') return 'Closed';
  return 'Unknown status';
}

/**
 * Maps a supply request status to a tag severity.
 * @param status - Backend supply request status.
 * @returns {StatusSeverity} Badge severity.
 */
export function supplyStatusSeverity(status: string | null | undefined): StatusSeverity {
  if (status === 'Draft') return 'secondary';
  if (status === 'Published') return 'success';
  return 'secondary';
}

/**
 * Maps a supplementary request status to its translation key.
 * @param status - Backend supplementary request status.
 * @returns {string} English i18n key.
 */
export function supplementaryStatusLabel(status: string | null | undefined): string {
  if (status === 'Open') return 'Open request';
  if (status === 'Closed') return 'Closed';
  return 'Unknown status';
}

/**
 * Maps a supplementary request status to a tag severity.
 * @param status - Backend supplementary request status.
 * @returns {StatusSeverity} Badge severity.
 */
export function supplementaryStatusSeverity(status: string | null | undefined): StatusSeverity {
  return status === 'Open' ? 'info' : 'secondary';
}

/**
 * Maps a delivery lot status to its translation key.
 * @param status - Backend delivery lot status.
 * @returns {string} English i18n key.
 */
export function lotStatusLabel(status: string | null | undefined): string {
  if (status === 'Delivered') return 'Awaiting receipt';
  if (status === 'Received') return 'Awaiting inspection';
  if (status === 'Inspected') return 'Inspected';
  if (status === 'Cancelled') return 'Lot cancelled';
  return 'Unknown status';
}

/**
 * Maps a delivery lot status to a tag severity.
 * @param status - Backend delivery lot status.
 * @returns {StatusSeverity} Badge severity.
 */
export function lotStatusSeverity(status: string | null | undefined): StatusSeverity {
  if (status === 'Delivered') return 'warn';
  if (status === 'Received') return 'info';
  if (status === 'Inspected') return 'success';
  return 'secondary';
}

/**
 * Computes accepted progress against a target as a bounded percentage.
 * @param accepted - Accepted quantity.
 * @param required - Required quantity.
 * @returns {number} Whole percentage between 0 and 100.
 */
export function progressPercent(accepted: number, required: number): number {
  if (!Number.isFinite(accepted) || !Number.isFinite(required) || required <= 0) return 0;
  return Math.max(0, Math.min(100, Math.floor((accepted / required) * 100)));
}

/**
 * Maps an allocation warning code to its translation key.
 * @param code - Warning code returned by the allocation preview.
 * @returns {string} English i18n key.
 */
export function allocationWarningLabel(code: string): string {
  if (code === 'ContractAllocation.BelowTarget')
    return 'Total allocation is below the contract target for this item.';
  if (code === 'ContractAllocation.AboveTarget')
    return 'Total allocation is above the contract quantity and its tolerance for this item.';
  if (code === 'ContractAllocation.AboveCommitment')
    return 'This orchard is allocated more than it committed.';
  if (code === 'ContractAllocation.TermsNotReconfirmed')
    return 'The orchard has not confirmed the new terms.';
  return 'The allocation plan has a warning.';
}

/**
 * Contract items whose terms an amendment changed in a way supply requests may need to follow.
 * @param before - Items before the amendment.
 * @param after - Items returned by the amendment.
 * @returns {Set<string>} Ids of items with new quality criteria or required quantity.
 */
export function termsChangedItemIds(
  before: readonly OutputContractItemDto[],
  after: readonly OutputContractItemDto[],
): Set<string> {
  const changed = new Set<string>();
  for (const next of after) {
    const prev = before.find((item) => item.id === next.id);
    if (!prev) continue;
    if (
      prev.qualityCriteria.trim() !== next.qualityCriteria.trim() ||
      prev.requiredQuantity !== next.requiredQuantity
    )
      changed.add(next.id);
  }
  return changed;
}

/**
 * Whether a published or closed supply request of the contract carries one of the changed items,
 * so the cooperative should review it after amending the contract.
 * @param changed - Ids of changed contract items.
 * @param contractId - Amended contract UUID.
 * @param requests - Supply requests visible to the cooperative.
 * @returns {boolean} True when a reminder is due.
 */
export function needsSupplyRequestUpdate(
  changed: ReadonlySet<string>,
  contractId: string,
  requests: readonly SupplyRequestDetailDto[],
): boolean {
  return requests.some(
    (request) =>
      request.outputContractId === contractId &&
      (request.status === 'Published' || request.status === 'Closed') &&
      request.items.some((item) => changed.has(item.contractItemId)),
  );
}

/**
 * Translation key of an orchard's answer to a supplementary request (GBR-143).
 * @param request - Supplementary request with its answer and deadline.
 * @param today - Current local day as `yyyy-MM-dd`.
 * @returns {string} English i18n key; an unanswered request past its deadline reads as expired.
 */
export function supplementaryResponseLabel(
  request: Pick<SupplementaryRequestDetailDto, 'responseStatus' | 'responseDeadline'>,
  today: string,
): string {
  if (request.responseStatus === 'Accepted') return 'Orchard accepted';
  if (request.responseStatus === 'Declined') return 'Orchard declined';
  const deadline = request.responseDeadline?.slice(0, 10);
  return deadline && deadline < today ? 'Answer expired' : 'Awaiting answer';
}

/**
 * Tag severity of an orchard's answer to a supplementary request.
 * @param label - Key returned by {@link supplementaryResponseLabel}.
 * @returns {StatusSeverity} Badge severity.
 */
export function supplementaryResponseSeverity(label: string): StatusSeverity {
  if (label === 'Orchard accepted') return 'success';
  if (label === 'Awaiting answer') return 'warn';
  return 'danger';
}
