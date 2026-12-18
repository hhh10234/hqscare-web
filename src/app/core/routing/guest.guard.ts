import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ROUTE_LINKS } from './constants/routes.constants';
import { sanitizeReturnUrl } from './utils/return-url.util';

/**
 * Functional route guard ensuring that routes marked guest-only are accessible only to unauthenticated users.
 * Redirects already-authenticated users to their returnUrl or the overview.
 *
 * @param route - The activated route snapshot being accessed.
 * @returns {Promise<boolean | UrlTree>} True if user is unauthenticated, or a UrlTree redirecting to the overview or returnUrl.
 */
export const guestGuard: CanActivateFn = async (route): Promise<boolean | UrlTree> => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }

  if (authService.sessionState() === 'authenticated') {
    const safeUrl = sanitizeReturnUrl(route.queryParams['returnUrl']);

    if (safeUrl) {
      try {
        return router.parseUrl(safeUrl);
      } catch {
        // Fall back to the overview on parse error.
      }
    }

    return router.createUrlTree([ROUTE_LINKS.overview.router]);
  }

  return true;
};
