import { Type } from '@angular/core';
import { Route } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

/**
 * Creates the guarded owner catalog route.
 * @param loadInputProducts - Lazy loader for the shared catalog page.
 * @returns {Route} The owner catalog route.
 */
export function createOwnerInputProductsRoute(
  loadInputProducts: () => Promise<Type<unknown>>,
): Route {
  return routeFor(ROUTE_LINKS.ownerInputProducts, { loadComponent: loadInputProducts });
}
