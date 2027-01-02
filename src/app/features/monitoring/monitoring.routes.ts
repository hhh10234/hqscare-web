import { Route, Routes } from '@angular/router';
import { Type } from '@angular/core';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { guardOverviewAlias } from '@core/routing/overview-redirect';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { ORCHARD_MONITORING_ROUTES } from './season-results/season-results.routes';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { SelectedOrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { ZoneMapSnapshotLoaderService } from '@core/orchard-map/zone-map-snapshot-loader.service';
import { ZONE_MAP_SNAPSHOT_LOADER } from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';

/**
 * Creates the monitoring routes with the shared overview alias loader.
 * @param loadOverview - Lazy loader used by the overview aliases.
 * @returns {Routes} Monitoring routes in matching order.
 */
export function createMonitoringSectionRoutes(loadOverview: () => Promise<Type<unknown>>): Routes {
  return [
    ...[ROUTE_LINKS.monitoringOwner, ROUTE_LINKS.monitoringCooperative].map<Route>((item) => ({
      ...routeFor(item, { loadComponent: loadOverview }),
      pathMatch: 'full',
      canActivate: [guardOverviewAlias],
    })),
    routeFor(ROUTE_LINKS.monitoringCompare, {
      loadComponent: () => import('./compare/season-compare').then((m) => m.SeasonCompare),
    }),
    routeFor(ROUTE_LINKS.monitoringProductionSummary, {
      loadComponent: () =>
        import('./production-summary/production-summary').then((m) => m.ProductionSummary),
    }),
  ];
}

/**
 * Mounts monitoring and season results under the registered prefix.
 * @param sectionRoutes - Monitoring routes composed with the shared overview loader.
 * @returns {Route} The monitoring route group.
 */
export function monitoringRoute(sectionRoutes: Routes): Route {
  return {
    ...routePrefix(ROUTES_REGISTRY.monitoring, [...sectionRoutes, ...ORCHARD_MONITORING_ROUTES]),
    providers: [
      { provide: OrchardContextService, useExisting: SelectedOrchardContextService },
      ZoneMapSnapshotLoaderService,
      { provide: ZONE_MAP_SNAPSHOT_LOADER, useExisting: ZoneMapSnapshotLoaderService },
    ],
  };
}
