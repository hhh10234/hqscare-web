import { Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { routeFor } from '@core/routing/route-for';

/**
 * Lazy routes for Orchard Boundary (UC-033), Zone Management (UC-034), Planting Rows (UC-035), Orchard
 * Inventory (UC-068), Labor Costs (UC-074), Operational Expenses (UC-075), Operational Cost Summary (UC-076), Material Consumption (UC-077) and Harvest Grades (UC-078). Protected by authGuard for OrchardOwner; boundary, zones and rows also use dirtyNavigationGuard.
 */
export const ORCHARD_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.orchardBoundary, {
    loadComponent: () =>
      import('./boundary/orchard-boundary').then((m) => m.OrchardBoundaryComponent),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardZones, {
    loadComponent: () => import('./zones/orchard-zones').then((m) => m.OrchardZonesComponent),
    canDeactivate: [dirtyNavigationGuard],
  }),
  routeFor(ROUTES_REGISTRY.orchardRows, {
    loadComponent: () => import('./rows/orchard-rows').then((m) => m.OrchardRowsComponent),
    canDeactivate: [dirtyNavigationGuard],
  }),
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
];
