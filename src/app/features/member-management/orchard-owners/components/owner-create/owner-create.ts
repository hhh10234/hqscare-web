import { trackModalSubmitFocus } from '@core/notifications/modal-submit-focus';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { CreateOrchardOwnerResponse as CreateOrchardOwnerResponseDto } from '@api/models';
import { TranslatePipe } from '@ngx-translate/core';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import {
  FeatureError,
  featureError,
  resolveValidationControl,
} from '@core/http/utils/form-error.util';
import { passwordRuleStatus } from '@core/auth/utils/password-policy.util';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { OrchardOwnersService } from '@app/features/member-management/orchard-owners/services/orchard-owners.service';
import {
  OWNER_FIELD_ERRORS,
  createOwnerForm,
  createOwnerPayload,
  ownerFieldError,
} from '@app/features/member-management/orchard-owners/utils/owner-form.util';

@Component({
  selector: 'app-owner-create',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    AppFormLabelComponent,
    Button,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Password,
  ],
  templateUrl: './owner-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerCreate implements HasUnsavedChanges {
  private readonly service = inject(OrchardOwnersService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly submitButton = viewChild<Button, ElementRef<HTMLElement>>('submitButton', {
    read: ElementRef,
  });
  private submitAttempt = 0;
  private draftRevision = 0;
  private discardResolve: ((accepted: boolean) => void) | null = null;
  private discardFocus: Element | null = null;
  protected readonly discardVisible = signal(false);
  protected readonly form = createOwnerForm();
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly passwordRules = signal(passwordRuleStatus(''));
  protected readonly formTick = signal(0);

  /** Applies the shared dialog layout when mounted by a modal host. */
  readonly embeddedModal = input(true);
  /** Emitted after the owner account is created while hosted inside a modal dialog. */
  readonly completed = output<CreateOrchardOwnerResponseDto>();
  /** Emitted when the user cancels creation while hosted inside a modal dialog. */
  readonly cancelled = output<void>();

  constructor() {
    this.destroy.onDestroy(() => this.discardResolve?.(false));
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.controls.initialPassword.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.passwordRules.set(passwordRuleStatus(value)));

    let previous = this.form.getRawValue();
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const draft = this.form.getRawValue();
      const failure = this.error();
      const fields = { ...failure?.fields };
      let changed = false;
      for (const field of Object.keys(fields)) {
        if (this.isOwnerField(field) && draft[field] !== previous[field]) {
          delete fields[field];
          changed = true;
        }
      }
      if (
        Object.entries(draft).some(
          ([field, value]) => this.isOwnerField(field) && value !== previous[field],
        )
      ) {
        this.draftRevision++;
      }
      previous = draft;
      if (changed && failure) this.error.set({ ...failure, fields });
    });
  }

  readonly discardOpen = this.discardVisible.asReadonly();

  /** Reports whether a save or a discard prompt is already in progress. */
  closeBlocked(): boolean {
    return this.saving() || this.discardOpen();
  }

  /** Reports whether a save or unsaved form changes prevent leaving directly. */
  hasUnsavedChanges(): boolean {
    return this.saving() || this.form.dirty;
  }

  /** Blocks leaving while saving and otherwise asks before discarding the draft. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.saving()) return Promise.resolve(false);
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
   * Resolves the error key shown under a field, preferring local validation.
   * @param field - Form control name.
   * @returns {string | null} English i18n key, or null when no error is visible.
   */
  protected fieldError(field: keyof ReturnType<typeof createOwnerForm>['controls']): string | null {
    return ownerFieldError(this.form.controls[field], field) ?? this.error()?.fields[field] ?? null;
  }

  /**
   * Checks whether the path is the name of a rendered owner input.
   * @param field - Exact field path.
   * @returns Whether the path names an owner input.
   */
  private isOwnerField(
    field: string,
  ): field is keyof ReturnType<typeof createOwnerForm>['controls'] {
    return Object.hasOwn(this.form.controls, field);
  }

  /**
   * Emits modal cancellation when embedded inside a dialog unless a save request is in flight.
   */
  protected onCancel(): void {
    if (!this.saving()) {
      this.cancelled.emit();
    }
  }

  /**
   * Submits the create command once and sends the new account to the host.
   * @returns {Promise<void>} Completion of the account creation attempt.
   */
  protected async submit(): Promise<void> {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid) return;
    const attempt = ++this.submitAttempt;
    const revision = this.draftRevision;
    const focus = this.embeddedModal()
      ? trackModalSubmitFocus(this.submitButton()?.nativeElement, this.injector)
      : undefined;
    this.saving.set(true);
    this.error.set(null);

    /** @returns Whether the submitted draft is still current. */
    const owns = (): boolean =>
      !this.destroy.destroyed && attempt === this.submitAttempt && revision === this.draftRevision;
    try {
      const created = await this.service.create({ body: createOwnerPayload(this.form) });
      if (!owns()) return;
      this.form.reset();
      this.completed.emit(created);
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error, OWNER_FIELD_ERRORS);
      if (!failure) return;

      const entries = Object.entries(failure.fields);
      const mapped = entries.filter(
        ([field]) => this.isOwnerField(field) && resolveValidationControl(this.form, field),
      );
      this.error.set({ ...failure, fields: Object.fromEntries(mapped) });
      if (
        failure.status === 409 ||
        failure.hasUnmapped ||
        mapped.length !== entries.length ||
        mapped.length === 0
      ) {
        focus?.restore(() => owns() && this.embeddedModal() && !this.discardOpen());
        this.modalToast.show({
          key:
            failure.status === 400 && mapped.length !== entries.length && !failure.hasUnmapped
              ? 'Submitted data is invalid.'
              : failure.key,
          owns,
        });
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
      focus?.finish();
    }
  }
}
