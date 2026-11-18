import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError, controlError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { orchardUrl } from '@core/routing/utils/route-url.util';
import { MemberOrchardsService } from '../services/member-orchards.service';
import { orchardForm, registrationPayload } from '../utils/orchard-form.util';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';

@Component({
  selector: 'app-orchard-register',
  imports: [ReactiveFormsModule, TranslatePipe, RouterLink, Button, InputText, Message],
  templateUrl: './orchard-register.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardRegister {
  private readonly service = inject(MemberOrchardsService);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  protected readonly form = orchardForm();
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly fields = [
    { key: 'orchardCode', label: 'Orchard code' },
    { key: 'orchardName', label: 'Orchard name' },
    { key: 'address', label: 'Address' },
    { key: 'approximateArea', label: 'Area (m²)' },
    { key: 'contactInformation', label: 'Contact information' },
  ] satisfies { key: keyof ReturnType<typeof orchardForm>['controls']; label: string }[];
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;
  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.error.set(null));
  }
  /**
   * Submits only validated registration fields and navigates by the ID returned by the backend.
   * @returns {Promise<void>} Completion of registration and detail navigation.
   */
  protected async submit(): Promise<void> {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const result = await this.service.register({ body: registrationPayload(this.form) });
      if (!this.destroy.destroyed)
        await this.router.navigate([orchardUrl(result.id)], { queryParamsHandling: 'preserve' });
    } catch (error: unknown) {
      if (!this.destroy.destroyed)
        this.error.set(
          featureError(error, { [API_ERROR_CODES.MemberOrchard_CodeAlreadyExists]: 'orchardCode' }),
        );
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
