import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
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
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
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
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppInputTextComponent } from '@shared/components/app-input-text/app-input-text';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { merge } from 'rxjs';
import { MAX_EMAIL_LENGTH } from '../constants/password-recovery.constants';
import { ForgotPasswordFormGroup } from '../models/password-recovery.model';
import type { ValidationErrorItem } from '../reset-password/reset-password';
import { PasswordRecoveryService } from '../services/password-recovery.service';

let forgotLeaseCounter = 0;

/**
 * Validates that the trimmed value complies with standard email address formatting.
 *
 * @param control - The form control containing the raw email string.
 * @returns {FormValidationErrors | null} Validation error mapping or null if valid.
 */
function trimmedEmailValidator(control: AbstractControl): FormValidationErrors | null {
  const value = control.value;
  if (!value) {
    return null;
  }
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    return null;
  }
  return Validators.email(new FormControl(trimmed));
}

/**
 * Component providing the email entry form for password reset code requests.
 */
@Component({
  selector: 'app-forgot-password',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    AppInputTextComponent,
    AppFormLabelComponent,
    Message,
  ],
  templateUrl: './forgot-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block min-h-screen w-full',
  },
})
export class ForgotPassword implements OnInit {
  private readonly passwordRecoveryService = inject(PasswordRecoveryService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly languageService = inject(LanguageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  protected readonly siteIdentity = SITE_IDENTITY;
  protected readonly loginRoute = ROUTES_REGISTRY.login.router;

  private lastObservedEpoch = this.authService.currentEpoch;
  private readonly pageLeaseId = signal<string | null>(null);

  private readonly rawEmailError = signal<ValidationErrorItem | null>(null);
  private readonly rawFormError = signal<ProblemDetails | string | null>(null);
  protected readonly formStatusTrigger = signal(0);

  protected readonly form = new FormGroup<ForgotPasswordFormGroup>({
    email: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        trimmedEmailValidator,
        Validators.maxLength(MAX_EMAIL_LENGTH),
      ],
    }),
  });

  protected readonly isPendingMutation = computed<boolean>(() =>
    this.passwordRecoveryService.isPendingMutation(),
  );

  protected readonly remainingCooldownSeconds = computed<number>(() =>
    this.passwordRecoveryService.remainingCooldownSeconds(),
  );

  protected readonly isSubmitDisabled = computed<boolean>(() => {
    this.formStatusTrigger();
    const leaseId = this.pageLeaseId();
    return (
      this.form.invalid ||
      this.isPendingMutation() ||
      this.remainingCooldownSeconds() > 0 ||
      !this.passwordRecoveryService.hasValidLease(leaseId)
    );
  });

  protected readonly emailServerError = computed<string | null>(() => {
    const raw = this.rawEmailError();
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
    const raw = this.rawFormError();
    if (!raw) {
      return null;
    }
    this.formStatusTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    if (!this.isSettlementReady()) {
      const traceId = isProblemDetails(raw) ? raw.traceId : undefined;
      return traceId
        ? `An error occurred. Please try again. (Trace ID: ${traceId})`
        : 'An error occurred. Please try again.';
    }
    if (isProblemDetails(raw)) {
      return resolveErrorMessage(raw, raw.status, this.translate);
    }
    if (typeof raw === 'string') {
      return this.translate?.instant(raw) ?? raw;
    }
    return translateValidationErrorMessage({}, this.translate);
  });

  protected readonly emailDescribedBy = computed<string | null>(() => {
    this.formStatusTrigger();
    const ctrl = this.form.controls.email;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty)) {
      if (ctrl.errors?.['required']) {
        return 'forgot-email-required-error';
      }
      if (ctrl.errors?.['email']) {
        return 'forgot-email-format-error';
      }
      if (ctrl.errors?.['maxlength']) {
        return 'forgot-email-maxlength-error';
      }
      if (ctrl.errors?.['server'] && this.emailServerError()) {
        return 'forgot-email-server-error';
      }
    }
    return null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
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
        this.rawEmailError.set(null);
        this.rawFormError.set(null);
        this.pageLeaseId.set(null);
      }

      if (state === 'checking') {
        this.pageLeaseId.set(null);
        return;
      }

      if (state === 'authenticated') {
        this.form.reset();
        this.rawEmailError.set(null);
        this.rawFormError.set(null);
        this.pageLeaseId.set(null);
        return;
      }

      if (state === 'anonymous' && committedEpoch === epoch) {
        if (this.pageLeaseId() === null) {
          const candidateLeaseId = `forgot-${++forgotLeaseCounter}`;
          const granted = this.passwordRecoveryService.registerPageLease(
            candidateLeaseId,
            epoch,
            'forgot',
          );
          if (granted) {
            this.pageLeaseId.set(candidateLeaseId);
          } else {
            this.pageLeaseId.set(null);
          }
        }
      }
    });

    merge(this.form.events, this.form.controls.email.events)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.formStatusTrigger.update((n) => n + 1);
      });
  }

  /**
   * Initializes component lease and pre-fills email if retained in recovery context.
   */
  ngOnInit(): void {
    const existingEmail = this.passwordRecoveryService.recoveryEmail();
    if (existingEmail && !this.form.controls.email.value) {
      this.form.controls.email.setValue(existingEmail);
    }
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
   * Clears server error annotations when the user modifies email input.
   */
  onEmailInput(): void {
    if (this.rawEmailError() !== null) {
      this.rawEmailError.set(null);
    }
    if (this.rawFormError() !== null) {
      this.rawFormError.set(null);
    }
    if (this.form.controls.email.errors?.['server']) {
      const errors = { ...this.form.controls.email.errors };
      delete errors['server'];
      const remaining = Object.keys(errors).length > 0 ? errors : null;
      this.form.controls.email.setErrors(remaining);
    }
    this.formStatusTrigger.update((n) => n + 1);
  }

  /**
   * Synchronizes validation state when email input loses focus.
   */
  onEmailBlur(): void {
    this.formStatusTrigger.update((n) => n + 1);
  }

  /**
   * Submits the password reset code request for the provided email address.
   *
   * @returns {Promise<void>} Resolves when request handling finishes.
   */
  async onSubmit(): Promise<void> {
    const rawEmail = this.form.controls.email.value;
    const trimmedEmail = rawEmail.trim();

    if (trimmedEmail !== rawEmail) {
      this.form.controls.email.setValue(trimmedEmail);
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

    const result = await this.passwordRecoveryService.requestPasswordReset(trimmedEmail, leaseId);

    if (result.status === 'stale') {
      return;
    }

    if (result.status === 'success') {
      await this.router.navigate([ROUTES_REGISTRY.resetPassword.router]);
      return;
    }

    this.handleSubmissionError(result.error);
  }

  /**
   * Processes and displays handled or validation errors returned from the request service.
   *
   * @param error - The error thrown by HTTP client or interceptor.
   */
  private handleSubmissionError(error: unknown): void {
    if (error instanceof ValidationErrors) {
      const emailErr = error.validationErrors.find((e) => e.field?.toLowerCase() === 'email');
      if (emailErr) {
        this.rawEmailError.set(emailErr);
        this.form.controls.email.setErrors({
          ...this.form.controls.email.errors,
          server: true,
        });
        this.form.controls.email.markAsTouched();
        this.formStatusTrigger.update((n) => n + 1);
        return;
      }
      const otherErr = error.validationErrors.find((e) => e.field?.toLowerCase() !== 'email');
      this.rawFormError.set({
        status: 400,
        title: 'Bad Request',
        validationErrors: otherErr ? [otherErr] : error.validationErrors,
        traceId: error.traceId,
        errorCode: error.errorCode,
        detail: error.detail,
      });
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    if (isProblemDetails(error) && error.status === 400) {
      if (Array.isArray(error.validationErrors) && error.validationErrors.length > 0) {
        const emailErr = error.validationErrors.find((e) => e.field?.toLowerCase() === 'email');
        if (emailErr) {
          this.rawEmailError.set(emailErr);
          this.form.controls.email.setErrors({
            ...this.form.controls.email.errors,
            server: true,
          });
          this.form.controls.email.markAsTouched();
          this.formStatusTrigger.update((n) => n + 1);
          return;
        }
      }
      this.rawFormError.set(error);
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    // 409, 429, 5xx, or network errors are handled via global toast by error interceptor; feature avoids duplicated banner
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
      return;
    }

    if (isProblemDetails(error)) {
      this.rawFormError.set(error);
      this.formStatusTrigger.update((n) => n + 1);
      return;
    }

    this.rawFormError.set('Failed to request password reset code. Please try again.');
    this.formStatusTrigger.update((n) => n + 1);
  }
}
