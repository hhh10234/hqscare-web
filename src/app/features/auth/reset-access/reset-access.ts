import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { passwordPolicyValidator } from '@core/auth/utils/password-policy.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { Button } from 'primeng/button';
import { Password } from 'primeng/password';
import { Message } from 'primeng/message';
import { AccessResetService } from '../services/access-reset.service';

@Component({
  selector: 'app-reset-access',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, Button, Password, Message],
  templateUrl: './reset-access.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetAccess {
  private readonly service = inject(AccessResetService);
  private readonly destroy = inject(DestroyRef);
  private token = '';
  protected readonly validLink = signal(false);
  protected readonly saving = signal(false);
  protected readonly success = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly loginUrl = ROUTES_REGISTRY.login.router;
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
  }

  /**
   * Redeems the link once per user submission; failures preserve the in-memory link for a valid retry.
   * @returns {Promise<void>} Completion of reset.
   */
  protected async submit(): Promise<void> {
    if (!this.validLink() || this.saving() || this.success()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    if (value.newPassword !== value.confirmPassword) {
      this.error.set({ key: 'Passwords do not match.', fields: {}, conflict: false });
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.confirm(this.token, value.newPassword);
      if (this.destroy.destroyed) return;
      this.token = '';
      this.form.reset();
      this.success.set(true);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
