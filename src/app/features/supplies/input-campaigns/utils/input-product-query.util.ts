import { ParamMap, Params } from '@angular/router';
import { MasterDataStatus } from '@api/models/master-data-status';
import { InputProductsGetPaged$Params } from '@api/fn/input-products/input-products-get-paged';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';

/** UI filter and page state, independent of the generated HTTP parameter shape. */
export interface ProductListState {
  readonly pageNumber: number;
  readonly pageSize: PageSize;
  readonly searchTerm: string;
  readonly category: string;
  readonly status: MasterDataStatus | '';
}

/**
 * Returns a fresh unfiltered first page using a supported shared page size.
 * @returns {ProductListState} Initial UI filter state.
 */
export function defaultProductQuery(): ProductListState {
  return { pageNumber: 1, pageSize: 25, searchTerm: '', category: '', status: '' };
}

/**
 * Validates filters and the backend's signed integer paging offset.
 * @param state - Candidate UI filter and page values.
 * @returns {boolean} Whether the state can be sent without clamping or truncation.
 */
export function validProductQuery(state: ProductListState): boolean {
  return (
    Number.isSafeInteger(state.pageNumber) &&
    state.pageNumber >= 1 &&
    (state.pageSize === 12 || state.pageSize === 25 || state.pageSize === 50) &&
    (state.pageNumber - 1) * state.pageSize <= 2147483647 &&
    state.searchTerm.length <= 100 &&
    state.category.length <= 50 &&
    (state.status === '' || state.status === 'Active' || state.status === 'Inactive')
  );
}

/**
 * Restores URL state while rejecting repeated fields and malformed page numbers.
 * @param params - Router query parameters from the current navigation.
 * @returns {ProductListState | null} Valid state, or null for an invalid URL.
 */
export function readProductQuery(params: ParamMap): ProductListState | null {
  const keys = ['PageNumber', 'PageSize', 'SearchTerm', 'Category', 'Status'];
  if (keys.some((key) => params.getAll(key).length > 1)) return null;
  const page = params.get('PageNumber') ?? '1';
  const size = params.get('PageSize') ?? '25';
  const status = params.get('Status') ?? '';
  if (!/^[1-9]\d*$/.test(page) || !['12', '25', '50'].includes(size)) return null;
  if (status !== '' && status !== 'Active' && status !== 'Inactive') return null;
  const pageSize: PageSize = size === '12' ? 12 : size === '50' ? 50 : 25;
  const state: ProductListState = {
    pageNumber: Number(page),
    pageSize,
    status,
    searchTerm: (params.get('SearchTerm') ?? '').trim(),
    category: (params.get('Category') ?? '').trim(),
  };
  return validProductQuery(state) ? state : null;
}

/**
 * Builds generated parameters without serializing empty optional filters.
 * @param state - Validated UI state.
 * @returns {InputProductsGetPaged$Params} Generated operation parameters.
 */
export function productRequest(state: ProductListState): InputProductsGetPaged$Params {
  return {
    PageNumber: state.pageNumber,
    PageSize: state.pageSize,
    ...(state.searchTerm ? { SearchTerm: state.searchTerm } : {}),
    ...(state.category ? { Category: state.category } : {}),
    ...(state.status ? { Status: state.status } : {}),
  };
}

/**
 * Serializes applied filters for reload and browser history restoration.
 * @param state - Validated applied state.
 * @returns {Params} Router query parameters using the generated wire names.
 */
export function productUrlQuery(state: ProductListState): Params {
  return {
    ...productRequest(state),
    PageNumber: String(state.pageNumber),
    PageSize: String(state.pageSize),
  };
}
