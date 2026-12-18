import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EXPLICIT_LOGOUT_NAVIGATION } from '@core/routing/utils/logout-navigation.util';
import { ApiConfiguration } from '@api/api-configuration';
import { authLogin } from '@api/fn/auth/auth-login';
import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Api } from '@api/api';
import { authLogout } from '@api/fn/auth/auth-logout';
import { authRefreshToken } from '@api/fn/auth/auth-refresh-token';
import { AuthResponse as AuthResponseDto } from '@api/models/auth-response';
import { AuthService } from './auth.service';
import {
  IS_LOGOUT_REQUEST,
  LOGOUT_CREDENTIAL_SNAPSHOT,
  SKIP_REFRESH,
} from '@core/constants/http-context.constants';
import { AttemptCancelledError, SessionDiscardedError } from './utils/auth-errors.util';
import { TokenStorageService } from './token-storage.service';
import { REFRESH_COOKIE_NAME } from './constants/auth-storage.constants';
import { TabSyncService } from './tab-sync.service';

describe('AuthService', () => {
  let service: AuthService;
  let tokenStorage: TokenStorageService;
  let tabSync: TabSyncService;
  let apiMock: { invoke: ReturnType<typeof vi.fn> };
  let routerMock: { navigate: ReturnType<typeof vi.fn>; url?: string };

  const originalLocks = typeof navigator !== 'undefined' ? navigator.locks : undefined;

  beforeEach(() => {
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    const mockLocksRequest = vi.fn(async (_name: string, ...args: unknown[]) => {
      const cb = args.find((a): a is (...cbArgs: unknown[]) => unknown => typeof a === 'function');
      if (cb) {
        return await cb();
      }
      return undefined;
    });

    Object.defineProperty(navigator, 'locks', {
      value: { request: mockLocksRequest },
      configurable: true,
      writable: true,
    });

    apiMock = {
      invoke: vi.fn(),
    };

    routerMock = {
      navigate: vi.fn().mockResolvedValue(true),
    };

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        TokenStorageService,
        TabSyncService,
        { provide: Api, useValue: apiMock },
        { provide: Router, useValue: routerMock },
      ],
    });

    service = TestBed.inject(AuthService);
    tokenStorage = TestBed.inject(TokenStorageService);
    tabSync = TestBed.inject(TabSyncService);
  });

  afterEach(() => {
    service.ngOnDestroy();
    tabSync.ngOnDestroy();
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    if (originalLocks !== undefined) {
      Object.defineProperty(navigator, 'locks', {
        value: originalLocks,
        configurable: true,
        writable: true,
      });
    }
  });

  describe('Initial State & Bootstrap (T1)', () => {
    it('should initialize with checking state and computed flags', () => {
      expect(service.sessionState()).toBe('checking');
      expect(service.isChecking()).toBe(true);
      expect(service.isAuthenticated()).toBe(false);
      expect(service.isAnonymous()).toBe(false);
      expect(service.currentRole()).toBeNull();
      expect(service.expiresAt()).toBeNull();
      expect(service.currentEpoch).toBe(1);
    });

    it('should transition to anonymous without calling BE when bootstrap has no cookie or has tombstone', async () => {
      // 1. No cookie, no tombstone
      await service.bootstrap();
      expect(service.sessionState()).toBe('anonymous');
      expect(service.isAnonymous()).toBe(true);
      expect(apiMock.invoke).not.toHaveBeenCalled();

      // 2. With tombstone
      tokenStorage.setTombstone('LOGOUT');
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'some-refresh-token');
      await service.bootstrap();
      expect(service.sessionState()).toBe('anonymous');
      expect(apiMock.invoke).not.toHaveBeenCalled();
    });

    it('should trigger background refresh on bootstrap when cookie exists without tombstone', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'valid-rt');
      tokenStorage.setTokenVersion(1);
      vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue(null);

      const fakeResponse: AuthResponseDto = {
        mustChangePassword: false,
        accessToken: 'new-acc-tok',
        refreshToken: 'new-ref-tok',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      };
      apiMock.invoke.mockResolvedValue(fakeResponse);

      await service.bootstrap();

      expect(service.sessionState()).toBe('authenticated');
      expect(service.isAuthenticated()).toBe(true);
      expect(tokenStorage.accessToken()).toBe('new-acc-tok');
      expect(service.currentRole()).toBe('OrchardOwner');
      expect(apiMock.invoke).toHaveBeenCalledWith(authRefreshToken, {
        body: { refreshToken: 'valid-rt' },
      });
    });

    it('should adopt token from another tab via TOKEN_ANSWER during bootstrap (T4)', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'valid-rt');
      tokenStorage.setTokenVersion(1);

      vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue({
        type: 'TOKEN_ANSWER',
        queryId: 'q-1',
        epoch: 1,
        tokenVersion: 1,
        accessToken: 'shared-access-token',
        expiresAt: Date.now() + 600_000,
        role: 'OrchardOwner',
      });

      await service.bootstrap();

      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.accessToken()).toBe('shared-access-token');
      expect(service.currentRole()).toBe('OrchardOwner');
      expect(apiMock.invoke).not.toHaveBeenCalled();
    });

    it('should fall back to anonymous and clear access token if bootstrap refresh fails', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'failing-rt');
      tokenStorage.setTokenVersion(1);
      vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue(null);
      apiMock.invoke.mockRejectedValue(new Error('Network error'));

      await service.bootstrap();

      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
    });
  });

  describe('Login Flow & T9 Recovery Sequence', () => {
    it('should successfully login and execute 7-step recovery sequence under lock', async () => {
      const loginResponse: AuthResponseDto = {
        mustChangePassword: false,
        accessToken: 'acc-login-123',
        refreshToken: 'ref-login-456',
        expiresAt: new Date(Date.now() + 120000).toISOString(),
        role: 'CooperativeRepresentative',
      };
      apiMock.invoke.mockResolvedValue(loginResponse);

      const broadcastSpy = vi.spyOn(tabSync, 'broadcast');

      const result = await service.login({
        identifier: 'testuser',
        password: 'Password123!',
      });

      expect(apiMock.invoke).toHaveBeenCalledWith(authLogin, {
        body: { identifier: 'testuser', password: 'Password123!' },
      });
      expect(result).toEqual(loginResponse);
      expect(service.sessionState()).toBe('authenticated');
      expect(service.isAuthenticated()).toBe(true);
      expect(service.currentRole()).toBe('CooperativeRepresentative');
      expect(tokenStorage.accessToken()).toBe('acc-login-123');
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('ref-login-456');
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.getTokenVersion()).toBe(1);
      expect(broadcastSpy).toHaveBeenCalledWith({
        type: 'LOGIN_SUCCESS',
        epoch: 2,
      });
    });

    it('should reject login attempt if cancelled by another attempt', async () => {
      let resolveFirst: ((val: AuthResponseDto) => void) | undefined;
      const firstPromise = new Promise<AuthResponseDto>((r) => {
        resolveFirst = r;
      });
      apiMock.invoke.mockReturnValueOnce(firstPromise);

      const p1 = service.login({ identifier: 'user1', password: 'pwd' });

      // Start second login before first resolves
      const secondResponse: AuthResponseDto = {
        mustChangePassword: false,
        accessToken: 'acc-2',
        refreshToken: 'ref-2',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      };
      apiMock.invoke.mockResolvedValueOnce(secondResponse);
      const p2 = service.login({ identifier: 'user2', password: 'pwd' });

      // Resolve first
      if (resolveFirst) {
        resolveFirst({
          mustChangePassword: false,
          accessToken: 'acc-1',
          refreshToken: 'ref-1',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
      }

      await expect(p1).rejects.toThrow(AttemptCancelledError);
      const res2 = await p2;
      expect(res2.accessToken).toBe('acc-2');
    });

    it('should reject login attempt if shared epoch changed during network request', async () => {
      let resolveLogin: ((val: AuthResponseDto) => void) | undefined;
      const loginPromise = new Promise<AuthResponseDto>((r) => {
        resolveLogin = r;
      });
      apiMock.invoke.mockReturnValue(loginPromise);

      const p = service.login({ identifier: 'u', password: 'p' });

      // Simulate epoch change while in flight (e.g. from logout or other tab)
      tokenStorage.setSharedEpoch(5);

      if (resolveLogin) {
        resolveLogin({
          mustChangePassword: false,
          accessToken: 'acc',
          refreshToken: 'ref',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
      }

      await expect(p).rejects.toThrow(AttemptCancelledError);
    });

    it('should reject login attempt if cancelAllAttempts() is called during in-flight login', async () => {
      let resolveLogin: ((val: AuthResponseDto) => void) | undefined;
      const loginPromise = new Promise<AuthResponseDto>((r) => {
        resolveLogin = r;
      });
      apiMock.invoke.mockReturnValue(loginPromise);

      const p = service.login({ identifier: 'u', password: 'p' });

      service.cancelAllAttempts();
      if (resolveLogin) {
        resolveLogin({
          mustChangePassword: false,
          accessToken: 'acc',
          refreshToken: 'ref',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
      }

      await expect(p).rejects.toThrow(AttemptCancelledError);
    });
  });

  describe('Token Refresh Flow (T2, Single-Flight & Recovery)', () => {
    it('should return existing token if unexpired and valid in memory', async () => {
      apiMock.invoke.mockResolvedValue({
        mustChangePassword: false,
        accessToken: 'cached-acc',
        refreshToken: 'cached-rt',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await service.login({ identifier: 'testuser', password: 'Password123!' });

      apiMock.invoke.mockClear();

      const token = await service.refreshToken();
      expect(token).toBe('cached-acc');
      expect(apiMock.invoke).not.toHaveBeenCalled();
    });

    it('should share a single flight promise across concurrent refreshToken calls', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'shared-rt');
      tokenStorage.setTokenVersion(1);

      let resolveApi: ((v: AuthResponseDto) => void) | undefined;
      const apiPromise = new Promise<AuthResponseDto>((r) => {
        resolveApi = r;
      });
      apiMock.invoke.mockReturnValue(apiPromise);

      const call1 = service.refreshToken();
      const call2 = service.refreshToken();
      const call3 = service.refreshToken();

      await new Promise((r) => setTimeout(r, 10));

      expect(apiMock.invoke).toHaveBeenCalledTimes(1);

      if (resolveApi) {
        resolveApi({
          mustChangePassword: false,
          accessToken: 'concurrent-acc',
          refreshToken: 'concurrent-new-rt',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
      }

      const [res1, res2, res3] = await Promise.all([call1, call2, call3]);
      expect(res1).toBe('concurrent-acc');
      expect(res2).toBe('concurrent-acc');
      expect(res3).toBe('concurrent-acc');
    });

    it('should throw SessionDiscardedError if tombstone is present or session is revoked before refresh', async () => {
      tokenStorage.setTombstone('LOGOUT');
      await expect(service.refreshToken()).rejects.toThrow(SessionDiscardedError);

      tokenStorage.clearTombstone();
      tokenStorage.setRevoked(true);
      await expect(service.refreshToken()).rejects.toThrow(SessionDiscardedError);
    });

    it('should fail-closed if cookie verification fails upon refresh commit', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'test-rt');
      tokenStorage.setTokenVersion(1);

      apiMock.invoke.mockResolvedValue({
        mustChangePassword: false,
        accessToken: 'new-acc',
        refreshToken: 'corrupt-new-rt',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });

      vi.spyOn(tokenStorage, 'writeCookie').mockReturnValue();

      await expect(service.refreshToken()).rejects.toThrow(SessionDiscardedError);
      expect(service.sessionState()).toBe('anonymous');
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
    });
  });

  describe('Standardized 5-Step Logout Sequence (R10, T7)', () => {
    it('should execute Happy Path logout with exactly 1 HTTP request and snapshot credentials', async () => {
      apiMock.invoke.mockResolvedValueOnce({
        mustChangePassword: false,
        accessToken: 'valid-snapshot-access',
        refreshToken: 'valid-snapshot-refresh',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await service.login({ identifier: 'user1', password: 'pwd' });

      const currentEpoch = service.currentEpoch;
      apiMock.invoke.mockReset();
      apiMock.invoke.mockResolvedValue(undefined);
      const broadcastSpy = vi.spyOn(tabSync, 'broadcast');

      await service.logout();

      // Phase 1 verification: Local state cleared immediately, navigated to /auth/login
      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.currentRole()).toBeNull();
      expect(service.expiresAt()).toBeNull();
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login'], {
        info: EXPLICIT_LOGOUT_NAVIGATION,
      });

      // Phase 2 & 3 verification: Shared state updated, cookie deleted, epoch incremented
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
      expect(tokenStorage.hasTombstone()).toBe(true);
      expect(tokenStorage.getSharedEpoch()).toBe(currentEpoch + 1);

      // Broadcasts sent: LOGOUT_INTENT and LOGOUT_COMMITTED
      expect(broadcastSpy).toHaveBeenCalledWith({
        type: 'LOGOUT_INTENT',
        targetEpoch: currentEpoch,
      });
      expect(broadcastSpy).toHaveBeenCalledWith({
        type: 'LOGOUT_COMMITTED',
        newEpoch: currentEpoch + 1,
      });

      // Phase 4 verification: exactly 1 HTTP logout request with snapshot credentials and tokens
      expect(apiMock.invoke).toHaveBeenCalledTimes(1);
      const [calledFunction, calledArgs, calledContext] = apiMock.invoke.mock.calls[0];
      expect(calledFunction).toBe(authLogout);
      expect(calledArgs).toEqual({
        body: { refreshToken: 'valid-snapshot-refresh' },
      });
      expect(calledContext.get(IS_LOGOUT_REQUEST)).toBe(true);
      expect(calledContext.get(LOGOUT_CREDENTIAL_SNAPSHOT)).toEqual({
        accessToken: 'valid-snapshot-access',
        refreshToken: 'valid-snapshot-refresh',
      });
      expect(calledContext.get(SKIP_REFRESH)).toBe(true);
    });

    it('should emit 0 HTTP logout requests when epoch mismatches under lock (Ca C1 & Ca C2)', async () => {
      apiMock.invoke.mockResolvedValueOnce({
        mustChangePassword: false,
        accessToken: 'access-epoch-1',
        refreshToken: 'refresh-epoch-1',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await service.login({ identifier: 'user1', password: 'pwd' });
      apiMock.invoke.mockReset();

      // Another tab logs in and commits new session at next epoch
      tokenStorage.setSharedEpoch(service.currentEpoch + 1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'refresh-epoch-new-session');

      await service.logout();

      // Local state is cleared
      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login'], {
        info: EXPLICIT_LOGOUT_NAVIGATION,
      });

      // 0 HTTP requests emitted!
      expect(apiMock.invoke).not.toHaveBeenCalled();

      // Invariant check: New session cookie in tab B must NOT be deleted or touched!
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('refresh-epoch-new-session');
    });

    it('does not mark a logout from the refresh interceptor as user initiated', async () => {
      const originEpoch = service.currentEpoch;
      tokenStorage.setSharedEpoch(originEpoch);
      routerMock.navigate.mockClear();

      await service.logout(originEpoch);

      expect(routerMock.navigate).toHaveBeenCalledExactlyOnceWith(['/auth/login']);
    });

    it('should emit 0 HTTP logout requests when refresh token cookie is missing', async () => {
      tokenStorage.setAccessToken('access-without-cookie');
      // No cookie set

      await service.logout();

      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login'], {
        info: EXPLICIT_LOGOUT_NAVIGATION,
      });
      expect(apiMock.invoke).not.toHaveBeenCalled();
    });
  });

  describe('Broadcast Messages Handling (T8)', () => {
    it('should adopt token on REFRESH_SUCCESS if epoch matches', async () => {
      const externalChannel = new BroadcastChannel('hqscare_auth');
      externalChannel.postMessage({
        type: 'REFRESH_SUCCESS',
        accessToken: 'remote-acc',
        expiresAt: Date.now() + 50000,
        role: 'CooperativeRepresentative',
        epoch: service.currentEpoch,
        tokenVersion: 2,
      });

      await new Promise((r) => setTimeout(r, 20));
      externalChannel.close();

      expect(tokenStorage.accessToken()).toBe('remote-acc');
      expect(service.currentRole()).toBe('CooperativeRepresentative');
      expect(service.sessionState()).toBe('authenticated');
    });

    it('should handle LOGOUT_COMMITTED by clearing local state if newEpoch > currentEpoch', async () => {
      tokenStorage.setAccessToken('local-acc');

      const externalChannel = new BroadcastChannel('hqscare_auth');
      externalChannel.postMessage({
        type: 'LOGOUT_COMMITTED',
        newEpoch: service.currentEpoch + 1,
      });

      await new Promise((r) => setTimeout(r, 20));
      externalChannel.close();

      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.sessionState()).toBe('anonymous');
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('should ignore stale LOGOUT_COMMITTED if newEpoch <= currentEpoch', async () => {
      tokenStorage.setAccessToken('staying-acc');

      const externalChannel = new BroadcastChannel('hqscare_auth');
      externalChannel.postMessage({
        type: 'LOGOUT_COMMITTED',
        newEpoch: service.currentEpoch,
      });

      await new Promise((r) => setTimeout(r, 20));
      externalChannel.close();

      expect(tokenStorage.accessToken()).toBe('staying-acc');
    });

    it('should handle SESSION_TERMINATED by terminating session and navigating to /auth/login', async () => {
      tokenStorage.setAccessToken('acc-to-terminate');

      const externalChannel = new BroadcastChannel('hqscare_auth');
      externalChannel.postMessage({
        type: 'SESSION_TERMINATED',
        reason: 'COOKIE_VERIFY_FAILED',
        epoch: service.currentEpoch,
      });

      await new Promise((r) => setTimeout(r, 20));
      externalChannel.close();

      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.sessionState()).toBe('anonymous');
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('should expose sessionEpoch as a reactive signal matching currentEpoch getter', () => {
      expect(service.sessionEpoch()).toBe(service.currentEpoch);
      const trackedEpoch = computed(() => service.sessionEpoch());
      expect(trackedEpoch()).toBe(service.currentEpoch);
    });

    it('should reactively invalidate computed consumers on login even across authenticated sessions with the same role', async () => {
      const initialEpoch = service.currentEpoch;
      expect(service.sessionEpoch()).toBe(initialEpoch);

      // 1. Reactive consumer observing sessionEpoch
      let reactiveRunCount = 0;
      const trackedConsumer = computed(() => {
        reactiveRunCount++;
        return service.sessionEpoch();
      });
      expect(trackedConsumer()).toBe(initialEpoch);
      expect(reactiveRunCount).toBe(1);

      // 2. Consumer observing untracked currentEpoch getter (must NOT establish reactive dependency)
      let untrackedRunCount = 0;
      const untrackedGetterConsumer = computed(() => {
        untrackedRunCount++;
        return service.currentEpoch;
      });
      expect(untrackedGetterConsumer()).toBe(initialEpoch);
      expect(untrackedRunCount).toBe(1);

      // First login: transitions to authenticated with role 'OrchardOwner'
      apiMock.invoke.mockResolvedValueOnce({
        mustChangePassword: false,
        accessToken: 'new-acc-1',
        refreshToken: 'new-ref-1',
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        role: 'OrchardOwner',
      });

      await service.login({ identifier: 'test1', password: 'password' });

      const epochAfterFirstLogin = service.sessionEpoch();
      expect(epochAfterFirstLogin).toBeGreaterThan(initialEpoch);
      expect(service.currentEpoch).toBe(epochAfterFirstLogin);
      expect(service.sessionState()).toBe('authenticated');

      // The reactive consumer invalidates and updates to the new epoch
      expect(trackedConsumer()).toBe(epochAfterFirstLogin);
      expect(reactiveRunCount).toBe(2);

      // The untracked getter consumer did not establish a dependency:
      // Even when invoked, lazy computed does not recompute and retains cached initialEpoch!
      expect(untrackedGetterConsumer()).toBe(initialEpoch);
      expect(untrackedRunCount).toBe(1);

      // Second login: authenticated -> authenticated with the SAME role 'OrchardOwner'
      apiMock.invoke.mockResolvedValueOnce({
        mustChangePassword: false,
        accessToken: 'new-acc-2',
        refreshToken: 'new-ref-2',
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        role: 'OrchardOwner',
      });

      await service.login({ identifier: 'test2', password: 'password' });

      const epochAfterSecondLogin = service.sessionEpoch();
      expect(epochAfterSecondLogin).toBeGreaterThan(epochAfterFirstLogin);
      expect(service.currentEpoch).toBe(epochAfterSecondLogin);
      expect(service.sessionState()).toBe('authenticated');

      // Reactive consumer must observe epoch change even when role remains identical
      expect(trackedConsumer()).toBe(epochAfterSecondLogin);
      expect(reactiveRunCount).toBe(3);

      // Untracked getter consumer still retains cached initial value and never re-executed
      expect(untrackedGetterConsumer()).toBe(initialEpoch);
      expect(untrackedRunCount).toBe(1);
    });
  });

  describe('Worker Portal Route Isolation (Fix E)', () => {
    it('does not redirect to /auth/login when bootstrap refresh fails with 401 while window.location.pathname is /worker-portal', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'expired-owner-rt');
      tokenStorage.setTokenVersion(1);
      vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue(null);
      apiMock.invoke.mockRejectedValueOnce(
        new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }),
      );

      window.history.replaceState(null, '', '/worker-portal#token=abc');
      try {
        await service.bootstrap();

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(routerMock.navigate).not.toHaveBeenCalled();
      } finally {
        window.history.replaceState(null, '', '/');
      }
    });

    it('does not redirect to /auth/login when bootstrap refresh rejects with network error while window.location.pathname is /worker-portal', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'network-failing-rt');
      tokenStorage.setTokenVersion(1);
      vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue(null);
      apiMock.invoke.mockRejectedValueOnce(new Error('Network error'));

      window.history.replaceState(null, '', '/worker-portal#token=abc');
      try {
        await service.bootstrap();

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(routerMock.navigate).not.toHaveBeenCalled();
      } finally {
        window.history.replaceState(null, '', '/');
      }
    });

    it('does not redirect to /auth/login when bootstrap refresh fails and router.url is /worker-portal#token=abc', async () => {
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'expired-owner-rt');
      tokenStorage.setTokenVersion(1);
      vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue(null);
      apiMock.invoke.mockRejectedValue(new Error('Network error'));
      routerMock.url = '/worker-portal#token=abc';

      await service.bootstrap();

      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(routerMock.navigate).not.toHaveBeenCalled();
    });

    it('does not redirect to /auth/login on LOGOUT_COMMITTED broadcast while on /worker-portal', async () => {
      tokenStorage.setAccessToken('owner-acc-before-logout');
      const externalChannel = new BroadcastChannel('hqscare_auth');

      window.history.replaceState(null, '', '/worker-portal');
      try {
        externalChannel.postMessage({
          type: 'LOGOUT_COMMITTED',
          newEpoch: service.currentEpoch + 1,
        });

        await new Promise((r) => setTimeout(r, 20));

        expect(tokenStorage.accessToken()).toBeNull();
        expect(service.sessionState()).toBe('anonymous');
        expect(routerMock.navigate).not.toHaveBeenCalled();
      } finally {
        externalChannel.close();
        window.history.replaceState(null, '', '/');
      }
    });

    it('does not redirect to /auth/login on SESSION_TERMINATED broadcast while on /worker-portal', async () => {
      tokenStorage.setAccessToken('owner-acc-before-terminate');
      const externalChannel = new BroadcastChannel('hqscare_auth');

      window.history.replaceState(null, '', '/worker-portal');
      try {
        externalChannel.postMessage({
          type: 'SESSION_TERMINATED',
          reason: 'COOKIE_VERIFY_FAILED',
          epoch: service.currentEpoch,
        });

        await new Promise((r) => setTimeout(r, 20));

        expect(tokenStorage.accessToken()).toBeNull();
        expect(service.sessionState()).toBe('anonymous');
        expect(routerMock.navigate).not.toHaveBeenCalled();
      } finally {
        externalChannel.close();
        window.history.replaceState(null, '', '/');
      }
    });
  });
});

describe('Login generated HTTP body contract', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
      ],
    }),
  );
  afterEach(() => TestBed.inject(HttpTestingController).verify());
  it.each(['member', 'member@example.test'])(
    'serializes only identifier and password for %s',
    async (identifier) => {
      const api = TestBed.inject(Api),
        http = TestBed.inject(HttpTestingController);
      const pending = api.invoke(authLogin, {
        body: { identifier, password: ' example password ' },
      });
      const request = http.expectOne('/api/auth/login');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ identifier, password: ' example password ' });
      expect(Object.keys(request.request.body).sort()).toEqual(['identifier', 'password']);
      request.flush({
        accessToken: 'fake-access',
        refreshToken: 'fake-refresh',
        expiresAt: '2026-12-01T00:00:00Z',
        role: 'OrchardOwner',
        mustChangePassword: false,
      });
      expect((await pending).mustChangePassword).toBe(false);
    },
  );
});
