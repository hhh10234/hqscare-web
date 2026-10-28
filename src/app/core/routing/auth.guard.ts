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
    const rawRoles = route.data['roles'];
    let requiredRoles: string[] | undefined;
    if (Array.isArray(rawRoles)) {
      requiredRoles = [];
      for (const r of rawRoles) {
        if (typeof r === 'string') {
          requiredRoles.push(r);
        }
      }
    }

    if (requiredRoles && requiredRoles.length > 0) {
      if (!hasRole(authService.role(), requiredRoles)) {
        return router.createUrlTree(['/403']);
      }
    }

    return true;
  }

  // Anonymous user: redirect to login route with sanitized returnUrl
  const loginUrl = ROUTES_REGISTRY.login.router;
  const safeReturn = sanitizeReturnUrl(state.url);
  if (safeReturn) {
    return router.createUrlTree([loginUrl], {
      queryParams: { returnUrl: safeReturn },
    });
  }

  return router.createUrlTree([loginUrl]);
};
