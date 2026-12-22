import { Routes } from '@angular/router';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';

export const INPUT_COORDINATION_ROUTES: Routes = [
  {
    path: ROUTE_LINKS.inputCampaigns.path,
    children: [
      routeFor(ROUTE_LINKS.inputCampaigns, {
        index: true,
        loadComponent: () => import('./campaign-list').then((m) => m.CampaignList),
        canDeactivate: [dirtyNavigationGuard],
      }),
      {
        path: ROUTE_LINKS.inputCampaignDetail.path,
        canMatch: [excludeRetiredFormId('create')],
        children: [
          routeFor(ROUTE_LINKS.inputCampaignCoordination, {
            loadComponent: () =>
              import('./detail/coordination/campaign-coordination').then(
                (m) => m.CampaignCoordination,
              ),
          }),
          routeFor(ROUTE_LINKS.inputCampaignPurchase, {
            loadComponent: () =>
              import('./detail/purchase/campaign-purchase').then((m) => m.CampaignPurchase),
            canDeactivate: [dirtyNavigationGuard],
          }),
          routeFor(ROUTE_LINKS.inputCampaignAllocations, {
            loadComponent: () =>
              import('./detail/allocations/campaign-allocations').then(
                (m) => m.CampaignAllocations,
              ),
            canDeactivate: [dirtyNavigationGuard],
          }),
          routeFor(ROUTE_LINKS.inputCampaignDetail, {
            index: true,
            loadComponent: () => import('./detail/campaign-detail').then((m) => m.CampaignDetail),
            canDeactivate: [dirtyNavigationGuard],
          }),
        ],
      },
    ],
  },
];
