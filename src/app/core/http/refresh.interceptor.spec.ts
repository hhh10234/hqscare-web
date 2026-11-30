import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import {
  HAS_BEEN_REPLAYED,
  ORIGIN_SESSION_EPOCH,
  SKIP_REFRESH,
  WORKER_PORTAL_BEARER_TOKEN,
  WORKER_PORTAL_REQUIRED_SCHEME,
} from '@core/constants/http-context.constants';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { environment } from '@env/environment';
import { bearerInterceptor } from './bearer.interceptor';
import { refreshInterceptor } from './refresh.interceptor';

describe('refreshInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let tokenStorage: TokenStorageService;
  let authServiceMock: {
    currentEpoch: number;
    refreshToken: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    authServiceMock = {
      currentEpoch: 1,
      refreshToken: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([refreshInterceptor, bearerInterceptor])),
        provideHttpClientTesting(),
        TokenStorageService,
        { provide: AuthService, useValue: authServiceMock },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.setSharedEpoch(1);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('should catch 401 on protected API, refresh token and replay request successfully', async () => {
    tokenStorage.setAccessToken('initial-token');
    authServiceMock.refreshToken.mockImplementation(async () => {
      tokenStorage.setAccessToken('new-refreshed-token');
      return 'new-refreshed-token';
    });

    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let responseData: unknown = null;
    http.get(targetUrl).subscribe((res) => {
      responseData = res;
    });

    // Initial request gets 401
    const req1 = httpTesting.expectOne(targetUrl);
    expect(req1.request.headers.get('Authorization')).toBe('Bearer initial-token');
    req1.flush({ errorCode: 'Auth.Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    // Wait microtask for refresh
    await new Promise((r) => setTimeout(r, 10));

    expect(authServiceMock.refreshToken).toHaveBeenCalledTimes(1);

    // Replay request with new token
    const req2 = httpTesting.expectOne(targetUrl);
    expect(req2.request.headers.get('Authorization')).toBe('Bearer new-refreshed-token');
    req2.flush({ id: 'user-1', name: 'Test User' });

    expect(responseData).toEqual({ id: 'user-1', name: 'Test User' });
  });

  it('should NOT refresh token when request has SKIP_REFRESH context', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    const context = new HttpContext().set(SKIP_REFRESH, true);

    let errorReceived: unknown = null;
    http.get(targetUrl, { context }).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(authServiceMock.refreshToken).not.toHaveBeenCalled();
    expect(errorReceived).toBeTruthy();
  });

  it('should NOT refresh token for excluded auth endpoints (login, register, refresh-token, reset-request, reset-confirm)', () => {
    const refreshUrl = `${environment.apiBaseUrl}/api/auth/refresh-token`;
    const resetRequestUrl = `${environment.apiBaseUrl}/api/auth/password-reset/request`;
    const resetConfirmUrl = `${environment.apiBaseUrl}/api/auth/password-reset/confirm`;

    http.post(refreshUrl, {}).subscribe({
      error: () => {
        // Expected
      },
    });
    const req1 = httpTesting.expectOne(refreshUrl);
    req1.flush({}, { status: 401, statusText: 'Unauthorized' });

    http.post(resetRequestUrl, {}).subscribe({
      error: () => {
        // Expected
      },
    });
    const req2 = httpTesting.expectOne(resetRequestUrl);
    req2.flush({}, { status: 401, statusText: 'Unauthorized' });

    http.post(resetConfirmUrl, {}).subscribe({
      error: () => {
        // Expected
      },
    });
    const req3 = httpTesting.expectOne(resetConfirmUrl);
    req3.flush({}, { status: 401, statusText: 'Unauthorized' });

    const accessResetUrl = `${environment.apiBaseUrl}/api/auth/access-reset/confirm`;
    http.post(accessResetUrl, {}).subscribe({
      error: () => {
        // Expected: an invalid link must not trigger session refresh.
      },
    });
    httpTesting.expectOne(accessResetUrl).flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(authServiceMock.refreshToken).not.toHaveBeenCalled();
  });

  it('should enforce max 1 replay: if replayed request returns 401 again, trigger logout and do not refresh twice', async () => {
    tokenStorage.setAccessToken('token-1');
    authServiceMock.refreshToken.mockImplementation(async () => {
      tokenStorage.setAccessToken('token-2');
      return 'token-2';
    });

    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let errorReceived: unknown = null;
    http.get(targetUrl).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    // 1st attempt -> 401
    const req1 = httpTesting.expectOne(targetUrl);
    req1.flush({}, { status: 401, statusText: 'Unauthorized' });

    await new Promise((r) => setTimeout(r, 10));

    expect(authServiceMock.refreshToken).toHaveBeenCalledTimes(1);

    // 2nd attempt (replay) -> 401 again
    const req2 = httpTesting.expectOne(targetUrl);
    req2.flush({}, { status: 401, statusText: 'Unauthorized' });

    await new Promise((r) => setTimeout(r, 10));

    // Must NOT call refreshToken again, must call logout
    expect(authServiceMock.refreshToken).toHaveBeenCalledTimes(1);
    expect(authServiceMock.logout).toHaveBeenCalledTimes(1);
    expect(errorReceived).toBeTruthy();
  });

  it('should immediately fail-closed and trigger logout if request context already has HAS_BEEN_REPLAYED flag', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    const context = new HttpContext().set(HAS_BEEN_REPLAYED, true);

    let errorReceived: unknown = null;
    http.get(targetUrl, { context }).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(authServiceMock.refreshToken).not.toHaveBeenCalled();
    expect(authServiceMock.logout).toHaveBeenCalledTimes(1);
    expect(errorReceived).toBeTruthy();
  });

  it('should discard request and throw SessionDiscardedError if epoch changed or tombstone exists before refresh', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    const context = new HttpContext().set(ORIGIN_SESSION_EPOCH, 1);

    // Simulate epoch advanced to 2 in storage
    tokenStorage.setSharedEpoch(2);

    let errorReceived: unknown = null;
    http.get(targetUrl, { context }).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(authServiceMock.refreshToken).not.toHaveBeenCalled();
    expect(errorReceived).toBeInstanceOf(SessionDiscardedError);
  });

  it('should discard replay and throw SessionDiscardedError if session changed during refresh', async () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    const context = new HttpContext().set(ORIGIN_SESSION_EPOCH, 1);

    authServiceMock.refreshToken.mockImplementation(async () => {
      // Simulate logout during refresh: shared epoch changed to 2 and tombstone set
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setTombstone('LOGOUT');
      return 'new-token';
    });

    let errorReceived: unknown = null;
    http.get(targetUrl, { context }).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });

    await new Promise((r) => setTimeout(r, 10));

    expect(errorReceived).toBeInstanceOf(SessionDiscardedError);
    // No replay request should have been dispatched!
    httpTesting.expectNone(targetUrl);
  });

  it('never triggers User refreshToken or logout when a Worker Portal endpoint returns 401', () => {
    tokenStorage.setAccessToken('owner-user-jwt');
    const workerUrl = `${environment.apiBaseUrl}/api/worker-portal/tasks/task-1`;
    const context = new HttpContext()
      .set(WORKER_PORTAL_REQUIRED_SCHEME, 'WorkerTask')
      .set(WORKER_PORTAL_BEARER_TOKEN, 'worker-task-jwt');

    let receivedStatus = 0;
    http.get(workerUrl, { context }).subscribe({
      error: (err: unknown) => {
        if (err && typeof err === 'object' && 'status' in err && typeof err.status === 'number') {
          receivedStatus = err.status;
        }
      },
    });

    const req = httpTesting.expectOne(workerUrl);
    req.flush(
      { errorCode: 'WorkerPortal.CredentialRejected', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(receivedStatus).toBe(401);
    expect(authServiceMock.refreshToken).not.toHaveBeenCalled();
    expect(authServiceMock.logout).not.toHaveBeenCalled();
    httpTesting.expectNone(workerUrl);
  });
});
