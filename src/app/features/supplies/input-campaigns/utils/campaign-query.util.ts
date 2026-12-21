import { ParamMap, Params } from '@angular/router';
import { InputCampaignsGetPaged$Params } from '@api/fn/input-campaigns/input-campaigns-get-paged';
import { CampaignQuery } from '../models/coordination-ui.model';
import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { InputCampaignStatus } from '@api/models/input-campaign-status';

/** @returns {CampaignQuery} Fresh campaign list defaults. */
export function defaultCampaignQuery(): CampaignQuery {
  return { pageNumber: 1, pageSize: 25, searchTerm: '', status: '', mode: '' };
}
/**
 * Narrows a status query without casting external text.
 * @param value - URL status text.
 * @returns {boolean} Whether the text is a generated status or empty filter.
 */
function isStatus(value: string): value is InputCampaignStatus | '' {
  return (
    value === '' ||
    value === 'Draft' ||
    value === 'Open' ||
    value === 'RegistrationClosed' ||
    value === 'Purchased' ||
    value === 'Cancelled'
  );
}
/**
 * Narrows a campaign mode query.
 * @param value - URL mode text.
 * @returns {boolean} Whether the text is a generated mode or empty filter.
 */
function isMode(value: string): value is InputCampaignMode | '' {
  return value === '' || value === 'DemandCollection' || value === 'QuantityLimitedOffer';
}
/**
 * Validates list state including the signed backend offset limit.
 * @param state - Candidate list query.
 * @returns {boolean} Whether the query can be sent without coercion.
 */
export function validCampaignQuery(state: CampaignQuery): boolean {
  return (
    Number.isSafeInteger(state.pageNumber) &&
    state.pageNumber >= 1 &&
    [12, 25, 50].includes(state.pageSize) &&
    (state.pageNumber - 1) * state.pageSize <= 2147483647 &&
    state.searchTerm.length <= 100 &&
    isStatus(state.status) &&
    isMode(state.mode)
  );
}
/**
 * Reads filters and rejects repeated or malformed URL values.
 * @param params - Current router query map.
 * @returns {CampaignQuery | null} Validated state or invalid-query marker.
 */
export function readCampaignQuery(params: ParamMap): CampaignQuery | null {
  if (
    ['PageNumber', 'PageSize', 'SearchTerm', 'Status', 'Mode'].some(
      (key) => params.getAll(key).length > 1,
    )
  )
    return null;
  const page = params.get('PageNumber') ?? '1';
  const size = params.get('PageSize') ?? '25';
  const status = params.get('Status') ?? '';
  const mode = params.get('Mode') ?? '';
  if (
    !/^[1-9]\d*$/.test(page) ||
    !['12', '25', '50'].includes(size) ||
    !isStatus(status) ||
    !isMode(mode)
  )
    return null;
  const state: CampaignQuery = {
    pageNumber: Number(page),
    pageSize: size === '12' ? 12 : size === '50' ? 50 : 25,
    searchTerm: (params.get('SearchTerm') ?? '').trim(),
    status,
    mode,
  };
  return validCampaignQuery(state) ? state : null;
}
/**
 * Omits empty filters from the generated request.
 * @param state - Validated applied query.
 * @returns {InputCampaignsGetPaged$Params} Supported operation parameters.
 */
export function campaignRequest(state: CampaignQuery): InputCampaignsGetPaged$Params {
  return {
    pageNumber: state.pageNumber,
    pageSize: state.pageSize,
    ...(state.searchTerm ? { searchTerm: state.searchTerm } : {}),
    ...(state.status ? { status: state.status } : {}),
    ...(state.mode ? { mode: state.mode } : {}),
  };
}
/**
 * Serializes filters for back and reload restoration.
 * @param state - Applied list state.
 * @returns {Params} Router query parameters.
 */
export function campaignUrlQuery(state: CampaignQuery): Params {
  return {
    PageNumber: String(state.pageNumber),
    PageSize: String(state.pageSize),
    ...(state.searchTerm ? { SearchTerm: state.searchTerm } : {}),
    ...(state.status ? { Status: state.status } : {}),
    ...(state.mode ? { Mode: state.mode } : {}),
  };
}
