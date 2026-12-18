import {
  AfterRenderRef,
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors as FormValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ConfirmPasswordResetRequest as ConfirmPasswordResetCommand } from '@api/models/confirm-password-reset-request';
import type { ProblemDetails } from '@api/models/problem-details';
import { AuthService } from '@core/auth/auth.service';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import {
  HandledHttpError,
  isProblemDetails,
  resolveErrorMessage,
  translateValidationErrorMessage,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { LanguageService } from '@core/i18n/language.service';
import { isDictionaryObject, isNonEmptyDictionary } from '@core/i18n/utils/dictionary.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppInputTextComponent } from '@shared/components/app-input-text/app-input-text';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { merge } from 'rxjs';
import { MIN_PASSWORD_LENGTH, OTP_REGEX } from '../constants/password-recovery.constants';
import { ResetPasswordFormGroup } from '../models/password-recovery.model';
import { PasswordRecoveryService } from '../services/password-recovery.service';

export type ValidationErrorItem = NonNullable<ProblemDetails['validationErrors']>[number];

let resetLeaseCounter = 0;

/**
 * Validates that the password satisfies complexity requirements according to API specifications:
 * at least 8 characters, at least one uppercase, at least one lowercase, at least one digit,
 * and at least one special character from the allowed set (! ? * . @ # $ % ^ & + =).
 *
 * @param control - The form control containing the raw password.
 * @returns {FormValidationErrors | null} Error mapping if complexity fails, otherwise null.
 */
function passwordComplexityValidator(control: AbstractControl): FormValidationErrors | null {
  const val = control.value;
  if (!val) {
    return null;
  }
  const errors: Record<string, boolean> = {};

  if (val.length < MIN_PASSWORD_LENGTH) {
    errors['tooShort'] = true;
  }
  if (!/[A-Z]/.test(val)) {
    errors['missingUppercase'] = true;
  }
  if (!/[a-z]/.test(val)) {
    errors['missingLowercase'] = true;
  }
  if (!/[0-9]/.test(val)) {
    errors['missingDigit'] = true;
  }
  if (!/[!?*.@#$%^&+=]/.test(val)) {
    errors['missingSpecialChar'] = true;
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

/**
 * Validates that confirmPassword exactly matches newPassword.
 *
 * @param group - The FormGroup containing newPassword and confirmPassword controls.
 * @returns {FormValidationErrors | null} Error mapping if passwords do not match, otherwise null.
 */
const passwordMatchValidator: ValidatorFn = (
  group: AbstractControl,
): FormValidationErrors | null => {
  const newPassword = group.get('newPassword')?.value;
  const confirmPassword = group.get('confirmPassword')?.value;

  if (!newPassword || !confirmPassword) {
    return null;
  }
  return newPassword === confirmPassword ? null : { passwordMismatch: true };
};

/**
 * Component providing the password reset form with OTP verification, complexity rules, and Q5 latch guard.
 */
@Component({
  selector: 'app-reset-password',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    AppInputTextComponent,
    AppFormLabelComponent,
    Password,
    Message,
  ],
  templateUrl: './reset-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block min-h-screen w-full',
  },
})
export class ResetPassword implements OnInit {
  private readonly passwordRecoveryService = inject(PasswordRecoveryService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly languageService = inject(LanguageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly siteIdentity = SITE_IDENTITY;
  protected readonly forgotPasswordRoute = ROUTE_LINKS.forgotPassword.router;
  protected readonly loginRoute = ROUTE_LINKS.login.router;

  private lastObservedEpoch = this.authService.currentEpoch;
  private readonly pageLeaseId = signal<string | null>(null);
  private isConfirmSubmitting = false;
  private isConfirmSuccess = false;

  private readonly rawCodeError = signal<ValidationErrorItem | null>(null);
  private readonly rawNewPasswordError = signal<ValidationErrorItem | null>(null);
  private readonly rawFormError = signal<ProblemDetails | string | null>(null);
  private readonly formErrorKind = signal<'400' | '401' | 'generic' | null>(null);
  protected readonly infoNotice = signal<string | null>(null);
  protected readonly formStatusTrigger = signal(0);

  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private isDestroyed = false;

  protected readonly form = new FormGroup<ResetPasswordFormGroup>(
    {
      code: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(OTP_REGEX)],
      }),
      newPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, passwordComplexityValidator],
      }),
      confirmPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
    },
    { validators: [passwordMatchValidator] },
  );

  protected readonly email = computed<string>(
    () => this.passwordRecoveryService.recoveryEmail() ?? '',
  );

  protected readonly requiresNewCode = computed<boolean>(() =>
    this.passwordRecoveryService.requiresNewCode(),
  );

  protected readonly isPendingMutation = computed<boolean>(() =>
    this.passwordRecoveryService.isPendingMutation(),
  );

  protected readonly remainingCooldownSeconds = computed<number>(() =>
    this.passwordRecoveryService.remainingCooldownSeconds(),
  );

  protected readonly remainingConfirmCooldownSeconds = computed<number>(() =>
    this.passwordRecoveryService.remainingConfirmCooldownSeconds(),
  );

  protected readonly isSubmitDisabled = computed<boolean>(() => {
    this.formStatusTrigger();
    const leaseId = this.pageLeaseId();
    return (
      this.form.invalid ||
      this.requiresNewCode() ||
      this.isPendingMutation() ||
      this.remainingConfirmCooldownSeconds() > 0 ||
      !this.passwordRecoveryService.hasValidLease(leaseId)
    );
  });

  protected readonly isResendDisabled = computed<boolean>(() => {
    const leaseId = this.pageLeaseId();
    return (
      this.remainingCooldownSeconds() > 0 ||
      this.isPendingMutation() ||
      !this.passwordRecoveryService.hasValidLease(leaseId)
    );
  });

  protected readonly codeServerError = computed<string | null>(() => {
    const raw = this.rawCodeError();
    if (!raw) {
      return null;
    }
    this.formStatusTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    if (!this.isSettlementReady()) {
      return 'Submitted data is invalid.';
    }
    return translateValidationErrorMessage(raw, this.translate);
  });

  protected readonly newPasswordServerError = computed<string | null>(() => {
    const raw = this.rawNewPasswordError();
    if (!raw) {
      return null;
    }
    this.formStatusTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    if (!this.isSettlementReady()) {
      return 'Submitted data is invalid.';
    }
    return translateValidationErrorMessage(raw, this.translate);
  });

  protected readonly formServerError = computed<string | null>(() => {
    const kind = this.formErrorKind();
    const raw = this.rawFormError();
    if (!kind || !raw) {
      return null;
    }
    this.formStatusTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    if (!this.isSettlementReady()) {
      if (kind === '401') {
        return 'Reset code is invalid or has expired.';
      }
      const traceId = isProblemDetails(raw) ? raw.traceId : undefined;
      return traceId
        ? `An error occurred. Please try again. (Trace ID: ${traceId})`
        : 'An error occurred. Please try again.';
    }
    if (kind === '401') {
      return (
        this.translate?.instant('Reset code is invalid or has expired.') ??
        'Reset code is invalid or has expired.'
      );
    }
    if (kind === '400') {
      if (isProblemDetails(raw)) {
        return resolveErrorMessage(raw, 400, this.translate);
      }
      if (typeof raw === 'string') {
        return this.translate?.instant(raw) ?? raw;
      }
      return translateValidationErrorMessage({}, this.translate);
    }
    if (typeof raw === 'string') {
      return this.translate?.instant(raw) ?? raw;
    }
    if (isProblemDetails(raw)) {
      return resolveErrorMessage(raw, raw.status, this.translate);
    }
    return (
      this.translate?.instant('Failed to reset password. Please try again.') ??
      'Failed to reset password. Please try again.'
    );
  });

  protected readonly showPasswordLabel = computed<string>(() => {
    this.formStatusTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    if (!this.isSettlementReady()) {
      return 'Show password';
    }
    return this.translate?.instant('Show password') ?? 'Show password';
  });

  protected readonly hidePasswordLabel = computed<string>(() => {
    this.formStatusTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    if (!this.isSettlementReady()) {
      return 'Hide password';
    }
    return this.translate?.instant('Hide password') ?? 'Hide password';
  });

  protected readonly codeDescribedBy = computed<string | null>(() => {
    this.formStatusTrigger();
    const ctrl = this.form.controls.code;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty)) {
      if (ctrl.errors?.['required']) {
        return 'reset-code-required-error';
      }
      if (ctrl.errors?.['pattern']) {
        return 'reset-code-pattern-error';
      }
      if (ctrl.errors?.['server'] && this.codeServerError()) {
        return 'reset-code-server-error';
      }
    }
    return null;
  });

  protected readonly newPasswordDescribedBy = computed<string | null>(() => {
    this.formStatusTrigger();
    const ctrl = this.form.controls.newPassword;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty)) {
      if (ctrl.errors?.['required']) {
        return 'reset-password-required-error';
      }
      if (ctrl.errors?.['tooShort']) {
        return 'reset-password-length-error';
      }
      if (ctrl.errors?.['missingUppercase']) {
        return 'reset-password-uppercase-error';
      }
      if (ctrl.errors?.['missingLowercase']) {
        return 'reset-password-lowercase-error';
      }
      if (ctrl.errors?.['missingDigit']) {
        return 'reset-password-digit-error';
      }
      if (ctrl.errors?.['missingSpecialChar']) {
        return 'reset-password-special-error';
      }
      if (ctrl.errors?.['server'] && this.newPasswordServerError()) {
        return 'reset-password-server-error';
      }
    }
    return null;
  });

  protected readonly confirmPasswordDescribedBy = computed<string | null>(() => {
    this.formStatusTrigger();
    const ctrl = this.form.controls.confirmPassword;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty)) {
      if (ctrl.errors?.['required']) {
        return 'reset-confirm-required-error';
      }
    }
    if (this.form.errors?.['passwordMismatch'] && (ctrl.touched || ctrl.dirty)) {
      return 'reset-confirm-mismatch-error';
    }
    return null;
  });

  protected readonly passwordPt = computed(() => {
    this.formStatusTrigger();
    const isTouched = this.form.controls.newPassword.touched;
    const isDirty = this.form.controls.newPassword.dirty;
    const isTouchedOrDirty = isTouched || isDirty;
    const isInvalid = this.form.controls.newPassword.invalid;
    const hasError = isInvalid && isTouchedOrDirty;

    const describedBy = this.newPasswordDescribedBy();
    const showLabel = this.showPasswordLabel();
    const hideLabel = this.hidePasswordLabel();

    const toggleClass =
      'w-7 h-7 p-1 m-0 mt-0 box-border cursor-pointer top-1/2 -translate-y-1/2 right-2 text-surface-500 hover:text-surface-900 dark:text-surface-400 dark:hover:text-surface-100 rounded focus:outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:focus-visible:outline-solid transition-colors duration-150 forced-colors:text-[ButtonText] forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid';

    return {
      pcInputText: {
        root: {
          'aria-describedby': describedBy,
          'aria-invalid': hasError ? 'true' : 'false',
          'aria-required': 'true',
        },
      },
      maskIcon: {
        tabindex: '0',
        role: 'button',
        'aria-label': hideLabel,
        'data-app-toggle': 'password',
        class: toggleClass,
        onKeydown: (event: KeyboardEvent) => this.onToggleKeydown(event),
      },
      unmaskIcon: {
        tabindex: '0',
        role: 'button',
        'aria-label': showLabel,
        'data-app-toggle': 'password',
        class: toggleClass,
        onKeydown: (event: KeyboardEvent) => this.onToggleKeydown(event),
      },
    };
  });

  protected readonly confirmPasswordPt = computed(() => {
    this.formStatusTrigger();
    const isTouched = this.form.controls.confirmPassword.touched;
    const isDirty = this.form.controls.confirmPassword.dirty;
    const isTouchedOrDirty = isTouched || isDirty;
    const isInvalid =
      this.form.controls.confirmPassword.invalid || !!this.form.errors?.['passwordMismatch'];
    const hasError = isInvalid && isTouchedOrDirty;

    const describedBy = this.confirmPasswordDescribedBy();
    const showLabel = this.showPasswordLabel();
    const hideLabel = this.hidePasswordLabel();

    const toggleClass =
      'w-7 h-7 p-1 m-0 mt-0 box-border cursor-pointer top-1/2 -translate-y-1/2 right-2 text-surface-500 hover:text-surface-900 dark:text-surface-400 dark:hover:text-surface-100 rounded focus:outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:focus-visible:outline-solid transition-colors duration-150 forced-colors:text-[ButtonText] forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid';

    return {
      pcInputText: {
        root: {
          'aria-describedby': describedBy,
          'aria-invalid': hasError ? 'true' : 'false',
          'aria-required': 'true',
        },
      },
      maskIcon: {
        tabindex: '0',
        role: 'button',
        'aria-label': hideLabel,
        'data-app-toggle': 'password',
        class: toggleClass,
        onKeydown: (event: KeyboardEvent) => this.onToggleKeydown(event),
      },
      unmaskIcon: {
        tabindex: '0',
        role: 'button',
        'aria-label': showLabel,
        'data-app-toggle': 'password',
        class: toggleClass,
        onKeydown: (event: KeyboardEvent) => this.onToggleKeydown(event),
      },
    };
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.pendingFocusRenderRef?.destroy();
      const leaseId = this.pageLeaseId();
      if (leaseId) {
        this.passwordRecoveryService.unregisterPageLease(leaseId);
        this.pageLeaseId.set(null);
      }
    });

    effect(() => {
      const state = this.authService.sessionState();
      const epoch = this.authService.sessionEpoch();
      const committedEpoch = this.passwordRecoveryService.committedSessionEpoch();

      if (epoch !== this.lastObservedEpoch) {
        this.lastObservedEpoch = epoch;
        this.form.reset();
        this.rawCodeError.set(null);
        this.rawNewPasswordError.set(null);
        this.rawFormError.set(null);
        this.formErrorKind.set(null);
        this.pageLeaseId.set(null);
      }

      if (state === 'checking') {
        this.form.controls.code.reset('');
        this.form.controls.newPassword.reset('');
        this.form.controls.confirmPassword.reset('');
        this.form.markAsPristine();
        this.form.markAsUntouched();
        this.rawCodeError.set(null);
        this.rawNewPasswordError.set(null);
        this.rawFormError.set(null);
        this.formErrorKind.set(null);
        this.pageLeaseId.set(null);
        this.formStatusTrigger.update((n) => n + 1);
        return;
      }

      if (state === 'authenticated') {
        this.form.reset();
        this.rawCodeError.set(null);
        this.rawNewPasswordError.set(null);
        this.rawFormError.set(null);
        this.formErrorKind.set(null);
        this.pageLeaseId.set(null);
        return;
      }

      if (state === 'anonymous' && committedEpoch === epoch) {
        if (
          !this.isConfirmSubmitting &&
          !this.isConfirmSuccess &&
          this.router.getCurrentNavigation() === null &&
          this.passwordRecoveryService.recoveryEmail() === null
        ) {
          this.pageLeaseId.set(null);
          void this.router.navigate([ROUTE_LINKS.forgotPassword.router]);
          return;
        }

        if (this.pageLeaseId() === null) {
          const candidateLeaseId = `reset-${++resetLeaseCounter}`;
          const granted = this.passwordRecoveryService.registerPageLease(
            candidateLeaseId,
            epoch,
            'reset',
          );
          if (granted) {
            this.pageLeaseId.set(candidateLeaseId);
          } else {
            this.pageLeaseId.set(null);
          }
        }
      }
    });

    merge(
      this.form.events,
      this.form.controls.code.events,
      this.form.controls.newPassword.events,
      this.form.controls.confirmPassword.events,
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.formStatusTrigger.update((n) => n + 1);
      });

    this.form.controls.newPassword.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.onNewPasswordInput();
      });
  }

  /**
   * Checks whether the active translation dictionary is loaded and ready for rendering error messages.
   *
   * @returns {boolean} True if translations are settled and ready, otherwise false.
   */
  private isSettlementReady(): boolean {
    if (this.languageService) {
      const settlement = this.languageService.lastSettlement();
      if (!settlement) {
        return false;
      }
      if (settlement.status === 'all-failed') {
        return false;
      }
      if (settlement.lang === 'vi') {
        if (!this.translate) return true;
        const translations = this.translate.getTranslations('vi');
        return isNonEmptyDictionary(translations);
      }
      if (!this.translate) return true;
      const translations = this.translate.getTranslations(settlement.lang);
      return isDictionaryObject(translations);
    }
    if (!this.translate) {
      return true;
    }
    const currentLang = this.translate.getCurrentLang() || 'vi';
    const translations = this.translate.getTranslations(currentLang);
    if (currentLang === 'vi') {
      return isNonEmptyDictionary(translations);
    }
    return isDictionaryObject(translations);
  }

  /**
   * Initializes page lease and redirects to Forgot Password if recovery context is absent.
   */
  ngOnInit(): void {
    const recoveryEmail = this.passwordRecoveryService.recoveryEmail();
    if (!recoveryEmail) {
      void this.router.navigate([ROUTE_LINKS.forgotPassword.router]);
      return;
    }

    // Initial neutral notice informing the user that an email may be dispatched
    this.infoNotice.set('If an account exists for this email, a reset code will be sent.');
  }

  /**
   * Handles keyboard activation (Enter or Space) on PrimeNG Password toggle icons.
   *
   * @param event - KeyboardEvent triggered on the toggle icon.
   */
  protected onToggleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const target = event.currentTarget;
    if (!(target instanceof Element)) {
      return;
    }

    const host = target.closest('p-password');
    if (!host) {
      return;
    }

    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    this.pendingFocusRenderRef?.destroy();

    this.pendingFocusRenderRef = afterNextRender(
      () => {
        this.pendingFocusRenderRef = null;

        if (this.isDestroyed || !host.isConnected) {
          return;
        }

        const active = document.activeElement;
        const isFocusLost = !active || active === document.body || active === host;
        if (!isFocusLost) {
          return;
        }

        const nextToggle = host.querySelector<HTMLElement>('[data-app-toggle="password"]');
        nextToggle?.focus();
      },
      { injector: this.injector },
    );
  }

  /**
   * Prevents navigation if a confirm or resend mutation is in progress.
   *
   * @param event - The mouse or keyboard activation event.
   */
  protected onChangeEmailClick(event: Event): void {
    if (this.isPendingMutation()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  /**
   * Synchronizes validation state when inputs lose focus.
   */
  onFieldBlur(): void {
    this.formStatusTrigger.update((n) => n + 1);
  }

  /**
   * Resets field server error state when user edits code input.
   */
  onCodeInput(): void {
    if (this.rawCodeError() !== null) {
      this.rawCodeError.set(null);
    }
    if (this.rawFormError() !== null) {
      this.rawFormError.set(null);
      this.formErrorKind.set(null);
    }
    if (this.form.controls.code.errors?.['server']) {
      const errors = { ...this.form.controls.code.errors };
      delete errors['server'];
      const remaining = Object.keys(errors).length > 0 ? errors : null;
      this.form.controls.code.setErrors(remaining);
    }
    this.formStatusTrigger.update((n) => n + 1);
  }

  /**
   * Resets field server error state when user edits new password input.
   */
  onNewPasswordInput(): void {
    if (this.rawNewPasswordError() !== null) {
      this.rawNewPasswordError.set(null);
    }
    if (this.rawFormError() !== null) {
      this.rawFormError.set(null);
      this.formErrorKind.set(null);
    }
    if (this.form.controls.newPassword.errors?.['server']) {
      const errors = { ...this.form.controls.newPassword.errors };
      delete errors['server'];
      const remaining = Object.keys(errors).length > 0 ? errors : null;
      this.form.controls.newPassword.setErrors(remaining);
    }
    this.formStatusTrigger.update((n) => n + 1);
  }

  /**
   * Dispatches a code resend request using the stored recovery email.
   *
   * @returns {Promise<void>} Resolves when resend completes.
   */
  async onResend(): Promise<void> {
    const leaseId = this.pageLeaseId();
    if (
      this.isResendDisabled() ||
      !leaseId ||
      !this.passwordRecoveryService.hasValidLease(leaseId)
    ) {
      return;
    }

    const currentEmail = this.email();
    if (!currentEmail) {
      void this.router.navigate([ROUTE_LINKS.forgotPassword.router]);
      return;
    }

    this.rawFormError.set(null);
    this.formErrorKind.set(null);
    const result = await this.passwordRecoveryService.requestPasswordReset(currentEmail, leaseId);

    if (result.status === 'stale') {
      return;
    }

    if (result.status === 'success') {
      this.form.reset({ code: '', newPassword: '', confirmPassword: '' });
      this.rawCodeError.set(null);
      this.rawNewPasswordError.set(null);
      this.rawFormError.set(null);
      this.formErrorKind.set(null);
      this.formStatusTrigger.update((n) => n + 1);
      this.infoNotice.set('If an account exists for this email, a reset code will be sent.');
      return;
    }

    this.handleError(result.error, 'resend');
  }

  /**
   * Submits the confirmation request with the reset code and new password.
   *
   * @returns {Promise<void>} Resolves when confirmation handling completes.
   */
  async onSubmit(): Promise<void> {
    if (this.passwordRecoveryService.requiresNewCode()) {
      return;
    }

    const leaseId = this.pageLeaseId();
    if (
      this.isSubmitDisabled() ||
      !leaseId ||
      !this.passwordRecoveryService.hasValidLease(leaseId)
    ) {
      this.form.markAllAsTouched();
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    this.rawFormError.set(null);
    this.formErrorKind.set(null);

    const command: ConfirmPasswordResetCommand = {
      code: this.form.controls.code.value,
      email: this.email(),
      newPassword: this.form.controls.newPassword.value,
    };

    this.isConfirmSubmitting = true;
    try {
      const result = await this.passwordRecoveryService.confirmPasswordReset(command, leaseId);

      if (result.status === 'stale') {
        return;
      }

      if (result.status === 'success') {
        this.isConfirmSuccess = true;
        await this.router.navigate([ROUTE_LINKS.login.router]);
        return;
      }

      this.handleError(result.error, 'confirm');
    } finally {
      this.isConfirmSubmitting = false;
    }
  }

  /**
   * Processes errors returned from confirmation or resend operations.
   *
   * @param error - The error thrown by HTTP client or interceptor.
   * @param operation - The operation originating the error ('confirm' | 'resend').
   */
  private handleError(error: unknown, operation: 'confirm' | 'resend'): void {
    if (error instanceof ValidationErrors) {
      const codeErr = error.validationErrors.find((e) => e.field?.toLowerCase() === 'code');
      if (codeErr) {
        this.rawCodeError.set(codeErr);
        this.form.controls.code.setErrors({ ...this.form.controls.code.errors, server: true });
        this.form.controls.code.markAsTouched();
      }

      const passErr = error.validationErrors.find((e) => e.field?.toLowerCase() === 'newpassword');
      if (passErr) {
        this.rawNewPasswordError.set(passErr);
        this.form.controls.newPassword.setErrors({
          ...this.form.controls.newPassword.errors,
          server: true,
        });
        this.form.controls.newPassword.markAsTouched();
      }

      const otherErr = error.validationErrors.find(
        (e) => e.field?.toLowerCase() !== 'code' && e.field?.toLowerCase() !== 'newpassword',
      );
      if (otherErr || (!codeErr && !passErr)) {
        this.rawFormError.set({
          status: 400,
          title: 'Bad Request',
          validationErrors: otherErr ? [otherErr] : error.validationErrors,
          traceId: error.traceId,
          errorCode: error.errorCode,
          detail: error.detail,
        });
        this.formErrorKind.set('400');
      }
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    if (isProblemDetails(error) && error.status === 400) {
      if (Array.isArray(error.validationErrors) && error.validationErrors.length > 0) {
        const codeErr = error.validationErrors.find((e) => e.field?.toLowerCase() === 'code');
        if (codeErr) {
          this.rawCodeError.set(codeErr);
          this.form.controls.code.setErrors({ ...this.form.controls.code.errors, server: true });
          this.form.controls.code.markAsTouched();
        }

        const passErr = error.validationErrors.find(
          (e) => e.field?.toLowerCase() === 'newpassword',
        );
        if (passErr) {
          this.rawNewPasswordError.set(passErr);
          this.form.controls.newPassword.setErrors({
            ...this.form.controls.newPassword.errors,
            server: true,
          });
          this.form.controls.newPassword.markAsTouched();
        }

        const otherErr = error.validationErrors.find(
          (e) => e.field?.toLowerCase() !== 'code' && e.field?.toLowerCase() !== 'newpassword',
        );
        if (otherErr) {
          this.rawFormError.set(error);
          this.formErrorKind.set('400');
        } else if (!codeErr && !passErr) {
          this.rawFormError.set(error);
          this.formErrorKind.set('400');
        }
        this.formStatusTrigger.update((n) => n + 1);
        return;
      }
      this.rawFormError.set(error);
      this.formErrorKind.set('400');
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    if (
      (error instanceof HandledHttpError &&
        (error.status === 409 ||
          error.status === 429 ||
          error.status === 0 ||
          error.status >= 500)) ||
      (isProblemDetails(error) &&
        (error.status === 409 ||
          error.status === 429 ||
          (typeof error.status === 'number' && error.status >= 500)))
    ) {
      if (operation === 'confirm' && this.requiresNewCode()) {
        this.form.reset({ code: '', newPassword: '', confirmPassword: '' });
        this.rawCodeError.set(null);
        this.rawNewPasswordError.set(null);
        this.formStatusTrigger.update((n) => n + 1);
      }
      return;
    }

    if (isProblemDetails(error)) {
      if (error.status === 401) {
        if (operation === 'confirm') {
          this.form.controls.code.reset('');
          this.form.controls.newPassword.reset('');
          this.form.controls.confirmPassword.reset('');
          this.rawCodeError.set(null);
          this.rawNewPasswordError.set(null);
          this.rawFormError.set('Reset code is invalid or has expired.');
          this.formErrorKind.set('401');
          this.formStatusTrigger.update((n) => n + 1);
          return;
        }
      }

      this.rawFormError.set(error);
      this.formErrorKind.set('generic');
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    if (operation === 'confirm' && this.requiresNewCode()) {
      this.form.reset({ code: '', newPassword: '', confirmPassword: '' });
      this.rawCodeError.set(null);
      this.rawNewPasswordError.set(null);
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    this.rawFormError.set('Failed to reset password. Please try again.');
    this.formErrorKind.set('generic');
    this.formStatusTrigger.update((n) => n + 1);
  }
}
