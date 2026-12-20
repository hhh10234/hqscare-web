import { Route } from '@angular/router';
import { Type } from '@angular/core';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

/**
 * Loads the shared overview route component.
 * @returns {Promise<Type<unknown>>} The lazy overview component.
 */
export function loadOverview(): Promise<Type<unknown>> {
  return import('./overview').then((m) => m.Overview);
}

export const OVERVIEW_ROUTE: Route = routeFor(ROUTE_LINKS.overview, {
  loadComponent: loadOverview,
});
