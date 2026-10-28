import { inject } from '@angular/core';
import { RedirectFunction, Router, Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

/**
 * Factory creating an Angular RedirectFunction that redirects to a target URL while preserving query parameters and fragment.
 *
 * @param targetUrl - The internal application path string to redirect to.
 * @returns {RedirectFunction} A RedirectFunction callback producing the redirected UrlTree.
 */
export const createPreservingRedirect = (targetUrl: string): RedirectFunction => {
  return (snapshot) => {
    const router = inject(Router);
    return router.createUrlTree([targetUrl], {
      queryParams: snapshot.queryParams,
      fragment: snapshot.fragment ?? undefined,
    });
  };
};

export const AUTH_ROUTES: Routes = [
  // 1. Technical redirect /auth -> /auth/login with full match and query preservation
  {
    path: 'auth',
    pathMatch: 'full',
    redirectTo: createPreservingRedirect(ROUTES_REGISTRY.login.router),
  },

  // 2. Leaf route for Login
  routeFor(ROUTES_REGISTRY.login, {
    loadComponent: () => import('./login/login').then((m) => m.Login),
  }),

  // 3. Technical redirect for backward compatibility (/login)
  {
    path: 'login',
    pathMatch: 'full',
    redirectTo: createPreservingRedirect(ROUTES_REGISTRY.login.router),
  },
];
