import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MemberOrchardDetailDto } from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError, controlError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { MemberOrchardsService } from '../services/member-orchards.service';
import { orchardForm, informationPayload, trimmedText } from '../utils/orchard-form.util';
import { Button } from 'primeng/button';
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
    InputText,
    Message,
    Dialog,
    Textarea,
  ],
  templateUrl: './orchard-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardDetail {
  private readonly service = inject(MemberOrchardsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private id = '';
  private sequence = 0;
  protected readonly form = orchardForm();
  protected readonly reason = new FormControl('', { nonNullable: true });
  protected readonly item = signal<MemberOrchardDetailDto | null>(null);
  protected readonly latest = signal<MemberOrchardDetailDto | null>(null);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly notice = signal('');
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly versionReady = signal(false);
  protected readonly confirmVisible = signal(false);
  protected readonly targetActive = signal(false);
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly fields = [
    { key: 'orchardCode', label: 'Orchard code' },
    { key: 'orchardName', label: 'Orchard name' },
    { key: 'address', label: 'Address' },
    { key: 'approximateArea', label: 'Area (m²)' },
    { key: 'contactInformation', label: 'Contact information' },
  ] satisfies { key: keyof ReturnType<typeof orchardForm>['controls']; label: string }[];
  constructor() {
    this.form.controls.orchardCode.disable();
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
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id = params.get('id') ?? '';
      this.item.set(null);
      this.latest.set(null);
      this.versionReady.set(false);
      void this.load();
    });
  }
  /**
   * Loads a current version, optionally preserving the draft for conflict comparison.
   * @param compare - Whether to stage the new version instead of replacing the form.
   * @returns {Promise<void>} Completion of the latest detail request.
   */
  protected async load(compare = false): Promise<void> {
    const ticket = ++this.sequence;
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
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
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
      orchardCode: value.orchardCode,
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
    try {
      await this.service.update({
        id: current.id,
        body: informationPayload(this.form, current.rowVersion),
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.notice.set('Changes saved.');
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        const failure = featureError(error);
        this.error.set(failure);
        if (failure?.conflict) this.versionReady.set(false);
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
      this.notice.set('Status updated.');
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
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
