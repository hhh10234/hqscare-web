import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { REFRESH_COOKIE_NAME } from '@core/auth/constants/auth-storage.constants';
import { SessionState } from '@core/auth/models/auth.model';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import { errorInterceptor } from '@core/http/error.interceptor';
import { refreshInterceptor } from '@core/http/refresh.interceptor';
import { isProblemDetails } from '@core/http/utils/http-error.util';
import { LanguageService } from '@core/i18n/language.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { environment } from '@env/environment';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
  type TranslationObject,
} from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { isRecord } from '@shared/utils/type-guards.util';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signal, WritableSignal } from '@angular/core';
import { AUTH_ROUTES } from '../auth.routes';
import { Login } from '../login/login';
import { ForgotPassword } from './forgot-password/forgot-password';
import { ResetPassword } from './reset-password/reset-password';
import { PasswordRecoveryService } from './services/password-recovery.service';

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
const viCatalogContent = fs.readFileSync(
  path.resolve(process.cwd(), 'public/i18n/vi.json'),
  'utf-8',
);
const enCatalogContent = fs.readFileSync(
  path.resolve(process.cwd(), 'public/i18n/en.json'),
  'utf-8',
);
const viCatalog: TranslationObject = JSON.parse(viCatalogContent);
const enCatalog: TranslationObject = JSON.parse(enCatalogContent);

describe('Password Recovery Integration Suite', () => {
  let httpTesting: HttpTestingController;
  let service: PasswordRecoveryService;
  let tokenStorage: TokenStorageService;
  let messageService: MessageService;
  let router: Router;
  let languageService: LanguageService;
  let translate: TranslateService;

  let sessionStateSignal: WritableSignal<SessionState>;
  let sessionEpochSignal: WritableSignal<number>;
  let currentEpochValue: number;
  let authServiceMock: {
    sessionState: WritableSignal<SessionState>;
    sessionEpoch: WritableSignal<number>;
    currentEpoch: number;
    refreshToken: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let refreshTokenSpy: ReturnType<typeof vi.fn>;
  let logoutSpy: ReturnType<typeof vi.fn>;

  const apiBase = environment.apiBaseUrl;
  const dummyLeaseId = 'integration-lease-01';

  /**
   * Helper utility to flush microtask / promise settlements in test execution.
   *
   * @returns Promise resolving on next turn of the JavaScript event loop.
   */
  async function flushAsync(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  beforeEach(async () => {
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    sessionStateSignal = signal<SessionState>('anonymous');
    sessionEpochSignal = signal<number>(1);
    currentEpochValue = 1;

    refreshTokenSpy = vi.fn().mockResolvedValue('refreshed-mock-token');
    logoutSpy = vi.fn().mockResolvedValue(undefined);

    authServiceMock = {
      sessionState: sessionStateSignal,
      sessionEpoch: sessionEpochSignal,
      get currentEpoch(): number {
        return currentEpochValue;
      },
      refreshToken: refreshTokenSpy,
      logout: logoutSpy,
    };

    await TestBed.configureTestingModule({
      imports: [Login, ForgotPassword, ResetPassword],
      providers: [
        provideHttpClient(
          withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
        ),
        provideHttpClientTesting(),
        provideRouter(AUTH_ROUTES),
        LanguageService,
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
          loader: provideTranslateHttpLoader({
            prefix: '/i18n/',
            suffix: '.json',
            failOnError: true,
          }),
        }),
        MessageService,
        TokenStorageService,
        PasswordRecoveryService,
        { provide: AuthService, useValue: authServiceMock },
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    service = TestBed.inject(PasswordRecoveryService);
    tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.setSharedEpoch(1);
    messageService = TestBed.inject(MessageService);
    router = TestBed.inject(Router);
    languageService = TestBed.inject(LanguageService);
    translate = TestBed.inject(TranslateService);

    languageService.init();
    const initReqs = httpTesting.match('/i18n/vi.json');
    for (const r of initReqs) {
      r.flush(viCatalog);
    }

    vi.spyOn(messageService, 'add');

    service.registerPageLease(dummyLeaseId, 1, 'forgot');
  });

  afterEach(() => {
    const pendingVi = httpTesting.match('/i18n/vi.json');
    for (const r of pendingVi) {
      r.flush(viCatalog);
    }
    const pendingEn = httpTesting.match('/i18n/en.json');
    for (const r of pendingEn) {
      r.flush(enCatalog);
    }
    httpTesting.verify();
    service.clearContext();
    service.unregisterPageLease(dummyLeaseId);
    TestBed.resetTestingModule();
  });

  describe('End-to-End Recovery Flow: Request -> Confirm -> Login Notice', () => {
    it('executes the full recovery cycle successfully via real router outlet and presents success notice on real Login component', async () => {
      const email = 'client@example.com';
      const code = '123456';
      const newPassword = 'SecurePassword123!';

      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      // Step 1: User submits email on Forgot Password DOM
      const emailInput = harness.routeNativeElement?.querySelector('#forgot-email');
      if (emailInput instanceof HTMLInputElement) {
        emailInput.value = email;
        emailInput.dispatchEvent(new Event('input'));
      }
      forgotComp['form'].controls.email.setValue(email);
      forgotComp['form'].controls.email.markAsDirty();
      forgotComp['form'].controls.email.markAsTouched();
      harness.detectChanges();

      const requestPromise = forgotComp.onSubmit();
      const req1 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      expect(req1.request.method).toBe('POST');
      expect(req1.request.body).toEqual({ email });
      req1.flush({}, { status: 202, statusText: 'Accepted' });

      await requestPromise;
      await flushAsync();
      harness.detectChanges();

      // Navigated to Reset Password in real router outlet
      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);
      expect(service.recoveryEmail()).toBe(email);
      expect(service.remainingCooldownSeconds()).toBeGreaterThan(0);
      const rawReset = harness.routeDebugElement?.componentInstance;
      if (!(rawReset instanceof ResetPassword)) {
        expect.fail('Expected route component to be ResetPassword');
      }
      const resetComp = rawReset;
      expect(resetComp).toBeInstanceOf(ResetPassword);

      // Step 2: User confirms with 6-digit code and new password on Reset Password DOM
      const codeInput = harness.routeNativeElement?.querySelector('#reset-code');
      const passInput = harness.routeNativeElement?.querySelector('#reset-new-password');
      const confirmPassInput = harness.routeNativeElement?.querySelector('#reset-confirm-password');

      if (codeInput instanceof HTMLInputElement) {
        codeInput.value = code;
        codeInput.dispatchEvent(new Event('input'));
      }
      if (passInput instanceof HTMLInputElement) {
        passInput.value = newPassword;
        passInput.dispatchEvent(new Event('input'));
      }
      if (confirmPassInput instanceof HTMLInputElement) {
        confirmPassInput.value = newPassword;
        confirmPassInput.dispatchEvent(new Event('input'));
      }
      resetComp['form'].controls.code.setValue(code);
      resetComp['form'].controls.newPassword.setValue(newPassword);
      resetComp['form'].controls.confirmPassword.setValue(newPassword);
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      const confirmPromise = resetComp.onSubmit();
      const req2 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      expect(req2.request.method).toBe('POST');
      expect(req2.request.body).toEqual({ email, code, newPassword });
      req2.flush({}, { status: 200, statusText: 'OK' });

      await confirmPromise;
      await flushAsync();
      harness.detectChanges();

      // Step 3: Navigates to real Login in router outlet, real Login component consumes success ticket
      expect(router.url).toBe(ROUTES_REGISTRY.login.router);
      const rawLogin = harness.routeDebugElement?.componentInstance;
      if (!(rawLogin instanceof Login)) {
        expect.fail('Expected route component to be Login');
      }
      const loginComp = rawLogin;
      expect(loginComp).toBeInstanceOf(Login);
      expect(service.recoveryEmail()).toBeNull();
      expect(service.requiresNewCode()).toBe(false);

      expect(messageService.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'success',
          summary: 'Đặt lại mật khẩu thành công',
          detail:
            'Mật khẩu của bạn đã được đặt lại thành công. Các phiên đăng nhập trước đó đã bị thu hồi. Vui lòng đăng nhập bằng tên người dùng và mật khẩu mới.',
        }),
      );

      // Verify one-time consumption: Second mount does not present duplicate toast
      await harness.navigateByUrl(ROUTES_REGISTRY.login.router);
      await flushAsync();
      expect(messageService.add).toHaveBeenCalledTimes(1);
    });

    it('inhibits Change email navigation during pending mutation and permits navigation when settled', async () => {
      const email = 'pending-change@example.com';
      const harness = await RouterTestingHarness.create();

      service.recoveryEmail.set(email);
      service.registerPageLease('lease-test-pending', 1, 'reset');

      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );
      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);

      const changeEmailLink = harness.routeNativeElement?.querySelector('#reset-change-email-link');
      if (!(changeEmailLink instanceof HTMLAnchorElement)) {
        expect.fail('Expected change email link to exist');
      }

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('SecurePass123!');
      resetComp['form'].controls.confirmPassword.setValue('SecurePass123!');
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      const confirmPromise = resetComp.onSubmit();
      await flushAsync();
      harness.detectChanges();

      expect(service.isPendingMutation()).toBe(true);
      expect(changeEmailLink.getAttribute('aria-disabled')).toBe('true');
      expect(changeEmailLink.getAttribute('tabindex')).toBe('-1');

      // Duplicate action while pending confirm mutation
      const duplicateConfirmPromise = resetComp.onSubmit();
      await flushAsync();
      harness.detectChanges();

      const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
      changeEmailLink.dispatchEvent(clickEvent);
      expect(clickEvent.defaultPrevented).toBe(true);

      const enterEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      changeEmailLink.dispatchEvent(enterEvent);
      expect(enterEvent.defaultPrevented).toBe(true);

      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);

      const confirmReqs = httpTesting.match(`${apiBase}/api/auth/password-reset/confirm`);
      expect(confirmReqs).toHaveLength(1);
      confirmReqs[0].flush(
        { status: 400, title: 'Bad Request', detail: 'Invalid code' },
        { status: 400, statusText: 'Bad Request' },
      );
      await confirmPromise;
      await duplicateConfirmPromise;
      await flushAsync();
      harness.detectChanges();

      expect(service.isPendingMutation()).toBe(false);
      expect(changeEmailLink.getAttribute('aria-disabled')).toBe('false');
      expect(changeEmailLink.getAttribute('tabindex')).toBe('0');

      changeEmailLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.forgotPassword.router);
    });

    it('inhibits Change email navigation during pending resend mutation, prevents duplicate dispatch, and permits navigation when settled 202', async () => {
      const email = 'pending-resend@example.com';
      const harness = await RouterTestingHarness.create();

      service.recoveryEmail.set(email);
      service.registerPageLease('lease-test-pending-resend', 1, 'reset');

      // Assert state before resend: cooldown deadline 0, no pending mutation
      expect(service.remainingCooldownSeconds()).toBe(0);
      expect(service.isPendingMutation()).toBe(false);

      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );
      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);

      const changeEmailLink = harness.routeNativeElement?.querySelector('#reset-change-email-link');
      if (!(changeEmailLink instanceof HTMLAnchorElement)) {
        expect.fail('Expected change email link to exist');
      }

      expect(resetComp['isResendDisabled']()).toBe(false);

      const resendPromise = resetComp.onResend();
      await flushAsync();
      harness.detectChanges();

      expect(service.isPendingMutation()).toBe(true);
      expect(changeEmailLink.getAttribute('aria-disabled')).toBe('true');
      expect(changeEmailLink.getAttribute('tabindex')).toBe('-1');

      // Duplicate action invocation while pending resend mutation
      const duplicateResendPromise = resetComp.onResend();
      await flushAsync();
      harness.detectChanges();

      const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
      changeEmailLink.dispatchEvent(clickEvent);
      expect(clickEvent.defaultPrevented).toBe(true);

      const enterEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      changeEmailLink.dispatchEvent(enterEvent);
      expect(enterEvent.defaultPrevented).toBe(true);

      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);
      const resendReqs = httpTesting.match(`${apiBase}/api/auth/password-reset/request`);
      expect(resendReqs).toHaveLength(1);

      resendReqs[0].flush({}, { status: 202, statusText: 'Accepted' });
      await resendPromise;
      await duplicateResendPromise;
      await flushAsync();
      harness.detectChanges();

      expect(service.isPendingMutation()).toBe(false);
      expect(changeEmailLink.getAttribute('aria-disabled')).toBe('false');
      expect(changeEmailLink.getAttribute('tabindex')).toBe('0');

      changeEmailLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.forgotPassword.router);
    });

    it('cleans context and unregisters lease when exiting recovery flow', async () => {
      const reqPromise = service.requestPasswordReset('test@example.com', dummyLeaseId);
      await flushAsync();
      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      req.flush({}, { status: 202, statusText: 'Accepted' });
      await reqPromise;

      expect(service.recoveryEmail()).toBe('test@example.com');

      service.unregisterPageLease(dummyLeaseId);
      service.clearContext();

      expect(service.recoveryEmail()).toBeNull();
      expect(service.requiresNewCode()).toBe(false);
    });
  });

  describe('Public Endpoint Exclusions & Bearer / Refresh Interceptor Isolation (M1, M2)', () => {
    it('(M1 Detector) POST /api/auth/password-reset/request does NOT attach Authorization header even when access token exists', async () => {
      tokenStorage.setAccessToken('TEST-ACCESS-TOKEN');
      expect(tokenStorage.accessToken()).toBe('TEST-ACCESS-TOKEN');

      const reqPromise = service.requestPasswordReset('isolated@example.com', dummyLeaseId);
      await flushAsync();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({}, { status: 202, statusText: 'Accepted' });
      await reqPromise;
    });

    it('(M1 401 Isolation) POST /api/auth/password-reset/request receiving 401 does NOT trigger refresh-token or logout, and preserves ProblemDetails', async () => {
      expect(tokenStorage.getSharedEpoch()).toBe(1);
      expect(authServiceMock.currentEpoch).toBe(1);
      expect(tokenStorage.getTombstone()).toBeNull();
      expect(tokenStorage.getRevokedEpoch()).toBeNull();
      expect(tokenStorage.isRevoked()).toBe(false);
      expect(authServiceMock.sessionState()).toBe('anonymous');
      expect(service.hasValidLease(dummyLeaseId)).toBe(true);

      tokenStorage.setAccessToken('TEST-ACCESS-TOKEN');
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'TEST-REFRESH-COOKIE');

      const requestPromise = service.requestPasswordReset('isolated-401@example.com', dummyLeaseId);
      await flushAsync();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      expect(req.request.headers.has('Authorization')).toBe(false);

      try {
        req.flush(
          { errorCode: 'Auth.UnauthorizedRequest', status: 401, detail: 'Public request rejected' },
          { status: 401, statusText: 'Unauthorized' },
        );

        await flushAsync();

        expect(refreshTokenSpy).not.toHaveBeenCalled();
        expect(logoutSpy).not.toHaveBeenCalled();
        expect(httpTesting.match(`${apiBase}/api/auth/refresh-token`)).toHaveLength(0);
        expect(httpTesting.match(`${apiBase}/api/auth/password-reset/request`)).toHaveLength(0);

        const result = await requestPromise;
        expect(result.status).toBe('handled-error');
        if (result.status === 'handled-error') {
          expect(isProblemDetails(result.error)).toBe(true);
          if (isProblemDetails(result.error)) {
            expect(result.error.errorCode).toBe('Auth.UnauthorizedRequest');
            expect(result.error.status).toBe(401);
          }
        }

        expect(tokenStorage.accessToken()).toBe('TEST-ACCESS-TOKEN');
        expect(tokenStorage.getSharedEpoch()).toBe(1);
        expect(authServiceMock.sessionEpoch()).toBe(1);
      } finally {
        for (const unexpectedReq of httpTesting.match(`${apiBase}/api/auth/refresh-token`)) {
          unexpectedReq.flush({}, { status: 500, statusText: 'Drained' });
        }
        for (const unexpectedReq of httpTesting.match(
          `${apiBase}/api/auth/password-reset/request`,
        )) {
          unexpectedReq.flush({}, { status: 500, statusText: 'Drained' });
        }
        await Promise.resolve(requestPromise).catch(() => undefined);
      }
    });

    it('(M2 Detector) POST /api/auth/password-reset/confirm receiving 401 does NOT trigger refresh-token request or interceptor', async () => {
      expect(tokenStorage.getSharedEpoch()).toBe(1);
      expect(authServiceMock.currentEpoch).toBe(1);
      expect(tokenStorage.getTombstone()).toBeNull();
      expect(tokenStorage.getRevokedEpoch()).toBeNull();
      expect(tokenStorage.isRevoked()).toBe(false);
      expect(authServiceMock.sessionState()).toBe('anonymous');
      expect(service.hasValidLease(dummyLeaseId)).toBe(true);

      tokenStorage.setAccessToken('TEST-ACCESS-TOKEN');
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'TEST-REFRESH-COOKIE');

      const confirmPromise = service.confirmPasswordReset(
        {
          email: 'user@example.com',
          code: '999999',
          newPassword: 'ValidPassword123!',
        },
        dummyLeaseId,
      );
      await flushAsync();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      expect(req.request.headers.has('Authorization')).toBe(false);

      try {
        req.flush(
          { errorCode: 'Auth.InvalidPasswordResetCode', status: 401, detail: 'Code invalid' },
          { status: 401, statusText: 'Unauthorized' },
        );

        await flushAsync();

        expect(refreshTokenSpy).not.toHaveBeenCalled();
        expect(logoutSpy).not.toHaveBeenCalled();
        expect(httpTesting.match(`${apiBase}/api/auth/refresh-token`)).toHaveLength(0);
        expect(httpTesting.match(`${apiBase}/api/auth/password-reset/confirm`)).toHaveLength(0);

        const result = await confirmPromise;
        expect(result.status).toBe('handled-error');
        if (result.status === 'handled-error') {
          expect(isProblemDetails(result.error)).toBe(true);
          if (isProblemDetails(result.error)) {
            expect(result.error.errorCode).toBe('Auth.InvalidPasswordResetCode');
            expect(result.error.status).toBe(401);
          }
        }

        expect(tokenStorage.accessToken()).toBe('TEST-ACCESS-TOKEN');
        expect(tokenStorage.getSharedEpoch()).toBe(1);
        expect(authServiceMock.sessionEpoch()).toBe(1);
      } finally {
        for (const unexpectedReq of httpTesting.match(`${apiBase}/api/auth/refresh-token`)) {
          unexpectedReq.flush({}, { status: 500, statusText: 'Drained' });
        }
        for (const unexpectedReq of httpTesting.match(
          `${apiBase}/api/auth/password-reset/confirm`,
        )) {
          unexpectedReq.flush({}, { status: 500, statusText: 'Drained' });
        }
        await Promise.resolve(confirmPromise).catch(() => undefined);
      }
    });
  });

  describe('Double Submit & Busy Guard (M3)', () => {
    it('(M3 Detector) prevents concurrent in-flight mutations and dispatches only 1 HTTP request', async () => {
      const p1 = service.requestPasswordReset('concurrent@example.com', dummyLeaseId);
      const p2 = service.requestPasswordReset('concurrent@example.com', dummyLeaseId);

      await flushAsync();

      let reqs: TestRequest[] = [];
      try {
        reqs = httpTesting.match(`${apiBase}/api/auth/password-reset/request`);
        expect(reqs).toHaveLength(1);

        if (reqs.length > 0 && !reqs[0].cancelled) {
          reqs[0].flush({}, { status: 202, statusText: 'Accepted' });
        }

        const [res1, res2] = await Promise.all([p1, p2]);
        expect(res1.status).toBe('success');
        expect(res2.status).toBe('stale');
      } finally {
        for (const req of reqs) {
          if (!req.cancelled) {
            req.flush({}, { status: 202, statusText: 'Accepted' });
          }
        }
        await Promise.allSettled([p1, p2]);
      }
    });
  });

  describe('401 Classification as ProblemDetails (M5)', () => {
    it('(M5 Detector) classifies 401 from confirm as handled ProblemDetails error', async () => {
      const confirmPromise = service.confirmPasswordReset(
        {
          email: 'user@example.com',
          code: '111111',
          newPassword: 'Password123!',
        },
        dummyLeaseId,
      );
      await flushAsync();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      req.flush(
        {
          errorCode: 'Auth.InvalidPasswordResetCode',
          status: 401,
          title: 'Unauthorized',
        },
        { status: 401, statusText: 'Unauthorized' },
      );

      const result = await confirmPromise;
      expect(result.status).toBe('handled-error');
      if (result.status === 'handled-error' && isRecord(result.error)) {
        expect(result.error['errorCode']).toBe('Auth.InvalidPasswordResetCode');
      }
    });
  });

  describe('Deferred Ownership & Toast Suppression on Unmount (M6)', () => {
    it('(M6 Detector) suppresses error toast when 500 error arrives after component unmounts and lease is unregistered', async () => {
      const reqPromise = service.requestPasswordReset('unmounted@example.com', dummyLeaseId);
      await flushAsync();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);

      // Component unmounts: lease unregistered
      service.unregisterPageLease(dummyLeaseId);

      req.flush(
        { errorCode: 'Common.UnexpectedError', status: 500 },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await reqPromise;
      await flushAsync();

      expect(messageService.add).not.toHaveBeenCalled();
    });
  });

  describe('Q5 Durability & Service Guard Boundary (M8)', () => {
    it('(M8 Detector) rejects confirm without dispatching HTTP request when requiresNewCode is latched to true', async () => {
      // Step 1: confirm encounters 500 -> latches requiresNewCode = true
      const firstConfirm = service.confirmPasswordReset(
        {
          email: 'user@example.com',
          code: '123456',
          newPassword: 'Password123!',
        },
        dummyLeaseId,
      );
      await flushAsync();

      const req1 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      req1.flush(
        { errorCode: 'Common.UnexpectedError', status: 500 },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await firstConfirm;
      expect(service.requiresNewCode()).toBe(true);

      // Step 2: Attempting to confirm again while latched must NOT dispatch HTTP request
      let matchedRequests: TestRequest[] = [];
      let confirmPromise: Promise<unknown> | null = null;
      try {
        confirmPromise = service.confirmPasswordReset(
          {
            email: 'user@example.com',
            code: '123456',
            newPassword: 'Password123!',
          },
          dummyLeaseId,
        );
        matchedRequests = httpTesting.match(
          (r) => r.method === 'POST' && r.url.endsWith('/api/auth/password-reset/confirm'),
        );
        expect(matchedRequests.length).toBe(0);
        const result2 = await confirmPromise;
        expect(result2).toEqual({
          status: 'handled-error',
          error: expect.any(Error),
        });
      } finally {
        for (const req of matchedRequests) {
          if (!req.cancelled) {
            req.flush(null, { status: 200, statusText: 'OK' });
          }
        }
        if (confirmPromise) {
          await confirmPromise.catch(() => null);
        }
      }

      // Step 3: Resending code unlocks the latch
      const resendPromise = service.requestPasswordReset('user@example.com', dummyLeaseId);
      await flushAsync();
      const resendReq = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      resendReq.flush({}, { status: 202, statusText: 'Accepted' });
      await resendPromise;

      expect(service.requiresNewCode()).toBe(false);
    });
  });

  describe('Retry-After Deadline Max Preservation (M9)', () => {
    it('(M9 Detector) preserves the longer active deadline when a subsequent 429 response contains a shorter Retry-After', async () => {
      // First 429 returns Retry-After: 60
      const p1 = service.requestPasswordReset('rate@example.com', dummyLeaseId);
      await flushAsync();
      const req1 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      req1.flush(
        { errorCode: 'Common.RateLimitExceeded', status: 429 },
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '60' },
        },
      );
      await p1;

      const initialDeadline = service.cooldownDeadline();
      expect(initialDeadline).not.toBeNull();

      // Second 429 returns Retry-After: 10
      service.cooldownDeadline.set(0);
      const p2 = service.requestPasswordReset('rate@example.com', dummyLeaseId);
      await flushAsync();
      const req2 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      service.cooldownDeadline.set(initialDeadline);
      req2.flush(
        { errorCode: 'Common.RateLimitExceeded', status: 429 },
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '10' },
        },
      );
      await p2;

      const updatedDeadline = service.cooldownDeadline();
      expect(updatedDeadline).toBe(initialDeadline);
      expect(service.remainingCooldownSeconds()).toBeGreaterThan(50);
    });
  });

  describe('Session E2 Isolation & Late In-flight E1 Response', () => {
    it('in-flight E1 recovery request arriving after E2 login does NOT overwrite E2 credentials or dispatch toasts', async () => {
      const e1Email = 'e1@example.com';
      const reqPromise = service.requestPasswordReset(e1Email, dummyLeaseId);
      await flushAsync();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);

      // Simulate E2 login occurring in another tab / session
      sessionStateSignal.set('authenticated');
      currentEpochValue = 2;
      tokenStorage.setAccessToken('E2-ACCESS-TOKEN');
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'E2-REFRESH-COOKIE');

      // E1 response arrives with 500 error
      req.flush(
        { errorCode: 'Common.UnexpectedError', status: 500 },
        { status: 500, statusText: 'Internal Server Error' },
      );

      const result = await reqPromise;
      expect(result.status).toBe('stale');

      // Stale toast must not be emitted
      expect(messageService.add).not.toHaveBeenCalled();

      // E2 session must remain intact
      expect(tokenStorage.accessToken()).toBe('E2-ACCESS-TOKEN');
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBe('E2-REFRESH-COOKIE');
    });
  });

  describe('Real Component & Service Integration Boundary', () => {
    it('Forgot Password component mounts with real service, dispatches request, and transitions to Reset Password on 202', async () => {
      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      forgotComp['form'].controls.email.setValue('boundary@example.com');
      forgotComp['form'].controls.email.markAsDirty();
      harness.detectChanges();

      const submitPromise = forgotComp.onSubmit();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email: 'boundary@example.com' });
      req.flush({}, { status: 202, statusText: 'Accepted' });
      await submitPromise;
      await flushAsync();
      harness.detectChanges();

      expect(service.recoveryEmail()).toBe('boundary@example.com');
      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);
    });

    it('Reset Password component mounts with real service context, validates 400 validation error with { server: true } marker and reactive ARIA error message', async () => {
      service.recoveryEmail.set('boundary@example.com');
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('NewPassword123!');
      resetComp['form'].controls.confirmPassword.setValue('NewPassword123!');
      harness.detectChanges();

      const submitPromise = resetComp.onSubmit();

      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      expect(req.request.method).toBe('POST');
      req.flush(
        {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [{ field: 'code', code: 'Auth.InvalidPasswordResetCode' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await submitPromise;
      await flushAsync();
      harness.detectChanges();

      expect(resetComp['form'].controls.code.errors?.['server']).toBe(true);
      expect(resetComp['form'].controls.code.invalid).toBe(true);
      expect(resetComp['form'].invalid).toBe(true);
      expect(resetComp['isSubmitDisabled']()).toBe(true);
      expect(resetComp['codeDescribedBy']()).toBe('reset-code-server-error');
      expect(resetComp['codeServerError']()).not.toBeNull();

      // User types into code -> clears server error and marker
      resetComp.onCodeInput();
      harness.detectChanges();

      expect(resetComp['form'].controls.code.errors?.['server']).toBeUndefined();
      expect(resetComp['codeServerError']()).toBeNull();
    });

    // 1. Checking same epoch, mounted Reset (§R17.5.1)
    it('Boundary 1: handles checking same epoch on mounted Reset: clears secrets and raw errors, asserts pristine and untouched, preserves email/exact deadlines/Q5 latch, and tests both Q5 false and true subcases', async () => {
      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      // Forgot DOM submit -> HTTP 202 -> routed Reset
      const emailInput = harness.routeNativeElement?.querySelector('#forgot-email');
      if (emailInput instanceof HTMLInputElement) {
        emailInput.value = 'checking-boundary@example.com';
        emailInput.dispatchEvent(new Event('input'));
      }
      forgotComp['form'].controls.email.markAsDirty();
      forgotComp['form'].controls.email.markAsTouched();
      harness.detectChanges();

      const submitForgotPromise = forgotComp.onSubmit();
      const req1 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      req1.flush({}, { status: 202, statusText: 'Accepted' });
      await submitForgotPromise;
      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);
      const rawReset = harness.routeDebugElement?.componentInstance;
      if (!(rawReset instanceof ResetPassword)) {
        expect.fail('Expected route component to be ResetPassword');
      }
      const resetComp = rawReset;
      expect(resetComp).toBeInstanceOf(ResetPassword);

      // Keep confirm cooldown at 0 so submit is enabled
      service.cooldownDeadline.set(0);
      service.confirmCooldownDeadline.set(0);
      harness.detectChanges();

      // Fill DOM 3 secrets
      const codeInput = harness.routeNativeElement?.querySelector('#reset-code');
      const passInput = harness.routeNativeElement?.querySelector('#reset-new-password');
      const confirmPassInput = harness.routeNativeElement?.querySelector('#reset-confirm-password');

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      if (codeInput instanceof HTMLInputElement) {
        codeInput.value = '123456';
        codeInput.dispatchEvent(new Event('input'));
      }
      if (passInput instanceof HTMLInputElement) {
        passInput.value = 'Password123!';
        passInput.dispatchEvent(new Event('input'));
      }
      if (confirmPassInput instanceof HTMLInputElement) {
        confirmPassInput.value = 'Password123!';
        confirmPassInput.dispatchEvent(new Event('input'));
      }
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      // Submit 400 validation error with Code, NewPassword, and form-level errors
      const resetSubmitBtn = harness.routeNativeElement?.querySelector('button[type="submit"]');
      if (resetSubmitBtn instanceof HTMLButtonElement) {
        expect(resetSubmitBtn.disabled).toBe(false);
      }
      const submit400Promise = resetComp.onSubmit();
      const confirmReq = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      confirmReq.flush(
        {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
            { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
            { field: 'General', code: 'Common.InvalidData' },
          ],
          traceId: 'trace-boundary-1',
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await submit400Promise;
      await flushAsync();
      harness.detectChanges();

      expect(resetComp['rawCodeError']()).not.toBeNull();
      expect(resetComp['rawNewPasswordError']()).not.toBeNull();
      expect(resetComp['rawFormError']()).not.toBeNull();
      expect(resetComp['form'].controls.code.errors?.['server']).toBe(true);
      expect(resetComp['form'].controls.newPassword.errors?.['server']).toBe(true);
      expect(resetComp['form'].dirty).toBe(true);
      expect(resetComp['form'].touched).toBe(true);

      // Now set BOTH dual deadlines to active future timestamps before checking transition
      const snapReqDeadline = Date.now() + 60000;
      const snapConfirmDeadline = Date.now() + 90000;
      service.cooldownDeadline.set(snapReqDeadline);
      service.confirmCooldownDeadline.set(snapConfirmDeadline);
      harness.detectChanges();

      // Snapshot exact values before checking
      const snapEmail = service.recoveryEmail();
      const snapLatch = service.requiresNewCode();
      expect(snapEmail).toBe('checking-boundary@example.com');
      expect(snapLatch).toBe(false);

      // Transition to checking
      sessionStateSignal.set('checking');
      harness.detectChanges();
      await flushAsync();

      // Native inputs empty
      if (codeInput instanceof HTMLInputElement) {
        expect(codeInput.value).toBe('');
      }
      if (passInput instanceof HTMLInputElement) {
        expect(passInput.value).toBe('');
      }
      if (confirmPassInput instanceof HTMLInputElement) {
        expect(confirmPassInput.value).toBe('');
      }

      // Form pristine and untouched
      expect(resetComp['form'].pristine).toBe(true);
      expect(resetComp['form'].untouched).toBe(true);

      // Raw errors and server markers cleared
      expect(resetComp['rawCodeError']()).toBeNull();
      expect(resetComp['rawNewPasswordError']()).toBeNull();
      expect(resetComp['rawFormError']()).toBeNull();
      expect(resetComp['form'].controls.code.errors?.['server']).toBeUndefined();
      expect(resetComp['form'].controls.newPassword.errors?.['server']).toBeUndefined();
      expect(harness.routeNativeElement?.querySelector('#reset-code-server-error')).toBeNull();
      expect(harness.routeNativeElement?.querySelector('#reset-password-server-error')).toBeNull();
      expect(harness.routeNativeElement?.querySelector('p-message[severity="error"]')).toBeNull();

      // Lease invalid and submit button disabled
      expect(resetComp['pageLeaseId']()).toBeNull();
      expect(service.hasValidLease(resetComp['pageLeaseId']())).toBe(false);
      if (resetSubmitBtn instanceof HTMLButtonElement) {
        expect(resetSubmitBtn.disabled).toBe(true);
      } else {
        expect(resetSubmitBtn?.hasAttribute('disabled')).toBe(true);
      }

      // Email, exact dual deadlines, and Q5 latch preserved unchanged
      expect(service.recoveryEmail()).toBe(snapEmail);
      expect(service.cooldownDeadline()).toBe(snapReqDeadline);
      expect(service.confirmCooldownDeadline()).toBe(snapConfirmDeadline);
      expect(service.requiresNewCode()).toBe(snapLatch);

      // Return to anonymous in same epoch
      sessionStateSignal.set('anonymous');
      sessionEpochSignal.set(1);
      harness.detectChanges();
      await flushAsync();

      // New lease granted after committedEpoch, form still pristine and empty
      expect(resetComp['pageLeaseId']()).not.toBeNull();
      expect(service.hasValidLease(resetComp['pageLeaseId']())).toBe(true);
      if (codeInput instanceof HTMLInputElement) {
        expect(codeInput.value).toBe('');
      }
      expect(resetComp['form'].pristine).toBe(true);
      expect(resetComp['form'].untouched).toBe(true);

      // Subcase: Q5 true latch retention across checking activated via REAL confirm uncertainty boundary
      service.confirmCooldownDeadline.set(0);
      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      if (codeInput instanceof HTMLInputElement) {
        codeInput.value = '123456';
        codeInput.dispatchEvent(new Event('input'));
      }
      if (passInput instanceof HTMLInputElement) {
        passInput.value = 'Password123!';
        passInput.dispatchEvent(new Event('input'));
      }
      if (confirmPassInput instanceof HTMLInputElement) {
        confirmPassInput.value = 'Password123!';
        confirmPassInput.dispatchEvent(new Event('input'));
      }
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      const pConfirm500 = resetComp.onSubmit();
      const req500 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      req500.flush(
        { errorCode: 'Common.UnexpectedError', status: 500 },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await pConfirm500;
      await flushAsync();
      harness.detectChanges();

      // Confirm 500 activated Q5 true via service uncertainty
      expect(service.requiresNewCode()).toBe(true);

      // Transition checking -> anonymous in same epoch: Q5 true latch is retained!
      sessionStateSignal.set('checking');
      harness.detectChanges();
      await flushAsync();
      expect(service.requiresNewCode()).toBe(true);

      sessionStateSignal.set('anonymous');
      harness.detectChanges();
      await flushAsync();
      expect(service.requiresNewCode()).toBe(true);
      if (resetSubmitBtn instanceof HTMLButtonElement) {
        expect(resetSubmitBtn.disabled).toBe(true);
      } else {
        expect(resetSubmitBtn?.hasAttribute('disabled')).toBe(true);
      }
    });

    // 2. Old lock/stale via reacquisition (§R17.5.2)
    it('Boundary 2: retains in-flight mutation lock across lease reacquisition, rejects competing submit when form is re-validated, discards stale 500 without updating state or emitting deferred toast, and releases lock on settle', async () => {
      service.recoveryEmail.set('lock-stale@example.com');
      service.cooldownDeadline.set(0);
      service.confirmCooldownDeadline.set(0);
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      const codeInput = harness.routeNativeElement?.querySelector('#reset-code');
      const passInput = harness.routeNativeElement?.querySelector('#reset-new-password');
      const confirmPassInput = harness.routeNativeElement?.querySelector('#reset-confirm-password');

      expect(codeInput).toBeInstanceOf(HTMLInputElement);
      expect(passInput).toBeInstanceOf(HTMLInputElement);
      expect(confirmPassInput).toBeInstanceOf(HTMLInputElement);
      if (
        !(codeInput instanceof HTMLInputElement) ||
        !(passInput instanceof HTMLInputElement) ||
        !(confirmPassInput instanceof HTMLInputElement)
      ) {
        throw new Error('Form controls missing in DOM');
      }

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      codeInput.value = '123456';
      codeInput.dispatchEvent(new Event('input'));
      passInput.value = 'Password123!';
      passInput.dispatchEvent(new Event('input'));
      confirmPassInput.value = 'Password123!';
      confirmPassInput.dispatchEvent(new Event('input'));
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      expect(resetComp['form'].valid).toBe(true);
      expect(resetComp['isSubmitDisabled']()).toBe(false);

      let inFlightPromise: Promise<void> | null = null;
      let p2: Promise<void> | null = null;
      let p3: Promise<void> | null = null;
      let initialReqs: TestRequest[] = [];
      let competingReqs: TestRequest[] = [];
      try {
        inFlightPromise = resetComp.onSubmit();
        await flushAsync();

        initialReqs = httpTesting.match(`${apiBase}/api/auth/password-reset/confirm`);
        expect(initialReqs).toHaveLength(1);
        expect(service.isPendingMutation()).toBe(true);

        // Transition checking -> anonymous in same epoch while confirm is in-flight
        sessionStateSignal.set('checking');
        harness.detectChanges();
        sessionStateSignal.set('anonymous');
        harness.detectChanges();
        await flushAsync();

        // Verify new lease re-acquired
        expect(resetComp['pageLeaseId']()).not.toBeNull();
        expect(service.hasValidLease(resetComp['pageLeaseId']())).toBe(true);

        // Checking cleared secrets in form, so form is currently invalid
        expect(resetComp['form'].invalid).toBe(true);

        // RE-ENTER VALID SECRETS in DOM controls so form validity is true!
        resetComp['form'].controls.code.setValue('123456');
        resetComp['form'].controls.newPassword.setValue('Password123!');
        resetComp['form'].controls.confirmPassword.setValue('Password123!');
        codeInput.value = '123456';
        codeInput.dispatchEvent(new Event('input'));
        passInput.value = 'Password123!';
        passInput.dispatchEvent(new Event('input'));
        confirmPassInput.value = 'Password123!';
        confirmPassInput.dispatchEvent(new Event('input'));
        resetComp['form'].markAsDirty();
        resetComp['form'].markAsTouched();
        harness.detectChanges();

        // PROVE: form is 100% valid and lease is valid
        expect(resetComp['form'].valid).toBe(true);
        expect(resetComp['form'].invalid).toBe(false);

        // Competing submission attempt MUST NOT dispatch a second POST request!
        p2 = resetComp.onSubmit();
        await flushAsync();

        // Detector: competing submit dispatched 0 new requests (behavioral HTTP count check)
        competingReqs = httpTesting.match(`${apiBase}/api/auth/password-reset/confirm`);
        expect(competingReqs).toHaveLength(0);

        // The ONLY reason competing submit was blocked is because in-flight lock was retained!
        expect(resetComp['isPendingMutation']()).toBe(true);
        expect(service.isPendingMutation()).toBe(true);
        expect(resetComp['isSubmitDisabled']()).toBe(true);

        // Flush original in-flight request as 500 error
        initialReqs[0].flush(
          { errorCode: 'Common.UnexpectedError', status: 500 },
          { status: 500, statusText: 'Internal Server Error' },
        );

        await inFlightPromise;
        if (p2) await p2;
        await flushAsync();
        harness.detectChanges();

        // Stale response must NOT update email, Q5, or emit deferred toast
        expect(service.recoveryEmail()).toBe('lock-stale@example.com');
        expect(service.requiresNewCode()).toBe(false);
        expect(service.consumeSuccessNotice()).toBeNull();
        expect(messageService.add).not.toHaveBeenCalled();
        expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);

        // Lock released on settlement
        expect(service.isPendingMutation()).toBe(false);

        // Re-entering valid inputs now dispatches exactly 1 new POST
        resetComp['form'].controls.code.setValue('654321');
        resetComp['form'].controls.newPassword.setValue('NewPassword123!');
        resetComp['form'].controls.confirmPassword.setValue('NewPassword123!');
        codeInput.value = '654321';
        codeInput.dispatchEvent(new Event('input'));
        passInput.value = 'NewPassword123!';
        passInput.dispatchEvent(new Event('input'));
        confirmPassInput.value = 'NewPassword123!';
        confirmPassInput.dispatchEvent(new Event('input'));
        resetComp['form'].markAsDirty();
        resetComp['form'].markAsTouched();
        harness.detectChanges();

        p3 = resetComp.onSubmit();
        await flushAsync();
        const req3 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        req3.flush({}, { status: 200, statusText: 'OK' });
        await p3;
        await flushAsync();
      } finally {
        for (const req of initialReqs) {
          if (!req.cancelled) {
            try {
              req.flush({}, { status: 200, statusText: 'OK' });
            } catch {
              // Already flushed
            }
          }
        }
        for (const req of competingReqs) {
          if (!req.cancelled) {
            try {
              req.flush({}, { status: 200, statusText: 'OK' });
            } catch {
              // Already flushed
            }
          }
        }
        const remainingReqs = httpTesting.match(`${apiBase}/api/auth/password-reset/confirm`);
        for (const r of remainingReqs) {
          if (!r.cancelled) {
            try {
              r.flush({}, { status: 200, statusText: 'OK' });
            } catch {
              // Already flushed
            }
          }
        }
        if (inFlightPromise) {
          await inFlightPromise.catch(() => null);
        }
        if (p2) {
          await p2.catch(() => null);
        }
        if (p3) {
          await p3.catch(() => null);
        }
      }
    });

    it('Boundary 2b (old success): retains in-flight mutation lock across lease reacquisition, rejects competing submit when form is re-validated, discards stale 200 without navigating or creating notice ticket, preserves email and deadlines, and releases lock on settle', async () => {
      service.recoveryEmail.set('lock-stale-200@example.com');
      const fixedCooldown = Date.now() + 60000;
      const fixedConfirmCooldown = 0;
      service.cooldownDeadline.set(fixedCooldown);
      service.confirmCooldownDeadline.set(fixedConfirmCooldown);
      service.requiresNewCode.set(false);

      const beforeCooldown = service.cooldownDeadline();
      const beforeConfirmCooldown = service.confirmCooldownDeadline();
      const beforeRequiresNewCode = service.requiresNewCode();
      const beforeNotice = service.consumeSuccessNotice();
      expect(beforeNotice).toBeNull();

      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      const codeInput = harness.routeNativeElement?.querySelector('#reset-code');
      const passInput = harness.routeNativeElement?.querySelector('#reset-new-password');
      const confirmPassInput = harness.routeNativeElement?.querySelector('#reset-confirm-password');

      expect(codeInput).toBeInstanceOf(HTMLInputElement);
      expect(passInput).toBeInstanceOf(HTMLInputElement);
      expect(confirmPassInput).toBeInstanceOf(HTMLInputElement);
      if (
        !(codeInput instanceof HTMLInputElement) ||
        !(passInput instanceof HTMLInputElement) ||
        !(confirmPassInput instanceof HTMLInputElement)
      ) {
        throw new Error('Form controls missing in DOM');
      }

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      codeInput.value = '123456';
      codeInput.dispatchEvent(new Event('input'));
      passInput.value = 'Password123!';
      passInput.dispatchEvent(new Event('input'));
      confirmPassInput.value = 'Password123!';
      confirmPassInput.dispatchEvent(new Event('input'));
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      expect(resetComp['form'].valid).toBe(true);

      let initialReqs: TestRequest[] = [];
      let competingReqs: TestRequest[] = [];
      let inFlightPromise: Promise<void> | undefined;
      let p2: Promise<void> | undefined;

      try {
        inFlightPromise = resetComp.onSubmit();
        await flushAsync();

        initialReqs = httpTesting.match(`${apiBase}/api/auth/password-reset/confirm`);
        expect(initialReqs).toHaveLength(1);
        expect(service.isPendingMutation()).toBe(true);

        // Transition checking -> anonymous in same epoch while confirm is in-flight
        sessionStateSignal.set('checking');
        harness.detectChanges();
        sessionStateSignal.set('anonymous');
        harness.detectChanges();
        await flushAsync();

        // Verify new lease re-acquired
        expect(resetComp['pageLeaseId']()).not.toBeNull();
        expect(service.hasValidLease(resetComp['pageLeaseId']())).toBe(true);

        // Checking cleared secrets in form, so form is currently invalid
        expect(resetComp['form'].invalid).toBe(true);

        // Re-enter valid secrets in DOM controls so form validity is true
        resetComp['form'].controls.code.setValue('123456');
        resetComp['form'].controls.newPassword.setValue('Password123!');
        resetComp['form'].controls.confirmPassword.setValue('Password123!');
        codeInput.value = '123456';
        codeInput.dispatchEvent(new Event('input'));
        passInput.value = 'Password123!';
        passInput.dispatchEvent(new Event('input'));
        confirmPassInput.value = 'Password123!';
        confirmPassInput.dispatchEvent(new Event('input'));
        resetComp['form'].markAsDirty();
        resetComp['form'].markAsTouched();
        harness.detectChanges();

        expect(resetComp['form'].valid).toBe(true);

        // Competing submission attempt MUST NOT dispatch a second POST request
        p2 = resetComp.onSubmit();
        await flushAsync();

        competingReqs = httpTesting.match(`${apiBase}/api/auth/password-reset/confirm`);
        expect(competingReqs).toHaveLength(0);
        expect(service.isPendingMutation()).toBe(true);

        // Flush original in-flight request as 200 OK
        initialReqs[0].flush({}, { status: 200, statusText: 'OK' });
        await inFlightPromise;
        if (p2) await p2;
        await flushAsync();
        harness.detectChanges();

        // Stale 200 MUST NOT navigate or create success notice!
        expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);
        expect(service.consumeSuccessNotice()).toBeNull();
        expect(service.recoveryEmail()).toBe('lock-stale-200@example.com');
        expect(service.cooldownDeadline()).toBe(beforeCooldown);
        expect(service.confirmCooldownDeadline()).toBe(beforeConfirmCooldown);
        expect(service.requiresNewCode()).toBe(beforeRequiresNewCode);
        expect(messageService.add).not.toHaveBeenCalled();

        // Mutation lock released on settlement
        expect(service.isPendingMutation()).toBe(false);
      } finally {
        for (const req of [...initialReqs, ...competingReqs]) {
          if (!req.cancelled) {
            try {
              req.flush({}, { status: 200, statusText: 'OK' });
            } catch {
              // Already flushed
            }
          }
        }
        if (inFlightPromise) {
          try {
            await inFlightPromise;
          } catch {
            // Settled
          }
        }
        if (p2) {
          try {
            await p2;
          } catch {
            // Settled
          }
        }
      }
    });

    it('Boundary 2c (deferred error toast - checking invalidation): pending language when 500 error arrives, followed by checking transition before language settlement, cancels deferred error toast', async () => {
      service.recoveryEmail.set('deferred-toast-checking@example.com');
      service.cooldownDeadline.set(0);
      service.confirmCooldownDeadline.set(0);
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      // Trigger language switch to 'en' so i18n settlement is pending
      translate.resetLang('en');
      languageService.setLanguage('en');
      expect(languageService.lastSettlement()).toBeNull();

      try {
        const confirmPromise = resetComp.onSubmit();
        await flushAsync();

        const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        req.flush(
          { errorCode: 'Common.UnexpectedError', status: 500 },
          { status: 500, statusText: 'Internal Server Error' },
        );
        await confirmPromise;
        await flushAsync();

        // While language is still pending, verify no toast has been shown yet
        expect(messageService.add).not.toHaveBeenCalled();

        // Transition to checking (invalidating lease and context)
        sessionStateSignal.set('checking');
        harness.detectChanges();
        await flushAsync();

        // Return to anonymous
        sessionStateSignal.set('anonymous');
        harness.detectChanges();
        await flushAsync();

        // Now language settles
        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        // PROVE: deferred toast was cancelled by checking transition / ownership invalidation!
        expect(messageService.add).not.toHaveBeenCalled();
      } finally {
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    it('Boundary 2c (deferred error toast - positive control): proves toast is deferred during pending language and emitted when lease remains valid on settlement', async () => {
      service.recoveryEmail.set('deferred-toast-positive@example.com');
      service.cooldownDeadline.set(0);
      service.confirmCooldownDeadline.set(0);
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      translate.resetLang('en');
      languageService.setLanguage('en');
      expect(languageService.lastSettlement()).toBeNull();

      try {
        const p1 = resetComp.onSubmit();
        await flushAsync();
        const r1 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        r1.flush(
          { errorCode: 'Common.UnexpectedError', status: 500 },
          { status: 500, statusText: 'Internal Server Error' },
        );
        await p1;
        await flushAsync();

        // Toast is deferred while language is pending
        expect(messageService.add).not.toHaveBeenCalled();

        // Language settles while component remains mounted with valid lease
        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        // PROVE: Positive control shows 1 error toast when lease is valid
        expect(messageService.add).toHaveBeenCalledTimes(1);
        expect(messageService.add).toHaveBeenCalledWith(
          expect.objectContaining({
            severity: 'error',
          }),
        );
      } finally {
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    it('Boundary 2c (deferred error toast - unmount invalidation): proves unmount before language settlement cancels deferred toast, emitting 0 toasts', async () => {
      service.recoveryEmail.set('deferred-toast-unmount@example.com');
      service.cooldownDeadline.set(0);
      service.confirmCooldownDeadline.set(0);
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      translate.resetLang('en');
      languageService.setLanguage('en');
      expect(languageService.lastSettlement()).toBeNull();

      try {
        const p2 = resetComp.onSubmit();
        await flushAsync();
        const r2 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        r2.flush(
          { errorCode: 'Common.UnexpectedError', status: 500 },
          { status: 500, statusText: 'Internal Server Error' },
        );
        await p2;
        await flushAsync();

        // Toast deferred while language is pending
        expect(messageService.add).not.toHaveBeenCalled();

        // Unmount ResetPassword component by navigating to another route before language settles
        await harness.navigateByUrl(ROUTES_REGISTRY.forgotPassword.router);
        await flushAsync();
        harness.detectChanges();

        // Language settles after unmount
        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        // PROVE: Unmount revoked lease ownership, cancelling deferred toast (0 calls)
        expect(messageService.add).not.toHaveBeenCalled();
      } finally {
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    // 3. Direct access / reload without context (§R17.5.3)
    it('Boundary 3a: redirects directly to Forgot Password in real router outlet when Reset Password is accessed without recovery context, with empty email input and 0 API calls', async () => {
      service.clearContext();
      expect(service.recoveryEmail()).toBeNull();

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(ROUTES_REGISTRY.resetPassword.router);
      await flushAsync();
      harness.detectChanges();

      // Settle router to Forgot Password
      expect(router.url).toBe(ROUTES_REGISTRY.forgotPassword.router);
      expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(ForgotPassword);

      // Email input empty in routed DOM
      const emailInput = harness.routeNativeElement?.querySelector('#forgot-email');
      expect(emailInput).toBeInstanceOf(HTMLInputElement);
      if (emailInput instanceof HTMLInputElement) {
        expect(emailInput.value).toBe('');
      }

      // 0 request/confirm API calls and no active Reset lease
      httpTesting.expectNone(`${apiBase}/api/auth/password-reset/request`);
      httpTesting.expectNone(`${apiBase}/api/auth/password-reset/confirm`);
      expect(service.recoveryEmail()).toBeNull();
    });

    it('Boundary 3b: fresh in-memory reload fixture without recovery context redirects to Forgot Password with empty email input and 0 API calls', async () => {
      service.clearContext();
      expect(service.recoveryEmail()).toBeNull();

      // Second fresh in-memory reload fixture
      const harness2 = await RouterTestingHarness.create();
      await harness2.navigateByUrl(ROUTES_REGISTRY.resetPassword.router);
      await flushAsync();
      harness2.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.forgotPassword.router);
      expect(harness2.routeDebugElement?.componentInstance).toBeInstanceOf(ForgotPassword);
      const emailInput2 = harness2.routeNativeElement?.querySelector('#forgot-email');
      expect(emailInput2).toBeInstanceOf(HTMLInputElement);
      if (emailInput2 instanceof HTMLInputElement) {
        expect(emailInput2.value).toBe('');
      }
      httpTesting.expectNone(`${apiBase}/api/auth/password-reset/request`);
      httpTesting.expectNone(`${apiBase}/api/auth/password-reset/confirm`);
    });

    // 4. Real Reset confirm 200 -> real Login success notice (§R17.5.4)
    it('Boundary 4a: routes Reset confirm 200 -> real Login, consumes ticket once on init, waits for pending language, emits exactly 1 success toast on settlement', async () => {
      service.clearContext();
      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      // 1. Establish context via real Forgot Password DOM submit -> 202 Accepted
      const forgotEmailInput = harness.routeNativeElement?.querySelector('#forgot-email');
      expect(forgotEmailInput).toBeInstanceOf(HTMLInputElement);
      if (forgotEmailInput instanceof HTMLInputElement) {
        forgotEmailInput.value = 'user-notice@example.com';
        forgotEmailInput.dispatchEvent(new Event('input'));
      }
      forgotComp['form'].controls.email.setValue('user-notice@example.com');
      forgotComp['form'].markAsDirty();
      harness.detectChanges();

      const forgotPromise = forgotComp.onSubmit();
      await flushAsync();

      const forgotReq = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      forgotReq.flush({}, { status: 202, statusText: 'Accepted' });
      await forgotPromise;
      await flushAsync();
      harness.detectChanges();

      // 2. Verified routed transition to Reset Password
      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);
      const resetComp = harness.routeDebugElement?.componentInstance;
      expect(resetComp).toBeInstanceOf(ResetPassword);
      if (!(resetComp instanceof ResetPassword)) {
        throw new Error('ResetPassword instance expected in router outlet');
      }

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      // Initiate language transition to 'en' so language loading is pending
      languageService.setLanguage('en');
      expect(languageService.lastSettlement()).toBeNull();

      try {
        const confirmPromise = resetComp.onSubmit();
        const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        req.flush({}, { status: 200, statusText: 'OK' });
        await confirmPromise;
        await flushAsync();
        harness.detectChanges();

        // Routed to real Login
        expect(router.url).toBe(ROUTES_REGISTRY.login.router);
        const rawLogin = harness.routeDebugElement?.componentInstance;
        expect(rawLogin).toBeInstanceOf(Login);

        // Ticket is consumed immediately on Login init
        expect(service.consumeSuccessNotice()).toBeNull();

        // Because language is still pending, toast must NOT be emitted yet!
        expect(messageService.add).not.toHaveBeenCalled();

        // Now flush language request
        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        // Exactly 1 success toast emitted
        expect(messageService.add).toHaveBeenCalledTimes(1);
        expect(messageService.add).toHaveBeenCalledWith(
          expect.objectContaining({
            severity: 'success',
            summary: 'Password Reset Successful',
            detail:
              'Your password has been reset successfully. Prior sessions have been revoked. Please sign in with your username and new password.',
          }),
        );

        // Revisit Login: ticket already consumed, 0 additional toasts emitted
        await harness.navigateByUrl(ROUTES_REGISTRY.login.router);
        await flushAsync();
        expect(messageService.add).toHaveBeenCalledTimes(1);
      } finally {
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    it('Boundary 4b: invalidates pending success toast when session transitions to checking during pending language, emitting 0 toasts on settlement', async () => {
      service.recoveryEmail.set('user-inval@example.com');
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      languageService.setLanguage('en');
      expect(languageService.lastSettlement()).toBeNull();

      try {
        const confirmPromise = resetComp.onSubmit();
        const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        req.flush({}, { status: 200, statusText: 'OK' });
        await confirmPromise;
        await flushAsync();
        harness.detectChanges();

        expect(router.url).toBe(ROUTES_REGISTRY.login.router);
        expect(service.consumeSuccessNotice()).toBeNull();
        expect(messageService.add).not.toHaveBeenCalled();

        // Transition session to 'checking' while language is pending!
        sessionStateSignal.set('checking');
        harness.detectChanges();
        await flushAsync();

        // Return to anonymous in same epoch
        sessionStateSignal.set('anonymous');
        harness.detectChanges();
        await flushAsync();

        // Now language settles
        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        // Notice ticket was invalidated by checking transition: 0 success toast emitted!
        expect(messageService.add).not.toHaveBeenCalled();
      } finally {
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    it('Boundary 4c: suppresses success toast when notice ticket exceeds TTL before settlement', async () => {
      service.recoveryEmail.set('user-ttl@example.com');
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      languageService.setLanguage('en');

      try {
        const confirmPromise = resetComp.onSubmit();
        const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        req.flush({}, { status: 200, statusText: 'OK' });
        await confirmPromise;
        await flushAsync();
        harness.detectChanges();

        expect(router.url).toBe(ROUTES_REGISTRY.login.router);

        // Advance clock past NOTICE_TICKET_TTL_MS (5000ms)
        const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10000);

        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        expect(messageService.add).not.toHaveBeenCalled();
        dateSpy.mockRestore();
      } finally {
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    it('Boundary 4d: suppresses success toast when Login unmounts during pending language settlement', async () => {
      service.recoveryEmail.set('user-unmount@example.com');
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      languageService.setLanguage('en');

      try {
        const confirmPromise = resetComp.onSubmit();
        const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        req.flush({}, { status: 200, statusText: 'OK' });
        await confirmPromise;
        await flushAsync();
        harness.detectChanges();

        expect(router.url).toBe(ROUTES_REGISTRY.login.router);

        // Unmount / navigate away to Forgot Password before language settles
        await harness.navigateByUrl(ROUTES_REGISTRY.forgotPassword.router);
        await flushAsync();
        harness.detectChanges();

        // Now language settles
        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        // 0 toasts emitted because component unmounted
        expect(messageService.add).not.toHaveBeenCalled();
      } finally {
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    it('Boundary 4e: invalidates pending success toast when session epoch is bumped in fresh fixture with context created via Forgot DOM->202', async () => {
      // 1. Fresh fixture
      const harness = await RouterTestingHarness.create();

      // 2. Context created via Forgot DOM -> 202
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );
      const emailInput =
        harness.routeNativeElement?.querySelector<HTMLInputElement>('#forgot-email');
      expect(emailInput).toBeInstanceOf(HTMLInputElement);
      if (emailInput) {
        emailInput.value = 'epoch-inval@example.com';
        emailInput.dispatchEvent(new Event('input'));
      }
      forgotComp['form'].controls.email.setValue('epoch-inval@example.com');
      forgotComp['form'].controls.email.markAsDirty();
      harness.detectChanges();

      const forgotPromise = forgotComp.onSubmit();
      const forgotReq = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      forgotReq.flush({}, { status: 202, statusText: 'Accepted' });
      await forgotPromise;
      await flushAsync();
      harness.detectChanges();

      // Verify routed to ResetPassword
      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);
      expect(service.recoveryEmail()).toBe('epoch-inval@example.com');

      const instance = harness.routeDebugElement?.componentInstance;
      expect(instance).toBeInstanceOf(ResetPassword);
      if (!(instance instanceof ResetPassword)) {
        throw new Error('Expected ResetPassword instance');
      }
      const resetComp = instance;
      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('Password123!');
      resetComp['form'].controls.confirmPassword.setValue('Password123!');
      harness.detectChanges();

      // Pending language
      languageService.setLanguage('en');
      expect(languageService.lastSettlement()).toBeNull();

      try {
        const confirmPromise = resetComp.onSubmit();
        const confirmReq = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
        confirmReq.flush({}, { status: 200, statusText: 'OK' });
        await confirmPromise;
        await flushAsync();
        harness.detectChanges();

        expect(router.url).toBe(ROUTES_REGISTRY.login.router);
        expect(service.consumeSuccessNotice()).toBeNull();
        expect(messageService.add).not.toHaveBeenCalled();

        // Invalidate epoch ONLY (cross-tab session change / logout)
        currentEpochValue = 99;
        sessionEpochSignal.set(99);
        tokenStorage.setSharedEpoch(99);
        harness.detectChanges();
        await flushAsync();

        // Language settles
        const enReq = httpTesting.expectOne('/i18n/en.json');
        enReq.flush(enCatalog);
        await flushAsync();
        harness.detectChanges();

        // Epoch mismatch: toast is suppressed!
        expect(messageService.add).not.toHaveBeenCalled();
      } finally {
        currentEpochValue = 1;
        sessionEpochSignal.set(1);
        tokenStorage.setSharedEpoch(1);
        const pendingEn = httpTesting.match('/i18n/en.json');
        for (const r of pendingEn) {
          if (!r.cancelled) {
            try {
              r.flush(enCatalog);
            } catch {
              // Already flushed
            }
          }
        }
      }
    });

    // 5. Forgot status 500 and status 0 handled separately (§R17.5.5)
    it('Boundary 5a: Forgot status 500 emits exactly 1 global toast, 0 generic form banners, retains email, and does NOT navigate or create fake 202 context', async () => {
      const setTokenSpy = vi.spyOn(tokenStorage, 'setAccessToken');
      const clearTokenSpy = vi.spyOn(tokenStorage, 'clearAccessToken');
      const setTombstoneSpy = vi.spyOn(tokenStorage, 'setTombstone');
      const setRevokedEpochSpy = vi.spyOn(tokenStorage, 'setRevokedEpoch');

      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      forgotComp['form'].controls.email.setValue('user500@example.com');
      forgotComp['form'].controls.email.markAsDirty();
      harness.detectChanges();

      const submitPromise = forgotComp.onSubmit();
      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      req.flush(
        { errorCode: 'Common.UnexpectedError', status: 500 },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await submitPromise;
      await flushAsync();
      harness.detectChanges();

      expect(messageService.add).toHaveBeenCalledTimes(1);
      expect(messageService.add).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error' }),
      );
      expect(harness.routeNativeElement?.querySelector('p-message[severity="error"]')).toBeNull();
      expect(router.url).toBe(ROUTES_REGISTRY.forgotPassword.router);
      expect(forgotComp['form'].controls.email.value).toBe('user500@example.com');
      expect(service.recoveryEmail()).toBeNull();

      // Auth side-effect assertions: 0 token changes, 0 refresh, 0 login, session unchanged
      expect(setTokenSpy).not.toHaveBeenCalled();
      expect(clearTokenSpy).not.toHaveBeenCalled();
      expect(setTombstoneSpy).not.toHaveBeenCalled();
      expect(setRevokedEpochSpy).not.toHaveBeenCalled();
      expect(httpTesting.match(`${apiBase}/api/auth/refresh-token`)).toHaveLength(0);
      expect(httpTesting.match(`${apiBase}/api/auth/login`)).toHaveLength(0);
      expect(sessionStateSignal()).toBe('anonymous');
      expect(sessionEpochSignal()).toBe(1);
    });

    it('Boundary 5b: Forgot status 0 (network error) emits exactly 1 global toast, 0 generic form banners, retains email, and does NOT navigate or create fake 202 context', async () => {
      const setTokenSpy = vi.spyOn(tokenStorage, 'setAccessToken');
      const clearTokenSpy = vi.spyOn(tokenStorage, 'clearAccessToken');
      const setTombstoneSpy = vi.spyOn(tokenStorage, 'setTombstone');
      const setRevokedEpochSpy = vi.spyOn(tokenStorage, 'setRevokedEpoch');

      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      forgotComp['form'].controls.email.setValue('user0@example.com');
      forgotComp['form'].controls.email.markAsDirty();
      harness.detectChanges();

      const submitPromise = forgotComp.onSubmit();
      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      await submitPromise;
      await flushAsync();
      harness.detectChanges();

      expect(messageService.add).toHaveBeenCalledTimes(1);
      expect(messageService.add).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error' }),
      );
      expect(harness.routeNativeElement?.querySelector('p-message[severity="error"]')).toBeNull();
      expect(router.url).toBe(ROUTES_REGISTRY.forgotPassword.router);
      expect(forgotComp['form'].controls.email.value).toBe('user0@example.com');
      expect(service.recoveryEmail()).toBeNull();

      // Auth side-effect assertions: 0 token changes, 0 refresh, 0 login, session unchanged
      expect(setTokenSpy).not.toHaveBeenCalled();
      expect(clearTokenSpy).not.toHaveBeenCalled();
      expect(setTombstoneSpy).not.toHaveBeenCalled();
      expect(setRevokedEpochSpy).not.toHaveBeenCalled();
      expect(httpTesting.match(`${apiBase}/api/auth/refresh-token`)).toHaveLength(0);
      expect(httpTesting.match(`${apiBase}/api/auth/login`)).toHaveLength(0);
      expect(sessionStateSignal()).toBe('anonymous');
      expect(sessionEpochSignal()).toBe(1);
    });

    // 6. Whole-page 202 notice across vi and en (§R17.5.6)
    it('Boundary 6: renders canonical 202 notice and neutral header on whole routed Reset page across both vi and en independently without old conditional text', async () => {
      // 1. Vietnamese flow: Forgot 202 -> routed Reset
      languageService.setLanguage('vi');
      await flushAsync();

      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      forgotComp['form'].controls.email.setValue('canonical-whole@example.com');
      forgotComp['form'].controls.email.markAsDirty();
      harness.detectChanges();

      const reqPromise = forgotComp.onSubmit();
      const req1 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      req1.flush({}, { status: 202, statusText: 'Accepted' });
      await reqPromise;
      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);

      // Verify Vietnamese initial whole-page text
      const pageTextVi = harness.routeNativeElement?.textContent ?? '';
      expect(pageTextVi).toContain('Mã đặt lại mật khẩu cho');
      expect(pageTextVi).toContain('canonical-whole@example.com');
      expect(pageTextVi).toContain('Nếu tài khoản tồn tại cho email này, mã đặt lại sẽ được gửi.');
      expect(pageTextVi).not.toContain('has been sent');
      expect(pageTextVi).not.toContain('Reset code sent to');

      // Resend 202 in Vietnamese
      service.cooldownDeadline.set(Date.now() - 1000);
      harness.detectChanges();
      const resendBtnVi = harness.routeNativeElement?.querySelector('#reset-resend-btn');
      expect(resendBtnVi).toBeInstanceOf(HTMLElement);
      if (resendBtnVi instanceof HTMLElement) {
        resendBtnVi.click();
      }
      const resendReqVi = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      resendReqVi.flush({}, { status: 202, statusText: 'Accepted' });
      await flushAsync();
      harness.detectChanges();

      const postResendTextVi = harness.routeNativeElement?.textContent ?? '';
      expect(postResendTextVi).toContain(
        'Nếu tài khoản tồn tại cho email này, mã đặt lại sẽ được gửi.',
      );

      // 2. English flow: switch language via public LanguageService transition
      languageService.setLanguage('en');
      const enReq = httpTesting.expectOne('/i18n/en.json');
      enReq.flush(enCatalog);
      await flushAsync();
      harness.detectChanges();

      // Verify English initial whole-page text
      const pageTextEn = harness.routeNativeElement?.textContent ?? '';
      expect(pageTextEn).toContain('Reset code for');
      expect(pageTextEn).toContain('canonical-whole@example.com');
      expect(pageTextEn).toContain(
        'If an account exists for this email, a reset code will be sent.',
      );
      expect(pageTextEn).not.toContain('has been sent');
      expect(pageTextEn).not.toContain('a new reset code has been sent');
      expect(pageTextEn).not.toContain('Reset code sent to');

      // Resend 202 independently in English
      service.cooldownDeadline.set(Date.now() - 1000);
      harness.detectChanges();
      const resendBtnEn = harness.routeNativeElement?.querySelector('#reset-resend-btn');
      expect(resendBtnEn).toBeInstanceOf(HTMLElement);
      if (resendBtnEn instanceof HTMLElement) {
        resendBtnEn.click();
      }
      const resendReqEn = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      resendReqEn.flush({}, { status: 202, statusText: 'Accepted' });
      await flushAsync();
      harness.detectChanges();

      const postResendTextEn = harness.routeNativeElement?.textContent ?? '';
      expect(postResendTextEn).toContain(
        'If an account exists for this email, a reset code will be sent.',
      );
      expect(postResendTextEn).not.toContain('has been sent');
      expect(postResendTextEn).not.toContain('a new reset code has been sent');
    });

    it('Boundary 6b: fresh English flow: Forgot DOM->202 routes to Reset in English, verifies canonical notice and header on init, and preserves canonical notice on resend 202', async () => {
      // Set English upfront
      languageService.setLanguage('en');
      const enPreReq = httpTesting.expectOne('/i18n/en.json');
      enPreReq.flush(enCatalog);
      await flushAsync();

      const harness = await RouterTestingHarness.create();
      const forgotComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.forgotPassword.router,
        ForgotPassword,
      );

      const emailInput =
        harness.routeNativeElement?.querySelector<HTMLInputElement>('#forgot-email');
      expect(emailInput).toBeInstanceOf(HTMLInputElement);
      if (emailInput) {
        emailInput.value = 'fresh-en-canonical@example.com';
        emailInput.dispatchEvent(new Event('input'));
      }
      forgotComp['form'].controls.email.setValue('fresh-en-canonical@example.com');
      forgotComp['form'].controls.email.markAsDirty();
      harness.detectChanges();

      const reqPromise = forgotComp.onSubmit();
      const req1 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      req1.flush({}, { status: 202, statusText: 'Accepted' });
      await reqPromise;
      await flushAsync();
      harness.detectChanges();

      expect(router.url).toBe(ROUTES_REGISTRY.resetPassword.router);

      // Verify fresh English initial whole-page text
      const pageTextEn = harness.routeNativeElement?.textContent ?? '';
      expect(pageTextEn).toContain('Reset code for');
      expect(pageTextEn).toContain('fresh-en-canonical@example.com');
      expect(pageTextEn).toContain(
        'If an account exists for this email, a reset code will be sent.',
      );
      expect(pageTextEn).not.toContain('has been sent');
      expect(pageTextEn).not.toContain('a new reset code has been sent');
      expect(pageTextEn).not.toContain('Reset code sent to');

      // Resend 202 in English
      service.cooldownDeadline.set(Date.now() - 1000);
      harness.detectChanges();
      const resendBtnEn = harness.routeNativeElement?.querySelector('#reset-resend-btn');
      expect(resendBtnEn).toBeInstanceOf(HTMLElement);
      if (resendBtnEn instanceof HTMLElement) {
        resendBtnEn.click();
      }
      const resendReqEn = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      resendReqEn.flush({}, { status: 202, statusText: 'Accepted' });
      await flushAsync();
      harness.detectChanges();

      const postResendTextEn = harness.routeNativeElement?.textContent ?? '';
      expect(postResendTextEn).toContain(
        'If an account exists for this email, a reset code will be sent.',
      );
      expect(postResendTextEn).not.toContain('has been sent');
      expect(postResendTextEn).not.toContain('a new reset code has been sent');
    });

    // 7. Confirm 401 and input edits (§R17.5.7)
    it('Boundary 7: clears secrets and presents neutral 401 banner on confirm 401, clears 401 on input edit, tests password complexity and mismatch, and preserves unedited fields on 400 validation error', async () => {
      service.recoveryEmail.set('user401-boundary@example.com');
      const harness = await RouterTestingHarness.create();
      const resetComp = await harness.navigateByUrl(
        ROUTES_REGISTRY.resetPassword.router,
        ResetPassword,
      );

      const codeInput = harness.routeNativeElement?.querySelector('#reset-code');
      const passInput = harness.routeNativeElement?.querySelector('#reset-new-password');
      const confirmPassInput = harness.routeNativeElement?.querySelector('#reset-confirm-password');
      const submitBtn = harness.routeNativeElement?.querySelector('button[type="submit"]');

      expect(codeInput).toBeInstanceOf(HTMLInputElement);
      expect(passInput).toBeInstanceOf(HTMLInputElement);
      expect(confirmPassInput).toBeInstanceOf(HTMLInputElement);
      expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
      if (
        !(codeInput instanceof HTMLInputElement) ||
        !(passInput instanceof HTMLInputElement) ||
        !(confirmPassInput instanceof HTMLInputElement) ||
        !(submitBtn instanceof HTMLButtonElement)
      ) {
        throw new Error('Controls missing in DOM');
      }

      // Snapshot dual deadlines and Q5 before 401 (request cooldown active, confirm cooldown 0 so submit is enabled)
      const snapReqDeadline = Date.now() + 60000;
      const snapConfirmDeadline = 0;
      service.cooldownDeadline.set(snapReqDeadline);
      service.confirmCooldownDeadline.set(snapConfirmDeadline);
      harness.detectChanges();

      // 1. Establish initial 400 validation error on both Code and NewPassword
      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('NewPassword123!');
      resetComp['form'].controls.confirmPassword.setValue('NewPassword123!');
      harness.detectChanges();

      const p400 = resetComp.onSubmit();
      const req400Initial = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      req400Initial.flush(
        {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
            { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await p400;
      await flushAsync();
      harness.detectChanges();

      // Verify old 400 validation error messages and ARIA are established in DOM
      expect(harness.routeNativeElement?.querySelector('#reset-code-server-error')).not.toBeNull();
      expect(
        harness.routeNativeElement?.querySelector('#reset-password-server-error'),
      ).not.toBeNull();
      expect(codeInput.getAttribute('aria-invalid')).toBe('true');
      expect(codeInput.getAttribute('aria-describedby')).toContain('reset-code-server-error');
      expect(passInput.getAttribute('aria-invalid')).toBe('true');
      expect(passInput.getAttribute('aria-describedby')).toContain('reset-password-server-error');

      // 2. Re-enter valid values and submit confirm which returns 401 Unauthorized
      resetComp['form'].controls.code.setValue('123456');
      resetComp['form'].controls.newPassword.setValue('NewPassword123!');
      resetComp['form'].controls.confirmPassword.setValue('NewPassword123!');
      codeInput.value = '123456';
      codeInput.dispatchEvent(new Event('input'));
      passInput.value = 'NewPassword123!';
      passInput.dispatchEvent(new Event('input'));
      confirmPassInput.value = 'NewPassword123!';
      confirmPassInput.dispatchEvent(new Event('input'));
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      expect(service.cooldownDeadline()).toBe(snapReqDeadline);
      expect(service.confirmCooldownDeadline()).toBe(snapConfirmDeadline);
      expect(service.requiresNewCode()).toBe(false);

      const confirmPromise = resetComp.onSubmit();
      const req = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      req.flush(
        { errorCode: 'Auth.InvalidPasswordResetCode', status: 401 },
        { status: 401, statusText: 'Unauthorized' },
      );
      await confirmPromise;
      await flushAsync();
      harness.detectChanges();

      // PROVE: old 400 field server errors are CLEARED!
      expect(harness.routeNativeElement?.querySelector('#reset-code-server-error')).toBeNull();
      expect(harness.routeNativeElement?.querySelector('#reset-password-server-error')).toBeNull();
      expect(resetComp['rawCodeError']()).toBeNull();
      expect(resetComp['rawNewPasswordError']()).toBeNull();

      // Secrets cleared, pristine and untouched
      expect(codeInput.value).toBe('');
      expect(passInput.value).toBe('');
      expect(confirmPassInput.value).toBe('');
      expect(resetComp['form'].pristine).toBe(true);
      expect(resetComp['form'].untouched).toBe(true);

      // Deadlines and Q5 preserved
      expect(service.cooldownDeadline()).toBe(snapReqDeadline);
      expect(service.confirmCooldownDeadline()).toBe(snapConfirmDeadline);
      expect(service.requiresNewCode()).toBe(false);

      // Neutral 401 message displayed
      const formBanner = harness.routeNativeElement?.querySelector('p-message[severity="error"]');
      expect(formBanner).not.toBeNull();
      expect(resetComp['formErrorKind']()).toBe('401');
      expect(submitBtn.disabled).toBe(true);

      // Context preserved and 0 refresh/toast
      expect(service.recoveryEmail()).toBe('user401-boundary@example.com');
      expect(messageService.add).not.toHaveBeenCalled();
      expect(httpTesting.match(`${apiBase}/api/auth/refresh-token`)).toHaveLength(0);

      // User edits code input -> clears 401 banner and restores client validation
      codeInput.value = '1';
      codeInput.dispatchEvent(new Event('input'));
      resetComp.onCodeInput();
      harness.detectChanges();

      expect(resetComp['formErrorKind']()).toBeNull();
      expect(resetComp['formServerError']()).toBeNull();
      expect(harness.routeNativeElement?.querySelector('#reset-code-server-error')).toBeNull();
      expect(resetComp['form'].controls.code.invalid).toBe(true);

      // User types password that violates complexity (< 8 chars)
      resetComp['form'].controls.newPassword.setValue('short');
      resetComp['form'].controls.confirmPassword.setValue('short');
      passInput.value = 'short';
      passInput.dispatchEvent(new Event('input'));
      confirmPassInput.value = 'short';
      confirmPassInput.dispatchEvent(new Event('input'));
      resetComp['form'].controls.newPassword.markAsTouched();
      resetComp['form'].controls.confirmPassword.markAsTouched();
      harness.detectChanges();

      expect(resetComp['form'].controls.newPassword.errors?.['tooShort']).toBe(true);
      expect(passInput.getAttribute('aria-invalid')).toBe('true');

      // User types valid newPassword but mismatched confirmPassword
      resetComp['form'].controls.newPassword.setValue('ValidPass123!');
      resetComp['form'].controls.confirmPassword.setValue('DifferentPass123!');
      passInput.value = 'ValidPass123!';
      passInput.dispatchEvent(new Event('input'));
      confirmPassInput.value = 'DifferentPass123!';
      confirmPassInput.dispatchEvent(new Event('input'));
      resetComp['form'].controls.newPassword.markAsTouched();
      resetComp['form'].controls.confirmPassword.markAsTouched();
      harness.detectChanges();

      expect(resetComp['form'].errors?.['passwordMismatch']).toBeDefined();
      expect(confirmPassInput.getAttribute('aria-invalid')).toBe('true');

      // Correct confirmPassword to match
      resetComp['form'].controls.confirmPassword.setValue('ValidPass123!');
      resetComp['form'].controls.code.setValue('123456');
      confirmPassInput.value = 'ValidPass123!';
      confirmPassInput.dispatchEvent(new Event('input'));
      codeInput.value = '123456';
      codeInput.dispatchEvent(new Event('input'));
      resetComp['form'].markAsDirty();
      resetComp['form'].markAsTouched();
      harness.detectChanges();

      expect(resetComp['form'].valid).toBe(true);

      // Subcase: 400 validation error (only on code) and field edit
      const submit400Promise = resetComp.onSubmit();
      const req400 = httpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);
      req400.flush(
        {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [{ field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await submit400Promise;
      await flushAsync();
      harness.detectChanges();

      expect(resetComp['form'].controls.code.errors?.['server']).toBe(true);
      expect(passInput.value).toBe('ValidPass123!');
      expect(confirmPassInput.value).toBe('ValidPass123!');
      expect(resetComp['form'].controls.newPassword.value).toBe('ValidPass123!');
      expect(resetComp['form'].controls.confirmPassword.value).toBe('ValidPass123!');

      // Editing code removes server marker without clearing passwords
      codeInput.value = '654321';
      codeInput.dispatchEvent(new Event('input'));
      resetComp.onCodeInput();
      harness.detectChanges();

      expect(resetComp['form'].controls.code.errors?.['server']).toBeUndefined();
      expect(passInput.value).toBe('ValidPass123!');
      expect(confirmPassInput.value).toBe('ValidPass123!');
    });
  });
});
