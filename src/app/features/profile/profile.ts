import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  WritableSignal,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { UserProfileResponse as UserProfileDto } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { getRoleDisplayKey } from '@core/auth/utils/role-label.util';
import { passwordRuleStatus } from '@core/auth/utils/password-policy.util';
import {
  FeatureError,
  featureError,
  resolveValidationControl,
} from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ProfileService } from '@core/profile/profile.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { trimmedField } from '@shared/utils/trimmed-field.util';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { Tag } from 'primeng/tag';
import { MyAccountService } from './services/my-account.service';
import {
  PROFILE_FIELD_ERRORS,
  PROFILE_PHONE_PATTERN,
  emailForm,
  passwordForm,
  personalForm,
  personalPayload,
  profileFieldError,
} from './utils/profile-form.util';

/** Steps of the recovery email change flow. */
type EmailStep = 'idle' | 'request' | 'confirm';

@Component({
  selector: 'app-profile',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    AppFormLabelComponent,
    Button,
    InputText,
    Message,
    Password,
    Tag,
  ],
  templateUrl: './profile.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile {
  private readonly service = inject(MyAccountService);
  private readonly sharedProfile = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly revisions = new WeakMap<AbstractControl, number>();
  private sequence = 0;
  protected readonly verificationCode = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\d{6}$/)],
  });
  protected readonly verificationRequested = signal(false);
  protected readonly verifying = signal(false);
  protected readonly verificationError = signal<FeatureError | null>(null);
  protected readonly personal = personalForm(false);
  protected readonly password = passwordForm();
  protected readonly email = emailForm();
  protected readonly profile = signal<UserProfileDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<FeatureError | null>(null);
  protected readonly savingPersonal = signal(false);
  protected readonly personalError = signal<FeatureError | null>(null);
  protected readonly personalNotice = signal('');
  protected readonly savingPassword = signal(false);
  protected readonly passwordError = signal<FeatureError | null>(null);
  protected readonly passwordChanged = signal(false);
  protected readonly externalEmailCode = signal(false);
  protected readonly emailStep = signal<EmailStep>('idle');
  protected readonly savingEmail = signal(false);
  protected readonly emailError = signal<FeatureError | null>(null);
  protected readonly emailNotice = signal('');
  protected readonly passwordRules = signal(passwordRuleStatus(''));
  protected readonly formTick = signal(0);
  protected readonly isOwner = computed(() => this.profile()?.role === 'OrchardOwner');
  protected readonly mustChangePassword = computed(
    () => this.profile()?.mustChangePassword === true,
  );
  protected readonly roleLabel = computed(() => getRoleDisplayKey(this.profile()?.role));
  protected readonly initials = computed(() => {
    const words = (this.profile()?.fullName ?? '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return '';
    const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
    return (words[0].charAt(0) + last).toUpperCase();
  });

  constructor() {
    for (const form of [this.personal, this.password, this.email])
      form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.verificationCode.events
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.formTick.update((n) => n + 1));
    this.trackDraft(this.personal, this.personalError);
    this.trackDraft(this.password, this.passwordError);
    this.trackDraft(this.email, this.emailError);
    this.verificationCode.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.revisions.set(
        this.verificationCode,
        (this.revisions.get(this.verificationCode) ?? 0) + 1,
      );
      this.verificationError.set(null);
    });
    this.personal.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.personalNotice.set(''));
    this.password.controls.newPassword.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.passwordRules.set(passwordRuleStatus(value)));
    void this.load();
  }

  /**
   * Removes a field's server error as soon as that field changes.
   * @param form - Profile form to observe.
   * @param errors - Error state for the form.
   */
  private trackDraft(
    form: typeof this.personal | typeof this.password | typeof this.email,
    errors: WritableSignal<FeatureError | null>,
  ): void {
    for (const [field, control] of Object.entries(form.controls)) {
      control.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
        this.revisions.set(form, (this.revisions.get(form) ?? 0) + 1);
        errors.update((failure) => {
          if (!failure || failure.conflict) return failure;
          const fields = { ...failure.fields };
          delete fields[field];
          return Object.keys(fields).length ? { ...failure, fields } : null;
        });
      });
    }
  }

  /**
   * Captures the draft, record and session owning this request.
   * @param control - Form or standalone control submitted by the action.
   * @returns Whether the request still belongs to the active draft.
   */
  private captureDraft(control: AbstractControl): () => boolean {
    const revision = this.revisions.get(control);
    const record = this.profile();
    const emailStep = this.emailStep();
    const epoch = this.auth.sessionEpoch?.();
    return () =>
      !this.destroy.destroyed &&
      this.revisions.get(control) === revision &&
      this.profile() === record &&
      (control !== this.email || this.emailStep() === emailStep) &&
      this.auth.sessionEpoch?.() === epoch;
  }

  /**
   * Routes actionable errors to visible controls and one toast for the remainder.
   * @param error - Rejection of the current action.
   * @param owns - Whether the action still owns the form.
   * @param editable - Checks that a path belongs to an editable, rendered field.
   * @param keepConflict - Preserves the conflict state, so the section offers the reload action.
   * @returns Failure state needed for inline validation or conflict recovery.
   */
  private presentFailure(
    error: unknown,
    owns: () => boolean,
    editable: (path: string) => boolean,
    keepConflict = false,
  ): FeatureError | null {
    if (!owns()) return null;
    const failure = featureError(error, PROFILE_FIELD_ERRORS);
    if (!failure) return null;
    if (failure.status === 409 || failure.conflict) {
      this.modalToast.show({ key: failure.key, owns });
      return keepConflict && failure.conflict ? { ...failure, fields: {} } : null;
    }
    if (failure.status !== 400 && Object.keys(failure.fields).length === 0) return failure;
    const fields = Object.fromEntries(
      Object.entries(failure.fields).filter(([path]) => editable(path)),
    );
    if (
      failure.hasUnmapped ||
      Object.keys(fields).length === 0 ||
      Object.keys(fields).length !== Object.keys(failure.fields).length
    )
      this.modalToast.show({ key: failure.key, owns });
    return Object.keys(fields).length ? { ...failure, fields } : null;
  }

  /**
   * Loads the profile and resets the personal form to it.
   * @returns {Promise<void>} Completion of the profile request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const value = await this.service.get();
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.apply(value);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence)
        this.loadError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Applies a profile snapshot and the role-specific phone rule.
   * @param value - Profile returned by the backend.
   */
  private apply(value: UserProfileDto): void {
    this.profile.set(value);
    this.auth.setMustChangePassword?.(Boolean(value.mustChangePassword));
    this.personal.controls.phoneNumber.setValidators(
      trimmedField({
        max: 20,
        required: value.role === 'OrchardOwner',
        pattern: PROFILE_PHONE_PATTERN,
      }),
    );
    this.personal.reset({ fullName: value.fullName, phoneNumber: value.phoneNumber ?? '' });
    this.personalError.set(null);
  }

  /**
   * Resolves the visible error for a field of one of the profile forms.
   * @param form - Which form the field belongs to.
   * @param field - Control name.
   * @returns {string | null} English i18n key, or null.
   */
  protected fieldError(form: 'personal' | 'password' | 'email', field: string): string | null {
    const group: AbstractControl =
      form === 'personal' ? this.personal : form === 'password' ? this.password : this.email;
    const server =
      form === 'personal'
        ? this.personalError()
        : form === 'password'
          ? this.passwordError()
          : this.emailError();
    const control = group.get(field);
    if (!control) return null;
    const local = profileFieldError(control, field);
    if (local) return local;
    if (
      !local &&
      form === 'password' &&
      field === 'confirmPassword' &&
      group.hasError('mismatch') &&
      (control.touched || control.dirty)
    )
      return 'Passwords do not match.';
    return server?.fields[field] ?? null;
  }

  /**
   * Saves full name and phone with the version that was read.
   * @returns {Promise<void>} Completion of save and reload.
   */
  protected async savePersonal(): Promise<void> {
    const current = this.profile();
    if (!current || this.savingPersonal() || this.loading()) return;
    this.personal.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.personal.invalid) return;
    if (!this.personal.dirty) {
      this.personalNotice.set('No changes to save.');
      return;
    }
    this.savingPersonal.set(true);
    this.personalError.set(null);
    const owns = this.captureDraft(this.personal);
    try {
      await this.service.update({ body: personalPayload(this.personal, current.rowVersion) });
      if (this.destroy.destroyed) return;
      await this.load();
      this.sharedProfile.reload();
      this.personalNotice.set('Your profile has been updated.');
    } catch (error: unknown) {
      if (owns())
        this.personalError.set(
          this.presentFailure(
            error,
            owns,
            (path) => !!resolveValidationControl(this.personal, path),
            true,
          ),
        );
    } finally {
      if (!this.destroy.destroyed) this.savingPersonal.set(false);
    }
  }

  /**
   * Restores the personal form to the last loaded profile.
   */
  protected discardPersonal(): void {
    const current = this.profile();
    if (current) this.apply(current);
  }

  /**
   * Changes the password; on success the user must sign in again.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async changePassword(): Promise<void> {
    if (this.savingPassword()) return;
    this.password.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.password.invalid) return;
    const raw = this.password.getRawValue();
    this.savingPassword.set(true);
    this.passwordError.set(null);
    const owns = this.captureDraft(this.password);
    try {
      await this.service.changePassword({
        body: { currentPassword: raw.currentPassword, newPassword: raw.newPassword },
      });
      if (this.destroy.destroyed) return;
      this.password.reset();
      this.passwordChanged.set(true);
      this.auth.setMustChangePassword?.(false);
    } catch (error: unknown) {
      if (owns())
        this.passwordError.set(
          this.presentFailure(
            error,
            owns,
            (path) => !!resolveValidationControl(this.password, path),
          ),
        );
    } finally {
      if (!this.destroy.destroyed) this.savingPassword.set(false);
    }
  }

  /**
   * Ends the revoked session and returns to the sign-in page.
   * @returns {Promise<void>} Completion of logout and navigation.
   */
  protected async signInAgain(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl(ROUTE_LINKS.login.router);
  }

  /**
   * Requests a separate code for the current mailbox, without accepting a client email.
   * @returns {Promise<void>} Completion of request.
   */
  protected async requestVerification(): Promise<void> {
    const current = this.profile();
    if (!current || this.verifying() || this.mustChangePassword()) return;
    this.verifying.set(true);
    this.verificationError.set(null);
    const owns = this.captureDraft(this.verificationCode);
    try {
      await this.service.requestVerification(current.rowVersion);
      if (!this.destroy.destroyed) this.verificationRequested.set(true);
    } catch (error: unknown) {
      if (owns()) this.verificationError.set(this.presentFailure(error, owns, () => false, true));
    } finally {
      if (!this.destroy.destroyed) this.verifying.set(false);
    }
  }
  /**
   * Resolves any visible client-side error for the current-email verification code input.
   * @returns {string | null} Error translation key when touched/dirty and invalid.
   */
  protected verificationCodeError(): string | null {
    return (
      profileFieldError(this.verificationCode, 'code') ??
      this.verificationError()?.fields['code'] ??
      null
    );
  }

  /**
   * Confirms the current mailbox and refreshes the verified status and version.
   * @returns {Promise<void>} Completion of verification and reload.
   */
  protected async confirmVerification(): Promise<void> {
    const current = this.profile();
    this.verificationCode.markAsTouched();
    this.formTick.update((n) => n + 1);
    if (!current || this.verifying() || this.verificationCode.invalid || this.mustChangePassword())
      return;
    this.verifying.set(true);
    this.verificationError.set(null);
    const owns = this.captureDraft(this.verificationCode);
    try {
      await this.service.confirmVerification(this.verificationCode.value, current.rowVersion);
      if (this.destroy.destroyed) return;
      this.verificationRequested.set(false);
      this.verificationCode.reset('');
      await this.load();
      this.sharedProfile.reload();
    } catch (error: unknown) {
      if (owns())
        this.verificationError.set(
          this.presentFailure(
            error,
            owns,
            (path) => path === 'code' && this.verificationCode.enabled,
            true,
          ),
        );
    } finally {
      if (!this.destroy.destroyed) this.verifying.set(false);
    }
  }
  /**
   * Loads the latest profile version after an email action hit a version conflict. A code the owner
   * requested belongs to the old version and has to be sent again; one sent by the cooperative stays
   * valid, so it is kept.
   * @returns {Promise<void>} Completion of the profile request.
   */
  protected async reloadForEmail(): Promise<void> {
    if (this.loading() || this.verifying() || this.savingEmail()) return;
    this.verificationRequested.set(false);
    this.verificationCode.reset('');
    this.verificationError.set(null);
    if (this.emailStep() === 'confirm' && !this.externalEmailCode()) {
      this.email.controls.code.reset('');
      this.emailStep.set('request');
    }
    this.emailError.set(null);
    await this.load();
  }

  /** Opens confirmation of an email code already sent by the cooperative. */
  protected confirmExistingEmailCode(): void {
    this.externalEmailCode.set(true);
    this.email.reset();
    this.emailError.set(null);
    this.emailStep.set('confirm');
  }

  /**
   * Starts the recovery email change flow.
   */
  protected startEmailChange(): void {
    this.externalEmailCode.set(false);
    this.email.reset();
    this.emailError.set(null);
    this.emailNotice.set('');
    this.emailStep.set('request');
  }

  /**
   * Cancels the recovery email change flow.
   */
  protected cancelEmailChange(): void {
    if (this.savingEmail()) return;
    this.email.reset();
    this.emailError.set(null);
    this.emailStep.set('idle');
  }

  /**
   * Sends a verification code to the new email address.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async requestEmailCode(): Promise<void> {
    const current = this.profile();
    const control = this.email.controls.email;
    if (!current || this.savingEmail()) return;
    control.markAsTouched();
    this.formTick.update((n) => n + 1);
    if (control.invalid) return;
    this.savingEmail.set(true);
    this.emailError.set(null);
    const owns = this.captureDraft(this.email);
    try {
      await this.service.requestEmailChange({
        body: { email: control.value.trim().toLowerCase(), rowVersion: current.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.email.controls.code.reset('');
      this.emailStep.set('confirm');
    } catch (error: unknown) {
      if (owns())
        this.emailError.set(
          this.presentFailure(
            error,
            owns,
            (path) => path === 'email' && !!resolveValidationControl(this.email, path),
            true,
          ),
        );
    } finally {
      if (!this.destroy.destroyed) this.savingEmail.set(false);
    }
  }

  /**
   * Confirms the new email with the six-digit code, then reloads the profile.
   * @returns {Promise<void>} Completion of confirmation and reload.
   */
  protected async confirmEmail(): Promise<void> {
    const current = this.profile();
    if (!current || this.savingEmail()) return;
    this.email.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.email.invalid) return;
    const raw = this.email.getRawValue();
    this.savingEmail.set(true);
    this.emailError.set(null);
    const owns = this.captureDraft(this.email);
    try {
      await this.service.confirmEmailChange({
        body: {
          email: raw.email.trim().toLowerCase(),
          code: raw.code.trim(),
          rowVersion: current.rowVersion,
        },
      });
      if (this.destroy.destroyed) return;
      this.emailStep.set('idle');
      this.email.reset();
      await this.load();
      this.sharedProfile.reload();
      this.emailNotice.set('Your recovery email has been changed.');
    } catch (error: unknown) {
      if (owns())
        this.emailError.set(
          this.presentFailure(
            error,
            owns,
            (path) => !!resolveValidationControl(this.email, path),
            true,
          ),
        );
    } finally {
      if (!this.destroy.destroyed) this.savingEmail.set(false);
    }
  }
}
