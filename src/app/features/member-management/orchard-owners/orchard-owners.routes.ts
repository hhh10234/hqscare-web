import { Routes } from '@angular/router';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';

export const ORCHARD_OWNERS_ROUTES: Routes = [
  {
    path: ROUTE_LINKS.orchardOwners.path,
    children: [
      routeFor(ROUTE_LINKS.orchardOwners, {
        index: true,
        loadComponent: () => import('./owner-list').then((m) => m.OwnerList),
        canDeactivate: [dirtyNavigationGuard],
      }),
      {
        ...routeFor(ROUTE_LINKS.orchardOwnerDetail, {
          loadComponent: () => import('./detail/owner-detail').then((m) => m.OwnerDetail),
        }),
        canMatch: [excludeRetiredFormId('create')],
      },
    ],
  },
];
