import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  HostAttributeToken,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MemberOrchardDetailResponse as MemberOrchardDetailDto } from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError, controlError } from '@core/http/utils/form-error.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { MemberOrchardsService } from '../services/member-orchards.service';
import { orchardForm, informationPayload, trimmedText } from '../utils/orchard-form.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { Textarea } from 'primeng/textarea';

@Component({
  selector: 'app-orchard-detail',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    RouterLink,
    Button,
    ButtonDirective,
    InputText,
    Message,
    Dialog,
    ModalFocus,
    Textarea,
  ],
  templateUrl: './orchard-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardDetail implements HasUnsavedChanges {
  private readonly service = inject(MemberOrchardsService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly embeddedAttr = inject(new HostAttributeToken('data-embedded-modal'), {
    optional: true,
  });
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private actionAttempt = 0;
  protected readonly modalFailure = signal<FeatureError | null>(null);
  private id = '';
  private sequence = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;
  protected readonly form = orchardForm();
  protected readonly reason = new FormControl('', { nonNullable: true });
  protected readonly item = signal<MemberOrchardDetailDto | null>(null);
  protected readonly latest = signal<MemberOrchardDetailDto | null>(null);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly notice = signal('');
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly versionReady = signal(false);
  protected readonly loadFailed = signal<'detail' | 'compare' | null>(null);
  protected readonly confirmVisible = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly targetActive = signal(false);
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;
  protected readonly registry = ROUTE_LINKS;

  /** When true, hides standalone breadcrumb/heading and loads `orchardIdInput`. */
  readonly embeddedModal = input(false);
  /** Target orchard UUID when hosted inside an embedded modal dialog. */
  readonly orchardIdInput = input<string | null>(null);
  /** Emitted after saving details or changing status succeeds. */
  readonly updated = output<void>();
  /** Emitted when the embedded view requests closing. */
  readonly closed = output<void>();
  protected readonly fields = [
    { key: 'orchardName', label: 'Orchard name' },
    { key: 'address', label: 'Address' },
    { key: 'approximateArea', label: 'Area (m²)' },
    { key: 'contactInformation', label: 'Contact information' },
  ] satisfies { key: keyof ReturnType<typeof orchardForm>['controls']; label: string }[];
  constructor() {
    this.destroy.onDestroy(() => this.discardResolve?.(false));
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.reason.events
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.formTick.update((n) => n + 1));
    this.reason.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.error()?.conflict) this.error.set(null);
    });
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.error()?.conflict) this.error.set(null);
    });
    if (this.embeddedAttr !== 'true') {
      this.route?.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
        this.applyOrchardId(params.get('id') ?? '');
      });
    }
    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const nextId = this.orchardIdInput() ?? '';
      untracked(() => {
        this.applyOrchardId(nextId);
      });
    });
  }

  private applyOrchardId(nextId: string): void {
    this.id = nextId;
    this.item.set(null);
    this.latest.set(null);
    this.notice.set('');
    this.versionReady.set(false);
    void this.load();
  }

  /** Reports whether unsaved orchard edits or an active save request exist. */
  hasUnsavedChanges(): boolean {
    return !this.destroy.destroyed && (this.saving() || this.form.dirty);
  }

  /** Opens discard confirmation when unsaved orchard edits exist. */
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
   * Loads a current version, optionally preserving the draft for conflict comparison.
   * @param compare - Whether to stage the new version instead of replacing the form.
   * @returns {Promise<void>} Completion of the latest detail request.
   */
  protected async load(compare = false): Promise<void> {
    const ticket = ++this.sequence;
    this.loadFailed.set(null);
    this.error.set(null);
    this.versionReady.set(false);
    if (!isRecordId(this.id)) {
      this.error.set({ key: 'Enter a valid record ID.', fields: {}, conflict: false });
      return;
    }
    this.loading.set(true);
    try {
      const value = await this.service.get({ id: this.id });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (compare) {
        this.latest.set(value);
      } else {
        this.apply(value);
      }
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        this.loadFailed.set(compare ? 'compare' : 'detail');
        this.error.set(featureError(error));
      }
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }
  /**
   * Applies a server snapshot and resets the form's dirty state.
   * @param value - Current backend orchard snapshot.
   */
  private apply(value: MemberOrchardDetailDto): void {
    this.item.set(value);
    this.form.reset({
      orchardName: value.orchardName,
      address: value.address,
      approximateArea: value.approximateArea === null ? '' : String(value.approximateArea),
      contactInformation: value.contactInformation ?? '',
    });
    this.versionReady.set(true);
    this.latest.set(null);
  }
  /**
   * Explicitly resolves a comparison by accepting the server version with or without the draft.
   * @param keepDraft - Whether to retain the user's edited fields for the next deliberate save.
   */
  protected acceptLatest(keepDraft: boolean): void {
    const value = this.latest();
    if (!value) return;
    if (keepDraft) {
      this.item.set(value);
      this.versionReady.set(true);
      this.latest.set(null);
    } else {
      this.apply(value);
    }
    this.error.set(null);
  }
  /**
   * Saves only administrative fields, then reloads the normalized data and version.
   * @returns {Promise<void>} Completion of save and reload.
   */
  protected async save(): Promise<void> {
    const current = this.item();
    if (this.saving() || this.loading() || !this.versionReady() || !current) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set(null);
    this.notice.set('');
    const ticket = this.sequence;
    const attempt = ++this.actionAttempt;
    /** @returns Whether this modal action still belongs to the active view. */
    const owns = () =>
      !this.destroy.destroyed && this.item()?.id === current.id && attempt === this.actionAttempt;
    try {
      await this.service.update({
        id: current.id,
        body: informationPayload(this.form, current.rowVersion),
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (this.embeddedModal()) {
        this.modalToast.show({ key: 'Changes saved.', severity: 'success', owns });
      } else {
        this.notice.set('Changes saved.');
      }
      this.updated.emit();
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        const failure = featureError(error, {
          [API_ERROR_CODES.MemberOrchard_NameAlreadyExists]: 'orchardName',
        });
        this.error.set(failure);
        if (failure?.conflict) this.versionReady.set(false);
        if (this.embeddedModal() && failure && !failure.conflict) {
          this.modalFailure.set(failure);
          if (!Object.keys(failure.fields).some((field) => field in this.form.controls)) {
            this.modalToast.show({
              key: failure.key,
              traceId: failure.traceId,
              owns: () => owns() && this.error() === failure,
            });
          }
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
  /**
   * Opens the status confirmation with the applicable reason validator.
   */
  protected confirmStatus(): void {
    const current = this.item();
    if (!current || this.form.dirty || !this.versionReady() || this.saving() || this.loading())
      return;
    this.targetActive.set(current.status !== 'Active');
    this.reason.setValidators(trimmedText(500, !this.targetActive()));
    this.reason.reset('');
    this.actionAttempt++;
    this.confirmVisible.set(true);
  }
  /**
   * Changes status once using the current version, preserving the reason on failure.
   * @returns {Promise<void>} Completion of status update and reload.
   */
  protected async changeStatus(): Promise<void> {
    const current = this.item();
    if (!current || this.saving() || !this.versionReady() || this.loading()) return;
    this.reason.markAsTouched();
    this.reason.updateValueAndValidity();
    if (this.reason.invalid) return;
    this.saving.set(true);
    this.error.set(null);
    const ticket = this.sequence;
    const attempt = ++this.actionAttempt;
    /** @returns Whether this modal action still belongs to the active view. */
    const owns = () =>
      !this.destroy.destroyed && this.item()?.id === current.id && attempt === this.actionAttempt;
    try {
      await this.service.status({
        id: current.id,
        body: {
          isActive: this.targetActive(),
          rowVersion: current.rowVersion,
          ...(!this.targetActive() ? { reason: this.reason.value.trim() } : {}),
        },
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.confirmVisible.set(false);
      this.modalToast.show({ key: 'Status updated.', severity: 'success', owns });
      this.updated.emit();
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        const failure = featureError(error);
        this.error.set(failure);
        if (failure?.conflict) this.versionReady.set(false);
        const already = error && typeof error === 'object' && 'error' in error ? error.error : null;
        if (
          already &&
          typeof already === 'object' &&
          'errorCode' in already &&
          (already.errorCode === API_ERROR_CODES.MemberOrchard_AlreadyActive ||
            already.errorCode === API_ERROR_CODES.MemberOrchard_AlreadyInactive)
        ) {
          this.confirmVisible.set(false);
          this.versionReady.set(false);
          this.notice.set('The status has already changed. Reload the record.');
          await this.load();
          return;
        }
        if (failure && !failure.conflict) {
          this.modalFailure.set(failure);
          if (!failure.fields['reason']) {
            this.modalToast.show({
              key: failure.key,
              traceId: failure.traceId,
              owns: () => owns() && this.error() === failure && this.confirmVisible(),
            });
          }
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
