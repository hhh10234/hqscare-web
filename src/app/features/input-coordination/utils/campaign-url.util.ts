import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
/**
 * Creates a detail link from the route registry after validating the record identifier.
 * @param id - Server campaign identifier.
 * @returns {string | null} Safe internal detail URL or null for malformed identifiers.
 */
export function campaignDetailUrl(id: string): string | null {
  return isRecordId(id)
    ? ROUTES_REGISTRY.inputCampaignDetail.router.replace(':id', encodeURIComponent(id))
    : null;
}
