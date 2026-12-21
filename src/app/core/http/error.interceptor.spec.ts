import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
  INSPECTION_OPTIONAL_CARE_SCHEDULE,
  IS_LOGOUT_REQUEST,
  ORIGIN_SESSION_EPOCH,
  RESET_REQUEST_OWNERSHIP,
  SKIP_REFRESH,
  WORKER_PORTAL_BEARER_TOKEN,
  WORKER_PORTAL_REQUIRED_SCHEME,
} from '@core/constants/http-context.constants';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { LanguageService } from '@core/i18n/language.service';
import { SettlementState } from '@core/i18n/models/language.model';
import { environment } from '@env/environment';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { bearerInterceptor } from './bearer.interceptor';
import { errorInterceptor } from './error.interceptor';
import { HandledHttpError, isProblemDetails, ValidationErrors } from './utils/http-error.util';
import { refreshInterceptor } from './refresh.interceptor';
import { API_ERROR_CODES } from './api-error-codes';
import {
  BACKEND_ERROR_MESSAGES,
  PASSWORD_CHANGE_REQUIRED_DETAIL_SENTINEL,
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
  PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY,
} from './constants/http-error.constants';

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
const enContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/en.json'), 'utf-8');
const viDict: Record<string, unknown> = JSON.parse(viContent);
const enDict: Record<string, unknown> = JSON.parse(enContent);

function lookupDict(dict: Record<string, unknown>, key: string): string | null {
  const direct = dict[key];
  if (typeof direct === 'string') {
    return direct;
  }
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (typeof current === 'object' && current !== null && part in current) {
      current = Reflect.get(current, part);
    } else {
      return null;
    }
  }
  return typeof current === 'string' ? current : null;
}

function interpolate(template: string, params?: Record<string, unknown>): string {
  if (!params) return template;
  let res = template;
  for (const [k, v] of Object.entries(params)) {
    res = res.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
  }
  return res;
}

describe('errorInterceptor & Interceptor Chain Integration', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let tokenStorage: TokenStorageService;
  let routerMock: { navigate: ReturnType<typeof vi.fn> };
  let messageServiceMock: { add: ReturnType<typeof vi.fn> };
  let authServiceMock: {
    currentEpoch: number;
    refreshToken: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let mockTranslate: { instant: ReturnType<typeof vi.fn> };
  let mockLanguageService: { waitForSettlement: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    routerMock = {
      navigate: vi.fn().mockResolvedValue(true),
    };

    messageServiceMock = {
      add: vi.fn(),
    };

    authServiceMock = {
      currentEpoch: 1,
      refreshToken: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    };

    mockTranslate = {
      instant: vi.fn((key: string, params?: Record<string, unknown>) => {
        if (key === 'Account Locked') return 'Account Locked';
        if (key === 'Temporary Lock') return 'Khóa tạm thời';
        if (key === 'You do not have permission to perform this action.') return 'Forbidden';
        if (key === 'Too Many Requests') return 'Too Many Requests';
        if (key === 'Please try again in {{seconds}} seconds.')
          return `Please try again after ${params?.['seconds']} seconds.`;
        if (key === 'Sign Out Error') return 'Logout Failed';
        if (key === 'Server sign out failed (Trace ID: {{traceId}}). Local session was cleared.')
          return `Logout failed (${params?.['traceId']})`;
        if (key === 'Server sign out failed. Local session was cleared.') return 'Logout failed';
        if (key === 'Security Warning') return 'Security Warning';
        if (key === 'Insecure session detected or refresh token reused. You have been signed out.')
          return 'Token reused';
        if (key === ' (Trace ID: {{traceId}})') return ` (Mã vết: ${params?.['traceId']})`;
        if (key === 'Forbidden') return 'Forbidden';
        if (key === 'Internal server error. Please try again later.') return 'Lỗi máy chủ';
        if (key === 'Could not connect to server. Please check your network connection.')
          return 'Không thể kết nối máy chủ';
        if (key === 'An unexpected error occurred.') return 'Lỗi không xác định';
        return key;
      }),
    };

    mockLanguageService = {
      waitForSettlement: vi.fn().mockReturnValue(
        of<SettlementState>({
          status: 'target-success',
          lang: 'vi',
          requestId: 1,
        }),
      ),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
        ),
        provideHttpClientTesting(),
        TokenStorageService,
        { provide: Router, useValue: routerMock },
        { provide: MessageService, useValue: messageServiceMock },
        { provide: AuthService, useValue: authServiceMock },
        { provide: TranslateService, useValue: mockTranslate },
        { provide: LanguageService, useValue: mockLanguageService },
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

  describe('optional inspection care schedule', () => {
    const url =
      environment.apiBaseUrl + '/api/orchards/alpha/care-schedule?pageNumber=1&pageSize=100';
    const unavailable = { status: 503, statusText: 'Unavailable' };
    let context: HttpContext;
    beforeEach(() => {
      context = new HttpContext().set(INSPECTION_OPTIONAL_CARE_SCHEDULE, true);
    });

    it.each([0, 500, 503, 599])(
      'keeps HTTP %i metadata without a deferred toast',
      async (status) => {
        const settlement = new Subject<SettlementState>();
        mockLanguageService.waitForSettlement.mockReturnValue(settlement);
        const pending = firstValueFrom(http.get(url, { context }));
        const req = httpTesting.expectOne(url);
        const problem = { status, errorCode: 'Unknown.ScheduleFailure', traceId: 'schedule-trace' };
        if (status === 0) req.error(new ProgressEvent('error'));
        else req.flush(problem, { status, statusText: 'Unavailable' });
        await expect(pending).rejects.toBeInstanceOf(HandledHttpError);
        await expect(pending).rejects.toMatchObject(
          status === 0 ? { status, problem: { status } } : { ...problem, problem },
        );
        expect(messageServiceMock.add).not.toHaveBeenCalled();
        settlement.next({ status: 'target-success', lang: 'vi', requestId: 1 });
        expect(messageServiceMock.add).not.toHaveBeenCalled();
      },
    );

    it('still reports the concurrent schedule page failure once', async () => {
      const lookup = firstValueFrom(http.get(url, { context }));
      const page = firstValueFrom(http.get(url));
      httpTesting
        .expectOne((r) => r.url === url && r.context.get(INSPECTION_OPTIONAL_CARE_SCHEDULE))
        .flush({}, unavailable);
      await expect(lookup).rejects.toBeInstanceOf(HandledHttpError);
      const toastCountBeforePageResponse = messageServiceMock.add.mock.calls.length;
      httpTesting.expectOne(url).flush({}, unavailable);
      await expect(page).rejects.toBeInstanceOf(HandledHttpError);
      expect(toastCountBeforePageResponse).toBe(0);
      expect(messageServiceMock.add).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['POST', url, 503],
      ['GET', url.replace('care-schedule', 'zones'), 503],
      ['GET', url.replace('care-schedule', 'care-schedule/details'), 503],
      ['GET', url, 600],
    ] as const)('reports %s %s HTTP %i despite the flag', async (method, target, status) => {
      const pending = firstValueFrom(http.request(method, target, { context }));
      httpTesting.expectOne(target).flush({}, { status, statusText: 'Failure' });
      await expect(pending).rejects.toMatchObject({ status });
      expect(messageServiceMock.add).toHaveBeenCalledTimes(1);
    });

    it.each([403, 429])('preserves HTTP %i notifications', async (status) => {
      const pending = firstValueFrom(http.get(url, { context }));
      httpTesting
        .expectOne(url)
        .flush({}, { status, statusText: 'Denied', headers: { 'Retry-After': '0' } });
      await expect(pending).rejects.toMatchObject(
        status === 429 ? { status, retryAfter: 0 } : { status },
      );
      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({ summary: status === 403 ? 'Forbidden' : 'Too Many Requests' }),
      );
    });

    it('passes an unrefreshed 401 through unchanged', async () => {
      const pending = firstValueFrom(http.get(url, { context: context.set(SKIP_REFRESH, true) }));
      httpTesting.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
      await expect(pending).rejects.toBeInstanceOf(HttpErrorResponse);
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });

    it('refreshes once and leaves a replayed 503 inline', async () => {
      authServiceMock.refreshToken.mockResolvedValue('replay-fixture');
      const pending = firstValueFrom(http.get(url, { context }));
      httpTesting.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
      await Promise.resolve();
      httpTesting.expectOne(url).flush({}, unavailable);
      await expect(pending).rejects.toMatchObject({ status: 503 });
      expect(authServiceMock.refreshToken).toHaveBeenCalledTimes(1);
      expect(authServiceMock.logout).not.toHaveBeenCalled();
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });

    it('discards a lookup from an earlier epoch', async () => {
      const pending = firstValueFrom(http.get(url, { context }));
      tokenStorage.setSharedEpoch(2);
      httpTesting.expectOne(url).flush({}, unavailable);
      await expect(pending).rejects.toBeInstanceOf(SessionDiscardedError);
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });
  });

  it.each([400, 403, 404, 429, 500])(
    'normalizes a file problem before HTTP %s classification',
    async (status) => {
      const url = `${environment.apiBaseUrl}/api/coordination-documents/test`;
      const body = new Blob(['problem'], { type: 'application/problem+json' });
      Object.defineProperty(body, 'text', {
        value: () =>
          Promise.resolve(
            JSON.stringify({
              status,
              title: 'File problem',
              errorCode: 'CoordinationDocument.NotFound',
              traceId: 'blob-trace',
              validationErrors: [
                { propertyName: 'FileName', errorCode: 'Invalid', errorMessage: 'Invalid file' },
              ],
            }),
          ),
      });
      const pending = firstValueFrom(
        http.get(url, {
          responseType: 'blob',
          context: new HttpContext().set(FEATURE_FORM_ERRORS, true),
        }),
      ).catch((error: unknown) => error);
      httpTesting
        .expectOne(url)
        .flush(body, { status, statusText: 'Failed', headers: { 'Retry-After': '0' } });
      const error = await pending;
      if (status === 400 || status === 404) {
        expect(error).toBeInstanceOf(HttpErrorResponse);
        if (!(error instanceof HttpErrorResponse)) throw new Error('Expected HTTP error');
        expect(error.error).toMatchObject({
          errorCode: 'CoordinationDocument.NotFound',
          traceId: 'blob-trace',
        });
        expect(error.headers.get('Retry-After')).toBe('0');
        expect(messageServiceMock.add).not.toHaveBeenCalled();
      } else {
        expect(error).toBeInstanceOf(HandledHttpError);
        if (!(error instanceof HandledHttpError)) throw new Error('Expected handled error');
        expect(error.traceId).toBe('blob-trace');
        expect(error.status).toBe(status);
        if (status === 429) expect(error.retryAfter).toBe(0);
      }
    },
  );
  it('rechecks ownership after an asynchronous Blob decode', async () => {
    let owned = true;
    /** Completes the deferred body decode. @param value - Serialized problem. */
    let release: (value: string) => void = () => undefined;
    const text = new Promise<string>((resolve) => {
      release = resolve;
    });
    const body = new Blob(['problem']);
    Object.defineProperty(body, 'text', { value: () => text });
    const url = `${environment.apiBaseUrl}/api/coordination-documents/test`;
    const pending = firstValueFrom(
      http.get(url, {
        responseType: 'blob',
        context: new HttpContext()
          .set(FEATURE_FORM_ERRORS, true)
          .set(FEATURE_REQUEST_OWNERSHIP, () => owned),
      }),
    ).catch((error: unknown) => error);
    httpTesting.expectOne(url).flush(body, { status: 403, statusText: 'Forbidden' });
    owned = false;
    release(JSON.stringify({ status: 403, title: 'Forbidden', traceId: 'stale' }));
    expect(await pending).toBeInstanceOf(HandledHttpError);
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });
  it('preserves refresh and replay before normalizing the final Blob failure', async () => {
    tokenStorage.setAccessToken('expired-fixture');
    authServiceMock.refreshToken.mockImplementation(async () => {
      tokenStorage.setAccessToken('refreshed-fixture');
      return 'refreshed-fixture';
    });
    const url = `${environment.apiBaseUrl}/api/input-documents/InputCampaign/test/doc`;
    const pending = firstValueFrom(
      http.get(url, {
        responseType: 'blob',
        context: new HttpContext().set(FEATURE_FORM_ERRORS, true),
      }),
    ).catch((error: unknown) => error);
    httpTesting
      .expectOne(url)
      .flush(new Blob(['unauthorized']), { status: 401, statusText: 'Unauthorized' });
    await vi.waitFor(() => expect(authServiceMock.refreshToken).toHaveBeenCalledTimes(1));
    const replay = httpTesting.expectOne(url);
    expect(replay.request.headers.has('Authorization')).toBe(true);
    const body = new Blob(['problem']);
    Object.defineProperty(body, 'text', {
      value: () =>
        Promise.resolve(
          JSON.stringify({
            status: 404,
            errorCode: 'CoordinationDocument.NotFound',
            traceId: 'replayed-file',
          }),
        ),
    });
    replay.flush(body, { status: 404, statusText: 'Not Found' });
    const error = await pending;
    expect(error).toBeInstanceOf(HttpErrorResponse);
    if (!(error instanceof HttpErrorResponse)) throw new Error('Expected replay failure');
    expect(error.error).toMatchObject({ traceId: 'replayed-file' });
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });
  it('drops a file error from a superseded session after body decoding', async () => {
    /** Completes decoding after the shared epoch advances. @param value - Body text. */
    let release: (value: string) => void = () => undefined;
    const body = new Blob(['problem']);
    Object.defineProperty(body, 'text', {
      value: () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    });
    const url = `${environment.apiBaseUrl}/api/input-documents/test`;
    const pending = firstValueFrom(
      http.get(url, {
        responseType: 'blob',
        context: new HttpContext().set(FEATURE_FORM_ERRORS, true).set(ORIGIN_SESSION_EPOCH, 1),
      }),
    ).catch((error: unknown) => error);
    httpTesting.expectOne(url).flush(body, { status: 500, statusText: 'Error' });
    tokenStorage.setSharedEpoch(2);
    release(JSON.stringify({ status: 500, traceId: 'obsolete' }));
    expect(await pending).toBeInstanceOf(SessionDiscardedError);
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });
  it('preserves malformed Blob status fallback and leaves non-opt-in blobs unread', async () => {
    const url = `${environment.apiBaseUrl}/api/input-documents/test`;
    const body = new Blob(['not JSON']);
    const text = vi.fn().mockResolvedValue('not JSON');
    Object.defineProperty(body, 'text', { value: text });
    const first = firstValueFrom(
      http.get(url, {
        responseType: 'blob',
        context: new HttpContext().set(FEATURE_FORM_ERRORS, true),
      }),
    ).catch((error: unknown) => error);
    httpTesting.expectOne(url).flush(body, { status: 404, statusText: 'Not Found' });
    const error = await first;
    expect(error).toBeInstanceOf(HttpErrorResponse);
    if (!(error instanceof HttpErrorResponse)) throw new Error('Expected fallback');
    expect(error.status).toBe(404);
    expect(error.error).toBe(body);
    const second = firstValueFrom(http.get(url, { responseType: 'blob' })).catch(
      (failure: unknown) => failure,
    );
    httpTesting.expectOne(url).flush(body, { status: 500, statusText: 'Error' });
    expect(await second).toBeInstanceOf(HandledHttpError);
    expect(text).toHaveBeenCalledTimes(1);
  });
  it('delegates opt-in feature business errors without a global toast', () => {
    let received: unknown;
    http
      .put(
        `${environment.apiBaseUrl}/api/units/test`,
        {},
        { context: new HttpContext().set(FEATURE_FORM_ERRORS, true) },
      )
      .subscribe({
        error: (error: unknown) => {
          received = error;
        },
      });
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/units/test`)
      .flush(
        { errorCode: 'Unit.CodeAlreadyExists', traceId: 'trace' },
        { status: 409, statusText: 'Conflict' },
      );
    expect(received).toBeInstanceOf(HttpErrorResponse);
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });

  it('discards stale-session feature errors before delegating them to a form', () => {
    let received: unknown;
    const context = new HttpContext().set(FEATURE_FORM_ERRORS, true).set(ORIGIN_SESSION_EPOCH, 1);
    http.put(`${environment.apiBaseUrl}/api/units/test`, {}, { context }).subscribe({
      error: (error: unknown) => {
        received = error;
      },
    });
    tokenStorage.setSharedEpoch(2);
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/units/test`)
      .flush({ errorCode: 'Common.ConcurrencyConflict' }, { status: 409, statusText: 'Conflict' });
    expect(received).toBeInstanceOf(SessionDiscardedError);
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });

  it.each([400, 404, 409])('preserves the complete opt-in HTTP error for status %s', (status) => {
    let received: unknown;
    http
      .get(`${environment.apiBaseUrl}/api/input-campaigns/test`, {
        context: new HttpContext().set(FEATURE_FORM_ERRORS, true),
      })
      .subscribe({
        error: (error: unknown) => {
          received = error;
        },
      });
    const body = {
      errorCode: 'Common.ValidationFailed',
      traceId: 'feature-trace',
      validationErrors: [{ field: 'items[1].estimatedUnitPrice', code: 'Common.InvalidInputType' }],
    };
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/input-campaigns/test`)
      .flush(body, { status, statusText: 'Business error' });
    expect(received).toBeInstanceOf(HttpErrorResponse);
    if (!(received instanceof HttpErrorResponse)) throw new Error('Expected raw HTTP error');
    expect(received.error).toEqual(body);
    expect(received.status).toBe(status);
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });

  it.each(['before', 'after', 'throws'])('suppresses stale feature notifications: %s', (timing) => {
    const settlement = new Subject<SettlementState>();
    mockLanguageService.waitForSettlement.mockReturnValue(settlement);
    let owned = timing !== 'before';
    const context = new HttpContext().set(FEATURE_REQUEST_OWNERSHIP, () => {
      if (timing === 'throws') throw new Error('Unmounted');
      return owned;
    });
    let received: unknown;
    http.get(`${environment.apiBaseUrl}/api/input-campaigns`, { context }).subscribe({
      error: (error: unknown) => {
        received = error;
      },
    });
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/input-campaigns`)
      .flush({}, { status: 500, statusText: 'Error' });
    expect(received).toBeInstanceOf(HandledHttpError);
    owned = false;
    settlement.next({ status: 'target-success', lang: 'vi', requestId: 1 });
    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(routerMock.navigate).not.toHaveBeenCalled();
  });

  it('displays an owned feature notification after language settlement', () => {
    const settlement = new Subject<SettlementState>();
    mockLanguageService.waitForSettlement.mockReturnValue(settlement);
    const context = new HttpContext().set(FEATURE_REQUEST_OWNERSHIP, () => true);
    http
      .get(`${environment.apiBaseUrl}/api/input-campaigns`, { context })
      .subscribe({ error: () => undefined });
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/input-campaigns`)
      .flush({}, { status: 500, statusText: 'Error' });
    expect(messageServiceMock.add).not.toHaveBeenCalled();
    settlement.next({ status: 'target-success', lang: 'vi', requestId: 1 });
    expect(messageServiceMock.add).toHaveBeenCalledTimes(1);
  });

  it('should pass normal successful response through when epoch matches', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let responseData: unknown = null;

    http.get(targetUrl).subscribe((res) => {
      responseData = res;
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush({ id: 1, name: 'Alice' });

    expect(responseData).toEqual({ id: 1, name: 'Alice' });
  });

  it('should discard successful response with SessionDiscardedError if epoch changed in storage during request', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    const context = new HttpContext().set(ORIGIN_SESSION_EPOCH, 1);

    let errorReceived: unknown = null;
    http.get(targetUrl, { context }).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    // Advance shared epoch in storage to simulate concurrent logout
    tokenStorage.setSharedEpoch(2);

    const req = httpTesting.expectOne(targetUrl);
    req.flush({ id: 1 });

    expect(errorReceived).toBeInstanceOf(SessionDiscardedError);
  });

  it('should show error toast on 403 Forbidden without redirecting to /403 and rethrow HandledHttpError', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/admin/users`;
    let errorReceived: unknown = null;

    http.get(targetUrl).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush({ title: 'Forbidden', status: 403 }, { status: 403, statusText: 'Forbidden' });

    expect(routerMock.navigate).not.toHaveBeenCalledWith(['/403']);
    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Forbidden',
      }),
    );
    expect(errorReceived).toBeInstanceOf(HandledHttpError);
    if (errorReceived instanceof HandledHttpError) {
      expect(errorReceived.status).toBe(403);
    }
  });

  it('should show account locked toast on 403 with errorCode User.AccountLocked', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;

    http.get(targetUrl).subscribe({
      error: () => {
        // Expected
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      {
        errorCode: 'User.AccountLocked',
        detail: 'Tài khoản của bạn đã bị khóa',
        status: 403,
      },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Account Locked',
      }),
    );
  });

  it('should show warning toast and throw HandledHttpError on 403 User.AccountLockedTemporarily at login endpoint without redirecting to /403', () => {
    const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
    let errorReceived: unknown = null;

    http.post(loginUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(loginUrl);
    req.flush(
      { errorCode: 'User.AccountLockedTemporarily', status: 403, traceId: 'tr-lock-temp' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(routerMock.navigate).not.toHaveBeenCalled();
    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Khóa tạm thời',
      }),
    );
    expect(errorReceived).toBeInstanceOf(HandledHttpError);
    if (errorReceived instanceof HandledHttpError) {
      expect(errorReceived.status).toBe(403);
      expect(errorReceived.errorCode).toBe('User.AccountLockedTemporarily');
      expect(errorReceived.traceId).toBe('tr-lock-temp');
    }
  });

  it('should fall back safely when primary key is missing and never show raw translation key in toast summary for 403 User.AccountLockedTemporarily', () => {
    const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
    let errorReceived: unknown = null;

    mockTranslate.instant.mockImplementation((key: string) => {
      if (key === 'Temporary Lock') {
        return 'Tài khoản bị khóa tạm thời';
      }
      return key; // Simulates missing key behavior where ngx-translate returns key
    });

    http.post(loginUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(loginUrl);
    req.flush(
      { errorCode: 'User.AccountLockedTemporarily', status: 403, traceId: 'tr-fallback-test' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Tài khoản bị khóa tạm thời',
      }),
    );
    expect(messageServiceMock.add).not.toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'errors.auth.accountLockedTempSummary',
      }),
    );
    expect(errorReceived).toBeInstanceOf(HandledHttpError);
  });

  describe('Production Dictionary Keys & Fallback Verification (R2.1)', () => {
    it('should verify production dictionaries contain all error keys used by error.interceptor', () => {
      const requiredKeys = [
        'Account Locked',
        'Temporary Lock',
        'Sign Out Error',
        'Server sign out failed. Local session was cleared.',
        'Security Warning',
        'Insecure session detected or refresh token reused. You have been signed out.',
        'Synchronization Timeout',
        'Multi-tab session synchronization timed out. Please retry manually or sign in again.',
        'You do not have permission to perform this action.',
        'Data conflict.',
        'Too Many Requests',
        'Please try again in {{seconds}} seconds.',
        'Could not connect to server. Please check your network connection.',
        'Internal server error. Please try again later.',
        'An unexpected error occurred.',
        PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY,
        PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
      ];

      for (const key of requiredKeys) {
        const viVal = lookupDict(viDict, key);
        expect(viVal, `Key "${key}" missing from vi.json`).toBeTruthy();
        expect(typeof viVal).toBe('string');
        expect(viVal?.length).toBeGreaterThan(0);
      }

      // en.json is empty {} per the new English sentence key convention
      expect(enDict).toEqual({});
    });

    it('should produce toast messages from real production vi.json without leaking raw keys', () => {
      mockTranslate.instant.mockImplementation((key: string, params?: Record<string, unknown>) => {
        const val = lookupDict(viDict, key);
        if (val) {
          return interpolate(val, params);
        }
        return key;
      });

      const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
      http.post(loginUrl, {}).subscribe({ error: () => undefined });

      const req = httpTesting.expectOne(loginUrl);
      req.flush(
        { errorCode: 'User.AccountLockedTemporarily', status: 403, traceId: 'tr-vi-prod' },
        { status: 403, statusText: 'Forbidden' },
      );

      const expectedSummary = lookupDict(viDict, 'Temporary Lock');
      const expectedDetailPrefix = lookupDict(
        viDict,
        'Account is temporarily locked due to multiple failed login attempts. Please try again later.',
      );
      expect(typeof expectedDetailPrefix === 'string').toBe(true);
      const safeDetailPrefix = typeof expectedDetailPrefix === 'string' ? expectedDetailPrefix : '';

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warn',
          summary: expectedSummary,
          detail: expect.stringContaining(safeDetailPrefix),
        }),
      );
      expect(messageServiceMock.add).not.toHaveBeenCalledWith(
        expect.objectContaining({
          summary: expect.stringMatching(/^errors\./),
        }),
      );
    });

    it('should produce toast messages in English when en dictionary is empty without leaking raw keys', () => {
      mockTranslate.instant.mockImplementation((key: string, params?: Record<string, unknown>) => {
        return interpolate(key, params);
      });

      const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
      http.post(loginUrl, {}).subscribe({ error: () => undefined });

      const req = httpTesting.expectOne(loginUrl);
      req.flush(
        { errorCode: 'User.AccountLockedTemporarily', status: 403, traceId: 'tr-en-prod' },
        { status: 403, statusText: 'Forbidden' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warn',
          summary: 'Temporary Lock',
          detail: expect.stringContaining(
            'Account is temporarily locked due to multiple failed login attempts. Please try again later.',
          ),
        }),
      );
      expect(messageServiceMock.add).not.toHaveBeenCalledWith(
        expect.objectContaining({
          summary: expect.stringMatching(/^errors\./),
        }),
      );
      expect(messageServiceMock.add).not.toHaveBeenCalledWith(
        expect.objectContaining({
          summary: 'Khóa tạm thời',
        }),
      );
    });

    it('should fall back to general status key and unexpected error when errorCode is not mapped, without raw keys or hardcoded text', () => {
      mockTranslate.instant.mockImplementation((key: string, params?: Record<string, unknown>) => {
        return interpolate(key, params);
      });

      const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
      http.get(targetUrl).subscribe({ error: () => undefined });

      const req = httpTesting.expectOne(targetUrl);
      req.flush(
        { errorCode: 'Unknown.UnmappedError', status: 403, traceId: 'tr-fb-en' },
        { status: 403, statusText: 'Forbidden' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'You do not have permission to perform this action.',
          detail: expect.stringContaining('You do not have permission to perform this action.'),
        }),
      );
      expect(messageServiceMock.add).not.toHaveBeenCalledWith(
        expect.objectContaining({
          summary: expect.stringMatching(/^errors\./),
        }),
      );
      expect(messageServiceMock.add).not.toHaveBeenCalledWith(
        expect.objectContaining({
          summary: 'Khóa tạm thời',
        }),
      );
    });
  });

  it('should show error toast and throw HandledHttpError on 403 User.AccountLocked at login endpoint without redirecting to /403', () => {
    const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
    let errorReceived: unknown = null;

    http.post(loginUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(loginUrl);
    req.flush(
      { errorCode: 'User.AccountLocked', status: 403, traceId: 'tr-lock-perm' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(routerMock.navigate).not.toHaveBeenCalled();
    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Account Locked',
      }),
    );
    expect(errorReceived).toBeInstanceOf(HandledHttpError);
    if (errorReceived instanceof HandledHttpError) {
      expect(errorReceived.status).toBe(403);
      expect(errorReceived.errorCode).toBe('User.AccountLocked');
    }
  });

  it('should rethrow ValidationErrors without toast on 400 Bad Request with validationErrors array', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let errorReceived: unknown = null;

    http.post(targetUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      {
        status: 400,
        title: 'Validation Failed',
        traceId: 'tr-val-400',
        errorCode: 'Common.ValidationFailed',
        validationErrors: [
          { field: 'email', code: 'User.Email.Invalid', message: 'Email is invalid' },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(errorReceived).toBeInstanceOf(ValidationErrors);
    if (errorReceived instanceof ValidationErrors) {
      expect(errorReceived.traceId).toBe('tr-val-400');
      expect(errorReceived.validationErrors).toEqual([
        { field: 'email', code: 'User.Email.Invalid', message: 'Email is invalid' },
      ]);
    }
  });

  it('should rethrow ValidationErrors without toast on 400 Bad Request with errors map', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let errorReceived: unknown = null;

    http.post(targetUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      {
        status: 400,
        title: 'Validation Failed',
        traceId: 'tr-val-map',
        errors: {
          password: ['Password too short'],
        },
      },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(errorReceived).toBeInstanceOf(ValidationErrors);
    if (errorReceived instanceof ValidationErrors) {
      expect(errorReceived.validationErrors).toEqual([
        { field: 'password', message: 'Password too short' },
      ]);
    }
  });

  it('should rethrow ProblemDetails without toast on 400 Bad Request without validation errors', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let errorReceived: unknown = null;

    http.post(targetUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      {
        status: 400,
        title: 'Bad Request',
        errorCode: 'Common.InvalidState',
        detail: 'Cannot perform operation in current state',
        traceId: 'tr-state-400',
      },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(errorReceived).not.toBeInstanceOf(ValidationErrors);
    expect(errorReceived).not.toBeInstanceOf(HandledHttpError);
    expect(isProblemDetails(errorReceived)).toBe(true);
  });

  it('should rethrow ProblemDetails without toast or navigation on 401 at /api/auth/login', () => {
    const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
    let errorReceived: unknown = null;

    http.post(loginUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(loginUrl);
    req.flush(
      {
        status: 401,
        title: 'Unauthorized',
        errorCode: 'User.InvalidCredentials',
        traceId: 'tr-login-401',
      },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(routerMock.navigate).not.toHaveBeenCalled();
    expect(isProblemDetails(errorReceived)).toBe(true);
  });

  it('should bypass toast and rethrow ProblemDetails on 409 Conflict at /api/auth/register', () => {
    const registerUrl = `${environment.apiBaseUrl}/api/auth/register`;
    let errorReceived: unknown = null;

    http.post(registerUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(registerUrl);
    req.flush(
      {
        status: 409,
        title: 'Conflict',
        errorCode: 'User.EmailAlreadyExists',
        traceId: 'tr-reg-409',
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(isProblemDetails(errorReceived)).toBe(true);
    if (isProblemDetails(errorReceived)) {
      expect(errorReceived.errorCode).toBe('User.EmailAlreadyExists');
    }
  });

  it('should show toast and throw HandledHttpError on 409 Conflict at non-register endpoint', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let errorReceived: unknown = null;

    http.post(targetUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      {
        status: 409,
        title: 'Conflict',
        errorCode: 'Resource.Conflict',
        traceId: 'tr-conflict-other',
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(messageServiceMock.add).toHaveBeenCalled();
    expect(errorReceived).toBeInstanceOf(HandledHttpError);
    if (errorReceived instanceof HandledHttpError) {
      expect(errorReceived.status).toBe(409);
    }
  });

  it('leaves login conflict to the login message and preserves status and trace', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/auth/login`;
    const received = vi.fn();
    http.post(targetUrl, {}).subscribe({ error: received });
    httpTesting
      .expectOne(targetUrl)
      .flush(
        { errorCode: 'Unknown.Conflict', traceId: 'login-conflict-sentinel' },
        { status: 409, statusText: 'Conflict' },
      );
    expect(received).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        status: 409,
        traceId: 'login-conflict-sentinel',
      }),
    );
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });

  it('should ignore non-API 403 (e.g. /i18n/vi.json) without error handling', () => {
    http.get('/i18n/vi.json').subscribe({
      error: () => {
        // Expected
      },
    });

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush({}, { status: 403, statusText: 'Forbidden' });

    expect(routerMock.navigate).not.toHaveBeenCalled();
    expect(messageServiceMock.add).not.toHaveBeenCalled();
  });

  it('should parse Retry-After header on 429 and show toast with exact seconds (including 0)', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let errorReceived: unknown = null;

    http.get(targetUrl).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      { title: 'Too Many Requests', status: 429, traceId: 'tr-429-0' },
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '0' },
      },
    );

    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Too Many Requests',
        detail: 'Please try again after 0 seconds.',
      }),
    );
    expect(errorReceived).toBeInstanceOf(HandledHttpError);
    if (errorReceived instanceof HandledHttpError) {
      expect(errorReceived.status).toBe(429);
      expect(errorReceived.retryAfter).toBe(0);
      expect(errorReceived.traceId).toBe('tr-429-0');
    }
  });

  it('should parse Retry-After header with positive seconds (e.g. 45s) on 429 and throw HandledHttpError', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let errorReceived: unknown = null;

    http.get(targetUrl).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      { title: 'Too Many Requests', status: 429 },
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '45' },
      },
    );

    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Too Many Requests',
        detail: 'Please try again after 45 seconds.',
      }),
    );
    expect(errorReceived).toBeInstanceOf(HandledHttpError);
    if (errorReceived instanceof HandledHttpError) {
      expect(errorReceived.status).toBe(429);
      expect(errorReceived.retryAfter).toBe(45);
    }
  });

  it('should centrally toast 429 on /api/auth/login and /api/auth/register and throw HandledHttpError', () => {
    const loginUrl = `${environment.apiBaseUrl}/api/auth/login`;
    let loginErr: unknown = null;
    http.post(loginUrl, {}).subscribe({
      error: (err: unknown) => {
        loginErr = err;
      },
    });
    httpTesting
      .expectOne(loginUrl)
      .flush(
        { status: 429, title: 'Too Many Requests' },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '60' } },
      );
    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Too Many Requests',
        detail: 'Please try again after 60 seconds.',
      }),
    );
    expect(loginErr).toBeInstanceOf(HandledHttpError);
    if (loginErr instanceof HandledHttpError) {
      expect(loginErr.retryAfter).toBe(60);
    }

    messageServiceMock.add.mockClear();

    const registerUrl = `${environment.apiBaseUrl}/api/auth/register`;
    let regErr: unknown = null;
    http.post(registerUrl, {}).subscribe({
      error: (err: unknown) => {
        regErr = err;
      },
    });
    httpTesting
      .expectOne(registerUrl)
      .flush(
        { status: 429, title: 'Too Many Requests' },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '15' } },
      );
    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Too Many Requests',
        detail: 'Please try again after 15 seconds.',
      }),
    );
    expect(regErr).toBeInstanceOf(HandledHttpError);
    if (regErr instanceof HandledHttpError) {
      expect(regErr.retryAfter).toBe(15);
    }
  });

  it('should completely bypass error.interceptor for /api/auth/refresh-token and rethrow raw HttpErrorResponse without toast', () => {
    const refreshUrl = `${environment.apiBaseUrl}/api/auth/refresh-token`;
    let errorReceived: unknown = null;

    http.post(refreshUrl, {}).subscribe({
      error: (err: unknown) => {
        errorReceived = err;
      },
    });

    httpTesting
      .expectOne(refreshUrl)
      .flush(
        { errorCode: 'Common.TooManyRequests', status: 429 },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '30' } },
      );

    // No global toast
    expect(messageServiceMock.add).not.toHaveBeenCalled();
    // Raw HttpErrorResponse rethrown unmolested
    expect(errorReceived).toBeInstanceOf(HttpErrorResponse);
    if (errorReceived instanceof HttpErrorResponse) {
      expect(errorReceived.status).toBe(429);
      expect(errorReceived.headers.get('Retry-After')).toBe('30');
    }
  });

  it('shows a safe toast on logout failure even when trace metadata is present', () => {
    const logoutUrl = `${environment.apiBaseUrl}/api/auth/logout`;
    const context = new HttpContext().set(IS_LOGOUT_REQUEST, true);

    http.post(logoutUrl, {}, { context }).subscribe({
      error: () => {
        // Expected
      },
    });

    const req = httpTesting.expectOne(logoutUrl);
    req.flush(
      {
        errorCode: 'Auth.ServerLogoutFailed',
        traceId: 'trace-xyz-789',
        status: 500,
      },
      { status: 500, statusText: 'Server Error' },
    );

    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Logout Failed',
        detail: expect.stringMatching(/^(?!.*trace-xyz-789).+$/),
      }),
    );
  });

  it('should suppress toast and navigation on 401 Auth.RefreshTokenReused for refresh endpoint (auth.service handles it)', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/auth/refresh-token`;

    http.post(targetUrl, {}).subscribe({
      error: () => {
        // Expected
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      {
        errorCode: 'Auth.RefreshTokenReused',
        status: 401,
      },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(routerMock.navigate).not.toHaveBeenCalled();
  });

  it('should show security warning and navigate to /auth/login on 401 Auth.RefreshTokenReused for non-refresh endpoint', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    const context = new HttpContext().set(SKIP_REFRESH, true);

    http.get(targetUrl, { context }).subscribe({
      error: () => {
        // Expected
      },
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(
      {
        errorCode: 'Auth.RefreshTokenReused',
        status: 401,
      },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Security Warning',
      }),
    );
    expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('keeps security navigation even when feature notification ownership has ended', () => {
    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    const context = new HttpContext()
      .set(SKIP_REFRESH, true)
      .set(FEATURE_FORM_ERRORS, true)
      .set(FEATURE_REQUEST_OWNERSHIP, () => false);
    let received: unknown;
    http.get(targetUrl, { context }).subscribe({
      error: (error: unknown) => {
        received = error;
      },
    });
    httpTesting
      .expectOne(targetUrl)
      .flush(
        { errorCode: 'Auth.RefreshTokenReused', status: 401 },
        { status: 401, statusText: 'Unauthorized' },
      );
    expect(received).toBeInstanceOf(HandledHttpError);
    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(routerMock.navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('should verify full interceptor chain flow: 401 -> refresh -> replay 200 -> caller receives 200', async () => {
    tokenStorage.setAccessToken('expired-token');
    authServiceMock.refreshToken.mockImplementation(async () => {
      tokenStorage.setAccessToken('refreshed-token');
      return 'refreshed-token';
    });

    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    let responseData: unknown = null;

    http.get(targetUrl).subscribe((res) => {
      responseData = res;
    });

    // 1st request receives 401
    const req1 = httpTesting.expectOne(targetUrl);
    expect(req1.request.headers.get('Authorization')).toBe('Bearer expired-token');
    req1.flush({}, { status: 401, statusText: 'Unauthorized' });

    await new Promise((r) => setTimeout(r, 10));

    // Replay request with new Bearer token succeeds with 200
    const req2 = httpTesting.expectOne(targetUrl);
    expect(req2.request.headers.get('Authorization')).toBe('Bearer refreshed-token');
    req2.flush({ id: 10, email: 'user@example.com' });

    // Caller receives 200
    expect(responseData).toEqual({ id: 10, email: 'user@example.com' });
    // errorInterceptor should NOT have triggered error handling (no 403/429/error toasts)
    expect(messageServiceMock.add).not.toHaveBeenCalled();
    expect(routerMock.navigate).not.toHaveBeenCalled();
  });

  it('Q13: status without translation key falls back to unexpected error and does NOT display raw status key in toast summary', () => {
    mockTranslate.instant.mockImplementation((key: string) => {
      if (key === 'Internal server error. Please try again later.') return 'Lỗi máy chủ nội bộ';
      if (key === 'An unexpected error occurred.') return 'Lỗi không xác định';
      return key;
    });

    const targetUrl = `${environment.apiBaseUrl}/api/account/me`;
    http.get(targetUrl).subscribe({
      error: () => undefined,
    });

    const req = httpTesting.expectOne(targetUrl);
    req.flush(null, { status: 503, statusText: 'Service Unavailable' });

    expect(messageServiceMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Lỗi máy chủ nội bộ',
        detail: 'Lỗi không xác định',
      }),
    );
  });

  describe('Readiness Boundary & Async Toast Handling (r3/r4 requirements)', () => {
    it('Case 1: should reject stale settlement when new generation is pending and follow latest settlement', () => {
      const settlementSubject = new Subject<SettlementState>();
      mockLanguageService.waitForSettlement.mockReturnValue(settlementSubject.asObservable());

      const targetUrl = `${environment.apiBaseUrl}/api/admin/users`;
      let errorReceived: unknown = null;

      http.get(targetUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(targetUrl);
      req.flush({ title: 'Forbidden', status: 403 }, { status: 403, statusText: 'Forbidden' });

      // Caller receives error immediately without waiting for settlement
      expect(errorReceived).toBeTruthy();
      // Toast has not been emitted yet because settlementSubject is waiting
      expect(messageServiceMock.add).not.toHaveBeenCalled();

      // Emit latest settlement
      settlementSubject.next({
        status: 'target-success',
        lang: 'en',
        requestId: 2,
      });

      // Now toast is emitted
      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Forbidden',
        }),
      );
    });

    it('Case 2a: should complete safely without showing API toast when settlement status is all-failed', () => {
      mockLanguageService.waitForSettlement.mockReturnValue(
        of<SettlementState>({
          status: 'all-failed',
          lang: 'vi',
          requestId: 1,
        }),
      );

      const targetUrl = `${environment.apiBaseUrl}/api/admin/users`;
      let errorReceived: unknown = null;

      http.get(targetUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(targetUrl);
      req.flush({ title: 'Forbidden', status: 403 }, { status: 403, statusText: 'Forbidden' });

      expect(errorReceived).toBeTruthy();
      // all-failed must not trigger API toast
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });

    it('Case 2b: should complete safely under boundary timeout/null/error without leaking toasts or throwing TypeError', () => {
      // Simulate error in waitForSettlement observable
      mockLanguageService.waitForSettlement.mockReturnValue(
        throwError(() => new Error('Settlement stream error')),
      );

      const targetUrl = `${environment.apiBaseUrl}/api/admin/users`;
      let errorReceived: unknown = null;

      expect(() => {
        http.get(targetUrl).subscribe({
          error: (err: unknown) => {
            errorReceived = err;
          },
        });
      }).not.toThrow();

      const req = httpTesting.expectOne(targetUrl);
      req.flush({ title: 'Forbidden', status: 403 }, { status: 403, statusText: 'Forbidden' });

      expect(errorReceived).toBeTruthy();
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });

    it('should discard error toast if session epoch changed in storage during async settlement wait', () => {
      const settlementSubject = new Subject<SettlementState>();
      mockLanguageService.waitForSettlement.mockReturnValue(settlementSubject.asObservable());

      const targetUrl = `${environment.apiBaseUrl}/api/admin/users`;
      http.get(targetUrl).subscribe({
        error: () => undefined,
      });

      const req = httpTesting.expectOne(targetUrl);
      req.flush({ title: 'Forbidden', status: 403 }, { status: 403, statusText: 'Forbidden' });

      // Change epoch in storage before settlement arrives
      tokenStorage.setSharedEpoch(2);

      // Now settlement arrives
      settlementSubject.next({
        status: 'target-success',
        lang: 'vi',
        requestId: 1,
      });

      // Toast must be discarded due to epoch mismatch
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });
  });

  describe('Real TranslateLoader Integration with HttpTestingController (R4)', () => {
    let realHttp: HttpClient;
    let realHttpTesting: HttpTestingController;
    let realLanguageService: LanguageService;
    let realTokenStorage: TokenStorageService;
    let realMessageServiceMock: { add: ReturnType<typeof vi.fn> };
    let realRouterMock: { navigate: ReturnType<typeof vi.fn> };

    const viTranslations: Record<string, string> = {
      'You do not have permission to perform this action.': 'Bị cấm truy cập',
      'Sign Out Error': 'Đăng xuất thất bại',
      'Server sign out failed (Trace ID: {{traceId}}). Local session was cleared.':
        'Lỗi đăng xuất trên máy chủ (Mã vết: {{traceId}})',
      'Server sign out failed. Local session was cleared.': 'Lỗi đăng xuất trên máy chủ',
      ' (Trace ID: {{traceId}})': ' (Mã vết: {{traceId}})',
      'An unexpected error occurred.': 'Đã xảy ra lỗi không xác định.',
    };

    beforeEach(() => {
      realMessageServiceMock = { add: vi.fn() };
      realRouterMock = { navigate: vi.fn().mockResolvedValue(true) };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(withInterceptors([errorInterceptor, bearerInterceptor])),
          provideHttpClientTesting(),
          TokenStorageService,
          LanguageService,
          { provide: MessageService, useValue: realMessageServiceMock },
          { provide: Router, useValue: realRouterMock },
          provideTranslateService({
            loader: provideTranslateHttpLoader({
              prefix: '/i18n/',
              suffix: '.json',
              failOnError: true,
            }),
          }),
        ],
      });

      realHttp = TestBed.inject(HttpClient);
      realHttpTesting = TestBed.inject(HttpTestingController);
      realLanguageService = TestBed.inject(LanguageService);
      realTokenStorage = TestBed.inject(TokenStorageService);
      realTokenStorage.setSharedEpoch(1);
    });

    afterEach(() => {
      realHttpTesting.verify();
      TestBed.resetTestingModule();
    });

    it('should coordinate real HTTP loader: warm vi -> en pending -> API 403 rethrows immediately -> en 500 error -> vi fallback -> one translated toast without trace', async () => {
      // 1. Warm vi successfully
      realLanguageService.init();
      const viInitReq = realHttpTesting.expectOne('/i18n/vi.json');
      viInitReq.flush(viTranslations);

      // 2. Set language to en (pending in HttpTestingController)
      realLanguageService.setLanguage('en');
      const enReq = realHttpTesting.expectOne('/i18n/en.json');

      // 3. API 403 request with traceId
      let apiErrorReceived: unknown = null;
      realHttp.get(`${environment.apiBaseUrl}/api/admin/users`).subscribe({
        error: (err: unknown) => {
          apiErrorReceived = err;
        },
      });

      const apiReq = realHttpTesting.expectOne(`${environment.apiBaseUrl}/api/admin/users`);
      apiReq.flush(
        { title: 'Forbidden', status: 403, traceId: 'trace-int-real-403' },
        { status: 403, statusText: 'Forbidden' },
      );

      // Caller receives error immediately without waiting for settlement
      expect(apiErrorReceived).toBeTruthy();
      expect(realMessageServiceMock.add).not.toHaveBeenCalled();

      // 4. en loader fails with 500
      enReq.flush(null, { status: 500, statusText: 'Server Error' });

      // Fallback to vi triggered by ngx-translate / LanguageService (flush if re-requested, or served from cache)
      const viFallbackReqs = realHttpTesting.match('/i18n/vi.json');
      for (const req of viFallbackReqs) {
        req.flush(viTranslations);
      }

      // Wait microtasks for settlement resolution
      await Promise.resolve();
      await Promise.resolve();

      // Toast must appear with correctly translated text without trace
      expect(realMessageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Bị cấm truy cập',
          detail: expect.stringMatching(/^(?!.*trace-int-real-403).+$/),
        }),
      );
    });

    it('should drop toast safely when waitForSettlement exceeds 3000ms timeout using controlled clock', () => {
      vi.useFakeTimers();
      try {
        // Pending en load that never resolves
        realLanguageService.setLanguage('en');
        const enReq = realHttpTesting.expectOne('/i18n/en.json');

        let apiErrorReceived: unknown = null;
        realHttp.get(`${environment.apiBaseUrl}/api/admin/users`).subscribe({
          error: (err: unknown) => {
            apiErrorReceived = err;
          },
        });

        const apiReq = realHttpTesting.expectOne(`${environment.apiBaseUrl}/api/admin/users`);
        apiReq.flush(
          { title: 'Forbidden', status: 403, traceId: 'trace-timeout' },
          { status: 403, statusText: 'Forbidden' },
        );

        expect(apiErrorReceived).toBeTruthy();
        expect(realMessageServiceMock.add).not.toHaveBeenCalled();

        // Advance fake timers beyond 3000ms timeout
        vi.advanceTimersByTime(3001);

        // Toast dropped safely due to timeout
        expect(realMessageServiceMock.add).not.toHaveBeenCalled();

        // Clean up pending request
        enReq.flush(null, { status: 500, statusText: 'Server Error' });
        const viReq = realHttpTesting.match('/i18n/vi.json');
        for (const r of viReq) {
          r.flush(viTranslations);
        }
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps raw logout failure metadata on the error and only publishes a translated warning', async () => {
      // Warm vi
      realLanguageService.init();
      realHttpTesting.expectOne('/i18n/vi.json').flush(viTranslations);

      const logoutUrl = `${environment.apiBaseUrl}/api/auth/logout`;
      const context = new HttpContext().set(IS_LOGOUT_REQUEST, true);

      let logoutErrorReceived: unknown = null;
      realHttp.post(logoutUrl, {}, { context }).subscribe({
        error: (err: unknown) => {
          logoutErrorReceived = err;
        },
      });

      const logoutReq = realHttpTesting.expectOne(logoutUrl);
      const problem = {
        errorCode: 'Auth.ServerLogoutFailed',
        traceId: 'trace-logout-real-500',
        status: 500,
        title: 'Raw logout title sentinel',
        detail: 'Raw logout detail sentinel',
      };
      logoutReq.flush(problem, { status: 500, statusText: 'Server Error' });

      expect(logoutErrorReceived).toBeInstanceOf(HttpErrorResponse);
      expect(logoutErrorReceived).toMatchObject({ status: 500, error: problem });

      await Promise.resolve();

      expect(realMessageServiceMock.add.mock.calls).toStrictEqual([
        [
          {
            severity: 'warn',
            summary: 'Đăng xuất thất bại',
            detail: 'Lỗi đăng xuất trên máy chủ',
          },
        ],
      ]);
    });

    describe('Password Recovery Error Handling & Ownership (FE-017, FE-020)', () => {
      it('should rethrow ProblemDetails directly on 401 at /api/auth/password-reset/confirm without toast or navigation', () => {
        const confirmUrl = `${environment.apiBaseUrl}/api/auth/password-reset/confirm`;
        let errorReceived: unknown = null;

        realHttp.post(confirmUrl, {}).subscribe({
          error: (err: unknown) => {
            errorReceived = err;
          },
        });

        const req = realHttpTesting.expectOne(confirmUrl);
        req.flush(
          {
            status: 401,
            title: 'Unauthorized',
            errorCode: 'Auth.InvalidPasswordResetCode',
            traceId: 'tr-reset-401',
          },
          { status: 401, statusText: 'Unauthorized' },
        );

        expect(realMessageServiceMock.add).not.toHaveBeenCalled();
        expect(realRouterMock.navigate).not.toHaveBeenCalled();
        expect(isProblemDetails(errorReceived)).toBe(true);
        if (isProblemDetails(errorReceived)) {
          expect(errorReceived.errorCode).toBe('Auth.InvalidPasswordResetCode');
        }
      });

      it('should suppress deferred toast on password-reset endpoints when RESET_REQUEST_OWNERSHIP callback returns false (context unmounted)', async () => {
        realLanguageService.init();
        realHttpTesting.expectOne('/i18n/vi.json').flush(viTranslations);

        const requestUrl = `${environment.apiBaseUrl}/api/auth/password-reset/request`;
        const context = new HttpContext().set(RESET_REQUEST_OWNERSHIP, () => false);

        let errorReceived: unknown = null;
        realHttp.post(requestUrl, {}, { context }).subscribe({
          error: (err: unknown) => {
            errorReceived = err;
          },
        });

        const req = realHttpTesting.expectOne(requestUrl);
        req.flush(
          { status: 500, title: 'Server Error', traceId: 'tr-reset-500' },
          { status: 500, statusText: 'Internal Server Error' },
        );

        expect(errorReceived).toBeTruthy();
        await Promise.resolve();

        // Toast suppressed because checkResetOwnership() returned false
        expect(realMessageServiceMock.add).not.toHaveBeenCalled();
      });

      it('should emit toast on password-reset endpoints when RESET_REQUEST_OWNERSHIP callback returns true', async () => {
        realLanguageService.init();
        realHttpTesting.expectOne('/i18n/vi.json').flush(viTranslations);

        const requestUrl = `${environment.apiBaseUrl}/api/auth/password-reset/request`;
        const context = new HttpContext().set(RESET_REQUEST_OWNERSHIP, () => true);

        let errorReceived: unknown = null;
        realHttp.post(requestUrl, {}, { context }).subscribe({
          error: (err: unknown) => {
            errorReceived = err;
          },
        });

        const req = realHttpTesting.expectOne(requestUrl);
        req.flush(
          { status: 500, title: 'Server Error', traceId: 'tr-reset-500-ok' },
          { status: 500, statusText: 'Internal Server Error' },
        );

        expect(errorReceived).toBeTruthy();
        await Promise.resolve();

        // Toast emitted because ownership is valid
        expect(realMessageServiceMock.add).toHaveBeenCalledWith(
          expect.objectContaining({
            severity: 'error',
          }),
        );
      });

      it('should suppress toast on password-reset endpoints when RESET_REQUEST_OWNERSHIP context token is null (fail-closed)', async () => {
        realLanguageService.init();
        realHttpTesting.expectOne('/i18n/vi.json').flush(viTranslations);

        const requestUrl = `${environment.apiBaseUrl}/api/auth/password-reset/request`;
        // Request without RESET_REQUEST_OWNERSHIP token

        let errorReceived: unknown = null;
        realHttp.post(requestUrl, {}).subscribe({
          error: (err: unknown) => {
            errorReceived = err;
          },
        });

        const req = realHttpTesting.expectOne(requestUrl);
        req.flush(
          { status: 500, title: 'Server Error' },
          { status: 500, statusText: 'Internal Server Error' },
        );

        expect(errorReceived).toBeTruthy();
        await Promise.resolve();

        // Toast suppressed (fail-closed)
        expect(realMessageServiceMock.add).not.toHaveBeenCalled();
      });

      it('should preserve existing error handling policy on non-recovery endpoints without RESET_REQUEST_OWNERSHIP', async () => {
        realLanguageService.init();
        realHttpTesting.expectOne('/i18n/vi.json').flush(viTranslations);

        const targetUrl = `${environment.apiBaseUrl}/api/account/me`;

        let errorReceived: unknown = null;
        realHttp.post(targetUrl, {}).subscribe({
          error: (err: unknown) => {
            errorReceived = err;
          },
        });

        const req = realHttpTesting.expectOne(targetUrl);
        req.flush(
          { status: 500, title: 'Server Error' },
          { status: 500, statusText: 'Internal Server Error' },
        );

        expect(errorReceived).toBeTruthy();
        await Promise.resolve();

        // Non-recovery endpoint emits toast normally
        expect(realMessageServiceMock.add).toHaveBeenCalledWith(
          expect.objectContaining({
            severity: 'error',
          }),
        );
      });
    });
  });

  describe('Selective 404 suppression for expected owner orchard lookup (Issue #57)', () => {
    it('should suppress generic error toast and rethrow HandledHttpError on GET /api/orchardmap with 404 MemberOrchard.NotFoundForOwner', () => {
      const orchardMapUrl = `${environment.apiBaseUrl}/api/orchardmap?Layers=Boundary`;
      let errorReceived: unknown = null;

      http.get(orchardMapUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(orchardMapUrl);
      expect(req.request.method).toBe('GET');
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5',
          title: 'Not Found',
          status: 404,
          errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
          detail: 'No member orchard is assigned to the current owner.',
          traceId: 'trc-no-orchard-positive',
        },
        { status: 404, statusText: 'Not Found' },
      );

      // Toast must NOT be scheduled or added
      expect(messageServiceMock.add).not.toHaveBeenCalled();

      // HandledHttpError rethrown with complete RFC 9457 metadata
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
      if (errorReceived instanceof HandledHttpError) {
        expect(errorReceived.status).toBe(404);
        expect(errorReceived.errorCode).toBe(API_ERROR_CODES.MemberOrchard_NotFoundForOwner);
        expect(errorReceived.traceId).toBe('trc-no-orchard-positive');
      }
    });

    it('should not emit toast even after delayed language settlement on suppressed 404 MemberOrchard.NotFoundForOwner', () => {
      const settlementSubject = new Subject<SettlementState>();
      mockLanguageService.waitForSettlement.mockReturnValue(settlementSubject);

      const orchardMapUrl = `${environment.apiBaseUrl}/api/orchardmap?Layers=Boundary`;
      let errorReceived: unknown = null;

      http.get(orchardMapUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(orchardMapUrl);
      req.flush(
        {
          status: 404,
          errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
          traceId: 'trc-delayed-settle',
        },
        { status: 404, statusText: 'Not Found' },
      );

      expect(errorReceived).toBeInstanceOf(HandledHttpError);
      expect(messageServiceMock.add).not.toHaveBeenCalled();

      // Trigger delayed language settlement
      settlementSubject.next({ status: 'target-success', lang: 'vi', requestId: 99 });
      settlementSubject.complete();

      // Assert toast is still NOT called because scheduleToast was never invoked
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });

    it('should NOT suppress toast when 404 on GET /api/orchardmap has a different errorCode (negative control)', () => {
      const orchardMapUrl = `${environment.apiBaseUrl}/api/orchardmap?Layers=Boundary`;
      let errorReceived: unknown = null;

      http.get(orchardMapUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(orchardMapUrl);
      req.flush(
        {
          status: 404,
          errorCode: 'Common.NotFound',
          detail: 'Resource not found.',
          traceId: 'trc-diff-code',
        },
        { status: 404, statusText: 'Not Found' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi không xác định',
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
    });

    it('should NOT suppress toast when 404 on GET /api/orchardmap has missing errorCode (negative control)', () => {
      const orchardMapUrl = `${environment.apiBaseUrl}/api/orchardmap`;
      let errorReceived: unknown = null;

      http.get(orchardMapUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(orchardMapUrl);
      req.flush(
        {
          status: 404,
          title: 'Not Found',
          traceId: 'trc-no-code',
        },
        { status: 404, statusText: 'Not Found' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi không xác định',
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
    });

    it('should NOT suppress toast when errorCode is MemberOrchard.NotFoundForOwner but status is 500 (negative control)', () => {
      const orchardMapUrl = `${environment.apiBaseUrl}/api/orchardmap`;
      let errorReceived: unknown = null;

      http.get(orchardMapUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(orchardMapUrl);
      req.flush(
        {
          status: 500,
          errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
          detail: 'Database connection failed',
          traceId: 'trc-500-wrong-status',
        },
        { status: 500, statusText: 'Internal Server Error' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi máy chủ',
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
      if (errorReceived instanceof HandledHttpError) {
        expect(errorReceived.status).toBe(500);
      }
    });

    it('should NOT suppress toast when method is POST even with 404 and MemberOrchard.NotFoundForOwner (negative control)', () => {
      const orchardMapUrl = `${environment.apiBaseUrl}/api/orchardmap`;
      let errorReceived: unknown = null;

      http.post(orchardMapUrl, {}).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(orchardMapUrl);
      req.flush(
        {
          status: 404,
          errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
          traceId: 'trc-post-404',
        },
        { status: 404, statusText: 'Not Found' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi không xác định',
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
    });

    it('should NOT suppress toast when endpoint is different (e.g. /api/units/test) with 404 MemberOrchard.NotFoundForOwner (negative control)', () => {
      const otherUrl = `${environment.apiBaseUrl}/api/units/test`;
      let errorReceived: unknown = null;

      http.get(otherUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(otherUrl);
      req.flush(
        {
          status: 404,
          errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
          traceId: 'trc-other-endpoint',
        },
        { status: 404, statusText: 'Not Found' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi không xác định',
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
    });

    it('should NOT suppress toast when pathname is a sub-resource like /api/orchardmap/zones with 404 MemberOrchard.NotFoundForOwner (negative control)', () => {
      const subUrl = `${environment.apiBaseUrl}/api/orchardmap/zones`;
      let errorReceived: unknown = null;

      http.get(subUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(subUrl);
      req.flush(
        {
          status: 404,
          errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
          traceId: 'trc-sub-resource',
        },
        { status: 404, statusText: 'Not Found' },
      );

      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi không xác định',
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
    });
  });

  describe('Worker Portal isolation pass-through', () => {
    it('bypasses ORIGIN_SESSION_EPOCH discard, User toast, and router redirects for /api/worker-portal/** errors and responses', () => {
      tokenStorage.setSharedEpoch(99);
      const workerUrl = `${environment.apiBaseUrl}/api/worker-portal/tasks/task-1/progress-updates`;
      const context = new HttpContext()
        .set(WORKER_PORTAL_REQUIRED_SCHEME, 'WorkerTask')
        .set(WORKER_PORTAL_BEARER_TOKEN, 'worker-task-jwt')
        .set(ORIGIN_SESSION_EPOCH, 1);

      let okBody: unknown = null;
      http
        .get(`${environment.apiBaseUrl}/api/worker-portal/tasks/task-1`, { context })
        .subscribe((res) => {
          okBody = res;
        });
      const okReq = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/worker-portal/tasks/task-1`,
      );
      okReq.flush({ id: 'task-1' });
      expect(okBody).toEqual({ id: 'task-1' });

      let rawError: unknown = null;
      http.post(workerUrl, {}, { context }).subscribe({
        error: (err: unknown) => {
          rawError = err;
        },
      });
      const errReq = httpTesting.expectOne(workerUrl);
      errReq.flush(
        { status: 401, errorCode: 'WorkerPortal.CredentialRejected' },
        { status: 401, statusText: 'Unauthorized' },
      );

      expect(rawError).toBeInstanceOf(HttpErrorResponse);
      expect(messageServiceMock.add).not.toHaveBeenCalled();
      expect(routerMock.navigate).not.toHaveBeenCalled();
    });
  });

  describe('Temporary Password 403 Gate & Specific 409 Domain Error Detail', () => {
    it('redirects to /profile, sets mustChangePassword, and shows warning toast on 403 temporary password gate', () => {
      mockTranslate.instant.mockImplementation((key: string, params?: Record<string, unknown>) => {
        const val = lookupDict(viDict, key);
        return val ? interpolate(val, params) : key;
      });

      const orchardUrl = `${environment.apiBaseUrl}/api/orchards/123`;
      let errorReceived: unknown = null;

      http.get(orchardUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(orchardUrl);
      req.flush(
        {
          status: 403,
          errorCode: 'Auth.Forbidden',
          detail: PASSWORD_CHANGE_REQUIRED_DETAIL_SENTINEL,
          traceId: 'tr-temp-pwd-403',
        },
        { status: 403, statusText: 'Forbidden' },
      );

      expect(tokenStorage.mustChangePassword()).toBe(true);
      expect(routerMock.navigate).toHaveBeenCalledWith(['/profile']);
      const expectedSummary = lookupDict(viDict, PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY);
      const expectedDetail = lookupDict(viDict, PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY);
      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warn',
          summary: expectedSummary,
          detail: expectedDetail,
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
      if (errorReceived instanceof HandledHttpError) {
        expect(errorReceived.status).toBe(403);
        expect(errorReceived.errorCode).toBe('Auth.Forbidden');
      }
    });

    it('keeps generic forbidden toast without redirecting when 403 Auth.Forbidden lacks temporary-password sentinel', () => {
      mockTranslate.instant.mockImplementation((key: string, params?: Record<string, unknown>) => {
        const val = lookupDict(viDict, key);
        return val ? interpolate(val, params) : key;
      });

      const orchardUrl = `${environment.apiBaseUrl}/api/orchards/123`;
      http.get(orchardUrl).subscribe({ error: () => undefined });

      const req = httpTesting.expectOne(orchardUrl);
      req.flush(
        {
          status: 403,
          errorCode: 'Auth.Forbidden',
          detail: 'Other forbidden reason.',
          traceId: 'tr-plain-403',
        },
        { status: 403, statusText: 'Forbidden' },
      );

      expect(tokenStorage.mustChangePassword()).toBe(false);
      expect(routerMock.navigate).not.toHaveBeenCalled();
      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
        }),
      );
    });

    it('displays specific Vietnamese Zone.CannotDeleteWithRows message instead of generic conflict on 409', () => {
      mockTranslate.instant.mockImplementation((key: string, params?: Record<string, unknown>) => {
        const val = lookupDict(viDict, key);
        return val ? interpolate(val, params) : key;
      });

      const deleteZoneUrl = `${environment.apiBaseUrl}/api/orchards/o1/zones/z1`;
      let errorReceived: unknown = null;

      http.delete(deleteZoneUrl).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
        },
      });

      const req = httpTesting.expectOne(deleteZoneUrl);
      req.flush(
        {
          status: 409,
          errorCode: API_ERROR_CODES.Zone_CannotDeleteWithRows,
          traceId: '683b812ed286d88219bde20ae8b6436d',
        },
        { status: 409, statusText: 'Conflict' },
      );

      const msgKey = BACKEND_ERROR_MESSAGES[API_ERROR_CODES.Zone_CannotDeleteWithRows];
      expect(typeof msgKey).toBe('string');
      const specificMsg = typeof msgKey === 'string' ? lookupDict(viDict, msgKey) : null;
      expect(specificMsg).toBeTruthy();
      expect(messageServiceMock.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: specificMsg,
        }),
      );
      expect(errorReceived).toBeInstanceOf(HandledHttpError);
      if (errorReceived instanceof HandledHttpError) {
        expect(errorReceived.errorCode).toBe(API_ERROR_CODES.Zone_CannotDeleteWithRows);
      }
    });
  });
});
