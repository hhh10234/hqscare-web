import { CropCatalogGetFruitTypes$Params } from '@api/fn/crop-catalog/crop-catalog-get-fruit-types';
import { CropCatalogFilterScope } from '@api/models';
import { ParamMap, Params } from '@angular/router';
import { readListPageIndex, readSingleListParam } from '@core/routing/utils/list-route-query';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';

export const CROP_CATALOG_PAGE_SIZE = 12;
export const CROP_CATALOG_VARIETY_PAGE_SIZE = 20;

export interface CropCatalogFilters {
  readonly searchTerm: string;
  readonly status: 'Active' | 'Inactive' | '';
  readonly fruitTypeId: string;
  readonly filterScope: CropCatalogFilterScope;
}

export interface CropCatalogQuery extends CropCatalogFilters {
  readonly pageNumber: number;
  readonly pageSize: PageSize;
}

/**
 * Accepts only sizes supported by the parent paginator.
 * @param value - Single query parameter value.
 * @returns {PageSize | undefined} Explicit valid size, if supplied.
 */
function readCropPageSize(value: string | null): PageSize | undefined {
  const size = Number(value);
  return String(size) === value && isValidPageSize(size) ? size : undefined;
}

/**
 * Normalizes the catalog query using the parent table's pagination and known filters.
 * @param params - Query parameters from the active or legacy URL.
 * @returns {CropCatalogQuery} Normalized catalog view state.
 */
export function readCropCatalogQuery(params: ParamMap): CropCatalogQuery {
  const pageSize =
    readCropPageSize(readSingleListParam(params, 'PageSize')) ?? CROP_CATALOG_PAGE_SIZE;
  const search = (readSingleListParam(params, 'SearchTerm') ?? '').trim();
  const status = readSingleListParam(params, 'Status');
  const parent = readSingleListParam(params, 'FruitTypeId') ?? '';
  const scope = readSingleListParam(params, 'FilterScope');
  return {
    searchTerm: search.length <= 100 ? search : '',
    status: status === 'Active' || status === 'Inactive' ? status : '',
    fruitTypeId: isRecordId(parent) ? parent.toLowerCase() : '',
    filterScope: scope === 'FruitType' || scope === 'Variety' ? scope : null,
    pageNumber: readListPageIndex(readSingleListParam(params, 'PageNumber'), pageSize) + 1,
    pageSize,
  };
}

type CropCatalogReadFilters = Pick<
  CropCatalogGetFruitTypes$Params,
  'SearchTerm' | 'Status' | 'FilterScope'
>;

/**
 * Converts applied filters to the query names shared by both generated reads.
 * @param filters - Current catalog filters.
 * @returns {CropCatalogReadFilters} Shared wire filters with empty values omitted.
 */
export function cropCatalogReadFilters(filters: CropCatalogFilters): CropCatalogReadFilters {
  return {
    SearchTerm: filters.searchTerm || undefined,
    Status: filters.status || undefined,
    FilterScope: filters.filterScope ?? undefined,
  };
}

/**
 * Keeps compatible query values when redirecting a legacy catalog link.
 * @param params - Query parameters from the legacy route.
 * @param source - Catalog level represented by the old link.
 * @returns {Params} Allowlisted parameters for the canonical route.
 */
export function legacyCropCatalogParams(
  params: ParamMap,
  source: 'fruit-types' | 'varieties',
): Params {
  const query = readCropCatalogQuery(params);
  const filters = {
    ...(query.searchTerm ? { SearchTerm: query.searchTerm } : {}),
    ...(query.status ? { Status: query.status } : {}),
    ...(query.searchTerm || query.status
      ? { FilterScope: source === 'fruit-types' ? 'FruitType' : 'Variety' }
      : {}),
  };
  if (source === 'varieties') {
    return query.fruitTypeId ? { ...filters, FruitTypeId: query.fruitTypeId } : filters;
  }
  const pageSize = readCropPageSize(readSingleListParam(params, 'PageSize'));
  const page = readSingleListParam(params, 'PageNumber');
  return {
    ...filters,
    ...(String(query.pageNumber) === page ? { PageNumber: query.pageNumber } : {}),
    ...(pageSize !== undefined ? { PageSize: pageSize } : {}),
  };
}

/**
 * Identifies the applied filters independently of the parent table's page and page size.
 * @param filters - Normalized catalog filters.
 * @returns {string} Identity for child list state.
 */
export function cropCatalogFilterKey(filters: CropCatalogFilters): string {
  return JSON.stringify([
    filters.searchTerm,
    filters.status,
    filters.fruitTypeId,
    filters.filterScope,
  ]);
}
