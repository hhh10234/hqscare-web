import { Routes } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { PROTOCOL_COMPLIANCE_DEVIATIONS_ROUTE } from './deviations/deviations.routes';
import { PROTOCOL_COMPLIANCE_ORCHARDS_ROUTE } from './orchards/orchards.routes';
import { loadProtocolCompliance } from './protocol-compliance.loader';

export const PROTOCOL_COMPLIANCE_ROUTES: Routes = [
  {
    path: ROUTE_LINKS.cooperativeProtocolCompliance.path,
    children: [
      PROTOCOL_COMPLIANCE_ORCHARDS_ROUTE,
      PROTOCOL_COMPLIANCE_DEVIATIONS_ROUTE,
      routeFor(ROUTE_LINKS.cooperativeProtocolCompliance, {
        index: true,
        loadComponent: loadProtocolCompliance,
      }),
    ],
  },
];
