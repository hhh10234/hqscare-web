import { Routes } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

/**
 * Public standalone route definitions for the Worker Portal feature (`/worker-portal`).
 */
export const WORKER_PORTAL_ROUTES: Routes = [
  routeFor(ROUTE_LINKS.workerPortal, {
    loadComponent: () => import('./worker-portal-shell').then((m) => m.WorkerPortalShell),
  }),
];
