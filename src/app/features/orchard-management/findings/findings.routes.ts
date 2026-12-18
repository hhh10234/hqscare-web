import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { Route } from '@angular/router';

export const FINDINGS_ROUTE: Route = {
  path: ROUTE_LINKS.orchardFindings.path,
  children: [
    routeFor(ROUTE_LINKS.orchardFindings, {
      index: true,
      loadComponent: () => import('./finding-list').then((m) => m.FindingList),
      canDeactivate: [dirtyNavigationGuard],
    }),
    {
      ...routeFor(ROUTE_LINKS.orchardFindingDetail, {
        loadComponent: () => import('./detail/finding-detail').then((m) => m.FindingDetail),
        canDeactivate: [dirtyNavigationGuard],
      }),
      canMatch: [excludeRetiredFormId('create')],
    },
  ],
};
