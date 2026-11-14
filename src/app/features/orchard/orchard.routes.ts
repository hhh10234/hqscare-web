import { Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import {
  WorkspaceTransitionGate,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from './workspace/workspace-transition.gate';

const baseRoute = routeFor(ROUTES_REGISTRY.orchardMap, {
  loadComponent: () =>
    import('./workspace/orchard-map-workspace').then((m) => m.OrchardMapWorkspaceComponent),
  canDeactivate: [workspaceCanDeactivateGuard],
});

/**
 * Lazy routes for Unified Orchard Map Workspace (Issue #15).
 * Protected by authGuard for OrchardOwner role, guarded against unsaved changes by workspaceCanDeactivateGuard,
 * with route-level WorkspaceTransitionGate provider and workspaceQueryTransitionGuard.
 * Legacy URLs (boundary, zones, rows) redirect to canonical /orchard/map?mode=...
 */
export const ORCHARD_ROUTES: Routes = [
  {
    ...baseRoute,
    providers: [WorkspaceTransitionGate],
    canActivate: [...(baseRoute.canActivate ?? []), workspaceQueryTransitionGuard],
    runGuardsAndResolvers: 'always',
  },
  {
    path: 'orchard/boundary',
    redirectTo: `${ROUTES_REGISTRY.orchardMap.router}?mode=boundary`,
    pathMatch: 'full',
  },
  {
    path: 'orchard/zones',
    redirectTo: `${ROUTES_REGISTRY.orchardMap.router}?mode=zones`,
    pathMatch: 'full',
  },
  {
    path: 'orchard/rows',
    redirectTo: `${ROUTES_REGISTRY.orchardMap.router}?mode=rows`,
    pathMatch: 'full',
  },
];
