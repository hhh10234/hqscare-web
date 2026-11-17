import { Routes } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

/**
 * Lazy route for the shared input product catalog (UC-067).
 * Protected by authGuard for CooperativeRepresentative and OrchardOwner roles.
 */
export const INPUT_PRODUCTS_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.inputProducts, {
    loadComponent: () => import('./list/input-product-list').then((m) => m.InputProductList),
  }),
];
