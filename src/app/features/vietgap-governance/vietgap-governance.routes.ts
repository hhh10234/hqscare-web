import { Route, Routes } from '@angular/router';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { PROTOCOL_COMPLIANCE_ROUTES } from './protocol-compliance/protocol-compliance.routes';

/**
 * Creates the orchard portion of VietGAP routes with the shared lifecycle pages.
 * @param lifecycleRoute - Cooperative lifecycle route group.
 * @returns {Routes} The protocol and exception routes in matching order.
 */
export function createOrchardVietGapRoutes(lifecycleRoute: Route): Routes {
  return [
    lifecycleRoute,
    routeFor(ROUTE_LINKS.cooperativeProtocolExceptions, {
      loadComponent: () =>
        import('./exceptions/variety-lifecycle-exceptions').then(
          (m) => m.VarietyLifecycleExceptions,
        ),
    }),
  ];
}

/**
 * Mounts cooperative protocols, exceptions and compliance.
 * @param orchardRoutes - The protocol and exception routes.
 * @returns {Route} The VietGAP governance route group.
 */
export function vietGapRoute(orchardRoutes: Routes): Route {
  return routePrefix(ROUTES_REGISTRY.vietgapGovernance, [
    ...orchardRoutes,
    ...PROTOCOL_COMPLIANCE_ROUTES,
  ]);
}
