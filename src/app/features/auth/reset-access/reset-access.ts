import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { passwordPolicyValidator } from '@core/auth/utils/password-policy.util';
import {
  FeatureError,
  featureError,
  resolveValidationControl,
} from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { Button } from 'primeng/button';
import { Password } from 'primeng/password';
import { Message } from 'primeng/message';
import { AccessResetService } from '../services/access-reset.service';

@Component({
  selector: 'app-reset-access',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    AppFormLabelComponent,
    Button,
    Password,
    Message,
  ],
  templateUrl: './reset-access.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetAccess {
  private readonly service = inject(AccessResetService);
  private readonly destroy = inject(DestroyRef);
  private readonly toast = inject(ModalActionToastService);
  private draftRevision = 0;
  private token = '';
  protected readonly validLink = signal(false);
  protected readonly saving = signal(false);
  protected readonly success = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly formTick = signal(0);
  protected readonly loginUrl = ROUTE_LINKS.login.router;
  protected readonly form = new FormGroup({
    newPassword: new FormControl('', { nonNullable: true, validators: passwordPolicyValidator }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  constructor() {
    const route = inject(ActivatedRoute);
    const router = inject(Router);
    const value = route.snapshot.queryParamMap.get('token') ?? '';
    this.validLink.set(/^[a-fA-F0-9]{32}\.[A-Za-z0-9_-]{43}$/.test(value));
    if (this.validLink()) this.token = value;
    // Do not persist the mailbox secret in browser history, logs, title or storage.
    void router.navigate([], {
      relativeTo: route,
      queryParams: { token: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.draftRevision++;
      this.error.update((error) => (error?.fields['newPassword'] ? error : null));
    });
    this.form.controls.newPassword.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.error.set(null);
    });
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
  }

  /**
   * Resolves visible client-side validation error key for the new password control.
   * @returns {string | null} Error translation key when invalid and touched/dirty.
   */
  protected newPasswordError(): string | null {
    const control = this.form.controls.newPassword;
    if (control.invalid && (control.touched || control.dirty)) {
      return control.value ? 'The password does not meet the policy.' : 'New password is required.';
    }
    const failure = this.error();
    return failure?.status === 400 ? (failure.fields['newPassword'] ?? null) : null;
  }

  /**
   * Resolves visible client-side validation error key for the confirmation control.
   * @returns {string | null} Error translation key when missing or mismatched.
   */
  protected confirmPasswordError(): string | null {
    const confirm = this.form.controls.confirmPassword;
    if (!(confirm.touched || confirm.dirty)) return null;
    if (confirm.hasError('required')) return 'Please confirm your new password.';
    if (confirm.value !== this.form.controls.newPassword.value) return 'Passwords do not match.';
    return null;
  }

  /**
   * Redeems the link once per user submission; failures preserve the in-memory link for a valid retry.
   * @returns {Promise<void>} Completion of reset.
   */
  protected async submit(): Promise<void> {
    if (!this.validLink() || this.saving() || this.success()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    if (value.newPassword !== value.confirmPassword) {
      this.error.set({ key: 'Passwords do not match.', fields: {}, conflict: false });
      return;
    }
    const revision = ++this.draftRevision;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.confirm(this.token, value.newPassword);
      if (this.destroy.destroyed) return;
      this.token = '';
      this.form.reset();
      this.success.set(true);
    } catch (error: unknown) {
      if (this.destroy.destroyed || revision !== this.draftRevision) return;
      const failure = featureError(error);
      if (!failure) return;
      this.error.set(failure);
      const fields = Object.keys(failure.fields);
      const unmapped =
        failure.hasUnmapped ||
        fields.length === 0 ||
        fields.some(
          (path) => resolveValidationControl(this.form, path) !== this.form.controls.newPassword,
        );
      if (failure.status === 409 || (failure.status === 400 && unmapped)) {
        const key = failure.status === 409 && failure.conflict ? 'Data conflict.' : failure.key;
        this.toast.show({
          key,
          owns: () => !this.destroy.destroyed && revision === this.draftRevision,
        });
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
