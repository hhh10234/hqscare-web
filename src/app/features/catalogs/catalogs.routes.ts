import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const CATALOGS_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.fruitTypes, {
    loadComponent: () => import('./fruit-types/fruit-types').then((m) => m.FruitTypes),
  }),
  routeFor(ROUTES_REGISTRY.varieties, {
    loadComponent: () => import('./varieties/varieties').then((m) => m.Varieties),
  }),
  routeFor(ROUTES_REGISTRY.units, {
    loadComponent: () => import('./units/units').then((m) => m.Units),
  }),
];
