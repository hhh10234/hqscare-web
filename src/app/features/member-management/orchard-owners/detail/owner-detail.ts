import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostAttributeToken,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { OrchardOwnerResponse as OrchardOwnerDto } from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { trimmedField } from '@shared/utils/trimmed-field.util';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import {
  OWNER_FIELD_ERRORS,
  editOwnerForm,
  initials,
  ownerFieldError,
  ownerStatusLabel,
  ownerStatusSeverity,
  updateOwnerPayload,
} from '../utils/owner-form.util';

/** Access actions handled by the confirmation dialog. */
export type OwnerAction = 'deactivate' | 'activate' | 'unlock' | 'reset';

/** Error codes meaning the server state already differs from what the user saw. */
const STALE_STATE_CODES: readonly string[] = [
  API_ERROR_CODES.User_StatusAlreadySet,
  API_ERROR_CODES.User_AccountNotLocked,
];

@Component({
  selector: 'app-owner-detail',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    RouterLink,
    DatePipe,
    AppFormLabelComponent,
    Button,
    Checkbox,
    Dialog,
    InputText,
    Message,
    Tag,
    Textarea,
  ],
  templateUrl: './owner-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerDetail implements HasUnsavedChanges {
  private readonly service = inject(OrchardOwnersService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly embeddedAttr = inject(new HostAttributeToken('data-embedded-modal'), {
    optional: true,
  });
  private readonly destroy = inject(DestroyRef);
  private id = '';
  private sequence = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;
  protected readonly registry = ROUTE_LINKS;
  protected readonly form = editOwnerForm();
  protected readonly reason = new FormControl('', { nonNullable: true });
  protected readonly identityVerified = new FormControl(false, { nonNullable: true });
  protected readonly item = signal<OrchardOwnerDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly actionError = signal<FeatureError | null>(null);
  protected readonly notice = signal('');
  protected readonly action = signal<OwnerAction | null>(null);
  protected readonly emailDialog = signal(false);
  protected readonly discardVisible = signal(false);

  /** When true, hides standalone breadcrumb back-link and loads `ownerIdInput`. */
  readonly embeddedModal = input(false);
  /** Target orchard owner UUID when rendered inside an embedded modal dialog. */
  readonly ownerIdInput = input<string | null>(null);
  /** Emitted when owner info, access state, or email change request succeeds. */
  readonly updated = output<void>();
  /** Emitted when the embedded view requests closing. */
  readonly closed = output<void>();
  protected readonly newEmail = new FormControl('', {
    nonNullable: true,
    validators: trimmedField({ max: 256, required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ }),
  });
  protected readonly formTick = signal(0);
  protected readonly severity = ownerStatusSeverity;
  protected readonly statusLabel = ownerStatusLabel;
  protected readonly initials = initials;
  protected readonly status = computed(() => this.item()?.effectiveStatus ?? '');
  protected readonly isActive = computed(() => this.item()?.isActive === true);
  protected readonly isLocked = computed(() => this.status() === 'Locked');
  protected readonly dialogTitle = computed(() => {
    switch (this.action()) {
      case 'deactivate':
        return 'Deactivate account';
      case 'activate':
        return 'Activate account';
      case 'unlock':
        return 'Unlock account';
      case 'reset':
        return 'Reset access';
      default:
        return '';
    }
  });

  constructor() {
    this.destroy.onDestroy(() => this.discardResolve?.(false));
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.reason.events
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.formTick.update((n) => n + 1));
    this.newEmail.events
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.formTick.update((n) => n + 1));
    this.identityVerified.events
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.error() && !this.error()?.conflict && !this.saving()) this.error.set(null);
    });
    if (this.embeddedAttr !== 'true') {
      this.route?.queryParamMap.pipe(takeUntilDestroyed()).subscribe((query) => {
        if (query.get('created') === '1')
          this.notice.set(
            'Account created. Give the owner the username and temporary password; they must change it at first sign-in.',
          );
      });
      this.route?.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
        this.applyOwnerId(params.get('id') ?? '');
      });
    }
    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const nextId = this.ownerIdInput() ?? '';
      untracked(() => {
        this.applyOwnerId(nextId);
      });
    });
  }

  private applyOwnerId(nextId: string): void {
    this.id = nextId;
    this.item.set(null);
    this.notice.set('');
    this.action.set(null);
    this.emailDialog.set(false);
    void this.load();
  }

  /** Reports whether unsaved owner profile edits or an active request exist. */
  hasUnsavedChanges(): boolean {
    return !this.destroy.destroyed && (this.saving() || this.form.dirty);
  }

  /** Opens discard confirmation when unsaved owner edits exist. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.saving()) {
      return Promise.resolve(false);
    }
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }

  /** Resolves the discard confirmation dialog. */
  protected resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Loads the latest account snapshot and resets the contact form to it.
   * @returns {Promise<void>} Completion of the detail request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.error.set(null);
    if (!isRecordId(this.id)) {
      this.error.set({ key: 'Enter a valid record ID.', fields: {}, conflict: false });
      return;
    }
    this.loading.set(true);
    try {
      const value = await this.service.get({ id: this.id });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.apply(value);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Applies a server snapshot and clears the dirty state of the contact form.
   * @param value - Owner account returned by the backend.
   */
  private apply(value: OrchardOwnerDto): void {
    this.item.set(value);
    this.form.reset({
      fullName: value.fullName,
      phoneNumber: value.phoneNumber,
    });
  }

  /**
   * Resolves the visible error for a contact field, preferring server field errors.
   * @param field - Contact form control name.
   * @returns {string | null} English i18n key, or null.
   */
  protected fieldError(field: keyof ReturnType<typeof editOwnerForm>['controls']): string | null {
    return this.error()?.fields?.[field] ?? ownerFieldError(this.form.controls[field], field);
  }

  /**
   * Resolves the visible error for the dialog reason field.
   * @returns {string | null} English i18n key, or null.
   */
  protected reasonError(): string | null {
    return this.actionError()?.fields?.['reason'] ?? ownerFieldError(this.reason, 'reason');
  }

  /**
   * Resolves the visible error for fields in the email change dialog.
   * @param field - Email change control (`email` or `reason`).
   * @returns {string | null} English i18n key, or null.
   */
  protected emailDialogFieldError(field: 'email' | 'reason'): string | null {
    const serverError = this.actionError()?.fields?.[field];
    if (serverError) return serverError;
    return ownerFieldError(field === 'email' ? this.newEmail : this.reason, field);
  }

  /**
   * Saves full name, email and phone with the version that was read (UC-007).
   * @returns {Promise<void>} Completion of save and reload.
   */
  protected async save(): Promise<void> {
    const current = this.item();
    if (!current || this.saving() || this.loading()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid) return;
    if (!this.form.dirty) {
      this.notice.set('No changes to save.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.notice.set('');
    const ticket = this.sequence;
    try {
      await this.service.update({
        id: current.id,
        body: updateOwnerPayload(this.form, current.rowVersion),
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.notice.set('Owner information saved.');
      this.updated.emit();
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence)
        this.error.set(featureError(error, OWNER_FIELD_ERRORS));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Discards the draft and restores the last loaded values.
   */
  protected discard(): void {
    const current = this.item();
    if (current) this.apply(current);
    this.error.set(null);
  }

  /**
   * Opens the confirmation dialog for an access action with the matching validators.
   * @param action - Requested action.
   */
  protected open(action: OwnerAction): void {
    if (!this.item() || this.saving() || this.loading()) return;
    this.reason.setValidators(trimmedField({ max: 500, required: true }));
    this.reason.reset('');
    this.identityVerified.reset(false);
    this.actionError.set(null);
    this.action.set(action);
  }

  /**
   * Closes the action dialog unless a request is in flight.
   */
  protected close(): void {
    if (this.saving()) return;
    this.action.set(null);
  }

  /**
   * Runs the selected access action once, then reloads the account.
   * @returns {Promise<void>} Completion of the action and reload.
   */
  protected async confirm(): Promise<void> {
    const current = this.item();
    const action = this.action();
    if (!current || !action || this.saving()) return;
    this.reason.markAsTouched();
    this.reason.updateValueAndValidity();
    this.identityVerified.markAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.reason.invalid) return;
    if (action === 'reset' && !this.identityVerified.value) return;
    const reason = this.reason.value.trim();
    this.saving.set(true);
    this.actionError.set(null);
    this.notice.set('');
    const ticket = this.sequence;
    try {
      if (action === 'deactivate' || action === 'activate') {
        await this.service.setStatus({
          id: current.id,
          body: {
            isActive: action === 'activate',
            rowVersion: current.rowVersion,
            reason,
          },
        });
        this.notice.set(action === 'activate' ? 'Account activated.' : 'Account deactivated.');
      } else if (action === 'unlock') {
        await this.service.unlock({ id: current.id, body: { reason } });
        this.notice.set('Account unlocked.');
      } else {
        await this.service.resetAccess({
          id: current.id,
          body: { identityVerified: true, reason, rowVersion: current.rowVersion },
        });
        if (this.destroy.destroyed) return;
        this.notice.set('A reset link has been sent to the verified contact email.');
      }
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.action.set(null);
      this.updated.emit();
      await this.load();
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      const code = extractProblemDetails(error)?.errorCode;
      if (code && STALE_STATE_CODES.includes(code)) {
        this.action.set(null);
        this.notice.set('The account state has already changed. The latest data is shown.');
        await this.load();
        return;
      }
      this.actionError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /** Opens a separate verified-email request without changing the contact snapshot. */
  protected openEmailChange(): void {
    this.newEmail.reset('');
    this.reason.setValidators(trimmedField({ max: 500, required: true }));
    this.reason.reset('');
    this.actionError.set(null);
    this.emailDialog.set(true);
  }

  /**
   * Sends a code to the proposed email; only the owner can confirm the change.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async requestEmailChange(): Promise<void> {
    const current = this.item();
    if (!current || this.saving()) return;
    this.newEmail.markAsTouched();
    this.reason.markAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.newEmail.invalid || this.reason.invalid) return;
    this.saving.set(true);
    try {
      await this.service.requestEmailChange({
        id: current.id,
        body: {
          email: this.newEmail.value.trim().toLowerCase(),
          reason: this.reason.value.trim(),
          rowVersion: current.rowVersion,
        },
      });
      if (this.destroy.destroyed) return;
      this.emailDialog.set(false);
      this.notice.set(
        'A code has been sent to the new email. The owner must confirm it in their profile.',
      );
      this.updated.emit();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.actionError.set(featureError(error, OWNER_FIELD_ERRORS));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
