import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { merge, startWith, switchMap } from 'rxjs';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { InputProductDto } from '@api/models/input-product-dto';
import { MasterDataStatus } from '@api/models/master-data-status';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { INPUT_PRODUCT_DEFAULT_FILTER } from '../constants/input-product.constants';
import { InputProductDetail } from '../detail/input-product-detail';
import { InputProductForm } from '../form/input-product-form';
import { InputProductFilter, ParsedInputProductError } from '../models/input-product.model';
import { InputProductService } from '../services/input-product.service';

const COLUMN_KEYS = [
  'Product',
  'Category',
  'Purchase package',
  'Brand',
  'Manufacturer',
  'VietGAP status',
  'Status',
  'Actions',
] as const;

import { VIETGAP_PRODUCT_STATUSES } from '../constants/input-product.constants';

/**
 * Shared input product catalogue list component displaying filterable and paginated items.
 */
@Component({
  selector: 'app-input-product-list',
  imports: [
    TranslatePipe,
    Button,
    Dialog,
    Tag,
    Message,
    Skeleton,
    Tooltip,
    AppFilterComponent,
    AppTableComponent,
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
  private readonly translate = inject(TranslateService);

  private readonly filterComponent = viewChild(AppFilterComponent);

  protected readonly formVisible = signal<boolean>(false);
  protected readonly formMode = signal<'create' | 'edit'>('create');
  protected readonly formProduct = signal<InputProductDto | null>(null);
  protected readonly detailVisible = signal<boolean>(false);
  protected readonly detailId = signal<string | null>(null);
  protected readonly conflictVisible = signal<boolean>(false);
  protected readonly conflict = signal<{
    source: 'form' | 'detail';
    productId: string | null;
    error: ParsedInputProductError;
  } | null>(null);

  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  protected readonly filterFields: readonly FilterField[] = [
    {
      type: 'text',
      key: 'searchTerm',
      labelKey: 'Search',
      placeholderKey: 'Name, brand, manufacturer, active ingredient',
      maxLength: 100,
    },
    {
      type: 'text',
      key: 'category',
      labelKey: 'Category',
      placeholderKey: 'Enter the exact category, e.g. Fertilizer',
      maxLength: 50,
    },
    {
      type: 'select',
      key: 'status',
      labelKey: 'Status',
      placeholderKey: 'All',
      showClear: true,
      options: [
        { labelKey: 'In use', value: 'Active' },
        { labelKey: 'Retired', value: 'Inactive' },
      ],
    },
  ];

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
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Purchase package'),
        field: 'purchasePackage',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Brand'),
        field: 'brand',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Manufacturer'),
        field: 'manufacturer',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'VietGAP status'),
        key: 'vietgap',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Status'),
        key: 'status',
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
    return (
      current.searchTerm.trim() !== '' || current.category.trim() !== '' || current.status !== null
    );
  });

  protected readonly viewState = computed<'loading' | 'error' | 'empty' | 'emptyFiltered' | 'data'>(
    () => {
      if (this.service.loadError() !== null) {
        return 'error';
      }
      if (this.service.loading() && this.service.items().length === 0) {
        return 'loading';
      }
      if (this.service.items().length === 0) {
        return this.isFilterActive() ? 'emptyFiltered' : 'empty';
      }
      return 'data';
    },
  );

  ngOnInit(): void {
    void this.service.setFilter(INPUT_PRODUCT_DEFAULT_FILTER);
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

    const rawStatus = values['status'];
    let status: MasterDataStatus | null = null;
    if (rawStatus === 'Active') {
      status = 'Active';
    } else if (rawStatus === 'Inactive') {
      status = 'Inactive';
    }

    return {
      searchTerm,
      category,
      status,
    };
  }

  /**
   * Handles filter application from the filter component.
   *
   * @param payload - Applied filter payload containing raw form values.
   * @returns {void}
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    void this.service.setFilter(this.toFilter(payload.values));
  }

  /**
   * Resets filters back to the default filter and reloads.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    void this.service.setFilter(INPUT_PRODUCT_DEFAULT_FILTER);
  }

  /**
   * Clears active filters by resetting the filter form component or falling back to resetting the service filter.
   *
   * @returns {void}
   */
  protected onClearFilters(): void {
    const filterComp = this.filterComponent();
    if (filterComp !== undefined) {
      filterComp.onReset();
    } else {
      this.onFilterReset();
    }
  }

  /**
   * Handles pagination navigation and page size adjustments.
   *
   * @param event - Standardized pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    void this.service.setPage(event);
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
    this.detailId.set(product.id);
    this.detailVisible.set(true);
  }

  /**
   * Opens the product form in edit mode for the given product, closing the detail drawer.
   *
   * @param product - The product item to populate into the edit form.
   * @returns {void}
   */
  protected openEdit(product: InputProductDto): void {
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
    this.conflict.set({
      source: 'form',
      productId: this.formProduct()?.id ?? null,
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
    this.conflict.set({
      source: 'detail',
      productId: this.detailId(),
      error,
    });
    this.conflictVisible.set(true);
  }

  /**
   * Discards the active form draft and reloads latest product data into the detail drawer.
   *
   * @returns {void}
   */
  protected reloadLatest(): void {
    const currentConflict = this.conflict();
    const productId = currentConflict?.productId ?? null;
    this.conflictVisible.set(false);
    this.formVisible.set(false);
    if (productId !== null) {
      this.detailId.set(productId);
      this.detailVisible.set(true);
    }
    void this.service.load();
  }

  /**
   * Dismisses the conflict dialog while retaining the current draft or detail view.
   *
   * @returns {void}
   */
  protected keepDraft(): void {
    this.conflictVisible.set(false);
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
