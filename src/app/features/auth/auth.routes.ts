import { inject } from '@angular/core';
import { RedirectFunction, Router, Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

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
  {
    path: ROUTES_REGISTRY.auth.path,
    children: [
      // 1. Technical redirect /auth -> /auth/login with full match and query preservation
      {
        path: '',
        pathMatch: 'full',
        redirectTo: createPreservingRedirect(ROUTE_LINKS.login.router),
      },

      // 2. Leaf route for Login
      routeFor(ROUTE_LINKS.login, {
        loadComponent: () => import('./login/login').then((m) => m.Login),
      }),

      // 3. Leaf route for ForgotPassword
      routeFor(ROUTE_LINKS.forgotPassword, {
        loadComponent: () =>
          import('./password-recovery/forgot-password/forgot-password').then(
            (m) => m.ForgotPassword,
          ),
      }),

      // 4. Leaf route for ResetPassword
      routeFor(ROUTE_LINKS.resetPassword, {
        loadComponent: () =>
          import('./password-recovery/reset-password/reset-password').then((m) => m.ResetPassword),
      }),

      // 6. UC-009 one-time access reset link from email (public, not guest-only so an open session does not swallow the token).
      routeFor(ROUTE_LINKS.resetAccess, {
        loadComponent: () => import('./reset-access/reset-access').then((m) => m.ResetAccess),
      }),
    ],
  },
  // 5. Technical redirect for backward compatibility (/login)
  {
    path: 'login',
    pathMatch: 'full',
    redirectTo: createPreservingRedirect(ROUTE_LINKS.login.router),
  },
];
