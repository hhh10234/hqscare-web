import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { Message } from 'primeng/message';
import { PasswordRecoveryService } from '../password-recovery/services/password-recovery.service';
import { Login } from './login';

describe('Login UI and Accessibility', () => {
  let authServiceMock: {
    login: ReturnType<typeof vi.fn>;
    sessionState: ReturnType<typeof signal<SessionState>>;
    currentEpoch: number;
  };
  let httpTesting: HttpTestingController;

  const mockTranslations = {
    'Sign In': 'Đăng nhập',
    'Sign in to HQSCare to manage and care for your orchard.':
      'Đăng nhập HQSCare để quản lý và chăm sóc vườn.',
    'Planting with a plan.': 'Chăm vườn có kế hoạch.',
    'Track tasks, accompany each harvest season.': 'Theo dõi công việc, đồng hành cùng mỗi mùa vụ.',
    'Username or email': 'Tên đăng nhập hoặc email',
    Password: 'Mật khẩu',
    'Enter username or email': 'Nhập tên đăng nhập hoặc email',
    'Enter password': 'Nhập mật khẩu',
    'Forgot password?': 'Quên mật khẩu?',
    'Show password': 'Hiện mật khẩu',
    'Hide password': 'Ẩn mật khẩu',
    'Username is required.': 'Vui lòng nhập tên đăng nhập',
    'Username or email': 'Tên đăng nhập hoặc email',
    'Enter username or email': 'Nhập tên đăng nhập hoặc email',
    'Username or email is required.': 'Vui lòng nhập tên đăng nhập hoặc email',
    'Username or email is required.': 'Vui lòng nhập tên đăng nhập',
    'Password is required.': 'Vui lòng nhập mật khẩu',
    'Error reference code': 'Mã tra cứu lỗi',
    Copy: 'Sao chép',
    Copied: 'Đã chép',
    'The forgot password feature is under development. Please contact the administrator.':
      'Chức năng Quên mật khẩu đang được phát triển. Vui lòng liên hệ quản trị viên.',
    'Username or password is incorrect.': 'Tên đăng nhập hoặc mật khẩu không chính xác.',
    'Submitted data is invalid.': 'Dữ liệu đã gửi không hợp lệ.',
    ' (Trace ID: {{traceId}})': ' (Mã tra cứu: {{traceId}})',
    'An unexpected system error occurred.':
      'VeryLongErrorMessageWithoutSpacesOrPunctuationThatShouldBreakCleanlyInsideContainerVeryLongErrorMessageWithoutSpacesOrPunctuationThatShouldBreakCleanlyInsideContainerVeryLongErrorMessageWithoutSpacesOrPunctuationThatShouldBreakCleanlyInsideContainer',
  };

  beforeEach(async () => {
    authServiceMock = {
      login: vi.fn(),
      sessionState: signal<SessionState>('anonymous'),
      currentEpoch: 1,
    };

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        LanguageService,
        MessageService,
        { provide: AuthService, useValue: authServiceMock },
        {
          provide: PasswordRecoveryService,
          useValue: { consumeSuccessNotice: vi.fn().mockReturnValue(null) },
        },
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

    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  async function createAndInitComponent(): Promise<
    ReturnType<typeof TestBed.createComponent<Login>>
  > {
    const langService = TestBed.inject(LanguageService);
    langService.init();
    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);

    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('should render brand logo, intro text, and card heading correctly matching SITE_IDENTITY', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;

    const logo = compiled.querySelector('img');
    expect(logo).not.toBeNull();
    expect(logo?.getAttribute('src')).toBe(SITE_IDENTITY.logo);
    expect(logo?.getAttribute('alt')).toBe(SITE_IDENTITY.title);

    const introTitle = compiled.querySelector('h1');
    expect(introTitle?.textContent?.trim()).toBe('Chăm vườn có kế hoạch.');

    const cardTitle = compiled.querySelector('#login-heading');
    expect(cardTitle?.textContent?.trim()).toBe('Đăng nhập');
  });

  it('should render accessible form labels for Identifier and Password associated with native inputs', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;

    // 1. Identifier label association and required asterisk
    const identifierLabel = compiled.querySelector('app-form-label[for="login-identifier"] label');
    const identifierInput = compiled.querySelector('#login-identifier');

    expect(identifierLabel).not.toBeNull();
    expect(identifierInput).not.toBeNull();
    expect(identifierLabel instanceof HTMLLabelElement).toBe(true);
    expect(identifierInput instanceof HTMLInputElement).toBe(true);
    if (
      identifierLabel instanceof HTMLLabelElement &&
      identifierInput instanceof HTMLInputElement
    ) {
      expect(identifierLabel.htmlFor).toBe('login-identifier');
      expect(identifierLabel.control).toBe(identifierInput);
      if (identifierInput.labels) {
        expect(Array.from(identifierInput.labels)).toContain(identifierLabel);
      }
    }
    expect(identifierLabel?.textContent).toContain('Tên đăng nhập hoặc email');
    expect(identifierInput?.getAttribute('autocomplete')).toBe('username');
    const identifierAsterisk = identifierLabel?.querySelector('span[aria-hidden="true"]');
    expect(identifierAsterisk).not.toBeNull();
    expect(identifierAsterisk?.textContent?.trim()).toBe('*');
    expect(identifierAsterisk?.classList.contains('text-[var(--app-danger-text)]')).toBe(true);

    // 2. Password label association and required asterisk
    const passwordLabel = compiled.querySelector('app-form-label[for="login-password"] label');
    const passwordInput = compiled.querySelector('#login-password');

    expect(passwordLabel).not.toBeNull();
    expect(passwordInput).not.toBeNull();
    expect(passwordLabel instanceof HTMLLabelElement).toBe(true);
    expect(passwordInput instanceof HTMLInputElement).toBe(true);
    if (passwordLabel instanceof HTMLLabelElement && passwordInput instanceof HTMLInputElement) {
      expect(passwordLabel.htmlFor).toBe('login-password');
      expect(passwordLabel.control).toBe(passwordInput);
      if (passwordInput.labels) {
        expect(Array.from(passwordInput.labels)).toContain(passwordLabel);
      }
    }
    expect(passwordLabel?.textContent).toContain('Mật khẩu');
    const passwordAsterisk = passwordLabel?.querySelector('span[aria-hidden="true"]');
    expect(passwordAsterisk).not.toBeNull();
    expect(passwordAsterisk?.textContent?.trim()).toBe('*');
    expect(passwordAsterisk?.classList.contains('text-[var(--app-danger-text)]')).toBe(true);

    // 3. Password / Forgot password row layout preservation
    const passwordRow = compiled.querySelector('#login-forgot-password-btn')?.parentElement;
    expect(passwordRow).not.toBeNull();
    expect(passwordRow?.classList.contains('flex')).toBe(true);
    expect(passwordRow?.classList.contains('items-center')).toBe(true);
    expect(passwordRow?.classList.contains('justify-between')).toBe(true);
    expect(passwordRow?.querySelector('app-form-label[for="login-password"]')).not.toBeNull();
  });

  it('should render p-password with accessible inner input and ARIA bindings', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;

    const pPassword = compiled.querySelector('p-password');
    expect(pPassword).not.toBeNull();

    const passwordInput = compiled.querySelector('#login-password');
    expect(passwordInput).not.toBeNull();
    expect(passwordInput?.getAttribute('type')).toBe('password');
    expect(passwordInput?.getAttribute('autocomplete')).toBe('current-password');
    expect(passwordInput?.getAttribute('aria-required')).toBe('true');
    expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');

    // Mark password control invalid and touched
    const form = fixture.componentInstance['loginForm'];
    form.controls.password.markAsTouched();
    fixture.detectChanges();

    expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-required-error');
  });

  it('should synchronize inner password input ARIA attributes upon native blur and maintain sync across mask toggles and error clearing', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const compiled = fixture.nativeElement;

    const passwordInput = compiled.querySelector('#login-password');
    const toggleElement = compiled.querySelector('[data-app-toggle="password"]');
    expect(passwordInput).not.toBeNull();
    expect(toggleElement).not.toBeNull();

    // 1. Initial clean state: untouched, invalid, no error message displayed
    expect(component['loginForm'].controls.password.touched).toBe(false);
    expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');
    expect(passwordInput?.getAttribute('aria-describedby')).toBeNull();
    expect(compiled.querySelector('#password-required-error')).toBeNull();
    expect(
      passwordInput?.classList.contains('focus:border-[var(--p-form-field-invalid-border-color)]'),
    ).toBe(false);

    // 2. Dispatch native focus and blur events on inner password input
    passwordInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    passwordInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // Verify touched is true, error is displayed, and inner input ARIA reflects error state
    expect(component['loginForm'].controls.password.touched).toBe(true);
    const requiredError = compiled.querySelector('#password-required-error');
    expect(requiredError).not.toBeNull();
    expect(requiredError?.textContent).toContain('Vui lòng nhập mật khẩu');
    expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-required-error');
    expect(
      passwordInput?.classList.contains('focus:border-[var(--p-form-field-invalid-border-color)]'),
    ).toBe(false);

    // 3. Toggle password visibility via Enter keydown while in error state
    toggleElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    // Verify revealed password input preserves ARIA invalid and describedby without becoming stale
    expect(passwordInput?.getAttribute('type')).toBe('text');
    expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-required-error');

    // 4. Toggle back to masked via Space keydown
    const revealedToggle = compiled.querySelector('[data-app-toggle="password"]');
    revealedToggle?.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    // Verify re-masked input still maintains ARIA attributes
    expect(passwordInput?.getAttribute('type')).toBe('password');
    expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-required-error');

    // 5. Clear error by setting valid password value
    component['loginForm'].controls.password.setValue('ValidSecret123!');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // Verify error is cleared and ARIA attributes reset cleanly
    expect(component['loginForm'].controls.password.valid).toBe(true);
    expect(compiled.querySelector('#password-required-error')).toBeNull();
    expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');
    expect(passwordInput?.getAttribute('aria-describedby')).toBeNull();
    expect(
      passwordInput?.classList.contains('focus:border-[var(--p-form-field-invalid-border-color)]'),
    ).toBe(false);

    // 6. Transition to server error
    component['loginForm'].controls.password.setErrors({ server: 'Mật khẩu không chính xác' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-server-error');
    expect(
      passwordInput?.classList.contains('focus:border-[var(--p-form-field-invalid-border-color)]'),
    ).toBe(false);
    const serverError = compiled.querySelector('#password-server-error');
    expect(serverError).not.toBeNull();
    expect(serverError?.textContent).toContain('Mật khẩu không chính xác');

    // 7. Clear server error on typing
    component['loginForm'].controls.password.setValue('NewPassword456!');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');
    expect(passwordInput?.getAttribute('aria-describedby')).toBeNull();
    expect(
      passwordInput?.classList.contains('focus:border-[var(--p-form-field-invalid-border-color)]'),
    ).toBe(false);
    expect(compiled.querySelector('#password-server-error')).toBeNull();
  });

  it('should apply PrimeNG invalid state on identifier upon native blur when touched but pristine and clear on valid input', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const compiled = fixture.nativeElement;

    const identifierInput = compiled.querySelector('#login-identifier');
    expect(identifierInput).not.toBeNull();

    // 1. Initial clean state: untouched, pristine, no invalid class
    expect(component['loginForm'].controls.identifier.touched).toBe(false);
    expect(component['loginForm'].controls.identifier.pristine).toBe(true);
    expect(identifierInput?.classList.contains('p-invalid')).toBe(false);
    expect(identifierInput?.getAttribute('aria-invalid')).toBe('false');
    expect(compiled.querySelector('#identifier-required-error')).toBeNull();

    // 2. Dispatch native focus then blur on identifier input without typing (touched but pristine)
    identifierInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    identifierInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // Verify touched is true, still pristine, but receives PrimeNG p-invalid and ARIA attributes
    expect(component['loginForm'].controls.identifier.touched).toBe(true);
    expect(component['loginForm'].controls.identifier.pristine).toBe(true);
    expect(identifierInput?.classList.contains('p-invalid')).toBe(true);
    expect(identifierInput?.getAttribute('aria-invalid')).toBe('true');
    expect(identifierInput?.getAttribute('aria-describedby')).toBe('identifier-required-error');

    const requiredError = compiled.querySelector('#identifier-required-error');
    expect(requiredError).not.toBeNull();
    expect(requiredError?.textContent).toContain('Vui lòng nhập tên đăng nhập hoặc email');

    // 3. Clear error by providing valid identifier
    component['loginForm'].controls.identifier.setValue('orchard_manager');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component['loginForm'].controls.identifier.valid).toBe(true);
    expect(identifierInput?.classList.contains('p-invalid')).toBe(false);
    expect(identifierInput?.getAttribute('aria-invalid')).toBe('false');
    expect(identifierInput?.getAttribute('aria-describedby')).toBeNull();
    expect(compiled.querySelector('#identifier-required-error')).toBeNull();
  });

  it('should configure PrimeNG default field sizing and toggle centering without overriding sizing utilities, and compact submit button', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;

    const identifierInput = compiled.querySelector('input#login-identifier');
    const passwordInput = compiled.querySelector('input#login-password');
    const submitButton =
      compiled.querySelector('#login-submit-button button') ??
      compiled.querySelector('#login-submit-button .p-button');
    const toggleElement = compiled.querySelector('[data-app-toggle="password"]');

    expect(identifierInput).not.toBeNull();
    expect(passwordInput).not.toBeNull();
    expect(submitButton).not.toBeNull();
    expect(submitButton instanceof HTMLButtonElement).toBe(true);
    expect(toggleElement).not.toBeNull();

    // Verify default size: absence of both small and large size classes from PrimeNG
    expect(identifierInput?.classList.contains('p-inputtext-sm')).toBe(false);
    expect(identifierInput?.classList.contains('p-inputtext-lg')).toBe(false);
    expect(passwordInput?.classList.contains('p-inputtext-sm')).toBe(false);
    expect(passwordInput?.classList.contains('p-inputtext-lg')).toBe(false);

    // Verify absence of arbitrary overriding sizing utilities (min-h-14, py-3, text-base)
    expect(identifierInput?.classList.contains('min-h-14')).toBe(false);
    expect(identifierInput?.classList.contains('py-3')).toBe(false);
    expect(identifierInput?.classList.contains('text-base')).toBe(false);

    expect(passwordInput?.classList.contains('min-h-14')).toBe(false);
    expect(passwordInput?.classList.contains('py-3')).toBe(false);
    expect(passwordInput?.classList.contains('text-base')).toBe(false);

    // Verify compact submit button: absence of min-h-14, presence of w-full
    expect(submitButton?.classList.contains('min-h-14')).toBe(false);
    expect(submitButton?.classList.contains('w-full')).toBe(true);

    // Verify toggle centering and reset margins
    expect(toggleElement?.classList.contains('top-1/2')).toBe(true);
    expect(toggleElement?.classList.contains('-translate-y-1/2')).toBe(true);
    expect(toggleElement?.classList.contains('mt-0')).toBe(true);

    // Verify keyboard focus-visible and outline-solid cascade (R3-F)
    expect(toggleElement?.classList.contains('focus:outline-none')).toBe(true);
    expect(toggleElement?.classList.contains('focus-visible:outline-solid')).toBe(true);
    expect(toggleElement?.classList.contains('focus-visible:outline-2')).toBe(true);
    expect(toggleElement?.classList.contains('focus-visible:outline-offset-2')).toBe(true);
    expect(toggleElement?.classList.contains('focus-visible:outline-primary')).toBe(true);
    expect(toggleElement?.classList.contains('active:focus-visible:outline-solid')).toBe(true);
    expect(toggleElement?.classList.contains('active:outline-none')).toBe(false);
    expect(toggleElement?.classList.contains('outline-none')).toBe(false);
  });

  it('should toggle password visibility on Enter and Space without submitting form and restore focus with valid form data', async () => {
    const fixture = await createAndInitComponent();
    const component = fixture.componentInstance;
    const compiled = fixture.nativeElement;

    component['loginForm'].setValue({
      identifier: 'validuser',
      password: 'SecretPassword123!',
    });
    fixture.detectChanges();

    const submitSpy = vi.spyOn(component, 'onSubmit');

    const passwordInput = compiled.querySelector('#login-password');
    const toggleElement = compiled.querySelector('[data-app-toggle="password"]');
    expect(passwordInput).not.toBeNull();
    expect(toggleElement).not.toBeNull();

    // Default: masked password
    expect(passwordInput?.getAttribute('type')).toBe('password');
    expect(toggleElement?.getAttribute('role')).toBe('button');
    expect(toggleElement?.getAttribute('tabindex')).toBe('0');
    expect(toggleElement?.getAttribute('aria-label')).toBe('Hiện mật khẩu');

    // 1. Enter keydown on toggle element
    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      cancelable: true,
      bubbles: true,
    });
    const enterPreventSpy = vi.spyOn(enterEvent, 'preventDefault');
    const enterStopSpy = vi.spyOn(enterEvent, 'stopPropagation');

    toggleElement?.dispatchEvent(enterEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(enterPreventSpy).toHaveBeenCalled();
    expect(enterStopSpy).toHaveBeenCalled();
    expect(submitSpy).not.toHaveBeenCalled();
    expect(authServiceMock.login).not.toHaveBeenCalled();

    // Verify input value and FormControl value remain intact
    expect(passwordInput instanceof HTMLInputElement).toBe(true);
    if (passwordInput instanceof HTMLInputElement) {
      expect(passwordInput.value).toBe('SecretPassword123!');
    }
    expect(component['loginForm'].controls.password.value).toBe('SecretPassword123!');

    // Password is now revealed
    expect(passwordInput?.getAttribute('type')).toBe('text');

    const revealedToggle = compiled.querySelector('[data-app-toggle="password"]');
    expect(revealedToggle?.getAttribute('aria-label')).toBe('Ẩn mật khẩu');
    expect(document.activeElement).toBe(revealedToggle);

    // 2. Space keydown on toggle element
    const spaceEvent = new KeyboardEvent('keydown', {
      key: ' ',
      cancelable: true,
      bubbles: true,
    });
    const spacePreventSpy = vi.spyOn(spaceEvent, 'preventDefault');
    const spaceStopSpy = vi.spyOn(spaceEvent, 'stopPropagation');

    revealedToggle?.dispatchEvent(spaceEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(spacePreventSpy).toHaveBeenCalled();
    expect(spaceStopSpy).toHaveBeenCalled();
    expect(submitSpy).not.toHaveBeenCalled();
    expect(authServiceMock.login).not.toHaveBeenCalled();

    // Verify input value and FormControl value remain intact
    if (passwordInput instanceof HTMLInputElement) {
      expect(passwordInput.value).toBe('SecretPassword123!');
    }
    expect(component['loginForm'].controls.password.value).toBe('SecretPassword123!');

    // Password is now masked again
    expect(passwordInput?.getAttribute('type')).toBe('password');

    const remaskedToggle = compiled.querySelector('[data-app-toggle="password"]');
    expect(remaskedToggle?.getAttribute('aria-label')).toBe('Hiện mật khẩu');
    expect(document.activeElement).toBe(remaskedToggle);
  });

  it('should not steal focus if focus was moved to another element before render callback', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;

    const toggleElement = compiled.querySelector('[data-app-toggle="password"]');
    const identifierInput = compiled.querySelector('#login-identifier');
    expect(toggleElement).not.toBeNull();
    expect(identifierInput).not.toBeNull();

    toggleElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        cancelable: true,
        bubbles: true,
      }),
    );

    // Move focus to identifier input immediately after dispatch, before afterNextRender resolves
    if (identifierInput instanceof HTMLElement) {
      identifierInput.focus();
    }
    expect(document.activeElement).toBe(identifierInput);

    fixture.detectChanges();
    await fixture.whenStable();

    // Verify focus was NOT stolen back to the toggle element
    expect(document.activeElement).toBe(identifierInput);
  });

  it('should reactively update toggle aria-label on language switch on the same mounted instance', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;
    const langService = TestBed.inject(LanguageService);

    const toggleElement = compiled.querySelector('[data-app-toggle="password"]');
    expect(toggleElement?.getAttribute('aria-label')).toBe('Hiện mật khẩu');

    // Switch to English on same mounted instance
    langService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush({});
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance['showPasswordLabel']()).toBe('Show password');
    expect(fixture.componentInstance['hidePasswordLabel']()).toBe('Hide password');
    const updatedToggle = compiled.querySelector('[data-app-toggle="password"]');
    expect(updatedToggle?.getAttribute('aria-label')).toBe('Show password');
  });

  it('should handle cold-delayed VI translation and maintain reactive labels when revealed', async () => {
    const langService = TestBed.inject(LanguageService);
    langService.init();

    // Mount component while /i18n/vi.json is still pending (cold mount)
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    const toggleElement = compiled.querySelector('[data-app-toggle="password"]');
    expect(toggleElement?.getAttribute('aria-label')).toBe('Show password');

    // Flush pending VI translation
    const viReq = httpTesting.expectOne('/i18n/vi.json');
    viReq.flush(mockTranslations);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(toggleElement?.getAttribute('aria-label')).toBe('Hiện mật khẩu');

    // Reveal password
    toggleElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    const revealedToggle = compiled.querySelector('[data-app-toggle="password"]');
    expect(revealedToggle?.getAttribute('aria-label')).toBe('Ẩn mật khẩu');

    // Switch to English while revealed on the same instance
    langService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush({});
    fixture.detectChanges();
    await fixture.whenStable();

    const enRevealedToggle = compiled.querySelector('[data-app-toggle="password"]');
    expect(enRevealedToggle?.getAttribute('aria-label')).toBe('Hide password');
  });

  it('should cancel focus restoration callback safely on component destruction', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;

    const toggleElement = compiled.querySelector('[data-app-toggle="password"]');
    toggleElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true }),
    );

    // Destroy component immediately
    fixture.destroy();

    // Verify no unhandled errors thrown during afterNextRender resolution
    await expect(fixture.whenStable()).resolves.not.toThrow();
  });

  it('should render forgot password link as native anchor with tabIndex 0 and correct route', async () => {
    const fixture = await createAndInitComponent();
    const compiled = fixture.nativeElement;

    const forgotLink = compiled.querySelector('#login-forgot-password-btn');
    expect(forgotLink instanceof HTMLAnchorElement).toBe(true);
    if (forgotLink instanceof HTMLAnchorElement) {
      expect(forgotLink.tagName.toLowerCase()).toBe('a');
      expect(forgotLink.tabIndex).toBe(0);
      expect(
        forgotLink.getAttribute('href') ?? forgotLink.getAttribute('ng-reflect-router-link'),
      ).toBe(ROUTES_REGISTRY.forgotPassword.router);
    }
  });

  describe('Copy Trace ID functionality', () => {
    it('should copy trace ID to clipboard and reset feedback after 2000ms', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const writeTextMock = vi.fn().mockResolvedValue(undefined);

      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      component['formTraceId'].set('TRACE-12345-ABC');
      fixture.detectChanges();

      const compiled = fixture.nativeElement;
      const copyBtn = compiled.querySelector('#login-trace-copy-btn');
      expect(copyBtn).not.toBeNull();
      expect(copyBtn?.textContent).toContain('Sao chép');

      vi.useFakeTimers();
      try {
        await component['copyTraceId']();
        fixture.detectChanges();

        expect(writeTextMock).toHaveBeenCalledWith('TRACE-12345-ABC');
        expect(component['isCopied']()).toBe(true);
        expect(copyBtn?.textContent).toContain('Đã chép');
        expect(copyBtn?.querySelector('.pi-check')).not.toBeNull();

        // Advance time by 2000ms
        vi.advanceTimersByTime(2000);
        fixture.detectChanges();

        expect(component['isCopied']()).toBe(false);
        expect(copyBtn?.textContent).toContain('Sao chép');
        expect(copyBtn?.querySelector('.pi-copy')).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('should clear copy timeout on component destruction', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const writeTextMock = vi.fn().mockResolvedValue(undefined);

      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      component['formTraceId'].set('TRACE-CLEANUP-999');
      fixture.detectChanges();

      vi.useFakeTimers();
      try {
        await component['copyTraceId']();
        fixture.detectChanges();

        expect(component['isCopied']()).toBe(true);

        // Destroy component before 2000ms expires
        fixture.destroy();
        vi.advanceTimersByTime(2500);

        expect(component['isCopied']()).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('should reset isCopied and cancel timer if formTraceId changes or clears', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const writeTextMock = vi.fn().mockResolvedValue(undefined);

      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      component['formTraceId'].set('TRACE-RESET-111');
      fixture.detectChanges();

      vi.useFakeTimers();
      try {
        await component['copyTraceId']();
        fixture.detectChanges();
        expect(component['isCopied']()).toBe(true);

        // Change formTraceId to another value
        component['formTraceId'].set('TRACE-RESET-222');
        fixture.detectChanges();
        expect(component['isCopied']()).toBe(false);

        // Re-copy with new traceId
        await component['copyTraceId']();
        fixture.detectChanges();
        expect(component['isCopied']()).toBe(true);

        // Clear formTraceId to null
        component['formTraceId'].set(null);
        fixture.detectChanges();
        expect(component['isCopied']()).toBe(false);

        vi.advanceTimersByTime(2500);
        expect(component['isCopied']()).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('should not set isCopied if component is destroyed while clipboard.writeText is pending', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;

      let resolveClipboard!: () => void;
      const pendingPromise = new Promise<void>((resolve) => {
        resolveClipboard = resolve;
      });
      const writeTextMock = vi.fn().mockReturnValue(pendingPromise);

      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      component['formTraceId'].set('TRACE-DEFERRED-DESTROY');
      fixture.detectChanges();

      const copyPromise = component['copyTraceId']();
      expect(component['isCopied']()).toBe(false);

      // Destroy component before clipboard promise resolves
      fixture.destroy();

      resolveClipboard();
      await copyPromise;

      expect(component['isCopied']()).toBe(false);
    });

    it('should not set isCopied if formTraceId changes while clipboard.writeText is pending', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;

      let resolveClipboard!: () => void;
      const pendingPromise = new Promise<void>((resolve) => {
        resolveClipboard = resolve;
      });
      const writeTextMock = vi.fn().mockReturnValue(pendingPromise);

      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      component['formTraceId'].set('TRACE-OLD-VALUE');
      fixture.detectChanges();

      const copyPromise = component['copyTraceId']();
      expect(component['isCopied']()).toBe(false);

      // Change traceId before clipboard promise resolves
      component['formTraceId'].set('TRACE-NEW-VALUE');
      fixture.detectChanges();

      resolveClipboard();
      await copyPromise;

      expect(component['isCopied']()).toBe(false);
    });

    it('should handle missing navigator.clipboard gracefully without throwing', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;

      const originalClipboard = navigator.clipboard;
      try {
        // Remove clipboard
        Object.defineProperty(navigator, 'clipboard', {
          value: undefined,
          configurable: true,
        });

        component['formTraceId'].set('TRACE-NO-CLIPBOARD');
        fixture.detectChanges();

        await component['copyTraceId']();
        expect(component['isCopied']()).toBe(false);
      } finally {
        Object.defineProperty(navigator, 'clipboard', {
          value: originalClipboard,
          configurable: true,
        });
      }
    });

    it('should handle clipboard.writeText rejection gracefully without throwing', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const writeTextMock = vi.fn().mockRejectedValue(new Error('Permission denied'));

      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      component['formTraceId'].set('TRACE-REJECT-ERR');
      fixture.detectChanges();

      await component['copyTraceId']();
      expect(component['isCopied']()).toBe(false);
    });
  });

  describe('Standardized @if + p-message field validation errors and ARIA synchronization', () => {
    describe('Identifier Field Validation', () => {
      it('should keep identifier pristine and untouched without rendering error messages or ARIA descriptors even if synthetic errors exist', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const identifierInput = compiled.querySelector('#login-identifier');

        // Initial empty state: pristine, untouched, invalid
        expect(component['loginForm'].controls.identifier.pristine).toBe(true);
        expect(component['loginForm'].controls.identifier.touched).toBe(false);
        expect(component['loginForm'].controls.identifier.invalid).toBe(true);
        expect(identifierInput?.getAttribute('aria-invalid')).toBe('false');
        expect(identifierInput?.getAttribute('aria-describedby')).toBeNull();
        expect(compiled.querySelector('#identifier-required-error')).toBeNull();
        expect(compiled.querySelector('#identifier-server-error')).toBeNull();

        // Synthetic server error while still pristine and untouched
        component['loginForm'].controls.identifier.setErrors({ server: 'Account suspended' });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(component['loginForm'].controls.identifier.pristine).toBe(true);
        expect(component['loginForm'].controls.identifier.touched).toBe(false);
        expect(identifierInput?.getAttribute('aria-invalid')).toBe('false');
        expect(identifierInput?.getAttribute('aria-describedby')).toBeNull();
        expect(compiled.querySelector('#identifier-required-error')).toBeNull();
        expect(compiled.querySelector('#identifier-server-error')).toBeNull();

        // Synthetic multi-error while still pristine and untouched
        component['loginForm'].controls.identifier.setErrors({
          required: true,
          server: 'Account suspended',
        });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(identifierInput?.getAttribute('aria-invalid')).toBe('false');
        expect(identifierInput?.getAttribute('aria-describedby')).toBeNull();
        expect(compiled.querySelector('#identifier-required-error')).toBeNull();
        expect(compiled.querySelector('#identifier-server-error')).toBeNull();
      });

      it('should display required p-message on identifier when dirty and untouched, with correct Message inputs and ARIA descriptors', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const identifierInput = compiled.querySelector('input#login-identifier');
        expect(identifierInput).not.toBeNull();

        // Dispatch native input event to make control dirty without blurring (untouched)
        if (identifierInput instanceof HTMLInputElement) {
          identifierInput.value = 'typed_then_cleared';
          identifierInput.dispatchEvent(new Event('input', { bubbles: true }));
          identifierInput.value = '';
          identifierInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(component['loginForm'].controls.identifier.dirty).toBe(true);
        expect(component['loginForm'].controls.identifier.touched).toBe(false);
        expect(component['loginForm'].controls.identifier.invalid).toBe(true);

        const msgElement = compiled.querySelector('#identifier-required-error');
        expect(msgElement).not.toBeNull();
        expect(msgElement?.tagName).toBe('P-MESSAGE');
        expect(msgElement?.getAttribute('role')).toBe('alert');
        expect(msgElement?.classList.contains('mt-1')).toBe(true);
        expect(msgElement?.classList.contains('inline-block')).toBe(true);
        expect(msgElement?.textContent?.trim()).toBe('Vui lòng nhập tên đăng nhập hoặc email');

        const msgDebug = fixture.debugElement.query(By.css('#identifier-required-error'));
        expect(msgDebug).not.toBeNull();
        const msgInstance = msgDebug.componentInstance;
        expect(msgInstance instanceof Message).toBe(true);
        if (msgInstance instanceof Message) {
          expect(msgInstance.severity).toBe('error');
          expect(msgInstance.variant).toBe('simple');
          expect(msgInstance.size).toBe('small');
        }

        expect(identifierInput?.getAttribute('aria-invalid')).toBe('true');
        expect(identifierInput?.getAttribute('aria-describedby')).toBe('identifier-required-error');
      });

      it('should display required p-message on identifier when touched and pristine via native blur', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const identifierInput = compiled.querySelector('#login-identifier');

        identifierInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        identifierInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(component['loginForm'].controls.identifier.touched).toBe(true);
        expect(component['loginForm'].controls.identifier.pristine).toBe(true);
        expect(component['loginForm'].controls.identifier.invalid).toBe(true);

        const msgElement = compiled.querySelector('#identifier-required-error');
        expect(msgElement).not.toBeNull();
        expect(msgElement?.tagName).toBe('P-MESSAGE');
        expect(msgElement?.textContent?.trim()).toBe('Vui lòng nhập tên đăng nhập hoặc email');

        expect(identifierInput?.getAttribute('aria-invalid')).toBe('true');
        expect(identifierInput?.getAttribute('aria-describedby')).toBe('identifier-required-error');
      });

      it('should render server-only error message on identifier when invalid and touched or dirty', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const identifierInput = compiled.querySelector('#login-identifier');

        // Provide value so required validator passes, then mark touched and set server error
        component['loginForm'].controls.identifier.setValue('john_doe');
        identifierInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        identifierInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        component['loginForm'].controls.identifier.setErrors({
          server: 'Invalid identifier credentials',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(compiled.querySelector('#identifier-required-error')).toBeNull();
        const serverMsg = compiled.querySelector('#identifier-server-error');
        expect(serverMsg).not.toBeNull();
        expect(serverMsg?.tagName).toBe('P-MESSAGE');
        expect(serverMsg?.textContent?.trim()).toBe('Invalid identifier credentials');

        const msgDebug = fixture.debugElement.query(By.css('#identifier-server-error'));
        expect(msgDebug).not.toBeNull();
        const msgInstance = msgDebug.componentInstance;
        expect(msgInstance instanceof Message).toBe(true);
        if (msgInstance instanceof Message) {
          expect(msgInstance.severity).toBe('error');
          expect(msgInstance.variant).toBe('simple');
          expect(msgInstance.size).toBe('small');
        }

        expect(identifierInput?.getAttribute('aria-invalid')).toBe('true');
        expect(identifierInput?.getAttribute('aria-describedby')).toBe('identifier-server-error');
      });

      it('should render both required and server p-messages simultaneously on identifier with space-separated token list in aria-describedby and verify all IDs exist', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const identifierInput = compiled.querySelector('#login-identifier');

        // Trigger touched and set synthetic multi-error
        identifierInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        identifierInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        component['loginForm'].controls.identifier.setErrors({
          required: true,
          server: 'Account suspended by administrator',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const reqMsg = compiled.querySelector('#identifier-required-error');
        const srvMsg = compiled.querySelector('#identifier-server-error');
        expect(reqMsg).not.toBeNull();
        expect(srvMsg).not.toBeNull();
        expect(reqMsg?.tagName).toBe('P-MESSAGE');
        expect(srvMsg?.tagName).toBe('P-MESSAGE');

        const describedBy = identifierInput?.getAttribute('aria-describedby');
        expect(describedBy).toBe('identifier-required-error identifier-server-error');

        // Verify every referenced ID in the space-separated list exists in DOM
        const ids = (describedBy ?? '').split(' ');
        expect(ids.length).toBe(2);
        for (const id of ids) {
          expect(compiled.querySelector(`#${id}`)).not.toBeNull();
        }
      });

      it('should cleanly transition identifier from multi-error to single error to zero errors without orphan or stale ARIA references', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const identifierInput = compiled.querySelector('#login-identifier');

        // Step 1: Start with multi-error
        identifierInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        identifierInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        component['loginForm'].controls.identifier.setErrors({
          required: true,
          server: 'Initial server validation failure',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(identifierInput?.getAttribute('aria-describedby')).toBe(
          'identifier-required-error identifier-server-error',
        );

        // Step 2: Transition from 2 errors to 1 error (server only)
        component['loginForm'].controls.identifier.setErrors({
          server: 'Initial server validation failure',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(compiled.querySelector('#identifier-required-error')).toBeNull();
        expect(compiled.querySelector('#identifier-server-error')).not.toBeNull();
        expect(identifierInput?.getAttribute('aria-describedby')).toBe('identifier-server-error');

        // Step 3: Transition to 0 errors (valid input)
        component['loginForm'].controls.identifier.setValue('valid_orchard_admin');
        component['loginForm'].controls.identifier.setErrors(null);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(compiled.querySelector('#identifier-required-error')).toBeNull();
        expect(compiled.querySelector('#identifier-server-error')).toBeNull();
        expect(identifierInput?.getAttribute('aria-invalid')).toBe('false');
        expect(identifierInput?.getAttribute('aria-describedby')).toBeNull();
      });
    });

    describe('Password Field Validation', () => {
      it('should keep password pristine and untouched without rendering error messages or ARIA descriptors on native inner input even if synthetic errors exist', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const passwordInput = compiled.querySelector('#login-password');

        expect(component['loginForm'].controls.password.pristine).toBe(true);
        expect(component['loginForm'].controls.password.touched).toBe(false);
        expect(component['loginForm'].controls.password.invalid).toBe(true);
        expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');
        expect(passwordInput?.getAttribute('aria-describedby')).toBeNull();
        expect(compiled.querySelector('#password-required-error')).toBeNull();
        expect(compiled.querySelector('#password-server-error')).toBeNull();

        // Synthetic server error while untouched and pristine
        component['loginForm'].controls.password.setErrors({
          server: 'Password rejected by server',
        });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');
        expect(passwordInput?.getAttribute('aria-describedby')).toBeNull();
        expect(compiled.querySelector('#password-required-error')).toBeNull();
        expect(compiled.querySelector('#password-server-error')).toBeNull();

        // Synthetic multi-error while untouched and pristine
        component['loginForm'].controls.password.setErrors({
          required: true,
          server: 'Password rejected by server',
        });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');
        expect(passwordInput?.getAttribute('aria-describedby')).toBeNull();
        expect(compiled.querySelector('#password-required-error')).toBeNull();
        expect(compiled.querySelector('#password-server-error')).toBeNull();
      });

      it('should display required p-message on password when dirty and untouched, forwarding ARIA attributes to native inner input', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const passwordInput = compiled.querySelector('input#login-password');
        expect(passwordInput).not.toBeNull();

        if (passwordInput instanceof HTMLInputElement) {
          passwordInput.value = 'typed_then_cleared';
          passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
          passwordInput.value = '';
          passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(component['loginForm'].controls.password.dirty).toBe(true);
        expect(component['loginForm'].controls.password.touched).toBe(false);
        expect(component['loginForm'].controls.password.invalid).toBe(true);

        const msgElement = compiled.querySelector('#password-required-error');
        expect(msgElement).not.toBeNull();
        expect(msgElement?.tagName).toBe('P-MESSAGE');
        expect(msgElement?.getAttribute('role')).toBe('alert');
        expect(msgElement?.classList.contains('mt-1')).toBe(true);
        expect(msgElement?.classList.contains('inline-block')).toBe(true);
        expect(msgElement?.textContent?.trim()).toBe('Vui lòng nhập mật khẩu');

        const msgDebug = fixture.debugElement.query(By.css('#password-required-error'));
        expect(msgDebug).not.toBeNull();
        const msgInstance = msgDebug.componentInstance;
        expect(msgInstance instanceof Message).toBe(true);
        if (msgInstance instanceof Message) {
          expect(msgInstance.severity).toBe('error');
          expect(msgInstance.variant).toBe('simple');
          expect(msgInstance.size).toBe('small');
        }

        expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-required-error');
      });

      it('should display required p-message on password when touched and pristine, forwarding ARIA attributes to native inner input', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const passwordInput = compiled.querySelector('#login-password');

        passwordInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        passwordInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(component['loginForm'].controls.password.touched).toBe(true);
        expect(component['loginForm'].controls.password.pristine).toBe(true);
        expect(component['loginForm'].controls.password.invalid).toBe(true);

        const msgElement = compiled.querySelector('#password-required-error');
        expect(msgElement).not.toBeNull();
        expect(msgElement?.tagName).toBe('P-MESSAGE');
        expect(msgElement?.textContent?.trim()).toBe('Vui lòng nhập mật khẩu');

        expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-required-error');
      });

      it('should render server-only error message on password when invalid and touched or dirty', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const passwordInput = compiled.querySelector('#login-password');

        component['loginForm'].controls.password.setValue('MySecretPassword123');
        passwordInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        passwordInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        component['loginForm'].controls.password.setErrors({ server: 'Password has expired' });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(compiled.querySelector('#password-required-error')).toBeNull();
        const serverMsg = compiled.querySelector('#password-server-error');
        expect(serverMsg).not.toBeNull();
        expect(serverMsg?.tagName).toBe('P-MESSAGE');
        expect(serverMsg?.textContent?.trim()).toBe('Password has expired');

        const msgDebug = fixture.debugElement.query(By.css('#password-server-error'));
        expect(msgDebug).not.toBeNull();
        const msgInstance = msgDebug.componentInstance;
        expect(msgInstance instanceof Message).toBe(true);
        if (msgInstance instanceof Message) {
          expect(msgInstance.severity).toBe('error');
          expect(msgInstance.variant).toBe('simple');
          expect(msgInstance.size).toBe('small');
        }

        expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-server-error');
      });

      it('should render both required and server p-messages simultaneously on password with space-separated token list in aria-describedby on native inner input and verify all IDs exist', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const passwordInput = compiled.querySelector('#login-password');

        passwordInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        passwordInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        component['loginForm'].controls.password.setErrors({
          required: true,
          server: 'Password policy requirement not met',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const reqMsg = compiled.querySelector('#password-required-error');
        const srvMsg = compiled.querySelector('#password-server-error');
        expect(reqMsg).not.toBeNull();
        expect(srvMsg).not.toBeNull();
        expect(reqMsg?.tagName).toBe('P-MESSAGE');
        expect(srvMsg?.tagName).toBe('P-MESSAGE');

        const describedBy = passwordInput?.getAttribute('aria-describedby');
        expect(describedBy).toBe('password-required-error password-server-error');

        const ids = (describedBy ?? '').split(' ');
        expect(ids.length).toBe(2);
        for (const id of ids) {
          expect(compiled.querySelector(`#${id}`)).not.toBeNull();
        }
      });

      it('should cleanly transition password from multi-error to single error to zero errors without orphan or stale ARIA references', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const passwordInput = compiled.querySelector('#login-password');

        // Step 1: Start with multi-error
        passwordInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        passwordInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        component['loginForm'].controls.password.setErrors({
          required: true,
          server: 'Password validation failed on server',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(passwordInput?.getAttribute('aria-describedby')).toBe(
          'password-required-error password-server-error',
        );

        // Step 2: Transition to single error (server only)
        component['loginForm'].controls.password.setErrors({
          server: 'Password validation failed on server',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(compiled.querySelector('#password-required-error')).toBeNull();
        expect(compiled.querySelector('#password-server-error')).not.toBeNull();
        expect(passwordInput?.getAttribute('aria-describedby')).toBe('password-server-error');

        // Step 3: Transition to 0 errors (valid input)
        component['loginForm'].controls.password.setValue('SuperSecurePass123!');
        component['loginForm'].controls.password.setErrors(null);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(compiled.querySelector('#password-required-error')).toBeNull();
        expect(compiled.querySelector('#password-server-error')).toBeNull();
        expect(passwordInput?.getAttribute('aria-invalid')).toBe('false');
        expect(passwordInput?.getAttribute('aria-describedby')).toBeNull();
      });

      it('should preserve password inner input ARIA attributes and focus retention across mask toggles when in multi-error state', async () => {
        const fixture = await createAndInitComponent();
        const component = fixture.componentInstance;
        const compiled = fixture.nativeElement;
        const passwordInput = compiled.querySelector('#login-password');
        const toggleElement = compiled.querySelector('[data-app-toggle="password"]');

        passwordInput?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
        passwordInput?.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        component['loginForm'].controls.password.setErrors({
          required: true,
          server: 'Account locked due to consecutive failures',
        });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passwordInput?.getAttribute('aria-describedby')).toBe(
          'password-required-error password-server-error',
        );

        // Toggle via Enter
        toggleElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        expect(passwordInput?.getAttribute('type')).toBe('text');
        expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passwordInput?.getAttribute('aria-describedby')).toBe(
          'password-required-error password-server-error',
        );

        // Toggle back via Space
        const revealedToggle = compiled.querySelector('[data-app-toggle="password"]');
        revealedToggle?.dispatchEvent(
          new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        expect(passwordInput?.getAttribute('type')).toBe('password');
        expect(passwordInput?.getAttribute('aria-invalid')).toBe('true');
        expect(passwordInput?.getAttribute('aria-describedby')).toBe(
          'password-required-error password-server-error',
        );
      });
    });
  });

  describe('Form-level Error Banner (Standardized p-message without variant override)', () => {
    it('should not render form error banner when rawError/errorMessage signal is null or empty', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const compiled = fixture.nativeElement;

      expect(component['errorMessage']()).toBeNull();
      const form = compiled.querySelector('form');
      expect(form).not.toBeNull();
      const previousElement = form?.previousElementSibling;
      expect(previousElement?.tagName).not.toBe('P-MESSAGE');
    });

    it('should render form error banner as p-message with severity error, size small, default variant, and without manual color classes or duplicate role="alert"', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const compiled = fixture.nativeElement;

      component['rawError'].set({
        type: 'problem',
        problem: {
          errorCode: 'User.InvalidCredentials',
          traceId: 'TRACE-TEST-12345',
        },
      });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const form = compiled.querySelector('form');
      const formBanner = form?.previousElementSibling;
      expect(formBanner).not.toBeNull();
      expect(formBanner?.tagName).toBe('P-MESSAGE');

      // Content projection verification
      expect(formBanner?.textContent?.trim()).toContain(
        'Tên đăng nhập hoặc mật khẩu không chính xác.',
      );
      expect(formBanner?.textContent?.trim()).toContain('TRACE-TEST-12345');

      // Component instance inputs verification
      const bannerDebug = fixture.debugElement.query(By.css('main > p-message'));
      expect(bannerDebug).not.toBeNull();
      const msgInstance = bannerDebug?.componentInstance;
      expect(msgInstance instanceof Message).toBe(true);
      if (msgInstance instanceof Message) {
        expect(msgInstance.severity).toBe('error');
        expect(msgInstance.size).toBe('small');
        // Variant must NOT be set / must be default (not 'simple')
        expect(msgInstance.variant).toBeUndefined();
      }

      // CSS classes verification: standard spacing, block, full width, break-words; no manual color overrides
      const bannerElement = bannerDebug?.nativeElement;
      expect(bannerElement instanceof HTMLElement).toBe(true);
      if (bannerElement instanceof HTMLElement) {
        expect(bannerElement.classList.contains('mb-5')).toBe(true);
        expect(bannerElement.classList.contains('block')).toBe(true);
        expect(bannerElement.classList.contains('w-full')).toBe(true);
        expect(bannerElement.classList.contains('break-words')).toBe(true);

        // Verify absence of manual background, border, text color classes
        expect(bannerElement.className).not.toMatch(/bg-red-/);
        expect(bannerElement.className).not.toMatch(/border-red-/);
        expect(bannerElement.className).not.toMatch(/text-red-/);

        // Verify PrimeNG Message provides native role="alert" without outer duplicate wrapper
        expect(bannerElement.getAttribute('role')).toBe('alert');
        expect(bannerElement.parentElement?.getAttribute('role')).toBeNull();
      }
    });

    it('should render form error banner regardless of form touched/dirty status (pristine/untouched independent)', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;
      const compiled = fixture.nativeElement;

      // Ensure form is completely untouched and pristine
      expect(component['loginForm'].pristine).toBe(true);
      expect(component['loginForm'].touched).toBe(false);

      component['rawError'].set({
        type: 'problem',
        problem: {
          errorCode: 'User.InvalidCredentials',
        },
      });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const form = compiled.querySelector('form');
      const formBanner = form?.previousElementSibling;
      expect(formBanner).not.toBeNull();
      expect(formBanner?.tagName).toBe('P-MESSAGE');
      expect(formBanner?.textContent?.trim()).toContain(
        'Tên đăng nhập hoặc mật khẩu không chính xác.',
      );
    });

    it('should support long error text with break-words without horizontal overflow', async () => {
      const fixture = await createAndInitComponent();
      const component = fixture.componentInstance;

      component['rawError'].set({
        type: 'problem',
        problem: {
          errorCode: 'Common.UnexpectedError',
        },
      });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const bannerDebug = fixture.debugElement.query(By.css('main > p-message'));
      expect(bannerDebug).not.toBeNull();
      const bannerElement = bannerDebug?.nativeElement;
      expect(bannerElement instanceof HTMLElement).toBe(true);
      if (bannerElement instanceof HTMLElement) {
        expect(bannerElement.classList.contains('break-words')).toBe(true);
        expect(bannerElement.textContent).toContain(
          'VeryLongErrorMessageWithoutSpacesOrPunctuationThatShouldBreakCleanlyInsideContainer',
        );
      }
    });
  });
});
