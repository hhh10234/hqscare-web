import { OrchardOwnerDto, PaginationMetadata } from '@api/models';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { Select } from 'primeng/select';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError, controlError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { MemberOrchardsService } from '../services/member-orchards.service';
import { orchardForm, registrationPayload } from '../utils/orchard-form.util';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';

@Component({
  selector: 'app-orchard-register',
  imports: [ReactiveFormsModule, TranslatePipe, RouterLink, Button, InputText, Message, Select],
  templateUrl: './orchard-register.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardRegister implements OnInit {
  private readonly service = inject(MemberOrchardsService);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  protected readonly form = new FormGroup({
    ...orchardForm().controls,
    targetOwnerId: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
  protected readonly owners = signal<OrchardOwnerDto[]>([]);
  protected readonly ownerOptions = computed(() =>
    this.owners().map((owner) => ({
      id: owner.id,
      label: `${owner.fullName} (${owner.username})`,
    })),
  );
  protected readonly ownerPage = signal<PaginationMetadata | null>(null);
  protected readonly ownersLoading = signal(false);
  protected readonly ownersError = signal<FeatureError | null>(null);
  private ownerSequence = 0;

  ngOnInit(): void {
    void this.loadOwners();
  }

  /**
   * Loads an available-owner page without treating a partial page as the whole directory.
   * @param pageNumber - One-based page to request.
   * @returns {Promise<void>} Completion of the latest owner lookup.
   */
  protected async loadOwners(pageNumber = 1): Promise<void> {
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) return;
    const ticket = ++this.ownerSequence;
    this.form.controls.targetOwnerId.reset('', { emitEvent: false });
    this.formTick.update((n) => n + 1);
    this.owners.set([]);
    this.ownerPage.set(null);
    this.ownersLoading.set(true);
    this.ownersError.set(null);
    try {
      const result = await this.service.owners({
        AvailableOnly: true,
        PageNumber: pageNumber,
        PageSize: 20,
      });
      if (this.destroy.destroyed || ticket !== this.ownerSequence) return;
      this.owners.set(result.items);
      this.ownerPage.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.ownerSequence)
        this.ownersError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.ownerSequence) this.ownersLoading.set(false);
    }
  }
  protected readonly pageLabel = 'Page {{page}} of {{total}}';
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
   * Submits a selected recipient once, refreshes availability and returns to the refreshed orchard directory.
   * @returns {Promise<void>} Completion of registration, availability reload and list navigation.
   */
  protected async submit(): Promise<void> {
    if (this.saving() || this.ownersLoading()) return;
    this.form.markAllAsTouched();
    if (
      this.form.invalid ||
      !this.owners().some((owner) => owner.id === this.form.controls.targetOwnerId.value)
    )
      return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.register({
        body: registrationPayload(this.form, this.form.controls.targetOwnerId.value),
      });
      if (!this.destroy.destroyed) {
        await this.loadOwners();
        await this.router.navigate([this.registry.orchards.router], {
          queryParamsHandling: 'preserve',
        });
      }
    } catch (error: unknown) {
      if (!this.destroy.destroyed)
        this.error.set(
          featureError(error, {
            [API_ERROR_CODES.MemberOrchard_CodeAlreadyExists]: 'orchardCode',
            [API_ERROR_CODES.MemberOrchard_TargetOwnerId_Required]: 'targetOwnerId',
            [API_ERROR_CODES.MemberOrchard_OwnerInactive]: 'targetOwnerId',
            [API_ERROR_CODES.MemberOrchard_OwnerAlreadyAssigned]: 'targetOwnerId',
          }),
        );
      const code = extractProblemDetails(error)?.errorCode;
      if (
        !this.destroy.destroyed &&
        [
          API_ERROR_CODES.User_NotFound,
          API_ERROR_CODES.MemberOrchard_OwnerInactive,
          API_ERROR_CODES.MemberOrchard_OwnerAlreadyAssigned,
          API_ERROR_CODES.Common_UniqueConstraintViolation,
        ].some((value) => value === code)
      ) {
        await this.loadOwners();
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
