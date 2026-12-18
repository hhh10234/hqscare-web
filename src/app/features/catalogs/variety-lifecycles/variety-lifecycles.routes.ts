import { Routes } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { routeFor } from '@core/routing/route-for';
import { Type } from '@angular/core';
import { loadVarietyLifecycleDetail } from './variety-lifecycle-detail.loader';

/**
 * Loads the catalog page for both roles.
 * @returns {Promise<Type<unknown>>} The shared list component.
 */
export function loadVarietyLifecycleList(): Promise<Type<unknown>> {
  return import('./variety-lifecycle-list').then((m) => m.VarietyLifecycleList);
}

export const ORCHARD_CATALOG_ROUTES: Routes = [
  {
    path: ROUTE_LINKS.orchardVarietyLifecycles.path,
    children: [
      routeFor(ROUTE_LINKS.orchardVarietyLifecycles, {
        index: true,
        loadComponent: loadVarietyLifecycleList,
      }),
      routeFor(ROUTE_LINKS.orchardVarietyLifecycleDetail, {
        loadComponent: loadVarietyLifecycleDetail,
        canDeactivate: [dirtyNavigationGuard],
      }),
    ],
  },
];
