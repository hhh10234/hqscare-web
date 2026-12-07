import { LOCALE_ID, Provider } from '@angular/core';
import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

/**
 * FE-02 screens format numbers the Vietnamese way ("5.000", "1,5") whatever the base app locale is.
 */
const VIETNAMESE_NUMBERS: Provider = { provide: LOCALE_ID, useValue: 'vi' };

export const OUTPUT_SUPPLY_ROUTES: Routes = [
  {
    ...routeFor(ROUTES_REGISTRY.supplyBoard, {
      loadComponent: () => import('./supply-board/supply-board').then((m) => m.SupplyBoard),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    ...routeFor(ROUTES_REGISTRY.myDeliveryLots, {
      loadComponent: () =>
        import('./my-delivery-lots/my-delivery-lots').then((m) => m.MyDeliveryLots),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    ...routeFor(ROUTES_REGISTRY.mySupplyContributions, {
      loadComponent: () =>
        import('./my-contributions/my-contributions').then((m) => m.MyContributions),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
];
