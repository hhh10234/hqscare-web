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
import { UNKNOWN_ERROR_MESSAGE } from '@core/http/constants/http-error.constants';
import {
  HandledHttpError,
  isProblemDetails,
  resolveErrorMessage,
  translateValidationErrorMessage,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { resolveValidationControl } from '@core/http/utils/form-error.util';
import { LanguageService } from '@core/i18n/language.service';
import { isDictionaryObject, isNonEmptyDictionary } from '@core/i18n/utils/dictionary.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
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
  unmappedError?: FieldValidationErrorDescriptor;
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
  protected readonly rawError = signal<FormErrorDescriptor | null>(null);
  protected readonly rawIdentifierError = signal<FieldValidationErrorDescriptor | null>(null);
  protected readonly rawPasswordError = signal<FieldValidationErrorDescriptor | null>(null);
  protected readonly validationErrors = signal<ProblemDetails['validationErrors'] | null>(null);

  private cooldownTimer: ReturnType<typeof setInterval> | null = null;
  private draftRevision = 0;
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private isDestroyed = false;
  private readonly langChangeTrigger = signal(0);
  private readonly formStatusTrigger = signal(0);

  protected readonly forgotPasswordRoute = ROUTE_LINKS.forgotPassword.router;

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
   * Gives precedence to the required message when both errors are present.
   *
   * @returns {string | null} ID of the visible message, or null when no message is shown.
   */
  protected readonly identifierDescribedBy = computed(() => {
    this.formStatusTrigger();
    return this.visibleErrorId('identifier');
  });

  protected readonly passwordDescribedBy = computed(() => {
    this.formStatusTrigger();
    return this.visibleErrorId('password');
  });

  protected readonly identifierServerMessage = computed(() => {
    this.formStatusTrigger();
    const message: unknown = this.loginForm.controls.identifier.getError('server');
    return typeof message === 'string' ? message : null;
  });

  protected readonly passwordServerMessage = computed(() => {
    this.formStatusTrigger();
    const message: unknown = this.loginForm.controls.password.getError('server');
    return typeof message === 'string' ? message : null;
  });

  /**
   * Resolves the single rendered error of an interacted-with login control.
   * @param field - The identifier or password control.
   * @returns {string | null} ID of the required or server message, when visible.
   */
  private visibleErrorId(field: keyof LoginFormGroup): string | null {
    const control = this.loginForm.controls[field];
    if (!control.invalid || (!control.touched && !control.dirty)) return null;
    if (control.hasError('required')) return field + '-required-error';
    return control.hasError('server') ? field + '-server-error' : null;
  }

  /**
   * PassThrough configuration for p-password component.
   * Forwards ARIA attributes to the inner input element and enables keyboard
   * accessibility (Enter/Space toggle with focus retention) on the toggle icon.
   *
   * @returns PassThrough configuration object for p-password.
   */
  protected readonly passwordPt = computed(() => {
    const describedBy = this.passwordDescribedBy();
    const showLabel = this.showPasswordLabel();
    const hideLabel = this.hidePasswordLabel();

    const toggleClass =
      'w-7 h-7 p-1 m-0 mt-0 box-border cursor-pointer top-1/2 -translate-y-1/2 right-2 text-surface-500 hover:text-surface-900 dark:text-surface-400 dark:hover:text-surface-100 rounded focus:outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:focus-visible:outline-solid transition-colors duration-150 forced-colors:text-[ButtonText] forced-colors:focus-visible:outline-[Highlight] forced-colors:focus-visible:outline-solid';

    return {
      pcInputText: {
        root: {
          'aria-describedby': describedBy,
          'aria-invalid': describedBy ? 'true' : 'false',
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
        if (currentUrl !== ROUTE_LINKS.login.router) {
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

    if (err.unmappedError) {
      return translateValidationErrorMessage(err.unmappedError, this.translate);
    }

    return resolveErrorMessage(err.problem ?? null, err.problem?.status, this.translate);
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
        this.draftRevision++;
        this.rawError.set(null);
        if (this.rawIdentifierError()) {
          this.rawIdentifierError.set(null);
        }
      });

    this.loginForm.controls.password.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.draftRevision++;
        this.rawError.set(null);
        if (this.rawPasswordError()) {
          this.rawPasswordError.set(null);
        }
      });

    effect(() => {
      this.syncServerErrors();
    });
  }

  /**
   * Projects the current translated server messages onto the reactive form.
   * Preserves local validation when the dictionary changes or a field is edited.
   */
  private syncServerErrors(): void {
    const { identifier, password } = this.loginForm.controls;
    this.setServerError(identifier, this.identifierServerError());
    this.setServerError(password, this.passwordServerError());
  }

  /**
   * Updates only the server error entry and reveals a mapped field message.
   * @param control - The editable login field.
   * @param message - The safe translated message, or null when cleared.
   */
  private setServerError(control: FormControl<string>, message: string | null): void {
    if (message) {
      if (control.getError('server') !== message) {
        control.setErrors({ ...control.errors, server: message });
      }
      control.markAsTouched();
    } else if (control.hasError('server')) {
      const errors = { ...control.errors };
      delete errors['server'];
      control.setErrors(Object.keys(errors).length ? errors : null);
    }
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
    const revision = this.draftRevision;

    const identifier = this.loginForm.controls.identifier.value.trim();
    const password = this.loginForm.controls.password.value;

    try {
      const session = await this.authService.login({ identifier, password });
      if (session.mustChangePassword) {
        await this.router.navigateByUrl(ROUTE_LINKS.profile.router);
        return;
      }
      const rawReturnUrl: unknown = this.route.snapshot.queryParams['returnUrl'];
      const returnUrlStr = typeof rawReturnUrl === 'string' ? rawReturnUrl : null;
      const target = sanitizeReturnUrl(returnUrlStr) ?? ROUTE_LINKS.overview.router;
      await this.router.navigateByUrl(target);
    } catch (err: unknown) {
      if (this.isDestroyed) return;
      if (err instanceof HandledHttpError) {
        // Error already toasted globally (rate limit 429, 403 lockouts, 5xx, network error).
        // Form does not display duplicate banner.
        if (typeof err.retryAfter === 'number') {
          if (err.retryAfter > 0) {
            this.startCooldown(err.retryAfter);
          } else {
            this.clearCooldown();
          }
        }
        return;
      }
      if (
        revision !== this.draftRevision ||
        err instanceof SessionDiscardedError ||
        err instanceof AttemptCancelledError
      )
        return;
      if (err instanceof ValidationErrors) {
        this.applyValidationErrors(err);
      } else if (isProblemDetails(err)) {
        if (
          err.status === 400 &&
          (err.validationErrors?.length || Object.keys(err.errors ?? {}).length)
        ) {
          this.applyValidationErrors(err);
        } else {
          this.rawError.set({ type: 'problem', problem: err });
        }
      } else {
        this.rawError.set({ type: 'unknown' });
      }
    } finally {
      if (!this.isDestroyed) this.isSubmitting.set(false);
    }
  }

  /**
   * Shows validation at editable login fields and reports the rest in the login message.
   * @param error - Structured validation response with diagnostic metadata.
   */
  private applyValidationErrors(error: ProblemDetails): void {
    const entries = error.validationErrors ?? [];
    this.validationErrors.set(entries);
    const { identifier, password } = this.loginForm.controls;
    const structuredFields = new Set(entries.map((item) => item.field));
    const dictionaryOnly = Object.keys(error.errors ?? {})
      .filter((field) => !structuredFields.has(field))
      .map((field) => ({ field }));
    let unmappedError: FieldValidationErrorDescriptor | undefined;
    for (const item of [...entries, ...dictionaryOnly]) {
      const path = item.field === 'username' ? 'identifier' : (item.field ?? '');
      const control = resolveValidationControl(this.loginForm, path);
      if (control === identifier) {
        this.rawIdentifierError.update((current) => current ?? item);
      } else if (control === password) {
        this.rawPasswordError.update((current) => current ?? item);
      } else {
        unmappedError ??= item;
      }
    }
    if (unmappedError) {
      this.rawError.set({ type: 'problem', problem: error, unmappedError });
    }
    this.syncServerErrors();
  }
}
