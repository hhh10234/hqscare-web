import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';

export const PROFILE_ROUTES: Routes = [
  routeFor(ROUTE_LINKS.profile, {
    loadComponent: () => import('./profile').then((m) => m.Profile),
  }),
];
