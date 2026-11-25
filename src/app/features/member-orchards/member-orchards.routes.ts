import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const MEMBER_ORCHARDS_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.ownerAccounts, {
    loadComponent: () => import('./owner-accounts/owner-accounts').then((m) => m.OwnerAccounts),
  }),
  routeFor(ROUTES_REGISTRY.orchards, {
    loadComponent: () => import('./orchard-entry/orchard-entry').then((m) => m.OrchardEntry),
  }),
  routeFor(ROUTES_REGISTRY.orchardRegister, {
    loadComponent: () =>
      import('./orchard-register/orchard-register').then((m) => m.OrchardRegister),
  }),
  routeFor(ROUTES_REGISTRY.orchardDetail, {
    loadComponent: () => import('./orchard-detail/orchard-detail').then((m) => m.OrchardDetail),
  }),
];
