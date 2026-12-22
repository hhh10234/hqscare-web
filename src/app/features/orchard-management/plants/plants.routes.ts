import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { hasRole } from '@core/routing/utils/role.util';
import { OrchardMapDeepLinkService } from '../orchard-map/services/orchard-map-deep-link.service';
import { Route } from '@angular/router';

/**
 * Compatibility redirect guard for `/orchard-management/plants/register`.
 * Enforces role/authentication before validating optional UUID query params (`zoneId`, `rowId`,
 * `positionId`), staging ephemeral in-memory deep-link intent, and redirecting to
 * `/orchard-management/orchard-map?mode=positions` without keeping IDs in the URL.
 *
 * @param {import('@angular/router').ActivatedRouteSnapshot} route - Activated route snapshot.
 * @returns {Promise<boolean | RedirectCommand>} `RedirectCommand` for authorized `OrchardOwner`, or `false` while `authGuard` redirects.
 */
export const plantRegisterRedirectGuard: CanActivateFn = async (route) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const deepLink = inject(OrchardMapDeepLinkService);

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }
  const role = authService.role?.() ?? authService.currentRole?.();
  if (authService.sessionState() !== 'authenticated' || !hasRole(role, route.data['roles'])) {
    return false;
  }

  const rawZone = route.queryParamMap.get('zoneId');
  const rawRow = route.queryParamMap.get('rowId');
  const rawPos = route.queryParamMap.get('positionId');

  deepLink.setIntent({
    subView: 'register',
    zoneId: isValidUuid(rawZone) ? rawZone.trim() : null,
    rowId: isValidUuid(rawRow) ? rawRow.trim() : null,
    positionId: isValidUuid(rawPos) ? rawPos.trim() : null,
  });

  return new RedirectCommand(
    router.createUrlTree([ROUTE_LINKS.orchardMap.router], {
      queryParams: { mode: 'positions' },
    }),
    { replaceUrl: true },
  );
};

/**
 * Compatibility redirect guard for `/orchard-management/plants/positions/:positionId`.
 * Enforces role/authentication before validating `:positionId` via `isValidUuid`, staging
 * ephemeral in-memory history intent, and redirecting to `/orchard-management/orchard-map?mode=positions`.
 *
 * @param {import('@angular/router').ActivatedRouteSnapshot} route - Activated route snapshot.
 * @returns {Promise<boolean | RedirectCommand>} `RedirectCommand` for authorized `OrchardOwner`, or `false` while `authGuard` redirects.
 */
export const plantPositionRedirectGuard: CanActivateFn = async (route) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const deepLink = inject(OrchardMapDeepLinkService);

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }
  const role = authService.role?.() ?? authService.currentRole?.();
  if (authService.sessionState() !== 'authenticated' || !hasRole(role, route.data['roles'])) {
    return false;
  }

  const rawPosId = route.paramMap.get('positionId');
  if (rawPosId && isValidUuid(rawPosId)) {
    deepLink.setIntent({
      subView: 'history',
      positionId: rawPosId.trim(),
    });
  } else {
    deepLink.setIntent({
      subView: 'history',
      positionId: null,
      invalidPositionId: true,
    });
  }

  return new RedirectCommand(
    router.createUrlTree([ROUTE_LINKS.orchardMap.router], {
      queryParams: { mode: 'positions' },
    }),
    { replaceUrl: true },
  );
};

const plantRegisterRoute = routeFor(ROUTE_LINKS.orchardPlantRegister, {
  loadComponent: () =>
    import('../orchard-map/orchard-map-workspace').then((m) => m.OrchardMapWorkspaceComponent),
});

const plantPositionHistoryRoute = routeFor(ROUTE_LINKS.orchardPlantPositionHistory, {
  loadComponent: () =>
    import('../orchard-map/orchard-map-workspace').then((m) => m.OrchardMapWorkspaceComponent),
});

export const PLANTS_ROUTE: Route = {
  path: ROUTE_LINKS.orchardPlants.path,
  children: [
    routeFor(ROUTE_LINKS.orchardPlants, {
      index: true,
      loadComponent: () => import('./plant-workspace').then((m) => m.PlantWorkspace),
    }),
    {
      ...plantRegisterRoute,
      canActivate: [...(plantRegisterRoute.canActivate ?? []), plantRegisterRedirectGuard],
    },
    routePrefix(ROUTE_LINKS.orchardPlants.child.positions, [
      {
        ...plantPositionHistoryRoute,
        canActivate: [...(plantPositionHistoryRoute.canActivate ?? []), plantPositionRedirectGuard],
      },
    ]),
    routeFor(ROUTE_LINKS.orchardPlantDetail, {
      loadComponent: () => import('./detail/plant-detail').then((m) => m.PlantDetail),
      canDeactivate: [dirtyNavigationGuard],
    }),
  ],
};
