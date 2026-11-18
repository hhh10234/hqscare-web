import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';

/**
 * Resolves an internal cooperative page from registry metadata after validating its segment.
 * @param id - Campaign identifier.
 * @param page - Target cooperative page.
 * @returns {string | null} Safe internal URL or invalid-record marker.
 */
export function purchaseCoordinationUrl(
  id: string,
  page: 'coordination' | 'purchase' | 'allocations',
): string | null {
  if (!isRecordId(id)) return null;
  const item =
    page === 'purchase'
      ? ROUTES_REGISTRY.inputCampaignPurchase
      : page === 'allocations'
        ? ROUTES_REGISTRY.inputCampaignAllocations
        : ROUTES_REGISTRY.inputCampaignCoordination;
  return item.router.replace(':id', encodeURIComponent(id));
}
