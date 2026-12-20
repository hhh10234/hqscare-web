import { Route } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { loadProtocolCompliance } from '../protocol-compliance.loader';

export const PROTOCOL_COMPLIANCE_ORCHARDS_ROUTE: Route = routePrefix(
  ROUTE_LINKS.cooperativeProtocolCompliance.child.orchards,
  [
    routeFor(ROUTE_LINKS.orchardProtocolCompliance, {
      loadComponent: loadProtocolCompliance,
    }),
  ],
);
