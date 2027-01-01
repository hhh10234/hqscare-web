import { ParamMap } from '@angular/router';
import { OutputContractStatus } from '@api/models';
import { readSingleListParam } from '@core/routing/utils/list-route-query';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { parseLocalDate } from '@shared/utils/calendar-date.util';

/** Contract statuses in the order the filter lists them. */
export const CONTRACT_STATUSES = ['Open', 'Completed', 'ClosedShort', 'Cancelled'] as const;

const KEYS = ['PageNumber', 'PageSize', 'SearchTerm', 'Status', 'SignedFrom', 'SignedTo'] as const;
const SEARCH_MAX_LENGTH = 200;

/** Page and filters of the contract list, as kept in the address. */
export interface ContractListQuery {
  readonly page: number;
  readonly pageSize: PageSize;
  readonly searchTerm: string;
  readonly status: OutputContractStatus | null;
  readonly signedFrom: string | null;
  readonly signedTo: string | null;
}

/**
 * Narrows a value to a contract status.
 * @param value - Raw filter or address value.
 * @returns {OutputContractStatus | null} The status, or null when it is not one.
 */
export function contractStatus(value: unknown): OutputContractStatus | null {
  return CONTRACT_STATUSES.find((status) => status === value) ?? null;
}

/**
 * Reads the list state from the address.
 * @param params - Query parameters of the route.
 * @returns {ContractListQuery | null} The state, or null when the address was written wrongly.
 */
export function readContractListQuery(params: ParamMap): ContractListQuery | null {
  if (KEYS.some((key) => params.getAll(key).length > 1)) return null;
  const rawPage = readSingleListParam(params, 'PageNumber') ?? '1';
  const pageSize = Number(readSingleListParam(params, 'PageSize') ?? '25');
  const page = /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : NaN;
  const searchTerm = (readSingleListParam(params, 'SearchTerm') ?? '').trim();
  const rawStatus = readSingleListParam(params, 'Status');
  const status = contractStatus(rawStatus);
  const signedFrom = readSingleListParam(params, 'SignedFrom');
  const signedTo = readSingleListParam(params, 'SignedTo');
  if (
    !isValidPageSize(pageSize) ||
    !Number.isSafeInteger(page) ||
    (page - 1) * pageSize > 2147483647 ||
    searchTerm.length > SEARCH_MAX_LENGTH ||
    (rawStatus !== null && !status) ||
    (signedFrom !== null && !parseLocalDate(signedFrom)) ||
    (signedTo !== null && !parseLocalDate(signedTo)) ||
    (signedFrom !== null && signedTo !== null && signedTo < signedFrom)
  )
    return null;
  return { page, pageSize, searchTerm, status, signedFrom, signedTo };
}

/**
 * Keeps only the filters that are set, as the API names them.
 * @param query - List state.
 * @returns Filters without the page.
 */
export function contractListFilters(query: ContractListQuery) {
  return {
    ...(query.searchTerm ? { searchTerm: query.searchTerm } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.signedFrom ? { signedFrom: query.signedFrom } : {}),
    ...(query.signedTo ? { signedTo: query.signedTo } : {}),
  };
}
