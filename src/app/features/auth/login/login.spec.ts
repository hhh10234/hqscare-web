import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { AttemptCancelledError, SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import {
  createSafeProblemFallback,
  extractProblemDetails,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { SuccessNoticeTicket } from '../password-recovery/models/password-recovery.model';
import { PasswordRecoveryService } from '../password-recovery/services/password-recovery.service';
import { Login } from './login';

describe('Login', () => {
  let sessionStateSignal: WritableSignal<SessionState>;
  let authServiceMock: {
    login: ReturnType<typeof vi.fn>;
    sessionState: ReturnType<typeof sessionStateSignal.asReadonly>;
    currentEpoch: number;
  };
  let passwordRecoveryServiceMock: {
    consumeSuccessNotice: ReturnType<typeof vi.fn>;
  };
  let messageService: MessageService;
  let router: Router;
  let httpTesting: HttpTestingController;

  const mockTranslations = {
    'Sign In': 'Đăng nhập',
    'Enter your credentials to continue': 'Nhập thông tin tài khoản để tiếp tục',
    'Username or email': 'Tên đăng nhập hoặc email',
    Password: 'Mật khẩu',
    'Signing in...': 'Đang đăng nhập...',
    'Retry in {{seconds}}s': 'Thử lại sau {{seconds}} giây',
    'Username or email is required.': 'Vui lòng nhập tên đăng nhập hoặc email.',
    'Password is required.': 'Vui lòng nhập mật khẩu',
    'Username or password is incorrect.': 'Tên đăng nhập hoặc mật khẩu không chính xác',
    'Your account has been locked. Please contact administrator.':
      'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.',
    'Account is temporarily locked due to multiple failed login attempts. Please try again later.':
      'Tài khoản bị khóa tạm thời do nhập sai nhiều lần. Vui lòng thử lại sau.',
    'An unexpected error occurred.': 'Đã xảy ra lỗi không xác định.',
    'Trace ID': 'Mã vết',
    ' (Trace ID: {{traceId}})': ' (Mã vết: {{traceId}})',
    'Submitted data is invalid.': 'Dữ liệu đầu vào không hợp lệ',
    'System is busy due to too many requests. Please try again later.':
      'Hệ thống đang bận. Vui lòng thử lại sau.',
    'Please try again in {{seconds}} seconds.': 'Vui lòng thử lại sau {{seconds}} giây.',
    'Invalid request.': 'Dữ liệu đầu vào không hợp lệ',
    'Password Reset Successful': 'Đặt lại mật khẩu thành công',
    'Your password has been reset successfully. Prior sessions have been revoked. Please sign in with your username and new password.':
      'Mật khẩu của bạn đã được đặt lại thành công. Các phiên đăng nhập trước đó đã bị thu hồi. Vui lòng đăng nhập bằng tên người dùng và mật khẩu mới.',
    'Forgot password?': 'Quên mật khẩu?',
  };

  beforeEach(async () => {
    sessionStateSignal = signal<SessionState>('anonymous');
    authServiceMock = {
      login: vi.fn(),
      sessionState: sessionStateSignal.asReadonly(),
      currentEpoch: 1,
    };

    passwordRecoveryServiceMock = {
      consumeSuccessNotice: vi.fn().mockReturnValue(null),
    };

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'auth/login', component: Login }]),
        LanguageService,
        MessageService,
        { provide: AuthService, useValue: authServiceMock },
        { provide: PasswordRecoveryService, useValue: passwordRecoveryServiceMock },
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
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    messageService = TestBed.inject(MessageService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  async function createAndInitComponent(): Promise<
    ReturnType<typeof TestBed.createComponent<Login>>
  > {
    TestBed.inject(LanguageService).init();
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('should initialize login form with empty identifier and password', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    expect(component['loginForm'].controls.identifier.value).toBe('');
    expect(component['loginForm'].controls.password.value).toBe('');
    expect(component['loginForm'].valid).toBe(false);
  });

  it('should validate required fields on client', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const form = component['loginForm'];

    expect(form.controls.identifier.hasError('required')).toBe(true);
    expect(form.controls.password.hasError('required')).toBe(true);

    form.controls.identifier.setValue('validuser');
    expect(form.controls.identifier.valid).toBe(true);

    form.controls.password.setValue('SecurePass123!');
    expect(form.controls.password.valid).toBe(true);
    expect(form.valid).toBe(true);
  });

  it('should mark all controls as touched and not call authService.login if form is invalid on submit', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    await component['onSubmit']();

    expect(component['loginForm'].controls.identifier.touched).toBe(true);
    expect(component['loginForm'].controls.password.touched).toBe(true);
    expect(authServiceMock.login).not.toHaveBeenCalled();
  });

  it('should call authService.login and navigate to /overview when login succeeds without returnUrl', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    authServiceMock.login.mockResolvedValue({ mustChangePassword: false });

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();

    expect(authServiceMock.login).toHaveBeenCalledWith({
      identifier: 'validuser',
      password: 'password123',
    });
    expect(navigateSpy).toHaveBeenCalledWith('/overview');
    expect(component['isSubmitting']()).toBe(false);
    expect(component['errorMessage']()).toBeNull();
  });

  it('should send a user with a temporary password to the profile page instead of returnUrl', async () => {
    const route = TestBed.inject(ActivatedRoute);
    route.snapshot.queryParams = { returnUrl: '/member-management/member-orchards' };
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    authServiceMock.login.mockResolvedValue({ mustChangePassword: true });

    component['loginForm'].controls.identifier.setValue('newowner');
    component['loginForm'].controls.password.setValue('Temp#1234');
    await component['onSubmit']();

    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith('/profile');
    expect(component['isSubmitting']()).toBe(false);
  });

  it.each([
    '/crop-seasons/11111111-1111-4111-8111-111111111111/phi-evidence?type=one&type=two#history',
    '/orchard/crop-seasons/11111111-1111-4111-8111-111111111111/phi-evidence?type=one&type=two#history',
  ])(
    'should forward a safe returnUrl with repeated query values and fragment after login (%s)',
    async (returnUrl) => {
      const route = TestBed.inject(ActivatedRoute);
      route.snapshot.queryParams = { returnUrl };

      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      authServiceMock.login.mockResolvedValue({ mustChangePassword: false });

      component['loginForm'].controls.identifier.setValue('validuser');
      component['loginForm'].controls.password.setValue('password123');

      await component['onSubmit']();

      expect(navigateSpy).toHaveBeenCalledWith(returnUrl);
    },
  );

  it('should sanitize returnUrl to /overview when returnUrl is external or invalid', async () => {
    const route = TestBed.inject(ActivatedRoute);
    route.snapshot.queryParams = { returnUrl: '//evil.com' };

    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    authServiceMock.login.mockResolvedValue({ mustChangePassword: false });

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();

    expect(navigateSpy).toHaveBeenCalledWith('/overview');
  });

  it('should display error message on ProblemDetails User.InvalidCredentials', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue({
      errorCode: 'User.InvalidCredentials',
      detail: 'Invalid identifier or password',
    });

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('wrongpassword');

    await component['onSubmit']();

    expect(component['errorMessage']()).toBe('Tên đăng nhập hoặc mật khẩu không chính xác');
    expect(component['isSubmitting']()).toBe(false);
  });

  it('should not display duplicate form error message for HandledHttpError', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new HandledHttpError({
        status: 403,
        errorCode: 'User.AccountLockedTemporarily',
        problem: {
          detail: 'Account is temporarily locked',
        },
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();

    // Handled globally -> form banner remains null
    expect(component['errorMessage']()).toBeNull();
    expect(component['isSubmitting']()).toBe(false);
  });

  it('should map validation errors to control on ValidationErrors', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new ValidationErrors([{ field: 'identifier', message: 'Tên đăng nhập đã tồn tại' }]),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();

    expect(component['loginForm'].controls.identifier.hasError('server')).toBe(true);
    expect(component['loginForm'].controls.identifier.getError('server')).toBe(
      'Dữ liệu đầu vào không hợp lệ',
    );
    expect(component['validationErrors']()).toEqual([
      { field: 'identifier', message: 'Tên đăng nhập đã tồn tại' },
    ]);
  });

  it('should display unmapped validation errors in form errorMessage on ValidationErrors', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new ValidationErrors([{ field: '', message: 'Dữ liệu đầu vào không hợp lệ' }]),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();

    expect(component['errorMessage']()).toBe('Dữ liệu đầu vào không hợp lệ');
  });

  it('should start rate limit cooldown on HandledHttpError with retryAfter and gate submission', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new HandledHttpError({
        status: 429,
        retryAfter: 30,
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();

    expect(component['errorMessage']()).toBeNull();
    expect(component['cooldownSeconds']()).toBe(30);
    expect(component['isSubmitDisabled']()).toBe(true);

    fixture.detectChanges();
    const submitBtn =
      fixture.nativeElement.querySelector('#login-submit-button button') ??
      fixture.nativeElement.querySelector('#login-submit-button');
    expect(submitBtn.disabled).toBe(true);

    // Calling onSubmit during cooldown should immediately return without calling authService.login
    authServiceMock.login.mockClear();
    await component['onSubmit']();
    expect(authServiceMock.login).not.toHaveBeenCalled();
  });

  it('keeps trace and raw server text out of login DOM for ValidationErrors', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new ValidationErrors([{ field: 'identifier', message: 'Tên đăng nhập đã tồn tại' }], {
        traceId: 'trace-login-val-mapped',
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    fixture.detectChanges();

    expect(fixture.nativeElement.outerHTML).not.toContain('trace-login-val-mapped');
    expect(fixture.nativeElement.querySelector('#login-trace-copy-btn')).toBeNull();
  });

  it('keeps trace and raw server text out of login DOM for ProblemDetails', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue({
      errorCode: 'User.InvalidCredentials',
      traceId: 'trace-login-prob-401',
    });

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('wrongpassword');

    await component['onSubmit']();
    fixture.detectChanges();

    expect(fixture.nativeElement.outerHTML).not.toContain('trace-login-prob-401');
    expect(fixture.nativeElement.querySelector('#login-trace-copy-btn')).toBeNull();
  });

  it('should dynamically re-translate cold login error when delayed dictionary flushes', async () => {
    TestBed.inject(LanguageService).init();
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    const dictionaryReq = httpTesting.expectOne('/i18n/vi.json');

    const component = fixture.componentInstance;
    authServiceMock.login.mockRejectedValue({
      errorCode: 'User.InvalidCredentials',
    });

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('wrongpassword');

    await component['onSubmit']();
    expect(component['errorMessage']()).toBeNull();

    dictionaryReq.flush(mockTranslations);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component['errorMessage']()).toBe('Tên đăng nhập hoặc mật khẩu không chính xác');
  });

  it('should dynamically update error message and validation errors when language changes', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const languageService = TestBed.inject(LanguageService);

    const error400 = new ValidationErrors([
      { field: 'identifier', code: 'User.InvalidCredentials' },
    ]);
    authServiceMock.login.mockRejectedValue(error400);

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    expect(component['identifierServerError']()).toBe(
      'Tên đăng nhập hoặc mật khẩu không chính xác',
    );

    // Switch to English (en.json = {})
    languageService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush({});
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component['identifierServerError']()).toBe('Username or password is incorrect.');
  });

  it('maps an identifier validation error to the identifier field instead of the form banner', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new ValidationErrors([{ field: 'identifier', code: 'User.Identifier.Required' }]),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();

    // The identifier error uses the current dictionary without becoming a form banner.
    expect(component['identifierServerError']()).toBe('Vui lòng nhập tên đăng nhập hoặc email.');
    expect(component['rawError']()).toBeNull();
  });

  it('should invalidate field error descriptors on input valueChanges so language change does not resurrect obsolete server errors', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const languageService = TestBed.inject(LanguageService);

    const error400 = new ValidationErrors([
      { field: 'identifier', code: 'User.InvalidCredentials' },
      { field: 'password', code: 'User.InvalidCredentials' },
    ]);
    authServiceMock.login.mockRejectedValue(error400);

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    expect(component['identifierServerError']()).toBe(
      'Tên đăng nhập hoặc mật khẩu không chính xác',
    );
    expect(component['passwordServerError']()).toBe('Tên đăng nhập hoặc mật khẩu không chính xác');

    // User edits identifier and password
    component['loginForm'].controls.identifier.setValue('new-user');
    component['loginForm'].controls.password.setValue('new-password123');

    expect(component['identifierServerError']()).toBeNull();
    expect(component['passwordServerError']()).toBeNull();

    // Switch to English: old errors MUST NOT be resurrected
    languageService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush({});
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component['identifierServerError']()).toBeNull();
    expect(component['passwordServerError']()).toBeNull();
  });

  it('should suppress side effects and reset isSubmitting when SessionDiscardedError occurs', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const navigateSpy = vi.spyOn(router, 'navigate');

    authServiceMock.login.mockRejectedValue(new SessionDiscardedError('Session epoch mismatch'));

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    fixture.detectChanges();

    expect(component['errorMessage']()).toBeNull();
    expect(component['isSubmitting']()).toBe(false);
    expect(navigateSpy).not.toHaveBeenCalled();
    const banner = fixture.nativeElement.querySelector('#login-error-banner');
    expect(banner).toBeNull();
  });

  it('should treat AttemptCancelledError as an intentional cancellation no-op', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const navigateSpy = vi.spyOn(router, 'navigate');

    authServiceMock.login.mockRejectedValue(new AttemptCancelledError('Submission superseded'));

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    fixture.detectChanges();

    expect(component['errorMessage']()).toBeNull();
    expect(component['isSubmitting']()).toBe(false);
    expect(navigateSpy).not.toHaveBeenCalled();
    const banner = fixture.nativeElement.querySelector('#login-error-banner');
    expect(banner).toBeNull();
  });

  it('should count down cooldown timer to zero and re-enable submission via fake timers', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValueOnce(
      new HandledHttpError({
        status: 429,
        retryAfter: 2,
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    vi.useFakeTimers();
    try {
      await component['onSubmit']();
      expect(component['cooldownSeconds']()).toBe(2);
      expect(component['isSubmitDisabled']()).toBe(true);

      // Tick 1s
      vi.advanceTimersByTime(1000);
      expect(component['cooldownSeconds']()).toBe(1);
      expect(component['isSubmitDisabled']()).toBe(true);

      // Tick 1s -> reaches 0
      vi.advanceTimersByTime(1000);
      expect(component['cooldownSeconds']()).toBe(0);
      expect(component['isSubmitDisabled']()).toBe(false);

      // Now form can be submitted again
      authServiceMock.login.mockResolvedValueOnce({});
      await component['onSubmit']();
      expect(authServiceMock.login).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should block DOM form submit event during active cooldown', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new HandledHttpError({
        status: 429,
        retryAfter: 10,
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    expect(component['cooldownSeconds']()).toBe(10);
    expect(authServiceMock.login).toHaveBeenCalledTimes(1);

    authServiceMock.login.mockClear();

    // Trigger submit event on the form element (simulating Enter key)
    const formEl = fixture.nativeElement.querySelector('form');
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    // Early return gate prevents authService.login from being called
    expect(authServiceMock.login).not.toHaveBeenCalled();
  });

  it('should not activate cooldown when retryAfter is 0 or null', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    // retryAfter: 0
    authServiceMock.login.mockRejectedValueOnce(
      new HandledHttpError({
        status: 429,
        retryAfter: 0,
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    expect(component['cooldownSeconds']()).toBe(0);
    expect(component['isSubmitDisabled']()).toBe(false);

    // retryAfter: null
    authServiceMock.login.mockRejectedValueOnce(
      new HandledHttpError({
        status: 429,
        retryAfter: null,
      }),
    );

    await component['onSubmit']();
    expect(component['cooldownSeconds']()).toBe(0);
    expect(component['isSubmitDisabled']()).toBe(false);
  });

  it('should clean up cooldown interval and cancel active timer when component is destroyed', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new HandledHttpError({
        status: 429,
        retryAfter: 15,
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    vi.useFakeTimers();
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    try {
      await component['onSubmit']();
      expect(component['cooldownSeconds']()).toBe(15);
      const timerHandle = component['cooldownTimer'];
      expect(timerHandle).not.toBeNull();
      expect(vi.getTimerCount()).toBe(1);

      // Destroy component
      fixture.destroy();

      expect(clearIntervalSpy).toHaveBeenCalledWith(timerHandle);
      expect(vi.getTimerCount()).toBe(0);
      expect(component['cooldownTimer']).toBeNull();
      expect(component['cooldownSeconds']()).toBe(0);

      // Advancing timer should not cause any error or update
      vi.advanceTimersByTime(2000);
      expect(component['cooldownSeconds']()).toBe(0);
    } finally {
      clearIntervalSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('should receive real extractProblemDetails output without traceId in catch and render business error message with finally reset', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    const rawHttpError = new HttpErrorResponse({
      status: 401,
      statusText: 'Unauthorized',
      error: { errorCode: 'User.InvalidCredentials' },
    });
    const normalizedProblem = extractProblemDetails(rawHttpError);
    expect(normalizedProblem).not.toBeNull();
    expect(isProblemDetails(normalizedProblem)).toBe(true);
    expect(normalizedProblem?.traceId).toBeUndefined();

    authServiceMock.login.mockRejectedValue(normalizedProblem);

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('wrongpassword');

    await component['onSubmit']();

    expect(component['errorMessage']()).toBe('Tên đăng nhập hoặc mật khẩu không chính xác');
    expect(fixture.nativeElement.querySelector('#login-trace-id')).toBeNull();
    expect(component['isSubmitting']()).toBe(false);
  });

  it('should receive real createSafeProblemFallback output without traceId in catch and safely reset submitting with no trace UI', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    const fallbackProblem = createSafeProblemFallback(401, 'Unauthorized');
    expect(isProblemDetails(fallbackProblem)).toBe(true);
    expect(fallbackProblem.traceId).toBeUndefined();

    authServiceMock.login.mockRejectedValue(fallbackProblem);

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('wrongpassword');

    await component['onSubmit']();

    expect(fixture.nativeElement.querySelector('#login-trace-id')).toBeNull();
    expect(component['isSubmitting']()).toBe(false);
    expect(component['errorMessage']()).not.toBeNull();
  });

  it('should re-render cooldown button label with seconds parameter when language changes', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;

    authServiceMock.login.mockRejectedValue(
      new HandledHttpError({
        status: 429,
        retryAfter: 8,
      }),
    );

    component['loginForm'].controls.identifier.setValue('validuser');
    component['loginForm'].controls.password.setValue('password123');

    await component['onSubmit']();
    fixture.detectChanges();

    const submitBtn =
      fixture.nativeElement.querySelector('#login-submit-button button') ??
      fixture.nativeElement.querySelector('#login-submit-button');
    expect(submitBtn.textContent).toContain('8');
    expect(submitBtn.textContent).toContain('Thử lại sau 8 giây');

    // Switch to English (en.json = {})
    TestBed.inject(LanguageService).setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush({});
    await fixture.whenStable();
    fixture.detectChanges();

    expect(submitBtn.textContent).toContain('Retry in 8s');
  });

  it('should clear identifier field and update form control when clear button is clicked', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const identifierInput = fixture.nativeElement.querySelector('#login-identifier');

    expect(identifierInput instanceof HTMLInputElement).toBe(true);
    if (!(identifierInput instanceof HTMLInputElement)) {
      return;
    }

    component['loginForm'].controls.identifier.setValue('john_doe');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(identifierInput.value).toBe('john_doe');

    const clearBtn = fixture.nativeElement.querySelector('button[type="button"][aria-label]');
    expect(clearBtn instanceof HTMLButtonElement).toBe(true);
    if (!(clearBtn instanceof HTMLButtonElement)) {
      return;
    }

    clearBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(identifierInput.value).toBe('');
    expect(component['loginForm'].controls.identifier.value).toBe('');
    expect(component['loginForm'].controls.identifier.dirty).toBe(true);
    expect(component['loginForm'].controls.identifier.touched).toBe(true);
    expect(document.activeElement).toBe(identifierInput);
  });

  describe('Forgot Password & Success Notice Ticket Consumption', () => {
    it('should render forgot password link pointing to forgot-password route', async () => {
      const fixture = await createAndInitComponent();
      const compiled = fixture.nativeElement;

      const forgotLink = compiled.querySelector('#login-forgot-password-btn');
      expect(forgotLink instanceof HTMLAnchorElement).toBe(true);
      if (forgotLink instanceof HTMLAnchorElement) {
        expect(
          forgotLink.getAttribute('href') ?? forgotLink.getAttribute('ng-reflect-router-link'),
        ).toBe(ROUTE_LINKS.forgotPassword.router);
      }
    });

    /**
     * Creates a valid, unexpired SuccessNoticeTicket with a fresh timestamp.
     *
     * @returns {SuccessNoticeTicket} A new ticket instance valid for the current test run.
     */
    const getValidTicket = (): SuccessNoticeTicket => ({
      ticketId: 'test-ticket-1',
      targetRoute: ROUTE_LINKS.login.router,
      createdAt: Date.now(),
      originEpoch: 1,
      summaryKey: 'Password Reset Successful',
      detailKey:
        'Your password has been reset successfully. Prior sessions have been revoked. Please sign in with your username and new password.',
    });

    it('should consume ticket and display success toast once language dictionary settles on canonical login route', async () => {
      passwordRecoveryServiceMock.consumeSuccessNotice.mockReturnValueOnce(getValidTicket());
      await router.navigateByUrl(ROUTE_LINKS.login.router);

      const addSpy = vi.spyOn(messageService, 'add');
      await createAndInitComponent();

      expect(passwordRecoveryServiceMock.consumeSuccessNotice).toHaveBeenCalledTimes(1);
      expect(addSpy).toHaveBeenCalledWith({
        severity: 'success',
        summary: 'Đặt lại mật khẩu thành công',
        detail:
          'Mật khẩu của bạn đã được đặt lại thành công. Các phiên đăng nhập trước đó đã bị thu hồi. Vui lòng đăng nhập bằng tên người dùng và mật khẩu mới.',
      });
    });

    it('should invalidate ticket and not display toast if session transitions from anonymous to checking', async () => {
      passwordRecoveryServiceMock.consumeSuccessNotice.mockReturnValueOnce(getValidTicket());
      await router.navigateByUrl(ROUTE_LINKS.login.router);

      TestBed.inject(LanguageService).init();
      const fixture = TestBed.createComponent(Login);
      fixture.detectChanges();
      const addSpy = vi.spyOn(messageService, 'add');

      // Transition session from anonymous -> checking -> anonymous while language is still loading
      sessionStateSignal.set('checking');
      TestBed.flushEffects();
      sessionStateSignal.set('anonymous');
      TestBed.flushEffects();

      const req = httpTesting.expectOne('/i18n/vi.json');
      req.flush(mockTranslations);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addSpy).not.toHaveBeenCalled();
    });

    it('should not display toast if ticket is expired (> 5000ms)', async () => {
      const expiredTicket: SuccessNoticeTicket = {
        ...getValidTicket(),
        createdAt: Date.now() - 6000,
      };
      passwordRecoveryServiceMock.consumeSuccessNotice.mockReturnValueOnce(expiredTicket);
      await router.navigateByUrl(ROUTE_LINKS.login.router);

      const addSpy = vi.spyOn(messageService, 'add');
      await createAndInitComponent();

      expect(addSpy).not.toHaveBeenCalled();
    });

    it('should not display toast if currentEpoch does not match ticket originEpoch', async () => {
      authServiceMock.currentEpoch = 2;
      passwordRecoveryServiceMock.consumeSuccessNotice.mockReturnValueOnce(getValidTicket());
      await router.navigateByUrl(ROUTE_LINKS.login.router);

      const addSpy = vi.spyOn(messageService, 'add');
      await createAndInitComponent();

      expect(addSpy).not.toHaveBeenCalled();
    });

    it('should not display toast if router url is not canonical login route', async () => {
      passwordRecoveryServiceMock.consumeSuccessNotice.mockReturnValueOnce(getValidTicket());
      const addSpy = vi.spyOn(messageService, 'add');
      await createAndInitComponent();

      expect(addSpy).not.toHaveBeenCalled();
    });
  });
  it.each(['member.name', 'member@example.test'])(
    'sends a trimmed identifier %s while preserving password bytes',
    async (identifier) => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      authServiceMock.login.mockResolvedValue({ mustChangePassword: false });
      component['loginForm'].setValue({
        identifier: '  ' + identifier + '  ',
        password: ' example password ',
      });
      await component.onSubmit();
      expect(authServiceMock.login).toHaveBeenCalledWith({
        identifier,
        password: ' example password ',
      });
      expect(component['loginForm'].controls.identifier.value).toBe(identifier);
    },
  );
  it('rejects a whitespace-only identifier before calling the login API', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    component['loginForm'].setValue({ identifier: '   ', password: 'example-password' });
    await component.onSubmit();
    expect(authServiceMock.login).not.toHaveBeenCalled();
    expect(component['loginForm'].controls.identifier.hasError('required')).toBe(true);
  });
  it.each([
    'User.Identifier.Required',
    'User.Identifier.TooShort',
    'User.Identifier.TooLong',
    'User.Identifier.InvalidFormat',
    'Common.InvalidInputType',
  ])('maps backend identifier validation code %s to the identifier control', async (code) => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    component['loginForm'].setValue({ identifier: 'member', password: 'example-password' });
    authServiceMock.login.mockRejectedValue(
      new ValidationErrors([{ field: 'identifier', code }], { traceId: 'identifier-trace' }),
    );
    await component.onSubmit();
    await fixture.whenStable();
    expect(component['loginForm'].controls.identifier.hasError('server')).toBe(true);
    expect(fixture.nativeElement.querySelector('#login-trace-id')).toBeNull();
    expect(component['loginForm'].controls.password.hasError('server')).toBe(false);
  });

  it('renders one safe login message for mixed field and fieldless validation', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    component['loginForm'].setValue({ identifier: 'member', password: 'example-password' });
    authServiceMock.login.mockRejectedValue(
      new ValidationErrors(
        [
          { field: 'identifier', code: 'Common.InvalidInputType' },
          { field: '', code: 'Unknown.Code', message: 'raw-server-sentinel' },
        ],
        { traceId: 'trace-login-sentinel' },
      ),
    );
    await component.onSubmit();
    await fixture.whenStable();
    expect(component['loginForm'].controls.identifier.hasError('server')).toBe(true);
    expect(
      fixture.nativeElement.querySelectorAll('main > p-message[severity="error"]'),
    ).toHaveLength(1);
    expect(fixture.nativeElement.outerHTML).not.toMatch(
      /trace-login-sentinel|raw-server-sentinel|Unknown.Code/,
    );
    component['loginForm'].controls.identifier.setValue('edited');
    await fixture.whenStable();
    expect(component['loginForm'].controls.identifier.hasError('server')).toBe(false);
  });

  it('maps dictionary-only fields to a safe fallback and prefers the structured code for the same field', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const addToast = vi.spyOn(messageService, 'add');
    const { identifier, password } = component['loginForm'].controls;
    component['loginForm'].setValue({ identifier: 'member', password: 'example-password' });
    authServiceMock.login.mockRejectedValue(
      new ValidationErrors([{ field: 'password', code: 'Common.InvalidInputType' }], {
        errors: {
          identifier: ['raw-identifier-sentinel'],
          password: ['raw-password-sentinel'],
        },
        traceId: 'trace-dictionary-sentinel',
      }),
    );

    await component.onSubmit();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    expect(identifier.getError('server')).toBe('Dữ liệu đầu vào không hợp lệ');
    expect(password.getError('server')).toBe('Invalid input type.');
    expect(compiled.querySelector('#login-identifier')?.getAttribute('aria-describedby')).toBe(
      'identifier-server-error',
    );
    expect(compiled.querySelector('#login-password')?.getAttribute('aria-describedby')).toBe(
      'password-server-error',
    );
    expect(compiled.querySelector('#login-error-banner')).toBeNull();
    expect(compiled.outerHTML).not.toMatch(
      /raw-identifier-sentinel|raw-password-sentinel|trace-dictionary-sentinel|Common\.InvalidInputType/,
    );
    expect(addToast).not.toHaveBeenCalled();

    identifier.setValue('updated-member');
    await fixture.whenStable();
    expect(identifier.hasError('server')).toBe(false);
    expect(compiled.querySelector('#identifier-server-error')).toBeNull();
    expect(
      compiled.querySelector('#login-identifier')?.getAttribute('aria-describedby'),
    ).toBeNull();
    expect(compiled.querySelector('#password-server-error')?.textContent).toContain(
      'Invalid input type.',
    );
  });

  it('reports unknown dictionary paths once as a safe login banner', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const addToast = vi.spyOn(messageService, 'add');
    component['loginForm'].setValue({ identifier: 'member', password: 'example-password' });
    authServiceMock.login.mockRejectedValue({
      status: 400,
      errors: {
        identifier: ['raw-sentinel'],
        'identifier[0]': ['raw-index-sentinel'],
        missing: ['raw-missing-sentinel'],
      },
      traceId: 'trace-dictionary-sentinel',
    });

    await component.onSubmit();
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('#identifier-server-error')?.textContent.trim()).toBe(
      'Dữ liệu đầu vào không hợp lệ',
    );
    expect(compiled.querySelectorAll('main > p-message')).toHaveLength(1);
    expect(compiled.querySelector('#login-error-banner')?.textContent.trim()).toBe(
      'Dữ liệu đầu vào không hợp lệ',
    );
    expect(compiled.querySelector('#password-server-error')).toBeNull();
    expect(compiled.outerHTML).not.toMatch(
      /raw-(sentinel|index-sentinel|missing-sentinel)|trace-dictionary-sentinel/,
    );
    expect(addToast).not.toHaveBeenCalled();
  });

  it('discards validation from a pending login after an edit and preserves local required validation', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    let rejectLogin: ((reason: ValidationErrors) => void) | undefined;
    authServiceMock.login.mockReturnValueOnce(
      new Promise<never>((_, reject) => {
        rejectLogin = reject;
      }),
    );
    component['loginForm'].setValue({ identifier: 'member', password: 'example-password' });
    const pendingSubmit = component.onSubmit();
    expect(authServiceMock.login).toHaveBeenCalledTimes(1);
    const { identifier, password } = component['loginForm'].controls;
    identifier.setValue('');
    identifier.markAsTouched();
    if (!rejectLogin) throw new Error('Expected a pending login response');
    rejectLogin(
      new ValidationErrors([
        { field: 'identifier', code: 'Common.InvalidInputType' },
        { field: 'password', code: 'Common.InvalidInputType' },
        { field: '', code: 'Unknown.Code' },
      ]),
    );
    await pendingSubmit;
    await fixture.whenStable();

    const compiled = fixture.nativeElement;
    expect(identifier.hasError('required')).toBe(true);
    expect(identifier.hasError('server')).toBe(false);
    expect(password.hasError('server')).toBe(false);
    expect(compiled.querySelector('#login-error-banner')).toBeNull();
    expect(compiled.querySelector('#login-identifier')?.getAttribute('aria-describedby')).toBe(
      'identifier-required-error',
    );
    expect(compiled.querySelector('#identifier-required-error')).not.toBeNull();
    expect(component['isSubmitting']()).toBe(false);
  });
});
