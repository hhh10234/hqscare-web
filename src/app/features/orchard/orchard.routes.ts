import { Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { routeFor } from '@core/routing/route-for';

/**
 * Lazy routes for Orchard Boundary (UC-033), Zone Management (UC-034), and Planting Rows (UC-035).
 * Protected by authGuard for OrchardOwner role and guarded against unsaved changes by dirtyNavigationGuard.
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
];
