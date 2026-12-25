import { LOCALE_ID, Provider } from '@angular/core';
import { Routes } from '@angular/router';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';

/**
 * FE-02 screens format numbers the Vietnamese way ("5.000", "1,5") whatever the base app locale is.
 */
const VIETNAMESE_NUMBERS: Provider = { provide: LOCALE_ID, useValue: 'vi' };

export const ORCHARD_HARVEST_ROUTES: Routes = [
  routeFor(ROUTE_LINKS.orchardHarvestGrades, {
    loadComponent: () =>
      import('./harvest-grades/harvest-grade-list').then((m) => m.HarvestGradeList),
  }),
  routeFor(ROUTE_LINKS.orchardHarvests, {
    loadComponent: () => import('./harvests/harvest-record-list').then((m) => m.HarvestRecordList),
  }),
];

export const OUTPUT_SUPPLY_ROUTES: Routes = [
  {
    ...routeFor(ROUTE_LINKS.supplyBoard, {
      loadComponent: () => import('./supply-requests/supply-board').then((m) => m.SupplyBoard),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    ...routeFor(ROUTE_LINKS.myDeliveryLots, {
      loadComponent: () =>
        import('./my-delivery-lots/my-delivery-lots').then((m) => m.MyDeliveryLots),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    ...routeFor(ROUTE_LINKS.mySupplyContributions, {
      loadComponent: () =>
        import('./my-supply-contributions/my-contributions').then((m) => m.MyContributions),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    ...routeFor(ROUTE_LINKS.mySettlements, {
      loadComponent: () => import('./my-settlements/my-settlements').then((m) => m.MySettlements),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
];

export const HARVEST_SUPPLY_ROUTE = routePrefix(ROUTES_REGISTRY.harvestSupply, [
  ...ORCHARD_HARVEST_ROUTES,
  ...OUTPUT_SUPPLY_ROUTES,
]);
