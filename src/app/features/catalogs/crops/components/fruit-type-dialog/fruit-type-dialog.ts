import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { FruitTypeResponse as FruitTypeDto } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, controlError } from '@core/http/utils/form-error.util';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import {
  CatalogsService,
  CATALOG_EDIT_CONFLICT_MESSAGE,
  catalogError,
  catalogMutationToastKey,
  catalogReadError,
  isCatalogVersionConflict,
  fruitTypeForm,
} from '@app/features/catalogs/components/catalog-dialog-support';

@Component({
  selector: 'app-fruit-type-dialog',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    InputText,
    Message,
    Dialog,
    ModalFocus,
    Tag,
    Textarea,
  ],
  templateUrl: './fruit-type-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FruitTypeDialog {
  private readonly service = inject(CatalogsService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private mutationAttempt = 0;
  private detailSequence = 0;
  private detailId = '';
  protected readonly canWrite = computed(
    () =>
      this.auth.role() === 'CooperativeRepresentative' &&
      this.auth.sessionState() === 'authenticated',
  );
  protected readonly detailLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly saveErrorBanner = signal(false);
  protected readonly selected = signal<FruitTypeDto | null>(null);
  protected readonly latest = signal<FruitTypeDto | null>(null);
  private readonly comparePending = signal(false);
  protected readonly compareLoading = signal(false);
  protected readonly compareError = signal<FeatureError | null>(null);
  protected readonly statusError = signal<FeatureError | null>(null);
  protected readonly canCompare = computed(
    () => this.visible() && this.canWrite() && this.mode() === 'edit' && this.comparePending(),
  );
  protected readonly statusItem = signal<FruitTypeDto | null>(null);
  protected readonly statusTarget = signal(false);
  protected readonly statusReady = signal(false);
  protected readonly visible = signal(false);
  protected readonly mode = signal<'view' | 'create' | 'edit'>('view');
  protected readonly versionReady = signal(false);
  protected readonly form = fruitTypeForm();
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;
  protected readonly fields = [
    { key: 'name', label: 'Name' },
    { key: 'description', label: 'Catalog description' },
  ] satisfies { key: keyof ReturnType<typeof fruitTypeForm>['controls']; label: string }[];
  /** Reports the affected fruit type after a confirmed write. */
  public readonly changed = output<string>();

  /** Indicates when the editor owns an in-flight write or status read. */
  public readonly busy = this.saving.asReadonly();

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.error()?.conflict) this.error.set(null);
    });
  }
  /**
   * Opens a blank create form only for a representative.
   */
  public create(): void {
    if (!this.canWrite() || this.saving()) return;
    this.detailSequence++;
    this.detailId = '';
    this.detailLoading.set(false);
    this.selected.set(null);
    this.resetComparison();
    this.statusItem.set(null);
    this.statusError.set(null);
    this.error.set(null);
    ++this.mutationAttempt;
    this.mode.set('create');
    this.form.enable();
    this.form.reset();
    this.versionReady.set(true);
    this.visible.set(true);
  }
  /**
   * Loads current detail data before viewing or editing a row.
   * @param id - Selected catalog record ID.
   * @param edit - Whether to enable the allowed mutable fields.
   * @returns {Promise<void>} Completion of detail loading.
   */
  public async open(id: string, edit = false): Promise<void> {
    if (this.saving() || (edit && !this.canWrite())) return;
    ++this.mutationAttempt;
    await this.readDetail(id, edit);
  }

  /**
   * Loads a snapshot for a new editor session or refreshes it after a successful write.
   * @param id - Selected catalog record ID.
   * @param edit - Whether the form needs a version token for editing.
   * @returns {Promise<void>} Settlement of the detail request.
   */
  private async readDetail(id: string, edit: boolean): Promise<void> {
    const ticket = ++this.detailSequence;
    this.detailId = id;
    this.mode.set(edit ? 'edit' : 'view');
    this.visible.set(true);
    this.versionReady.set(false);
    this.selected.set(null);
    this.resetComparison();
    this.statusItem.set(null);
    this.statusError.set(null);
    this.error.set(null);
    this.saveErrorBanner.set(true);
    this.detailLoading.set(true);
    try {
      const value = await this.service.fruitTypesGetById({ id });
      if (this.destroy.destroyed || ticket !== this.detailSequence) return;
      if (value.id !== id || (edit && !value.rowVersion?.trim())) {
        throw new Error('Invalid catalog editor snapshot');
      }
      this.apply(value);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence)
        this.error.set(catalogReadError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.detailSequence) this.detailLoading.set(false);
    }
  }
  /**
   * Retries a failed detail read without issuing the successful write again.
   * @returns {Promise<void>} Completion of the follow-up detail request.
   */
  protected async retryDetail(): Promise<void> {
    if (
      this.visible() &&
      this.detailId &&
      !this.selected() &&
      !this.saving() &&
      !this.detailLoading()
    ) {
      await this.open(this.detailId, this.mode() === 'edit');
    }
  }

  /**
   * Resets allowed form fields from a current backend snapshot.
   * @param value - Catalog detail returned by the backend.
   */
  private apply(value: FruitTypeDto): void {
    this.selected.set(value);
    this.form.reset({
      name: value.name,
      description: value.description ?? '',
    });
    this.versionReady.set(true);
  }
  /**
   * Closes the editor and prevents an older detail request from reopening or changing it.
   * @param visible - Requested dialog visibility.
   */
  protected close(visible: boolean): void {
    if (this.saving()) return;
    this.visible.set(visible);
    if (!visible) {
      this.detailSequence++;
      this.detailId = '';
      this.detailLoading.set(false);
      this.resetComparison();
    }
  }
  /**
   * Saves editable fields and publishes the affected fruit type before refreshing detail.
   * @returns {Promise<void>} Completion of the write and follow-up reads.
   */
  protected async save(): Promise<void> {
    if (
      !this.visible() ||
      !this.canWrite() ||
      this.saving() ||
      this.detailLoading() ||
      !this.versionReady() ||
      this.mode() === 'view'
    )
      return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const selected = this.selected();
    const ticket = this.detailSequence;
    const isUpdate = this.mode() === 'edit' && selected?.id === this.detailId;
    if (this.mode() === 'edit' && (!isUpdate || !selected?.rowVersion?.trim())) return;
    this.saving.set(true);
    this.error.set(null);
    this.saveErrorBanner.set(false);
    const attempt = ++this.mutationAttempt;
    const epoch = this.auth.sessionEpoch();
    /** @returns Whether the catalog still owns this notification. */
    const ownsToast = (): boolean =>
      !this.destroy.destroyed &&
      this.canWrite() &&
      this.auth.sessionEpoch() === epoch &&
      this.mutationAttempt === attempt;
    try {
      let id = selected?.id;
      if (this.mode() === 'create') {
        const result = await this.service.fruitTypesCreate({
          body: {
            name: raw.name.trim(),
            description: raw.description.trim() || null,
          },
        });
        id = result.id;
      } else if (isUpdate && selected) {
        await this.service.fruitTypesUpdate({
          id: selected.id,
          body: {
            name: raw.name.trim(),
            description: raw.description.trim() || null,
            rowVersion: selected.rowVersion,
          },
        });
      }
      if (this.destroy.destroyed || ticket !== this.detailSequence) return;
      this.resetComparison();
      this.modalToast.show({ key: 'Changes saved.', severity: 'success', owns: ownsToast });
      this.versionReady.set(false);
      if (id) {
        this.changed.emit(id);
        await this.readDetail(id, this.canWrite());
      }
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence) {
        const conflict = isUpdate && isCatalogVersionConflict(error);
        const failure = catalogError(
          error,
          {
            [API_ERROR_CODES.FruitType_NameAlreadyExists]: 'name',
          },
          conflict ? CATALOG_EDIT_CONFLICT_MESSAGE : undefined,
        );
        this.error.set(failure);
        const key = catalogMutationToastKey(error, failure, (field) =>
          Object.hasOwn(this.form.controls, field),
        );
        if (key) {
          this.modalToast.show({
            key,
            traceId: failure?.traceId,
            owns: () => ownsToast() && this.visible(),
          });
        }
        if (conflict) {
          this.comparePending.set(true);
          this.versionReady.set(false);
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
  /**
   * Clears the comparison state when leaving or resolving the current edit session.
   */
  private resetComparison(): void {
    this.comparePending.set(false);
    this.compareLoading.set(false);
    this.compareError.set(null);
    this.latest.set(null);
  }

  /**
   * Checks that an asynchronous comparison still belongs to the visible edit.
   * @param ticket - Detail session number captured before the comparison read.
   * @param id - Identifier requested during that session.
   * @returns {boolean} Whether to apply the comparison outcome.
   */
  private ownsComparison(ticket: number, id: string): boolean {
    return (
      !this.destroy.destroyed &&
      ticket === this.detailSequence &&
      id === this.detailId &&
      this.canCompare()
    );
  }

  /**
   * Reads the latest version for explicit comparison without replacing a draft.
   * @returns {Promise<void>} Completion of the comparison read.
   */
  protected async compare(): Promise<void> {
    const selected = this.selected();
    if (!this.canCompare() || !selected || this.saving() || this.compareLoading() || this.latest())
      return;
    const ticket = this.detailSequence;
    const id = selected.id;
    this.compareLoading.set(true);
    this.compareError.set(null);
    try {
      const value = await this.service.fruitTypesGetById({ id });
      if (!this.ownsComparison(ticket, id)) return;
      if (value.id !== id || !value.rowVersion?.trim()) {
        throw new Error('Invalid catalog comparison snapshot');
      }
      this.latest.set(value);
    } catch (error: unknown) {
      if (this.ownsComparison(ticket, id)) {
        this.compareError.set(catalogReadError(error));
      }
    } finally {
      if (this.ownsComparison(ticket, id)) this.compareLoading.set(false);
    }
  }

  /**
   * Accepts the freshly inspected version for a deliberate subsequent save.
   * @param keepDraft - Whether to retain edited values instead of accepting server fields.
   */
  protected acceptLatest(keepDraft: boolean): void {
    const value = this.latest();
    if (!this.canCompare() || !value || value.id !== this.detailId) return;
    if (keepDraft) this.selected.set(value);
    else this.apply(value);
    this.versionReady.set(true);
    this.resetComparison();
    this.error.set(null);
  }

  /**
   * Reads current status before opening a confirmation, or explicitly refreshes a conflicting status.
   * @param id - Record whose status is being inspected.
   * @param target - Desired state from the table or the original confirmation on reload.
   * @returns {Promise<void>} Completion of the status read.
   */
  public async statusDialog(id: string, target?: boolean): Promise<void> {
    if (!this.canWrite() || this.saving()) return;
    if (this.statusItem()?.id !== id) {
      this.close(false);
      this.statusItem.set(null);
    }
    this.saving.set(true);
    this.statusError.set(null);
    this.statusReady.set(false);
    ++this.mutationAttempt;
    try {
      const value = await this.service.fruitTypesGetById({ id });
      if (this.destroy.destroyed || !this.canWrite()) return;
      if (value.id !== id || !value.rowVersion?.trim()) {
        throw new Error('Invalid catalog status snapshot');
      }
      const active = value.status === 'Active';
      if (target === active) {
        // Another editor already applied the requested change. Refresh without reversing it.
        this.statusItem.set(null);
        this.changed.emit(value.id);
        return;
      }
      this.statusItem.set(value);
      this.statusTarget.set(target ?? !active);
      this.statusReady.set(true);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.statusError.set(catalogReadError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
  /**
   * Sends one confirmed status transition, with no automatic retry on conflict or transport errors.
   * @returns {Promise<void>} Settlement of the status write.
   */
  protected async changeStatus(): Promise<void> {
    const current = this.statusItem();
    if (
      !current ||
      !this.canWrite() ||
      this.saving() ||
      !this.statusReady() ||
      !current.rowVersion?.trim() ||
      (current.status === 'Active') === this.statusTarget()
    )
      return;
    this.saving.set(true);
    this.statusError.set(null);
    const attempt = ++this.mutationAttempt;
    const epoch = this.auth.sessionEpoch();
    /** @returns Whether the status action still owns this notification. */
    const ownsToast = (): boolean =>
      !this.destroy.destroyed &&
      this.canWrite() &&
      this.auth.sessionEpoch() === epoch &&
      this.mutationAttempt === attempt;
    try {
      await this.service.fruitTypesUpdateStatus({
        id: current.id,
        body: { isActive: this.statusTarget(), rowVersion: current.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.statusItem.set(null);
      this.modalToast.show({ key: 'Status updated.', severity: 'success', owns: ownsToast });
      this.changed.emit(current.id);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) {
        const failure = catalogError(
          error,
          {},
          'This record changed. Reload the record before confirming again.',
        );
        this.statusError.set(failure?.conflict ? failure : null);
        const key = catalogMutationToastKey(error, failure, () => false);
        if (key) {
          this.modalToast.show({
            key,
            traceId: failure?.traceId,
            owns: () => ownsToast() && this.statusItem() === current,
          });
        }
        this.statusReady.set(false);
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
