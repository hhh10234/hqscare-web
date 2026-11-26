import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId, orchardOwnerUrl } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { passwordRuleStatus } from '@core/auth/utils/password-policy.util';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import {
  OWNER_FIELD_ERRORS,
  createOwnerForm,
  createOwnerPayload,
  ownerFieldError,
} from '../utils/owner-form.util';

@Component({
  selector: 'app-owner-create',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    RouterLink,
    AppFormLabelComponent,
    Button,
    ButtonDirective,
    InputText,
    Message,
    Password,
  ],
  templateUrl: './owner-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerCreate {
  private readonly router = inject(Router);
  private readonly service = inject(OrchardOwnersService);
  private readonly destroy = inject(DestroyRef);
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly form = createOwnerForm();
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly passwordRules = signal(passwordRuleStatus(''));
  protected readonly formTick = signal(0);

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.controls.initialPassword.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.passwordRules.set(passwordRuleStatus(value)));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.error() && !this.saving()) this.error.set(null);
    });
  }

  /**
   * Resolves the error key shown under a field, preferring server field errors.
   * @param field - Form control name.
   * @returns {string | null} English i18n key, or null when no error is visible.
   */
  protected fieldError(field: keyof ReturnType<typeof createOwnerForm>['controls']): string | null {
    return this.error()?.fields?.[field] ?? ownerFieldError(this.form.controls[field], field);
  }

  /**
   * Submits the create command once and opens the new account on success.
   * @returns {Promise<void>} Completion of submission and navigation.
   */
  protected async submit(): Promise<void> {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const created = await this.service.create({ body: createOwnerPayload(this.form) });
      if (this.destroy.destroyed) return;
      this.form.reset();
      if (isRecordId(created.id)) {
        await this.router.navigate([orchardOwnerUrl(created.id)], {
          queryParams: { created: 1 },
        });
      } else {
        await this.router.navigate([ROUTES_REGISTRY.orchardOwners.router]);
      }
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error, OWNER_FIELD_ERRORS));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
