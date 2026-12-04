import type { SessionState } from '@core/auth/models/auth.model';
import type { Router, RouterStateSnapshot } from '@angular/router';
import { ROUTES_REGISTRY } from '../constants/routes.constants';

export const EXPLICIT_LOGOUT_NAVIGATION = Symbol('Explicit logout navigation');

/**
 * Allows protected screens to exit for a user-initiated logout after local session cleanup.
 *
 * @param router - Angular Router handling the current navigation.
 * @param nextState - Destination state selected by the router.
 * @param sessionState - Current local authentication state.
 * @returns {boolean} Whether this is the explicit logout navigation to the login page.
 */
export function isExplicitLogoutNavigation(
  router: Router,
  nextState: RouterStateSnapshot | undefined,
  sessionState: SessionState,
): boolean {
  return (
    sessionState === 'anonymous' &&
    nextState?.url === ROUTES_REGISTRY.login.router &&
    router.currentNavigation()?.extras.info === EXPLICIT_LOGOUT_NAVIGATION
  );
}
