import { Type } from '@angular/core';
import { Route } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

/**
 * Lazy route for the shared input product catalog (UC-067).
 * @returns {Promise<Type<unknown>>} Shared catalog page for both guarded entry points.
 */
export function loadInputProducts(): Promise<Type<unknown>> {
  return import('./input-product-list').then((m) => m.InputProductList);
}

export const CATALOG_INPUT_PRODUCTS_ROUTE: Route = routeFor(ROUTE_LINKS.inputProducts, {
  loadComponent: loadInputProducts,
});
