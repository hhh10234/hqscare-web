import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { Route } from '@angular/router';

const { crops } = ROUTES_REGISTRY.catalogs.child;
const { fruitType } = crops.child;

export const CROPS_ROUTE: Route = {
  path: crops.path,
  children: [
    routeFor(crops, {
      index: true,
      loadComponent: () => import('./crops').then((m) => m.Crops),
    }),
    routePrefix(fruitType, [
      routeFor(fruitType.child.varieties, {
        loadComponent: () => import('./varieties/crop-varieties').then((m) => m.CropVarieties),
      }),
    ]),
  ],
};
