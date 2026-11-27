import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const OUTPUT_SUPPLY_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.supplyBoard, {
    loadComponent: () => import('./supply-board/supply-board').then((m) => m.SupplyBoard),
  }),
  routeFor(ROUTES_REGISTRY.myDeliveryLots, {
    loadComponent: () =>
      import('./my-delivery-lots/my-delivery-lots').then((m) => m.MyDeliveryLots),
  }),
  routeFor(ROUTES_REGISTRY.mySupplyContributions, {
    loadComponent: () =>
      import('./my-contributions/my-contributions').then((m) => m.MyContributions),
  }),
];
