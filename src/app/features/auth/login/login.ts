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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ProblemDetails } from '@api/models/problem-details';
import { AuthService } from '@core/auth/auth.service';
import { AttemptCancelledError, SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import {
  TRACE_ID_SUFFIX_TEMPLATE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import {
  HandledHttpError,
  isProblemDetails,
  resolveErrorMessage,
  translateValidationErrorMessage,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { HttpTimeoutError } from '@core/utils/async-timeout.util';
import { LanguageService } from '@core/i18n/language.service';
import { isDictionaryObject, isNonEmptyDictionary } from '@core/i18n/utils/dictionary.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { sanitizeReturnUrl } from '@core/routing/utils/return-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppInputTextComponent } from '@shared/components/app-input-text/app-input-text';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { merge, of, Subscription } from 'rxjs';
import { catchError, take, timeout } from 'rxjs/operators';
import { PasswordRecoveryService } from '../password-recovery/services/password-recovery.service';

export interface LoginFormGroup {
  identifier: FormControl<string>;
  password: FormControl<string>;
}

export interface FormErrorDescriptor {
  type: 'problem' | 'unknown';
  problem?: ProblemDetails | null;
  unmappedErrors?: { field?: string; code?: string; message?: string }[];
}

export interface FieldValidationErrorDescriptor {
  field?: string;
  code?: string;
  message?: string;
}

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    AppInputTextComponent,
    Message,
    Password,
    AppFormLabelComponent,
  ],
  templateUrl: './login.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block min-h-screen w-full',
  },
})
export class Login implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly languageService = inject(LanguageService, { optional: true });
  private readonly messageService = inject(MessageService);
  private readonly passwordRecoveryService = inject(PasswordRecoveryService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly siteIdentity = SITE_IDENTITY;

  protected readonly loginForm = new FormGroup<LoginFormGroup>({
    identifier: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  protected readonly isSubmitting = signal(false);
  protected readonly cooldownSeconds = signal(0);
  protected readonly formTraceId = signal<string | null>(null);
  protected readonly rawError = signal<FormErrorDescriptor | null>(null);
  protected readonly rawIdentifierError = signal<FieldValidationErrorDescriptor | null>(null);
  protected readonly rawPasswordError = signal<FieldValidationErrorDescriptor | null>(null);
  protected readonly validationErrors = signal<ProblemDetails['validationErrors'] | null>(null);
  protected readonly isCopied = signal(false);

  private cooldownTimer: ReturnType<typeof setInterval> | null = null;
  private copyTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private isDestroyed = false;
  private readonly langChangeTrigger = signal(0);
  private readonly formStatusTrigger = signal(0);

  protected readonly forgotPasswordRoute = ROUTES_REGISTRY.forgotPassword.router;

  private static loginMountCounter = 0;
  private loginLeaseId = '';
  private loginSessionEpoch = 0;
  private noticeTicketInvalidated = false;
  private noticeSub?: Subscription;

  /**
   * Computed label for the show password action on Password toggle icon.
   * Tracks language change triggers, last settlement, and active language.
   *
   * @returns {string} Translated 'Show password' label or fallback.
   */
  protected readonly showPasswordLabel = computed(() => {
    this.langChangeTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    return this.translate?.instant('Show password') ?? 'Show password';
  });

  /**
   * Computed label for the hide password action on Password toggle icon.
   * Tracks language change triggers, last settlement, and active language.
   *
   * @returns {string} Translated 'Hide password' label or fallback.
   */
  protected readonly hidePasswordLabel = computed(() => {
    this.langChangeTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();
    return this.translate?.instant('Hide password') ?? 'Hide password';
  });

  /**
   * Computed ARIA described-by attribute for the identifier input.
   * Tracks form status trigger, valid state, and errors to return a space-separated
   * list of error element IDs currently rendered in the DOM, or null when clean.
   *
   * @returns {string | null} Space-separated error IDs, or null if untouched/pristine or valid.
   */
  protected readonly identifierDescribedBy = computed(() => {
    this.formStatusTrigger();
    const isTouchedOrDirty =
      this.loginForm.controls.identifier.touched || this.loginForm.controls.identifier.dirty;
    const isInvalid = this.loginForm.controls.identifier.invalid;
    if (!isInvalid || !isTouchedOrDirty) {
      return null;
    }
    const ids: string[] = [];
    if (this.loginForm.controls.identifier.errors?.['required']) {
      ids.push('identifier-required-error');
    }
    if (this.loginForm.controls.identifier.errors?.['server']) {
      ids.push('identifier-server-error');
    }
    return ids.length > 0 ? ids.join(' ') : null;
  });

  /**
   * PassThrough configuration for p-password component.
   * Forwards ARIA attributes to the inner input element and enables keyboard
   * accessibility (Enter/Space toggle with focus retention) on the toggle icon.
   *
   * @returns PassThrough configuration object for p-password.
   */
  protected readonly passwordPt = computed(() => {
    this.formStatusTrigger();
    const isTouched = this.loginForm.controls.password.touched;
    const isDirty = this.loginForm.controls.password.dirty;
    const isTouchedOrDirty = isTouched || isDirty;
    const isInvalid = this.loginForm.controls.password.invalid;
    const hasError = isInvalid && isTouchedOrDirty;

    const passwordErrorIds: string[] = [];
    if (hasError && this.loginForm.controls.password.errors?.['required']) {
      passwordErrorIds.push('password-required-error');
    }
    if (hasError && this.loginForm.controls.password.errors?.['server']) {
      passwordErrorIds.push('password-server-error');
    }
    const describedBy = passwordErrorIds.length > 0 ? passwordErrorIds.join(' ') : null;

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

  /**
   * Computed flag indicating whether form submission is currently disabled.
   * Disables submission while an active submit request is in-flight or during rate limit cooldown.
   *
   * @returns {boolean} True if submitting or in cooldown, otherwise false.
   */
  protected readonly isSubmitDisabled = computed(() => {
    return this.isSubmitting() || this.cooldownSeconds() > 0;
  });

  /**
   * Checks whether the active translation dictionary is loaded and ready for rendering error messages.
   * Handles optional LanguageService, resets during pending settlement, requires non-empty dictionary for vi,
   * and accepts empty dictionary {} for en only after successful settlement.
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
   * Clears the active rate limit cooldown countdown timer and resets cooldownSeconds to zero.
   */
  private clearCooldown(): void {
    if (this.cooldownTimer !== null) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
    this.cooldownSeconds.set(0);
  }

  /**
   * Clears the active copy feedback timeout if one is pending.
   */
  private clearCopyTimeout(): void {
    if (this.copyTimeoutId !== null) {
      clearTimeout(this.copyTimeoutId);
      this.copyTimeoutId = null;
    }
  }

  /**
   * Handles keyboard activation (Enter or Space) on PrimeNG Password toggle icons.
   * Safely dispatches a synthetic click on the element, captures the stable p-password host
   * before DOM detachment, and restores focus to the newly rendered toggle icon via afterNextRender.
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

    // Capture stable host reference BEFORE DOM detachment
    const host = target.closest('p-password');
    if (!host) {
      return;
    }

    // Dispatch synthetic click on the Element target without type-casting
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    // Cancel any pending focus render callback
    this.pendingFocusRenderRef?.destroy();

    // Schedule focus restoration via Angular render lifecycle hook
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
   * Initializes component mount identity, consumes one-time password reset success ticket,
   * and coordinates localized success toast display upon language settlement.
   */
  public ngOnInit(): void {
    this.loginLeaseId = 'login-' + ++Login.loginMountCounter;
    this.loginSessionEpoch = this.authService.currentEpoch ?? 1;
    this.noticeTicketInvalidated = false;

    const ticket = this.passwordRecoveryService?.consumeSuccessNotice();
    if (!ticket) {
      return;
    }

    const currentLeaseId = this.loginLeaseId;
    const waitForLang$ = this.languageService
      ? this.languageService.waitForSettlement()
      : of({ status: 'target-success' as const, lang: 'vi' as const, requestId: 1 });

    this.noticeSub = waitForLang$
      .pipe(
        take(1),
        timeout({ first: 3000, with: () => of(null) }),
        catchError(() => of(null)),
      )
      .subscribe((settlement) => {
        if (!settlement || settlement.status === 'all-failed') {
          return;
        }
        if (this.isDestroyed || this.noticeTicketInvalidated) {
          return;
        }
        if (this.loginLeaseId !== currentLeaseId) {
          return;
        }
        if (Date.now() - ticket.createdAt > 5000) {
          return;
        }
        if (this.authService.sessionState && this.authService.sessionState() !== 'anonymous') {
          return;
        }
        if (this.authService.currentEpoch !== ticket.originEpoch) {
          return;
        }
        const currentUrl = this.router.url.split('?')[0];
        if (currentUrl !== ROUTES_REGISTRY.login.router) {
          return;
        }

        const summary = this.translate?.instant(ticket.summaryKey) ?? ticket.summaryKey;
        const detail = this.translate?.instant(ticket.detailKey) ?? ticket.detailKey;
        this.messageService.add({
          severity: 'success',
          summary,
          detail,
        });
      });
  }

  /**
   * Handles the blur event on the identifier input field to synchronize reactive validation state.
   */
  protected onIdentifierBlur(): void {
    this.formStatusTrigger.update((n) => n + 1);
  }

  /**
   * Handles the blur event on the password input field to synchronize reactive validation state.
   */
  protected onPasswordBlur(): void {
    this.formStatusTrigger.update((n) => n + 1);
  }

  /**
   * Copies the active trace ID to the user's clipboard and manages temporary visual feedback.
   * Safely handles missing clipboard API, rejections, trace ID changes, and component destruction.
   *
   * @returns {Promise<void>} A promise resolving when copy handling completes.
   */
  protected async copyTraceId(): Promise<void> {
    const traceId = this.formTraceId();
    if (!traceId) {
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }

    try {
      await navigator.clipboard.writeText(traceId);
      if (this.isDestroyed || this.formTraceId() !== traceId) {
        return;
      }
      this.clearCopyTimeout();
      this.isCopied.set(true);
      this.copyTimeoutId = setTimeout(() => {
        if (!this.isDestroyed) {
          this.isCopied.set(false);
        }
      }, 2000);
    } catch {
      // Silently ignore clipboard write errors without setting isCopied to true
    }
  }

  /**
   * Starts the rate limit countdown timer with the specified duration in seconds.
   *
   * @param seconds - The countdown duration in seconds.
   */
  private startCooldown(seconds: number): void {
    this.clearCooldown();
    this.cooldownSeconds.set(seconds);
    this.cooldownTimer = setInterval(() => {
      const current = this.cooldownSeconds();
      if (current <= 1) {
        this.clearCooldown();
      } else {
        this.cooldownSeconds.set(current - 1);
      }
    }, 1000);
  }

  protected readonly identifierServerError = computed(() => {
    this.langChangeTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();

    if (!this.isSettlementReady()) {
      return null;
    }

    const vErr = this.rawIdentifierError();
    if (!vErr) return null;
    return translateValidationErrorMessage(vErr, this.translate);
  });

  protected readonly passwordServerError = computed(() => {
    this.langChangeTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();

    if (!this.isSettlementReady()) {
      return null;
    }

    const vErr = this.rawPasswordError();
    if (!vErr) return null;
    return translateValidationErrorMessage(vErr, this.translate);
  });

  protected readonly errorMessage = computed(() => {
    this.langChangeTrigger();
    this.languageService?.lastSettlement();
    this.languageService?.currentLang();

    if (!this.isSettlementReady()) {
      return null;
    }

    const err = this.rawError();
    if (!err) return null;

    if (err.type === 'unknown') {
      return this.translate?.instant(UNKNOWN_ERROR_MESSAGE) ?? UNKNOWN_ERROR_MESSAGE;
    }

    if (err.unmappedErrors && err.unmappedErrors.length > 0) {
      const msgs = err.unmappedErrors.map((vErr) =>
        translateValidationErrorMessage(vErr, this.translate),
      );
      let msg = msgs.join('. ');
      if (err.problem?.traceId) {
        const traceSuffix = this.translate?.instant(TRACE_ID_SUFFIX_TEMPLATE, {
          traceId: err.problem.traceId,
        });
        if (traceSuffix) {
          msg += traceSuffix;
        }
      }
      return msg;
    }

    return resolveErrorMessage(err.problem ?? null, null, this.translate);
  });

  constructor() {
    this.loginSessionEpoch = this.authService.currentEpoch ?? 1;

    const sessionStateSignal = this.authService.sessionState;
    if (sessionStateSignal) {
      effect(() => {
        const state = sessionStateSignal();
        const epoch = this.authService.currentEpoch;
        if (state !== 'anonymous' || epoch !== this.loginSessionEpoch) {
          this.noticeTicketInvalidated = true;
          this.noticeSub?.unsubscribe();
        }
      });
    }

    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.noticeTicketInvalidated = true;
      this.noticeSub?.unsubscribe();
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
      this.clearCopyTimeout();
      this.clearCooldown();
    });

    this.translate?.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.langChangeTrigger.update((n) => n + 1);
    });
    this.translate?.onTranslationChange?.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.langChangeTrigger.update((n) => n + 1);
    });

    merge(
      this.loginForm.events,
      this.loginForm.controls.identifier.events,
      this.loginForm.controls.password.events,
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.formStatusTrigger.update((n) => n + 1);
      });

    this.loginForm.controls.identifier.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.rawIdentifierError()) {
          this.rawIdentifierError.set(null);
        }
      });

    this.loginForm.controls.password.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.rawPasswordError()) {
          this.rawPasswordError.set(null);
        }
      });

    effect(() => {
      this.formTraceId();
      this.clearCopyTimeout();
      this.isCopied.set(false);
    });

    effect(() => {
      const userMsg = this.identifierServerError();
      if (userMsg) {
        this.loginForm.controls.identifier.setErrors({ server: userMsg });
        this.loginForm.controls.identifier.markAsTouched();
      } else if (this.loginForm.controls.identifier.hasError('server')) {
        const errors = { ...this.loginForm.controls.identifier.errors };
        delete errors['server'];
        this.loginForm.controls.identifier.setErrors(
          Object.keys(errors).length > 0 ? errors : null,
        );
      }
    });

    effect(() => {
      const passMsg = this.passwordServerError();
      if (passMsg) {
        this.loginForm.controls.password.setErrors({ server: passMsg });
        this.loginForm.controls.password.markAsTouched();
      } else if (this.loginForm.controls.password.hasError('server')) {
        const errors = { ...this.loginForm.controls.password.errors };
        delete errors['server'];
        this.loginForm.controls.password.setErrors(Object.keys(errors).length > 0 ? errors : null);
      }
    });
  }

  /**
   * Handles form submission with a trimmed username-or-email identifier and unchanged password, then navigates to the returnUrl.
   * Catches and formats validation errors, HTTP errors, rate limit responses, and temporary/permanent account lockouts.
   *
   * @returns {Promise<void>} A promise resolving when login processing and navigation complete.
   */
  public async onSubmit(): Promise<void> {
    if (!this.isSubmitDisabled()) {
      const control = this.loginForm.controls.identifier;
      const identifier = control.value.trim();
      if (identifier !== control.value) control.setValue(identifier);
    }
    // Submit gate: Immediately block handler if submitting or in active cooldown (FE-AUTH-009)
    // Prevents both Enter key and programmatic invocation during rate limit cooldown
    if (this.isSubmitDisabled() || this.loginForm.invalid) {
      if (this.loginForm.invalid) {
        this.loginForm.markAllAsTouched();
      }
      return;
    }

    this.isSubmitting.set(true);
    this.rawError.set(null);
    this.rawIdentifierError.set(null);
    this.rawPasswordError.set(null);
    this.validationErrors.set(null);
    this.formTraceId.set(null);

    const identifier = this.loginForm.controls.identifier.value.trim();
    const password = this.loginForm.controls.password.value;

    try {
      const session = await this.authService.login({ identifier, password });
      if (session.mustChangePassword) {
        await this.router.navigateByUrl(ROUTES_REGISTRY.profile.router);
        return;
      }
      const rawReturnUrl: unknown = this.route.snapshot.queryParams['returnUrl'];
      const returnUrlStr = typeof rawReturnUrl === 'string' ? rawReturnUrl : null;
      const target = sanitizeReturnUrl(returnUrlStr) ?? ROUTES_REGISTRY.home.router;
      await this.router.navigateByUrl(target);
    } catch (err: unknown) {
      if (err instanceof ValidationErrors) {
        this.validationErrors.set(err.validationErrors);
        this.formTraceId.set(err.traceId ?? null);
        const unmappedErrors: FieldValidationErrorDescriptor[] = [];
        const isReady = this.isSettlementReady();

        for (const vErr of err.validationErrors) {
          const field = vErr.field?.toLowerCase();
          const msg = isReady ? translateValidationErrorMessage(vErr, this.translate) : null;
          if (field === 'identifier' || field === 'username') {
            this.rawIdentifierError.set(vErr);
            if (msg) {
              this.loginForm.controls.identifier.setErrors({ server: msg });
              this.loginForm.controls.identifier.markAsTouched();
            }
          } else if (field === 'password') {
            this.rawPasswordError.set(vErr);
            if (msg) {
              this.loginForm.controls.password.setErrors({ server: msg });
              this.loginForm.controls.password.markAsTouched();
            }
          } else {
            unmappedErrors.push(vErr);
          }
        }

        if (unmappedErrors.length > 0) {
          this.rawError.set({
            type: 'problem',
            problem: { traceId: err.traceId, errorCode: err.errorCode, detail: err.detail },
            unmappedErrors,
          });
        }
      } else if (err instanceof HandledHttpError) {
        // Error already toasted globally (rate limit 429, 403 lockouts, 5xx, network error).
        // Form does not display duplicate banner.
        if (typeof err.retryAfter === 'number') {
          if (err.retryAfter > 0) {
            this.startCooldown(err.retryAfter);
          } else {
            this.clearCooldown();
          }
        }
      } else if (isProblemDetails(err)) {
        // Form-level business error (e.g. 401 User.InvalidCredentials or 400 without validationErrors)
        this.formTraceId.set(err.traceId ?? null);
        this.rawError.set({
          type: 'problem',
          problem: err,
        });
      } else if (err instanceof SessionDiscardedError) {
        // Session discarded due to epoch mismatch or revocation: suppress side effects (no-op)
      } else if (err instanceof AttemptCancelledError) {
        // Submission attempt cancelled by newer attempt: no-op
      } else if (err instanceof HttpTimeoutError) {
        this.rawError.set({ type: 'unknown' });
      } else {
        this.rawError.set({ type: 'unknown' });
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
