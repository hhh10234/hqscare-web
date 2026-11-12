import { CampaignCoordination } from './campaign-coordination/campaign-coordination';
import { CampaignPurchase } from './campaign-purchase/campaign-purchase';
import { CampaignAllocations } from './campaign-allocations/campaign-allocations';
import { TestBed } from '@angular/core/testing';
import { authGuard } from '@core/routing/auth.guard';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { INPUT_COORDINATION_ROUTES } from './input-coordination.routes';
import { InputProducts } from './input-products/input-products';
import { CampaignList } from './campaign-list/campaign-list';
import { CampaignCreate } from './campaign-create/campaign-create';
import { CampaignDetail } from './campaign-detail/campaign-detail';
describe('actual input coordination lazy routes', () => {
  it.each([
    [ROUTES_REGISTRY.inputProducts, InputProducts],
    [ROUTES_REGISTRY.inputCampaignCoordination, CampaignCoordination],
    [ROUTES_REGISTRY.inputCampaignPurchase, CampaignPurchase],
    [ROUTES_REGISTRY.inputCampaignAllocations, CampaignAllocations],
    [ROUTES_REGISTRY.inputCampaigns, CampaignList],
    [ROUTES_REGISTRY.inputCampaignCreate, CampaignCreate],
    [ROUTES_REGISTRY.inputCampaignDetail, CampaignDetail],
  ])('preserves registry identity for $0.path', async (item, component) => {
    const route = INPUT_COORDINATION_ROUTES.find((r) => r.path === item.path);
    expect(route?.data?.['routeItem']).toBe(item);
    expect(route?.data?.['roles']).toBe(item.role);
    expect(route?.canActivate).toContain(authGuard);
    const load = route?.loadComponent;
    if (!load) throw new Error('Missing lazy loader');
    expect(await TestBed.runInInjectionContext(() => load())).toBe(component);
    if (
      item === ROUTES_REGISTRY.inputCampaignPurchase ||
      item === ROUTES_REGISTRY.inputCampaignAllocations ||
      item === ROUTES_REGISTRY.inputCampaignCreate ||
      item === ROUTES_REGISTRY.inputCampaignDetail
    )
      expect(route?.canDeactivate).toContain(dirtyNavigationGuard);
  });
  it('registers create before the dynamic identifier and restricts it to the cooperative', () => {
    expect(
      INPUT_COORDINATION_ROUTES.findIndex((r) => r.path === 'input-campaigns/create'),
    ).toBeLessThan(INPUT_COORDINATION_ROUTES.findIndex((r) => r.path === 'input-campaigns/:id'));
    expect(ROUTES_REGISTRY.inputCampaignCreate.role).toEqual(['CooperativeRepresentative']);
    expect(ROUTES_REGISTRY.inputCampaigns.role).toEqual([
      'CooperativeRepresentative',
      'OrchardOwner',
    ]);
  });
});
