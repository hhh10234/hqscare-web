import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { Route } from '@angular/router';

export const INSPECTIONS_ROUTE: Route = {
  path: ROUTE_LINKS.orchardInspections.path,
  children: [
    routeFor(ROUTE_LINKS.orchardInspections, {
      index: true,
      loadComponent: () => import('./inspection-list').then((m) => m.InspectionList),
      canDeactivate: [dirtyNavigationGuard],
    }),
    {
      ...routeFor(ROUTE_LINKS.orchardInspectionDetail, {
        loadComponent: () => import('./detail/inspection-detail').then((m) => m.InspectionDetail),
        canDeactivate: [dirtyNavigationGuard],
      }),
      canMatch: [excludeRetiredFormId('create')],
    },
  ],
};
