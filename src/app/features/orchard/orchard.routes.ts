import { Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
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
 * Material Consumption (UC-077), Harvest Grades (UC-078), Harvests (UC-079), Season Results (UC-082), and Variety Lifecycles Management & Version History (UC-045 & UC-046).
 * Protected by authGuard for OrchardOwner role; the canonical map route is also guarded against
 * unsaved changes by workspaceCanDeactivateGuard, with route-level WorkspaceTransitionGate
 * provider and workspaceQueryTransitionGuard. Create and detail variety lifecycle routes are
 * protected against unsaved draft loss via dirtyNavigationGuard, with static `create` ordered before `:id`.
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
  routeFor(ROUTES_REGISTRY.orchardVarietyLifecycles, {
    loadComponent: () =>
      import('./variety-lifecycle-list/variety-lifecycle-list').then((m) => m.VarietyLifecycleList),
  }),
  // Static 'create' route must precede dynamic ':id' so /orchard/variety-lifecycles/create never binds :id='create'.
  routeFor(ROUTES_REGISTRY.orchardVarietyLifecycleCreate, {
    loadComponent: () =>
      import('./variety-lifecycle-create/variety-lifecycle-create').then(
        (m) => m.VarietyLifecycleCreate,
      ),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardVarietyLifecycleDetail, {
    loadComponent: () =>
      import('./variety-lifecycle-detail/variety-lifecycle-detail').then(
        (m) => m.VarietyLifecycleDetail,
      ),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardCropSeasons, {
    loadComponent: () =>
      import('./crop-season-list/crop-season-list').then((m) => m.CropSeasonList),
  }),
  // Static 'create' route must precede dynamic ':id' so /orchard/crop-seasons/create never binds :id='create'.
  routeFor(ROUTES_REGISTRY.orchardCropSeasonCreate, {
    loadComponent: () =>
      import('./crop-season-create/crop-season-create').then((m) => m.CropSeasonCreate),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardCropSeasonDetail, {
    loadComponent: () =>
      import('./crop-season-detail/crop-season-detail').then((m) => m.CropSeasonDetail),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardCareTasks, {
    loadComponent: () => import('./care-task-list/care-task-list').then((m) => m.CareTaskList),
  }),
  // Static 'create' route must precede dynamic ':id' so /orchard/care-tasks/create never binds :id='create'.
  routeFor(ROUTES_REGISTRY.orchardCareTaskCreate, {
    loadComponent: () =>
      import('./care-task-create/care-task-create').then((m) => m.CareTaskCreate),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardCareTaskDetail, {
    loadComponent: () =>
      import('./care-task-detail/care-task-detail').then((m) => m.CareTaskDetail),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardPlants, {
    loadComponent: () => import('./plant-workspace/plant-workspace').then((m) => m.PlantWorkspace),
  }),
  routeFor(ROUTES_REGISTRY.orchardPlantRegister, {
    loadComponent: () => import('./plant-register/plant-register').then((m) => m.PlantRegister),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardPlantPositionHistory, {
    loadComponent: () =>
      import('./plant-position-history/plant-position-history').then((m) => m.PlantPositionHistory),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardPlantDetail, {
    loadComponent: () => import('./plant-detail/plant-detail').then((m) => m.PlantDetail),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardInspections, {
    loadComponent: () => import('./inspection-list/inspection-list').then((m) => m.InspectionList),
  }),
  routeFor(ROUTES_REGISTRY.orchardInspectionCreate, {
    loadComponent: () =>
      import('./inspection-create/inspection-create').then((m) => m.InspectionCreate),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardInspectionDetail, {
    loadComponent: () =>
      import('./inspection-detail/inspection-detail').then((m) => m.InspectionDetail),
  }),
  routeFor(ROUTES_REGISTRY.orchardFindings, {
    loadComponent: () => import('./finding-list/finding-list').then((m) => m.FindingList),
  }),
  routeFor(ROUTES_REGISTRY.orchardFindingCreate, {
    loadComponent: () => import('./finding-create/finding-create').then((m) => m.FindingCreate),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardFindingDetail, {
    loadComponent: () => import('./finding-detail/finding-detail').then((m) => m.FindingDetail),
    canDeactivate: [dirtyNavigationGuard],
  }),
];
