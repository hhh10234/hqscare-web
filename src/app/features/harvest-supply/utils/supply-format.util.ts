import { AbstractControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import {
  PaginationMetadata,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
  SupplyRequestItemResponse as SupplyRequestItemDto,
} from '@api/models';
import { IncompleteListError } from '@core/http/utils/http-error.util';
import { formatLocalDate } from '@shared/utils/calendar-date.util';

/** Page size used when reading whole lists (backend maximum is 100). */
export const LOOKUP_PAGE_SIZE = 100;

/** Upper bound of pages read for one list, to keep a runaway list bounded. */
export const LOOKUP_MAX_PAGES = 20;

/** PrimeNG tag severities used by status badges. */
export type StatusSeverity = 'success' | 'info' | 'warn' | 'danger' | 'secondary';

/**
 * Rejects an empty or whitespace-only value with the standard `required` key.
 * @param control - Text control.
 * @returns {ValidationErrors | null} `required` when blank.
 */
export function notBlank(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim() ? null : { required: true };
}

/** Validators of a mandatory change reason: not blank, at most 500 characters (AMENDMENT-v0.5 §0). */
export const REASON_VALIDATORS: ValidatorFn[] = [notBlank, Validators.maxLength(500)];

/**
 * One supply request item flattened with its parent request for the owner views.
 */
export interface SupplyItemOption {
  readonly id: string;
  readonly contractItemId: string;
  readonly requestCode: string;
  readonly quantityNeeded: number;
  readonly qualityCriteria: string;
  readonly responseDeadline: string;
  readonly deliveryDeadline: string;
  /** Fruit type, optional variety and unit, e.g. "Mango · Cat Hoa Loc · kg". */
  readonly product: string;
  readonly label: string;
  /** Short unit code, e.g. "KG". */
  readonly unitCode?: string;
  /** Price the cooperative pays members per unit, when set. */
  readonly memberPurchasePrice?: number | null;
  /** Price the cooperative pays for fruit below the contract criteria, when it buys such fruit. */
  readonly downgradedMemberPrice?: number | null;
  /** Service fee the cooperative deducts per sold unit. */
  readonly serviceFeePerUnit?: number;
  /** Version of the item terms the owner is looking at, sent back when committing. */
  readonly termsVersion?: number;
}

/** Quota an orchard accepted for one supply request item, with what it has delivered so far. */
export interface SupplyItemQuota {
  readonly quota: number;
  /** Delivered quantity, cancelled lots excluded. */
  readonly delivered: number;
  /** Part of the delivered quantity that passed inspection. */
  readonly accepted: number;
}

/**
 * Names what a supply request item asks for from its catalog fields.
 * @param item - Supply request item with catalog names.
 * @returns {string} Fruit type, variety when present, and unit joined with a middle dot.
 */
export function productLabel(
  item: Pick<SupplyRequestItemDto, 'fruitTypeName' | 'varietyName' | 'unitName'>,
): string {
  return joinParts([item.fruitTypeName, item.varietyName, item.unitName]);
}

/**
 * Names one supply request item inside pickers and lot lists. An item that shares fruit and variety
 * with another one of the request also shows its criteria, so the two stay apart.
 * @param requestCode - Code of the parent supply request.
 * @param item - Supply request item with catalog names.
 * @param siblings - Items of the same supply request.
 * @returns {string} Request code, fruit type, variety, criteria when needed and unit joined with a middle dot.
 */
export function supplyItemLabel(
  requestCode: string,
  item: SupplyItemName,
  siblings: readonly SupplyItemName[] = [],
): string {
  const alike = siblings.some(
    (other) =>
      other.id !== item.id &&
      other.fruitTypeName === item.fruitTypeName &&
      other.varietyName === item.varietyName,
  );
  return joinParts([
    requestCode,
    item.fruitTypeName,
    item.varietyName,
    alike ? shorten(item.qualityCriteria, 40) : null,
    item.unitName,
  ]);
}

type SupplyItemName = Pick<
  SupplyRequestItemDto,
  'id' | 'fruitTypeName' | 'varietyName' | 'qualityCriteria' | 'unitName'
>;

function joinParts(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((part): part is string => !!part && part.trim().length > 0).join(' · ');
}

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
 * Shortens a free-text value for use inside a picker label.
 * @param text - Source text.
 * @param max - Maximum length kept.
 * @returns {string} Text cut with an ellipsis when longer than `max`.
 */
export function shorten(text: string, max = 60): string {
  const value = text.trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/**
 * Flattens published supply requests into item options labelled by request code and criteria.
 * @param requests - Published supply requests.
 * @returns {SupplyItemOption[]} One option per supply request item.
 */
export function supplyItemOptions(requests: readonly SupplyRequestDetailDto[]): SupplyItemOption[] {
  return requests.flatMap((request) =>
    request.items.map((item) => ({
      id: item.id,
      contractItemId: item.contractItemId,
      requestCode: request.requestCode,
      quantityNeeded: item.quantityNeeded,
      qualityCriteria: item.qualityCriteria,
      responseDeadline: item.responseDeadline,
      deliveryDeadline: item.deliveryDeadline,
      product: productLabel(item),
      label: supplyItemLabel(request.requestCode, item, request.items),
      unitCode: item.unitCode,
    })),
  );
}

/** Kilograms per unit for the mass units a harvest record can be measured in. */
const MASS_UNIT_FACTORS: Readonly<Record<string, number>> = { KG: 1, TA: 100, TAN: 1000 };

/**
 * Kilograms in one unit of an item, when the unit is a mass unit harvests are recorded in.
 * @param unitCode - Item unit code, e.g. "KG".
 * @returns {number | null} Factor to kilograms, or null for other units (crates, pieces…).
 */
export function massUnitFactor(unitCode: string | null | undefined): number | null {
  return MASS_UNIT_FACTORS[(unitCode ?? '').trim().toUpperCase()] ?? null;
}

/**
 * Whether today (local calendar) is on or before a deadline date string.
 * @param deadline - Deadline as `yyyy-MM-dd`.
 * @param today - Current local date.
 * @returns {boolean} True while the deadline has not passed.
 */
export function isOnOrBefore(deadline: string, today: Date): boolean {
  const current = formatLocalDate(today);
  return !!current && current <= deadline;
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
