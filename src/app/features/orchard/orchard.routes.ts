import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router, Routes } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { routeFor } from '@core/routing/route-for';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { hasRole } from '@core/routing/utils/role.util';
import { OrchardMapDeepLinkService } from './services/orchard-map-deep-link.service';
import {
  WorkspaceTransitionGate,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from './workspace/workspace-transition.gate';

/**
 * Compatibility redirect guard for `/orchard/plants/register`.
 * Enforces role/authentication before validating optional UUID query params (`zoneId`, `rowId`,
 * `positionId`), staging ephemeral in-memory deep-link intent, and redirecting to
 * `/orchard/map?mode=positions` without keeping IDs in the URL.
 *
 * @param {import('@angular/router').ActivatedRouteSnapshot} route - Activated route snapshot.
 * @returns {Promise<boolean | RedirectCommand>} `RedirectCommand` for authorized `OrchardOwner`, or `false` while `authGuard` redirects.
 */
export const plantRegisterRedirectGuard: CanActivateFn = async (route) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const deepLink = inject(OrchardMapDeepLinkService);

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }
  const role = authService.role?.() ?? authService.currentRole?.();
  if (authService.sessionState() !== 'authenticated' || !hasRole(role, route.data['roles'])) {
    return false;
  }

  const rawZone = route.queryParamMap.get('zoneId');
  const rawRow = route.queryParamMap.get('rowId');
  const rawPos = route.queryParamMap.get('positionId');

  deepLink.setIntent({
    subView: 'register',
    zoneId: isValidUuid(rawZone) ? rawZone.trim() : null,
    rowId: isValidUuid(rawRow) ? rawRow.trim() : null,
    positionId: isValidUuid(rawPos) ? rawPos.trim() : null,
  });

  return new RedirectCommand(
    router.createUrlTree([ROUTES_REGISTRY.orchardMap.router], {
      queryParams: { mode: 'positions' },
    }),
    { replaceUrl: true },
  );
};

/**
 * Compatibility redirect guard for `/orchard/plants/positions/:positionId`.
 * Enforces role/authentication before validating `:positionId` via `isValidUuid`, staging
 * ephemeral in-memory history intent, and redirecting to `/orchard/map?mode=positions`.
 *
 * @param {import('@angular/router').ActivatedRouteSnapshot} route - Activated route snapshot.
 * @returns {Promise<boolean | RedirectCommand>} `RedirectCommand` for authorized `OrchardOwner`, or `false` while `authGuard` redirects.
 */
export const plantPositionRedirectGuard: CanActivateFn = async (route) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const deepLink = inject(OrchardMapDeepLinkService);

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }
  const role = authService.role?.() ?? authService.currentRole?.();
  if (authService.sessionState() !== 'authenticated' || !hasRole(role, route.data['roles'])) {
    return false;
  }

  const rawPosId = route.paramMap.get('positionId');
  if (rawPosId && isValidUuid(rawPosId)) {
    deepLink.setIntent({
      subView: 'history',
      positionId: rawPosId.trim(),
    });
  } else {
    deepLink.setIntent({
      subView: 'history',
      positionId: null,
      invalidPositionId: true,
    });
  }

  return new RedirectCommand(
    router.createUrlTree([ROUTES_REGISTRY.orchardMap.router], {
      queryParams: { mode: 'positions' },
    }),
    { replaceUrl: true },
  );
};

const baseRoute = routeFor(ROUTES_REGISTRY.orchardMap, {
  loadComponent: () =>
    import('./workspace/orchard-map-workspace').then((m) => m.OrchardMapWorkspaceComponent),
  canDeactivate: [workspaceCanDeactivateGuard],
});

const legacyPlantRegisterRoute = routeFor(ROUTES_REGISTRY.orchardPlantRegister, {
  loadComponent: () =>
    import('./workspace/orchard-map-workspace').then((m) => m.OrchardMapWorkspaceComponent),
});

const legacyPlantPositionHistoryRoute = routeFor(ROUTES_REGISTRY.orchardPlantPositionHistory, {
  loadComponent: () =>
    import('./workspace/orchard-map-workspace').then((m) => m.OrchardMapWorkspaceComponent),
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
  routeFor(ROUTES_REGISTRY.cooperativeVarietyLifecycles, {
    loadComponent: () =>
      import('./variety-lifecycle-list/variety-lifecycle-list').then((m) => m.VarietyLifecycleList),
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
  routeFor(ROUTES_REGISTRY.cooperativeProtocolExceptions, {
    loadComponent: () =>
      import('./variety-lifecycle-exceptions/variety-lifecycle-exceptions').then(
        (m) => m.VarietyLifecycleExceptions,
      ),
  }),
  routeFor(ROUTES_REGISTRY.cooperativeVarietyLifecycleDetail, {
    loadComponent: () =>
      import('./variety-lifecycle-detail/variety-lifecycle-detail').then(
        (m) => m.VarietyLifecycleDetail,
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
  routeFor(ROUTES_REGISTRY.cropSeasonPhiEvidence, {
    loadComponent: () => import('./phi-evidence/phi-evidence').then((m) => m.PhiEvidence),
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
  {
    ...legacyPlantRegisterRoute,
    canActivate: [...(legacyPlantRegisterRoute.canActivate ?? []), plantRegisterRedirectGuard],
  },
  {
    ...legacyPlantPositionHistoryRoute,
    canActivate: [
      ...(legacyPlantPositionHistoryRoute.canActivate ?? []),
      plantPositionRedirectGuard,
    ],
  },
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
