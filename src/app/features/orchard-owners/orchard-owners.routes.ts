import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const ORCHARD_OWNERS_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.orchardOwners, {
    loadComponent: () => import('./owner-list/owner-list').then((m) => m.OwnerList),
  }),
  routeFor(ROUTES_REGISTRY.orchardOwnerCreate, {
    loadComponent: () => import('./owner-create/owner-create').then((m) => m.OwnerCreate),
  }),
  routeFor(ROUTES_REGISTRY.orchardOwnerDetail, {
    loadComponent: () => import('./owner-detail/owner-detail').then((m) => m.OwnerDetail),
  }),
];
