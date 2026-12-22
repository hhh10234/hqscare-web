import { Route, Routes } from '@angular/router';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { INPUT_COORDINATION_ROUTES } from './input-campaigns/input-campaigns.routes';
import { OUTPUT_CONTRACTS_ROUTES } from './output-contracts/output-contracts.routes';

export const ORCHARD_SUPPLIES_ROUTES: Routes = [
  routeFor(ROUTE_LINKS.orchardInventoryItems, {
    loadComponent: () =>
      import('./inventory-items/inventory-item-list').then((m) => m.InventoryItemList),
  }),
  routeFor(ROUTE_LINKS.orchardMaterialConsumption, {
    loadComponent: () =>
      import('./material-consumption/material-consumption').then((m) => m.MaterialConsumption),
  }),
];

/**
 * Mounts the supply routes with the composed owner catalog route.
 * @param inputProductsRoute - The registered owner catalog route.
 * @returns {Route} The supplies route group.
 */
export function suppliesRoute(inputProductsRoute: Route): Route {
  return routePrefix(ROUTES_REGISTRY.supplies, [
    ...ORCHARD_SUPPLIES_ROUTES,
    ...INPUT_COORDINATION_ROUTES,
    inputProductsRoute,
    ...OUTPUT_CONTRACTS_ROUTES,
  ]);
}
