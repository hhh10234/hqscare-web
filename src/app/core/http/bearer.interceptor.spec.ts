import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import {
  LOGOUT_CREDENTIAL_SNAPSHOT,
  ORIGIN_SESSION_EPOCH,
  WORKER_PORTAL_BEARER_TOKEN,
  WORKER_PORTAL_REQUIRED_SCHEME,
} from '@core/constants/http-context.constants';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { environment } from '@env/environment';
import { bearerInterceptor } from './bearer.interceptor';
import { WorkerPortalAuthIsolationError } from './utils/http-url.util';

describe('bearerInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let tokenStorage: TokenStorageService;

  beforeEach(() => {
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    const mockAuthService = {
      currentEpoch: 3,
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([bearerInterceptor])),
        provideHttpClientTesting(),
        TokenStorageService,
        { provide: AuthService, useValue: mockAuthService },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('should attach Authorization Bearer header for target API url when token exists', () => {
    tokenStorage.setAccessToken('valid-jwt-token');

    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    http.get(targetUrl).subscribe();

    const req = httpTesting.expectOne(targetUrl);
    expect(req.request.headers.get('Authorization')).toBe('Bearer valid-jwt-token');
    expect(req.request.context.get(ORIGIN_SESSION_EPOCH)).toBe(3);
    req.flush({});
  });

  it('should NOT attach Authorization header for relative URL in dev environment', () => {
    tokenStorage.setAccessToken('valid-jwt-token');

    // In dev, environment.apiBaseUrl is https://localhost:54021.
    // Relative URL /api/account/me resolves to page origin (e.g. http://localhost:4200), so origin mismatches
    http.get('/api/account/me').subscribe();

    const req = httpTesting.expectOne('/api/account/me');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('should NOT attach Authorization header for excluded endpoints: login, register, refresh-token, password-reset', () => {
    tokenStorage.setAccessToken('valid-jwt-token');

    const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
    const registerUrl = `${environment.apiBaseUrl}/api/auth/register`;
    const refreshUrl = `${environment.apiBaseUrl}/api/auth/refresh-token`;
    const resetRequestUrl = `${environment.apiBaseUrl}/api/auth/password-reset/request`;
    const resetConfirmUrl = `${environment.apiBaseUrl}/api/auth/password-reset/confirm`;

    http.post(loginUrl, {}).subscribe();
    const req1 = httpTesting.expectOne(loginUrl);
    expect(req1.request.headers.has('Authorization')).toBe(false);
    req1.flush({});

    http.post(registerUrl, {}).subscribe();
    const req2 = httpTesting.expectOne(registerUrl);
    expect(req2.request.headers.has('Authorization')).toBe(false);
    req2.flush({});

    http.post(refreshUrl, {}).subscribe();
    const req3 = httpTesting.expectOne(refreshUrl);
    expect(req3.request.headers.has('Authorization')).toBe(false);
    req3.flush({});

    http.post(resetRequestUrl, {}).subscribe();
    const req4 = httpTesting.expectOne(resetRequestUrl);
    expect(req4.request.headers.has('Authorization')).toBe(false);
    req4.flush({});

    http.post(resetConfirmUrl, {}).subscribe();
    const req5 = httpTesting.expectOne(resetConfirmUrl);
    expect(req5.request.headers.has('Authorization')).toBe(false);
    req5.flush({});

    // UC-009 mailbox link redemption is public: the session of whoever opens the link is never sent.
    const accessResetUrl = `${environment.apiBaseUrl}/api/auth/access-reset/confirm`;
    http.post(accessResetUrl, {}).subscribe();
    const req6 = httpTesting.expectOne(accessResetUrl);
    expect(req6.request.headers.has('Authorization')).toBe(false);
    req6.flush({});
  });

  it('should attach Bearer header from snapshot for logout request', () => {
    tokenStorage.clearAccessToken(); // Memory token is already cleared in Phase 1

    const logoutUrl = `${environment.apiBaseUrl}/api/auth/logout`;
    const context = new HttpContext().set(LOGOUT_CREDENTIAL_SNAPSHOT, {
      accessToken: 'snapshot-jwt-token',
      refreshToken: 'snapshot-rt-token',
    });

    http.post(logoutUrl, {}, { context }).subscribe();

    const req = httpTesting.expectOne(logoutUrl);
    expect(req.request.headers.get('Authorization')).toBe('Bearer snapshot-jwt-token');
    req.flush({});
  });

  it('should NOT attach Authorization header for non-target URLs (assets, external domains)', () => {
    tokenStorage.setAccessToken('valid-jwt-token');

    http.get('https://external-api.com/api/data').subscribe();
    const reqExt = httpTesting.expectOne('https://external-api.com/api/data');
    expect(reqExt.request.headers.has('Authorization')).toBe(false);
    reqExt.flush({});

    const assetUrl = `${environment.apiBaseUrl}/assets/logo.png`;
    http.get(assetUrl).subscribe();
    const reqAsset = httpTesting.expectOne(assetUrl);
    expect(reqAsset.request.headers.has('Authorization')).toBe(false);
    reqAsset.flush({});
  });

  it('sends ZERO Authorization header and zero User epoch on Worker Portal bootstrap even when User is authenticated', () => {
    tokenStorage.setAccessToken('owner-user-jwt-token');

    const bootstrapUrl = `${environment.apiBaseUrl}/api/worker-portal/bootstrap`;
    const context = new HttpContext().set(WORKER_PORTAL_REQUIRED_SCHEME, 'bootstrap');

    http.post(bootstrapUrl, { invitationToken: 'tok' }, { context }).subscribe();

    const req = httpTesting.expectOne(bootstrapUrl);
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.context.get(ORIGIN_SESSION_EPOCH)).toBeNull();
    req.flush({});
  });

  it('fails closed when Worker Portal bootstrap lacks bootstrap scheme or carries a bearer token', () => {
    tokenStorage.setAccessToken('owner-user-jwt-token');
    const bootstrapUrl = `${environment.apiBaseUrl}/api/worker-portal/bootstrap`;

    let missingSchemeError: unknown = null;
    http.post(bootstrapUrl, { invitationToken: 'tok' }).subscribe({
      error: (err: unknown) => {
        missingSchemeError = err;
      },
    });
    httpTesting.expectNone(bootstrapUrl);
    expect(missingSchemeError).toBeInstanceOf(WorkerPortalAuthIsolationError);

    let rogueTokenError: unknown = null;
    const rogueContext = new HttpContext()
      .set(WORKER_PORTAL_REQUIRED_SCHEME, 'bootstrap')
      .set(WORKER_PORTAL_BEARER_TOKEN, 'worker-token');
    http.post(bootstrapUrl, { invitationToken: 'tok' }, { context: rogueContext }).subscribe({
      error: (err: unknown) => {
        rogueTokenError = err;
      },
    });
    httpTesting.expectNone(bootstrapUrl);
    expect(rogueTokenError).toBeInstanceOf(WorkerPortalAuthIsolationError);
  });

  it('attaches ONLY Worker token for matching scheme and rejects scheme/token/origin mismatches fail-closed', () => {
    tokenStorage.setAccessToken('owner-user-jwt-token');

    const joinUrl = `${environment.apiBaseUrl}/api/worker-portal/tasks/task-1/join`;
    const joinContext = new HttpContext()
      .set(WORKER_PORTAL_REQUIRED_SCHEME, 'WorkerJoin')
      .set(WORKER_PORTAL_BEARER_TOKEN, 'worker-join-jwt');
    http.post(joinUrl, {}, { context: joinContext }).subscribe();

    const joinReq = httpTesting.expectOne(joinUrl);
    expect(joinReq.request.headers.get('Authorization')).toBe('Bearer worker-join-jwt');
    expect(joinReq.request.context.get(ORIGIN_SESSION_EPOCH)).toBeNull();
    joinReq.flush({});

    const detailUrl = `${environment.apiBaseUrl}/api/worker-portal/tasks/task-1`;
    let schemeMismatchError: unknown = null;
    http.get(detailUrl, { context: joinContext }).subscribe({
      error: (err: unknown) => {
        schemeMismatchError = err;
      },
    });
    httpTesting.expectNone(detailUrl);
    expect(schemeMismatchError).toBeInstanceOf(WorkerPortalAuthIsolationError);

    const noTokenContext = new HttpContext().set(WORKER_PORTAL_REQUIRED_SCHEME, 'WorkerTask');
    let missingTokenError: unknown = null;
    http.get(detailUrl, { context: noTokenContext }).subscribe({
      error: (err: unknown) => {
        missingTokenError = err;
      },
    });
    httpTesting.expectNone(detailUrl);
    expect(missingTokenError).toBeInstanceOf(WorkerPortalAuthIsolationError);

    const evilUrl = 'https://evil.example.com/api/worker-portal/tasks/task-1';
    const taskContext = new HttpContext()
      .set(WORKER_PORTAL_REQUIRED_SCHEME, 'WorkerTask')
      .set(WORKER_PORTAL_BEARER_TOKEN, 'worker-task-jwt');
    let evilOriginError: unknown = null;
    http.get(evilUrl, { context: taskContext }).subscribe({
      error: (err: unknown) => {
        evilOriginError = err;
      },
    });
    httpTesting.expectNone(evilUrl);
    expect(evilOriginError).toBeInstanceOf(WorkerPortalAuthIsolationError);
  });
});
