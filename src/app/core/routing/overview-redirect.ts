import { inject } from '@angular/core';
import { CanActivateFn, Params, RedirectFunction, Router, UrlTree } from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';
import { authGuard } from './auth.guard';
import { ROUTE_LINKS } from './constants/routes.constants';

/**
 * Builds the canonical overview URL with the incoming query and fragment.
 * @param router - The application router.
 * @param queryParams - The incoming query parameters, including repeated values.
 * @param fragment - The incoming fragment, if present.
 * @returns {UrlTree} The canonical URL tree.
 */
function overviewUrl(router: Router, queryParams: Params, fragment: string | null): UrlTree {
  return router.createUrlTree([ROUTE_LINKS.overview.router], {
    queryParams,
    fragment: fragment ?? undefined,
  });
}

/**
 * Redirects a public entry URL to the guarded overview route.
 * @param route - The incoming route snapshot.
 * @returns {UrlTree} The canonical URL tree.
 */
export const redirectToOverview: RedirectFunction = (route) =>
  overviewUrl(inject(Router), route.queryParams, route.fragment);

/**
 * Redirects a legacy dashboard URL only after its own access policy permits navigation.
 * @param route - The legacy route snapshot with the original role metadata.
 * @param state - The incoming navigation state.
 * @returns {Promise<GuardResult>} The canonical overview URL or the access guard's decision.
 */
export const guardOverviewAlias: CanActivateFn = async (route, state) => {
  const router = inject(Router);
  const result = authGuard(route, state);
  const decision = await (isObservable(result) ? firstValueFrom(result) : result);
  return decision === true ? overviewUrl(router, route.queryParams, route.fragment) : decision;
};
