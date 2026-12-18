import { Route, Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routePrefix } from '@core/routing/route-prefix';
import { ORCHARD_OWNERS_ROUTES } from './orchard-owners/orchard-owners.routes';

/**
 * Mounts the composed member orchards alongside owner administration.
 * @param memberOrchardRoutes - Member orchard routes with the embedded owner provider.
 * @returns {Route} The member management route group.
 */
export function memberManagementRoute(memberOrchardRoutes: Routes): Route {
  return routePrefix(ROUTES_REGISTRY.memberManagement, [
    ...memberOrchardRoutes,
    ...ORCHARD_OWNERS_ROUTES,
  ]);
}
