import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import {
  WorkspaceTransitionGate,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from './orchard-map/workspace-transition.gate';
import { PLANTS_ROUTE } from './plants/plants.routes';
import { INSPECTIONS_ROUTE } from './inspections/inspections.routes';
import { FINDINGS_ROUTE } from './findings/findings.routes';

const baseRoute = routeFor(ROUTE_LINKS.orchardMap, {
  loadComponent: () =>
    import('./orchard-map/orchard-map-workspace').then((m) => m.OrchardMapWorkspaceComponent),
  canDeactivate: [workspaceCanDeactivateGuard],
});

export const ORCHARD_MANAGEMENT_ROUTE = routePrefix(ROUTES_REGISTRY.orchardManagement, [
  {
    ...baseRoute,
    providers: [WorkspaceTransitionGate],
    canActivate: [...(baseRoute.canActivate ?? []), workspaceQueryTransitionGuard],
    runGuardsAndResolvers: 'always',
  },
  PLANTS_ROUTE,
  INSPECTIONS_ROUTE,
  FINDINGS_ROUTE,
]);
