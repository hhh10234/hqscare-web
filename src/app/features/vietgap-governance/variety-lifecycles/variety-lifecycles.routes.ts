import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { Type } from '@angular/core';
import { Route } from '@angular/router';

/**
 * Creates the cooperative lifecycle route with the shared catalog pages.
 * @param loadVarietyLifecycleList - Lazy loader for the lifecycle list.
 * @param loadVarietyLifecycleDetail - Lazy loader for the lifecycle detail.
 * @returns {Route} The cooperative lifecycle route group.
 */
export function createCooperativeVarietyLifecyclesRoute(
  loadVarietyLifecycleList: () => Promise<Type<unknown>>,
  loadVarietyLifecycleDetail: () => Promise<Type<unknown>>,
): Route {
  return {
    path: ROUTE_LINKS.cooperativeVarietyLifecycles.path,
    children: [
      routeFor(ROUTE_LINKS.cooperativeVarietyLifecycles, {
        index: true,
        loadComponent: loadVarietyLifecycleList,
      }),
      {
        ...routeFor(ROUTE_LINKS.cooperativeVarietyLifecycleDetail, {
          loadComponent: loadVarietyLifecycleDetail,
          canDeactivate: [dirtyNavigationGuard],
        }),
        canMatch: [excludeRetiredFormId('create', 'exceptions')],
      },
    ],
  };
}
