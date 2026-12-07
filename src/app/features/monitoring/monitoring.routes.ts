import { Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

/**
 * Lazy routes for UC-083 to UC-087 Monitoring and Reporting features.
 * Protected by authGuard enforcing required role authorization.
 */
export const MONITORING_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.orchardProtocolCompliance, {
    loadComponent: () =>
      import('./pages/protocol-compliance/protocol-compliance').then((m) => m.ProtocolCompliance),
  }),
  routeFor(ROUTES_REGISTRY.cooperativeProtocolCompliance, {
    loadComponent: () =>
      import('./pages/protocol-compliance/protocol-compliance').then((m) => m.ProtocolCompliance),
  }),
  routeFor(ROUTES_REGISTRY.monitoringOwner, {
    loadComponent: () =>
      import('./pages/owner-dashboard/owner-dashboard').then((m) => m.OwnerDashboard),
  }),
  routeFor(ROUTES_REGISTRY.monitoringCooperative, {
    loadComponent: () =>
      import('./pages/cooperative-dashboard/cooperative-dashboard').then(
        (m) => m.CooperativeDashboard,
      ),
  }),
  routeFor(ROUTES_REGISTRY.monitoringCompare, {
    loadComponent: () =>
      import('./pages/season-compare/season-compare').then((m) => m.SeasonCompare),
  }),
  routeFor(ROUTES_REGISTRY.monitoringProductionSummary, {
    loadComponent: () =>
      import('./pages/production-summary/production-summary').then((m) => m.ProductionSummary),
  }),
  routeFor(ROUTES_REGISTRY.notifications, {
    loadComponent: () => import('./pages/notifications/notifications').then((m) => m.Notifications),
  }),
];
