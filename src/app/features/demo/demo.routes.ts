import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const DEMO_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.demo, {
    loadComponent: () => import('./demo').then((m) => m.Demo),
  }),
];
