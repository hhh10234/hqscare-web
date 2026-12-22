import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { guestGuard } from './guest.guard';

describe('guestGuard', () => {
  let authServiceMock: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    bootstrap: ReturnType<typeof vi.fn>;
  };
  let router: Router;

  beforeEach(() => {
    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      bootstrap: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: authServiceMock }],
    });

    router = TestBed.inject(Router);
  });

  function createRouteSnapshot(queryParams: Record<string, string> = {}): ActivatedRouteSnapshot {
    const route = new ActivatedRouteSnapshot();
    route.queryParams = queryParams;
    return route;
  }

  function getDummyState(): RouterStateSnapshot {
    return router.routerState.snapshot;
  }

  it('should await bootstrap if sessionState is checking', async () => {
    let resolveBootstrap!: () => void;
    const deferred = new Promise<void>((resolve) => {
      resolveBootstrap = resolve;
    });
    authServiceMock.sessionState.set('checking');
    authServiceMock.bootstrap.mockImplementation(() => deferred);

    const route = createRouteSnapshot();

    let guardFinished = false;
    const guardPromise = Promise.resolve(
      TestBed.runInInjectionContext(() => guestGuard(route, getDummyState())),
    ).then((res: unknown) => {
      guardFinished = true;
      return res;
    });

    expect(authServiceMock.bootstrap).toHaveBeenCalledTimes(1);
    expect(guardFinished).toBe(false);

    authServiceMock.sessionState.set('anonymous');
    resolveBootstrap();

    const result = await guardPromise;
    expect(guardFinished).toBe(true);
    expect(result).toBe(true);
  });

  it('should allow access (return true) when user is anonymous', async () => {
    authServiceMock.sessionState.set('anonymous');

    const route = createRouteSnapshot();

    const result = await TestBed.runInInjectionContext(() => guestGuard(route, getDummyState()));

    expect(result).toBe(true);
  });

  it('should await bootstrap and redirect to /overview when checking settles to authenticated', async () => {
    let resolveBootstrap!: () => void;
    const deferred = new Promise<void>((resolve) => {
      resolveBootstrap = resolve;
    });
    authServiceMock.sessionState.set('checking');
    authServiceMock.bootstrap.mockImplementation(() => deferred);

    const route = createRouteSnapshot();

    let guardFinished = false;
    const guardPromise = Promise.resolve(
      TestBed.runInInjectionContext(() => guestGuard(route, getDummyState())),
    ).then((res: unknown) => {
      guardFinished = true;
      return res;
    });

    expect(authServiceMock.bootstrap).toHaveBeenCalledTimes(1);
    expect(guardFinished).toBe(false);

    authServiceMock.sessionState.set('authenticated');
    resolveBootstrap();

    const result = await guardPromise;
    expect(guardFinished).toBe(true);
    expect(result).toBeInstanceOf(UrlTree);
    if (result instanceof UrlTree) {
      expect(result.toString()).toBe('/overview');
    }
  });

  it('should redirect to /overview when user is authenticated and has no returnUrl', async () => {
    authServiceMock.sessionState.set('authenticated');

    const route = createRouteSnapshot();

    const result = await TestBed.runInInjectionContext(() => guestGuard(route, getDummyState()));

    expect(result).toBeInstanceOf(UrlTree);
    if (result instanceof UrlTree) {
      expect(result.toString()).toBe('/overview');
    }
  });

  it('should redirect to safe returnUrl when user is authenticated and safe returnUrl is provided', async () => {
    authServiceMock.sessionState.set('authenticated');

    const route = createRouteSnapshot({ returnUrl: '/account/profile?tab=info#section' });

    const result = await TestBed.runInInjectionContext(() => guestGuard(route, getDummyState()));

    expect(result).toBeInstanceOf(UrlTree);
    if (result instanceof UrlTree) {
      expect(router.serializeUrl(result)).toBe('/account/profile?tab=info#section');
    }
  });

  it('should fallback to /overview when user is authenticated and returnUrl is unsafe', async () => {
    authServiceMock.sessionState.set('authenticated');

    const route = createRouteSnapshot({ returnUrl: '//evil.com' });

    const result = await TestBed.runInInjectionContext(() => guestGuard(route, getDummyState()));

    expect(result).toBeInstanceOf(UrlTree);
    if (result instanceof UrlTree) {
      expect(result.toString()).toBe('/overview');
    }
  });

  it('should fallback to /overview when user is authenticated and returnUrl is root /', async () => {
    authServiceMock.sessionState.set('authenticated');

    const route = createRouteSnapshot({ returnUrl: '/' });

    const result = await TestBed.runInInjectionContext(() => guestGuard(route, getDummyState()));

    expect(result).toBeInstanceOf(UrlTree);
    if (result instanceof UrlTree) {
      expect(result.toString()).toBe('/overview');
    }
  });

  it('should fallback to /overview when router.parseUrl throws an error', async () => {
    authServiceMock.sessionState.set('authenticated');

    const route = createRouteSnapshot({ returnUrl: '/safe/path' });
    vi.spyOn(router, 'parseUrl').mockImplementationOnce(() => {
      throw new Error('Parse error');
    });

    const result = await TestBed.runInInjectionContext(() => guestGuard(route, getDummyState()));

    expect(result).toBeInstanceOf(UrlTree);
    if (result instanceof UrlTree) {
      expect(result.toString()).toBe('/overview');
    }
  });
});
