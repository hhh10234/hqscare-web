import { Route, Routes } from '@angular/router';
import { CampaignCoordination } from './detail/coordination/campaign-coordination';
import { CampaignPurchase } from './detail/purchase/campaign-purchase';
import { CampaignAllocations } from './detail/allocations/campaign-allocations';
import { TestBed } from '@angular/core/testing';
import { authGuard } from '@core/routing/auth.guard';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routePrefix } from '@core/routing/route-prefix';
import { INPUT_COORDINATION_ROUTES } from './input-campaigns.routes';
import { CampaignList } from './campaign-list';
import { CampaignDetail } from './detail/campaign-detail';
/**
 * Resolves the node for an input campaign route pattern.
 * @param path - Absolute route pattern.
 * @returns {Route | undefined} The configured node.
 */
function campaignNode(path: string): Route | undefined {
  let children: Routes | undefined = [
    routePrefix(ROUTES_REGISTRY.supplies, INPUT_COORDINATION_ROUTES),
  ];
  let route: Route | undefined;
  for (const segment of path.slice(1).split('/')) {
    route = children?.find((candidate) => candidate.path === segment);
    children = route?.children;
  }
  return route;
}

describe('actual input coordination lazy routes', () => {
  it.each([
    [ROUTE_LINKS.inputCampaignCoordination, CampaignCoordination],
    [ROUTE_LINKS.inputCampaignPurchase, CampaignPurchase],
    [ROUTE_LINKS.inputCampaignAllocations, CampaignAllocations],
    [ROUTE_LINKS.inputCampaigns, CampaignList],
    [ROUTE_LINKS.inputCampaignDetail, CampaignDetail],
  ])('preserves registry identity for $0.path', async (item, component) => {
    const node = campaignNode(item.router);
    const route = node?.children?.find(({ path }) => path === '') ?? node;
    expect(route?.data?.['routeItem']).toBe(item);
    expect(route?.data?.['roles']).toBe(item.role);
    expect(route?.canActivate).toContain(authGuard);
    const load = route?.loadComponent;
    if (!load) throw new Error('Missing lazy loader');
    expect(await TestBed.runInInjectionContext(() => load())).toBe(component);
    if (
      item === ROUTE_LINKS.inputCampaigns ||
      item === ROUTE_LINKS.inputCampaignPurchase ||
      item === ROUTE_LINKS.inputCampaignAllocations ||
      item === ROUTE_LINKS.inputCampaignDetail
    )
      expect(route?.canDeactivate).toContain(dirtyNavigationGuard);
  });
  it('preserves campaign list access and excludes the retired form segment from detail matching', () => {
    const detail = campaignNode('/supplies/input-campaigns/:id');
    expect(detail?.canMatch).toHaveLength(1);
    expect(ROUTE_LINKS.inputCampaigns.role).toEqual(['CooperativeRepresentative', 'OrchardOwner']);
  });
});
