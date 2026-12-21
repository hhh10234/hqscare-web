import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { merge, startWith, switchMap } from 'rxjs';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterLiteralOption,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  INPUT_PRODUCT_DEFAULT_FILTER,
  INPUT_PRODUCT_LIMITS,
} from './constants/input-product.constants';
import { InputProductDetail } from './components/input-product-detail';
import { InputProductForm } from './components/input-product-form';
import { InputProductFilter, ParsedInputProductError } from './models/input-product.model';
import { InputProductService } from './services/input-product.service';
import { categoryNames, normalizeCategory } from './utils/input-product-category.util';
import { isInputProductVersionConflict } from './utils/input-product-error.util';

const COLUMN_KEYS = [
  'Product',
  'Category',
  'Purchase package',
  'Brand',
  'Manufacturer',
  'VietGAP',
  'Actions',
] as const;

import { VIETGAP_PRODUCT_STATUSES } from './constants/input-product.constants';

/**
 * Shared input product catalogue list component displaying filterable and paginated items.
 */
@Component({
  selector: 'app-input-product-list',
  imports: [
    TranslatePipe,
    Button,
    Dialog,
    ModalFocus,
    Tag,
    Message,
    Tooltip,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    InputProductForm,
    InputProductDetail,
  ],
  templateUrl: './input-product-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InputProductList implements OnInit {
  protected readonly permittedStatuses = VIETGAP_PRODUCT_STATUSES;
  protected readonly service = inject(InputProductService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly listRoute = injectListRouteQuery();
  private routePage: PageChangeEvent = { pageIndex: 0, pageSize: 12, first: 0 };
  protected readonly appliedFilter = signal<InputProductFilter>(INPUT_PRODUCT_DEFAULT_FILTER);
  protected readonly appliedFilterKey = computed(() => JSON.stringify(this.appliedFilter()));

  protected readonly formVisible = signal<boolean>(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editLoadFailed = signal(false);
  private editRequest = 0;
  protected readonly formMode = signal<'create' | 'edit'>('create');
  protected readonly formProduct = signal<InputProductDto | null>(null);
  protected readonly detailVisible = signal<boolean>(false);
  protected readonly detailId = signal<string | null>(null);
  protected readonly loadedDetail = signal<InputProductDto | null>(null);
  protected readonly conflictVisible = signal<boolean>(false);
  protected readonly conflictLoading = signal(false);
  protected readonly conflictLoadError = signal<{ readonly traceId?: string } | null>(null);
  protected readonly conflict = signal<{
    source: 'form' | 'detail';
    productId: string | null;
    error: ParsedInputProductError;
  } | null>(null);

  private readonly draftCategory = linkedSignal(() => this.appliedFilter().category);
  protected readonly filterFields = computed<readonly FilterField[]>(() => [
    {
      type: 'text',
      key: 'searchTerm',
      labelKey: 'Search',
      placeholderKey: 'Name, brand, manufacturer, active ingredient',
      maxLength: 100,
    },
    {
      type: 'select',
      key: 'category',
      labelKey: 'Category',
      searchable: true,
      wrapOptionLabels: true,
      loading: this.service.categoriesLoading(),
      allLabelKey: 'All product categories',
      options: categoryNames(
        this.service.categories(),
        this.appliedFilter().category,
        this.draftCategory(),
      ).map<FilterLiteralOption<string>>((value) => ({
        label: normalizeCategory(value),
        labelKey: '',
        value,
      })),
    },
  ]);

  /**
   * Retain a pending selection when the filter reconciles refreshed options.
   * @param values - Current unapplied filter values.
   */
  protected rememberCategory(values: FilterValues): void {
    this.draftCategory.set(this.toFilter(values).category);
  }

  // stream() without a lang only re-emits on onLangChange; also follow same-language dictionary updates.
  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<InputProductDto>[]>(() => {
    const labels = this.columnLabels();
    return [
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Product'),
        key: 'product',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Category'),
        field: 'category',
        textSize: 'name',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Purchase package'),
        field: 'purchasePackage',
        textSize: 'name',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Brand'),
        field: 'brand',
        textSize: 'name',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Manufacturer'),
        field: 'manufacturer',
        textSize: 'name',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'VietGAP'),
        key: 'vietgap',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Actions'),
        key: 'actions',
        align: 'end',
      },
    ];
  });

  protected readonly isFilterActive = computed<boolean>(() => {
    const current = this.service.filter();
    return current.searchTerm.trim() !== '' || current.category.trim() !== '';
  });

  constructor() {
    effect(() => {
      const pageIndex = this.service.pageIndex();
      if (
        !this.service.loading() &&
        this.service.loadError() === null &&
        this.service.pageSize() === this.routePage.pageSize &&
        pageIndex < this.routePage.pageIndex
      ) {
        this.listRoute.update({ PageNumber: pageIndex === 0 ? null : pageIndex + 1 }, true);
      }
    });
  }

  ngOnInit(): void {
    void this.service.loadCategories();
    this.listRoute.watch((params) => {
      this.cancelEditRead();
      if (params.has('Status')) {
        this.listRoute.update({ Status: null }, true);
        return;
      }
      const requestedSize = Number(readSingleListParam(params, 'PageSize'));
      const pageSize: PageSize = isValidPageSize(requestedSize) ? requestedSize : 12;
      const pageIndex = readListPageIndex(readSingleListParam(params, 'PageNumber'), pageSize);
      const term = (readSingleListParam(params, 'SearchTerm') ?? '').trim();
      const category = (readSingleListParam(params, 'Category') ?? '').trim();
      const filter = this.toFilter({
        searchTerm: term.length <= 100 ? term : '',
        category: category.length <= INPUT_PRODUCT_LIMITS.category ? category : '',
      });
      const currentFilter = this.appliedFilter();
      if (
        currentFilter.searchTerm !== filter.searchTerm ||
        currentFilter.category !== filter.category
      )
        this.appliedFilter.set(filter);
      this.routePage = { pageIndex, pageSize, first: pageIndex * pageSize };
      void this.service.setFilter(filter, this.routePage);
    });
  }

  /**
   * Resolves a translated column label from a dictionary object with safe fallbacks.
   *
   * @param labels - Translation dictionary object or unknown emission.
   * @param key - The dictionary key to resolve.
   * @returns {string} The resolved translated string or the original key.
   */
  private labelFor(labels: unknown, key: string): string {
    if (this.isRecord(labels) && Object.prototype.hasOwnProperty.call(labels, key)) {
      const value = labels[key];
      if (typeof value === 'string') {
        return value;
      }
    }
    return key;
  }

  /**
   * Type guard checking whether an unknown value is a non-null object record.
   *
   * @param value - The value to inspect.
   * @returns {boolean} True if value is an object record.
   */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /**
   * Normalizes filter form values into an InputProductFilter domain object.
   *
   * @param values - Form values emitted by the filter component.
   * @returns {InputProductFilter} The domain filter.
   */
  private toFilter(values: FilterValues): InputProductFilter {
    const rawSearch = values['searchTerm'];
    const searchTerm = typeof rawSearch === 'string' ? rawSearch : '';

    const rawCategory = values['category'];
    const category = typeof rawCategory === 'string' ? rawCategory : '';

    return {
      searchTerm,
      category,
      status: null,
    };
  }

  /**
   * Handles filter application from the filter component.
   *
   * @param payload - Applied filter payload containing raw form values.
   * @returns {void}
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    const filter = this.toFilter(payload.values);
    const searchTerm = filter.searchTerm.trim();
    const category = filter.category.trim();
    if (searchTerm.length > 100 || category.length > INPUT_PRODUCT_LIMITS.category) return;
    this.listRoute.update({
      PageNumber: null,
      SearchTerm: searchTerm || null,
      Category: category || null,
    });
  }

  /**
   * Resets filters back to the default filter and reloads.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    this.listRoute.update({
      PageNumber: null,
      PageSize: null,
      SearchTerm: null,
      Category: null,
    });
  }

  /**
   * Handles pagination navigation and page size adjustments.
   *
   * @param event - Standardized pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    if (
      !isValidPageSize(event.pageSize) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0
    )
      return;
    const page = event.pageSize === this.service.pageSize() ? event.pageIndex + 1 : 1;
    if ((page - 1) * event.pageSize > 2147483647) return;
    this.listRoute.update({ PageNumber: page, PageSize: event.pageSize });
  }

  /**
   * Retries loading the catalog following a failed load attempt.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    void this.service.load();
  }

  /**
   * Opens the product form drawer in create mode with blank state.
   *
   * @returns {void}
   */
  protected openCreate(): void {
    if (!this.service.canManage()) return;
    this.cancelEditRead();
    this.keepDraft();
    this.detailVisible.set(false);
    this.formMode.set('create');
    this.formProduct.set(null);
    this.formVisible.set(true);
  }

  /**
   * Opens the product detail drawer for the specified product item.
   *
   * @param product - The product item whose details should be displayed.
   * @returns {void}
   */
  protected openDetail(product: InputProductDto): void {
    this.cancelEditRead();
    this.keepDraft();
    this.loadedDetail.set(null);
    this.detailId.set(product.id);
    this.detailVisible.set(true);
  }

  /** Invalidate a pending row read when another drawer takes over. */
  private cancelEditRead(): void {
    this.editRequest++;
    this.editingId.set(null);
    this.editLoadFailed.set(false);
  }

  /**
   * Read links and their concurrency version together before editing a list row.
   * @param id - Product selected in the list.
   * @returns {Promise<void>} Completes when the latest selection is ready or unavailable.
   */
  protected async editFromList(id: string): Promise<void> {
    if (!this.service.canManage() || this.service.saving()) return;
    const request = ++this.editRequest;
    this.editingId.set(id);
    this.editLoadFailed.set(false);
    const result = await this.service.getById(id);
    if (this.destroyRef.destroyed || request !== this.editRequest) return;
    this.editingId.set(null);
    if (!this.service.canManage()) return;
    if (result.ok && result.value.id === id) {
      this.openEdit(result.value);
      return;
    }
    if (!result.ok && result.error.kind === 'discarded') return;
    this.editLoadFailed.set(true);
    if (!result.ok && result.error.kind === 'notFound') this.onProductGone();
  }

  /**
   * Opens the product form in edit mode for the given product, closing the detail drawer.
   *
   * @param product - The product item to populate into the edit form.
   * @returns {void}
   */
  protected openEdit(product: InputProductDto): void {
    if (!this.service.canManage()) return;
    this.cancelEditRead();
    this.keepDraft();
    this.detailVisible.set(false);
    this.formMode.set('edit');
    this.formProduct.set(product);
    this.formVisible.set(true);
  }

  /**
   * Records a concurrency conflict reported by the product form and presents the conflict dialog.
   *
   * @param error - The parsed conflict error payload from the failed save operation.
   * @returns {void}
   */
  protected onFormConflict(error: ParsedInputProductError): void {
    const productId = this.formProduct()?.id;
    if (
      !this.formVisible() ||
      this.formMode() !== 'edit' ||
      !productId ||
      !isInputProductVersionConflict(error)
    )
      return;
    this.keepDraft();
    this.conflict.set({
      source: 'form',
      productId,
      error,
    });
    this.conflictVisible.set(true);
  }

  /**
   * Records a concurrency conflict reported by the detail drawer and presents the conflict dialog.
   *
   * @param error - The parsed conflict error payload from the failed action.
   * @returns {void}
   */
  protected onDetailConflict(error: ParsedInputProductError): void {
    if (!this.detailVisible()) return;
    this.keepDraft();
    this.conflict.set({
      source: 'detail',
      productId: this.detailId(),
      error,
    });
    this.conflictVisible.set(true);
  }

  /**
   * Keeps the draft visible until an explicit read returns the current product.
   * @returns {Promise<void>} Completion of the requested reload.
   */
  protected async reloadLatest(): Promise<void> {
    const currentConflict = this.conflict();
    const productId = currentConflict?.productId;
    if (
      currentConflict?.source !== 'form' ||
      !productId ||
      !this.conflictVisible() ||
      this.conflictLoading()
    )
      return;
    this.conflictLoading.set(true);
    this.conflictLoadError.set(null);
    const result = await this.service.getById(productId);
    if (this.destroyRef.destroyed || this.conflict() !== currentConflict) return;
    this.conflictLoading.set(false);
    if (!this.formVisible() || this.formProduct()?.id !== productId) return;
    if (!result.ok || result.value.id !== productId) {
      this.conflictLoadError.set(result.ok ? {} : { traceId: result.error.traceId });
      return;
    }
    this.keepDraft();
    this.formVisible.set(false);
    this.loadedDetail.set(result.value);
    this.detailId.set(result.value.id);
    this.detailVisible.set(true);
    void this.service.load();
  }

  /**
   * Clears a conflict dialog while retaining the current draft or detail view.
   */
  protected keepDraft(): void {
    this.conflictVisible.set(false);
    this.conflict.set(null);
    this.conflictLoading.set(false);
    this.conflictLoadError.set(null);
  }

  /**
   * Invalidates any pending comparison read when the user dismisses the conflict.
   * @param visible - Visibility reported by the dialog.
   */
  protected onConflictVisibility(visible: boolean): void {
    if (!visible) this.keepDraft();
  }

  /**
   * Invalidates an outstanding conflict read when its form is closed.
   * @param visible - Visibility reported by the form drawer.
   */
  protected onFormVisibility(visible: boolean): void {
    this.formVisible.set(visible);
    if (!visible && this.conflict()?.source === 'form') this.keepDraft();
  }

  /**
   * Handles 404 not found emitted by child components by reloading the catalog list.
   *
   * @returns {void}
   */
  protected onProductGone(): void {
    void this.service.load();
  }
}
