import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { Route } from '@angular/router';

export const CROP_SEASONS_ROUTE: Route = {
  path: ROUTE_LINKS.orchardCropSeasons.path,
  children: [
    routeFor(ROUTE_LINKS.orchardCropSeasons, {
      index: true,
      loadComponent: () => import('./crop-season-list').then((m) => m.CropSeasonList),
      canDeactivate: [dirtyNavigationGuard],
    }),
    {
      path: ROUTE_LINKS.orchardCropSeasonDetail.path,
      canMatch: [excludeRetiredFormId('create')],
      children: [
        routeFor(ROUTE_LINKS.cropSeasonPhiEvidence, {
          loadComponent: () =>
            import('./detail/phi-evidence/phi-evidence').then((m) => m.PhiEvidence),
        }),
        routeFor(ROUTE_LINKS.orchardCropSeasonDetail, {
          index: true,
          loadComponent: () =>
            import('./detail/crop-season-detail').then((m) => m.CropSeasonDetail),
          canDeactivate: [dirtyNavigationGuard],
        }),
      ],
    },
  ],
};
