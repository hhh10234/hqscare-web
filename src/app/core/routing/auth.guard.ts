import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import {
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
  PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY,
} from '@core/http/constants/http-error.constants';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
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
  const messageService = inject(MessageService, { optional: true });
  const translateService = inject(TranslateService, { optional: true });

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }

  if (authService.sessionState() === 'authenticated') {
    if (!hasRole(authService.role(), route.data['roles'])) {
      return router.createUrlTree(['/403']);
    }

    const targetPath = (state.url || '').split(/[?#;]/)[0];
    if (
      typeof authService.mustChangePassword === 'function' &&
      authService.mustChangePassword() &&
      targetPath !== ROUTES_REGISTRY.profile.router
    ) {
      const summary =
        translateService?.instant(PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY) ||
        PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY;
      const detail =
        translateService?.instant(PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY) ||
        PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY;
      messageService?.add({ severity: 'warn', summary, detail });
      return router.createUrlTree([ROUTES_REGISTRY.profile.router]);
    }

    return true;
  }

  // Anonymous user: redirect to login route with sanitized returnUrl
  const safeReturn = sanitizeReturnUrl(state.url);
  return router.createUrlTree(
    [ROUTES_REGISTRY.login.router],
    safeReturn ? { queryParams: { returnUrl: safeReturn } } : undefined,
  );
};
