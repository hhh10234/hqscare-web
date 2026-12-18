import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { CreateOrchardOwnerResponse as CreateOrchardOwnerResponseDto } from '@api/models';
import { TranslatePipe } from '@ngx-translate/core';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { passwordRuleStatus } from '@core/auth/utils/password-policy.util';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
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
  private readonly document = inject(DOCUMENT);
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
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.error() && !this.saving()) this.error.set(null);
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
   * Resolves the error key shown under a field, preferring server field errors.
   * @param field - Form control name.
   * @returns {string | null} English i18n key, or null when no error is visible.
   */
  protected fieldError(field: keyof ReturnType<typeof createOwnerForm>['controls']): string | null {
    return this.error()?.fields?.[field] ?? ownerFieldError(this.form.controls[field], field);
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
    this.saving.set(true);
    this.error.set(null);
    try {
      const created = await this.service.create({ body: createOwnerPayload(this.form) });
      if (this.destroy.destroyed) return;
      this.form.reset();
      this.completed.emit(created);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error, OWNER_FIELD_ERRORS));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
