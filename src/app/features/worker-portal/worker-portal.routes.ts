import { Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

/**
 * Public standalone route definitions for the Worker Portal feature (`/worker-portal`).
 */
export const WORKER_PORTAL_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.workerPortal, {
    loadComponent: () => import('./worker-portal-shell').then((m) => m.WorkerPortalShell),
  }),
];
