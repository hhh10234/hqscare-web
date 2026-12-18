import { ParamMap, Params } from '@angular/router';
import { injectListRouteQuery } from '@core/routing/utils/list-route-query';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from '@shared/components/app-pagination/constants/pagination.constants';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';

export interface OrchardListState<Filter> {
  readonly filter: Filter;
  readonly page: PageChangeEvent;
}

/**
 * Reads one unambiguous value from the query.
 * @param params - Active query parameters.
 * @param key - Query parameter name.
 * @returns A single value or null.
 */
export function queryValue(params: ParamMap, key: string): string | null {
  return params.getAll(key).length === 1 ? params.get(key) : null;
}

/**
 * Reads a positive integer compatible with a signed 32-bit API page parameter.
 * @param value - Raw query value.
 * @param fallback - Value returned for an absent or invalid number.
 * @returns The parsed number or fallback.
 */
export function queryPositiveInteger(value: string | null, fallback: number): number {
  const parsed = value !== null && /^[1-9]\d*$/.test(value) ? Number(value) : 0;
  return parsed > 0 && parsed <= 2_147_483_647 ? parsed : fallback;
}

/**
 * Reads a validated UUID from the active query.
 * @param params - Active query parameters.
 * @param key - Query parameter name.
 * @returns A UUID or null.
 */
export function queryId(params: ParamMap, key: string): string | null {
  const value = queryValue(params, key);
  return isValidUuid(value) ? value.trim() : null;
}

/**
 * Reads a supported option from the active query.
 * @param params - Active query parameters.
 * @param key - Query parameter name.
 * @param options - Valid options for this filter.
 * @returns The matching typed option or null.
 */
export function queryOption<Value extends string>(
  params: ParamMap,
  key: string,
  options: readonly Value[],
): Value | null {
  const value = queryValue(params, key);
  return options.find((option) => option === value) ?? null;
}

/**
 * Reads a strict calendar date from the active query.
 * @param params - Active query parameters.
 * @param key - Query parameter name.
 * @returns A calendar date or null.
 */
export function queryDate(params: ParamMap, key: string): string | null {
  const value = queryValue(params, key);
  return value !== null && isValidCalendarDateString(value) ? value : null;
}

/**
 * Reads a chronological pair of optional date filters.
 * @param params - Active query parameters.
 * @param fromKey - Name of the lower date bound.
 * @param toKey - Name of the upper date bound.
 * @returns Valid optional date bounds.
 */
export function queryDateRange(params: ParamMap, fromKey = 'FromDate', toKey = 'ToDate') {
  const fromDate = queryDate(params, fromKey);
  const toDate = queryDate(params, toKey);
  return fromDate && toDate && fromDate > toDate
    ? { fromDate: null, toDate: null }
    : { fromDate, toDate };
}

/**
 * Reads validated shared pagination with a bounded integer offset.
 * @param params - Active query parameters.
 * @param prefix - Prefix used to isolate an embedded list.
 * @returns A zero-based page and supported page size.
 */
export function readOrchardListPage(params: ParamMap, prefix = ''): PageChangeEvent {
  const requestedSize = queryPositiveInteger(
    queryValue(params, `${prefix}PageSize`),
    DEFAULT_PAGE_SIZE,
  );
  const pageSize = PAGE_SIZE_OPTIONS.find((size) => size === requestedSize) ?? DEFAULT_PAGE_SIZE;
  const requestedIndex = queryPositiveInteger(queryValue(params, `${prefix}PageNumber`), 1) - 1;
  const pageIndex = requestedIndex <= Math.floor(2_147_483_647 / pageSize) ? requestedIndex : 0;
  return { pageIndex, pageSize, first: pageIndex * pageSize };
}

/**
 * Serializes shared pagination with a one-based URL page.
 * @param event - Requested pagination.
 * @param prefix - Prefix used to isolate an embedded list.
 * @returns Query updates for these two keys.
 */
export function orchardListPageParams(event: PageChangeEvent, prefix = ''): Params {
  return {
    [`${prefix}PageNumber`]: event.pageIndex > 0 ? event.pageIndex + 1 : null,
    [`${prefix}PageSize`]: event.pageSize === DEFAULT_PAGE_SIZE ? null : event.pageSize,
  };
}

/**
 * Binds a paginated orchard list to its validated, applied route state.
 * @param readFilter - Decodes only this list's filters.
 * @param writeFilter - Encodes every filter key owned by this list, including null removals.
 * @param prefix - Prefix used to isolate pagination for an embedded list.
 * @param enabled - Tests whether this list is active for the current URL.
 * @returns Helpers to observe state and push filter or pagination actions.
 */
export function injectOrchardListQuery<Filter>(
  readFilter: (params: ParamMap) => Filter,
  writeFilter: (filter: Filter) => Params,
  prefix = '',
  enabled: (params: ParamMap) => boolean = () => true,
) {
  const route = injectListRouteQuery();
  let previousFilter: string | undefined;
  let previousPage: string | undefined;
  let activeState: OrchardListState<Filter> | undefined;
  return {
    watch: (
      apply: (state: OrchardListState<Filter>, initial: boolean, filterChanged: boolean) => void,
    ) => {
      route.watch((params) => {
        if (!enabled(params)) return;
        const filter = readFilter(params);
        const page = readOrchardListPage(params, prefix);
        const filterKey = JSON.stringify(writeFilter(filter));
        const pageKey = JSON.stringify(page);
        const initial = previousFilter === undefined;
        const filterChanged = filterKey !== previousFilter;
        if (!filterChanged && pageKey === previousPage) return;
        previousFilter = filterKey;
        previousPage = pageKey;
        activeState = { filter, page };
        apply(activeState, initial, filterChanged);
      });
    },
    current: () => activeState,
    applyFilter: (filter: Filter) =>
      route.update({ ...writeFilter(filter), [`${prefix}PageNumber`]: null }),
    selectPage: (event: PageChangeEvent, currentPageSize: number) => {
      const pageIndex = event.pageSize === currentPageSize ? event.pageIndex : 0;
      route.update(orchardListPageParams({ ...event, pageIndex }, prefix));
    },
  };
}
