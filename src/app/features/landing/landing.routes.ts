import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const LANDING_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.home, {
    loadComponent: () => import('./landing').then((m) => m.Landing),
  }),
];
