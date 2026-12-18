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
import { VarietyResponse as VarietyDto } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, controlError } from '@core/http/utils/form-error.util';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe } from '@ngx-translate/core';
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
  catalogReadError,
  isCatalogVersionConflict,
  varietyForm,
} from '@app/features/catalogs/components/catalog-dialog-support';

export interface VarietyDialogParent {
  readonly id: string;
  readonly name: string;
}

@Component({
  selector: 'app-variety-dialog',
  imports: [ReactiveFormsModule, TranslatePipe, Button, InputText, Message, Dialog, Tag, Textarea],
  templateUrl: './variety-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyDialog {
  private readonly service = inject(CatalogsService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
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
  protected readonly notice = signal('');
  protected readonly selected = signal<VarietyDto | null>(null);
  protected readonly latest = signal<VarietyDto | null>(null);
  private readonly comparePending = signal(false);
  protected readonly compareLoading = signal(false);
  protected readonly compareError = signal<FeatureError | null>(null);
  protected readonly statusError = signal<FeatureError | null>(null);
  protected readonly canCompare = computed(
    () => this.visible() && this.canWrite() && this.mode() === 'edit' && this.comparePending(),
  );
  protected readonly statusItem = signal<VarietyDto | null>(null);
  protected readonly statusTarget = signal(false);
  protected readonly statusReady = signal(false);
  protected readonly visible = signal(false);
  protected readonly mode = signal<'view' | 'create' | 'edit'>('view');
  protected readonly versionReady = signal(false);
  protected readonly createParent = signal<VarietyDialogParent | null>(null);
  protected readonly form = varietyForm();
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;
  protected readonly fields = [
    { key: 'name', label: 'Name' },
    { key: 'description', label: 'Catalog description' },
  ] satisfies { key: keyof ReturnType<typeof varietyForm>['controls']; label: string }[];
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
   * Opens an editor bound to the fruit type selected by the representative.
   * @param parent - Parent context carried by the selected table row.
   */
  public create(parent: VarietyDialogParent): void {
    if (!this.canWrite() || this.saving() || !isRecordId(parent.id)) return;
    this.createParent.set({ id: parent.id, name: parent.name });
    this.detailSequence++;
    this.detailId = '';
    this.detailLoading.set(false);
    this.selected.set(null);
    this.resetComparison();
    this.statusItem.set(null);
    this.statusError.set(null);
    this.error.set(null);
    this.notice.set('');
    this.mode.set('create');
    this.form.enable();
    this.form.reset({ fruitTypeId: parent.id });
    this.form.controls.fruitTypeId.disable();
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
    this.notice.set('');
    await this.readDetail(id, edit);
  }

  /**
   * Loads a snapshot for a new editor session or refreshes it after a successful write.
   * @param id - Selected catalog record ID.
   * @param edit - Whether the form needs a version token for editing.
   * @returns {Promise<void>} Settlement of the detail request.
   */
  private async readDetail(id: string, edit: boolean): Promise<void> {
    this.createParent.set(null);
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
    this.detailLoading.set(true);
    try {
      const value = await this.service.varietiesGetById({ id });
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
  private apply(value: VarietyDto): void {
    this.selected.set(value);
    this.form.reset({
      name: value.name,
      description: value.description ?? '',
      fruitTypeId: value.fruitTypeId,
    });
    this.form.controls.fruitTypeId.disable();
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
    const parent = this.createParent();
    if (this.mode() === 'create' && !parent) return;
    this.saving.set(true);
    this.error.set(null);
    this.notice.set('');
    try {
      let id = selected?.id;
      if (this.mode() === 'create' && parent) {
        const result = await this.service.varietiesCreate({
          body: {
            name: raw.name.trim(),
            description: raw.description.trim() || null,
            fruitTypeId: parent.id,
          },
        });
        id = result.id;
      } else if (isUpdate && selected) {
        await this.service.varietiesUpdate({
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
      this.notice.set('Changes saved.');
      this.versionReady.set(false);
      const parentId = parent?.id ?? selected?.fruitTypeId;
      if (parentId) this.changed.emit(parentId);
      if (id) await this.readDetail(id, this.canWrite());
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence) {
        const conflict = isUpdate && isCatalogVersionConflict(error);
        const failure = catalogError(
          error,
          {
            [API_ERROR_CODES.Variety_NameAlreadyExists]: 'name',
            [API_ERROR_CODES.FruitType_NotFound]: 'fruitTypeId',
          },
          conflict ? CATALOG_EDIT_CONFLICT_MESSAGE : undefined,
        );
        this.error.set(failure);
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
      const value = await this.service.varietiesGetById({ id });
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
   * @param refresh - Whether to retain the original requested transition while refreshing.
   * @returns {Promise<void>} Completion of the status read.
   */
  public async statusDialog(id: string, refresh = false): Promise<void> {
    if (!this.canWrite() || this.saving()) return;
    if (!refresh) {
      this.close(false);
      this.statusItem.set(null);
    }
    this.saving.set(true);
    this.statusError.set(null);
    this.statusReady.set(false);
    try {
      const value = await this.service.varietiesGetById({ id });
      if (this.destroy.destroyed || !this.canWrite()) return;
      if (value.id !== id || !value.rowVersion?.trim()) {
        throw new Error('Invalid catalog status snapshot');
      }
      this.statusItem.set(value);
      if (!refresh) this.statusTarget.set(value.status !== 'Active');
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
    try {
      await this.service.varietiesUpdateStatus({
        id: current.id,
        body: { isActive: this.statusTarget(), rowVersion: current.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.statusItem.set(null);
      this.notice.set('Status updated.');
      this.changed.emit(current.fruitTypeId);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) {
        this.statusError.set(
          catalogError(
            error,
            {},
            'This record changed. Reload the record before confirming again.',
          ),
        );
        this.statusReady.set(false);
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
