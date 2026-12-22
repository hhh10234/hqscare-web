import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  RedirectCommand,
  Router,
  RouterStateSnapshot,
} from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import {
  WorkspaceTransitionGate,
  WorkspaceTransitionCallbacks,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from './workspace-transition.gate';

describe('WorkspaceTransitionGate', () => {
  let gate: WorkspaceTransitionGate;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [WorkspaceTransitionGate],
    });
    gate = TestBed.inject(WorkspaceTransitionGate);
  });

  it('should allow transition and report no unsaved changes when no callbacks are registered', async () => {
    expect(gate.hasUnsavedChanges()).toBe(false);
    const canTransition = await gate.canTransition();
    expect(canTransition).toBe(true);
  });

  it('should return a unique symbol token upon registration', () => {
    const callbacks: WorkspaceTransitionCallbacks = {
      hasUnsavedChanges: () => false,
      canTransition: async () => true,
    };

    const token1 = gate.registerTransitionCallbacks(callbacks);
    expect(typeof token1).toBe('symbol');

    const token2 = gate.registerTransitionCallbacks(callbacks);
    expect(typeof token2).toBe('symbol');
    expect(token1).not.toBe(token2);
  });

  it('should delegate hasUnsavedChanges and canTransition to registered callbacks with targetMode and navigationId', async () => {
    let unsaved = true;
    let transitionAllowed = false;
    let capturedRequest: string | { targetMode?: string; navigationId?: number } | undefined;
    let capturedNavId: number | undefined;

    gate.registerTransitionCallbacks({
      hasUnsavedChanges: () => unsaved,
      canTransition: async (req, navId) => {
        capturedRequest = req;
        capturedNavId = navId;
        return transitionAllowed;
      },
    });

    expect(gate.hasUnsavedChanges()).toBe(true);
    expect(await gate.canTransition('zones', 12)).toBe(false);
    expect(capturedRequest).toBe('zones');
    expect(capturedNavId).toBe(12);

    unsaved = false;
    transitionAllowed = true;

    expect(gate.hasUnsavedChanges()).toBe(false);
    expect(await gate.canTransition({ targetMode: 'rows', navigationId: 15 })).toBe(true);
    expect(capturedRequest).toEqual({ targetMode: 'rows', navigationId: 15 });
  });

  it('should unregister callbacks when matching token is provided', async () => {
    const token = gate.registerTransitionCallbacks({
      hasUnsavedChanges: () => true,
      canTransition: async () => false,
    });

    expect(gate.hasUnsavedChanges()).toBe(true);

    gate.unregisterTransitionCallbacks(token);

    expect(gate.hasUnsavedChanges()).toBe(false);
    expect(await gate.canTransition()).toBe(true);
  });

  it('should safely ignore stale unregister token when newer registration is active', async () => {
    const staleToken = gate.registerTransitionCallbacks({
      hasUnsavedChanges: () => false,
      canTransition: async () => true,
    });

    const activeToken = gate.registerTransitionCallbacks({
      hasUnsavedChanges: () => true,
      canTransition: async () => false,
    });

    // Stale unregister attempt with previous token
    gate.unregisterTransitionCallbacks(staleToken);

    // Active registration should still be intact
    expect(gate.hasUnsavedChanges()).toBe(true);
    expect(await gate.canTransition()).toBe(false);

    // Active unregister succeeds
    gate.unregisterTransitionCallbacks(activeToken);
    expect(gate.hasUnsavedChanges()).toBe(false);
    expect(await gate.canTransition()).toBe(true);
  });
});

class MockRouterStateSnapshot implements RouterStateSnapshot {
  public root: ActivatedRouteSnapshot;
  constructor(
    public url: string,
    root?: ActivatedRouteSnapshot,
  ) {
    this.root = root ?? new ActivatedRouteSnapshot();
  }
  public toString(): string {
    return this.url;
  }
}

describe('workspaceCanDeactivateGuard', () => {
  let gate: WorkspaceTransitionGate;

  function createRouteSnapshot(queryParams: Record<string, string> = {}): ActivatedRouteSnapshot {
    const route = new ActivatedRouteSnapshot();
    route.queryParams = queryParams;
    return route;
  }

  function createStateSnapshot(url: string): RouterStateSnapshot {
    return new MockRouterStateSnapshot(url);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        WorkspaceTransitionGate,
        provideRouter([]),
        { provide: AuthService, useValue: { sessionState: () => 'authenticated' } },
      ],
    });
    gate = TestBed.inject(WorkspaceTransitionGate);
  });

  it('should delegate to workspaceQueryTransitionGuard and return true immediately on intra-workspace navigation', async () => {
    const canTransitionSpy = vi.spyOn(gate, 'canTransition');

    const nextState = createStateSnapshot('/orchard-management/orchard-map?mode=zones');

    const result = await TestBed.runInInjectionContext(() =>
      workspaceCanDeactivateGuard(
        {},
        createRouteSnapshot(),
        createStateSnapshot('/orchard-management/orchard-map'),
        nextState,
      ),
    );

    expect(result).toBe(true);
    expect(canTransitionSpy).not.toHaveBeenCalled();
  });

  it('should evaluate full gate safety for external exit navigation', async () => {
    const canTransitionSpy = vi.spyOn(gate, 'canTransition').mockResolvedValue(false);

    const nextState = createStateSnapshot('/demo');

    const result = await TestBed.runInInjectionContext(() =>
      workspaceCanDeactivateGuard(
        {},
        createRouteSnapshot(),
        createStateSnapshot('/orchard-management/orchard-map'),
        nextState,
      ),
    );

    expect(result).toBe(false);
    expect(canTransitionSpy).toHaveBeenCalledTimes(1);
  });

  it('should evaluate full gate safety when nextState is undefined', async () => {
    const canTransitionSpy = vi.spyOn(gate, 'canTransition').mockResolvedValue(true);

    const result = await TestBed.runInInjectionContext(() =>
      workspaceCanDeactivateGuard(
        {},
        createRouteSnapshot(),
        createStateSnapshot('/orchard-management/orchard-map'),
        undefined,
      ),
    );

    expect(result).toBe(true);
    expect(canTransitionSpy).toHaveBeenCalledTimes(1);
  });
});

describe('workspaceQueryTransitionGuard', () => {
  let gate: WorkspaceTransitionGate;
  let router: Router;
  let authServiceMock: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    currentRole: ReturnType<typeof signal<string | null>>;
    bootstrap: ReturnType<typeof vi.fn>;
  };

  function createRouteSnapshot(queryParams: Record<string, string> = {}): ActivatedRouteSnapshot {
    const route = new ActivatedRouteSnapshot();
    route.queryParams = queryParams;
    return route;
  }

  function createStateSnapshot(url: string): RouterStateSnapshot {
    const state = router.routerState.snapshot;
    state.url = url;
    return state;
  }

  beforeEach(() => {
    authServiceMock = {
      sessionState: signal<SessionState>('authenticated'),
      currentRole: signal<string | null>('OrchardOwner'),
      bootstrap: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        WorkspaceTransitionGate,
        provideRouter([]),
        { provide: AuthService, useValue: authServiceMock },
      ],
    });
    gate = TestBed.inject(WorkspaceTransitionGate);
    router = TestBed.inject(Router);
  });

  it('should await bootstrap when sessionState is checking and proceed if authenticated as OrchardOwner', async () => {
    authServiceMock.sessionState.set('checking');
    authServiceMock.bootstrap.mockImplementation(async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
    });

    const route = createRouteSnapshot({ mode: 'zones' });

    const canTransitionSpy = vi.spyOn(gate, 'canTransition').mockResolvedValue(true);

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=zones'),
      ),
    );

    expect(authServiceMock.bootstrap).toHaveBeenCalledTimes(1);
    expect(canTransitionSpy).toHaveBeenCalledWith({
      targetMode: 'zones',
      navigationId: expect.any(Number),
    });
    expect(result).toBe(true);
  });

  it('should return false without calling gate when navigation is superseded during async bootstrap', async () => {
    authServiceMock.sessionState.set('checking');
    authServiceMock.bootstrap.mockImplementation(async () => {
      // Simulate navigation supersession: current navigation ID changes
      vi.spyOn(router, 'getCurrentNavigation').mockReturnValue({
        id: 999,
        initialUrl: router.parseUrl('/orchard-management/orchard-map?mode=rows'),
        extractedUrl: router.parseUrl('/orchard-management/orchard-map?mode=rows'),
        trigger: 'imperative',
        extras: {},
        previousNavigation: null,
        abort: vi.fn(),
      });
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
    });

    const route = createRouteSnapshot({ mode: 'zones' });
    const canTransitionSpy = vi.spyOn(gate, 'canTransition');

    // Simulate original navigation id = 100
    vi.spyOn(router, 'getCurrentNavigation').mockReturnValueOnce({
      id: 100,
      initialUrl: router.parseUrl('/orchard-management/orchard-map?mode=zones'),
      extractedUrl: router.parseUrl('/orchard-management/orchard-map?mode=zones'),
      trigger: 'imperative',
      extras: {},
      previousNavigation: null,
      abort: vi.fn(),
    });

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=zones'),
      ),
    );

    expect(result).toBe(false);
    expect(canTransitionSpy).not.toHaveBeenCalled();
  });

  it('should return false and yield redirect to authGuard when checking bootstrap finishes unauthenticated', async () => {
    authServiceMock.sessionState.set('checking');
    authServiceMock.bootstrap.mockImplementation(async () => {
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.currentRole.set(null);
    });

    const route = createRouteSnapshot({ mode: 'zones' });

    const canTransitionSpy = vi.spyOn(gate, 'canTransition');

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=zones'),
      ),
    );

    expect(authServiceMock.bootstrap).toHaveBeenCalledTimes(1);
    expect(result).toBe(false);
    expect(canTransitionSpy).not.toHaveBeenCalled();
  });

  it('should return false when authenticated user has wrong role', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.currentRole.set('Worker');

    const route = createRouteSnapshot({ mode: 'boundary' });

    const canTransitionSpy = vi.spyOn(gate, 'canTransition');

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=boundary'),
      ),
    );

    expect(result).toBe(false);
    expect(canTransitionSpy).not.toHaveBeenCalled();
  });

  it('should normalize non-canonical URL with extra keys by returning RedirectCommand with replaceUrl', async () => {
    const route = createRouteSnapshot({ mode: 'rows', zoneId: '123' });

    const canTransitionSpy = vi.spyOn(gate, 'canTransition');

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=rows&zoneId=123'),
      ),
    );

    expect(result).toBeInstanceOf(RedirectCommand);
    if (result instanceof RedirectCommand) {
      expect(result.navigationBehaviorOptions?.replaceUrl).toBe(true);
      expect(router.serializeUrl(result.redirectTo)).toBe(
        '/orchard-management/orchard-map?mode=rows',
      );
    }
    expect(canTransitionSpy).not.toHaveBeenCalled();
  });

  it('should normalize URL with hash fragment by stripping hash and returning RedirectCommand with replaceUrl', async () => {
    const route = createRouteSnapshot({ mode: 'rows' });
    route.fragment = 'rowId=private-fixture';

    const canTransitionSpy = vi.spyOn(gate, 'canTransition');

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=rows#rowId=private-fixture'),
      ),
    );

    expect(result).toBeInstanceOf(RedirectCommand);
    if (result instanceof RedirectCommand) {
      expect(result.navigationBehaviorOptions?.replaceUrl).toBe(true);
      expect(router.serializeUrl(result.redirectTo)).toBe(
        '/orchard-management/orchard-map?mode=rows',
      );
    }
    expect(canTransitionSpy).not.toHaveBeenCalled();
  });

  it('should select first-valid mode when duplicate mode parameters are present', async () => {
    const route = new ActivatedRouteSnapshot();
    // Simulate array mode ['rows', 'zones'] from duplicate query params ?mode=rows&mode=zones
    route.queryParams = { mode: ['rows', 'zones'] };

    const canTransitionSpy = vi.spyOn(gate, 'canTransition');

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=rows&mode=zones'),
      ),
    );

    expect(result).toBeInstanceOf(RedirectCommand);
    if (result instanceof RedirectCommand) {
      expect(result.navigationBehaviorOptions?.replaceUrl).toBe(true);
      expect(router.serializeUrl(result.redirectTo)).toBe(
        '/orchard-management/orchard-map?mode=rows',
      );
    }
    expect(canTransitionSpy).not.toHaveBeenCalled();
  });

  it('should normalize missing mode by redirecting to canonical mode=boundary', async () => {
    const route = createRouteSnapshot({});

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(route, createStateSnapshot('/orchard-management/orchard-map')),
    );

    expect(result).toBeInstanceOf(RedirectCommand);
    if (result instanceof RedirectCommand) {
      expect(result.navigationBehaviorOptions?.replaceUrl).toBe(true);
      expect(router.serializeUrl(result.redirectTo)).toBe(
        '/orchard-management/orchard-map?mode=boundary',
      );
    }
  });

  it('should evaluate gate.canTransition with canonical mode when query is already canonical', async () => {
    const route = createRouteSnapshot({ mode: 'boundary' });

    const canTransitionSpy = vi.spyOn(gate, 'canTransition').mockResolvedValue(true);

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=boundary'),
      ),
    );

    expect(result).toBe(true);
    expect(canTransitionSpy).toHaveBeenCalledWith({
      targetMode: 'boundary',
      navigationId: expect.any(Number),
    });
  });

  it('should accept ?mode=positions as canonical mode without redirecting', async () => {
    const route = createRouteSnapshot({ mode: 'positions' });
    const canTransitionSpy = vi.spyOn(gate, 'canTransition').mockResolvedValue(true);

    const result = await TestBed.runInInjectionContext(() =>
      workspaceQueryTransitionGuard(
        route,
        createStateSnapshot('/orchard-management/orchard-map?mode=positions'),
      ),
    );

    expect(result).toBe(true);
    expect(canTransitionSpy).toHaveBeenCalledWith({
      targetMode: 'positions',
      navigationId: expect.any(Number),
    });
  });
});
