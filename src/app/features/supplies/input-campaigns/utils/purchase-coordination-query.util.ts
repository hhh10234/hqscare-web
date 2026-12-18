import { ParamMap, Params } from '@angular/router';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { CoordinationQuery, CoordinationRegion } from '../models/purchase-coordination.model';
import { COORDINATION_DEFAULT_PAGE_SIZE } from '../constants/purchase-coordination.constants';

/** @returns {CoordinationQuery} Fresh independent region defaults. */
export function defaultCoordinationQuery(): CoordinationQuery {
  return {
    pageNumber: 1,
    pageSize: COORDINATION_DEFAULT_PAGE_SIZE,
    campaignItemId: '',
    targetOrchardId: '',
  };
}
/**
 * Reads one region without conflating its pagination with campaign-list context.
 * @param params - Router query map.
 * @param region - Independent table region.
 * @returns {CoordinationQuery | null} Validated query or explicit invalid marker.
 */
export function readCoordinationQuery(
  params: ParamMap,
  region: CoordinationRegion,
): CoordinationQuery | null {
  const names = ['PageNumber', 'PageSize', 'CampaignItemId', 'TargetOrchardId'];
  if (names.some((name) => params.getAll(region + name).length > 1)) return null;
  const page = params.get(region + 'PageNumber') ?? '1';
  const size = params.get(region + 'PageSize') ?? '25';
  const item = params.get(region + 'CampaignItemId') ?? '';
  const orchard = params.get(region + 'TargetOrchardId') ?? '';
  if (
    !/^[1-9]\d*$/.test(page) ||
    !['12', '25', '50'].includes(size) ||
    (item !== '' && !isRecordId(item)) ||
    (orchard !== '' && !isRecordId(orchard)) ||
    (region === 'Summary' && orchard !== '')
  )
    return null;
  const pageNumber = Number(page),
    pageSize = size === '12' ? 12 : size === '50' ? 50 : 25;
  if (!Number.isSafeInteger(pageNumber) || (pageNumber - 1) * pageSize > 2147483647) return null;
  return { pageNumber, pageSize, campaignItemId: item, targetOrchardId: orchard };
}
/**
 * Produces namespaced URL changes, removing cleared filters on merged navigation.
 * @param query - Applied region query.
 * @param region - Region namespace.
 * @returns {Params} Router query changes.
 */
export function coordinationUrlQuery(query: CoordinationQuery, region: CoordinationRegion): Params {
  return {
    [region + 'PageNumber']: String(query.pageNumber),
    [region + 'PageSize']: String(query.pageSize),
    [region + 'CampaignItemId']: query.campaignItemId || null,
    [region + 'TargetOrchardId']: query.targetOrchardId || null,
  };
}
