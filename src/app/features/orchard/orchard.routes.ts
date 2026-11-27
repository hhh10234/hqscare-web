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
 * Lazy routes for Unified Orchard Map Workspace (Issue #15), Orchard Inventory (UC-068),
 * Labor Costs (UC-074), Operational Expenses (UC-075), Operational Cost Summary (UC-076),
 * Material Consumption (UC-077), Harvest Grades (UC-078), Harvests (UC-079) and Season Results (UC-082).
 * Protected by authGuard for OrchardOwner role; the canonical map route is also guarded against
 * unsaved changes by workspaceCanDeactivateGuard, with route-level WorkspaceTransitionGate
 * provider and workspaceQueryTransitionGuard.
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
  routeFor(ROUTES_REGISTRY.orchardInventoryItems, {
    loadComponent: () =>
      import('./inventory-list/inventory-item-list').then((m) => m.InventoryItemList),
  }),
  routeFor(ROUTES_REGISTRY.orchardLaborCosts, {
    loadComponent: () => import('./labor-cost-list/labor-cost-list').then((m) => m.LaborCostList),
  }),
  routeFor(ROUTES_REGISTRY.orchardOperationalExpenses, {
    loadComponent: () =>
      import('./operational-expense-list/operational-expense-list').then(
        (m) => m.OperationalExpenseList,
      ),
  }),
  routeFor(ROUTES_REGISTRY.orchardCostSummary, {
    loadComponent: () => import('./cost-summary/cost-summary').then((m) => m.CostSummary),
  }),
  routeFor(ROUTES_REGISTRY.orchardMaterialConsumption, {
    loadComponent: () =>
      import('./material-consumption/material-consumption').then((m) => m.MaterialConsumption),
  }),
  routeFor(ROUTES_REGISTRY.orchardHarvestGrades, {
    loadComponent: () =>
      import('./harvest-grade-list/harvest-grade-list').then((m) => m.HarvestGradeList),
  }),
  routeFor(ROUTES_REGISTRY.orchardHarvests, {
    loadComponent: () =>
      import('./harvest-record-list/harvest-record-list').then((m) => m.HarvestRecordList),
  }),
  routeFor(ROUTES_REGISTRY.orchardSeasonResults, {
    loadComponent: () => import('./season-results/season-results').then((m) => m.SeasonResults),
  }),
];
