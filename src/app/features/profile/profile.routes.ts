import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const PROFILE_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.profile, {
    loadComponent: () => import('./profile').then((m) => m.Profile),
  }),
];
