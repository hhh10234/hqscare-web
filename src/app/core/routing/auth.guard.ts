import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from './constants/routes.constants';
import { sanitizeReturnUrl } from './utils/return-url.util';
import { hasRole } from './utils/role.util';

/**
 * Functional route guard enforcing authentication and role-based access control for protected routes.
 * Awaits session bootstrap if checking, verifies required roles, or redirects unauthenticated users to login.
 *
 * @param route - The activated route snapshot being navigated to.
 * @param state - The router state snapshot containing the target navigation URL.
 * @returns {Promise<boolean | UrlTree>} True if navigation is permitted, or a UrlTree redirecting to login/403.
 */
export const authGuard: CanActivateFn = async (route, state): Promise<boolean | UrlTree> => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }

  if (authService.sessionState() === 'authenticated') {
    return hasRole(authService.role(), route.data['roles']) ? true : router.createUrlTree(['/403']);
  }

  // Anonymous user: redirect to login route with sanitized returnUrl
  const safeReturn = sanitizeReturnUrl(state.url);
  return router.createUrlTree(
    [ROUTES_REGISTRY.login.router],
    safeReturn ? { queryParams: { returnUrl: safeReturn } } : undefined,
  );
};
