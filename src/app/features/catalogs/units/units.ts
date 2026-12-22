import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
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
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { UnitProductLookupService } from './components/unit-product-lookup.service';
import { UnitProductPicker, UnitProductOption } from './components/unit-product-picker';
import { UnitProductEditor, UnitProductDraft } from './components/unit-product-editor';
import {
  isPurchase,
  isStock,
  parseUnitFactor,
} from '../input-products/utils/input-product-unit.util';
import {
  InputProductLinkRequest,
  InputProductResponse,
  UnitNameOptionResponse,
  UnitResponse as UnitDto,
  PaginationMetadata,
} from '@api/models';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { AuthService } from '@core/auth/auth.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { FeatureError, controlError } from '@core/http/utils/form-error.util';
import {
  CATALOG_EDIT_CONFLICT_MESSAGE,
  catalogError,
  catalogMutationToastKey,
  catalogReadError,
  isCatalogVersionConflict,
  unitWriteError,
} from '../utils/catalog-error.util';
import { CatalogsService } from '../services/catalogs.service';
import { unitForm } from '../utils/catalog-form.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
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
import { Tooltip } from 'primeng/tooltip';

@Component({
  selector: 'app-units',
  imports: [
    UnitProductPicker,
    UnitProductEditor,
    Tooltip,
    ReactiveFormsModule,
    TranslatePipe,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    Button,
    InputText,
    Message,
    Dialog,
    ModalFocus,
  ],
  templateUrl: './units.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Units {
  private readonly service = inject(CatalogsService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private mutationAttempt = 0;
  private lastListQuery: string | null = null;
  private readonly listRoute = injectListRouteQuery();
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
  protected readonly rows = signal<UnitNameOptionResponse[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly loading = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly listError = signal<FeatureError | null>(null);
  protected readonly saveErrorBanner = signal(false);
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
      labelKey: 'Search by name',
      placeholderKey: 'Search by name',
      maxLength: 100,
    },
  ];
  protected readonly filterInitialValues = signal<FilterValues>({});
  private readonly lookup = inject(UnitProductLookupService);
  private readonly productId = signal('');
  private readonly picker = viewChild(UnitProductPicker);
  protected readonly filterProduct = signal<UnitProductOption | null>(null);
  protected readonly hasAppliedFilters = computed(
    () => !!this.filterInitialValues()['searchTerm'] || !!this.productId(),
  );
  private readonly editor = viewChild<UnitProductEditor>('editor');
  protected readonly products = signal<readonly UnitProductDraft[]>([]);
  protected readonly submitted = signal(false);
  protected readonly latestProducts = computed(() => this.productDrafts(this.latest()));
  protected readonly linkError = computed(
    () =>
      this.error()?.fields?.['inputProductLinks'] ??
      Object.entries(this.error()?.fields ?? {}).find(([field]) =>
        /^inputProductLinks(?:\[|\.|$)/i.test(field),
      )?.[1],
  );

  /**
   * Resolve the stock label from an explicit base on the selected product.
   * @param product - Product from the picker page.
   * @returns {string | undefined} Known stock unit name.
   */
  protected readonly stockNameFor = (product: InputProductResponse): string | undefined =>
    product.unitLinks?.find((link) => link.isStockUnit && link.conversionFactor === 1)?.unitName;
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
      const id = readSingleListParam(query, 'InputProductId')?.toLowerCase() ?? '';
      const invalidId = query.has('InputProductId') && !isRecordId(id);
      if (query.has('Status') || query.has('FruitTypeId') || invalidId) {
        this.listRoute.update(
          { Status: null, FruitTypeId: null, ...(invalidId ? { InputProductId: null } : {}) },
          true,
        );
        return;
      }
      const size = Number(readSingleListParam(query, 'PageSize'));
      const term = (readSingleListParam(query, 'SearchTerm') ?? '').trim();
      const pageSize = isValidPageSize(size) ? size : 25;
      const page = readListPageIndex(readSingleListParam(query, 'PageNumber'), pageSize) + 1;
      const appliedTerm = term.length <= 100 ? term : '';
      const identity = JSON.stringify([page, pageSize, appliedTerm, id]);
      if (identity === this.lastListQuery) return;
      this.lastListQuery = identity;
      this.page = page;
      this.pageSize.set(pageSize);
      this.term = appliedTerm;
      this.productId.set(id);
      if (this.filterProduct()?.id !== id) this.filterProduct.set(null);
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
    this.rows.set([]);
    this.metadata.set(null);
    this.loading.set(true);
    this.listError.set(null);
    try {
      const id = this.productId();
      if (id && this.filterProduct()?.id !== id) {
        const product = await this.lookup.detail(id);
        if (this.destroy.destroyed || ticket !== this.listSequence) return;
        if (product.id.toLowerCase() !== id || !product.productName.trim())
          throw new Error('Invalid product detail');
        this.filterProduct.set({ id, name: product.productName });
      }
      const result = await this.service.unitsGetNameOptions({
        ...(id ? { InputProductId: id } : {}),
        PageNumber: this.page,
        PageSize: this.pageSize(),
        ...(this.term ? { SearchTerm: this.term } : {}),
      });
      if (this.destroy.destroyed || ticket !== this.listSequence) return;
      this.rows.set(result.items);
      this.metadata.set(result.metadata);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.listSequence)
        this.listError.set(catalogReadError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.listSequence) this.loading.set(false);
    }
  }
  /**
   * Applies the submitted name and product filters from page one.
   * @param payload - Validated filter draft.
   */
  protected filter(payload: FilterApplyPayload): void {
    const { values } = payload;
    const term = typeof values['searchTerm'] === 'string' ? values['searchTerm'].trim() : '';
    if (term.length > 100) return;
    if (this.loading() && this.productId() && !this.filterProduct()) return;
    const id = this.filterProduct()?.id ?? '';
    if (this.page === 1 && term === this.term && id === this.productId()) {
      this.filterInitialValues.set({ searchTerm: term });
      void this.load();
      return;
    }
    this.listRoute.update({
      PageNumber: null,
      SearchTerm: term || null,
      InputProductId: id || null,
    });
  }

  /** Clears the search criteria and restores the default first page. */
  protected resetFilters(): void {
    this.picker()?.resetSearch();
    this.filterProduct.set(null);
    this.filterInitialValues.set({});
    this.listRoute.update({
      PageNumber: null,
      PageSize: null,
      SearchTerm: null,
      InputProductId: null,
    });
  }

  /**
   * Format the full linked names for both the truncated cell and its tooltip.
   * @param row - Unit from the current page.
   * @returns {string} Product names in server order.
   */
  protected productNames(row: UnitNameOptionResponse): string {
    return row.inputProductLinks?.map((link) => link.productName).join(', ') ?? '';
  }

  /**
   * Restore editor values without inferring roles from names.
   * @param value - Unit detail or a new unit.
   * @returns {UnitProductDraft[]} Independent editor rows.
   */
  private productDrafts(value: UnitDto | null): UnitProductDraft[] {
    return (value?.inputProductLinks ?? []).map((link) => ({
      product: { id: link.inputProductId, name: link.productName },
      status: link.status,
      role: link.isStockUnit
        ? link.isPurchaseUnit
          ? 'both'
          : 'stock'
        : link.isPurchaseUnit
          ? 'purchase'
          : 'pending',
      factorText: link.conversionFactor?.toString() ?? '',
      defaultPurchase: link.isDefaultPurchase,
    }));
  }

  /**
   * Compare editable values by ID so a rename never rewrites unchanged links.
   * @returns {boolean} Whether the draft replaces the server collection.
   */
  private linksChanged(): boolean {
    const saved = new Map(
      this.selected()?.inputProductLinks?.map((link) => [link.inputProductId, link]),
    );
    return (
      saved.size !== this.products().length ||
      this.products().some((row) => {
        const link = saved.get(row.product.id);
        return (
          !link ||
          link.isStockUnit !== isStock(row.role) ||
          link.isPurchaseUnit !== isPurchase(row.role) ||
          link.isDefaultPurchase !== row.defaultPurchase ||
          link.conversionFactor !== parseUnitFactor(row.factorText)
        );
      })
    );
  }

  /**
   * Keep the local collection and clear superseded validation feedback.
   * @param draft - Full selection across all product pages.
   */
  protected editProducts(draft: readonly UnitProductDraft[]): void {
    if (this.saving() || !this.canWrite() || this.mode() === 'view') return;
    this.products.set(draft);
    if (!this.error()?.conflict) this.error.set(null);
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
    this.products.set([]);
    this.submitted.set(false);
    this.resetComparison();
    this.statusItem.set(null);
    this.statusError.set(null);
    this.error.set(null);
    ++this.mutationAttempt;
    this.saveErrorBanner.set(false);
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
    if (!this.saving()) ++this.mutationAttempt;
    const ticket = ++this.detailSequence;
    this.detailId = id;
    this.mode.set(edit ? 'edit' : 'view');
    this.visible.set(true);
    this.versionReady.set(false);
    this.selected.set(null);
    this.products.set([]);
    this.submitted.set(false);
    this.resetComparison();
    this.statusItem.set(null);
    this.statusError.set(null);
    this.error.set(null);
    this.saveErrorBanner.set(true);
    this.form.reset({ name: '', description: '' });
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
    this.products.set(this.productDrafts(value));
    this.submitted.set(false);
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
      this.selected.set(null);
      this.error.set(null);
      this.versionReady.set(false);
      this.products.set([]);
      this.submitted.set(false);
      this.form.reset({ name: '', description: '' });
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
    this.submitted.set(true);
    if (!this.form.valid || !this.editor()?.valid()) return;
    const inputProductLinks = this.products().map((row): InputProductLinkRequest => ({
      inputProductId: row.product.id,
      isStockUnit: isStock(row.role),
      isPurchaseUnit: isPurchase(row.role),
      conversionFactor: parseUnitFactor(row.factorText),
      isDefaultPurchase: row.defaultPurchase,
    }));
    const raw = this.form.getRawValue();
    const selected = this.selected();
    const ticket = this.detailSequence;
    const isUpdate = this.mode() === 'edit' && selected?.id === this.detailId;
    if (this.mode() === 'edit' && !isUpdate) return;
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
        const result = await this.service.unitsCreateByName({
          body: {
            inputProductLinks,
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
            ...(this.linksChanged() ? { inputProductLinks } : {}),
            rowVersion: selected.rowVersion,
          },
        });
      }
      if (this.destroy.destroyed || ticket !== this.detailSequence) return;
      this.resetComparison();
      this.modalToast.show({ key: 'Changes saved.', severity: 'success', owns: ownsToast });
      this.versionReady.set(false);
      if (id) await this.open(id, true);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence) {
        const conflict = isUpdate && isCatalogVersionConflict(error);
        const failure = unitWriteError(error, conflict ? CATALOG_EDIT_CONFLICT_MESSAGE : undefined);
        this.error.set(failure);
        const key = catalogMutationToastKey(
          error,
          failure,
          (field) =>
            Object.hasOwn(this.form.controls, field) ||
            /^inputProductLinks(?:\[|\.|$)/i.test(field),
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
    if (keepDraft) {
      const latest = this.latestProducts();
      if (this.linksChanged()) {
        const byId = new Map(latest.map((row) => [row.product.id, row]));
        this.products.update((rows) =>
          rows.map((row) => {
            const current = byId.get(row.product.id);
            return current ? { ...row, product: current.product, status: current.status } : row;
          }),
        );
      } else {
        this.products.set(latest);
      }
      this.selected.set(value);
    } else this.apply(value);
    this.versionReady.set(true);
    this.resetComparison();
    this.error.set(null);
  }

  /**
   * Reads current status before opening a confirmation, or explicitly refreshes a conflicting status.
   * @param id - Identifier of the record whose status is being inspected.
   * @param refresh - Whether to retain the original requested transition while refreshing.
   * @returns {Promise<void>} Completion of the status read.
   */
  protected async statusDialog(id: string, refresh = false): Promise<void> {
    if (!this.canWrite() || this.saving()) return;
    if (!refresh) {
      this.close(false);
      this.statusItem.set(null);
    }
    this.saving.set(true);
    this.statusError.set(null);
    this.statusReady.set(false);
    ++this.mutationAttempt;
    try {
      const value = await this.service.unitsGetById({ id });
      if (this.destroy.destroyed) return;
      if (value.id !== id) throw new Error('Unexpected catalog record ID');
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
    const attempt = ++this.mutationAttempt;
    const epoch = this.auth.sessionEpoch();
    /** @returns Whether the status action still owns this notification. */
    const ownsToast = (): boolean =>
      !this.destroy.destroyed &&
      this.canWrite() &&
      this.auth.sessionEpoch() === epoch &&
      this.mutationAttempt === attempt;
    try {
      await this.service.unitsUpdateStatus({
        id: current.id,
        body: { isActive: this.statusTarget(), rowVersion: current.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.statusItem.set(null);
      this.modalToast.show({ key: 'Status updated.', severity: 'success', owns: ownsToast });
      await this.load();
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
