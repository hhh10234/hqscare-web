import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';

export const INPUT_COORDINATION_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.inputCampaigns, {
    loadComponent: () => import('./campaign-list/campaign-list').then((m) => m.CampaignList),
  }),
  routeFor(ROUTES_REGISTRY.inputCampaignCreate, {
    loadComponent: () => import('./campaign-create/campaign-create').then((m) => m.CampaignCreate),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.inputCampaignCoordination, {
    loadComponent: () =>
      import('./campaign-coordination/campaign-coordination').then((m) => m.CampaignCoordination),
  }),
  routeFor(ROUTES_REGISTRY.inputCampaignPurchase, {
    loadComponent: () =>
      import('./campaign-purchase/campaign-purchase').then((m) => m.CampaignPurchase),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.inputCampaignAllocations, {
    loadComponent: () =>
      import('./campaign-allocations/campaign-allocations').then((m) => m.CampaignAllocations),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.inputCampaignDetail, {
    loadComponent: () => import('./campaign-detail/campaign-detail').then((m) => m.CampaignDetail),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.inputProducts, {
    loadComponent: () => import('./input-products/input-products').then((m) => m.InputProducts),
  }),
];
