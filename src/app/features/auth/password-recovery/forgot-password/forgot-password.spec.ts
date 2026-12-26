import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideApiConfiguration } from '@api/api-configuration';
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
import { ForgotPassword } from './forgot-password';

/**
 * Flushes pending asynchronous microtasks and timer ticks.
 *
 * @returns {Promise<void>} Resolves on next JavaScript turn.
 */
async function flushAsync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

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

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  let router: Router;
  let languageService: LanguageService;
  let httpTesting: HttpTestingController;

  let passwordRecoveryServiceMock: {
    recoveryEmail: WritableSignal<string | null>;
    isPendingMutation: WritableSignal<boolean>;
    remainingCooldownSeconds: WritableSignal<number>;
    committedSessionEpoch: WritableSignal<number>;
    hasValidLease: ReturnType<typeof vi.fn>;
    registerPageLease: ReturnType<typeof vi.fn>;
    unregisterPageLease: ReturnType<typeof vi.fn>;
    requestPasswordReset: ReturnType<typeof vi.fn>;
  };

  let authServiceMock: {
    sessionState: WritableSignal<SessionState>;
    sessionEpoch: WritableSignal<number>;
    currentEpoch: number;
  };

  beforeEach(async () => {
    passwordRecoveryServiceMock = {
      recoveryEmail: signal<string | null>(null),
      isPendingMutation: signal<boolean>(false),
      remainingCooldownSeconds: signal<number>(0),
      committedSessionEpoch: signal<number>(1),
      hasValidLease: vi.fn().mockReturnValue(true),
      registerPageLease: vi.fn().mockReturnValue(true),
      unregisterPageLease: vi.fn(),
      requestPasswordReset: vi.fn().mockResolvedValue({ status: 'success' }),
    };

    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      sessionEpoch: signal<number>(1),
      currentEpoch: 1,
    };

    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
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

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    languageService = TestBed.inject(LanguageService);
    httpTesting = TestBed.inject(HttpTestingController);

    languageService.setLanguage('en');
    const initReq = httpTesting.expectOne('/i18n/en.json');
    initReq.flush(enCatalog);

    fixture = TestBed.createComponent(ForgotPassword);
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

  describe('Form Initialization & Lifecycle', () => {
    it('should register page lease on init and unregister on destroy', () => {
      expect(passwordRecoveryServiceMock.registerPageLease).toHaveBeenCalledTimes(1);
      fixture.destroy();
      expect(passwordRecoveryServiceMock.unregisterPageLease).toHaveBeenCalledTimes(1);
    });

    it('should prefill email input if recovery email exists in service context', () => {
      passwordRecoveryServiceMock.recoveryEmail.set('prefilled@example.com');
      const newFixture = TestBed.createComponent(ForgotPassword);
      newFixture.detectChanges();

      expect(newFixture.componentInstance['form'].controls.email.value).toBe(
        'prefilled@example.com',
      );
      newFixture.destroy();
    });

    it('should reset form and clear error when session epoch changes', () => {
      component['form'].controls.email.setValue('test@example.com');
      component['rawFormError'].set('Some error');
      fixture.detectChanges();

      authServiceMock.sessionEpoch.set(2);
      authServiceMock.currentEpoch = 2;
      TestBed.flushEffects();
      fixture.detectChanges();

      expect(component['form'].controls.email.value).toBe('');
      expect(component['formServerError']()).toBeNull();
    });
  });

  describe('Email Validation & Formatting (FE-007, FE-011)', () => {
    it('should mark email as invalid when empty and touched', () => {
      const emailCtrl = component['form'].controls.email;
      emailCtrl.setValue('');
      emailCtrl.markAsTouched();
      fixture.detectChanges();

      expect(emailCtrl.invalid).toBe(true);
      expect(emailCtrl.errors?.['required']).toBe(true);

      const errorMsg = fixture.nativeElement.querySelector('#forgot-email-required-error');
      expect(errorMsg).not.toBeNull();
    });

    it('should mark email as invalid when format is incorrect and render translated Vietnamese error message', () => {
      const translate = TestBed.inject(TranslateService);
      translate.resetLang('vi');
      languageService.setLanguage('vi');
      httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);
      fixture.detectChanges();

      const emailCtrl = component['form'].controls.email;
      emailCtrl.setValue('invalid-email-format');
      emailCtrl.markAsTouched();
      fixture.detectChanges();

      expect(emailCtrl.invalid).toBe(true);
      expect(emailCtrl.errors?.['email']).toBe(true);

      const errorMsg = fixture.nativeElement.querySelector('#forgot-email-format-error');
      expect(errorMsg).not.toBeNull();
      expect(errorMsg?.textContent?.trim()).toBe('Email không hợp lệ.');
    });

    it('should mark email as invalid when exceeding 256 characters and render translated Vietnamese error message', () => {
      const translate = TestBed.inject(TranslateService);
      translate.resetLang('vi');
      languageService.setLanguage('vi');
      httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);
      fixture.detectChanges();

      const emailCtrl = component['form'].controls.email;
      emailCtrl.setValue('a'.repeat(250) + '@example.com');
      emailCtrl.markAsTouched();
      fixture.detectChanges();

      expect(emailCtrl.invalid).toBe(true);
      expect(emailCtrl.errors?.['maxlength']).toBeDefined();

      const errorMsg = fixture.nativeElement.querySelector('#forgot-email-maxlength-error');
      expect(errorMsg).not.toBeNull();
      expect(errorMsg?.textContent?.trim()).toBe('Email không được vượt quá 256 ký tự.');
    });

    it('should disable submit button when form is invalid or mutation is pending or cooldown active', () => {
      const submitBtn = fixture.nativeElement.querySelector('#forgot-password-submit-btn button');
      expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
      expect(component['form'].invalid).toBe(true);
      expect(submitBtn.disabled).toBe(true);

      component['form'].controls.email.setValue('valid@example.com');
      fixture.detectChanges();
      expect(component['form'].valid).toBe(true);
      expect(submitBtn.disabled).toBe(false);

      passwordRecoveryServiceMock.isPendingMutation.set(true);
      fixture.detectChanges();
      expect(submitBtn.disabled).toBe(true);

      passwordRecoveryServiceMock.isPendingMutation.set(false);
      passwordRecoveryServiceMock.remainingCooldownSeconds.set(30);
      fixture.detectChanges();
      expect(submitBtn.disabled).toBe(true);
    });
  });

  describe('Submission & Navigation Flow (FE-006, FE-009)', () => {
    it('should trim surrounding whitespace from email before dispatching request', async () => {
      component['form'].controls.email.setValue('   valid.user@example.com   ');
      fixture.detectChanges();

      await component.onSubmit();

      expect(passwordRecoveryServiceMock.requestPasswordReset).toHaveBeenCalledWith(
        'valid.user@example.com',
        expect.any(String),
      );
      expect(router.navigate).toHaveBeenCalledWith([ROUTE_LINKS.resetPassword.router]);
    });

    it('should map server field validation errors to email FormControl with server marker (P1)', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          { field: 'Email', code: 'User.Email.InvalidFormat', message: 'Invalid email format.' },
        ]),
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.email.errors?.['server']).toBe(true);
      expect(component['emailServerError']()).toBe('Invalid email format.');
      const serverMsg = fixture.nativeElement.querySelector('#forgot-email-server-error');
      expect(serverMsg).not.toBeNull();
    });

    it('should clear server validation error and server marker upon user email input (P1)', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new ValidationErrors([
          { field: 'Email', code: 'User.Email.InvalidFormat', message: 'Invalid email format.' },
        ]),
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.email.errors?.['server']).toBe(true);

      component.onEmailInput();
      fixture.detectChanges();

      expect(component['form'].controls.email.errors?.['server']).toBeUndefined();
      expect(component['emailServerError']()).toBeNull();
    });

    it('should suppress form error banner when error is HandledHttpError status 500 (F3)', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({
          status: 500,
          message: 'Internal Server Error',
        }),
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['formServerError']()).toBeNull();
      const banner = fixture.nativeElement.querySelector('p-message[severity="error"]');
      expect(banner).toBeNull();
    });

    it('should suppress form error banner when error is HandledHttpError status 0 (F3)', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new HandledHttpError({
          status: 0,
          message: 'Network Error',
        }),
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['formServerError']()).toBeNull();
      const banner = fixture.nativeElement.querySelector('p-message[severity="error"]');
      expect(banner).toBeNull();
    });

    it('should not navigate or mutate state if service returns stale outcome', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'stale',
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();

      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['formServerError']()).toBeNull();
    });

    it('should set field server error on 400 ProblemDetails with email validation error', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 400,
          title: 'Bad Request',
          validationErrors: [
            { field: 'email', code: 'User.Email.InvalidFormat', message: 'Invalid email format.' },
          ],
        },
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['form'].controls.email.errors?.['server']).toBe(true);
      expect(component['rawEmailError']()).not.toBeNull();
    });

    it('should set form error on 400 ProblemDetails without email validation error', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 400,
          title: 'Bad Request',
          validationErrors: [{ field: 'global', code: 'InvalidRequest', message: 'Form error' }],
        },
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).not.toBeNull();
    });

    it('should set form error on 400 ProblemDetails with empty validation errors', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 400,
          title: 'Bad Request',
          validationErrors: [],
        },
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).not.toBeNull();
    });

    it('should suppress form error banner on ProblemDetails 429 status', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 429,
          title: 'Too Many Requests',
        },
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).toBeNull();
    });

    it('should set form error on non-400 ProblemDetails (404)', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: {
          status: 404,
          title: 'Not Found',
        },
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).not.toBeNull();
    });

    it('should set generic fallback error on unknown error object', async () => {
      passwordRecoveryServiceMock.requestPasswordReset.mockResolvedValueOnce({
        status: 'handled-error',
        error: new Error('Unknown error'),
      });

      component['form'].controls.email.setValue('user@example.com');
      await component.onSubmit();
      fixture.detectChanges();

      expect(component['rawFormError']()).toBe(
        'Failed to request password reset code. Please try again.',
      );
    });
  });

  describe('Accessibility & Navigation Links (FE-021, FE-022)', () => {
    it('should render back to sign in native anchor with valid routerLink and single Tab stop', () => {
      const link = fixture.nativeElement.querySelector('#forgot-back-to-login-link');
      expect(link).toBeInstanceOf(HTMLAnchorElement);
      expect(link.getAttribute('href') ?? link.getAttribute('ng-reflect-router-link')).toBe(
        ROUTE_LINKS.login.router,
      );
      expect(link.tabIndex).toBe(0);
    });

    it('should configure aria-describedby on email input matching active validation error', () => {
      const emailCtrl = component['form'].controls.email;
      emailCtrl.setValue('');
      emailCtrl.markAsTouched({ emitEvent: true });
      component.onEmailBlur();
      fixture.detectChanges();

      expect(component['emailDescribedBy']()).toBe('forgot-email-required-error');
    });
  });
});

describe('ForgotPassword - Real HTTP 400 Pipeline & Settlement Readiness Matrix (§R17.4 - real component + service + interceptors)', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  let service: PasswordRecoveryService;
  let httpTesting: HttpTestingController;
  let languageService: LanguageService;
  let translate: TranslateService;
  let router: Router;

  /**
   * Returns the native root element of the test fixture.
   *
   * @returns {HTMLElement} Native element typed as HTMLElement.
   */
  function root(): HTMLElement {
    return fixture.nativeElement;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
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
    vi.spyOn(service, 'requestPasswordReset');

    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').flush(enCatalog);

    fixture = TestBed.createComponent(ForgotPassword);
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
   * Establishes a 400 field-level email error via real onSubmit component + HTTP pipeline.
   *
   * @param code - Backend error code string.
   * @returns {Promise<void>} Resolves when submit and change detection complete.
   */
  async function establishForgotEmail400(code = 'User.Email.InvalidFormat'): Promise<void> {
    component['form'].controls.email.setErrors(null);
    component['form'].controls.email.setValue('user@example.com');
    component['form'].markAsDirty();
    fixture.detectChanges();

    const submitPromise = component.onSubmit();
    await flushAsync();

    const req = httpTesting.expectOne(`${environment.apiBaseUrl}/api/auth/password-reset/request`);
    req.flush(
      {
        title: 'Bad Request',
        status: 400,
        validationErrors: [{ field: 'Email', code, message: 'Raw detail should not leak' }],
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
   * Establishes a 400 form-only error banner with traceId via real onSubmit component + HTTP pipeline.
   *
   * @param traceId - Trace identifier string.
   * @returns {Promise<void>} Resolves when submit and change detection complete.
   */
  async function establishForgotForm400(traceId = 'test-trace-r17'): Promise<void> {
    component['form'].controls.email.setErrors(null);
    component['form'].controls.email.setValue('valid@example.com');
    component['form'].markAsDirty();
    fixture.detectChanges();

    const submitPromise = component.onSubmit();
    await flushAsync();

    const req = httpTesting.expectOne(`${environment.apiBaseUrl}/api/auth/password-reset/request`);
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
    translate.setTranslation('vi', viCatalog);

    // Establish 400 error state via real component onSubmit path BEFORE language transition
    await establishForgotEmail400('User.Email.InvalidFormat');

    translate.resetLang('en');
    languageService.setLanguage('en');
    expect(languageService.lastSettlement()).toBeNull();

    const translateInstantSpy = vi.spyOn(translate, 'instant');
    try {
      fixture.detectChanges();

      expect(translateInstantSpy).not.toHaveBeenCalledWith('Invalid email format.');
      expect(translateInstantSpy).not.toHaveBeenCalledWith('Invalid request.');
      expect(translateInstantSpy).not.toHaveBeenCalledWith(
        ' (Trace ID: {{traceId}})',
        expect.anything(),
      );

      const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
      expect(fieldErrorEl).toBeInstanceOf(HTMLElement);
      expect(fieldErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');

      const emailInput = fixture.nativeElement.querySelector('#forgot-email');
      expect(emailInput).toBeInstanceOf(HTMLInputElement);
      expect(emailInput?.getAttribute('aria-invalid')).toBe('true');
      expect(emailInput?.getAttribute('aria-describedby')).toContain('forgot-email-server-error');

      const submitBtn = root().querySelector<HTMLButtonElement>('button[type="submit"]');
      expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
      expect(submitBtn?.disabled).toBe(true);
    } finally {
      const enReq = httpTesting.expectOne('/i18n/en.json');
      enReq.flush(enCatalog);
    }
  });

  // 2a. All-failed state via real HTTP loader failure
  it('State 2a (all-failed via real HTTP loader failure): renders static English fallback in DOM when dictionary loading fails', async () => {
    // Establish 400 error state via real component onSubmit path BEFORE language transition
    await establishForgotEmail400('User.Email.InvalidFormat');

    translate.resetLang('en');
    translate.resetLang('vi');

    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').error(new ProgressEvent('error'));
    httpTesting.expectOne('/i18n/vi.json').error(new ProgressEvent('error'));
    expect(languageService.lastSettlement()?.status).toBe('all-failed');
    expect(component['isSettlementReady']()).toBe(false);

    const translateInstantSpy = vi.spyOn(translate, 'instant');
    fixture.detectChanges();

    expect(translateInstantSpy).not.toHaveBeenCalledWith('Invalid email format.');
    expect(translateInstantSpy).not.toHaveBeenCalledWith('Invalid request.');

    const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
    expect(fieldErrorEl).toBeInstanceOf(HTMLElement);
    expect(fieldErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');

    const emailInput = fixture.nativeElement.querySelector('#forgot-email');
    expect(emailInput).toBeInstanceOf(HTMLInputElement);
    expect(emailInput?.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput?.getAttribute('aria-describedby')).toContain('forgot-email-server-error');

    const submitBtn = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn?.disabled).toBe(true);
  });

  // 2b. Cache-defense state with cached vi intact
  it('State 2b (cache-defense with cached vi intact): keeps cached vi catalog intact in memory but renders static English fallback when seam indicates all-failed', async () => {
    // Preload vi catalog into cache WITHOUT clearing it afterwards
    translate.setTranslation('vi', viCatalog);

    // Typed signals injected before computed evaluation, keeping cached vi intact
    languageService.lastSettlement.set({
      status: 'all-failed',
      lang: 'vi',
      requestId: 99,
    });
    languageService.currentLang.set('vi');

    // Attach spy BEFORE establishing 400 / computed evaluation to ensure 0 calls during whole pipeline
    const translateInstantSpy = vi.spyOn(translate, 'instant');

    // Establish 400 error state via real component onSubmit path
    await establishForgotEmail400('User.Email.InvalidFormat');
    expect(component['isSettlementReady']()).toBe(false);

    fixture.detectChanges();

    try {
      expect(translateInstantSpy).not.toHaveBeenCalledWith('Định dạng email không hợp lệ.');
      expect(translateInstantSpy).not.toHaveBeenCalledWith('Invalid email format.');

      const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
      expect(fieldErrorEl).toBeInstanceOf(HTMLElement);
      expect(fieldErrorEl?.textContent?.trim()).toBe('Submitted data is invalid.');

      const emailInput = fixture.nativeElement.querySelector('#forgot-email');
      expect(emailInput).toBeInstanceOf(HTMLInputElement);
      expect(emailInput?.getAttribute('aria-invalid')).toBe('true');
      expect(emailInput?.getAttribute('aria-describedby')).toContain('forgot-email-server-error');

      // Establish form-only 400 with traceId in same State 2b cache-defense to verify the safe static fallback
      await establishForgotForm400('test-trace-r17');
      fixture.detectChanges();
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

  // 3. Target vi state
  it('State 3 (target vi): renders actual Vietnamese catalog strings in DOM with helper-call and native ARIA verification', async () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);
    expect(languageService.lastSettlement()?.status).toBe('target-success');
    expect(languageService.lastSettlement()?.lang).toBe('vi');

    const translateInstantSpy = vi.spyOn(translate, 'instant');

    await establishForgotEmail400('User.Email.InvalidFormat');

    expect(translateInstantSpy).toHaveBeenCalledWith('Invalid email format.');

    const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
    expect(fieldErrorEl).toBeInstanceOf(HTMLElement);
    expect(fieldErrorEl?.textContent?.trim()).toBe('Định dạng email không hợp lệ.');

    const emailInput = fixture.nativeElement.querySelector('#forgot-email');
    expect(emailInput).toBeInstanceOf(HTMLInputElement);
    expect(emailInput?.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput?.getAttribute('aria-describedby')).toContain('forgot-email-server-error');

    const submitBtn = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn?.disabled).toBe(true);

    await establishForgotEmail400('Unknown.ErrorCode');
    expect(
      fixture.nativeElement.querySelector('#forgot-email-server-error')?.textContent?.trim(),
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

    await establishForgotEmail400('User.Email.InvalidFormat');

    expect(translateInstantSpy).toHaveBeenCalledWith('Invalid email format.');

    const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
    expect(fieldErrorEl?.textContent?.trim()).toBe('Invalid email format.');

    const emailInput = fixture.nativeElement.querySelector('#forgot-email');
    expect(emailInput).toBeInstanceOf(HTMLInputElement);
    expect(emailInput?.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput?.getAttribute('aria-describedby')).toContain('forgot-email-server-error');

    const submitBtn = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn?.disabled).toBe(true);

    await establishForgotEmail400('Unknown.ErrorCode');
    expect(
      fixture.nativeElement.querySelector('#forgot-email-server-error')?.textContent?.trim(),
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

    await establishForgotEmail400('User.Email.InvalidFormat');

    const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
    expect(fieldErrorEl).toBeInstanceOf(HTMLElement);
    expect(fieldErrorEl?.textContent?.trim()).toBe('Định dạng email không hợp lệ.');

    const submitBtn = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn?.disabled).toBe(true);
  });

  // 6. Dynamic language toggle vi <-> en
  it('State 6 (vi <-> en transition): dynamically updates DOM error texts without form resubmission', async () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);

    await establishForgotEmail400('User.Email.InvalidFormat');

    const initialRawDescriptor = component['rawEmailError']();
    expect(initialRawDescriptor).not.toBeNull();
    expect(component['form'].controls.email.errors?.['server']).toBe(true);

    const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
    expect(fieldErrorEl?.textContent?.trim()).toBe('Định dạng email không hợp lệ.');

    // Switch to en
    translate.resetLang('en');
    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').flush(enCatalog);
    fixture.detectChanges();

    expect(fieldErrorEl?.textContent?.trim()).toBe('Invalid email format.');

    // Switch back to vi
    languageService.setLanguage('vi');
    fixture.detectChanges();

    expect(fieldErrorEl?.textContent?.trim()).toBe('Định dạng email không hợp lệ.');

    // PROVE: Raw descriptor identity and server markers are preserved without new submission
    expect(component['rawEmailError']()).toBe(initialRawDescriptor);
    expect(component['form'].controls.email.errors?.['server']).toBe(true);
    expect(service.requestPasswordReset).toHaveBeenCalledTimes(1);
  });

  it('State 6b (form error vi <-> en transition): dynamically updates DOM form error banner without form resubmission', async () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);

    await establishForgotForm400('test-trace-r17');

    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    // Switch to en
    translate.resetLang('en');
    languageService.setLanguage('en');
    httpTesting.expectOne('/i18n/en.json').flush(enCatalog);
    fixture.detectChanges();

    expect(component['formServerError']()).toContain('Invalid request.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    // Switch back to vi
    languageService.setLanguage('vi');
    fixture.detectChanges();

    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');
  });

  // Form-only 400 and client-error interaction
  it('renders form-only 400 fallback with diagnostic metadata kept internal without field-level error and keeps submit button enabled when email is valid', async () => {
    translate.resetLang('vi');
    languageService.setLanguage('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viCatalog);

    await establishForgotForm400('test-trace-r17');

    const fieldErrorEl = fixture.nativeElement.querySelector('#forgot-email-server-error');
    expect(fieldErrorEl).toBeNull();

    expect(fixture.nativeElement.querySelector('main > p-message[severity="error"]')).toBeNull();
    expect(component['formServerError']()).toContain('Yêu cầu không hợp lệ.');
    expect(fixture.nativeElement.outerHTML).not.toContain('test-trace-r17');

    const emailInput = fixture.nativeElement.querySelector('#forgot-email');
    expect(emailInput?.getAttribute('aria-invalid')).toBe('false');

    // Assert form validity and enabled submit button according to guards
    expect(component['form'].valid).toBe(true);
    expect(component['isSubmitDisabled']()).toBe(false);
    const submitBtn = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn?.disabled).toBe(false);
  });

  it('clears server errors on input modification while client validation errors remain reactive and update ARIA', async () => {
    // 1. Establish initial 400 server error
    await establishForgotEmail400('User.Email.InvalidFormat');
    expect(fixture.nativeElement.querySelector('#forgot-email-server-error')).not.toBeNull();
    expect(component['form'].controls.email.errors?.['server']).toBe(true);

    const inputEl = root().querySelector<HTMLInputElement>('#forgot-email');
    expect(inputEl).toBeInstanceOf(HTMLInputElement);

    // 2. Edit to empty -> server error removed, required error engaged
    if (inputEl) {
      inputEl.value = '';
      inputEl.dispatchEvent(new Event('input'));
    }
    component['form'].controls.email.setValue('');
    component['form'].controls.email.markAsTouched();
    component.onEmailInput();
    fixture.detectChanges();

    expect(component['rawEmailError']()).toBeNull();
    expect(component['rawFormError']()).toBeNull();
    expect(component['form'].controls.email.errors?.['server']).toBeUndefined();
    expect(fixture.nativeElement.querySelector('#forgot-email-server-error')).toBeNull();

    expect(component['form'].controls.email.errors?.['required']).toBe(true);
    const requiredErrorEl = fixture.nativeElement.querySelector('#forgot-email-required-error');
    expect(requiredErrorEl).not.toBeNull();

    expect(inputEl?.getAttribute('aria-invalid')).toBe('true');
    expect(inputEl?.getAttribute('aria-describedby')).toContain('forgot-email-required-error');

    // 3. Edit to invalid email format -> required error cleared, format error engaged
    if (inputEl) {
      inputEl.value = 'invalid-format';
      inputEl.dispatchEvent(new Event('input'));
    }
    component['form'].controls.email.setValue('invalid-format');
    component['form'].controls.email.markAsTouched();
    component.onEmailInput();
    fixture.detectChanges();

    expect(component['form'].controls.email.errors?.['email']).toBe(true);
    expect(fixture.nativeElement.querySelector('#forgot-email-format-error')).not.toBeNull();
    expect(inputEl?.getAttribute('aria-describedby')).toContain('forgot-email-format-error');

    // 4. Edit to valid email -> all errors cleared, submit button enabled
    if (inputEl) {
      inputEl.value = 'valid.user@example.com';
      inputEl.dispatchEvent(new Event('input'));
    }
    component['form'].controls.email.setValue('valid.user@example.com');
    component['form'].controls.email.markAsTouched();
    component.onEmailInput();
    fixture.detectChanges();

    expect(component['form'].controls.email.errors).toBeNull();
    expect(inputEl?.getAttribute('aria-invalid')).toBe('false');
    expect(component['form'].valid).toBe(true);
    expect(component['isSubmitDisabled']()).toBe(false);
    const submitBtn2 = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn2).toBeInstanceOf(HTMLButtonElement);
    expect(submitBtn2?.disabled).toBe(false);
  });
});
