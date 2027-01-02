import { Route } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';

export const PROTOCOL_COMPLIANCE_DEVIATIONS_ROUTE: Route = routePrefix(
  ROUTE_LINKS.cooperativeProtocolCompliance.child.deviations,
  [
    routeFor(ROUTE_LINKS.protocolDeviationDetail, {
      loadComponent: () => import('./deviation-detail').then((m) => m.ProtocolDeviationDetail),
    }),
  ],
);
