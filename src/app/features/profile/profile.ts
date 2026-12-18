import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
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
    this.personal.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.personalError()?.conflict) this.personalError.set(null);
      this.personalNotice.set('');
    });
    this.password.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.passwordError.set(null);
    });
    this.password.controls.newPassword.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.passwordRules.set(passwordRuleStatus(value)));
    void this.load();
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
    if (server?.fields?.[field]) return server.fields[field];
    if (
      !local &&
      form === 'password' &&
      field === 'confirmPassword' &&
      group.hasError('mismatch') &&
      (control.touched || control.dirty)
    )
      return 'Passwords do not match.';
    return local;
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
    try {
      await this.service.update({ body: personalPayload(this.personal, current.rowVersion) });
      if (this.destroy.destroyed) return;
      await this.load();
      this.sharedProfile.reload();
      this.personalNotice.set('Your profile has been updated.');
    } catch (error: unknown) {
      if (!this.destroy.destroyed)
        this.personalError.set(featureError(error, PROFILE_FIELD_ERRORS));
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
    try {
      await this.service.changePassword({
        body: { currentPassword: raw.currentPassword, newPassword: raw.newPassword },
      });
      if (this.destroy.destroyed) return;
      this.password.reset();
      this.passwordChanged.set(true);
      this.auth.setMustChangePassword?.(false);
    } catch (error: unknown) {
      if (!this.destroy.destroyed)
        this.passwordError.set(featureError(error, PROFILE_FIELD_ERRORS));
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
    try {
      await this.service.requestVerification(current.rowVersion);
      if (!this.destroy.destroyed) this.verificationRequested.set(true);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.verificationError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.verifying.set(false);
    }
  }
  /**
   * Resolves any visible client-side error for the current-email verification code input.
   * @returns {string | null} Error translation key when touched/dirty and invalid.
   */
  protected verificationCodeError(): string | null {
    return profileFieldError(this.verificationCode, 'code');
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
    try {
      await this.service.confirmVerification(this.verificationCode.value, current.rowVersion);
      if (this.destroy.destroyed) return;
      this.verificationRequested.set(false);
      this.verificationCode.reset('');
      await this.load();
      this.sharedProfile.reload();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.verificationError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.verifying.set(false);
    }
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
    try {
      await this.service.requestEmailChange({
        body: { email: control.value.trim().toLowerCase(), rowVersion: current.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.email.controls.code.reset('');
      this.emailStep.set('confirm');
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.emailError.set(featureError(error, PROFILE_FIELD_ERRORS));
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
      if (!this.destroy.destroyed) this.emailError.set(featureError(error, PROFILE_FIELD_ERRORS));
    } finally {
      if (!this.destroy.destroyed) this.savingEmail.set(false);
    }
  }
}
