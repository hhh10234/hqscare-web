import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideApiConfiguration } from '@api/api-configuration';
import { AuthService } from '@core/auth/auth.service';
import { TabSyncService } from '@core/auth/tab-sync.service';
import { AuthBroadcastMessage, TokenAnswerMessage } from '@core/auth/models/tab-sync.model';
import {
  AttemptCancelledError,
  SessionDiscardedError,
  WaiterTimeoutError,
} from '@core/auth/utils/auth-errors.util';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { REFRESH_COOKIE_NAME } from '@core/auth/constants/auth-storage.constants';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import {
  ORIGIN_SESSION_EPOCH,
  RESET_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { errorInterceptor } from '@core/http/error.interceptor';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { refreshInterceptor } from '@core/http/refresh.interceptor';
import { environment } from '@env/environment';
import { LanguageService } from '@core/i18n/language.service';
import { SettlementState } from '@core/i18n/models/language.model';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateLoader,
  TranslateService,
  TranslationObject,
} from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { Observable, of, Subject, throwError } from 'rxjs';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}
interface PathModule {
  resolve: (...paths: string[]) => string;
}
interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}
declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');
const viContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/vi.json'), 'utf-8');
const REGRESSION_TRANSLATIONS: TranslationObject = JSON.parse(viContent);
const api = environment.apiBaseUrl;

class EmptyTranslationLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    void lang;
    return of(REGRESSION_TRANSLATIONS);
  }
}

const settle = (ms = 20): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function clearCookies(): void {
  document.cookie.split(';').forEach((c) => {
    const eqPos = c.indexOf('=');
    const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
    document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
  });
}

describe('Auth Regression Suite (NAV-P1 through NAV-P14 & Approved Protocol Verifications)', () => {
  let service: AuthService;
  let tokenStorage: TokenStorageService;
  let tabSync: TabSyncService;
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let routerMock: { navigate: ReturnType<typeof vi.fn> };
  let messageMock: { add: ReturnType<typeof vi.fn<(msg?: unknown) => void>> };
  const held = new Set<string>();
  const waiters = new Map<string, Set<() => void>>();
  const originalLocks = typeof navigator !== 'undefined' ? navigator.locks : undefined;

  const notifyWaiters = (name: string): void => {
    const set = waiters.get(name);
    if (set) {
      Array.from(set).forEach((fn) => fn());
    }
  };

  function establish(
    epoch: number,
    accessToken: string,
    refreshToken: string,
    ttlMs = 600_000,
  ): void {
    tokenStorage.setSharedEpoch(epoch);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, refreshToken);
    tokenStorage.setAccessToken(accessToken);
    service['_currentEpoch'] = epoch;
    service['_expiresAt'].set(Date.now() + ttlMs);
    service['_currentRole'].set('OrchardOwner');
    service['_sessionState'].set('authenticated');
  }

  beforeEach(() => {
    localStorage.clear();
    clearCookies();
    held.clear();
    waiters.clear();
    vi.stubGlobal('BroadcastChannel', undefined);

    const request = vi.fn(async (name: string, ...args: unknown[]): Promise<unknown> => {
      const options = args.find(
        (arg): arg is { signal?: AbortSignal } => typeof arg === 'object' && arg !== null,
      );
      const callback = args.find((arg): arg is () => unknown => typeof arg === 'function');
      if (!callback) {
        return undefined;
      }
      if (options?.signal?.aborted) {
        throw new DOMException('The request was aborted', 'AbortError');
      }

      while (held.has(name)) {
        await new Promise<void>((resolve, reject) => {
          let set = waiters.get(name);
          if (!set) {
            set = new Set();
            waiters.set(name, set);
          }
          const activeSet = set;
          const cleanup = () => {
            activeSet.delete(onRelease);
            options?.signal?.removeEventListener('abort', onAbort);
          };
          const onAbort = () => {
            cleanup();
            reject(new DOMException('The request was aborted', 'AbortError'));
          };
          const onRelease = () => {
            if (!held.has(name)) {
              cleanup();
              resolve();
            }
          };
          activeSet.add(onRelease);

          if (options?.signal?.aborted) {
            cleanup();
            reject(new DOMException('The request was aborted', 'AbortError'));
            return;
          }
          options?.signal?.addEventListener('abort', onAbort);
        });
      }

      held.add(name);
      try {
        return await callback();
      } finally {
        held.delete(name);
        notifyWaiters(name);
      }
    });

    Object.defineProperty(navigator, 'locks', {
      value: { request },
      configurable: true,
      writable: true,
    });

    routerMock = { navigate: vi.fn().mockResolvedValue(true) };
    messageMock = { add: vi.fn<(msg?: unknown) => void>() };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
        ),
        provideHttpClientTesting(),
        provideApiConfiguration(api),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
          loader: { provide: TranslateLoader, useClass: EmptyTranslationLoader },
        }),
        { provide: Router, useValue: routerMock },
        { provide: MessageService, useValue: messageMock },
      ],
    });

    service = TestBed.inject(AuthService);
    tokenStorage = TestBed.inject(TokenStorageService);
    tabSync = TestBed.inject(TabSyncService);
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', REGRESSION_TRANSLATIONS);
    translate.use('vi');
    TestBed.inject(LanguageService).init();
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.match(() => true);
    service.ngOnDestroy();
    tabSync.ngOnDestroy?.();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    clearCookies();

    if (originalLocks !== undefined) {
      Object.defineProperty(navigator, 'locks', {
        value: originalLocks,
        configurable: true,
        writable: true,
      });
    }
    TestBed.resetTestingModule();
  });

  it('NAV-P0 (control): happy-path logout sends exactly one POST with the snapshot pair', async () => {
    establish(1, 'AT1', 'RT1');
    const done = service.logout();
    await settle();
    const req = httpTesting.expectOne(`${api}/api/auth/logout`);
    expect(req.request.body).toEqual({ refreshToken: 'RT1' });
    expect(req.request.headers.get('Authorization')).toBe('Bearer AT1');
    req.flush('');
    await done;
    expect(tokenStorage.getSharedEpoch()).toBe(2);
  });

  it('NAV-P10 (control): 401 on an expired access token refreshes once and replays with the new token', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    let body: unknown = null;
    http
      .get(`${api}/api/account/me`)
      .subscribe({ next: (r) => (body = r), error: () => undefined });
    httpTesting
      .expectOne(`${api}/api/account/me`)
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();
    const refresh = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    expect(refresh.request.body).toEqual({ refreshToken: 'RT1' });
    refresh.flush({
      mustChangePassword: false,
      accessToken: 'AT2',
      refreshToken: 'RT2',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();
    const replay = httpTesting.expectOne(`${api}/api/account/me`);
    expect(replay.request.headers.get('Authorization')).toBe('Bearer AT2');
    replay.flush({ ok: true });
    expect(body).toEqual({ ok: true });
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
  });

  it('NAV-P1: 401 on an unexpired access token performs one real refresh before the replay', async () => {
    establish(1, 'AT1', 'RT1');
    let body: unknown = null;
    http
      .get(`${api}/api/account/me`)
      .subscribe({ next: (r) => (body = r), error: () => undefined });
    httpTesting
      .expectOne(`${api}/api/account/me`)
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();

    const refreshMatches = httpTesting.match(`${api}/api/auth/refresh-token`);
    expect(refreshMatches).toHaveLength(1);
    const refresh = refreshMatches[0];
    expect(refresh.request.body).toEqual({ refreshToken: 'RT1' });
    refresh.flush({
      mustChangePassword: false,
      accessToken: 'AT2',
      refreshToken: 'RT2',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();

    const replay = httpTesting.expectOne(`${api}/api/account/me`);
    expect(replay.request.headers.get('Authorization')).toBe('Bearer AT2');
    replay.flush({ ok: true });
    await settle();

    expect(body).toEqual({ ok: true });
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
    expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
  });

  it('NAV-P2: remote logout failure leaves the local session cleared and shows one safe translated warning', async () => {
    establish(1, 'AT1', 'RT1');
    const done = service.logout();
    await settle();

    const request = httpTesting.expectOne(`${api}/api/auth/logout`);
    expect(service.sessionState()).toBe('anonymous');
    expect(tokenStorage.accessToken()).toBeNull();
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
    expect(tokenStorage.getSharedEpoch()).toBe(2);

    request.flush(
      {
        errorCode: 'Common.UnexpectedError',
        traceId: 'logout-trace-sentinel',
        title: 'Raw logout title sentinel',
        detail: 'Raw logout detail sentinel',
        status: 500,
      },
      { status: 500, statusText: 'Server Error' },
    );
    await done;

    expect(messageMock.add.mock.calls).toStrictEqual([
      [
        {
          severity: 'warn',
          summary: 'Lỗi đăng xuất',
          detail: 'Đăng xuất máy chủ thất bại. Phiên cục bộ đã được xóa.',
        },
      ],
    ]);
    expect(service.sessionState()).toBe('anonymous');
    expect(tokenStorage.accessToken()).toBeNull();
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
    expect(tokenStorage.getSharedEpoch()).toBe(2);
  });

  it('NAV-P3: login 403 User.AccountLockedTemporarily keeps the user on the login form', async () => {
    tokenStorage.setSharedEpoch(1);
    const attempt = service
      .login({ identifier: 'user@example.test', password: 'secret-not-real' })
      .catch(() => undefined);
    await settle();
    httpTesting
      .expectOne(`${api}/api/auth/login`)
      .flush(
        { errorCode: 'User.AccountLockedTemporarily', status: 403 },
        { status: 403, statusText: 'Forbidden' },
      );
    await attempt;
    expect(routerMock.navigate).not.toHaveBeenCalledWith(['/403']);
  });

  it('NAV-P4: a non-API 403 (i18n asset) is not handled by the auth/error layer', async () => {
    http.get('/i18n/vi.json').subscribe({ error: () => undefined });
    httpTesting.expectOne('/i18n/vi.json').flush({}, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(routerMock.navigate).not.toHaveBeenCalled();
  });

  it('NAV-P5: a logged-out tab is not revived by a late REFRESH_SUCCESS of its old epoch', async () => {
    establish(1, 'AT1', 'RT1');
    const done = service.logout();
    await settle();
    httpTesting.expectOne(`${api}/api/auth/logout`).flush('');
    await done;
    tabSync['handleBroadcastMessage']({
      type: 'REFRESH_SUCCESS',
      accessToken: 'AT-late',
      expiresAt: Date.now() + 600_000,
      role: 'OrchardOwner',
      epoch: 1,
      tokenVersion: 2,
    });
    expect({ state: service.sessionState(), token: tokenStorage.accessToken() }).toEqual({
      state: 'anonymous',
      token: null,
    });
  });

  it('NAV-P6: LOGIN_SUCCESS of another account drops the previous account token', async () => {
    establish(1, 'AT-A', 'RT-A');
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT-B');
    tabSync['handleBroadcastMessage']({ type: 'LOGIN_SUCCESS', epoch: 2 });
    await settle(400);
    const refreshCalls = httpTesting.match(`${api}/api/auth/refresh-token`).length;
    expect(
      tokenStorage.accessToken(),
      `state=${service.sessionState()} refreshCalls=${refreshCalls}`,
    ).not.toBe('AT-A');
  });

  it('NAV-P7: a tab holding an older-session token does not answer TOKEN_QUERY for a newer epoch', () => {
    establish(1, 'AT-A', 'RT-A');
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT-B');
    const sent: AuthBroadcastMessage[] = [];
    vi.spyOn(tabSync, 'broadcast').mockImplementation((message: AuthBroadcastMessage) => {
      sent.push(message);
    });
    tabSync['handleBroadcastMessage']({
      type: 'TOKEN_QUERY',
      queryId: 'q-tab-c',
      epoch: 2,
      tokenVersion: 1,
      timestamp: Date.now(),
    });
    const leaked = sent.filter((m) => m.type === 'TOKEN_ANSWER' && m.accessToken === 'AT-A');
    expect(leaked).toHaveLength(0);
  });

  it('NAV-P8: refresh 401 Auth.RefreshTokenReused broadcasts SESSION_TERMINATED and toasts security warning', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const sent: AuthBroadcastMessage[] = [];
    vi.spyOn(tabSync, 'broadcast').mockImplementation((message: AuthBroadcastMessage) => {
      sent.push(message);
    });
    const attempt = service.refreshToken().catch(() => undefined);
    await settle();
    httpTesting
      .expectOne(`${api}/api/auth/refresh-token`)
      .flush(
        { errorCode: 'Auth.RefreshTokenReused', status: 401 },
        { status: 401, statusText: 'Unauthorized' },
      );
    await attempt;
    expect(sent).toContainEqual({
      type: 'SESSION_TERMINATED',
      reason: 'Auth.RefreshTokenReused',
      epoch: 2,
    });
    expect(tokenStorage.getTombstone()).toBe('TOKEN_REUSED');
    expect(tokenStorage.isRevoked()).toBe(true);
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        sticky: true,
      }),
    );
  });

  it('NAV-P9 (Case A): refresh 409 adopts token when REFRESH_SUCCESS arrives within 5s', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const refreshPromise = service.refreshToken();
    await settle();
    httpTesting
      .expectOne(`${api}/api/auth/refresh-token`)
      .flush(
        { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );
    await settle(50);

    // Winning tab broadcasts REFRESH_SUCCESS
    tabSync['handleBroadcastMessage']({
      type: 'REFRESH_SUCCESS',
      epoch: 1,
      tokenVersion: 2,
      accessToken: 'AT-winner',
      expiresAt: Date.now() + 600_000,
      role: 'OrchardOwner',
    });

    const token = await refreshPromise;
    expect(token).toBe('AT-winner');
    expect(tokenStorage.accessToken()).toBe('AT-winner');
    expect(service.sessionState()).toBe('authenticated');
    expect(tokenStorage.getTombstone()).toBeNull();
  });

  it('NAV-P12: missing token_version with an in-flight marker is treated as indeterminate (no refresh sent)', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    tokenStorage.clearTokenVersion();
    tokenStorage.setInflightMarker({
      holderId: 'tab-crashed',
      refreshingTokenVersion: 3,
      epoch: 1,
    });
    void service.refreshToken().catch(() => undefined);
    await settle();
    expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
  });

  it('NAV-P14: initializer + guard bootstrap together still adopt a TOKEN_ANSWER without an HTTP refresh', async () => {
    tokenStorage.setSharedEpoch(1);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');
    vi.spyOn(tabSync, 'broadcast').mockImplementation((message: AuthBroadcastMessage) => {
      if (message.type === 'TOKEN_QUERY') {
        const answer = {
          type: 'TOKEN_ANSWER' as const,
          queryId: message.queryId,
          epoch: 1,
          tokenVersion: 1,
          accessToken: 'AT-from-other-tab',
          expiresAt: Date.now() + 600_000,
          role: 'OrchardOwner',
        };
        setTimeout(() => tabSync['handleBroadcastMessage'](answer), 10);
      }
    });
    void service.bootstrap(); // provideAppInitializer
    void service.bootstrap(); // guestGuard/authGuard while state is 'checking'
    await settle(50);
    const refreshCalls = httpTesting.match(`${api}/api/auth/refresh-token`).length;
    expect(refreshCalls, `state=${service.sessionState()}`).toBe(0);
  });

  it('NAV-P13: crash-recovery fail-closed writes shared state only while holding hqscare_shared_state_lock', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    tokenStorage.setInflightMarker({
      holderId: 'tab-crashed',
      refreshingTokenVersion: 1,
      epoch: 1,
    });
    const heldAtWrite: boolean[] = [];
    const original = tokenStorage.setTombstone.bind(tokenStorage);
    vi.spyOn(tokenStorage, 'setTombstone').mockImplementation((reason?: string) => {
      heldAtWrite.push(held.has('hqscare_shared_state_lock'));
      original(reason);
    });
    await service.refreshToken().catch(() => undefined);
    expect(heldAtWrite.length).toBeGreaterThan(0);
    expect(heldAtWrite).toEqual(heldAtWrite.map(() => true));
  });

  it('NAV-OFFLINE: aborts refresh immediately without calling API when navigator.onLine is false', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    vi.stubGlobal('navigator', { ...navigator, onLine: false });

    await expect(service.refreshToken('AT1')).rejects.toThrow();
    expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
  });

  it('MUTANT-M4: 401 on already-replayed request halts replay and logs out', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    let errorReceived: unknown = null;
    http.get(`${api}/api/account/me`).subscribe({ error: (err) => (errorReceived = err) });

    // Initial 401
    httpTesting
      .expectOne(`${api}/api/account/me`)
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();

    // Refresh succeeds
    const refresh = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    refresh.flush({
      mustChangePassword: false,
      accessToken: 'AT2',
      refreshToken: 'RT2',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();

    // Replay receives another 401
    const replay = httpTesting.expectOne(`${api}/api/account/me`);
    replay.flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();

    // Must NOT send another refresh or replay; logs out
    expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
    expect(errorReceived).toBeTruthy();
  });

  it('NAV-N1: refresh aborts commit when tombstone or revoked_epoch is set during flight in the same epoch', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    let error: unknown = null;
    service.refreshToken().catch((e) => (error = e));
    await settle();
    const refresh = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

    // Tab B logs out / revokes during Tab A's network flight in the same epoch:
    tokenStorage.setTombstone('LOGOUT');
    tokenStorage.setRevokedEpoch(1);

    refresh.flush({
      mustChangePassword: false,
      accessToken: 'AT2',
      refreshToken: 'RT2',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();

    expect(error).toBeInstanceOf(SessionDiscardedError);
    expect(tokenStorage.accessToken()).not.toBe('AT2');
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).not.toBe('RT2');
  });

  it('R7-B: refresh 409 fails closed after 5s timeout when no winner arrives', async () => {
    vi.useFakeTimers();
    establish(1, 'AT1', 'RT1', -1000);
    const attempt = service.refreshToken().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(50);
    httpTesting
      .expectOne(`${api}/api/auth/refresh-token`)
      .flush(
        { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );
    // Advance past 5000ms wait
    await vi.advanceTimersByTimeAsync(5100);
    await attempt;

    expect(tokenStorage.getTombstone()).toBe('CONCURRENCY_TIMEOUT');
    expect(service.sessionState()).toBe('anonymous');
    expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
    vi.useRealTimers();
  });

  it('P15: successful logout (200 OK) displays zero toasts and clears session', async () => {
    establish(1, 'AT1', 'RT1');
    const done = service.logout();
    await settle();
    const req = httpTesting.expectOne(`${api}/api/auth/logout`);
    req.flush('');
    await done;
    expect(messageMock.add).not.toHaveBeenCalled();
    expect(service.sessionState()).toBe('anonymous');
    expect(tokenStorage.accessToken()).toBeNull();
    expect(tokenStorage.getSharedEpoch()).toBe(2);
  });

  it('P16 / MUTANT-N9: refresh 429 displays exactly one toast and retains valid session', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const attempt = service.refreshToken().catch(() => undefined);
    await settle();
    httpTesting
      .expectOne(`${api}/api/auth/refresh-token`)
      .flush(
        { errorCode: 'Common.TooManyRequests', status: 429 },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '30' } },
      );
    await attempt;
    // Exactly 1 toast (not duplicated between authService and errorInterceptor)
    expect(messageMock.add).toHaveBeenCalledTimes(1);
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
      }),
    );
    // Preserves session: does not clear cookie, does not set tombstone, does not revoke
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT1');
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
  });

  it('P19: proactive refresh within 60s of expiration sends an HTTP request instead of reusing cached token', async () => {
    establish(1, 'AT1', 'RT1', 50_000); // 50s left (< 60s proactive window, but > 5s skew)
    const refreshPromise = service.refreshToken(null, true);
    await settle();
    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    expect(req.request.body).toEqual({ refreshToken: 'RT1' });
    req.flush({
      mustChangePassword: false,
      accessToken: 'AT2',
      refreshToken: 'RT2',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      role: 'OrchardOwner',
    });
    const newToken = await refreshPromise;
    expect(newToken).toBe('AT2');
    expect(tokenStorage.accessToken()).toBe('AT2');
  });

  it('MUTANT-N7: REFRESH_SUCCESS is ignored when epoch has tombstone or is revoked', () => {
    tokenStorage.setSharedEpoch(1);
    tokenStorage.setTokenVersion(1);
    tokenStorage.setTombstone('LOGOUT');
    tokenStorage.setRevokedEpoch(1);
    service['_currentEpoch'] = 1;
    service['_sessionState'].set('checking');
    tokenStorage.clearAccessToken();

    tabSync['handleBroadcastMessage']({
      type: 'REFRESH_SUCCESS',
      epoch: 1,
      tokenVersion: 2,
      accessToken: 'AT-mutant',
      expiresAt: Date.now() + 600_000,
      role: 'OrchardOwner',
    });

    expect(service.sessionState()).not.toBe('authenticated');
    expect(tokenStorage.accessToken()).toBeNull();
  });

  it('R5: inflight marker write error aborts refresh immediately without calling API', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    vi.spyOn(tokenStorage, 'setInflightMarker').mockImplementation(() => {
      throw new Error('Storage write failed');
    });

    await expect(service.refreshToken()).rejects.toThrow();
    expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
  });

  it('NAV-RECOVERY-STALE-MARKER: stale inflight marker from older epoch is cleaned up during recovery without fail-closed', async () => {
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.setInflightMarker({
      holderId: 'crashed-tab',
      refreshingTokenVersion: 1,
      epoch: 1, // older epoch
    });

    const recovery = await tabSync.recoverFromCrash(1);
    expect(recovery.status).toBe('CLEAN');
    expect(tokenStorage.getInflightMarker()).toBeNull();
    expect(tokenStorage.getTombstone()).toBeNull();
  });

  it('R16: bootstrap TOKEN_QUERY times out after 300ms and falls back to HTTP refresh', async () => {
    vi.useFakeTimers();
    try {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');

      const bootstrapDone = service.bootstrap();
      await vi.advanceTimersByTimeAsync(350); // wait past 300ms query timeout
      const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(req.request.body).toEqual({ refreshToken: 'RT1' });
      req.flush({
        mustChangePassword: false,
        accessToken: 'AT2',
        refreshToken: 'RT2',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await vi.advanceTimersByTimeAsync(10);
      await bootstrapDone;
      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.accessToken()).toBe('AT2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('BOOTSTRAP-WAITER-TIMEOUT: bootstrap encountering WaiterTimeoutError via Web Lock timeout notifies user and transitions to anonymous without wiping owner session', async () => {
    vi.useFakeTimers();
    try {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');

      held.add('hqscare_refresh_flight_lock');

      const bootstrapPromise = service.bootstrap();
      await vi.advanceTimersByTimeAsync(350);
      await vi.advanceTimersByTimeAsync(5100);
      await bootstrapPromise;

      expect(service.sessionState()).toBe('anonymous');
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
      expect(messageMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warn',
        }),
      );
      // Owner tab shared state is NOT wiped with tombstone
      expect(tokenStorage.getTombstone()).toBeNull();
      expect(tokenStorage.isRevoked()).toBe(false);
    } finally {
      held.delete('hqscare_refresh_flight_lock');
      vi.useRealTimers();
    }
  });

  it('API 403 displays translated error toast and does NOT navigate to /403', async () => {
    establish(1, 'AT1', 'RT1');
    http.get(`${api}/api/account/me`).subscribe({ error: () => undefined });
    await settle();
    const req = httpTesting.expectOne(`${api}/api/account/me`);
    req.flush(
      { errorCode: 'Auth.Forbidden', status: 403, traceId: 'trace-403-abc' },
      { status: 403, statusText: 'Forbidden' },
    );
    await settle();
    expect(routerMock.navigate).not.toHaveBeenCalledWith(['/403']);
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: expect.stringMatching(/^(?!.*trace-403-abc).+$/),
      }),
    );
  });

  it('Login 429 triggers global toast in errorInterceptor and rejects with HandledHttpError', async () => {
    tokenStorage.setSharedEpoch(1);
    let caughtErr: unknown = null;
    const attempt = service
      .login({ identifier: 'user@example.test', password: 'secret-password' })
      .catch((err: unknown) => {
        caughtErr = err;
      });
    await settle();
    httpTesting
      .expectOne(`${api}/api/auth/login`)
      .flush(
        { errorCode: 'Common.TooManyRequests', status: 429 },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '60' } },
      );
    await attempt;
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Quá nhiều yêu cầu',
      }),
    );
    expect(caughtErr).toBeInstanceOf(HandledHttpError);
    if (caughtErr instanceof HandledHttpError) {
      expect(caughtErr.retryAfter).toBe(60);
    }
  });

  it('N10: proactive refresh timer fires and triggers HTTP refresh using refreshToken(null, true) even when access token is not expired in memory', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', 70_000);
      service['scheduleProactiveRefresh'](Date.now() + 70_000);
      expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);

      // Advance by 10_000ms to trigger proactive timer (delay = 70s - 60s = 10s)
      vi.advanceTimersByTime(10_000);
    } finally {
      vi.useRealTimers();
    }

    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    expect(req.request.body).toEqual({ refreshToken: 'RT1' });
    req.flush({
      mustChangePassword: false,
      accessToken: 'AT2',
      refreshToken: 'RT2',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();
    expect(tokenStorage.accessToken()).toBe('AT2');
  });

  it('N11: refresh timeout or network error on older epoch E1 does NOT wipe memory or write tombstone to newer epoch E2', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const oldRefreshPromise = service.refreshToken();
    await settle();
    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

    // While request is pending, new login occurs on Epoch 2
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;
    service['_sessionState'].set('authenticated');

    // Network error arrives for older epoch 1
    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    await expect(oldRefreshPromise).rejects.toThrow();

    // Verify Epoch 2 was NOT wiped or revoked
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
    expect(tokenStorage.accessToken()).toBe('AT2');
    expect(service.sessionState()).toBe('authenticated');
  });

  it('R23-B: Stale Finalizer Phase 3 protection: when targetSessionEpoch !== latestSharedEpoch, Phase 3 exits cleanly without overwriting tombstone or advancing epoch (kills N12)', async () => {
    establish(1, 'AT1', 'RT1');
    tokenStorage.setSharedEpoch(1);

    let phaseCount = 0;
    const realLock = tabSync.acquireSharedStateLock.bind(tabSync);
    vi.spyOn(tabSync, 'acquireSharedStateLock').mockImplementation(async (cb) => {
      phaseCount++;
      if (phaseCount === 2) {
        // Between Phase 2 and Phase 3: Tab A commits login on Epoch 2
        tokenStorage.setSharedEpoch(2);
        tokenStorage.clearTombstone();
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
      }
      return await realLock(cb);
    });

    const logoutDone = service.logout(1);
    await settle();
    const logoutReq = httpTesting.expectOne(`${api}/api/auth/logout`);
    logoutReq.flush('');
    await logoutDone;

    // Assert Phase 3 did NOT overwrite Epoch 2 with tombstone or new epoch
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
  });

  it('R23-D: refresh E1 receiving 401 InvalidRefreshToken after E2 login does NOT wipe E2 memory or write tombstone (Q1)', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const refreshPromise = service.refreshToken();
    await settle();
    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

    // Tab 2 commits login to Epoch 2
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;
    service['_currentRole'].set('CooperativeRepresentative');
    service['_expiresAt'].set(Date.now() + 600_000);
    service['_sessionState'].set('authenticated');

    // E1 refresh returns 401 Auth.InvalidRefreshToken
    req.flush(
      { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();

    // Verify Epoch 2 state is intact
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
    expect(tokenStorage.accessToken()).toBe('AT2');
    expect(service.currentRole()).toBe('CooperativeRepresentative');
    expect(service.sessionState()).toBe('authenticated');
  });

  it('CRASH-INDETERMINATE-RECOVERY: recovery crash between steps 1-3 preserves tombstone so reload does not authenticate uncommitted state', async () => {
    tokenStorage.setSharedEpoch(1);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'uncommitted-RT');
    tokenStorage.setInflightMarker({
      holderId: 'crashed-tab',
      refreshingTokenVersion: 1,
      epoch: 1,
    });

    const recovery = await tabSync.recoverFromCrash(1);
    expect(recovery.status).toBe('FAIL_CLOSED');
    expect(tokenStorage.getTombstone()).toBe('CRASH_INDETERMINATE');
    expect(tokenStorage.isRevoked()).toBe(true);

    // Subsequent reload/bootstrap fails closed immediately due to tombstone
    await service.bootstrap();
    expect(service.sessionState()).toBe('anonymous');
    expect(tokenStorage.accessToken()).toBeNull();
    expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
  });

  it('Q2 (R17): delayed replay 401 from E1 after E2 login throws SessionDiscardedError and does NOT call logout on E2', async () => {
    establish(1, 'AT1', 'RT1', 60_000);
    const logoutSpy = vi.spyOn(service, 'logout');

    let errReceived: unknown = null;
    http.get(`${api}/api/account/me`).subscribe({
      error: (e) => {
        errReceived = e;
      },
    });
    await settle();

    // Initial 401 on protected request (Epoch 1)
    const req1 = httpTesting.expectOne(`${api}/api/account/me`);
    req1.flush(
      { errorCode: 'Auth.Unauthorized', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );
    await settle();

    // Refresh interceptor starts refresh for Epoch 1
    const refreshReq = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

    // Tab 2 logs in to Epoch 2 while refresh is running
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;

    // Refresh completes, but pre-replay check catches epoch change
    refreshReq.flush({
      mustChangePassword: false,
      accessToken: 'AT1_NEW',
      refreshToken: 'RT1_NEW',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();

    expect(errReceived).toBeInstanceOf(SessionDiscardedError);
    // Logout was NOT called on E2
    expect(logoutSpy).not.toHaveBeenCalled();
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.accessToken()).toBe('AT2');
  });

  it('Q9: single-flight refresh is scoped per epoch; re-bootstrap on E2 does not join in-flight refresh from E1', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    // E1 refresh starts
    const e1Promise = service.refreshToken();
    await settle();
    const req1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    expect(req1.request.body).toEqual({ refreshToken: 'RT1' });

    // Login on E2 occurs
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    service['_currentEpoch'] = 2;

    // E2 calls refreshToken: it must NOT return e1Promise
    const e2Promise = service.refreshToken();
    await settle();

    // E1 finishes with error
    req1.flush(
      { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );
    await expect(e1Promise).rejects.toThrow();

    // E2 request is sent independently once flight lock is available
    const req2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    expect(req2.request.body).toEqual({ refreshToken: 'RT2' });
    req2.flush({
      mustChangePassword: false,
      accessToken: 'AT2_NEW',
      refreshToken: 'RT2_NEW',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      role: 'OrchardOwner',
    });

    const e2Token = await e2Promise;
    expect(e2Token).toBe('AT2_NEW');
  });

  it('Q4: 409 waiter rejects broadcast REFRESH_SUCCESS with expired token and waits for valid token', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    tokenStorage.setTokenVersion(1);

    const refreshPromise = service.refreshToken();
    await settle();
    const req1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

    // Backend returns 409 ConcurrencyConflict
    req1.flush(
      { errorCode: 'Common.ConcurrencyConflict', status: 409 },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();

    // Another tab broadcasts an expired REFRESH_SUCCESS
    tabSync['handleBroadcastMessage']({
      type: 'REFRESH_SUCCESS',
      epoch: 1,
      tokenVersion: 2,
      accessToken: 'EXPIRED_TOKEN',
      expiresAt: Date.now() - 1000, // already expired!
      role: 'OrchardOwner',
    });
    await settle();

    // Now another tab broadcasts a valid REFRESH_SUCCESS
    tabSync['handleBroadcastMessage']({
      type: 'REFRESH_SUCCESS',
      epoch: 1,
      tokenVersion: 2,
      accessToken: 'VALID_TOKEN',
      expiresAt: Date.now() + 600_000,
      role: 'OrchardOwner',
    });

    const resultToken = await refreshPromise;
    expect(resultToken).toBe('VALID_TOKEN');
  });

  it('Q3 (T5/R11): protected HTTP request encountering WaiterTimeoutError via Web Lock emits a single warning toast without wiping owner tab session or marker', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);
      tokenStorage.setInflightMarker({
        holderId: 'owner-tab',
        refreshingTokenVersion: 1,
        epoch: 1,
      });

      held.add('hqscare_refresh_flight_lock');

      let errReceived: unknown = null;
      http.get(`${api}/api/account/me`).subscribe({
        error: (e) => {
          errReceived = e;
        },
      });

      // First request gives 401
      const req = httpTesting.expectOne(`${api}/api/account/me`);
      req.flush(
        { errorCode: 'Auth.Unauthorized', status: 401 },
        { status: 401, statusText: 'Unauthorized' },
      );

      // Advance timers to trigger waiter timeout on Web Lock
      await vi.advanceTimersByTimeAsync(5100);

      expect(errReceived).toBeInstanceOf(WaiterTimeoutError);
      expect(messageMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warn',
          detail: expect.stringContaining(
            'Quá trình đồng bộ phiên giữa các tab đã hết thời gian chờ',
          ),
        }),
      );
      // Owner session & marker are preserved
      expect(tokenStorage.getInflightMarker()).not.toBeNull();
      expect(tokenStorage.getTombstone()).toBeNull();
    } finally {
      held.delete('hqscare_refresh_flight_lock');
      vi.useRealTimers();
    }
  });

  it('Q5: protected endpoint failures (500, 404, status 0) show safe error toasts', async () => {
    establish(1, 'AT1', 'RT1');

    // 1. HTTP 500
    http.get(`${api}/api/account/profile`).subscribe({ error: () => undefined });
    await settle();
    const req500 = httpTesting.expectOne(`${api}/api/account/profile`);
    req500.flush(
      { errorCode: 'Common.UnexpectedError', status: 500, traceId: 'trace-500-abc' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    await settle();
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: expect.stringMatching(/^(?!.*trace-500-abc).+$/),
      }),
    );

    messageMock.add.mockClear();

    // 2. HTTP 404
    http.get(`${api}/api/account/unknown`).subscribe({ error: () => undefined });
    await settle();
    const req404 = httpTesting.expectOne(`${api}/api/account/unknown`);
    req404.flush(
      { errorCode: 'Common.EndpointNotFound', status: 404, traceId: 'trace-404-xyz' },
      { status: 404, statusText: 'Not Found' },
    );
    await settle();
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: expect.stringMatching(/^(?!.*trace-404-xyz).+$/),
      }),
    );

    messageMock.add.mockClear();

    // 3. Status 0 (network error)
    http.get(`${api}/api/account/network-fail`).subscribe({ error: () => undefined });
    await settle();
    const req0 = httpTesting.expectOne(`${api}/api/account/network-fail`);
    req0.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    await settle();
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.',
      }),
    );
  });

  it('R23-E: breaking individual steps (step 2, 3, 4) of real T9 in login() preserves previous tombstone, causing reload to become anonymous with 0 refresh', async () => {
    // 1. Break Step 2 (increment shared epoch fails)
    {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.setTombstone('PREVIOUS_REVOKED_STEP2');
      tokenStorage.setRevoked(true);

      const step2Spy = vi.spyOn(tokenStorage, 'setSharedEpoch').mockImplementationOnce(() => {
        throw new Error('Step 2 crash');
      });

      const loginPromise = service
        .login({ identifier: 'user@example.test', password: 'password123' })
        .catch(() => undefined);
      await settle();

      const req = httpTesting.expectOne(`${api}/api/auth/login`);
      req.flush({
        mustChangePassword: false,
        accessToken: 'AT_STEP2',
        refreshToken: 'RT_STEP2',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await loginPromise;
      step2Spy.mockRestore();

      expect(tokenStorage.hasTombstone()).toBe(true);
      expect(tokenStorage.getTombstone()).toBe('LOGIN_IN_PROGRESS');

      // Reload/bootstrap must fail closed to anonymous with 0 refresh
      await service.bootstrap();
      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
    }

    // 2. Break Step 3 (setTokenVersion to 1 fails)
    {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.setTombstone('PREVIOUS_REVOKED_STEP3');
      tokenStorage.setRevoked(true);

      const step3Spy = vi.spyOn(tokenStorage, 'setTokenVersion').mockImplementationOnce(() => {
        throw new Error('Step 3 crash');
      });

      const loginPromise = service
        .login({ identifier: 'user@example.test', password: 'password123' })
        .catch(() => undefined);
      await settle();

      const req = httpTesting.expectOne(`${api}/api/auth/login`);
      req.flush({
        mustChangePassword: false,
        accessToken: 'AT_STEP3',
        refreshToken: 'RT_STEP3',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await loginPromise;
      step3Spy.mockRestore();

      expect(tokenStorage.hasTombstone()).toBe(true);
      expect(tokenStorage.getTombstone()).toBe('LOGIN_IN_PROGRESS');

      // Reload/bootstrap must fail closed to anonymous with 0 refresh
      await service.bootstrap();
      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
    }

    // 3. Break Step 4 (clearing revoked epoch fails)
    {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.setRevokedEpoch(1);
      tokenStorage.setTombstone('PREVIOUS_REVOKED_STEP4');
      tokenStorage.setRevoked(true);

      const step4Spy = vi.spyOn(tokenStorage, 'clearRevokedEpoch').mockImplementationOnce(() => {
        throw new Error('Step 4 crash');
      });

      const loginPromise = service
        .login({ identifier: 'user@example.test', password: 'password123' })
        .catch(() => undefined);
      await settle();

      const req = httpTesting.expectOne(`${api}/api/auth/login`);
      req.flush({
        mustChangePassword: false,
        accessToken: 'AT_STEP4',
        refreshToken: 'RT_STEP4',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await loginPromise;
      step4Spy.mockRestore();

      expect(tokenStorage.hasTombstone()).toBe(true);
      expect(tokenStorage.getTombstone()).toBe('LOGIN_IN_PROGRESS');

      // Reload/bootstrap must fail closed to anonymous with 0 refresh
      await service.bootstrap();
      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
    }
  });

  it('M2 attempt 1: reading shared state and writing inflight marker executes inside hqscare_shared_state_lock', async () => {
    let isStateLockHeld = false;
    let markerWrittenInsideLock = false;
    let tokenVersionReadInsideLock = false;

    const realStateLock = tabSync.acquireSharedStateLock.bind(tabSync);
    vi.spyOn(tabSync, 'acquireSharedStateLock').mockImplementation(async (cb) => {
      isStateLockHeld = true;
      try {
        return await realStateLock(cb);
      } finally {
        isStateLockHeld = false;
      }
    });

    const realWriteMarker = tabSync.writeInflightMarker.bind(tabSync);
    vi.spyOn(tabSync, 'writeInflightMarker').mockImplementation((ver, ep) => {
      if (isStateLockHeld) {
        markerWrittenInsideLock = true;
      }
      return realWriteMarker(ver, ep);
    });

    const realGetTokenVersion = tokenStorage.getTokenVersion.bind(tokenStorage);
    vi.spyOn(tokenStorage, 'getTokenVersion').mockImplementation(() => {
      if (isStateLockHeld) {
        tokenVersionReadInsideLock = true;
      }
      return realGetTokenVersion();
    });

    establish(1, 'AT1', 'RT1', -1000);
    const refreshPromise = service.refreshToken();
    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush({
      mustChangePassword: false,
      accessToken: 'AT2',
      refreshToken: 'RT2',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      role: 'OrchardOwner',
    });

    await refreshPromise;
    expect(markerWrittenInsideLock).toBe(true);
    expect(tokenVersionReadInsideLock).toBe(true);
  });

  it('N15: replayed request receives 401 after epoch has changed to E2 throws SessionDiscardedError and does NOT call logout on E2', async () => {
    establish(1, 'AT1', 'RT1', 60_000);
    const logoutSpy = vi.spyOn(service, 'logout');

    let errReceived: unknown = null;
    http.get(`${api}/api/account/me`).subscribe({
      error: (e) => {
        errReceived = e;
      },
    });
    await settle();

    // 1st request gives 401
    const req1 = httpTesting.expectOne(`${api}/api/account/me`);
    req1.flush(
      { errorCode: 'Auth.Unauthorized', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );
    await settle();

    // Refresh succeeds for Epoch 1
    const refreshReq = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    refreshReq.flush({
      mustChangePassword: false,
      accessToken: 'AT1_NEW',
      refreshToken: 'RT1_NEW',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();

    // Cloned replayed request is sent with AT1_NEW
    const req2 = httpTesting.expectOne(`${api}/api/account/me`);
    expect(req2.request.headers.get('Authorization')).toBe('Bearer AT1_NEW');

    // While replayed request is in-flight, another tab logs in to Epoch 2
    tokenStorage.setSharedEpoch(2);
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);
    service['_currentEpoch'] = 2;

    // Now replayed request receives 401
    req2.flush(
      { errorCode: 'Auth.Unauthorized', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );
    await settle();

    expect(errReceived).toBeInstanceOf(SessionDiscardedError);
    expect(logoutSpy).not.toHaveBeenCalled();
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
  });

  it('N18: refresh error branch preserves inflight marker when storage operation (deleteCookie) throws', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    vi.spyOn(tokenStorage, 'deleteCookie').mockImplementationOnce(() => {
      throw new Error('Storage write failed');
    });

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();

    // Marker must still be preserved because clearInflightMarker was not called before the failure
    expect(tokenStorage.getInflightMarker()).not.toBeNull();
  });

  it('N18b: refresh error branch (network error) preserves inflight marker when storage operation (deleteCookie) throws', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    vi.spyOn(tokenStorage, 'deleteCookie').mockImplementationOnce(() => {
      throw new Error('Storage write failed');
    });

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });

    await expect(refreshPromise).rejects.toThrow();

    expect(tokenStorage.getInflightMarker()).not.toBeNull();
  });

  it('N18c: refresh error branch (409 concurrency timeout) preserves inflight marker when storage operation (deleteCookie) throws', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);

      vi.spyOn(tokenStorage, 'deleteCookie').mockImplementationOnce(() => {
        throw new Error('Storage write failed');
      });

      const refreshPromise = service.refreshToken();
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(10);

      const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      req.flush(
        { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );

      await vi.advanceTimersByTimeAsync(5100);

      await expect(refreshPromise).rejects.toThrow();

      expect(tokenStorage.getInflightMarker()).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('N18d: refresh error branch (401 reuse Auth.RefreshTokenReused) preserves inflight marker when storage operation (deleteCookie) throws', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    vi.spyOn(tokenStorage, 'deleteCookie').mockImplementationOnce(() => {
      throw new Error('Storage write failed');
    });

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'Auth.RefreshTokenReused', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();

    expect(tokenStorage.getInflightMarker()).not.toBeNull();
  });

  it('N18e: refresh error branch (403 User.AccountLocked) preserves inflight marker when storage operation (setTombstone) throws', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    vi.spyOn(tokenStorage, 'setTombstone').mockImplementationOnce(() => {
      throw new Error('Storage write failed');
    });

    const refreshPromise = service.refreshToken(null, true);
    refreshPromise.catch(() => undefined);
    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'User.AccountLocked', status: 403, traceId: 'trace-403-n18e' },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(refreshPromise).rejects.toThrow();

    // Marker must still be preserved because clearInflightMarker was not called before setTombstone failure
    expect(tokenStorage.getInflightMarker()).not.toBeNull();
  });

  it('Q12: refresh 401 Auth.InvalidRefreshToken shows one safe translated warning and transitions to anonymous', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      {
        errorCode: 'Auth.InvalidRefreshToken',
        status: 401,
        traceId: 'trace-refresh-invalid-rt',
      },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();

    expect(service.sessionState()).toBe('anonymous');
    expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
    expect(messageMock.add).toHaveBeenCalledTimes(1);
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Phiên đăng nhập hết hạn',
        detail: expect.stringMatching(/^(?!.*trace-refresh-invalid-rt).+$/),
      }),
    );
  });

  it('Q12: refresh 401 on old epoch does NOT display session expired toast', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    // Another tab logs in to Epoch 2 while refresh is in flight
    tokenStorage.setSharedEpoch(2);
    tokenStorage.clearTombstone();
    service['_currentEpoch'] = 2;

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      {
        errorCode: 'Auth.InvalidRefreshToken',
        status: 401,
        traceId: 'trace-old-epoch-rt',
      },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();

    // Old epoch branch must NOT show toast
    expect(messageMock.add).not.toHaveBeenCalled();
  });

  it('Q10 Branch 1 (409 timeout): when memory is still at E1 and shared epoch is E2, transitions checking, clears E1 credentials, and calls bootstrap outside lock', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);
      const bootstrapSpy = vi.spyOn(service, 'bootstrap');

      let isStateLockHeldDuringBootstrap = false;
      const realStateLock = tabSync.acquireSharedStateLock.bind(tabSync);
      let stateLockActive = false;
      vi.spyOn(tabSync, 'acquireSharedStateLock').mockImplementation(async (cb) => {
        stateLockActive = true;
        try {
          return await realStateLock(cb);
        } finally {
          stateLockActive = false;
        }
      });

      bootstrapSpy.mockImplementation(async () => {
        if (stateLockActive) {
          isStateLockHeldDuringBootstrap = true;
        }
      });

      const refreshPromise = service.refreshToken();
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(10);

      const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      req.flush(
        { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );

      // Advance time while waiting for winning refresh (5000ms timeout)
      // During wait, another tab logs in to Epoch 2
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
      tokenStorage.clearTombstone();
      tokenStorage.setRevoked(false);

      await vi.advanceTimersByTimeAsync(5100);
      await expect(refreshPromise).rejects.toThrow();

      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.currentRole()).toBeNull();
      expect(service.sessionState()).toBe('checking');
      expect(isStateLockHeldDuringBootstrap).toBe(false);
      expect(bootstrapSpy).toHaveBeenCalled();
      // E2 shared state is preserved
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.getTombstone()).toBeNull();
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q10 Branch 1 (409 timeout): when memory is already at E2, retains E2 credentials and does not call bootstrap', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);
      const bootstrapSpy = vi.spyOn(service, 'bootstrap');

      const refreshPromise = service.refreshToken();
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(10);

      const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      req.flush(
        { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );

      // Memory and shared epoch both advance to Epoch 2
      establish(2, 'AT2', 'RT2');

      await vi.advanceTimersByTimeAsync(5100);
      await expect(refreshPromise).rejects.toThrow();

      // E2 memory is intact
      expect(tokenStorage.accessToken()).toBe('AT2');
      expect(service.currentRole()).toBe('OrchardOwner');
      expect(service.sessionState()).toBe('authenticated');
      expect(bootstrapSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q10 Branch 2 (401 error): when memory is still at E1 and shared epoch is E2, transitions checking, clears E1 credentials, and calls bootstrap outside lock', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const bootstrapSpy = vi.spyOn(service, 'bootstrap');

    let isStateLockHeldDuringBootstrap = false;
    const realStateLock = tabSync.acquireSharedStateLock.bind(tabSync);
    let stateLockActive = false;
    vi.spyOn(tabSync, 'acquireSharedStateLock').mockImplementation(async (cb) => {
      stateLockActive = true;
      try {
        return await realStateLock(cb);
      } finally {
        stateLockActive = false;
      }
    });

    bootstrapSpy.mockImplementation(async () => {
      if (stateLockActive) {
        isStateLockHeldDuringBootstrap = true;
      }
    });

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    // Another tab logs in to Epoch 2 before response arrives
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();
    await settle();

    expect(tokenStorage.accessToken()).toBeNull();
    expect(service.currentRole()).toBeNull();
    expect(service.sessionState()).toBe('checking');
    expect(isStateLockHeldDuringBootstrap).toBe(false);
    expect(bootstrapSpy).toHaveBeenCalled();
    // E2 shared state is preserved
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
  });

  it('Q10 Branch 2 (401 error): when memory is already at E2, retains E2 credentials and does not call bootstrap', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const bootstrapSpy = vi.spyOn(service, 'bootstrap');

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    // Both memory and shared state advance to E2
    establish(2, 'AT2', 'RT2');

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();
    await settle();

    expect(tokenStorage.accessToken()).toBe('AT2');
    expect(service.currentRole()).toBe('OrchardOwner');
    expect(service.sessionState()).toBe('authenticated');
    expect(bootstrapSpy).not.toHaveBeenCalled();
  });

  it('Q10 Branch 3 (network error): when memory is still at E1 and shared epoch is E2, transitions checking, clears E1 credentials, and calls bootstrap outside lock', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const bootstrapSpy = vi.spyOn(service, 'bootstrap');

    let isStateLockHeldDuringBootstrap = false;
    const realStateLock = tabSync.acquireSharedStateLock.bind(tabSync);
    let stateLockActive = false;
    vi.spyOn(tabSync, 'acquireSharedStateLock').mockImplementation(async (cb) => {
      stateLockActive = true;
      try {
        return await realStateLock(cb);
      } finally {
        stateLockActive = false;
      }
    });

    bootstrapSpy.mockImplementation(async () => {
      if (stateLockActive) {
        isStateLockHeldDuringBootstrap = true;
      }
    });

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    // Another tab logs in to Epoch 2 before response arrives
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });

    await expect(refreshPromise).rejects.toThrow();
    await settle();

    expect(tokenStorage.accessToken()).toBeNull();
    expect(service.currentRole()).toBeNull();
    expect(service.sessionState()).toBe('checking');
    expect(isStateLockHeldDuringBootstrap).toBe(false);
    expect(bootstrapSpy).toHaveBeenCalled();
    // E2 shared state is preserved
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
  });

  it('Q10 Branch 3 (network error): when memory is already at E2, retains E2 credentials and does not call bootstrap', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const bootstrapSpy = vi.spyOn(service, 'bootstrap');

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    // Both memory and shared state advance to E2
    establish(2, 'AT2', 'RT2');

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });

    await expect(refreshPromise).rejects.toThrow();
    await settle();

    expect(tokenStorage.accessToken()).toBe('AT2');
    expect(service.currentRole()).toBe('OrchardOwner');
    expect(service.sessionState()).toBe('authenticated');
    expect(bootstrapSpy).not.toHaveBeenCalled();
  });

  it('R23-D Ca D1 (401 reuse T10): deferred cleanup E1 after E2 login does NOT touch E2 shared state or write tombstone', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    // Tab B commits login to Epoch 2
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'Auth.RefreshTokenReused', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();

    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
  });

  it('R23-D Ca D2a (401 invalid refresh): deferred cleanup E1 after E2 login does NOT touch E2 shared state or write tombstone', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(refreshPromise).rejects.toThrow();

    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
  });

  it('R23-D Ca D2b (403 forbidden): deferred cleanup E1 after E2 login does NOT touch E2 shared state or write tombstone', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      { errorCode: 'User.AccountLocked', status: 403, traceId: 'trace-r23-d2b' },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(refreshPromise).rejects.toThrow();

    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
    expect(messageMock.add).not.toHaveBeenCalled();
  });

  it('R23-D Ca D3 (network timeout): deferred cleanup E1 after E2 login does NOT touch E2 shared state or write tombstone', async () => {
    establish(1, 'AT1', 'RT1', -1000);
    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });

    await expect(refreshPromise).rejects.toThrow();

    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
  });

  it('R23-D Ca D4 (409 concurrency timeout): deferred cleanup E1 after E2 login does NOT touch E2 shared state or write tombstone', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);
      const refreshPromise = service.refreshToken();
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(10);

      const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      req.flush(
        { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );

      // During wait, Tab B logs in to Epoch 2
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
      tokenStorage.clearTombstone();
      tokenStorage.setRevoked(false);
      tokenStorage.setAccessToken('AT2');
      service['_currentEpoch'] = 2;

      await vi.advanceTimersByTimeAsync(5100);
      await expect(refreshPromise).rejects.toThrow();

      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.getTombstone()).toBeNull();
      expect(tokenStorage.isRevoked()).toBe(false);
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q14 (a): real bootstrap() refreshing E1, LOGIN_SUCCESS(E2) arrives, refresh E1 returns 200 -> ends authenticated at E2 with exactly 1 refresh using E2 cookie', async () => {
    vi.useFakeTimers();
    try {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');

      const bootstrapPromise = service.bootstrap();
      await vi.advanceTimersByTimeAsync(350);

      // E1 refresh request is sent
      const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE1.request.body).toEqual({ refreshToken: 'RT1' });

      // While reqE1 is in-flight, Tab B logs in on Epoch 2 and broadcasts LOGIN_SUCCESS
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
      tabSync['handleBroadcastMessage']({ type: 'LOGIN_SUCCESS', epoch: 2 });
      await vi.advanceTimersByTimeAsync(10);

      // Now E1 refresh returns 200
      reqE1.flush({
        mustChangePassword: false,
        accessToken: 'AT1_STALE',
        refreshToken: 'RT1_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await vi.advanceTimersByTimeAsync(350);

      // E1 refresh commit is discarded due to epoch change.
      // Old bootstrap does not set anonymous or navigate to /login.
      // E2 bootstrap proceeds and sends exactly 1 refresh request using E2 cookie RT2.
      const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE2.request.body).toEqual({ refreshToken: 'RT2' });
      reqE2.flush({
        mustChangePassword: false,
        accessToken: 'AT2_NEW',
        refreshToken: 'RT2_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });

      await vi.advanceTimersByTimeAsync(10);
      await bootstrapPromise;

      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.accessToken()).toBe('AT2_NEW');
      expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
      expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q14 (b1): 409 concurrency timeout when refresh E1 was initiated by real bootstrap() transitions to E2 and authenticates without navigating to /login', async () => {
    vi.useFakeTimers();
    try {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');

      const bootstrapPromise = service.bootstrap();
      await vi.advanceTimersByTimeAsync(350);

      const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE1.request.body).toEqual({ refreshToken: 'RT1' });

      // While in-flight, storage epoch changes to 2 (without broadcast LOGIN_SUCCESS; memory is still 1)
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

      // Backend returns 409 ConcurrencyConflict
      reqE1.flush(
        { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );

      // Advance past 5000ms waiter timeout + 350ms token answer query
      await vi.advanceTimersByTimeAsync(5450);

      // Q10 triggers: memory transitions to E2, starts E2 bootstrap
      const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE2.request.body).toEqual({ refreshToken: 'RT2' });
      reqE2.flush({
        mustChangePassword: false,
        accessToken: 'AT2_FROM_409',
        refreshToken: 'RT2_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });

      await vi.advanceTimersByTimeAsync(10);
      await bootstrapPromise;

      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.accessToken()).toBe('AT2_FROM_409');
      expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q14 (b2): 401 refresh error when refresh E1 was initiated by real bootstrap() transitions to E2 and authenticates without navigating to /login', async () => {
    vi.useFakeTimers();
    try {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');

      const bootstrapPromise = service.bootstrap();
      await vi.advanceTimersByTimeAsync(350);

      const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE1.request.body).toEqual({ refreshToken: 'RT1' });

      // Storage epoch changes to 2
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

      // Backend returns 401
      reqE1.flush(
        { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
        { status: 401, statusText: 'Unauthorized' },
      );
      await vi.advanceTimersByTimeAsync(350);

      // Q10 triggers: transitions to E2, starts E2 bootstrap
      const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE2.request.body).toEqual({ refreshToken: 'RT2' });
      reqE2.flush({
        mustChangePassword: false,
        accessToken: 'AT2_FROM_401',
        refreshToken: 'RT2_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });

      await vi.advanceTimersByTimeAsync(10);
      await bootstrapPromise;

      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.accessToken()).toBe('AT2_FROM_401');
      expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q14 (b3): network error when refresh E1 was initiated by real bootstrap() transitions to E2 and authenticates without navigating to /login', async () => {
    vi.useFakeTimers();
    try {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');

      const bootstrapPromise = service.bootstrap();
      await vi.advanceTimersByTimeAsync(350);

      const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE1.request.body).toEqual({ refreshToken: 'RT1' });

      // Storage epoch changes to 2
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

      // Backend fails with network error
      reqE1.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await vi.advanceTimersByTimeAsync(350);

      // Q10 triggers: transitions to E2, starts E2 bootstrap
      const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE2.request.body).toEqual({ refreshToken: 'RT2' });
      reqE2.flush({
        mustChangePassword: false,
        accessToken: 'AT2_FROM_NET',
        refreshToken: 'RT2_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });

      await vi.advanceTimersByTimeAsync(10);
      await bootstrapPromise;

      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.accessToken()).toBe('AT2_FROM_NET');
      expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q15: refresh commit 200 discarded solely because shared epoch changed transitions tab to new epoch as Q10 and bootstraps new epoch', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);

      const refreshPromise = service.refreshToken();
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(0);

      const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE1.request.body).toEqual({ refreshToken: 'RT1' });

      // Storage epoch changes to 2 without tombstone or revocation
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

      // E1 refresh returns 200 HTTP response
      reqE1.flush({
        mustChangePassword: false,
        accessToken: 'AT1_DISCARDED',
        refreshToken: 'RT1_DISCARDED',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await vi.advanceTimersByTimeAsync(350);

      // refreshPromise rejects with SessionDiscardedError
      await expect(refreshPromise).rejects.toThrow(SessionDiscardedError);

      // E1 credentials cleared immediately upon commit cancellation
      expect(service.sessionState()).toBe('checking');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.role()).toBeNull();

      // Tab transitions to checking and triggers bootstrap on E2
      const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE2.request.body).toEqual({ refreshToken: 'RT2' });
      reqE2.flush({
        mustChangePassword: false,
        accessToken: 'AT2_AUTHENTICATED',
        refreshToken: 'RT2_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await vi.advanceTimersByTimeAsync(10);

      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.accessToken()).toBe('AT2_AUTHENTICATED');
      expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q15 (token erasure): immediately upon commit cancellation due to shared epoch change, E1 credentials are cleared in memory before E2 refresh completes', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);

      const refreshPromise = service.refreshToken();
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(0);

      const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

      // Storage epoch changes to 2
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

      // E1 refresh returns 200 HTTP response
      reqE1.flush({
        mustChangePassword: false,
        accessToken: 'AT1_DISCARDED',
        refreshToken: 'RT1_DISCARDED',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await vi.advanceTimersByTimeAsync(350);

      await expect(refreshPromise).rejects.toThrow(SessionDiscardedError);

      // Assert that immediately upon commit cancellation, token E1 is already cleared in memory!
      expect(service.sessionState()).toBe('checking');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.role()).toBeNull();

      // Settle pending E2 request
      const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      reqE2.flush({
        mustChangePassword: false,
        accessToken: 'AT2_AUTHENTICATED',
        refreshToken: 'RT2_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await vi.advanceTimersByTimeAsync(10);
      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.accessToken()).toBe('AT2_AUTHENTICATED');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q15 (poison pill isRevoked): when tokenStorage isRevoked is set while refresh is in-flight with same epoch, 200 response does NOT commit rotation', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);

      const refreshPromise = service.refreshToken();
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(0);

      const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

      // Poison pill activated while refresh in-flight: isRevoked is true, epoch remains 1, no tombstone
      tokenStorage.setRevoked(true);

      req.flush({
        mustChangePassword: false,
        accessToken: 'AT1_NEW',
        refreshToken: 'RT1_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });
      await vi.advanceTimersByTimeAsync(350);

      await expect(refreshPromise).rejects.toThrow(SessionDiscardedError);

      // Invariant: rotation must NOT commit
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT1');
      expect(tokenStorage.accessToken()).not.toBe('AT1_NEW');
      expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q18 Case A: refresh 403 User.AccountLocked terminates the current session and shows one safe toast', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      {
        errorCode: 'User.AccountLocked',
        status: 403,
        traceId: 'trace-lock-403',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(refreshPromise).rejects.toThrow();

    expect(service.sessionState()).toBe('anonymous');
    expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
    expect(messageMock.add).toHaveBeenCalledTimes(1);
    expect(messageMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Tài khoản bị khóa',
        detail: expect.stringMatching(/^(?!.*trace-lock-403).+$/),
      }),
    );
    expect(tokenStorage.isRevoked()).toBe(true);
    expect(tokenStorage.getTombstone()).toBe('REFRESH_FAILED');
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
  });

  it('Q18 Case B: refresh E1 returning 403 User.AccountLocked after E2 login does NOT show toast and leaves E2 session intact', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    // Another tab logs in to Epoch 2 while refresh is in flight
    tokenStorage.setSharedEpoch(2);
    tokenStorage.setTokenVersion(1);
    tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
    tokenStorage.clearTombstone();
    tokenStorage.setRevoked(false);
    tokenStorage.setAccessToken('AT2');
    service['_currentEpoch'] = 2;
    service['_sessionState'].set('authenticated');

    const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
    req.flush(
      {
        errorCode: 'User.AccountLocked',
        status: 403,
        traceId: 'trace-lock-old-e1',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(refreshPromise).rejects.toThrow();

    // Invariant: Old epoch 403 must NOT show toast
    expect(messageMock.add).not.toHaveBeenCalled();

    // E2 session remains intact
    expect(tokenStorage.getSharedEpoch()).toBe(2);
    expect(tokenStorage.getTombstone()).toBeNull();
    expect(tokenStorage.isRevoked()).toBe(false);
    expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
    expect(tokenStorage.accessToken()).toBe('AT2');
    expect(service.sessionState()).toBe('authenticated');
    expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
  });

  it('Q18 Case C: stale E1 refresh 403 while memory is still at E1 clears E1 credentials immediately, triggers no toast, and transitions to E2', async () => {
    vi.useFakeTimers();
    try {
      establish(1, 'AT1', 'RT1', -1000);

      const refreshPromise = service.refreshToken(null, true);
      refreshPromise.catch(() => undefined);
      await vi.advanceTimersByTimeAsync(0);

      const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE1.request.body).toEqual({ refreshToken: 'RT1' });

      // Another tab committed E2 while reqE1 is in-flight, but memory of this tab is still at E1
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
      tokenStorage.clearTombstone();
      tokenStorage.setRevoked(false);
      tokenStorage.clearInflightMarker();

      // reqE1 returns 403 User.AccountLocked
      reqE1.flush(
        { errorCode: 'User.AccountLocked', status: 403, traceId: 'trace-403-stale-c' },
        { status: 403, statusText: 'Forbidden' },
      );

      await vi.advanceTimersByTimeAsync(0);

      // Invariant: E1 token wiped immediately, memory state is checking, no toast shown
      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.sessionState()).toBe('checking');
      expect(messageMock.add).not.toHaveBeenCalled();

      // Tab transitions to E2 bootstrap
      await vi.advanceTimersByTimeAsync(350);
      const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
      expect(reqE2.request.body).toEqual({ refreshToken: 'RT2' });
      reqE2.flush({
        mustChangePassword: false,
        accessToken: 'AT2_AUTHENTICATED',
        refreshToken: 'RT2_NEW',
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        role: 'OrchardOwner',
      });

      await vi.advanceTimersByTimeAsync(10);
      expect(service.sessionState()).toBe('authenticated');
      expect(tokenStorage.getSharedEpoch()).toBe(2);
      expect(tokenStorage.accessToken()).toBe('AT2_AUTHENTICATED');
      expect(messageMock.add).not.toHaveBeenCalled();
      expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q15 (invalidation branch): refresh commit 200 discarded due to tombstone/revocation keeps current behavior without bootstrapping', async () => {
    establish(1, 'AT1', 'RT1', -1000);

    const refreshPromise = service.refreshToken();
    refreshPromise.catch(() => undefined);
    await settle();

    const reqE1 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);

    // Storage has tombstone
    tokenStorage.setTombstone('LOGOUT_TERMINATED');
    tokenStorage.setRevoked(true);

    // E1 refresh returns 200
    reqE1.flush({
      mustChangePassword: false,
      accessToken: 'AT1_DISCARDED',
      refreshToken: 'RT1_DISCARDED',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      role: 'OrchardOwner',
    });
    await settle();

    await expect(refreshPromise).rejects.toThrow(SessionDiscardedError);

    // No E2 bootstrap is triggered
    expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
    expect(tokenStorage.getTombstone()).toBe('LOGOUT_TERMINATED');
  });

  describe('Appendix Q17 r10 Approved Test Suite (R24–R41)', () => {
    it('R24: probe R6-Q17 & deadlock elimination (Q17-P1): worker returns without self-awaiting reconcile, drain loop handles E2', async () => {
      vi.useFakeTimers();
      try {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');

        const bootstrapPromise = service.bootstrap();
        // Advance into TOKEN_QUERY await (300ms)
        await vi.advanceTimersByTimeAsync(50);

        // While query is pending, Tab B commits login to Epoch 2 on disk
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
        tokenStorage.clearTombstone();
        tokenStorage.setRevoked(false);

        // Query times out at 300ms
        await vi.advanceTimersByTimeAsync(300);

        // Worker detects epoch mismatch (1 !== 2), sets rerunRequested = true and returns.
        // Drain loop owner detects dirty flag, runs iteration 2, reads E2 snapshot, and executes bootstrap E2.
        await vi.advanceTimersByTimeAsync(350);
        const reqE2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        expect(reqE2.request.body).toEqual({ refreshToken: 'RT2' });
        reqE2.flush({
          mustChangePassword: false,
          accessToken: 'AT2_BOOTSTRAP',
          refreshToken: 'RT2_NEW',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await vi.advanceTimersByTimeAsync(10);
        await bootstrapPromise;

        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_BOOTSTRAP');
        expect(tokenStorage.getSharedEpoch()).toBe(2);
        expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('R25: probe R6-C9 router test harness: guard resolves true with E2 identity when broadcast was lost', async () => {
      vi.useFakeTimers();
      try {
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
        service['_sessionState'].set('checking');

        const fakeGuard = async (): Promise<boolean> => {
          if (service.sessionState() === 'checking') {
            await service.reconcileSharedState('GUARD_RECONCILE');
          }
          return service.sessionState() === 'authenticated';
        };

        const guardPromise = fakeGuard();
        await vi.advanceTimersByTimeAsync(350);

        const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        expect(req.request.body).toEqual({ refreshToken: 'RT2' });
        req.flush({
          mustChangePassword: false,
          accessToken: 'AT2_GUARD',
          refreshToken: 'RT2_NEW',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await vi.advanceTimersByTimeAsync(10);
        const canActivate = await guardPromise;

        expect(canActivate).toBe(true);
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_GUARD');
        expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('R26: active tab receives StorageEvent on STORAGE_SESSION_EPOCH and syncs missed LOGIN_SUCCESS', async () => {
      vi.useFakeTimers();
      try {
        service['_sessionState'].set('anonymous');
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

        // Dispatch storage event on STORAGE_SESSION_EPOCH
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_epoch',
            newValue: '2',
          }),
        );

        await vi.advanceTimersByTimeAsync(350);

        const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        expect(req.request.body).toEqual({ refreshToken: 'RT2' });
        req.flush({
          mustChangePassword: false,
          accessToken: 'AT2_SYNCED',
          refreshToken: 'RT2_NEW',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await vi.advanceTimersByTimeAsync(10);

        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_SYNCED');
      } finally {
        vi.useRealTimers();
      }
    });

    it('R27: active tab receives StorageEvent on STORAGE_TOMBSTONE and syncs missed LOGOUT_COMMITTED', async () => {
      establish(1, 'AT1', 'RT1');

      // Tab B commits logout on disk
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTombstone('LOGOUT_COMMITTED');
      tokenStorage.deleteCookie();

      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'hqscare_session_tombstone',
          newValue: 'LOGOUT_COMMITTED',
        }),
      );

      await settle(50);

      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(service.role()).toBeNull();
    });

    it('R28: active tab receives StorageEvent for same-epoch token reuse, wiping memory and activating isRevoked', async () => {
      establish(1, 'AT1', 'RT1');

      // Tab B detects reuse and sets revokedEpoch
      tokenStorage.setRevokedEpoch(1);
      tokenStorage.setTombstone('Auth.RefreshTokenReused');

      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'hqscare_revoked_epoch',
          newValue: '1',
        }),
      );

      await settle(50);

      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(tokenStorage.isRevoked()).toBe(true);
    });

    it('R29: wake-up synchronization on visibilitychange visible or window focus reconciles session from disk', async () => {
      vi.useFakeTimers();
      try {
        service['_sessionState'].set('anonymous');
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

        Object.defineProperty(document, 'visibilityState', {
          value: 'visible',
          configurable: true,
        });
        document.dispatchEvent(new Event('visibilitychange'));

        await vi.advanceTimersByTimeAsync(350);

        const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        req.flush({
          mustChangePassword: false,
          accessToken: 'AT2_WAKEUP',
          refreshToken: 'RT2_NEW',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await vi.advanceTimersByTimeAsync(10);
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_WAKEUP');
      } finally {
        vi.useRealTimers();
      }
    });

    it('R30: rapid T9 storage events are coalesced in macro task queue to exactly 1 HTTP refresh', async () => {
      vi.useFakeTimers();
      try {
        service['_sessionState'].set('anonymous');
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

        // Fire 4 T9 events + 1 clear in rapid succession
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'hqscare_session_epoch', newValue: '2' }),
        );
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'hqscare_token_version', newValue: '1' }),
        );
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'hqscare_session_tombstone', newValue: null }),
        );
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'hqscare_revoked_epoch', newValue: null }),
        );
        window.dispatchEvent(new StorageEvent('storage', { key: null }));

        await vi.advanceTimersByTimeAsync(350);

        const requests = httpTesting.match(`${api}/api/auth/refresh-token`);
        expect(requests.length).toBe(1);
        requests[0].flush({
          mustChangePassword: false,
          accessToken: 'AT2_COALESCED',
          refreshToken: 'RT2_NEW',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await vi.advanceTimersByTimeAsync(10);
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_COALESCED');
      } finally {
        vi.useRealTimers();
      }
    });

    it('R31: rapid multi-session transition E1 -> E2 -> E3 jumps cleanly to E3 without leaking E1 or sticking in E2', async () => {
      vi.useFakeTimers();
      try {
        establish(1, 'AT1', 'RT1');

        tokenStorage.setSharedEpoch(3);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT3');

        void service.reconcileSharedState('JUMP_E3');
        await vi.advanceTimersByTimeAsync(350);

        const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        expect(req.request.body).toEqual({ refreshToken: 'RT3' });
        req.flush({
          mustChangePassword: false,
          accessToken: 'AT3_CLEAN',
          refreshToken: 'RT3_NEW',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await vi.advanceTimersByTimeAsync(10);
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.getSharedEpoch()).toBe(3);
        expect(tokenStorage.accessToken()).toBe('AT3_CLEAN');
      } finally {
        vi.useRealTimers();
      }
    });

    describe('R32: Poison Pill Source Classification & Setter Contract (R4-P1, R5-P3)', () => {
      it('Schedule 1 (positive): orphan pill from older epoch (pillEpoch=1 < disk=2) is recovered on clean disk', async () => {
        vi.useFakeTimers();
        try {
          tokenStorage.setRevoked(true, 1); // Orphan pill from E1
          tokenStorage.setSharedEpoch(2);
          tokenStorage.setTokenVersion(1);
          tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

          void service.reconcileSharedState('ORPHAN_RECOVERY');
          await vi.advanceTimersByTimeAsync(350);

          const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
          req.flush({
            mustChangePassword: false,
            accessToken: 'AT2_ORPHAN_RECOVERED',
            refreshToken: 'RT2_NEW',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            role: 'OrchardOwner',
          });

          await vi.advanceTimersByTimeAsync(10);
          expect(tokenStorage.isRevoked()).toBe(false);
          expect(service.sessionState()).toBe('authenticated');
          expect(tokenStorage.accessToken()).toBe('AT2_ORPHAN_RECOVERED');
        } finally {
          vi.useRealTimers();
        }
      });

      it('Schedule 2 (negative): genuine same-epoch pill (pillEpoch=2 >= disk=2) is preserved on clean disk with 0 refresh', async () => {
        service['_currentEpoch'] = 2;
        tokenStorage.setRevoked(true, 2); // Genuine same-epoch pill
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

        await service.reconcileSharedState('GENUINE_PILL_CHECK');
        await settle(50);

        expect(tokenStorage.isRevoked()).toBe(true);
        expect(service.sessionState()).toBe('anonymous');
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      it('Schedule 3 (negative): unknown pill epoch (pillEpoch=null) is preserved on clean disk with 0 refresh', async () => {
        service['_currentEpoch'] = 2;
        tokenStorage.setRevoked(true); // Unknown epoch
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

        await service.reconcileSharedState('UNKNOWN_PILL_CHECK');
        await settle(50);

        expect(tokenStorage.isRevoked()).toBe(true);
        expect(service.sessionState()).toBe('anonymous');
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      it('Schedule 4: local-only logout (setRevoked(true, 2)) preserves anonymous on tab focus', async () => {
        service['_currentEpoch'] = 2;
        tokenStorage.setRevoked(true, 2);
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

        window.dispatchEvent(new Event('focus'));
        await settle(50);

        expect(tokenStorage.isRevoked()).toBe(true);
        expect(service.sessionState()).toBe('anonymous');
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      it('Schedule 5: LOGIN_SUCCESS broadcast handler recovers orphan pill (pillEpoch=1 < 2)', async () => {
        vi.useFakeTimers();
        try {
          tokenStorage.setRevoked(true, 1);
          tokenStorage.setSharedEpoch(2);
          tokenStorage.setTokenVersion(1);
          tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');

          tabSync['handleBroadcastMessage']({ type: 'LOGIN_SUCCESS', epoch: 2 });
          await vi.advanceTimersByTimeAsync(350);

          const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
          req.flush({
            mustChangePassword: false,
            accessToken: 'AT2_FROM_BROADCAST',
            refreshToken: 'RT2_NEW',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            role: 'OrchardOwner',
          });

          await vi.advanceTimersByTimeAsync(10);
          expect(tokenStorage.isRevoked()).toBe(false);
          expect(service.sessionState()).toBe('authenticated');
        } finally {
          vi.useRealTimers();
        }
      });

      it('Schedule 6: setRevoked setter contract on native signal does not read disk or throw on storage error', () => {
        const getSharedEpochSpy = vi.spyOn(tokenStorage, 'getSharedEpoch');

        tokenStorage.setRevoked(true, 5);
        expect(tokenStorage.isRevoked()).toBe(true);
        expect(tokenStorage.getRevokedAtEpoch()).toBe(5);
        expect(getSharedEpochSpy).not.toHaveBeenCalled();

        tokenStorage.setRevoked(true);
        expect(tokenStorage.isRevoked()).toBe(true);
        expect(tokenStorage.getRevokedAtEpoch()).toBeNull();

        tokenStorage.setRevoked(false);
        expect(tokenStorage.isRevoked()).toBe(false);
        expect(tokenStorage.getRevokedAtEpoch()).toBeNull();
      });
    });

    it('R33: request epoch isolation: request started in E1 is discarded when session advances to E2 and never replayed with E2 token', async () => {
      establish(1, 'AT1', 'RT1');

      let errorCaught: unknown = null;
      http.get(`${api}/api/account/profile`).subscribe({
        error: (e) => {
          errorCaught = e;
        },
      });
      await settle();

      const req1 = httpTesting.expectOne(`${api}/api/account/profile`);
      expect(req1.request.headers.get('Authorization')).toBe('Bearer AT1');

      // Tab advances to E2
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTokenVersion(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
      tokenStorage.setAccessToken('AT2');
      service['_currentEpoch'] = 2;

      // Request 1 fails with 401
      req1.flush(
        { errorCode: 'Auth.Unauthorized', status: 401 },
        { status: 401, statusText: 'Unauthorized' },
      );
      await settle();

      expect(errorCaught).toBeInstanceOf(SessionDiscardedError);
      // No request replayed with AT2
      expect(httpTesting.match(`${api}/api/account/profile`)).toHaveLength(0);
      expect(tokenStorage.accessToken()).toBe('AT2');
    });

    describe('R34: Stale, Duplicate and Reordered Event Handling (Q17-P2, Q17-P3)', () => {
      it('Schedule 1: stale StorageEvent from E1 arriving at E2 tab is dropped immediately by Stale Snapshot Guard', async () => {
        establish(2, 'AT2', 'RT2');

        // Send stale event with epoch = 1
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_epoch',
            newValue: '1',
          }),
        );
        await settle(50);

        // State remains intact
        expect(tokenStorage.accessToken()).toBe('AT2');
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
      });

      it('Schedule 2: same-epoch invalidation event (tombstone) transitions to anonymous', async () => {
        establish(2, 'AT2', 'RT2');

        tokenStorage.setTombstone('FORCE_REVOKE');
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_tombstone',
            newValue: 'FORCE_REVOKE',
          }),
        );
        await settle(50);

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
      });
    });

    describe('R35: Storage I/O, Completion Boundaries & Ownership Guards (F3, F5, R4, R5, R8, R9)', () => {
      it('Schedule 1: storage I/O exception during snapshot reading settles anonymous with 0 HTTP calls', async () => {
        vi.spyOn(tokenStorage, 'getSharedEpoch').mockImplementation(() => {
          throw new DOMException('SecurityError', 'SecurityError');
        });

        await service.reconcileSharedState('IO_ERROR_TRIGGER');
        await settle(50);

        expect(service.sessionState()).toBe('anonymous');
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      it('Schedule 2: worker snapshot safeGetSharedEpoch returning null settles anonymous and clears dirty flag (R8-P2)', async () => {
        service['_sessionState'].set('checking');
        service['_currentEpoch'] = 1;

        vi.spyOn(tokenStorage, 'safeGetSharedEpoch').mockReturnValue(null);

        await service['executeBootstrap'](1);
        await settle(50);

        expect(service.sessionState()).toBe('anonymous');
        expect(service['rerunRequested']).toBe(false);
      });

      it('Schedule 3 (M22 discriminative schedule): superseded terminated snapshot on disk E3 triggers rerun to Ca B and sets pill source 3', async () => {
        service['_sessionState'].set('checking');
        service['_currentEpoch'] = 2;
        tokenStorage.setSharedEpoch(3);
        tokenStorage.setRevokedEpoch(3);
        tokenStorage.setTombstone('REVOKED');

        await service['executeBootstrap'](2);

        // Owner drain loop runs iteration 2 on E3, hitting Ca B
        expect(service['rerunRequested']).toBe(true);

        // Simulate owner drain loop processing next iteration
        const snapE3 = tokenStorage.readSharedStateSnapshot();
        await service['processSharedStateSnapshot'](snapE3);

        expect(tokenStorage.isRevoked()).toBe(true);
        expect(tokenStorage.getRevokedAtEpoch()).toBe(3);
      });

      it('Schedule 4a-unit (synthetic branch test): worker query resolve null while memory checking reinforces rerunRequested', async () => {
        vi.useFakeTimers();
        try {
          tokenStorage.setSharedEpoch(1);
          tokenStorage.setTokenVersion(1);
          tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');
          service['_sessionState'].set('checking');
          service['_currentEpoch'] = 1;

          const workerPromise = service['executeBootstrap'](1);
          await vi.advanceTimersByTimeAsync(50);

          // Synthetic intervention: during query await, memory moves to E3 checking
          service['_currentEpoch'] = 3;
          service['_sessionState'].set('checking');
          // Clear dirty flag to test worker defense-in-depth branch
          service['rerunRequested'] = false;

          await vi.advanceTimersByTimeAsync(300);
          await workerPromise;

          expect(service['rerunRequested']).toBe(true);
        } finally {
          vi.useRealTimers();
        }
      });

      it('Schedule 4b: query E1 resolves null after memory authenticated on E3 does not wipe E3 credentials', async () => {
        vi.useFakeTimers();
        try {
          service['_sessionState'].set('checking');
          service['_currentEpoch'] = 1;

          const workerPromise = service['executeBootstrap'](1);
          await vi.advanceTimersByTimeAsync(50);

          // Memory already authenticated at E3
          establish(3, 'AT3_ACTIVE', 'RT3');

          // Storage getter error returning null
          vi.spyOn(tokenStorage, 'safeGetSharedEpoch').mockReturnValue(null);

          await vi.advanceTimersByTimeAsync(300);
          await workerPromise;

          // Credentials must be protected
          expect(tokenStorage.accessToken()).toBe('AT3_ACTIVE');
          expect(service.sessionState()).toBe('authenticated');
          expect(service.currentEpoch).toBe(3);
        } finally {
          vi.useRealTimers();
        }
      });

      it('Schedule 5: query E1 rejecting with AbortError while memory authenticated E3 returns without dirtying', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT1');
        service['_sessionState'].set('checking');
        service['_currentEpoch'] = 1;

        let rejectQuery!: (err: Error) => void;
        const queryPromise = new Promise<TokenAnswerMessage | null>((_, reject) => {
          rejectQuery = reject;
        });
        vi.spyOn(tabSync, 'requestTokenAnswer').mockReturnValue(queryPromise);

        const workerPromise = service['executeBootstrap'](1);
        await settle(10);

        // While query is pending, memory authenticated at E3
        establish(3, 'AT3_SECURE', 'RT3');

        // Query rejects with AbortError
        rejectQuery(new DOMException('The request was aborted', 'AbortError'));
        await workerPromise;

        expect(service['rerunRequested']).toBe(false);
        expect(tokenStorage.accessToken()).toBe('AT3_SECURE');
        expect(service.sessionState()).toBe('authenticated');
      });

      it('Schedule 6: fatal query error with external dirty signal on same epoch clears dirty flag and settles anonymous with 0 HTTP', async () => {
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
        service['_sessionState'].set('checking');
        service['_currentEpoch'] = 2;
        service['rerunRequested'] = true; // External dirty signal

        vi.spyOn(tabSync, 'requestTokenAnswer').mockRejectedValue(
          new DOMException('SecurityError', 'SecurityError'),
        );

        await service['executeBootstrap'](2);

        expect(service.sessionState()).toBe('anonymous');
        expect(service['rerunRequested']).toBe(false);
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      it('Schedule 6b (R8-P2): terminal I/O after query resolve with external dirty signal clears dirty flag with 0 HTTP', async () => {
        vi.useFakeTimers();
        try {
          tokenStorage.setSharedEpoch(2);
          tokenStorage.setTokenVersion(1);
          tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
          service['_sessionState'].set('checking');
          service['_currentEpoch'] = 2;

          const workerPromise = service['executeBootstrap'](2);
          await vi.advanceTimersByTimeAsync(50);

          // External event sets dirty
          service['rerunRequested'] = true;

          // Getter fails on continuation
          vi.spyOn(tokenStorage, 'safeGetSharedEpoch').mockReturnValue(null);

          await vi.advanceTimersByTimeAsync(300);
          await workerPromise;

          expect(service.sessionState()).toBe('anonymous');
          expect(service['rerunRequested']).toBe(false);
          expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
        } finally {
          vi.useRealTimers();
        }
      });

      it('Schedule 8: tab wake-up accepts session already rotated to version 7 (F5)', async () => {
        vi.useFakeTimers();
        try {
          service['_sessionState'].set('anonymous');
          tokenStorage.setSharedEpoch(2);
          tokenStorage.setTokenVersion(7); // v = 7
          tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2_V7');

          void service.reconcileSharedState('VERSION_7_WAKEUP');
          await vi.advanceTimersByTimeAsync(350);

          const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
          expect(req.request.body).toEqual({ refreshToken: 'RT2_V7' });
          req.flush({
            mustChangePassword: false,
            accessToken: 'AT2_V7',
            refreshToken: 'RT2_V8',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            role: 'OrchardOwner',
          });

          await vi.advanceTimersByTimeAsync(10);
          expect(service.sessionState()).toBe('authenticated');
          expect(tokenStorage.accessToken()).toBe('AT2_V7');
        } finally {
          vi.useRealTimers();
        }
      });

      it('Schedule 9 (R9-P1, M29): outcome completion IO_ERROR at TOKEN_ANSWER boundary clears dirty flag and settles anonymous with 0 HTTP', async () => {
        vi.useFakeTimers();
        try {
          service['_sessionState'].set('checking');
          service['_currentEpoch'] = 2;
          tokenStorage.setSharedEpoch(2);
          tokenStorage.setTokenVersion(1);
          tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2_FOR_BOOTSTRAP');

          vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue({
            type: 'TOKEN_ANSWER',
            queryId: 'q-ans',
            epoch: 2,
            tokenVersion: 1,
            accessToken: 'AT2_ANS',
            expiresAt: Date.now() + 60_000,
            role: 'OrchardOwner',
          });

          // hasTombstone throws once at completion boundary
          vi.spyOn(tokenStorage, 'hasTombstone').mockImplementationOnce(() => {
            throw new DOMException('SecurityError', 'SecurityError');
          });

          const workerPromise = service['executeBootstrap'](2);
          await vi.advanceTimersByTimeAsync(10);
          await workerPromise;

          expect(service.sessionState()).toBe('anonymous');
          expect(service['rerunRequested']).toBe(false);
          expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
        } finally {
          vi.useRealTimers();
        }
      });

      it('Schedule 10 (R9-P2, M30): memory & generation ownership guard protects local login from stale refresh continuation', async () => {
        establish(1, 'AT1', 'RT1', -1000);
        vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue(null);

        const oldRefreshPromise = service['executeBootstrap'](1);
        oldRefreshPromise.catch(() => undefined);
        await settle();

        const reqOld = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        expect(reqOld.request.body).toEqual({ refreshToken: 'RT1' });

        // While old refresh is pending, user logs in locally on this tab
        const loginPromise = service.login({
          identifier: 'user2@example.test',
          password: 'Password123!',
        });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);
        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_LOCAL_LOGIN',
          refreshToken: 'RT2_LOCAL_LOGIN',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(tokenStorage.accessToken()).toBe('AT2_LOCAL_LOGIN');
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);

        // Simulate transient storage I/O error during completion check
        vi.spyOn(tokenStorage, 'hasTombstone').mockImplementation(() => {
          throw new DOMException('SecurityError', 'SecurityError');
        });

        // Old refresh E1 now fails with 401
        reqOld.flush(
          { errorCode: 'Auth.InvalidRefreshToken', status: 401 },
          { status: 401, statusText: 'Unauthorized' },
        );
        await oldRefreshPromise;
        await settle();

        // Memory Ownership Guard: E2 credentials must NOT be wiped or navigated to /login
        expect(tokenStorage.accessToken()).toBe('AT2_LOCAL_LOGIN');
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
        expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
      });
    });

    it('R36: listener lifecycle & cancel recovery timer on service destroy (F6)', () => {
      service['recoveryTimerId'] = setTimeout(() => undefined, 100_000);

      service.ngOnDestroy();

      expect(service['recoveryTimerId']).toBeNull();
      expect(service['broadcastSub'].closed).toBe(true);
      expect(service['reconcileSub'].closed).toBe(true);
    });

    describe('R37: Pre-execution Stale Guards & Invariant Checks (F1, F2, M15)', () => {
      it('Schedule 1: stale snapshot vs memory is dropped immediately', async () => {
        establish(3, 'AT3', 'RT3');

        const staleSnapshot = {
          epoch: 2,
          tokenVersion: 1,
          tombstone: 'LOGOUT',
          revokedEpoch: null,
          hasRawRtCookie: false,
        };

        await service['processSharedStateSnapshot'](staleSnapshot);

        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT3');
      });

      it('Schedule 2: snapshot superseded by disk sets rerunRequested (F1)', async () => {
        establish(1, 'AT1', 'RT1');
        tokenStorage.setSharedEpoch(3); // Disk moved to 3

        const snapshotE2 = {
          epoch: 2,
          tokenVersion: 1,
          tombstone: null,
          revokedEpoch: null,
          hasRawRtCookie: true,
        };

        await service['processSharedStateSnapshot'](snapshotE2);

        expect(service['rerunRequested']).toBe(true);
      });

      it('Schedule 3: isPostAwaitStateValid returns false when targetEpoch !== disk (M15)', () => {
        service['_currentEpoch'] = 4;
        tokenStorage.setSharedEpoch(3);

        // targetEpoch = 4 > disk = 3
        const isValid = service['isPostAwaitStateValid'](4, service['bootstrapGeneration']);
        expect(isValid).toBe(false);
      });

      it('Schedule 4: same-epoch hydrate when token is missing in memory triggers bootstrap (F2)', async () => {
        vi.useFakeTimers();
        try {
          tokenStorage.setSharedEpoch(2);
          tokenStorage.setTokenVersion(1);
          tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2');
          service['_currentEpoch'] = 2;
          service['_sessionState'].set('authenticated');
          tokenStorage.clearAccessToken(); // Missing token in memory!

          void service.reconcileSharedState('HYDRATE_MISSING_TOKEN');
          await vi.advanceTimersByTimeAsync(350);

          const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
          req.flush({
            mustChangePassword: false,
            accessToken: 'AT2_HYDRATED',
            refreshToken: 'RT2_NEW',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            role: 'OrchardOwner',
          });

          await vi.advanceTimersByTimeAsync(10);
          expect(tokenStorage.accessToken()).toBe('AT2_HYDRATED');
        } finally {
          vi.useRealTimers();
        }
      });
    });

    describe('R38: Drain Loop Bounded Settlement & Recovery Limits (Q17-P1, F6)', () => {
      it('Schedule 2: exceeding MAX_RECONCILE_DRAIN_ITERATIONS settles anonymous and bounds detached recovery attempts', async () => {
        vi.spyOn(tokenStorage, 'safeGetSharedEpoch').mockReturnValue(2);
        vi.spyOn(tokenStorage, 'safeReadSnapshot').mockReturnValue({
          epoch: 1,
          tokenVersion: 1,
          tombstone: null,
          revokedEpoch: null,
          hasRawRtCookie: true,
          ioError: false,
          isPartiallyCommitted: false,
        });

        await service.reconcileSharedState('BOUND_TEST');

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(service['totalRecoveryAttempts']).toBe(1);

        // A second run exceeding bounds must stop completely and not schedule further timers
        await service.reconcileSharedState('DRAIN_LIMIT_RECOVERY');
        expect(service['totalRecoveryAttempts']).toBe(1);
      });
    });

    describe('R39: T9 Atomic Login Protocol & Crash Recovery Matrix (R7-P2, R7-P3)', () => {
      it('Schedule 1: step 0 tombstone write failure aborts commit before writing cookie', () => {
        tokenStorage.setSharedEpoch(1);
        vi.spyOn(tokenStorage, 'setTombstone').mockImplementationOnce(() => {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        });

        expect(() => {
          tokenStorage.recoverSessionOnLogin({
            attemptEpoch: 1,
            refreshToken: 'RT2_UNWRITTEN',
            newAccessToken: 'AT2_UNWRITTEN',
          });
        }).toThrow('QuotaExceededError');

        expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
      });

      it('Schedule 2: crash after step 1 leaves LOGIN_IN_PROGRESS, causing readers to fail-closed', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGIN_IN_PROGRESS');
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2_ORPHAN');

        await service.bootstrap();

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      it('Schedule 4: step 6a clearTombstone failure aborts commit before step 6b (M26a, M26b)', () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setInflightMarker({
          holderId: 'tab-orphan',
          refreshingTokenVersion: 1,
          epoch: 1,
        });
        expect(tokenStorage.getInflightMarker()).not.toBeNull();

        vi.spyOn(tokenStorage, 'clearTombstone').mockImplementationOnce(() => {
          throw new DOMException('SecurityError', 'SecurityError');
        });

        expect(() => {
          tokenStorage.recoverSessionOnLogin({
            attemptEpoch: 1,
            refreshToken: 'RT2_6A',
            newAccessToken: 'AT2_6A',
          });
        }).toThrow('SecurityError');

        expect(tokenStorage.getTombstone()).toBe('LOGIN_IN_PROGRESS');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(tokenStorage.getInflightMarker()).not.toBeNull();
      });

      it('Schedule 6: crash recovery comparator cleans older epoch marker while preserving E2 cookie', async () => {
        tokenStorage.setSharedEpoch(2);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2_PRESERVED');
        tokenStorage.setInflightMarker({
          holderId: 'crashed-e1-tab',
          refreshingTokenVersion: 5,
          epoch: 1, // older epoch
        });

        const status = await tabSync.recoverFromCrash(1);

        expect(status.status).toBe('CLEAN');
        expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2_PRESERVED');
        expect(tokenStorage.getInflightMarker()).toBeNull();
      });

      it('Schedule 7b: stale attempt throws AttemptCancelledError before step 0 without modifying storage (M25)', () => {
        tokenStorage.setSharedEpoch(2);

        expect(() => {
          tokenStorage.recoverSessionOnLogin({
            attemptEpoch: 1, // Stale!
            refreshToken: 'RT_STALE',
            newAccessToken: 'AT_STALE',
          });
        }).toThrow(AttemptCancelledError);

        expect(tokenStorage.getSharedEpoch()).toBe(2);
        expect(tokenStorage.hasTombstone()).toBe(false);
      });

      it('Schedule 7c: cancelled attempt throws AttemptCancelledError before step 0', () => {
        tokenStorage.setSharedEpoch(1);

        expect(() => {
          tokenStorage.recoverSessionOnLogin({
            attemptEpoch: 1,
            validateAttempt: () => false,
            refreshToken: 'RT_CANCELLED',
            newAccessToken: 'AT_CANCELLED',
          });
        }).toThrow(AttemptCancelledError);

        expect(tokenStorage.getSharedEpoch()).toBe(1);
        expect(tokenStorage.hasTombstone()).toBe(false);
      });
    });

    describe('R40: Broadcast Handler Wire Schema Verification (R8-P1, M28)', () => {
      it('Schedule 40a: REFRESH_SUCCESS loads token and updates role/expiry for active session', () => {
        establish(2, 'AT2_OLD', 'RT2');

        tabSync['handleBroadcastMessage']({
          type: 'REFRESH_SUCCESS',
          accessToken: 'AT2_BROADCAST_FRESH',
          expiresAt: Date.now() + 900_000,
          role: 'CooperativeRepresentative',
          epoch: 2,
          tokenVersion: 2,
        });

        expect(tokenStorage.accessToken()).toBe('AT2_BROADCAST_FRESH');
        expect(service.role()).toBe('CooperativeRepresentative');
        expect(service.sessionState()).toBe('authenticated');
      });

      it('Schedule 40b: LOGOUT_COMMITTED with newEpoch field advances epoch, clears memory, and navigates to /login', () => {
        establish(1, 'AT1', 'RT1');

        tabSync['handleBroadcastMessage']({
          type: 'LOGOUT_COMMITTED',
          newEpoch: 2,
        });

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(service.currentEpoch).toBe(2);
        expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
      });

      it('Schedule 40c: SESSION_TERMINATED with optional epoch transitions anonymous and navigates to /login safely', () => {
        establish(1, 'AT1', 'RT1');

        tabSync['handleBroadcastMessage']({
          type: 'SESSION_TERMINATED',
          reason: 'ManualTerminated',
        });

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
      });
    });

    it('R41: sticky toast and login navigation on Auth.RefreshTokenReused via broadcast (R8-P1, M28)', () => {
      establish(2, 'AT2', 'RT2');

      tabSync['handleBroadcastMessage']({
        type: 'SESSION_TERMINATED',
        reason: 'Auth.RefreshTokenReused',
        epoch: 2,
      });

      expect(service.sessionState()).toBe('anonymous');
      expect(tokenStorage.accessToken()).toBeNull();
      expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
      expect(messageMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          sticky: true,
          summary: 'Cảnh báo bảo mật',
          detail:
            'Phát hiện phiên đăng nhập không an toàn hoặc token đã được sử dụng lại. Bạn đã được đăng xuất.',
        }),
      );
    });

    describe('Appendix Q17 Implementation Review r1 Fixes (Q17-P1, Q17-P2, Q17-P3)', () => {
      it('Q17-P1: same-epoch authenticated fast path with I/O error settles terminal anonymous with 0 HTTP calls', async () => {
        establish(2, 'AT2', 'RT2');
        expect(service.sessionState()).toBe('authenticated');

        vi.spyOn(tokenStorage, 'hasTombstone').mockImplementationOnce(() => {
          throw new DOMException('SecurityError', 'SecurityError');
        });

        await service.bootstrap();

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
        expect(service['rerunRequested']).toBe(false);
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      it('Q17-P2: pending local login survives harmless same-epoch window focus and visibility reconcile on clean anonymous disk', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.clearAccessToken();
        tokenStorage.clearTombstone();
        tokenStorage.clearRevokedEpoch();
        tokenStorage.deleteCookie();
        service['_sessionState'].set('anonymous');
        service['_currentEpoch'] = 1;

        // Start local login attempt
        const loginPromise = service.login({
          identifier: 'user@test.org',
          password: 'Password123!',
        });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);

        // While login is pending, harmless focus & visibility events arrive
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
        await settle();

        // Flush login response
        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_LOGIN_SURVIVED',
          refreshToken: 'RT2_LOGIN_SURVIVED',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_LOGIN_SURVIVED');
        expect(service.currentEpoch).toBe(2);
      });

      it('Q17-P2 contrast: genuine disk invalidation cancels pending login attempt', async () => {
        tokenStorage.setSharedEpoch(1);
        service['_sessionState'].set('anonymous');
        service['_currentEpoch'] = 1;

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);

        // Genuine invalidation event arrives on disk
        tokenStorage.setTombstone('ADMIN_LOGOUT');
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_tombstone',
            newValue: 'ADMIN_LOGOUT',
          }),
        );
        await settle();

        // Flush login
        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_FAIL',
          refreshToken: 'RT2_FAIL',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeInstanceOf(AttemptCancelledError);
        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
      });

      it('Q17-P3: failed refresh records exact origin epoch in poison pill, allowing clean newer session recovery on next epoch', async () => {
        establish(1, 'AT1_EXPIRED', 'RT1', -1000);

        const refreshPromise = service.refreshToken();
        refreshPromise.catch(() => undefined);
        await settle();

        const req = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        // Refresh fails with network error (status 0)
        req.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
        await settle();

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.isRevoked()).toBe(true);
        expect(tokenStorage.getRevokedAtEpoch()).toBe(1); // Exact reqEpoch recorded!

        // Now another tab commits clean session at Epoch 2
        vi.spyOn(tabSync, 'requestTokenAnswer').mockResolvedValue(null);
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTokenVersion(1);
        tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'RT2_CLEAN');
        tokenStorage.clearTombstone();
        tokenStorage.clearRevokedEpoch();
        tokenStorage.clearInflightMarker();

        // Storage event for new epoch 2
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_epoch',
            newValue: '2',
          }),
        );
        await settle();

        // Poison pill is cleared because revokedAtEpoch (1) < snapshot.epoch (2)!
        expect(tokenStorage.isRevoked()).toBe(false);

        // Tab reconciles and refreshes E2 cleanly
        const req2 = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
        expect(req2.request.body).toEqual({ refreshToken: 'RT2_CLEAN' });
        req2.flush({
          mustChangePassword: false,
          accessToken: 'AT2_RECOVERED',
          refreshToken: 'RT2_ROTATED',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await settle();

        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_RECOVERED');
        expect(service.currentEpoch).toBe(2);
      });

      it('Q17-P3 contrast: genuine poison pill for same epoch remains fail-closed', async () => {
        establish(2, 'AT2', 'RT2');
        tokenStorage.setRevoked(true, 2);
        tokenStorage.setRevokedEpoch(2);

        await service.reconcileSharedState('EVENT_STORAGE');
        await settle();

        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.isRevoked()).toBe(true);
        expect(tokenStorage.accessToken()).toBeNull();
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
      });

      // Q17-r2-P1: Tombstone co san khong phai invalidation moi
      it('Q17-r2-P1: pending login from an already logged-out tombstone survives window focus with no new invalidation', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();

        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);

        // Window focus triggers reconcile while login attempt is in flight
        window.dispatchEvent(new Event('focus'));
        await settle();

        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_AFTER_LOGOUT',
          refreshToken: 'RT2_AFTER_LOGOUT',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_AFTER_LOGOUT');
        expect(service.currentEpoch).toBe(2);
      });

      it('Q17-r2-P1 control: pending login from already logged-out tombstone without focus commits', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();

        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);
        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_NO_FOCUS',
          refreshToken: 'RT2_NO_FOCUS',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_NO_FOCUS');
        expect(service.currentEpoch).toBe(2);
      });

      it('Q17-r2-P1: pending login from pre-existing fail-closed poison pill survives focus', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('REVOKED');
        tokenStorage.setRevoked(true, 1);
        tokenStorage.setRevokedEpoch(1);
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();

        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);
        window.dispatchEvent(new Event('focus'));
        await settle();

        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_CLEARED_PILL',
          refreshToken: 'RT2_CLEARED_PILL',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_CLEARED_PILL');
        expect(tokenStorage.isRevoked()).toBe(false);
        expect(service.currentEpoch).toBe(2);
      });

      it('Q17-r2-P1 contrast: genuine new tombstone written after login starts cancels the attempt', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();

        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);

        // Genuine new invalidation: another tab writes ADMIN_LOGOUT
        tokenStorage.setTombstone('ADMIN_LOGOUT');
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_tombstone',
            newValue: 'ADMIN_LOGOUT',
          }),
        );
        await settle();

        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_FAIL',
          refreshToken: 'RT2_FAIL',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeInstanceOf(AttemptCancelledError);
        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
      });

      it('Q17-r2-P1 contrast: genuine new epoch advance written after login starts cancels the attempt', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();

        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);

        // Genuine new epoch advance on disk
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTombstone('LOGOUT');
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_epoch',
            newValue: '2',
          }),
        );
        await settle();

        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT2_FAIL_EPOCH',
          refreshToken: 'RT2_FAIL_EPOCH',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeInstanceOf(AttemptCancelledError);
        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
      });

      // Q17-r2-P2: Mat logout broadcast de lai memory epoch cu
      it('Q17-r2-P2: login after cross-tab logout with only storage fallback commits at the observed shared epoch', async () => {
        establish(1, 'AT1', 'RT1');
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();

        // LOGOUT_COMMITTED broadcast is missed! Only storage event arrives
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_epoch',
            newValue: '2',
          }),
        );
        await settle();

        expect(service.sessionState()).toBe('anonymous');
        expect(service.currentEpoch).toBe(2);

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);
        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT3_COMMITTED',
          refreshToken: 'RT3_COMMITTED',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(3);
        expect(tokenStorage.accessToken()).toBe('AT3_COMMITTED');
      });

      it('Q17-r2-P2 control: login after cross-tab logout with LOGOUT_COMMITTED broadcast commits at epoch 3', async () => {
        establish(1, 'AT1', 'RT1');
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();

        // Broadcast delivered normally
        tabSync['handleBroadcastMessage']({
          type: 'LOGOUT_COMMITTED',
          newEpoch: 2,
        });
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_epoch',
            newValue: '2',
          }),
        );
        await settle();

        expect(service.sessionState()).toBe('anonymous');
        expect(service.currentEpoch).toBe(2);

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);
        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT3_WITH_BROADCAST',
          refreshToken: 'RT3_WITH_BROADCAST',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(3);
        expect(tokenStorage.accessToken()).toBe('AT3_WITH_BROADCAST');
      });

      it('Q17-r2-P2: login after storage.clear (key === null) logout commits at the observed shared epoch', async () => {
        establish(1, 'AT1', 'RT1');
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();

        // Broadcast missed; storage.clear arrives
        window.dispatchEvent(new StorageEvent('storage', { key: null }));
        await settle();

        expect(service.sessionState()).toBe('anonymous');
        expect(service.currentEpoch).toBe(2);

        let caughtError: unknown;
        const loginPromise = service
          .login({
            identifier: 'user@test.org',
            password: 'Password123!',
          })
          .catch((err) => {
            caughtError = err;
          });
        await settle();

        const reqLogin = httpTesting.expectOne(`${api}/api/auth/login`);
        reqLogin.flush({
          mustChangePassword: false,
          accessToken: 'AT3_KEY_NULL',
          refreshToken: 'RT3_KEY_NULL',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });

        await loginPromise;
        expect(caughtError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(3);
        expect(tokenStorage.accessToken()).toBe('AT3_KEY_NULL');
      });

      it('Q17-r2-P2 control: stale terminated snapshot from older epoch does not roll back memory epoch', async () => {
        establish(2, 'AT2', 'RT2');

        // Stale terminated snapshot from epoch 1 is processed
        await service['processSharedStateSnapshot']({
          epoch: 1,
          tokenVersion: null,
          tombstone: 'LOGOUT',
          revokedEpoch: null,
          hasRawRtCookie: false,
          ioError: false,
          isPartiallyCommitted: false,
        });
        await settle();

        // Must NOT roll back or cancel E2 session
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
        expect(tokenStorage.accessToken()).toBe('AT2');
      });
    });

    describe('Appendix Q17 Implementation Review r4 Fixes (Q17-r3-P1: Attempt Ownership & Baseline Protection)', () => {
      it('Q17-r3-P1: older login failure (401) completion cannot clear newer pending login baseline; focus survives and commits', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();
        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let oldError: unknown;
        let newError: unknown;
        const first = service
          .login({ identifier: 'first@test.org', password: 'Password123!' })
          .catch((e) => {
            oldError = e;
            return null;
          });
        await settle();
        const oldReq = httpTesting.expectOne(`${api}/api/auth/login`);

        const second = service
          .login({ identifier: 'second@test.org', password: 'Password123!' })
          .catch((e) => {
            newError = e;
            return null;
          });
        await settle();
        const newReq = httpTesting.expectOne(`${api}/api/auth/login`);

        oldReq.flush(
          { status: 401, errorCode: 'User.InvalidCredentials' },
          { status: 401, statusText: 'Unauthorized' },
        );
        await first;
        expect(oldError).toBeDefined();
        expect(oldError).toBeDefined();

        window.dispatchEvent(new Event('focus'));
        await settle();

        newReq.flush({
          mustChangePassword: false,
          accessToken: 'AT2_LATEST_LOGIN',
          refreshToken: 'RT2_LATEST_LOGIN',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await second;

        expect(newError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
        expect(tokenStorage.accessToken()).toBe('AT2_LATEST_LOGIN');
      });

      it('Q17-r3-P1: older login success (obsolete 200) completion cannot clear newer pending login baseline; focus survives and commits', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();
        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let oldError: unknown;
        let newError: unknown;
        const first = service
          .login({ identifier: 'first@test.org', password: 'Password123!' })
          .catch((e) => {
            oldError = e;
            return null;
          });
        await settle();
        const oldReq = httpTesting.expectOne(`${api}/api/auth/login`);

        const second = service
          .login({ identifier: 'second@test.org', password: 'Password123!' })
          .catch((e) => {
            newError = e;
            return null;
          });
        await settle();
        const newReq = httpTesting.expectOne(`${api}/api/auth/login`);

        oldReq.flush({
          mustChangePassword: false,
          accessToken: 'AT2_OBSOLETE',
          refreshToken: 'RT2_OBSOLETE',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await first;
        expect(oldError).toBeInstanceOf(AttemptCancelledError);

        window.dispatchEvent(new Event('focus'));
        await settle();

        newReq.flush({
          mustChangePassword: false,
          accessToken: 'AT2_LATEST_2',
          refreshToken: 'RT2_LATEST_2',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await second;

        expect(newError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
        expect(tokenStorage.accessToken()).toBe('AT2_LATEST_2');
      });

      it('Q17-r3-P1 contrast: genuine new tombstone written after newer login started cancels attempt B', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();
        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let oldError: unknown;
        let newError: unknown;
        const first = service
          .login({ identifier: 'first@test.org', password: 'Password123!' })
          .catch((e) => {
            oldError = e;
            return null;
          });
        await settle();
        const oldReq = httpTesting.expectOne(`${api}/api/auth/login`);

        const second = service
          .login({ identifier: 'second@test.org', password: 'Password123!' })
          .catch((e) => {
            newError = e;
            return null;
          });
        await settle();
        const newReq = httpTesting.expectOne(`${api}/api/auth/login`);

        oldReq.flush(
          { status: 401, errorCode: 'User.InvalidCredentials' },
          { status: 401, statusText: 'Unauthorized' },
        );
        await first;
        expect(oldError).toBeDefined();

        // Genuine new tombstone written while attempt B is pending
        tokenStorage.setTombstone('CROSS_TAB_TERMINATION');
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_tombstone',
            newValue: 'CROSS_TAB_TERMINATION',
          }),
        );
        await settle();

        newReq.flush({
          mustChangePassword: false,
          accessToken: 'AT2_CANCELLED',
          refreshToken: 'RT2_CANCELLED',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await second;

        expect(newError).toBeInstanceOf(AttemptCancelledError);
        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
      });

      it('Q17-r3-P1 contrast: genuine new epoch advance written after newer login started cancels attempt B', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();
        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let oldError: unknown;
        let newError: unknown;
        const first = service
          .login({ identifier: 'first@test.org', password: 'Password123!' })
          .catch((e) => {
            oldError = e;
            return null;
          });
        await settle();
        const oldReq = httpTesting.expectOne(`${api}/api/auth/login`);

        const second = service
          .login({ identifier: 'second@test.org', password: 'Password123!' })
          .catch((e) => {
            newError = e;
            return null;
          });
        await settle();
        const newReq = httpTesting.expectOne(`${api}/api/auth/login`);

        oldReq.flush(
          { status: 401, errorCode: 'User.InvalidCredentials' },
          { status: 401, statusText: 'Unauthorized' },
        );
        await first;
        expect(oldError).toBeDefined();

        // Genuine epoch advance on disk
        tokenStorage.setSharedEpoch(2);
        tokenStorage.setTombstone('LOGOUT');
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hqscare_session_epoch',
            newValue: '2',
          }),
        );
        await settle();

        newReq.flush({
          mustChangePassword: false,
          accessToken: 'AT2_CANCELLED',
          refreshToken: 'RT2_CANCELLED',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await second;

        expect(newError).toBeInstanceOf(AttemptCancelledError);
        expect(service.sessionState()).toBe('anonymous');
        expect(tokenStorage.accessToken()).toBeNull();
      });

      it('Q17-r3-P1: pre-existing poison pill with older attempt retiring survives harmless storage event and authenticates', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('REVOKED');
        tokenStorage.setRevoked(true, 1);
        tokenStorage.setRevokedEpoch(1);
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();
        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let oldError: unknown;
        let newError: unknown;
        const first = service
          .login({ identifier: 'first@test.org', password: 'Password123!' })
          .catch((e) => {
            oldError = e;
            return null;
          });
        await settle();
        const oldReq = httpTesting.expectOne(`${api}/api/auth/login`);

        const second = service
          .login({ identifier: 'second@test.org', password: 'Password123!' })
          .catch((e) => {
            newError = e;
            return null;
          });
        await settle();
        const newReq = httpTesting.expectOne(`${api}/api/auth/login`);

        oldReq.flush(
          { status: 401, errorCode: 'User.InvalidCredentials' },
          { status: 401, statusText: 'Unauthorized' },
        );
        await first;
        expect(oldError).toBeDefined();

        // Harmless storage event with null key
        window.dispatchEvent(new StorageEvent('storage', { key: null }));
        await settle();

        newReq.flush({
          mustChangePassword: false,
          accessToken: 'AT2_PILL_SURVIVED',
          refreshToken: 'RT2_PILL_SURVIVED',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await second;

        expect(newError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(tokenStorage.accessToken()).toBe('AT2_PILL_SURVIVED');
        expect(tokenStorage.isRevoked()).toBe(false);
        expect(service.currentEpoch).toBe(2);
      });

      it('Q17-r3-P1: newer login B completes and authenticates before older login A completes; late A failure does NOT wipe B credentials', async () => {
        tokenStorage.setSharedEpoch(1);
        tokenStorage.setTombstone('LOGOUT');
        tokenStorage.deleteCookie();
        tokenStorage.clearAccessToken();
        await service.bootstrap();
        expect(service.sessionState()).toBe('anonymous');

        let oldError: unknown;
        let newError: unknown;
        const first = service
          .login({ identifier: 'first@test.org', password: 'Password123!' })
          .catch((e) => {
            oldError = e;
            return null;
          });
        await settle();
        const oldReq = httpTesting.expectOne(`${api}/api/auth/login`);

        const second = service
          .login({ identifier: 'second@test.org', password: 'Password123!' })
          .catch((e) => {
            newError = e;
            return null;
          });
        await settle();
        const newReq = httpTesting.expectOne(`${api}/api/auth/login`);

        // B responds first and authenticates
        newReq.flush({
          mustChangePassword: false,
          accessToken: 'AT2_B_FIRST',
          refreshToken: 'RT2_B_FIRST',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          role: 'OrchardOwner',
        });
        await second;
        expect(newError).toBeUndefined();
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
        expect(tokenStorage.accessToken()).toBe('AT2_B_FIRST');

        // A finishes late with 401
        oldReq.flush(
          { status: 401, errorCode: 'User.InvalidCredentials' },
          { status: 401, statusText: 'Unauthorized' },
        );
        await first;
        expect(oldError).toBeDefined();
        expect(oldError).toBeDefined();

        // Verification: B's authenticated credentials and epoch are completely unharmed
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
        expect(tokenStorage.accessToken()).toBe('AT2_B_FIRST');
        expect(tokenStorage.getTombstone()).toBeNull();
      });
    });

    describe('Appendix Q17 Evidence Review r2 Boundaries (NAV-M13-HTTP & NAV-M14-REPLAY)', () => {
      // Source reference: Navigator probe C:\Users\hhhtt\Downloads\hqscare-fe-navigator\tools\probes\auth-q17-evidence-r2-boundaries.spec.ts

      it('NAV-M13-HTTP: State Lock is released and a contender progresses while real refresh HTTP is pending', async () => {
        vi.useFakeTimers();
        const advance = async (): Promise<void> => {
          await vi.advanceTimersByTimeAsync(0);
        };
        const flightLock = 'hqscare_refresh_flight_lock';
        const stateLock = 'hqscare_shared_state_lock';

        try {
          establish(1, 'fixture-access-e1', 'fixture-refresh-e1');
          const run = service.refreshToken(null, true);
          await advance();
          const pending = httpTesting.expectOne(`${api}/api/auth/refresh-token`);
          try {
            expect(held.has(flightLock)).toBe(true);
            expect(held.has(stateLock)).toBe(false);
            let contenderCompleted = false;
            const contender = tabSync.acquireSharedStateLock(() => {
              contenderCompleted = true;
            });
            await advance();
            expect(contenderCompleted).toBe(true);
            await contender;
          } finally {
            pending.flush({
              mustChangePassword: false,
              accessToken: 'fixture-access-rotated-e1',
              refreshToken: 'fixture-refresh-rotated-e1',
              expiresAt: new Date(Date.now() + 900_000).toISOString(),
              role: 'OrchardOwner',
            });
            await run;
          }
        } finally {
          vi.useRealTimers();
        }
      });

      it('NAV-M14-REPLAY: clean E2 login after refresh completion but before delivery cannot replay an E1 request', async () => {
        vi.useFakeTimers();
        const advance = async (): Promise<void> => {
          await vi.advanceTimersByTimeAsync(0);
        };
        const protectedUrl = `${api}/api/account/me`;
        const flightLock = 'hqscare_refresh_flight_lock';
        const stateLock = 'hqscare_shared_state_lock';

        try {
          establish(1, 'fixture-access-e1', 'fixture-refresh-e1');
          let releaseDelivery = (): void => {
            throw new Error('Delivery checkpoint is not initialized');
          };
          const delivery = new Promise<void>((resolve) => {
            releaseDelivery = resolve;
          });
          let checkpointReached = false;
          const originalRefresh = service.refreshToken.bind(service);
          vi.spyOn(service, 'refreshToken').mockImplementation(async (...args) => {
            const result = await originalRefresh(...args);
            checkpointReached = true;
            await delivery;
            return result;
          });
          const logout = vi.spyOn(service, 'logout');
          let errorCaught: unknown = null;
          http.get(protectedUrl).subscribe({
            error: (error: unknown) => {
              errorCaught = error;
            },
          });
          const initial = httpTesting.expectOne(protectedUrl);
          expect(initial.request.context.get(ORIGIN_SESSION_EPOCH)).toBe(1);
          initial.flush({}, { status: 401, statusText: 'Unauthorized' });
          await advance();
          httpTesting.expectOne(`${api}/api/auth/refresh-token`).flush({
            mustChangePassword: false,
            accessToken: 'fixture-access-rotated-e1',
            refreshToken: 'fixture-refresh-rotated-e1',
            expiresAt: new Date(Date.now() + 900_000).toISOString(),
            role: 'OrchardOwner',
          });
          await advance();
          expect(checkpointReached).toBe(true);
          expect(held.has(stateLock)).toBe(false);
          expect(held.has(flightLock)).toBe(false);

          const login = service.login({
            identifier: 'fixture@example.test',
            password: 'fixture-password',
          });
          await advance();
          httpTesting.expectOne(`${api}/api/auth/login`).flush({
            mustChangePassword: false,
            accessToken: 'fixture-access-local-e2',
            refreshToken: 'fixture-refresh-local-e2',
            expiresAt: new Date(Date.now() + 900_000).toISOString(),
            role: 'OrchardOwner',
          });
          await login;
          expect(service.currentEpoch).toBe(2);
          expect(tokenStorage.getSharedEpoch()).toBe(2);
          expect(tokenStorage.getTombstone()).toBeNull();
          expect(tokenStorage.getRevokedEpoch()).toBeNull();
          expect(tokenStorage.isRevoked()).toBe(false);
          releaseDelivery();
          await advance();
          const replays = httpTesting.match(protectedUrl);
          try {
            if (replays.length > 0) {
              expect(replays[0].request.context.get(ORIGIN_SESSION_EPOCH)).toBe(1);
              expect(replays[0].request.headers.get('Authorization')).toBe(
                'Bearer fixture-access-local-e2',
              );
            }
            expect(replays).toHaveLength(0);
            expect(errorCaught).toBeInstanceOf(SessionDiscardedError);
            expect(logout).not.toHaveBeenCalled();
            expect(service.sessionState()).toBe('authenticated');
            expect(tokenStorage.accessToken()).toBe('fixture-access-local-e2');
          } finally {
            for (const replay of replays) replay.flush({});
          }
        } finally {
          vi.useRealTimers();
        }
      });
    });

    describe('R1 Toast Readiness & Session Ownership (R1)', () => {
      it('suppresses toast when dictionary readiness fails with all-failed', () => {
        const languageService = TestBed.inject(LanguageService);
        vi.spyOn(languageService, 'waitForSettlement').mockReturnValue(
          of({ status: 'all-failed', lang: 'vi', requestId: 1 }),
        );

        service['scheduleToast'](
          () =>
            messageMock.add({
              severity: 'error',
              summary: 'Suppressed',
            }),
          { originEpoch: 1 },
        );

        expect(messageMock.add).not.toHaveBeenCalled();
      });

      it('suppresses toast when dictionary readiness times out or returns null', () => {
        const languageService = TestBed.inject(LanguageService);
        vi.spyOn(languageService, 'waitForSettlement').mockReturnValue(
          throwError(() => new Error('Settlement timeout')),
        );

        service['scheduleToast'](
          () =>
            messageMock.add({
              severity: 'error',
              summary: 'Suppressed',
            }),
          { originEpoch: 1 },
        );

        expect(messageMock.add).not.toHaveBeenCalled();
      });

      it('suppresses E1 toast when session advances to E2 while waiting for settlement', () => {
        establish(1, 'AT1', 'RT1');
        const languageService = TestBed.inject(LanguageService);
        const settlementSubject = new Subject<SettlementState>();
        vi.spyOn(languageService, 'waitForSettlement').mockReturnValue(settlementSubject);

        service['scheduleToast'](
          () =>
            messageMock.add({
              severity: 'warn',
              summary: 'E1 Notice',
            }),
          { originEpoch: 1 },
        );

        // While dictionary is loading, session transitions to E2
        establish(2, 'AT2', 'RT2');

        // Settlement finishes
        settlementSubject.next({ status: 'target-success', lang: 'vi', requestId: 1 });

        // Toast must be discarded because originEpoch (1) !== currentEpoch (2)
        expect(messageMock.add).not.toHaveBeenCalled();
      });

      it('preserves isLogout exception allowing logout error toast even after local session clear', () => {
        establish(1, 'AT1', 'RT1');
        const languageService = TestBed.inject(LanguageService);
        const settlementSubject = new Subject<SettlementState>();
        vi.spyOn(languageService, 'waitForSettlement').mockReturnValue(settlementSubject);

        service['scheduleToast'](
          () =>
            messageMock.add({
              severity: 'warn',
              summary: 'Logout Error',
            }),
          { isLogout: true },
        );

        // Local session clear advances epoch
        tokenStorage.setSharedEpoch(2);
        service['_currentEpoch'] = 2;

        // Settlement finishes
        settlementSubject.next({ status: 'target-success', lang: 'vi', requestId: 1 });

        expect(messageMock.add).toHaveBeenCalledWith(
          expect.objectContaining({ summary: 'Logout Error' }),
        );
      });

      describe('Real Loader Terminal Boundaries and Epoch Call-Site Wiring', () => {
        function setupRealHttpLoader() {
          TestBed.resetTestingModule();
          routerMock = { navigate: vi.fn().mockResolvedValue(true) };
          messageMock = { add: vi.fn<(msg?: unknown) => void>() };

          TestBed.configureTestingModule({
            providers: [
              provideHttpClient(),
              provideHttpClientTesting(),
              provideRouter([]),
              provideApiConfiguration(api),
              provideTranslateService({
                fallbackLang: 'vi',
                loader: provideTranslateHttpLoader({
                  prefix: '/i18n/',
                  suffix: '.json',
                  failOnError: true,
                }),
              }),
              { provide: Router, useValue: routerMock },
              { provide: MessageService, useValue: messageMock },
              {
                provide: TabSyncService,
                useValue: {
                  setLocalTokenProvider: vi.fn(),
                  messages$: new Subject<AuthBroadcastMessage>(),
                  reconcileSignal$: new Subject<void>(),
                  acquireSharedStateLock: async (fn: () => unknown) => fn(),
                  clearInflightMarkerIfOwned: vi.fn(),
                  ngOnDestroy: vi.fn(),
                },
              },
            ],
          });

          service = TestBed.inject(AuthService);
          tokenStorage = TestBed.inject(TokenStorageService);
          tabSync = TestBed.inject(TabSyncService);
          httpTesting = TestBed.inject(HttpTestingController);
          const language = TestBed.inject(LanguageService);

          return {
            auth: service,
            language,
            http: httpTesting,
            messages: messageMock,
            storage: tokenStorage,
            router: routerMock,
          };
        }

        it('real loader all-failed terminates toast and late explicit recovery never revives it', () => {
          const { auth, language, http, messages } = setupRealHttpLoader();
          language.setLanguage('en');
          const action = vi.fn();
          auth['scheduleToast'](action);
          http.expectOne('/i18n/vi.json').flush('failed', { status: 500, statusText: 'Failed' });
          http.expectOne('/i18n/en.json').flush('failed', { status: 500, statusText: 'Failed' });
          for (const req of http.match('/i18n/vi.json')) {
            req.flush('failed', { status: 500, statusText: 'Failed' });
          }
          expect(language.lastSettlement()?.status).toBe('all-failed');
          expect(action).not.toHaveBeenCalled();
          expect(messages.add).toHaveBeenCalledTimes(1);
          language.setLanguage('en');
          http.expectOne('/i18n/en.json').flush(REGRESSION_TRANSLATIONS);
          expect(action).not.toHaveBeenCalled();
          auth.ngOnDestroy();
          http.verify();
        });

        it('real pending loader timeout terminates toast before late success', () => {
          const { auth, language, http } = setupRealHttpLoader();
          language.setLanguage('en');
          const action = vi.fn();
          vi.useFakeTimers();
          try {
            auth['scheduleToast'](action);
            vi.advanceTimersByTime(2000);
            expect(action).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1001);
            expect(action).not.toHaveBeenCalled();
            http.expectOne('/i18n/vi.json').flush(REGRESSION_TRANSLATIONS);
            http.expectOne('/i18n/en.json').flush(REGRESSION_TRANSLATIONS);
            expect(action).not.toHaveBeenCalled();
          } finally {
            vi.useRealTimers();
          }
          auth.ngOnDestroy();
          http.verify();
        });

        it('discards delayed E1 expired toast after E2 epoch is established during real handleRefreshError', async () => {
          const { auth, language, http, storage, messages, router } = setupRealHttpLoader();
          storage.setSharedEpoch(1);
          auth['_currentEpoch'] = 1;
          language.setLanguage('en');

          await auth['handleRefreshError'](
            new HttpErrorResponse({
              status: 401,
              error: { errorCode: 'Auth.InvalidRefreshToken' },
            }),
            1,
          );
          expect(auth.sessionState()).toBe('anonymous');
          expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
          expect(messages.add).not.toHaveBeenCalled();

          storage.setSharedEpoch(2);
          auth['_currentEpoch'] = 2;
          auth['_sessionState'].set('authenticated');

          http.expectOne('/i18n/vi.json').flush(REGRESSION_TRANSLATIONS);
          http.expectOne('/i18n/en.json').flush(REGRESSION_TRANSLATIONS);

          expect(messages.add).not.toHaveBeenCalled();
          expect(auth.currentEpoch).toBe(2);
          auth.ngOnDestroy();
          http.verify();
        });

        it('real delayed current-epoch expired warning survives own revocation and redirect is immediate', async () => {
          const { auth, language, http, storage, messages, router } = setupRealHttpLoader();
          storage.setSharedEpoch(1);
          auth['_currentEpoch'] = 1;
          language.setLanguage('en');

          await auth['handleRefreshError'](
            new HttpErrorResponse({
              status: 401,
              error: { errorCode: 'Auth.InvalidRefreshToken' },
            }),
            1,
          );
          expect(auth.sessionState()).toBe('anonymous');
          expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
          expect(messages.add).not.toHaveBeenCalled();

          http.expectOne('/i18n/vi.json').flush(REGRESSION_TRANSLATIONS);
          http.expectOne('/i18n/en.json').flush(REGRESSION_TRANSLATIONS);

          expect(messages.add).toHaveBeenCalledWith(
            expect.objectContaining({
              summary: 'Phiên đăng nhập hết hạn',
            }),
          );
          auth.ngOnDestroy();
          http.verify();
        });

        it('real delayed logout exception survives epoch advancement', () => {
          const { auth, language, http, storage, messages } = setupRealHttpLoader();
          language.setLanguage('en');
          const action = vi.fn(() => {
            messages.add({
              severity: 'warn',
              summary: 'Logout Error',
            });
          });
          auth['scheduleToast'](action, { originEpoch: 1, isLogout: true });
          storage.setSharedEpoch(2);
          auth['_currentEpoch'] = 2;
          http.expectOne('/i18n/vi.json').flush(REGRESSION_TRANSLATIONS);
          http.expectOne('/i18n/en.json').flush(REGRESSION_TRANSLATIONS);
          expect(action).toHaveBeenCalledTimes(1);
          expect(messages.add).toHaveBeenCalledWith(
            expect.objectContaining({ summary: 'Logout Error' }),
          );
          auth.ngOnDestroy();
          http.verify();
        });
      });
    });

    describe('Password Recovery E1 / E2 Session Boundary Regression', () => {
      it('in-flight password-reset/confirm receiving 401 after E2 login does NOT trigger refresh or wipe E2 session (ADR-FE-006, FE-015)', async () => {
        service['_sessionState'].set('anonymous');
        service['_currentEpoch'] = 1;

        const context = new HttpContext().set(
          RESET_REQUEST_OWNERSHIP,
          () => service.sessionState() === 'anonymous' && service.currentEpoch === 1,
        );

        http
          .post(
            `${api}/api/auth/password-reset/confirm`,
            {
              email: 'user@example.test',
              code: '123456',
              newPassword: 'NewPassword123!',
            },
            { context },
          )
          .subscribe({ error: () => undefined });
        await settle();

        const req = httpTesting.expectOne(`${api}/api/auth/password-reset/confirm`);
        expect(req.request.headers.has('Authorization')).toBe(false);

        // While request is in-flight, new session E2 logs in
        establish(2, 'AT2', 'RT2');

        // E1 confirm returns 401
        req.flush(
          { errorCode: 'Auth.InvalidPasswordResetCode', status: 401 },
          { status: 401, statusText: 'Unauthorized' },
        );
        await settle();

        // Must not trigger refresh interceptor or wipe E2 session
        expect(httpTesting.match(`${api}/api/auth/refresh-token`)).toHaveLength(0);
        expect(tokenStorage.accessToken()).toBe('AT2');
        expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
        expect(tokenStorage.getSharedEpoch()).toBe(2);
        expect(tokenStorage.getTombstone()).toBeNull();
        expect(tokenStorage.isRevoked()).toBe(false);
        expect(service.sessionState()).toBe('authenticated');
        expect(routerMock.navigate).not.toHaveBeenCalledWith(['/auth/login']);
      });

      it('in-flight password-reset/confirm receiving 500 after E2 login suppresses error toast via RESET_REQUEST_OWNERSHIP and preserves E2 session (FE-019, FE-020)', async () => {
        service['_sessionState'].set('anonymous');
        service['_currentEpoch'] = 1;

        const context = new HttpContext().set(
          RESET_REQUEST_OWNERSHIP,
          () => service.sessionState() === 'anonymous' && service.currentEpoch === 1,
        );

        http
          .post(
            `${api}/api/auth/password-reset/confirm`,
            {
              email: 'user@example.test',
              code: '123456',
              newPassword: 'NewPassword123!',
            },
            { context },
          )
          .subscribe({ error: () => undefined });
        await settle();

        const req = httpTesting.expectOne(`${api}/api/auth/password-reset/confirm`);

        // Establish E2 while request is in-flight
        establish(2, 'AT2', 'RT2');

        req.flush(
          {
            errorCode: 'Common.UnexpectedError',
            status: 500,
            traceId: 'trace-500-recovery-e1',
          },
          { status: 500, statusText: 'Internal Server Error' },
        );
        await settle();

        // Stale error toast is suppressed
        expect(messageMock.add).not.toHaveBeenCalled();
        expect(tokenStorage.accessToken()).toBe('AT2');
        expect(service.sessionState()).toBe('authenticated');
      });

      it('in-flight password-reset/request receiving 500 after E2 login suppresses error toast via RESET_REQUEST_OWNERSHIP (FE-019, FE-020)', async () => {
        service['_sessionState'].set('anonymous');
        service['_currentEpoch'] = 1;

        const context = new HttpContext().set(
          RESET_REQUEST_OWNERSHIP,
          () => service.sessionState() === 'anonymous' && service.currentEpoch === 1,
        );

        http
          .post(
            `${api}/api/auth/password-reset/request`,
            { email: 'user@example.test' },
            { context },
          )
          .subscribe({ error: () => undefined });
        await settle();

        const req = httpTesting.expectOne(`${api}/api/auth/password-reset/request`);

        // Establish E2 while request is in-flight
        establish(2, 'AT2', 'RT2');

        req.flush(
          {
            errorCode: 'Common.UnexpectedError',
            status: 500,
            traceId: 'trace-500-request-e1',
          },
          { status: 500, statusText: 'Internal Server Error' },
        );
        await settle();

        // Stale error toast is suppressed
        expect(messageMock.add).not.toHaveBeenCalled();
        expect(tokenStorage.accessToken()).toBe('AT2');
        expect(service.sessionState()).toBe('authenticated');
      });

      it('in-flight password-reset/request receiving 202 after E2 login does NOT touch E2 credentials or storage', async () => {
        service['_sessionState'].set('anonymous');
        service['_currentEpoch'] = 1;

        const context = new HttpContext().set(
          RESET_REQUEST_OWNERSHIP,
          () => service.sessionState() === 'anonymous' && service.currentEpoch === 1,
        );

        http
          .post(
            `${api}/api/auth/password-reset/request`,
            { email: 'user@example.test' },
            { context },
          )
          .subscribe({ next: () => undefined });
        await settle();

        const req = httpTesting.expectOne(`${api}/api/auth/password-reset/request`);

        // Establish E2 while request is in-flight
        establish(2, 'AT2', 'RT2');

        req.flush({}, { status: 202, statusText: 'Accepted' });
        await settle();

        expect(tokenStorage.accessToken()).toBe('AT2');
        expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('RT2');
        expect(service.sessionState()).toBe('authenticated');
        expect(service.currentEpoch).toBe(2);
      });
    });
  });
});
