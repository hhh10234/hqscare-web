import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DOCUMENT } from '@angular/common';
import {
  CreateOrchardOwnerResponse,
  OrchardOwnerResponse as OrchardOwnerDto,
  PaginationMetadata,
} from '@api/models';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Select } from 'primeng/select';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  OnInit,
  output,
  Renderer2,
  signal,
  ViewContainerRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError, controlError } from '@core/http/utils/form-error.util';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { MemberOrchardsService } from '@app/features/member-management/member-orchards/services/member-orchards.service';
import {
  orchardForm,
  registrationPayload,
} from '@app/features/member-management/member-orchards/utils/orchard-form.util';
import { EmbeddedOwnerCreate, ORCHARD_REGISTER_OWNER_CREATE } from './embedded-owner-create';
import { Button, ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';

@Component({
  selector: 'app-orchard-register',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    ButtonDirective,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Select,
  ],
  templateUrl: './orchard-register.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardRegister implements OnInit, HasUnsavedChanges {
  private readonly service = inject(MemberOrchardsService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly renderer = inject(Renderer2);
  private discardResolve: ((accepted: boolean) => void) | null = null;
  private discardFocus: Element | null = null;
  protected readonly discardVisible = signal(false);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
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
  private ownerRequest: { pageNumber: number; preferredOwnerIds: readonly string[] } = {
    pageNumber: 1,
    preferredOwnerIds: [],
  };
  private ownerCreateTrigger: HTMLElement | null = null;
  private readonly ownerCreateOutlet = viewChild.required('ownerCreateOutlet', {
    read: ViewContainerRef,
  });
  protected readonly ownerCreate = signal<EmbeddedOwnerCreate | null>(null);
  protected readonly ownerCreateOpen = signal(false);
  protected readonly ownerOverlayActive = signal(false);
  readonly overlayActive = computed(() => this.ownerOverlayActive() || this.discardVisible());

  ngOnInit(): void {
    void this.loadOwners();
  }

  /**
   * Loads an available-owner page without treating a partial page as the whole directory.
   * @param pageNumber - One-based page to request.
   * @param preferredOwnerIds - Eligible account IDs in order of selection preference.
   * @returns {Promise<void>} Completion of the latest owner lookup.
   */
  protected async loadOwners(
    pageNumber = 1,
    preferredOwnerIds: readonly string[] = [],
  ): Promise<void> {
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) return;
    this.ownerRequest = { pageNumber, preferredOwnerIds };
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
      const availableId = preferredOwnerIds.find((id) =>
        result.items.some((owner) => owner.id === id && owner.isActive && owner.orchardId === null),
      );
      if (availableId) this.form.controls.targetOwnerId.setValue(availableId);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.ownerSequence)
        this.ownersError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.ownerSequence) this.ownersLoading.set(false);
    }
  }
  /** Retries the failed lookup with the same page and preferred account IDs. */
  protected retryOwners(): void {
    const { pageNumber, preferredOwnerIds } = this.ownerRequest;
    void this.loadOwners(pageNumber, preferredOwnerIds);
  }

  protected readonly pageLabel = 'Page {{page}} of {{total}}';
  protected readonly fields = [
    { key: 'orchardName', label: 'Orchard name' },
    { key: 'address', label: 'Address' },
    { key: 'approximateArea', label: 'Area (m²)' },
    { key: 'contactInformation', label: 'Contact information' },
  ] satisfies { key: keyof ReturnType<typeof orchardForm>['controls']; label: string }[];
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;

  /** Emitted after orchard registration succeeds inside a modal dialog. */
  readonly completed = output<void>();
  /** Emitted when the user cancels orchard registration inside a modal dialog. */
  readonly cancelled = output<void>();

  constructor() {
    this.destroy.onDestroy(() => this.discardResolve?.(false));
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.error.set(null));
  }
  /** Reports whether a save or another overlay temporarily owns the registration controls. */
  closeBlocked(): boolean {
    return this.saving() || this.overlayActive();
  }

  /** Reports whether a save or unsaved form changes prevent leaving directly. */
  hasUnsavedChanges(): boolean {
    return this.saving() || this.form.dirty || (this.ownerCreate()?.hasUnsavedChanges() ?? false);
  }

  /** Blocks leaving while saving and otherwise asks before discarding the draft. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.saving()) return Promise.resolve(false);
    const ownerCreate = this.ownerCreate();
    if (ownerCreate) return ownerCreate.confirmDiscardChanges();
    this.discardFocus = this.document.activeElement;
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }

  /**
   * Settles the discard prompt and keeps the form when declined.
   * @param accepted - Whether the user chose to discard the draft.
   */
  protected resolveDiscard(accepted: boolean): void {
    if (accepted) this.discardFocus = null;
    this.discardVisible.set(false);
    this.discardResolve?.(accepted);
    this.discardResolve = null;
  }

  /** Restores focus when the discard prompt closes and the original control still exists. */
  protected restoreDiscardFocus(): void {
    if (this.discardFocus instanceof HTMLElement && this.discardFocus.isConnected) {
      this.discardFocus.focus();
    }
    this.discardFocus = null;
  }

  /**
   * Opens account creation with the current registration draft still mounted.
   * @param trigger - Native button to refocus when account creation closes.
   */
  protected openOwnerCreate(trigger: HTMLElement): void {
    if (this.saving() || this.overlayActive()) return;
    const child = this.ownerCreateOutlet().createComponent(
      this.injector.get(ORCHARD_REGISTER_OWNER_CREATE),
    );
    child.setInput('embeddedModal' satisfies keyof EmbeddedOwnerCreate, true);
    child.instance.completed.subscribe((owner) => this.onOwnerCreated(owner));
    child.instance.cancelled.subscribe(() => void this.requestCloseOwnerCreate());
    child.onDestroy(
      this.renderer.listen(child.location.nativeElement, 'keydown.escape', () => {
        void this.requestCloseOwnerCreate();
      }),
    );
    this.ownerCreate.set(child.instance);
    this.ownerCreateTrigger = trigger;
    this.ownerOverlayActive.set(true);
    this.ownerCreateOpen.set(true);
  }

  /** Confirms before closing the account form and blocks closing during account creation. */
  protected async requestCloseOwnerCreate(): Promise<void> {
    const ownerCreate = this.ownerCreate();
    if (!ownerCreate || ownerCreate.closeBlocked()) return;
    if (ownerCreate.hasUnsavedChanges() && !(await ownerCreate.confirmDiscardChanges())) return;
    if (!this.destroy.destroyed) this.closeOwnerCreate();
  }

  /**
   * Reloads the newest available accounts and selects the new account if the lookup confirms it.
   * @param owner - Account returned by the creation command.
   */
  private onOwnerCreated(owner: CreateOrchardOwnerResponse): void {
    const previousId = this.form.controls.targetOwnerId.value;
    this.closeOwnerCreate();
    void this.loadOwners(1, [owner.id, previousId].filter(isRecordId));
  }

  /** Closes the owner dialog and disposes the mounted form and its event handlers. */
  private closeOwnerCreate(): void {
    this.ownerCreateOpen.set(false);
    this.ownerCreate.set(null);
    this.ownerCreateOutlet().clear();
  }

  /** Re-enables the registration controls and restores the account creation trigger. */
  protected restoreOwnerCreateFocus(): void {
    this.ownerOverlayActive.set(false);
    const trigger = this.ownerCreateTrigger;
    this.ownerCreateTrigger = null;
    afterNextRender(
      {
        write: () => {
          if (!this.overlayActive() && trigger?.isConnected) trigger.focus();
        },
      },
      { injector: this.injector },
    );
  }

  /**
   * Submits the registration once and notifies the host when it succeeds.
   * @returns {Promise<void>} Completion of the registration attempt.
   */
  protected async submit(): Promise<void> {
    if (this.saving() || this.ownersLoading() || this.overlayActive()) return;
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
        this.form.reset();
        this.completed.emit();
      }
    } catch (error: unknown) {
      if (!this.destroy.destroyed) {
        const failure = featureError(error, {
          [API_ERROR_CODES.MemberOrchard_NameAlreadyExists]: 'orchardName',
          [API_ERROR_CODES.MemberOrchard_TargetOwnerId_Required]: 'targetOwnerId',
          [API_ERROR_CODES.MemberOrchard_OwnerInactive]: 'targetOwnerId',
          [API_ERROR_CODES.MemberOrchard_OwnerAlreadyAssigned]: 'targetOwnerId',
        });
        this.error.set(failure);

        const paths = Object.keys(failure?.fields ?? {});
        if (
          failure &&
          (failure.status === 409 ||
            failure.hasUnmapped ||
            paths.length === 0 ||
            paths.some((field) => !Object.hasOwn(this.form.controls, field)))
        ) {
          this.modalToast.show({
            key: failure.key,
            owns: () => !this.destroy.destroyed && this.error() === failure,
          });
        }
      }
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
