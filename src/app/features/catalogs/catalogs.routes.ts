import { inject } from '@angular/core';
import { convertToParamMap, RedirectFunction, Route, Router, Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { legacyCropCatalogParams } from './utils/crop-catalog-query.util';
import { CROPS_ROUTE } from './crops/crops.routes';
import { ORCHARD_CATALOG_ROUTES } from './variety-lifecycles/variety-lifecycles.routes';

const { crops, units } = ROUTES_REGISTRY.catalogs.child;

/**
 * Normalizes a retired catalog URL before entering the guarded catalog page.
 * @param source - Original catalog level.
 * @returns {RedirectFunction} Redirect retaining compatible filters and the fragment.
 */
function redirectLegacyCatalog(source: 'fruit-types' | 'varieties'): RedirectFunction {
  return ({ queryParams, fragment }) =>
    inject(Router).createUrlTree([crops.router], {
      queryParams: legacyCropCatalogParams(convertToParamMap(queryParams), source),
      fragment: fragment ?? undefined,
    });
}

export const CATALOGS_ROUTES: Routes = [
  { path: 'fruit-types', pathMatch: 'full', redirectTo: redirectLegacyCatalog('fruit-types') },
  { path: 'varieties', pathMatch: 'full', redirectTo: redirectLegacyCatalog('varieties') },
  CROPS_ROUTE,
  routeFor(units, {
    loadComponent: () => import('./units/units').then((m) => m.Units),
  }),
];

/**
 * Mounts the catalog routes with the composed input-products entry.
 * @param inputProductsRoute - Guarded catalog route for input products.
 * @returns {Route} The catalog route group.
 */
export function catalogsRoute(inputProductsRoute: Route): Route {
  return routePrefix(ROUTES_REGISTRY.catalogs, [
    ...CATALOGS_ROUTES,
    ...ORCHARD_CATALOG_ROUTES,
    inputProductsRoute,
  ]);
}
