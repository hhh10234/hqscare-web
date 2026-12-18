import { Routes } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

export const ORCHARD_MONITORING_ROUTES: Routes = [
  routeFor(ROUTE_LINKS.orchardSeasonResults, {
    loadComponent: () => import('./season-results').then((m) => m.SeasonResults),
  }),
];
