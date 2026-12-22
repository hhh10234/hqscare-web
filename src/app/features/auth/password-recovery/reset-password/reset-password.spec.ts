import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideApiConfiguration } from '@api/api-configuration';
import { ProblemDetails } from '@api/models/problem-details';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import { errorInterceptor } from '@core/http/error.interceptor';
import { refreshInterceptor } from '@core/http/refresh.interceptor';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { environment } from '@env/environment';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
  type TranslationObject,
} from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { PasswordRecoveryService } from '../services/password-recovery.service';
import { ResetPassword } from './reset-password';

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

/**
 * Returns the native root element of the given fixture.
 *
 * @param f - Target component fixture.
 * @returns {HTMLElement} Native element typed as HTMLElement.
 */
function getRoot(f: ComponentFixture<ResetPassword>): HTMLElement {
  return f.nativeElement;
}

/**
 * Flushes pending asynchronous microtasks and timer ticks.
 *
 * @returns {Promise<void>} Resolves on next JavaScript turn.
 */
async function flushAsync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('ResetPassword', () => {
  let fixture: ComponentFixture<ResetPassword>;
  let component: ResetPassword;
  let router: Router;
  let httpTesting: HttpTestingController;
  let languageService: LanguageService;

  let passwordRecoveryServiceMock: {
    recoveryEmail: WritableSignal<string | null>;
    requiresNewCode: WritableSignal<boolean>;
    isPendingMutation: WritableSignal<boolean>;
    remainingCooldownSeconds: WritableSignal<number>;
    remainingConfirmCooldownSeconds: WritableSignal<number>;
    committedSessionEpoch: WritableSignal<number>;
    hasValidLease: ReturnType<typeof vi.fn>;
    registerPageLease: ReturnType<typeof vi.fn>;
    unregisterPageLease: ReturnType<typeof vi.fn>;
    requestPasswordReset: ReturnType<typeof vi.fn>;
    confirmPasswordReset: ReturnType<typeof vi.fn>;
  };

  let authServiceMock: {
    sessionState: WritableSignal<SessionState>;
    sessionEpoch: WritableSignal<number>;
    currentEpoch: number;
  };

  beforeEach(async () => {
    passwordRecoveryServiceMock = {
      recoveryEmail: signal<string | null>('user@example.com'),
      requiresNewCode: signal<boolean>(false),
      isPendingMutation: signal<boolean>(false),
      remainingCooldownSeconds: signal<number>(0),
      remainingConfirmCooldownSeconds: signal<number>(0),
      committedSessionEpoch: signal<number>(1),
      hasValidLease: vi.fn().mockReturnValue(true),
      registerPageLease: vi.fn().mockReturnValue(true),
      unregisterPageLease: vi.fn(),
      requestPasswordReset: vi.fn().mockResolvedValue({ status: 'success' }),
      confirmPasswordReset: vi.fn().mockResolvedValue({ status: 'success' }),
    };

    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      sessionEpoch: signal<number>(1),
      currentEpoch: 1,
    };

    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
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
        { provide: PasswordRecoveryService, useValue: passwordRecoveryServiceMock },
        { provide: AuthService, useValue: authServiceMock },
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    languageService = TestBed.inject(LanguageService);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    languageService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush(enCatalog);

    fixture = TestBed.createComponent(ResetPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      const pendingI18n = httpTesting.match((req) => req.url.includes('/i18n/'));
      for (const r of pendingI18n) {
        if (!r.cancelled) {
          try {
            r.flush({});
          } catch {
            // Already flushed
          }
        }
      }
      httpTesting.verify();
    } finally {
      fixture.destroy();
      TestBed.resetTestingModule();
    }
  });

  describe('Direct Access & Context Guards (FE-008)', () => {
    it('should redirect to Forgot Password route if recovery email is null on init', () => {
      passwordRecoveryServiceMock.recoveryEmail.set(null);
      passwordRecoveryServiceMock.registerPageLease.mockReturnValue(false);
      const newFixture = TestBed.createComponent(ResetPassword);
      newFixture.detectChanges();

      expect(router.navigate).toHaveBeenCalledWith([ROUTE_LINKS.forgotPassword.router]);
      newFixture.destroy();
    });

    it('should register lease on init when email exists and unregister on destroy', () => {
      expect(passwordRecoveryServiceMock.registerPageLease).toHaveBeenCalledTimes(1);
      fixture.destroy();
      expect(passwordRecoveryServiceMock.unregisterPageLease).toHaveBeenCalledTimes(1);
    });

    it('should clear form secrets and lease when auth state transitions to checking (F1)', () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');
      component['form'].markAsDirty();
      component['form'].markAsTouched();

      authServiceMock.sessionState.set('checking');
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(component['form'].controls.code.value).toBe('');
      expect(component['form'].controls.newPassword.value).toBe('');
      expect(component['form'].controls.confirmPassword.value).toBe('');
      expect(component['form'].pristine).toBe(true);
      expect(component['form'].untouched).toBe(true);
      expect(component['pageLeaseId']()).toBeNull();
    });

    it('should render neutral reset header phrasing "Reset code for" (F4)', () => {
      const headerText = fixture.nativeElement.textContent;
      expect(headerText).toContain('Reset code for');
      expect(headerText).not.toContain('Reset code sent to');
    });
  });

  describe('Form Validation & Password Complexity (FE-012, FE-013, FE-014)', () => {
    it('should validate reset code pattern (exactly 6 numeric digits)', () => {
      const codeCtrl = component['form'].controls.code;

      codeCtrl.setValue('');
      codeCtrl.markAsTouched();
      fixture.detectChanges();
      expect(codeCtrl.errors?.['required']).toBe(true);

      codeCtrl.setValue('12345'); // 5 digits
      fixture.detectChanges();
      expect(codeCtrl.errors?.['pattern']).toBeDefined();

      codeCtrl.setValue('12345a'); // non-digit
      fixture.detectChanges();
      expect(codeCtrl.errors?.['pattern']).toBeDefined();

      codeCtrl.setValue('123456'); // valid
      fixture.detectChanges();
      expect(codeCtrl.valid).toBe(true);
    });

    it('should enforce password complexity rules individually', () => {
      const passCtrl = component['form'].controls.newPassword;

      passCtrl.setValue('short');
      expect(passCtrl.errors?.['tooShort']).toBe(true);

      passCtrl.setValue('alllowercase1!');
      expect(passCtrl.errors?.['missingUppercase']).toBe(true);

      passCtrl.setValue('ALLUPPERCASE1!');
      expect(passCtrl.errors?.['missingLowercase']).toBe(true);

      passCtrl.setValue('NoDigitsHere!');
      expect(passCtrl.errors?.['missingDigit']).toBe(true);

      passCtrl.setValue('NoSpecialChar123');
      expect(passCtrl.errors?.['missingSpecialChar']).toBe(true);

      passCtrl.setValue('ValidPass123!');
      expect(passCtrl.valid).toBe(true);
    });

    it('should validate password confirmation matching', () => {
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('MismatchPass456!');
      fixture.detectChanges();

      expect(component['form'].errors?.['passwordMismatch']).toBe(true);

      component['form'].controls.confirmPassword.setValue('Password123!');
      fixture.detectChanges();
      expect(component['form'].errors?.['passwordMismatch']).toBeUndefined();
    });
  });

  describe('Q5 Durable Latch & Submit State Guards (FE-010, FE-018)', () => {
    it('should disable submit button when Q5 requiresNewCode is active and show warning', () => {
      passwordRecoveryServiceMock.requiresNewCode.set(true);
      fixture.detectChanges();

      const submitBtn = fixture.nativeElement.querySelector('#reset-password-submit-btn button');
      expect(submitBtn instanceof HTMLButtonElement).toBe(true);
      if (submitBtn instanceof HTMLButtonElement) {
        expect(submitBtn.disabled).toBe(true);
      }

      const warningBanner = fixture.nativeElement.querySelector('p-message[severity="warn"]');
      expect(warningBanner).not.toBeNull();
    });

    it('should return early from onSubmit if requiresNewCode is active (handler boundary)', async () => {
      passwordRecoveryServiceMock.requiresNewCode.set(true);
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');
      fixture.detectChanges();

      await component.onSubmit();

      expect(passwordRecoveryServiceMock.confirmPasswordReset).not.toHaveBeenCalled();
    });

    it('should disable submit button when remainingConfirmCooldownSeconds > 0', () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');
      fixture.detectChanges();

      expect(component['isSubmitDisabled']()).toBe(false);

      passwordRecoveryServiceMock.remainingConfirmCooldownSeconds.set(30);
      fixture.detectChanges();
      expect(component['isSubmitDisabled']()).toBe(true);
    });
  });

  describe('Resend Code Action (FE-015, FE-017)', () => {
    it('should disable resend button during cooldown and display countdown label', () => {
      passwordRecoveryServiceMock.remainingCooldownSeconds.set(45);
      fixture.detectChanges();

      const resendBtn = fixture.nativeElement.querySelector('#reset-resend-btn');
      expect(resendBtn instanceof HTMLButtonElement).toBe(true);
      if (resendBtn instanceof HTMLButtonElement) {
        expect(resendBtn.disabled).toBe(true);
        expect(resendBtn.textContent).toContain('Resend in 45s');
      }
      expect(component['isResendDisabled']()).toBe(true);
    });

    it('should clear form inputs and update notice on successful resend', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      await component.onResend();

      expect(passwordRecoveryServiceMock.requestPasswordReset).toHaveBeenCalledWith(
        'user@example.com',
        expect.any(String),
      );
      expect(component['form'].controls.code.value).toBe('');
      expect(component['form'].controls.newPassword.value).toBe('');
      expect(component['form'].controls.confirmPassword.value).toBe('');
      expect(component['infoNotice']()).toBe(
        'If an account exists for this email, a reset code will be sent.',
      );
    });

    it('should preserve rawCodeError, rawNewPasswordError, and server markers across resend initiation and failed resend (R1 invariant)', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          {
            field: 'Code',
            code: 'Auth.PasswordResetCode.InvalidFormat',
            message: 'Password reset code format is invalid.',
          },
          {
            field: 'NewPassword',
            code: 'User.NewPassword.TooShort',
            message: 'New password is too short.',
          },
        ]),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.code.errors?.['server']).toBe(true);
      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);
      expect(fixture.nativeElement.querySelector('#reset-code-server-error')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('#reset-password-server-error')).not.toBeNull();

      // Trigger resend which fails with 500 HandledHttpError
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 500, message: 'Internal Server Error' }),
      });

      await component.onResend();
      fixture.detectChanges();

      // R1 invariant assertions: both descriptors, markers, and DOM elements are preserved
      expect(component['rawCodeError']()).not.toBeNull();
      expect(component['rawNewPasswordError']()).not.toBeNull();
      expect(component['form'].controls.code.errors?.['server']).toBe(true);
      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);

      const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
      const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
      expect(codeErrorEl).not.toBeNull();
      expect(passErrorEl).not.toBeNull();
      expect(component['form'].controls.code.invalid).toBe(true);
      expect(component['form'].controls.newPassword.invalid).toBe(true);
      expect(component['form'].invalid).toBe(true);
      expect(component['isSubmitDisabled']()).toBe(true);
      expect(component['codeDescribedBy']()).toBe('reset-code-server-error');
      expect(component['newPasswordDescribedBy']()).toBe('reset-password-server-error');
    });

    it('should preserve rawCodeError and server marker when only code failed validation and resend fails', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          {
            field: 'Code',
            code: 'Auth.PasswordResetCode.InvalidFormat',
            message: 'Password reset code format is invalid.',
          },
        ]),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawCodeError']()).not.toBeNull();
      expect(component['rawNewPasswordError']()).toBeNull();
      expect(component['form'].controls.code.errors?.['server']).toBe(true);

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 500, message: 'Internal Server Error' }),
      });

      await component.onResend();
      fixture.detectChanges();

      expect(component['rawCodeError']()).not.toBeNull();
      expect(component['rawNewPasswordError']()).toBeNull();
      expect(component['form'].controls.code.errors?.['server']).toBe(true);
      expect(fixture.nativeElement.querySelector('#reset-code-server-error')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('#reset-password-server-error')).toBeNull();
    });

    it('should preserve rawNewPasswordError and server marker when only newPassword failed validation and resend fails', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          {
            field: 'NewPassword',
            code: 'User.NewPassword.TooShort',
            message: 'New password is too short.',
          },
        ]),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawCodeError']()).toBeNull();
      expect(component['rawNewPasswordError']()).not.toBeNull();
      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 500, message: 'Internal Server Error' }),
      });

      await component.onResend();
      fixture.detectChanges();

      expect(component['rawCodeError']()).toBeNull();
      expect(component['rawNewPasswordError']()).not.toBeNull();
      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);
      expect(fixture.nativeElement.querySelector('#reset-code-server-error')).toBeNull();
      expect(fixture.nativeElement.querySelector('#reset-password-server-error')).not.toBeNull();
    });

    it('should clear old form error state while preserving field feedback during a failed resend', async () => {
      const root = getRoot(fixture);
      const messages = vi.spyOn(TestBed.inject(MessageService), 'add');
      const { code, newPassword, confirmPassword } = component['form'].controls;
      code.setValue('123456');
      newPassword.setValue('Password123!');
      confirmPassword.setValue('Password123!');
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors(
          [
            { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
            { field: '', code: 'Common.ValidationFailed', message: 'raw-confirm-message' },
          ],
          { traceId: 'old-trace-id' },
        ),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).toEqual(
        expect.objectContaining({ traceId: 'old-trace-id' }),
      );
      expect(component['formErrorKind']()).toBe('400');
      expect(messages).toHaveBeenCalledExactlyOnceWith({
        severity: 'error',
        summary: 'Submitted data is invalid.',
      });
      expect(root.querySelector('main > p-message[severity="error"]')).toBeNull();
      expect(root.outerHTML).not.toMatch(/old-trace-id|raw-confirm-message/);

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 500 }),
      });

      const resend = component.onResend();
      fixture.detectChanges();

      expect(component['rawFormError']()).toBeNull();
      expect(component['formErrorKind']()).toBeNull();
      expect(root.querySelector('#reset-code-server-error')?.textContent?.trim()).toBe(
        'Password reset code format is invalid.',
      );
      expect(root.querySelector('#reset-code')?.getAttribute('aria-describedby')).toBe(
        'reset-code-server-error',
      );

      await resend;
      fixture.detectChanges();

      expect(component['rawFormError']()).toBeNull();
      expect(component['formErrorKind']()).toBeNull();
      expect(component['rawCodeError']()?.code).toBe('Auth.PasswordResetCode.InvalidFormat');
      expect(code.errors?.['server']).toBe(true);
      expect(root.querySelector('main > p-message[severity="error"]')).toBeNull();
      expect(messages).toHaveBeenCalledTimes(1);
    });

    it('should update mapped field error and preserve an untouched field error on resend 400 ValidationErrors', async () => {
      component['form'].controls.code.setValue('123');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      component['rawCodeError'].set({
        field: 'Code',
        code: 'Auth.PasswordResetCode.InvalidFormat',
      });
      component['rawNewPasswordError'].set({
        field: 'NewPassword',
        code: 'User.NewPassword.TooShort',
      });
      component['form'].controls.code.setErrors({
        ...component['form'].controls.code.errors,
        server: true,
      });
      component['form'].controls.newPassword.setErrors({ server: true });

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors(
          [
            {
              field: 'Code',
              code: 'Auth.PasswordResetCode.Expired',
              message: 'Code expired',
            },
          ],
          { traceId: 'resend-400-trace' },
        ),
      });

      await component.onResend();
      fixture.detectChanges();

      // Mapped field Code is updated
      expect(component['rawCodeError']()?.code).toBe('Auth.PasswordResetCode.Expired');
      // The previous NewPassword error is outside this response.
      expect(component['rawNewPasswordError']()?.code).toBe('User.NewPassword.TooShort');
      expect(component['form'].controls.code.errors).toEqual({
        pattern: expect.any(Object),
        server: true,
      });
      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);
    });

    it('should render safe form banner when resend returns 400 with unmapped field while preserving existing field errors', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      component['rawCodeError'].set({
        field: 'Code',
        code: 'Auth.PasswordResetCode.InvalidFormat',
      });
      component['form'].controls.code.setErrors({ server: true });

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors(
          [
            {
              field: 'Email',
              code: 'User.Email.NotFound',
              message: 'Email not found',
            },
          ],
          { traceId: 'unmapped-email-trace' },
        ),
      });

      await component.onResend();
      fixture.detectChanges();

      // Existing Code error preserved
      expect(component['rawCodeError']()?.code).toBe('Auth.PasswordResetCode.InvalidFormat');
      // Unmapped Email error routed to safe form banner with traceId
      expect(component['rawFormError']()).not.toBeNull();
      const formErr = component['rawFormError']();
      if (formErr && typeof formErr === 'object' && 'traceId' in formErr) {
        expect(formErr.traceId).toBe('unmapped-email-trace');
      } else {
        expect.fail('Expected ProblemDetails with traceId');
      }
      expect(component['formErrorKind']()).toBe('400');
    });

    it('should preserve field errors across resend 409, 500, and status 0 errors', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      component['rawCodeError'].set({ field: 'Code', code: 'TestCode' });
      component['rawNewPasswordError'].set({ field: 'NewPassword', code: 'TestPass' });
      component['form'].controls.code.setErrors({ server: true });
      component['form'].controls.newPassword.setErrors({ server: true });

      // Test 409
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 409 }),
      });
      await component.onResend();
      expect(component['rawCodeError']()?.code).toBe('TestCode');
      expect(component['rawNewPasswordError']()?.code).toBe('TestPass');

      // Test status 0
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 0 }),
      });
      await component.onResend();
      expect(component['rawCodeError']()?.code).toBe('TestCode');
      expect(component['rawNewPasswordError']()?.code).toBe('TestPass');

      // Test 500
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 500 }),
      });
      await component.onResend();
      expect(component['rawCodeError']()?.code).toBe('TestCode');
      expect(component['rawNewPasswordError']()?.code).toBe('TestPass');
    });

    it('should handle resend 429 cooldowns and preserve field errors without duplicate banners', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');

      component['rawCodeError'].set({ field: 'Code', code: 'TestCode' });
      component['form'].controls.code.setErrors({ server: true });

      // 429 with retryAfter: 30
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 429, retryAfter: 30 }),
      });
      await component.onResend();
      expect(component['rawCodeError']()?.code).toBe('TestCode');
      expect(component['form'].controls.code.errors?.['server']).toBe(true);

      // 429 with retryAfter: 0
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 429, retryAfter: 0 }),
      });
      await component.onResend();
      expect(component['rawCodeError']()?.code).toBe('TestCode');

      // 429 with invalid / null retryAfter
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 429, retryAfter: null }),
      });
      await component.onResend();
      expect(component['rawCodeError']()?.code).toBe('TestCode');
    });

    it('should ignore stale resend response without mutating form or emitting toast', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');
      component['rawCodeError'].set({ field: 'Code', code: 'TestCode' });
      component['infoNotice'].set(null);

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'stale',
      });

      await component.onResend();

      expect(component['form'].controls.code.value).toBe('123456');
      expect(component['rawCodeError']()?.code).toBe('TestCode');
      expect(component['infoNotice']()).toBeNull();
    });

    it('should clear all secrets, reset form to pristine/untouched, clear field/form errors, and set canonical notice on resend 202', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');
      component['form'].markAsDirty();
      component['form'].markAsTouched();

      component['rawCodeError'].set({ field: 'Code', code: 'TestCode' });
      component['rawNewPasswordError'].set({ field: 'NewPassword', code: 'TestPass' });
      component['rawFormError'].set({ status: 400, title: 'Bad Request' });
      component['formErrorKind'].set('400');

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'success',
      });

      await component.onResend();
      fixture.detectChanges();

      expect(component['form'].controls.code.value).toBe('');
      expect(component['form'].controls.newPassword.value).toBe('');
      expect(component['form'].controls.confirmPassword.value).toBe('');
      expect(component['form'].pristine).toBe(true);
      expect(component['form'].untouched).toBe(true);
      expect(component['rawCodeError']()).toBeNull();
      expect(component['rawNewPasswordError']()).toBeNull();
      expect(component['rawFormError']()).toBeNull();
      expect(component['formErrorKind']()).toBeNull();
      expect(component['infoNotice']()).toBe(
        'If an account exists for this email, a reset code will be sent.',
      );
    });

    it('should correctly manage Q5 uncertainty boundaries: confirm failure locks Q5, resend failure keeps Q5 locked and preserves inputs, resend 202 unlocks Q5 and resets inputs', async () => {
      // 1. Confirm failure locks Q5
      passwordRecoveryServiceMock.requiresNewCode.set(true);
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');
      fixture.detectChanges();

      // Submit is blocked when requiresNewCode is active
      expect(component['isSubmitDisabled']()).toBe(true);

      // 2. Resend failure (500) preserves inputs and leaves Q5 locked
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 500 }),
      });
      await component.onResend();
      fixture.detectChanges();

      expect(component['form'].controls.code.value).toBe('123456');
      expect(component['form'].controls.newPassword.value).toBe('Password123!');
      expect(passwordRecoveryServiceMock.requiresNewCode()).toBe(true);

      // 3. Resend success (202) unlocks Q5 in service and resets inputs
      passwordRecoveryServiceMock.requiresNewCode.set(false);
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'success',
      });
      await component.onResend();
      fixture.detectChanges();

      expect(component['form'].controls.code.value).toBe('');
      expect(component['form'].controls.newPassword.value).toBe('');
      expect(component['form'].controls.confirmPassword.value).toBe('');
      expect(passwordRecoveryServiceMock.requiresNewCode()).toBe(false);
    });

    it('should not trigger Q5 uncertainty secret-clearing when resend fails with global error (R1)', async () => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('NewPassword123!');
      component['form'].controls.confirmPassword.setValue('NewPassword123!');
      passwordRecoveryServiceMock.requiresNewCode.set(true);

      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 500, message: 'Internal Server Error' }),
      });

      await component.onResend();
      fixture.detectChanges();

      // Secrets must NOT be wiped by a failed resend
      expect(component['form'].controls.code.value).toBe('123456');
      expect(component['form'].controls.newPassword.value).toBe('NewPassword123!');
      expect(component['form'].controls.confirmPassword.value).toBe('NewPassword123!');
    });
  });

  describe('Confirm Submission & Error Mapping (FE-016, FE-019)', () => {
    beforeEach(() => {
      component['form'].controls.code.setValue('123456');
      component['form'].controls.newPassword.setValue('Password123!');
      component['form'].controls.confirmPassword.setValue('Password123!');
      fixture.detectChanges();
    });

    it('should navigate to login route upon successful password confirmation', async () => {
      await component.onSubmit();

      expect(passwordRecoveryServiceMock.confirmPasswordReset).toHaveBeenCalledWith(
        {
          code: '123456',
          email: 'user@example.com',
          newPassword: 'Password123!',
        },
        expect.any(String),
      );
      expect(router.navigate).toHaveBeenCalledWith([ROUTE_LINKS.login.router]);
    });

    it('should map field validation errors to code and newPassword FormControls', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          {
            field: 'Code',
            code: 'Auth.PasswordResetCode.InvalidFormat',
            message: 'Password reset code format is invalid.',
          },
          {
            field: 'NewPassword',
            code: 'User.NewPassword.TooShort',
            message: 'New password is too short.',
          },
        ]),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.code.errors?.['server']).toBe(true);
      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);
      expect(component['codeServerError']()).toBe('Password reset code format is invalid.');
      expect(component['newPasswordServerError']()).toBe('New password is too short.');

      const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
      const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
      expect(codeErrorEl).not.toBeNull();
      expect(passErrorEl).not.toBeNull();
    });

    it('should clear code server validation error and server marker on code input (P1)', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          {
            field: 'Code',
            code: 'Auth.PasswordResetCode.InvalidFormat',
            message: 'Password reset code format is invalid.',
          },
        ]),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.code.errors?.['server']).toBe(true);

      component.onCodeInput();
      fixture.detectChanges();

      expect(component['form'].controls.code.errors?.['server']).toBeUndefined();
      expect(component['codeServerError']()).toBeNull();
      expect(component['rawCodeError']()).toBeNull();
    });

    it('should clear newPassword server validation error and server marker on newPassword input (P1)', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          {
            field: 'NewPassword',
            code: 'User.NewPassword.TooShort',
            message: 'New password is too short.',
          },
        ]),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);

      component.onNewPasswordInput();
      fixture.detectChanges();

      expect(component['form'].controls.newPassword.errors?.['server']).toBeUndefined();
      expect(component['newPasswordServerError']()).toBeNull();
    });

    it('should clear all fields on 401 ProblemDetails and show neutral invalid/expired error banner (P1, FE-019)', async () => {
      const problem401: ProblemDetails = {
        status: 401,
        title: 'Unauthorized',
        detail: 'Invalid reset code',
      };
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: problem401,
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.code.value).toBe('');
      expect(component['form'].controls.newPassword.value).toBe('');
      expect(component['form'].controls.confirmPassword.value).toBe('');
      expect(component['formServerError']()).toBe('Reset code is invalid or has expired.');
    });

    it('should not display duplicate error banner for 429 HandledHttpError', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({ status: 429, retryAfter: 60 }),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['formServerError']()).toBeNull();
    });

    it('should not navigate or mutate state on stale outcome', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'stale',
      });

      await component.onSubmit();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['formServerError']()).toBeNull();
    });

    it('should set field server error on 400 ProblemDetails code validation error', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 400,
          title: 'Bad Request',
          validationErrors: [{ field: 'Code', code: 'InvalidCode', message: 'Code error' }],
        },
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.code.errors?.['server']).toBe(true);
      expect(component['rawCodeError']()).not.toBeNull();
    });

    it('should set field server error on 400 ProblemDetails newPassword validation error', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 400,
          title: 'Bad Request',
          validationErrors: [
            { field: 'NewPassword', code: 'InvalidPassword', message: 'Pass error' },
          ],
        },
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.newPassword.errors?.['server']).toBe(true);
      expect(component['rawNewPasswordError']()).not.toBeNull();
    });

    it('should set form error on 400 ProblemDetails other validation error', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 400,
          title: 'Bad Request',
          validationErrors: [{ field: 'Other', code: 'GlobalError', message: 'Other error' }],
        },
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).not.toBeNull();
      expect(component['formErrorKind']()).toBe('400');
    });

    it('should set form error on 400 ProblemDetails with empty validation errors', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 400,
          title: 'Bad Request',
          validationErrors: [],
        },
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).not.toBeNull();
      expect(component['formErrorKind']()).toBe('400');
    });

    it('should set generic form error on non-400 ProblemDetails', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 404,
          title: 'Not Found',
        },
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).not.toBeNull();
      expect(component['formErrorKind']()).toBe('generic');
    });

    it('should set generic fallback error on unknown error when new code not required', async () => {
      passwordRecoveryServiceMock.confirmPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new Error('Network error'),
      });

      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).toBe('Failed to reset password. Please try again.');
      expect(component['formErrorKind']()).toBe('generic');
    });

    it('should set generic form error on 401 ProblemDetails during resend', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 401,
          title: 'Unauthorized',
        },
      });

      await component.onResend();
      fixture.detectChanges();

      expect(component['rawFormError']()).not.toBeNull();
      expect(component['formErrorKind']()).toBe('generic');
    });
  });

  describe('Accessibility & Navigation (FE-020, FE-023)', () => {
    it('should render back to login link with tabIndex 0', () => {
      const link = fixture.nativeElement.querySelector('#reset-back-to-login-link');
      expect(link instanceof HTMLAnchorElement).toBe(true);
      if (link instanceof HTMLAnchorElement) {
        expect(link.tabIndex).toBe(0);
        expect(link.getAttribute('href') ?? link.getAttribute('ng-reflect-router-link')).toBe(
          ROUTE_LINKS.login.router,
        );
      }
    });

    it('should render change email link pointing to forgotPassword route', () => {
      const link = fixture.nativeElement.querySelector('#reset-change-email-link');
      expect(link instanceof HTMLAnchorElement).toBe(true);
      if (link instanceof HTMLAnchorElement) {
        expect(link.getAttribute('href') ?? link.getAttribute('ng-reflect-router-link')).toBe(
          ROUTE_LINKS.forgotPassword.router,
        );
      }
    });

    it('should disable change email link and prevent navigation when mutation is pending', () => {
      passwordRecoveryServiceMock.isPendingMutation.set(true);
      fixture.detectChanges();

      const link = fixture.nativeElement.querySelector('#reset-change-email-link');
      expect(link instanceof HTMLAnchorElement).toBe(true);
      if (link instanceof HTMLAnchorElement) {
        expect(link.getAttribute('aria-disabled')).toBe('true');
        expect(link.getAttribute('tabindex')).toBe('-1');
        expect(link.classList.contains('opacity-50')).toBe(true);
        expect(link.classList.contains('cursor-not-allowed')).toBe(true);
        expect(link.getAttribute('href')).toBeNull();

        const navigateSpy = vi.spyOn(router, 'navigate');
        const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
        link.dispatchEvent(clickEvent);
        expect(clickEvent.defaultPrevented).toBe(true);
        expect(navigateSpy).not.toHaveBeenCalled();

        const enterEvent = new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        });
        link.dispatchEvent(enterEvent);
        expect(enterEvent.defaultPrevented).toBe(true);
        expect(navigateSpy).not.toHaveBeenCalled();
      }
    });

    it('should enable change email link with single tab stop when not pending', () => {
      passwordRecoveryServiceMock.isPendingMutation.set(false);
      fixture.detectChanges();

      const link = fixture.nativeElement.querySelector('#reset-change-email-link');
      expect(link instanceof HTMLAnchorElement).toBe(true);
      if (link instanceof HTMLAnchorElement) {
        expect(link.getAttribute('aria-disabled')).toBe('false');
        expect(link.getAttribute('tabindex')).toBe('0');
        expect(link.classList.contains('opacity-50')).toBe(false);
        expect(link.classList.contains('cursor-pointer')).toBe(true);
        expect(link.getAttribute('href') ?? link.getAttribute('ng-reflect-router-link')).toBe(
          ROUTE_LINKS.forgotPassword.router,
        );
      }
    });

    it('should configure PassThrough options for password toggle button accessibility', () => {
      const pt = component['passwordPt']();
      expect(pt.maskIcon?.['data-app-toggle']).toBe('password');
      expect(pt.unmaskIcon?.['data-app-toggle']).toBe('password');
      expect(pt.maskIcon?.['tabindex']).toBe('0');
      expect(pt.unmaskIcon?.['tabindex']).toBe('0');
      expect(pt.maskIcon?.['role']).toBe('button');
      expect(pt.unmaskIcon?.['role']).toBe('button');
    });

    it('should invoke onToggleKeydown on PT icon keydown callbacks', () => {
      const pt = component['passwordPt']();
      const confirmPt = component['confirmPasswordPt']();
      let callCount = 0;
      component['onToggleKeydown'] = () => {
        callCount += 1;
      };
      const event = new KeyboardEvent('keydown', { key: 'Enter' });
      pt.maskIcon?.onKeydown(event);
      pt.unmaskIcon?.onKeydown(event);
      confirmPt.maskIcon?.onKeydown(event);
      confirmPt.unmaskIcon?.onKeydown(event);
      expect(callCount).toBe(4);
    });

    it('should handle onToggleKeydown non-activation key and missing targets safely', () => {
      const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      const preventSpy = vi.spyOn(escapeEvent, 'preventDefault');
      component['onToggleKeydown'](escapeEvent);
      expect(preventSpy).not.toHaveBeenCalled();

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      Object.defineProperty(enterEvent, 'currentTarget', { value: {} });
      component['onToggleKeydown'](enterEvent);
      expect(enterEvent.defaultPrevented).toBe(true);

      const span = document.createElement('span');
      const enterSpanEvent = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
      Object.defineProperty(enterSpanEvent, 'currentTarget', { value: span });
      component['onToggleKeydown'](enterSpanEvent);
      expect(enterSpanEvent.defaultPrevented).toBe(true);
    });

    it('should trigger click dispatch on Enter or Space keydown on toggle icon', () => {
      const div = document.createElement('div');
      const host = document.createElement('p-password');
      const toggle = document.createElement('span');
      host.appendChild(toggle);
      div.appendChild(host);
      document.body.appendChild(div);

      const dispatchSpy = vi.spyOn(toggle, 'dispatchEvent');

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      Object.defineProperty(enterEvent, 'currentTarget', { value: toggle });
      component['onToggleKeydown'](enterEvent);

      expect(dispatchSpy).toHaveBeenCalledTimes(1);

      document.body.removeChild(div);
    });
  });
});

describe('ResetPassword - Real HTTP 400 Pipeline & Settlement Readiness Matrix (§R17.4 - real component + service + interceptors)', () => {
  let fixture: ComponentFixture<ResetPassword>;
  let component: ResetPassword;
  let service: PasswordRecoveryService;
  let httpTesting: HttpTestingController;
  let languageService: LanguageService;
  let translate: TranslateService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideHttpClient(
          withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
        ),
        provideHttpClientTesting(),
        provideApiConfiguration(environment.apiBaseUrl),
        provideRouter([]),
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
        PasswordRecoveryService,
        {
          provide: AuthService,
          useValue: {
            sessionState: signal<SessionState>('anonymous'),
            sessionEpoch: signal<number>(1),
            currentEpoch: 1,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    translate = TestBed.inject(TranslateService);
    languageService = TestBed.inject(LanguageService);
    httpTesting = TestBed.inject(HttpTestingController);
    service = TestBed.inject(PasswordRecoveryService);
    vi.spyOn(service, 'confirmPasswordReset');

    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').flush(enCatalog);

    service.recoveryEmail.set('user@example.com');
    service.cooldownDeadline.set(0);
    service.confirmCooldownDeadline.set(0);
    service.committedSessionEpoch.set(1);

    fixture = TestBed.createComponent(ResetPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      const pendingI18n = httpTesting.match((req) => req.url.includes('/i18n/'));
      for (const r of pendingI18n) {
        if (!r.cancelled) {
          try {
            r.flush({});
          } catch {
            // Already flushed
          }
        }
      }
      httpTesting.verify();
    } catch {
      // Clean up
    }
  });

  it('should report not ready when lastSettlement is null (pending request)', () => {
    translate.resetLang('en');
    languageService.setLanguage('en');
    expect(languageService.lastSettlement()).toBeNull();
    fixture.detectChanges();
    expect(component['isSettlementReady']()).toBe(false);

    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush(enCatalog);
    expect(component['isSettlementReady']()).toBe(true);
  });

  it('should report not ready when lastSettlement status is all-failed', () => {
    translate.resetLang('en');
    translate.resetLang('vi');
    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').error(new ProgressEvent('error'));
    httpTesting.expectOne('/i18n/vi.json').error(new ProgressEvent('error'));
    expect(languageService.lastSettlement()?.status).toBe('all-failed');
    fixture.detectChanges();
    expect(component['isSettlementReady']()).toBe(false);
  });

  it('should report ready for empty English dictionary', () => {
    translate.resetLang('en');
    languageService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush({});
    expect(languageService.lastSettlement()?.status).toBe('target-success');
    expect(languageService.lastSettlement()?.lang).toBe('en');
    fixture.detectChanges();
    expect(component['isSettlementReady']()).toBe(true);
  });

  it('should report ready for non-empty Vietnamese dictionary', () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    const viReq = httpTesting.expectOne('/i18n/vi.json');
    viReq.flush(viCatalog);
    expect(languageService.lastSettlement()?.status).toBe('target-success');
    expect(languageService.lastSettlement()?.lang).toBe('vi');
    fixture.detectChanges();
    expect(component['isSettlementReady']()).toBe(true);
  });

  it('should report not ready for empty Vietnamese dictionary (triggers all-failed)', () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    const viReq = httpTesting.expectOne('/i18n/vi.json');
    viReq.flush({});
    expect(languageService.lastSettlement()?.status).toBe('all-failed');
    fixture.detectChanges();
    expect(component['isSettlementReady']()).toBe(false);
  });

  /**
   * Establishes a 400 validation error state via real component onSubmit and HTTP pipeline.
   *
   * @param validationErrors - Backend validation error array.
   * @param traceId - Trace identifier string.
   * @returns {Promise<void>} Resolves when submit and change detection complete.
   */
  async function establishReset400(
    validationErrors: { field?: string; code?: string; message?: string }[],
    traceId = 'test-trace-r17',
  ): Promise<void> {
    const errors = [...validationErrors];
    if (
      !errors.some(
        (e) => e.field?.toLowerCase() !== 'code' && e.field?.toLowerCase() !== 'newpassword',
      )
    ) {
      errors.push({ field: 'Global', code: 'Auth.InvalidRequest' });
    }
    component['form'].controls.code.setErrors(null);
    component['form'].controls.newPassword.setErrors(null);
    component['form'].controls.confirmPassword.setErrors(null);
    component['form'].controls.code.setValue('123456');
    component['form'].controls.newPassword.setValue('Password123!');
    component['form'].controls.confirmPassword.setValue('Password123!');
    component['form'].markAsDirty();
    fixture.detectChanges();

    const submitPromise = component.onSubmit();
    await flushAsync();

    const req = httpTesting.expectOne(`${environment.apiBaseUrl}/api/auth/password-reset/confirm`);
    req.flush(
      {
        title: 'Bad Request',
        status: 400,
        traceId,
        validationErrors: errors,
      },
      {
        status: 400,
        statusText: 'Bad Request',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );
    await submitPromise;
    await flushAsync();
    fixture.detectChanges();
  }

  /**
   * Establishes a form-only 400 error banner state without field-level errors via real onSubmit.
   *
   * @param traceId - Trace identifier string.
   * @returns {Promise<void>} Resolves when submit and change detection complete.
   */
  async function establishResetFormOnly400(traceId = 'test-trace-r17'): Promise<void> {
    component['form'].controls.code.setValue('123456');
    component['form'].controls.newPassword.setValue('Password123!');
    component['form'].controls.confirmPassword.setValue('Password123!');
    component['form'].markAsDirty();
    fixture.detectChanges();

    const submitPromise = component.onSubmit();
    await flushAsync();

    const req = httpTesting.expectOne(`${environment.apiBaseUrl}/api/auth/password-reset/confirm`);
    req.flush(
      {
        title: 'Bad Request',
        status: 400,
        traceId,
        validationErrors: [{ field: 'Global', code: 'Auth.InvalidRequest' }],
      },
      {
        status: 400,
        statusText: 'Bad Request',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );
    await submitPromise;
    await flushAsync();
    fixture.detectChanges();
  }

  // 1. Pending / null state
  it('State 1 (pending/null): renders static English fallback in DOM without calling error translation helper even with cached vi', async () => {
    // 400 error state established via real component onSubmit path BEFORE language transition
    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);

    translate.resetLang('en');
    languageService.setLanguage('en');
    expect(languageService.lastSettlement()).toBeNull();
    const enReq = httpTesting.expectOne('/i18n/en.json');

    try {
      const translateInstantSpy = vi.spyOn(translate, 'instant');
      fixture.detectChanges();

      expect(translateInstantSpy).not.toHaveBeenCalledWith(
        'Password reset code format is invalid.',
      );
      expect(translateInstantSpy).not.toHaveBeenCalledWith('New password is too short.');
      expect(translateInstantSpy).not.toHaveBeenCalledWith('Invalid request.');
      expect(translateInstantSpy).not.toHaveBeenCalledWith(
        ' (Trace ID: {{traceId}})',
        expect.anything(),
      );

      const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
      const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
      expect(codeErrorEl).not.toBeNull();
      expect(passErrorEl).not.toBeNull();
      expect(codeErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');
      expect(passErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');

      expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
      expect(component['formServerError']()).toContain('An error occurred. Please try again.');
      expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

      const codeInput = fixture.nativeElement.querySelector('#reset-code');
      expect(codeInput?.getAttribute('aria-invalid')).toBe('true');
      expect(codeInput?.getAttribute('aria-describedby')).toContain('reset-code-server-error');

      const passInput = fixture.nativeElement.querySelector('#reset-new-password');
      expect(passInput?.getAttribute('aria-invalid')).toBe('true');
      expect(passInput?.getAttribute('aria-describedby')).toContain('reset-password-server-error');

      const submitBtn = fixture.nativeElement.querySelector('button[type="submit"]');
      if (submitBtn instanceof HTMLButtonElement) {
        expect(submitBtn.disabled).toBe(true);
      } else {
        expect(submitBtn?.hasAttribute('disabled')).toBe(true);
      }
    } finally {
      enReq.flush(enCatalog);
    }
  });

  // 2a. All-failed state via real HTTP loader failure
  it('State 2a (all-failed via real HTTP loader failure): renders static English fallback in DOM when dictionary loading fails for requested en and fallback vi', async () => {
    // 400 error state established via real component onSubmit path BEFORE language transition
    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);

    translate.resetLang('en');
    translate.resetLang('vi');
    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').error(new ProgressEvent('error'));
    httpTesting.expectOne('/i18n/vi.json').error(new ProgressEvent('error'));
    expect(languageService.lastSettlement()?.status).toBe('all-failed');
    expect(component['isSettlementReady']()).toBe(false);

    const translateInstantSpy = vi.spyOn(translate, 'instant');
    fixture.detectChanges();

    expect(translateInstantSpy).not.toHaveBeenCalledWith('Password reset code format is invalid.');
    expect(translateInstantSpy).not.toHaveBeenCalledWith('New password is too short.');
    expect(translateInstantSpy).not.toHaveBeenCalledWith('Invalid request.');
    expect(translateInstantSpy).not.toHaveBeenCalledWith(
      ' (Trace ID: {{traceId}})',
      expect.anything(),
    );

    const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
    const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
    expect(codeErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');
    expect(passErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');

    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
    expect(component['formServerError']()).toContain('An error occurred. Please try again.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    const codeInput = fixture.nativeElement.querySelector('#reset-code');
    expect(codeInput?.getAttribute('aria-invalid')).toBe('true');
    const passInput = fixture.nativeElement.querySelector('#reset-new-password');
    expect(passInput?.getAttribute('aria-invalid')).toBe('true');
    const submitBtn = getRoot(fixture).querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn?.disabled).toBe(true);
  });

  // 2b. Cache-defense state with cached vi intact
  it('State 2b (cache-defense with cached vi intact): keeps cached vi catalog intact in memory but renders static English fallback when seam indicates all-failed', async () => {
    // Preload vi catalog into cache WITHOUT clearing it afterwards
    translate.setTranslation('vi', viCatalog);

    // Typed signals injected before computed evaluation, keeping cached vi catalog intact
    languageService.lastSettlement.set({
      status: 'all-failed',
      lang: 'vi',
      requestId: 99,
    });
    languageService.currentLang.set('vi');

    // Attach spy BEFORE 400 error pipeline evaluation
    const translateInstantSpy = vi.spyOn(translate, 'instant');

    // Establish 400 error state via real component onSubmit path
    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);
    expect(component['isSettlementReady']()).toBe(false);

    fixture.detectChanges();

    try {
      expect(translateInstantSpy).not.toHaveBeenCalledWith(
        'Password reset code format is invalid.',
      );
      expect(translateInstantSpy).not.toHaveBeenCalledWith(
        'Định dạng mã đặt lại mật khẩu không hợp lệ.',
      );
      expect(translateInstantSpy).not.toHaveBeenCalledWith('New password is too short.');

      const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
      const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
      expect(codeErrorEl).toBeInstanceOf(HTMLElement);
      expect(passErrorEl).toBeInstanceOf(HTMLElement);
      expect(codeErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');
      expect(passErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');

      expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
      expect(component['formServerError']()).toContain('An error occurred. Please try again.');
      expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');
    } finally {
      languageService.lastSettlement.set({
        status: 'target-success',
        lang: 'vi',
        requestId: 1,
      });
    }
  });

  it('renders form-only 400 fallback with diagnostic metadata kept internal without field-level errors and keeps submit button enabled when code and passwords are valid', async () => {
    await establishResetFormOnly400('form-only-trace-r17');

    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
    expect(component['formServerError']()).toContain('Invalid request.');
    expect(fixture.nativeElement.outerHTML).not.toContain('form-only-trace-r17');
    expect(fixture.nativeElement.querySelector('#reset-code-server-error')).toBeNull();
    expect(fixture.nativeElement.querySelector('#reset-password-server-error')).toBeNull();

    expect(component['form'].valid).toBe(true);
    expect(component['isSubmitDisabled']()).toBe(false);
    const submitBtn = getRoot(fixture).querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn?.disabled).toBe(false);
  });

  it('State 6 (vi <-> en transition): dynamically updates DOM code, password, and form error texts without resubmission', async () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);

    await establishReset400(
      [
        { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
        { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
        { field: 'Global', code: 'Auth.InvalidRequest' },
      ],
      'reset-dyn-trace',
    );

    const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
    const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();

    expect(codeErrorEl?.textContent?.trim()).toBe('Định dạng mã đặt lại mật khẩu không hợp lệ.');
    expect(passErrorEl?.textContent?.trim()).toBe('Mật khẩu mới quá ngắn.');
    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('reset-dyn-trace');

    // Switch to en
    translate.resetLang('en');
    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').flush(enCatalog);
    fixture.detectChanges();

    expect(codeErrorEl?.textContent?.trim()).toBe('Password reset code format is invalid.');
    expect(passErrorEl?.textContent?.trim()).toBe('New password is too short.');
    expect(component['formServerError']()).toContain('Invalid request.');
    expect(fixture.nativeElement.outerHTML).not.toContain('reset-dyn-trace');

    // Switch back to vi
    languageService.setLanguage('vi');
    fixture.detectChanges();

    expect(codeErrorEl?.textContent?.trim()).toBe('Định dạng mã đặt lại mật khẩu không hợp lệ.');
    expect(passErrorEl?.textContent?.trim()).toBe('Mật khẩu mới quá ngắn.');
    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('reset-dyn-trace');
  });

  it('transitions server errors to clean client errors and null on field edits via native input events', async () => {
    // 1. Establish initial 400 server errors on both Code and NewPassword
    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);
    expect(fixture.nativeElement.querySelector('#reset-code-server-error')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#reset-password-server-error')).not.toBeNull();
    expect(component['form'].controls.code.errors?.['server']).toBe(true);

    // 2. User edits Code to valid 6 digits -> server error removed, errors revert to null
    const codeInput = getRoot(fixture).querySelector<HTMLInputElement>('#reset-code');
    expect(codeInput).toBeInstanceOf(HTMLInputElement);
    if (codeInput) {
      codeInput.value = '654321';
      codeInput.dispatchEvent(new Event('input'));
    }
    component['form'].controls.code.setValue('654321');
    component.onCodeInput();
    fixture.detectChanges();

    expect(component['rawCodeError']()).toBeNull();
    expect(component['form'].controls.code.errors).toBeNull();
    expect(fixture.nativeElement.querySelector('#reset-code-server-error')).toBeNull();
    expect(codeInput?.getAttribute('aria-invalid')).toBe('false');

    // NewPassword server error remains intact
    expect(component['rawNewPasswordError']()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#reset-password-server-error')).not.toBeNull();

    // 3. User edits Code to empty -> server error is removed, required validator engages
    expect(codeInput).toBeInstanceOf(HTMLInputElement);
    if (codeInput) {
      codeInput.value = '';
      codeInput.dispatchEvent(new Event('input'));
    }
    component['form'].controls.code.setValue('');
    component.onCodeInput();
    fixture.detectChanges();

    expect(component['rawCodeError']()).toBeNull();
    expect(component['form'].controls.code.errors?.['server']).toBeUndefined();
    expect(component['form'].controls.code.errors?.['required']).toBe(true);
    expect(component['form'].invalid).toBe(true);
    expect(component['isSubmitDisabled']()).toBe(true);
    expect(fixture.nativeElement.querySelector('#reset-code-required-error')).not.toBeNull();
    expect(codeInput?.getAttribute('aria-invalid')).toBe('true');
    expect(codeInput?.getAttribute('aria-describedby')).toBe('reset-code-required-error');

    // 4. User edits Code to 3 digits -> pattern validator engages
    component['form'].controls.code.setValue('123');
    component.onCodeInput();
    fixture.detectChanges();
    expect(component['form'].controls.code.errors?.['pattern']).toBeDefined();
    expect(fixture.nativeElement.querySelector('#reset-code-pattern-error')).not.toBeNull();
    expect(codeInput?.getAttribute('aria-describedby')).toBe('reset-code-pattern-error');

    // 5. User edits NewPassword to short password -> server error removed, tooShort validator engages
    const passInput = getRoot(fixture).querySelector<HTMLInputElement>('#reset-new-password');
    expect(passInput).toBeInstanceOf(HTMLInputElement);
    if (passInput) {
      passInput.value = 'Short1!';
      passInput.dispatchEvent(new Event('input'));
    }
    component['form'].controls.newPassword.setValue('Short1!');
    component.onFieldBlur();
    fixture.detectChanges();

    expect(component['rawNewPasswordError']()).toBeNull();
    expect(component['form'].controls.newPassword.errors?.['server']).toBeUndefined();
    expect(component['form'].controls.newPassword.errors?.['tooShort']).toBe(true);
    expect(fixture.nativeElement.querySelector('#reset-password-length-error')).not.toBeNull();

    // 6. User edits ConfirmPassword to mismatch
    const confirmPassInput =
      getRoot(fixture).querySelector<HTMLInputElement>('#reset-confirm-password');
    expect(confirmPassInput).toBeInstanceOf(HTMLInputElement);
    if (confirmPassInput) {
      confirmPassInput.value = 'DifferentPass123!';
      confirmPassInput.dispatchEvent(new Event('input'));
    }
    component['form'].controls.confirmPassword.setValue('DifferentPass123!');
    component.onFieldBlur();
    fixture.detectChanges();

    expect(component['form'].errors?.['passwordMismatch']).toBe(true);
    expect(fixture.nativeElement.querySelector('#reset-confirm-mismatch-error')).not.toBeNull();
  });

  // 3. Target vi state
  it('State 3 (target vi): renders actual Vietnamese catalog strings in DOM with helper-call and native ARIA verification', async () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);
    expect(languageService.lastSettlement()?.status).toBe('target-success');
    expect(languageService.lastSettlement()?.lang).toBe('vi');

    const translateInstantSpy = vi.spyOn(translate, 'instant');

    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);

    expect(translateInstantSpy).toHaveBeenCalledWith('Password reset code format is invalid.');
    expect(translateInstantSpy).toHaveBeenCalledWith('New password is too short.');
    expect(translateInstantSpy).toHaveBeenCalledWith('Invalid request.');
    expect(translateInstantSpy).not.toHaveBeenCalledWith(' (Trace ID: {{traceId}})', {
      traceId: 'test-trace-r17',
    });

    const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
    const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
    expect(codeErrorEl?.textContent?.trim()).toBe('Định dạng mã đặt lại mật khẩu không hợp lệ.');
    expect(passErrorEl?.textContent?.trim()).toBe('Mật khẩu mới quá ngắn.');

    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    const codeInput = fixture.nativeElement.querySelector('#reset-code');
    expect(codeInput?.getAttribute('aria-invalid')).toBe('true');
    expect(codeInput?.getAttribute('aria-describedby')).toContain('reset-code-server-error');
    const passInput = fixture.nativeElement.querySelector('#reset-new-password');
    expect(passInput?.getAttribute('aria-invalid')).toBe('true');
    expect(passInput?.getAttribute('aria-describedby')).toContain('reset-password-server-error');

    const submitBtn = fixture.nativeElement.querySelector('button[type="submit"]');
    if (submitBtn instanceof HTMLButtonElement) {
      expect(submitBtn.disabled).toBe(true);
    } else {
      expect(submitBtn?.hasAttribute('disabled')).toBe(true);
    }

    await establishReset400([
      { field: 'Code', code: 'Unknown.ErrorCode' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);
    expect(
      fixture.nativeElement.querySelector('#reset-code-server-error')?.textContent?.trim(),
    ).toBe('Dữ liệu gửi lên không hợp lệ.');
  });

  // 4. Target en {} state
  it('State 4 (target en {}): renders standardized English strings with {} catalog and diagnostic metadata excluded from DOM', async () => {
    translate.resetLang('en');
    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').flush(enCatalog);
    expect(languageService.lastSettlement()?.status).toBe('target-success');
    expect(languageService.lastSettlement()?.lang).toBe('en');

    const translateInstantSpy = vi.spyOn(translate, 'instant');

    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);

    expect(translateInstantSpy).toHaveBeenCalledWith('Password reset code format is invalid.');
    expect(translateInstantSpy).toHaveBeenCalledWith('New password is too short.');
    expect(translateInstantSpy).toHaveBeenCalledWith('Invalid request.');
    expect(translateInstantSpy).not.toHaveBeenCalledWith(' (Trace ID: {{traceId}})', {
      traceId: 'test-trace-r17',
    });

    const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
    const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
    expect(codeErrorEl?.textContent?.trim()).toBe('Password reset code format is invalid.');
    expect(passErrorEl?.textContent?.trim()).toBe('New password is too short.');

    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
    expect(component['formServerError']()).toContain('Invalid request.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    const codeInput = fixture.nativeElement.querySelector('#reset-code');
    expect(codeInput?.getAttribute('aria-invalid')).toBe('true');
    expect(codeInput?.getAttribute('aria-describedby')).toContain('reset-code-server-error');

    const passInput = fixture.nativeElement.querySelector('#reset-new-password');
    expect(passInput?.getAttribute('aria-invalid')).toBe('true');
    expect(passInput?.getAttribute('aria-describedby')).toContain('reset-password-server-error');

    const submitBtn = fixture.nativeElement.querySelector('button[type="submit"]');
    if (submitBtn instanceof HTMLButtonElement) {
      expect(submitBtn.disabled).toBe(true);
    } else {
      expect(submitBtn?.hasAttribute('disabled')).toBe(true);
    }

    await establishReset400([
      { field: 'Code', code: 'Unknown.ErrorCode' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);
    expect(
      fixture.nativeElement.querySelector('#reset-code-server-error')?.textContent?.trim(),
    ).toBe('Submitted data is invalid.');
  });

  // 5. Fallback-success state
  it('State 5 (fallback-success): renders Vietnamese according to actual settlement.lang when requested en fails', async () => {
    translate.resetLang('en');
    translate.resetLang('vi');

    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').error(new ProgressEvent('error'));
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);

    expect(languageService.lastSettlement()?.status).toBe('fallback-success');
    expect(languageService.lastSettlement()?.lang).toBe('vi');
    expect(languageService.currentLang()).toBe('vi');

    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);

    const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
    const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
    expect(codeErrorEl?.textContent?.trim()).toBe('Định dạng mã đặt lại mật khẩu không hợp lệ.');
    expect(passErrorEl?.textContent?.trim()).toBe('Mật khẩu mới quá ngắn.');

    const submitBtn = fixture.nativeElement.querySelector('button[type="submit"]');
    if (submitBtn instanceof HTMLButtonElement) {
      expect(submitBtn.disabled).toBe(true);
    } else {
      expect(submitBtn?.hasAttribute('disabled')).toBe(true);
    }
  });

  // 6. Dynamic language toggle vi <-> en
  it('State 6 (vi <-> en transition): dynamically updates DOM error texts without form resubmission', async () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);

    await establishReset400([
      { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
      { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
    ]);

    const rawCodeDescriptor = component['rawCodeError']();
    const rawPasswordDescriptor = component['rawNewPasswordError']();
    const rawFormDescriptor = component['rawFormError']();

    const codeErrorEl = fixture.nativeElement.querySelector('#reset-code-server-error');
    const passErrorEl = fixture.nativeElement.querySelector('#reset-password-server-error');
    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();

    expect(codeErrorEl?.textContent?.trim()).toBe('Định dạng mã đặt lại mật khẩu không hợp lệ.');
    expect(passErrorEl?.textContent?.trim()).toBe('Mật khẩu mới quá ngắn.');
    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    // Switch to en without resubmission
    translate.resetLang('en');
    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').flush(enCatalog);
    fixture.detectChanges();

    expect(codeErrorEl?.textContent?.trim()).toBe('Password reset code format is invalid.');
    expect(passErrorEl?.textContent?.trim()).toBe('New password is too short.');
    expect(component['formServerError']()).toContain('Invalid request.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    // Switch back to vi without resubmission
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);
    fixture.detectChanges();

    expect(codeErrorEl?.textContent?.trim()).toBe('Định dạng mã đặt lại mật khẩu không hợp lệ.');
    expect(passErrorEl?.textContent?.trim()).toBe('Mật khẩu mới quá ngắn.');
    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    // Raw descriptor instances were untouched across transitions (identity preserved)
    expect(component['rawCodeError']()).toBe(rawCodeDescriptor);
    expect(component['rawNewPasswordError']()).toBe(rawPasswordDescriptor);
    expect(component['rawFormError']()).toBe(rawFormDescriptor);
    expect(service.confirmPasswordReset).toHaveBeenCalledTimes(1);
  });
});

describe('ResetPassword - Real HTTP Resend Matrix (§R17.3 - real component + service + interceptors)', () => {
  let realFixture: ComponentFixture<ResetPassword>;
  let realComponent: ResetPassword;
  let realService: PasswordRecoveryService;
  let realHttpTesting: HttpTestingController;
  let realMessageService: MessageService;
  let realRouter: Router;
  const apiBase = environment.apiBaseUrl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideHttpClient(
          withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
        ),
        provideHttpClientTesting(),
        provideApiConfiguration(apiBase),
        provideRouter([]),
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
        PasswordRecoveryService,
        {
          provide: AuthService,
          useValue: {
            sessionState: signal<SessionState>('anonymous'),
            sessionEpoch: signal<number>(1),
            currentEpoch: 1,
          },
        },
      ],
    }).compileComponents();

    realRouter = TestBed.inject(Router);
    vi.spyOn(realRouter, 'navigate').mockResolvedValue(true);
    realHttpTesting = TestBed.inject(HttpTestingController);
    realService = TestBed.inject(PasswordRecoveryService);
    realMessageService = TestBed.inject(MessageService);
    vi.spyOn(realMessageService, 'add');

    const langService = TestBed.inject(LanguageService);
    langService.setLanguage('en');
    realHttpTesting.expectOne('/i18n/en.json').flush(enCatalog);

    realService.recoveryEmail.set('user@example.com');
    realService.cooldownDeadline.set(0);
    realService.confirmCooldownDeadline.set(0);
    realService.committedSessionEpoch.set(1);

    realFixture = TestBed.createComponent(ResetPassword);
    realComponent = realFixture.componentInstance;
    realFixture.detectChanges();
  });

  afterEach(() => {
    try {
      const pendingI18n = realHttpTesting.match((req) => req.url.includes('/i18n/'));
      for (const r of pendingI18n) {
        if (!r.cancelled) {
          try {
            r.flush({});
          } catch {
            // Already flushed
          }
        }
      }
      realHttpTesting.verify();
    } finally {
      realFixture.destroy();
      TestBed.resetTestingModule();
    }
  });

  const cases = ['code', 'newPassword', 'both'] as const;

  for (const testCase of cases) {
    it(`parameterized confirm 400 (${testCase}) -> pending before resend flush -> resend 500 preserves field descriptors, markers, ARIA, and dual deadlines`, async () => {
      realComponent['form'].controls.code.setValue('123456');
      realComponent['form'].controls.newPassword.setValue('Password123!');
      realComponent['form'].controls.confirmPassword.setValue('Password123!');
      realFixture.detectChanges();

      const submitPromise = realComponent.onSubmit();
      const confirmReq = realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`);

      const valErrors = [];
      if (testCase === 'code' || testCase === 'both') {
        valErrors.push({
          field: 'Code',
          code: 'Auth.PasswordResetCode.InvalidFormat',
          message: 'Invalid code format',
        });
      }
      if (testCase === 'newPassword' || testCase === 'both') {
        valErrors.push({
          field: 'NewPassword',
          code: 'User.NewPassword.TooShort',
          message: 'Password too short',
        });
      }

      confirmReq.flush(
        {
          title: 'Bad Request',
          status: 400,
          validationErrors: valErrors,
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await submitPromise;
      realFixture.detectChanges();

      const initialRawCode = realComponent['rawCodeError']();
      const initialRawPass = realComponent['rawNewPasswordError']();
      const initialEmail = realService.recoveryEmail();
      const initialCooldown = realService.cooldownDeadline();
      const initialConfirmCooldown = realService.confirmCooldownDeadline();
      const initialQ5 = realService.requiresNewCode();

      if (testCase === 'code' || testCase === 'both') {
        expect(initialRawCode).not.toBeNull();
        expect(realComponent['form'].controls.code.errors?.['server']).toBe(true);
        expect(realFixture.nativeElement.querySelector('#reset-code-server-error')).not.toBeNull();
      }
      if (testCase === 'newPassword' || testCase === 'both') {
        expect(initialRawPass).not.toBeNull();
        expect(realComponent['form'].controls.newPassword.errors?.['server']).toBe(true);
        expect(
          realFixture.nativeElement.querySelector('#reset-password-server-error'),
        ).not.toBeNull();
      }

      // Trigger resend
      const resendPromise = realComponent.onResend();
      expect(realService.isPendingMutation()).toBe(true);
      expect(realComponent['isSubmitDisabled']()).toBe(true);
      expect(realComponent['isResendDisabled']()).toBe(true);
      realFixture.detectChanges();
      const submitBtnPending500 =
        getRoot(realFixture).querySelector<HTMLButtonElement>('button[type="submit"]');
      const resendBtnPending500 =
        getRoot(realFixture).querySelector<HTMLButtonElement>('#reset-resend-btn');
      expect(submitBtnPending500).toBeInstanceOf(HTMLButtonElement);
      expect(submitBtnPending500?.disabled).toBe(true);
      expect(resendBtnPending500).toBeInstanceOf(HTMLButtonElement);
      expect(resendBtnPending500?.disabled).toBe(true);

      const resendReq = realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      resendReq.flush(
        { title: 'Internal Server Error', status: 500 },
        { status: 500, statusText: 'Server Error' },
      );
      await resendPromise;
      realFixture.detectChanges();

      // 1 global toast from errorInterceptor, no duplicate component banner
      expect(realMessageService.add).toHaveBeenCalledTimes(1);
      expect(realComponent['rawFormError']()).toBeNull();
      expect(
        realFixture.nativeElement.querySelector('main > p-message[severity="error"]'),
      ).toBeNull();

      // Invariant: email, dual deadlines, and Q5 are untouched
      expect(realService.recoveryEmail()).toBe(initialEmail);
      expect(realService.cooldownDeadline()).toBe(initialCooldown);
      expect(realService.confirmCooldownDeadline()).toBe(initialConfirmCooldown);
      expect(realService.requiresNewCode()).toBe(initialQ5);

      // Invariant: field errors, server markers, and ARIA descriptors are preserved across resend failure!
      if (testCase === 'code' || testCase === 'both') {
        expect(realComponent['rawCodeError']()).toBe(initialRawCode);
        expect(realComponent['form'].controls.code.errors?.['server']).toBe(true);
        const codeErrorEl = realFixture.nativeElement.querySelector('#reset-code-server-error');
        expect(codeErrorEl).not.toBeNull();
        const codeInput = realFixture.nativeElement.querySelector('#reset-code');
        expect(codeInput?.getAttribute('aria-invalid')).toBe('true');
        expect(codeInput?.getAttribute('aria-describedby')).toContain('reset-code-server-error');
      }
      if (testCase === 'newPassword' || testCase === 'both') {
        expect(realComponent['rawNewPasswordError']()).toBe(initialRawPass);
        expect(realComponent['form'].controls.newPassword.errors?.['server']).toBe(true);
        const passErrorEl = realFixture.nativeElement.querySelector('#reset-password-server-error');
        expect(passErrorEl).not.toBeNull();
        const passInput = realFixture.nativeElement.querySelector('#reset-new-password');
        expect(passInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passInput?.getAttribute('aria-describedby')).toContain(
          'reset-password-server-error',
        );
      }

      // Submit button remains disabled due to form server invalidity
      expect(realComponent['form'].invalid).toBe(true);
      expect(realComponent['isSubmitDisabled']()).toBe(true);
      const submitBtn =
        getRoot(realFixture).querySelector<HTMLButtonElement>('button[type="submit"]');
      expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
      expect(submitBtn?.disabled).toBe(true);
    });

    it(`confirm 400 on ${testCase} -> resend status 0 (network error) preserves field descriptors, markers, and ARIA`, async () => {
      realComponent['form'].controls.code.setValue('123456');
      realComponent['form'].controls.newPassword.setValue('Password123!');
      realComponent['form'].controls.confirmPassword.setValue('Password123!');
      realFixture.detectChanges();

      const pConfirm = realComponent.onSubmit();
      const valErrors = [];
      if (testCase === 'code' || testCase === 'both') {
        valErrors.push({
          field: 'Code',
          code: 'Auth.PasswordResetCode.InvalidFormat',
        });
      }
      if (testCase === 'newPassword' || testCase === 'both') {
        valErrors.push({
          field: 'NewPassword',
          code: 'User.NewPassword.TooShort',
        });
      }

      realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`).flush(
        {
          title: 'Bad Request',
          status: 400,
          validationErrors: valErrors,
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await pConfirm;
      realFixture.detectChanges();

      const initialRawCode = realComponent['rawCodeError']();
      const initialRawPass = realComponent['rawNewPasswordError']();
      const initialEmail = realService.recoveryEmail();
      const initialCooldown = realService.cooldownDeadline();
      const initialConfirmCooldown = realService.confirmCooldownDeadline();
      const initialQ5 = realService.requiresNewCode();

      const pResend = realComponent.onResend();
      expect(realService.isPendingMutation()).toBe(true);
      expect(realComponent['isSubmitDisabled']()).toBe(true);
      expect(realComponent['isResendDisabled']()).toBe(true);
      realFixture.detectChanges();
      const submitBtnPending0 =
        getRoot(realFixture).querySelector<HTMLButtonElement>('button[type="submit"]');
      const resendBtnPending0 =
        getRoot(realFixture).querySelector<HTMLButtonElement>('#reset-resend-btn');
      expect(submitBtnPending0).toBeInstanceOf(HTMLButtonElement);
      expect(submitBtnPending0?.disabled).toBe(true);
      expect(resendBtnPending0).toBeInstanceOf(HTMLButtonElement);
      expect(resendBtnPending0?.disabled).toBe(true);

      const resendReq = realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`);
      resendReq.error(new ProgressEvent('error'));
      await pResend;
      realFixture.detectChanges();

      expect(realMessageService.add).toHaveBeenCalledTimes(1);
      expect(realComponent['rawFormError']()).toBeNull();
      expect(
        realFixture.nativeElement.querySelector('main > p-message[severity="error"]'),
      ).toBeNull();

      expect(realService.recoveryEmail()).toBe(initialEmail);
      expect(realService.cooldownDeadline()).toBe(initialCooldown);
      expect(realService.confirmCooldownDeadline()).toBe(initialConfirmCooldown);
      expect(realService.requiresNewCode()).toBe(initialQ5);

      if (testCase === 'code' || testCase === 'both') {
        expect(realComponent['rawCodeError']()).toBe(initialRawCode);
        expect(realComponent['form'].controls.code.errors?.['server']).toBe(true);
        const codeErrorEl = realFixture.nativeElement.querySelector('#reset-code-server-error');
        expect(codeErrorEl).not.toBeNull();
        const codeInput = realFixture.nativeElement.querySelector('#reset-code');
        expect(codeInput?.getAttribute('aria-invalid')).toBe('true');
        expect(codeInput?.getAttribute('aria-describedby')).toContain('reset-code-server-error');
      }
      if (testCase === 'newPassword' || testCase === 'both') {
        expect(realComponent['rawNewPasswordError']()).toBe(initialRawPass);
        expect(realComponent['form'].controls.newPassword.errors?.['server']).toBe(true);
        const passErrorEl = realFixture.nativeElement.querySelector('#reset-password-server-error');
        expect(passErrorEl).not.toBeNull();
        const passInput = realFixture.nativeElement.querySelector('#reset-new-password');
        expect(passInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passInput?.getAttribute('aria-describedby')).toContain(
          'reset-password-server-error',
        );
      }

      expect(realComponent['form'].invalid).toBe(true);
      expect(realComponent['isSubmitDisabled']()).toBe(true);
      const submitBtn =
        getRoot(realFixture).querySelector<HTMLButtonElement>('button[type="submit"]');
      expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
      expect(submitBtn?.disabled).toBe(true);
    });
  }

  it('confirm 400 -> resend 409 Conflict preserves field descriptors with 1 global toast', async () => {
    realComponent['form'].controls.code.setValue('123456');
    realComponent['form'].controls.newPassword.setValue('Password123!');
    realComponent['form'].controls.confirmPassword.setValue('Password123!');
    realFixture.detectChanges();

    const pConfirm = realComponent.onSubmit();
    realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`).flush(
      {
        title: 'Bad Request',
        status: 400,
        validationErrors: [{ field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await pConfirm;
    realFixture.detectChanges();

    const pResend = realComponent.onResend();
    realHttpTesting
      .expectOne(`${apiBase}/api/auth/password-reset/request`)
      .flush({ title: 'Conflict', status: 409 }, { status: 409, statusText: 'Conflict' });
    await pResend;
    realFixture.detectChanges();

    expect(realMessageService.add).toHaveBeenCalledTimes(1);
    expect(realComponent['rawFormError']()).toBeNull();
    expect(realComponent['rawCodeError']()).not.toBeNull();
  });

  it('confirm 400 -> resend raw 429 parses Retry-After header and proves max(existing, candidate) with confirmCooldownDeadline untouched', async () => {
    const baseTime = 1700000000000;
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    try {
      realComponent['form'].controls.code.setValue('123456');
      realComponent['form'].controls.newPassword.setValue('Password123!');
      realComponent['form'].controls.confirmPassword.setValue('Password123!');
      realFixture.detectChanges();

      const pConfirm = realComponent.onSubmit();
      realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`).flush(
        {
          title: 'Bad Request',
          status: 400,
          validationErrors: [{ field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await pConfirm;
      realFixture.detectChanges();

      // Establish initial state with confirmCooldownDeadline = 0
      const existingFutureDeadline = baseTime + 45000;
      realService.cooldownDeadline.set(0);
      realService.confirmCooldownDeadline.set(0);

      // Case A: Retry-After: 30s. Candidate (baseTime + 30s) < Existing (baseTime + 45s)
      // Dispatch resend, then simulate existing deadline before 429 settles:
      const pResend30 = realComponent.onResend();
      realService.cooldownDeadline.set(existingFutureDeadline);
      realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`).flush(
        { title: 'Too Many Requests', status: 429 },
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '30' },
        },
      );
      await pResend30;
      realFixture.detectChanges();

      // PROVE: max(existing, candidate) retains the existing larger deadline!
      expect(realService.cooldownDeadline()).toBe(existingFutureDeadline);
      expect(realService.confirmCooldownDeadline()).toBe(0);
      expect(realComponent['rawCodeError']()).not.toBeNull();
      expect(realComponent['rawFormError']()).toBeNull();

      // Case B: Retry-After: 60s. Candidate (baseTime + 60s) > Existing (baseTime + 45s)
      // Clear deadline to allow dispatch, then simulate existing 45s deadline while in flight:
      realService.cooldownDeadline.set(0);
      const pResend60 = realComponent.onResend();
      realService.cooldownDeadline.set(existingFutureDeadline);
      realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`).flush(
        { title: 'Too Many Requests', status: 429 },
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '60' },
        },
      );
      await pResend60;
      realFixture.detectChanges();

      // PROVE: max(existing, candidate) expands to candidate!
      expect(realService.cooldownDeadline()).toBe(baseTime + 60000);
      expect(realService.confirmCooldownDeadline()).toBe(0);

      // Case C: Retry-After: 0 with zero existing deadline
      realService.cooldownDeadline.set(0);
      const pResend0 = realComponent.onResend();
      realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`).flush(
        { title: 'Too Many Requests', status: 429 },
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '0' },
        },
      );
      await pResend0;
      realFixture.detectChanges();
      expect(realService.cooldownDeadline()).toBe(baseTime);
      expect(realService.remainingCooldownSeconds()).toBe(0);
      expect(realService.confirmCooldownDeadline()).toBe(0);

      // Case D: Invalid Retry-After header does not advance deadline
      realService.cooldownDeadline.set(0);
      const pResendInvalid = realComponent.onResend();
      realService.cooldownDeadline.set(baseTime + 10000);
      realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`).flush(
        { title: 'Too Many Requests', status: 429 },
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': 'invalid-date' },
        },
      );
      await pResendInvalid;
      realFixture.detectChanges();
      expect(realService.cooldownDeadline()).toBe(baseTime + 10000);
      expect(realService.confirmCooldownDeadline()).toBe(0);
      expect(realService.requiresNewCode()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('confirm 400 -> resend 400 mapped updates Code error and preserves NewPassword error', async () => {
    realComponent['form'].controls.code.setValue('123456');
    realComponent['form'].controls.newPassword.setValue('Password123!');
    realComponent['form'].controls.confirmPassword.setValue('Password123!');
    realFixture.detectChanges();

    const pConfirm = realComponent.onSubmit();
    realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`).flush(
      {
        title: 'Bad Request',
        status: 400,
        validationErrors: [
          { field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' },
          { field: 'NewPassword', code: 'User.NewPassword.TooShort' },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await pConfirm;
    realFixture.detectChanges();

    const pResend = realComponent.onResend();
    realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`).flush(
      {
        title: 'Bad Request',
        status: 400,
        traceId: 'mapped-resend-trace',
        validationErrors: [
          {
            field: 'Code',
            code: 'Auth.PasswordResetCode.Expired',
            message: 'raw-resend-message',
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await pResend;
    realFixture.detectChanges();

    expect(realComponent['rawCodeError']()?.code).toBe('Auth.PasswordResetCode.Expired');
    expect(realComponent['rawNewPasswordError']()?.code).toBe('User.NewPassword.TooShort');
    expect(realComponent['form'].controls.code.errors?.['server']).toBe(true);
    expect(realComponent['form'].controls.newPassword.errors?.['server']).toBe(true);
    const root = getRoot(realFixture);
    expect(root.querySelector('#reset-code-server-error')?.textContent?.trim()).toBe(
      'Submitted data is invalid.',
    );
    expect(root.querySelector('#reset-password-server-error')?.textContent?.trim()).toBe(
      'New password is too short.',
    );
    expect(root.querySelector('#reset-code')?.getAttribute('aria-describedby')).toBe(
      'reset-code-server-error',
    );
    expect(root.outerHTML).not.toMatch(
      /mapped-resend-trace|raw-resend-message|Auth\.PasswordResetCode\.Expired/,
    );
    expect(realMessageService.add).not.toHaveBeenCalled();
  });

  it('confirm 400 -> resend 400 unmapped uses one safe toast with metadata kept internal and disabled submit button', async () => {
    realComponent['form'].controls.code.setValue('123456');
    realComponent['form'].controls.newPassword.setValue('Password123!');
    realComponent['form'].controls.confirmPassword.setValue('Password123!');
    realFixture.detectChanges();

    const pConfirm = realComponent.onSubmit();
    realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`).flush(
      {
        title: 'Bad Request',
        status: 400,
        validationErrors: [{ field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await pConfirm;
    realFixture.detectChanges();

    const pResend = realComponent.onResend();
    realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/request`).flush(
      {
        title: 'Bad Request',
        status: 400,
        traceId: 'unmapped-resend-trace-r17',
        validationErrors: [{ field: 'Email', code: 'User.Email.NotFound' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await pResend;
    realFixture.detectChanges();

    expect(realComponent['rawCodeError']()?.code).toBe('Auth.PasswordResetCode.InvalidFormat');
    expect(realComponent['rawFormError']()).not.toBeNull();

    // TraceId assertion is unconditional
    expect(realComponent['rawFormError']()).toEqual(
      expect.objectContaining({
        status: 400,
        traceId: 'unmapped-resend-trace-r17',
      }),
    );

    expect(
      realFixture.nativeElement.querySelector('main > p-message[severity="error"]'),
    ).toBeNull();
    expect(realMessageService.add).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ severity: 'error' }),
    );
    expect(JSON.stringify(vi.mocked(realMessageService.add).mock.calls)).not.toContain(
      'unmapped-resend-trace-r17',
    );

    expect(realComponent['form'].invalid).toBe(true);
    expect(realComponent['isSubmitDisabled']()).toBe(true);
  });

  it('confirm 400 -> resend 202 resets 3 secrets, marks pristine/untouched, clears errors, and sets canonical notice', async () => {
    realComponent['form'].controls.code.setValue('123456');
    realComponent['form'].controls.newPassword.setValue('Password123!');
    realComponent['form'].controls.confirmPassword.setValue('Password123!');
    realFixture.detectChanges();

    const pConfirm = realComponent.onSubmit();
    realHttpTesting.expectOne(`${apiBase}/api/auth/password-reset/confirm`).flush(
      {
        title: 'Bad Request',
        status: 400,
        validationErrors: [{ field: 'Code', code: 'Auth.PasswordResetCode.InvalidFormat' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await pConfirm;
    realFixture.detectChanges();

    const pResend = realComponent.onResend();
    realHttpTesting
      .expectOne(`${apiBase}/api/auth/password-reset/request`)
      .flush({}, { status: 202, statusText: 'Accepted' });
    await pResend;
    realFixture.detectChanges();

    expect(realComponent['form'].controls.code.value).toBe('');
    expect(realComponent['form'].controls.newPassword.value).toBe('');
    expect(realComponent['form'].controls.confirmPassword.value).toBe('');
    expect(realComponent['form'].pristine).toBe(true);
    expect(realComponent['form'].untouched).toBe(true);
    expect(realComponent['rawCodeError']()).toBeNull();
    expect(realComponent['rawNewPasswordError']()).toBeNull();
    expect(realComponent['rawFormError']()).toBeNull();
    expect(realComponent['infoNotice']()).toBe(
      'If an account exists for this email, a reset code will be sent.',
    );
  });

  it('stale resend response discards update without mutating form', async () => {
    realComponent['form'].controls.code.setValue('123456');
    realComponent['form'].controls.newPassword.setValue('Password123!');
    realComponent['form'].controls.confirmPassword.setValue('Password123!');
    realComponent['infoNotice'].set(null);
    realFixture.detectChanges();

    const pResend = realComponent.onResend();
    // Invalidate context before flush
    realService.invalidateContext();

    realHttpTesting
      .expectOne(`${apiBase}/api/auth/password-reset/request`)
      .flush({}, { status: 202, statusText: 'Accepted' });
    await pResend;
    realFixture.detectChanges();

    // Form values are NOT wiped because response was stale!
    expect(realComponent['form'].controls.code.value).toBe('123456');
    expect(realComponent['infoNotice']()).toBeNull();
  });

  it('Q5 uncertainty via real confirm 500 uncertainty boundary: locks Q5, resend 500 keeps Q5 locked and preserves newly entered inputs, resend 202 unlocks Q5 and clears secrets', async () => {
    realComponent['form'].controls.code.setValue('123456');
    realComponent['form'].controls.newPassword.setValue('Password123!');
    realComponent['form'].controls.confirmPassword.setValue('Password123!');
    realFixture.detectChanges();

    // 1. Submit confirm which receives 500 Internal Server Error
    const pConfirm = realComponent.onSubmit();
    realHttpTesting
      .expectOne(`${apiBase}/api/auth/password-reset/confirm`)
      .flush(
        { title: 'Internal Server Error', status: 500 },
        { status: 500, statusText: 'Server Error' },
      );
    await pConfirm;
    realFixture.detectChanges();

    // Q5 true latch is engaged via real uncertainty!
    expect(realService.requiresNewCode()).toBe(true);
    expect(realComponent['isSubmitDisabled']()).toBe(true);
    expect(realFixture.nativeElement.querySelector('p-message[severity="warn"]')).not.toBeNull();
    // On confirm 500, old secrets were reset
    expect(realComponent['form'].controls.code.value).toBe('');
    expect(realComponent['form'].controls.newPassword.value).toBe('');

    // 2. User re-enters all 3 non-empty controls/native inputs
    realComponent['form'].controls.code.setValue('654321');
    realComponent['form'].controls.newPassword.setValue('FreshNewPass123!');
    realComponent['form'].controls.confirmPassword.setValue('FreshNewPass123!');
    realFixture.detectChanges();

    expect(realComponent['form'].controls.code.value).toBe('654321');
    expect(realComponent['form'].controls.newPassword.value).toBe('FreshNewPass123!');
    expect(realComponent['form'].controls.confirmPassword.value).toBe('FreshNewPass123!');

    // 3. Failed resend (500) keeps Q5 locked AND preserves newly entered inputs!
    const pResend500 = realComponent.onResend();
    expect(realService.isPendingMutation()).toBe(true);
    expect(realComponent['isSubmitDisabled']()).toBe(true);
    expect(realComponent['isResendDisabled']()).toBe(true);
    realFixture.detectChanges();
    const submitBtnPendingQ5 =
      getRoot(realFixture).querySelector<HTMLButtonElement>('button[type="submit"]');
    const resendBtnPendingQ5 =
      getRoot(realFixture).querySelector<HTMLButtonElement>('#reset-resend-btn');
    expect(submitBtnPendingQ5).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtnPendingQ5?.disabled).toBe(true);
    expect(resendBtnPendingQ5).toBeInstanceOf(HTMLButtonElement);
    expect(resendBtnPendingQ5?.disabled).toBe(true);

    realHttpTesting
      .expectOne(`${apiBase}/api/auth/password-reset/request`)
      .flush(
        { title: 'Internal Server Error', status: 500 },
        { status: 500, statusText: 'Server Error' },
      );
    await pResend500;
    realFixture.detectChanges();

    expect(realService.requiresNewCode()).toBe(true);
    expect(realComponent['isSubmitDisabled']()).toBe(true);
    expect(realFixture.nativeElement.querySelector('p-message[severity="warn"]')).not.toBeNull();

    // PROVE: newly entered inputs are preserved and NOT wiped by failed resend!
    expect(realComponent['form'].controls.code.value).toBe('654321');
    expect(realComponent['form'].controls.newPassword.value).toBe('FreshNewPass123!');
    expect(realComponent['form'].controls.confirmPassword.value).toBe('FreshNewPass123!');

    // 4. Successful resend (202) unlocks Q5, clears secrets, and marks pristine
    const pResend202 = realComponent.onResend();
    realHttpTesting
      .expectOne(`${apiBase}/api/auth/password-reset/request`)
      .flush({}, { status: 202, statusText: 'Accepted' });
    await pResend202;
    realFixture.detectChanges();

    expect(realService.requiresNewCode()).toBe(false);
    expect(realComponent['form'].controls.code.value).toBe('');
    expect(realComponent['form'].controls.newPassword.value).toBe('');
    expect(realComponent['form'].controls.confirmPassword.value).toBe('');
    expect(realComponent['form'].pristine).toBe(true);
    expect(realComponent['form'].untouched).toBe(true);
    expect(realFixture.nativeElement.querySelector('p-message[severity="warn"]')).toBeNull();
    expect(realComponent['infoNotice']()).toBe(
      'If an account exists for this email, a reset code will be sent.',
    );
  });
});
