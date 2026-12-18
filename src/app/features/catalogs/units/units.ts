import { Select } from 'primeng/select';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterChangePayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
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
import { UnitResponse as UnitDto, PaginationMetadata } from '@api/models';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, controlError } from '@core/http/utils/form-error.util';
import {
  CATALOG_EDIT_CONFLICT_MESSAGE,
  catalogError,
  catalogReadError,
  isCatalogVersionConflict,
} from '../utils/catalog-error.util';
import { CatalogsService } from '../services/catalogs.service';
import { unitForm } from '../utils/catalog-form.util';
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

@Component({
  selector: 'app-units',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    AppFilterComponent,
    Select,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    InputText,
    Message,
    Dialog,
  ],
  templateUrl: './units.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Units {
  private readonly service = inject(CatalogsService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private lastListQuery: string | null = null;
  private readonly listRoute = injectListRouteQuery();
  private listSequence = 0;
  private detailSequence = 0;
  private detailId = '';
  private page = 1;
  private term = '';
  private appliedStatus: 'Active' | 'Inactive' | '' = '';
  protected readonly canWrite = computed(
    () =>
      this.auth.role() === 'CooperativeRepresentative' &&
      this.auth.sessionState() === 'authenticated',
  );
  protected readonly rows = signal<UnitDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly listError = signal<FeatureError | null>(null);
  protected readonly notice = signal('');
  protected readonly selected = signal<UnitDto | null>(null);
  protected readonly latest = signal<UnitDto | null>(null);
  private readonly comparePending = signal(false);
  protected readonly compareLoading = signal(false);
  protected readonly compareError = signal<FeatureError | null>(null);
  protected readonly statusError = signal<FeatureError | null>(null);
  protected readonly canCompare = computed(
    () => this.visible() && this.canWrite() && this.mode() === 'edit' && this.comparePending(),
  );
  protected readonly statusItem = signal<UnitDto | null>(null);
  protected readonly statusTarget = signal(false);
  protected readonly statusReady = signal(false);
  protected readonly visible = signal(false);
  protected readonly mode = signal<'view' | 'create' | 'edit'>('view');
  protected readonly versionReady = signal(false);
  protected readonly filterFields: readonly FilterField[] = [
    {
      key: 'searchTerm',
      type: 'text',
      inputId: 'catalog-search',
      labelKey: 'Search code or name',
      placeholderKey: 'Search code or name',
      maxLength: 100,
    },
  ];
  protected readonly filterInitialValues = signal<FilterValues>({});
  protected readonly hasAppliedFilters = computed(
    () => !!(this.filterInitialValues()['searchTerm'] || this.appliedStatus),
  );
  protected readonly status = new FormControl<string | null>(null);
  private draftSearch = '';
  protected readonly parentFilter = signal('');
  protected readonly pageSize = signal<PageSize>(25);
  protected readonly form = unitForm();
  protected readonly formTick = signal(0);
  protected readonly controlError = controlError;
  protected readonly fields = [
    { key: 'name', label: 'Name' },
    { key: 'description', label: 'Catalog description' },
  ] satisfies { key: keyof ReturnType<typeof unitForm>['controls']; label: string }[];
  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.error()?.conflict) this.error.set(null);
    });
    this.listRoute.watch((query) => {
      const size = Number(readSingleListParam(query, 'PageSize'));
      const term = (readSingleListParam(query, 'SearchTerm') ?? '').trim();
      const status = readSingleListParam(query, 'Status');
      const pageSize = isValidPageSize(size) ? size : 25;
      const page = readListPageIndex(readSingleListParam(query, 'PageNumber'), pageSize) + 1;
      const appliedTerm = term.length <= 100 ? term : '';
      const appliedStatus = status === 'Active' || status === 'Inactive' ? status : '';
      const identity = JSON.stringify([page, pageSize, appliedTerm, appliedStatus]);
      if (identity === this.lastListQuery) return;
      this.lastListQuery = identity;
      this.page = page;
      this.pageSize.set(pageSize);
      this.term = appliedTerm;
      this.appliedStatus = appliedStatus;
      this.draftSearch = this.term;
      this.status.setValue(this.appliedStatus || null);
      this.filterInitialValues.set({ searchTerm: this.term });
      void this.load();
    });
  }
  /**
   * Fetches a page while ignoring superseded responses and retaining failures as errors rather than empty success.
   * @returns {Promise<void>} Completion of the latest list request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.listSequence;
    this.loading.set(true);
    this.listError.set(null);
    const status = this.appliedStatus;
    try {
      const result = await this.service.unitsGetPaged({
        PageNumber: this.page,
        PageSize: this.pageSize(),
        ...(this.term ? { SearchTerm: this.term } : {}),
        ...(status === 'Active' || status === 'Inactive' ? { Status: status } : {}),
      });
      if (this.destroy.destroyed || ticket !== this.listSequence) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.listSequence)
        this.listError.set(catalogError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.listSequence) this.loading.set(false);
    }
  }
  /**
   * Applies the submitted search and status from page one.
   * @param payload - Validated filter draft.
   */
  protected filter({ values }: FilterApplyPayload): void {
    const term = typeof values['searchTerm'] === 'string' ? values['searchTerm'].trim() : '';
    if (term.length > 100) return;
    this.draftSearch = term;
    const status = this.status.value;
    const appliedStatus = status === 'Active' || status === 'Inactive' ? status : '';
    if (this.page === 1 && term === this.term && appliedStatus === this.appliedStatus) {
      this.filterInitialValues.set({ searchTerm: term });
      void this.load();
      return;
    }
    this.listRoute.update({
      PageNumber: null,
      SearchTerm: term || null,
      Status: appliedStatus || null,
    });
  }

  /**
   * Keeps the text entered in the shared filter available to the status clear action.
   * @param payload - Current shared filter draft.
   */
  protected captureFilterDraft({ values, dirty }: FilterChangePayload): void {
    if (!dirty) return;
    this.draftSearch = typeof values['searchTerm'] === 'string' ? values['searchTerm'] : '';
  }

  /** Applies the current filter when the status clear icon is used. */
  protected clearFilterStatus(): void {
    this.status.setValue(null);
    this.filter({ values: { searchTerm: this.draftSearch }, sort: null });
  }

  /** Clears the search criteria and restores the default first page. */
  protected resetFilters(): void {
    this.status.reset();
    this.draftSearch = '';
    this.filterInitialValues.set({});
    this.listRoute.update({
      PageNumber: null,
      PageSize: null,
      SearchTerm: null,
      Status: null,
    });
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
    const page = event.pageSize === this.pageSize() ? event.pageIndex + 1 : 1;
    if ((page - 1) * event.pageSize > 2147483647) return;
    this.listRoute.update({ PageNumber: page, PageSize: event.pageSize });
  }
  /**
   * Opens a blank create form only for a representative.
   */
  protected create(): void {
    if (!this.canWrite() || this.saving()) return;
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
    this.form.reset({ name: '', description: '' });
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
    this.resetComparison();
    this.statusItem.set(null);
    this.statusError.set(null);
    this.error.set(null);
    this.detailLoading.set(true);
    try {
      const value = await this.service.unitsGetById({ id });
      if (this.destroy.destroyed || ticket !== this.detailSequence) return;
      if (value.id !== id) throw new Error('Unexpected catalog record ID');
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
  private apply(value: UnitDto): void {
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
   * Saves explicit create/update fields and reloads current detail and list data.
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
    this.saving.set(true);
    this.error.set(null);
    this.notice.set('');
    try {
      let id = selected?.id;
      if (this.mode() === 'create') {
        const result = await this.service.unitsCreateByName({
          body: {
            name: raw.name.trim(),
            description: raw.description.trim() || null,
          },
        });
        id = result.id;
      } else if (isUpdate && selected) {
        await this.service.unitsUpdate({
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
      if (id) await this.open(id, true);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence) {
        const conflict = isUpdate && isCatalogVersionConflict(error);
        const failure = catalogError(
          error,
          {
            [API_ERROR_CODES.Unit_NameAlreadyExists]: 'name',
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
      const value = await this.service.unitsGetById({ id });
      if (!this.ownsComparison(ticket, id)) return;
      if (value.id !== id) throw new Error('Unexpected catalog record ID');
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
   * @param row - Record whose status is being inspected.
   * @param refresh - Whether to retain the original requested transition while refreshing.
   * @returns {Promise<void>} Completion of the status read.
   */
  protected async statusDialog(row: UnitDto, refresh = false): Promise<void> {
    if (!this.canWrite() || this.saving()) return;
    if (!refresh) {
      this.close(false);
      this.statusItem.set(null);
    }
    this.saving.set(true);
    this.statusError.set(null);
    this.statusReady.set(false);
    try {
      const value = await this.service.unitsGetById({ id: row.id });
      if (this.destroy.destroyed) return;
      if (value.id !== row.id) throw new Error('Unexpected catalog record ID');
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
    this.statusError.set(null);
    try {
      await this.service.unitsUpdateStatus({
        id: current.id,
        body: { isActive: this.statusTarget(), rowVersion: current.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.statusItem.set(null);
      this.notice.set('Status updated.');
      await this.load();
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
