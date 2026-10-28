import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from './constants/routes.constants';
import { sanitizeReturnUrl } from './utils/return-url.util';

/**
 * Functional route guard ensuring that routes marked guest-only are accessible only to unauthenticated users.
 * Redirects already-authenticated users to their returnUrl or fallback home route ('/home').
 *
 * @param route - The activated route snapshot being accessed.
 * @returns {Promise<boolean | UrlTree>} True if user is unauthenticated, or a UrlTree redirecting to home/returnUrl.
 */
export const guestGuard: CanActivateFn = async (route): Promise<boolean | UrlTree> => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }

  if (authService.sessionState() === 'authenticated') {
    const rawReturnUrl = route.queryParams['returnUrl'];
    const safeUrl = sanitizeReturnUrl(typeof rawReturnUrl === 'string' ? rawReturnUrl : null);

    if (safeUrl) {
      try {
        return router.parseUrl(safeUrl);
      } catch {
        return router.createUrlTree([ROUTES_REGISTRY.home.router]);
      }
    }

    return router.createUrlTree([ROUTES_REGISTRY.home.router]);
  }

  return true;
};
