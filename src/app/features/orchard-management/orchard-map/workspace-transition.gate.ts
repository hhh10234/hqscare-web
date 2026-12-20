import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { inject, Injectable } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Navigation,
  RedirectCommand,
  Router,
  RouterStateSnapshot,
} from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { isExplicitLogoutNavigation } from '@core/routing/utils/logout-navigation.util';
import {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  LineStringCoordinates,
  isLineStringCoordinates,
} from './models/orchard-geo.model';
import { calculateLineStringLengthMeters } from './utils/orchard-geo.util';
import { resolveOrchardSaveErrorKey } from '@core/orchard-context/utils/orchard-error.util';
import type { RowUnknownObservation, RowConflictObservation } from './orchard-row.coordinator';

export type {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  LineStringCoordinates,
  RowUnknownObservation,
  RowConflictObservation,
};
export { isLineStringCoordinates, calculateLineStringLengthMeters, resolveOrchardSaveErrorKey };

/**
 * Request payload describing target parameters for a workspace transition.
 */
export interface WorkspaceTransitionRequest {
  readonly targetMode?: string;
  readonly navigationId?: number;
  readonly navigation?: Navigation;
}

/**
 * Callbacks interface provided by the active workspace shell to evaluate
 * unsaved changes and execute guarded transitions with safety checks.
 */
export interface WorkspaceTransitionCallbacks {
  readonly hasUnsavedChanges: () => boolean;
  readonly canTransition: (
    request?: string | WorkspaceTransitionRequest,
    navigationId?: number,
  ) => Promise<boolean>;
}

/**
 * Transition gate service coordinating route navigation and internal tab
 * transitions for the Unified Orchard Map Workspace.
 *
 * In Slice 3C, provided via parent/environment injector in component tests.
 * In Slice 4, provided at route-level in orchard.routes.ts.
 */
@Injectable()
export class WorkspaceTransitionGate {
  private callbacks: WorkspaceTransitionCallbacks | null = null;
  private currentToken: symbol | null = null;

  /**
   * Registers transition callbacks from the active Workspace shell.
   *
   * @param callbacks The transition callbacks object.
   * @returns A unique symbol registration token used for safe unregistration.
   */
  public registerTransitionCallbacks(callbacks: WorkspaceTransitionCallbacks): symbol {
    const token = Symbol('WorkspaceTransitionGateToken');
    this.callbacks = callbacks;
    this.currentToken = token;
    return token;
  }

  /**
   * Unregisters transition callbacks only if the provided token matches the current active token.
   * Stale unregistrations from previously destroyed instances are safely ignored.
   *
   * @param token The registration token returned by registerTransitionCallbacks.
   */
  public unregisterTransitionCallbacks(token: symbol): void {
    if (this.currentToken === token) {
      this.callbacks = null;
      this.currentToken = null;
    }
  }

  /**
   * Checks whether the active workspace shell has unsaved changes.
   *
   * @returns True if active callbacks report unsaved changes, false otherwise.
   */
  public hasUnsavedChanges(): boolean {
    return this.callbacks?.hasUnsavedChanges() ?? false;
  }

  /**
   * Evaluates whether a transition is allowed.
   * If no shell is currently registered (e.g. initial route entry), allows transition immediately.
   * Otherwise delegates to the active shell's canTransition callback.
   *
   * @param targetMode Optional canonical target mode ('boundary' | 'zones' | 'rows') for intra-workspace transitions.
   * @returns Promise resolving to true if the transition can proceed, false otherwise.
   */
  public async canTransition(
    targetOrRequest?: string | WorkspaceTransitionRequest,
    navigationId?: number,
  ): Promise<boolean> {
    if (!this.callbacks) {
      return true;
    }
    return await this.callbacks.canTransition(targetOrRequest, navigationId);
  }
}

/**
 * CanDeactivate guard coordinating exit navigation out of the Orchard Map Workspace.
 * Delegates intra-workspace mode changes (?mode=...) to workspaceQueryTransitionGuard,
 * and evaluates full transition safety for external exits.
 */
export const workspaceCanDeactivateGuard = async (
  _component: unknown,
  _currentRoute: ActivatedRouteSnapshot,
  _currentState: RouterStateSnapshot,
  nextState?: RouterStateSnapshot,
): Promise<boolean> => {
  const router = inject(Router);
  if (nextState) {
    const parsed = router.parseUrl(nextState.url);
    const primary = parsed.root.children['primary'];
    const segments = primary ? primary.segments.map((s) => s.path).join('/') : '';
    if ('/' + segments === ROUTE_LINKS.orchardMap.router) {
      return true;
    }
  }
  if (isExplicitLogoutNavigation(router, nextState, inject(AuthService).sessionState())) {
    return true;
  }
  const currentNav = router.getCurrentNavigation();
  const navId = currentNav?.id;
  const gate = inject(WorkspaceTransitionGate);
  return await gate.canTransition({
    navigationId: navId,
    navigation: currentNav ?? undefined,
  });
};

/**
 * CanActivate guard coordinating query-parameter mode transitions and canonicalization
 * for the Orchard Map Workspace.
 */
export const workspaceQueryTransitionGuard: CanActivateFn = async (route, state) => {
  const router = inject(Router);
  const authService = inject(AuthService);
  const gate = inject(WorkspaceTransitionGate);

  const currentNav = router.getCurrentNavigation();
  const navId = currentNav?.id ?? -1;

  if (authService.sessionState() === 'checking') {
    await authService.bootstrap();
  }

  // After async bootstrap: verify that this navigation is still active and has not been superseded
  if (navId !== -1) {
    const activeNav = router.getCurrentNavigation();
    if (!activeNav || activeNav.id !== navId) {
      return false;
    }
  }

  const role = authService.currentRole?.() ?? authService.role?.();
  if (authService.sessionState() !== 'authenticated' || role !== 'OrchardOwner') {
    return false;
  }

  const queryParams = route.queryParams;
  const rawMode = queryParams['mode'];
  const validModes = new Set(['boundary', 'zones', 'rows', 'positions']);

  let canonicalMode: string | null = null;
  if (typeof rawMode === 'string' && validModes.has(rawMode)) {
    canonicalMode = rawMode;
  } else if (Array.isArray(rawMode)) {
    for (const item of rawMode) {
      if (typeof item === 'string' && validModes.has(item)) {
        canonicalMode = item;
        break;
      }
    }
  }
  if (!canonicalMode) {
    canonicalMode = 'boundary';
  }

  const paramKeys = Object.keys(queryParams);
  const urlHasHash = state ? state.url.includes('#') : false;
  const hasFragment = (route.fragment !== null && route.fragment !== undefined) || urlHasHash;
  const isCanonical =
    !hasFragment &&
    paramKeys.length === 1 &&
    paramKeys[0] === 'mode' &&
    queryParams['mode'] === canonicalMode;

  if (!isCanonical) {
    const targetTree = router.createUrlTree([ROUTE_LINKS.orchardMap.router], {
      queryParams: { mode: canonicalMode },
    });
    return new RedirectCommand(targetTree, { replaceUrl: true });
  }

  return await gate.canTransition({
    targetMode: canonicalMode,
    navigationId: navId,
    navigation: currentNav ?? undefined,
  });
};
