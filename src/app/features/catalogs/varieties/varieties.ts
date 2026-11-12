import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { VarietyDto, PaginationMetadata, PaginatedListOfFruitTypeDto } from '@api/models';
import { FruitTypesGetPaged$Params } from '@api/fn/fruit-types/fruit-types-get-paged';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError, controlError } from '@core/http/utils/form-error.util';
import { CatalogsService } from '../services/catalogs.service';
import { catalogForm } from '../utils/catalog-form.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import {
  PageSize,
  PageChangeEvent,
} from '@shared/components/app-pagination/models/pagination.model';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { Select } from 'primeng/select';
import { FruitTypePicker } from '../components/fruit-type-picker/fruit-type-picker';

@Component({
  selector: 'app-varieties',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    InputText,
    Message,
    Dialog,
    Select,
    Tag,
    Textarea,
    FruitTypePicker,
  ],
  templateUrl: './varieties.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Varieties {
  private readonly service = inject(CatalogsService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private listSequence = 0;
  private detailSequence = 0;
  private detailId = '';
  private page = 1;
  private term = '';
  protected readonly canWrite = computed(
    () =>
      this.auth.role() === 'CooperativeRepresentative' &&
      this.auth.sessionState() === 'authenticated',
  );
  protected readonly rows = signal<VarietyDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly listError = signal<FeatureError | null>(null);
  protected readonly notice = signal('');
  protected readonly selected = signal<VarietyDto | null>(null);
  protected readonly latest = signal<VarietyDto | null>(null);
  protected readonly statusItem = signal<VarietyDto | null>(null);
  protected readonly statusTarget = signal(false);
  protected readonly statusReady = signal(false);
  protected readonly visible = signal(false);
  protected readonly mode = signal<'view' | 'create' | 'edit'>('view');
  protected readonly versionReady = signal(false);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly status = new FormControl('', { nonNullable: true });
  protected readonly parentFilter = signal('');
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly form = catalogForm(150, true);
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;
  protected readonly fields = [
    { key: 'code', label: 'Code' },
    { key: 'name', label: 'Name' },
    { key: 'description', label: 'Description' },
  ] satisfies { key: keyof ReturnType<typeof catalogForm>['controls']; label: string }[];
  /**
   * Supplies generated paginated fruit types to the parent picker without cross-feature imports.
   * @param params - Generated fruit-type search parameters.
   * @returns {Promise<PaginatedListOfFruitTypeDto>} Backend page for parent selection.
   */
  protected readonly loadFruitTypes = (
    params: FruitTypesGetPaged$Params,
  ): Promise<PaginatedListOfFruitTypeDto> => this.service.fruitTypesGetPaged(params);
  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.error()?.conflict) this.error.set(null);
    });
    void this.load();
  }
  /**
   * Fetches a page while ignoring superseded responses and retaining failures as errors rather than empty success.
   * @returns {Promise<void>} Completion of the latest list request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.listSequence;
    this.loading.set(true);
    this.listError.set(null);
    const status = this.status.value;
    const parent = this.parentFilter();
    try {
      const result = await this.service.varietiesGetPaged({
        PageNumber: this.page,
        PageSize: this.pageSize(),
        ...(this.term ? { SearchTerm: this.term } : {}),
        ...(status === 'Active' || status === 'Inactive' ? { Status: status } : {}),
        ...(parent ? { FruitTypeId: parent } : {}),
      });
      if (this.destroy.destroyed || ticket !== this.listSequence) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.listSequence)
        this.listError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.listSequence) this.loading.set(false);
    }
  }
  /**
   * Applies search criteria and resets pagination to the first backend page.
   */
  protected filter(): void {
    if (this.search.value.trim().length > 100) return;
    this.term = this.search.value.trim();
    this.page = 1;
    void this.load();
  }
  /**
   * Updates the parent filter and requests the first page.
   * @param id - Parent fruit-type identifier or empty for all parents.
   */
  protected setParentFilter(id: string): void {
    this.parentFilter.set(id);
    this.page = 1;
    void this.load();
  }
  /**
   * Converts the shared zero-based paginator event to backend pagination.
   * @param event - Requested page and supported page size.
   */
  protected paginate(event: PageChangeEvent): void {
    if (
      !isValidPageSize(event.pageSize) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0
    )
      return;
    this.page = event.pageIndex + 1;
    this.pageSize.set(event.pageSize);
    void this.load();
  }
  /**
   * Opens a blank create form only for a representative.
   */
  protected create(): void {
    if (!this.canWrite() || this.saving()) return;
    this.detailSequence++;
    this.detailLoading.set(false);
    this.selected.set(null);
    this.latest.set(null);
    this.error.set(null);
    this.notice.set('');
    this.mode.set('create');
    this.form.enable();
    this.form.reset({ code: '', name: '', description: '', fruitTypeId: '' });
    this.versionReady.set(true);
    this.visible.set(true);
  }
  /**
   * Loads current detail data before viewing or editing a row.
   * @param id - Selected catalog record ID.
   * @param edit - Whether to enable the allowed mutable fields.
   * @returns {Promise<void>} Completion of detail loading.
   */
  protected async open(id: string, edit = false): Promise<void> {
    if (edit && !this.canWrite()) return;
    if (!this.saving()) this.notice.set('');
    const ticket = ++this.detailSequence;
    this.detailId = id;
    this.mode.set(edit ? 'edit' : 'view');
    this.visible.set(true);
    this.versionReady.set(false);
    this.selected.set(null);
    this.latest.set(null);
    this.error.set(null);
    this.detailLoading.set(true);
    try {
      const value = await this.service.varietiesGetById({ id });
      if (this.destroy.destroyed || ticket !== this.detailSequence) return;
      this.apply(value);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence)
        this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.detailSequence) this.detailLoading.set(false);
    }
  }
  /**
   * Retries a failed detail read without issuing the successful write again.
   * @returns {Promise<void>} Completion of the follow-up detail request.
   */
  protected async retryDetail(): Promise<void> {
    if (this.detailId && !this.saving() && !this.detailLoading()) {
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
      code: value.code,
      name: value.name,
      description: value.description ?? '',
      fruitTypeId: value.fruitTypeId,
    });
    this.form.controls.code.disable();
    this.form.controls.fruitTypeId.disable();
    this.versionReady.set(true);
    this.latest.set(null);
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
      this.detailLoading.set(false);
    }
  }
  /**
   * Saves explicit create/update fields and reloads current detail and list data.
   * @returns {Promise<void>} Completion of the write and follow-up reads.
   */
  protected async save(): Promise<void> {
    if (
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
    this.saving.set(true);
    this.error.set(null);
    this.notice.set('');
    try {
      let id = selected?.id;
      if (this.mode() === 'create') {
        const result = await this.service.varietiesCreate({
          body: {
            code: raw.code.trim(),
            name: raw.name.trim(),
            description: raw.description.trim() || null,
            fruitTypeId: raw.fruitTypeId,
          },
        });
        id = result.id;
      } else if (selected) {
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
      this.notice.set('Changes saved.');
      this.versionReady.set(false);
      if (id) await this.open(id, true);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence) {
        const failure = featureError(error, {
          [API_ERROR_CODES.Variety_CodeAlreadyExists]: 'code',
          [API_ERROR_CODES.Variety_NameAlreadyExists]: 'name',
          [API_ERROR_CODES.FruitType_NotFound]: 'fruitTypeId',
        });
        this.error.set(failure);
        if (failure?.conflict) this.versionReady.set(false);
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
  /**
   * Reads the latest version for explicit comparison without replacing a draft.
   * @returns {Promise<void>} Completion of the comparison read.
   */
  protected async compare(): Promise<void> {
    const selected = this.selected();
    if (!selected || this.saving() || this.detailLoading()) return;
    const ticket = this.detailSequence;
    this.detailLoading.set(true);
    try {
      const value = await this.service.varietiesGetById({ id: selected.id });
      if (!this.destroy.destroyed && ticket === this.detailSequence) this.latest.set(value);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence)
        this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.detailSequence) this.detailLoading.set(false);
    }
  }
  /**
   * Accepts the freshly inspected version for a deliberate subsequent save.
   * @param keepDraft - Whether to retain edited values instead of accepting server fields.
   */
  protected acceptLatest(keepDraft: boolean): void {
    const value = this.latest();
    if (!value) return;
    if (keepDraft) {
      this.selected.set(value);
      this.latest.set(null);
      this.versionReady.set(true);
    } else this.apply(value);
    this.error.set(null);
  }
  /**
   * Reads current status before opening a confirmation, or explicitly refreshes a conflicting status.
   * @param row - Record whose status is being inspected.
   * @param refresh - Whether to retain the original requested transition while refreshing.
   * @returns {Promise<void>} Completion of the status read.
   */
  protected async statusDialog(row: VarietyDto, refresh = false): Promise<void> {
    if (!this.canWrite() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.statusReady.set(false);
    try {
      const value = await this.service.varietiesGetById({ id: row.id });
      if (this.destroy.destroyed) return;
      this.statusItem.set(value);
      if (!refresh) this.statusTarget.set(value.status !== 'Active');
      this.statusReady.set(true);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
  /**
   * Sends one confirmed status transition, with no automatic retry on conflict or transport errors.
   * @returns {Promise<void>} Completion of the status change and list reload.
   */
  protected async changeStatus(): Promise<void> {
    const current = this.statusItem();
    if (
      !current ||
      !this.canWrite() ||
      this.saving() ||
      !this.statusReady() ||
      (current.status === 'Active') === this.statusTarget()
    )
      return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.varietiesUpdateStatus({
        id: current.id,
        body: { isActive: this.statusTarget(), rowVersion: current.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.statusItem.set(null);
      this.notice.set('Status updated.');
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) {
        this.error.set(featureError(error));
        this.statusReady.set(false);
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
