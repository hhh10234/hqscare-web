import { Routes } from '@angular/router';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';

export const MEMBER_ORCHARDS_ROUTES: Routes = [
  {
    path: ROUTE_LINKS.orchards.path,
    children: [
      routeFor(ROUTE_LINKS.orchards, {
        index: true,
        loadComponent: () => import('./orchard-entry').then((m) => m.OrchardEntry),
        canDeactivate: [dirtyNavigationGuard],
      }),
      {
        ...routeFor(ROUTE_LINKS.orchardDetail, {
          loadComponent: () => import('./detail/orchard-detail').then((m) => m.OrchardDetail),
        }),
        canMatch: [excludeRetiredFormId('register')],
      },
    ],
  },
];
