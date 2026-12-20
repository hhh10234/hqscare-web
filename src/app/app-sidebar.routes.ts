import { Routes } from '@angular/router';
import { CARE_TASKS_ROUTE } from '@features/care-tasks/care-tasks.routes';
import { catalogsRoute } from '@features/catalogs/catalogs.routes';
import { loadVarietyLifecycleDetail } from '@features/catalogs/variety-lifecycles/variety-lifecycle-detail.loader';
import { loadVarietyLifecycleList } from '@features/catalogs/variety-lifecycles/variety-lifecycles.routes';
import { COST_MANAGEMENT_ROUTE } from '@features/cost-management/cost-management.routes';
import { CROP_SEASONS_ROUTE } from '@features/crop-seasons/crop-seasons.routes';
import { HARVEST_SUPPLY_ROUTE } from '@features/harvest-supply/harvest-supply.routes';
import {
  createMonitoringSectionRoutes,
  monitoringRoute,
} from '@features/monitoring/monitoring.routes';
import { NOTIFICATIONS_ROUTE } from '@features/notifications/notifications.routes';
import { ORCHARD_MANAGEMENT_ROUTE } from '@features/orchard-management/orchard-management.routes';
import { loadOverview, OVERVIEW_ROUTE } from '@features/overview/overview.routes';
import { PROFILE_ROUTES } from '@features/profile/profile.routes';
import { suppliesRoute } from '@features/supplies/supplies.routes';
import { createCooperativeVarietyLifecyclesRoute } from '@features/vietgap-governance/variety-lifecycles/variety-lifecycles.routes';
import {
  createOrchardVietGapRoutes,
  vietGapRoute,
} from '@features/vietgap-governance/vietgap-governance.routes';
import {
  CATALOG_INPUT_PRODUCTS_ROUTE,
  OWNER_INPUT_PRODUCTS_ROUTE,
} from './input-products.composition';

export const MONITORING_ROUTES: Routes = [OVERVIEW_ROUTE, NOTIFICATIONS_ROUTE];
export const MONITORING_SECTION_ROUTES = createMonitoringSectionRoutes(loadOverview);

export const ORCHARD_ROUTES: Routes = [
  ORCHARD_MANAGEMENT_ROUTE,
  COST_MANAGEMENT_ROUTE,
  CROP_SEASONS_ROUTE,
  CARE_TASKS_ROUTE,
];

export const ORCHARD_VIETGAP_ROUTES = createOrchardVietGapRoutes(
  createCooperativeVarietyLifecyclesRoute(loadVarietyLifecycleList, loadVarietyLifecycleDetail),
);

/** Mounts the feature routes under their shared sidebar sections. */
export const APP_SIDEBAR_ROUTES: Routes = [
  ...MONITORING_ROUTES,
  ...ORCHARD_ROUTES,
  ...PROFILE_ROUTES,
  suppliesRoute(OWNER_INPUT_PRODUCTS_ROUTE),
  HARVEST_SUPPLY_ROUTE,
  monitoringRoute(MONITORING_SECTION_ROUTES),
  catalogsRoute(CATALOG_INPUT_PRODUCTS_ROUTE),
  vietGapRoute(ORCHARD_VIETGAP_ROUTES),
];
