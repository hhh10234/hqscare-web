import { DecimalPipe } from '@angular/common';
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
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { InventoryItemStatus } from '@api/models/inventory-item-status';
import { InventoryItemType } from '@api/models/inventory-item-type';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterSort,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  INVENTORY_ITEM_DEFAULT_FILTER,
  INVENTORY_ITEM_SORT_FIELDS,
} from '../constants/inventory-item.constants';
import { InventoryItemDetail } from '../inventory-detail/inventory-item-detail';
import { InventoryItemForm } from '../inventory-form/inventory-item-form';
import { InventoryItemFilter, ParsedInventoryItemError } from '../models/inventory-item.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { toInventoryItemSort } from '../utils/inventory-item-form.util';

const COLUMN_KEYS = [
  'Item',
  'Type',
  'Unit',
  'On hand',
  'Reserved',
  'Available',
  'Avg. cost',
  'Status',
  'Actions',
] as const;

/**
 * Composite view state for the orchard inventory list page.
 */
export type InventoryItemListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'inventoryError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * Orchard inventory list component managing consumables and reusable tools.
 */
@Component({
  selector: 'app-inventory-item-list',
  imports: [
    DecimalPipe,
    TranslatePipe,
    Button,
    Dialog,
    Tag,
    Skeleton,
    Tooltip,
    AppFilterComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    InventoryItemForm,
    InventoryItemDetail,
  ],
  templateUrl: './inventory-item-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryItemList implements OnInit {
  protected readonly service = inject(InventoryItemService);
  private readonly translate = inject(TranslateService);

  private readonly filterComponent = viewChild(AppFilterComponent);

  protected readonly formVisible = signal<boolean>(false);
  protected readonly formMode = signal<'create' | 'edit'>('create');
  protected readonly formItem = signal<InventoryItemDto | null>(null);
  protected readonly detailVisible = signal<boolean>(false);
  protected readonly detailId = signal<string | null>(null);
  protected readonly conflictVisible = signal<boolean>(false);
  protected readonly conflict = signal<{
    source: 'form' | 'detail';
    itemId: string | null;
    error: ParsedInventoryItemError;
  } | null>(null);

  protected readonly amountPattern = '{{amount}} đ';

  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  protected readonly filterFields: readonly FilterField[] = [
    {
      type: 'text',
      key: 'searchTerm',
      labelKey: 'Search',
      placeholderKey: 'Item name',
      maxLength: 100,
    },
    {
      type: 'select',
      key: 'itemType',
      labelKey: 'Item type',
      placeholderKey: 'All',
      showClear: true,
      options: [
        { labelKey: 'Consumable', value: 'ConsumableMaterial' },
        { labelKey: 'Tool', value: 'ReusableTool' },
      ],
    },
    {
      type: 'select',
      key: 'status',
      labelKey: 'Status',
      placeholderKey: 'All',
      showClear: true,
      options: [
        { labelKey: 'In use', value: 'Active' },
        { labelKey: 'Retired', value: 'Retired' },
      ],
    },
  ];

  /** Sortable inventory columns offered by the filter's sort popover. */
  protected readonly sortFields = INVENTORY_ITEM_SORT_FIELDS;

  // stream() without a lang only re-emits on onLangChange; also follow same-language dictionary updates.
  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<InventoryItemDto>[]>(() => {
    const labels = this.columnLabels();
    return [
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Item'),
        key: 'item',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Type'),
        key: 'type',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Unit'),
        field: 'stockUnitName',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'On hand'),
        field: 'onHandQuantity',
        type: 'number',
        align: 'end',
        numberFormat: '1.0-4',
      },
      {
        kind: 'data',
        name: this.labelFor(labels, 'Reserved'),
        field: 'reservedQuantity',
        type: 'number',
        align: 'end',
        numberFormat: '1.0-4',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Available'),
        key: 'availableQuantity',
        align: 'end',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Avg. cost'),
        key: 'weightedAverageCost',
        align: 'end',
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
    return current.searchTerm.trim() !== '' || current.itemType !== null || current.status !== null;
  });

  protected readonly viewState = computed<InventoryItemListViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'loading' || orchard === 'idle') {
      return 'loading';
    }
    if (orchard === 'noOrchard') {
      return 'noOrchard';
    }
    if (orchard === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchard === 'error') {
      return 'orchardError';
    }

    if (this.service.loadError() !== null) {
      return 'inventoryError';
    }
    if (this.service.loading() && this.service.items().length === 0) {
      return 'loading';
    }
    if (this.service.items().length === 0) {
      return this.isFilterActive() ? 'emptyFiltered' : 'empty';
    }
    return 'data';
  });

  ngOnInit(): void {
    void this.service.init();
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
   * Normalizes filter form values and sort into an InventoryItemFilter domain object.
   *
   * @param values - Form values emitted by the filter component.
   * @param sort - Sort selected in the filter's sort popover, or null.
   * @returns {InventoryItemFilter} The domain filter.
   */
  private toFilter(values: FilterValues, sort: FilterSort | null): InventoryItemFilter {
    const rawSearch = values['searchTerm'];
    const searchTerm = typeof rawSearch === 'string' ? rawSearch : '';

    const rawItemType = values['itemType'];
    let itemType: InventoryItemType | null = null;
    if (rawItemType === 'ConsumableMaterial') {
      itemType = 'ConsumableMaterial';
    } else if (rawItemType === 'ReusableTool') {
      itemType = 'ReusableTool';
    }

    const rawStatus = values['status'];
    let status: InventoryItemStatus | null = null;
    if (rawStatus === 'Active') {
      status = 'Active';
    } else if (rawStatus === 'Retired') {
      status = 'Retired';
    }

    return {
      searchTerm,
      itemType,
      status,
      sort: toInventoryItemSort(sort),
    };
  }

  /**
   * Handles filter application from the filter component.
   *
   * @param payload - Applied filter payload containing raw form values.
   * @returns {void}
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    void this.service.setFilter(this.toFilter(payload.values, payload.sort));
  }

  /**
   * Resets filters back to the default filter and reloads.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    void this.service.setFilter(INVENTORY_ITEM_DEFAULT_FILTER);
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
   * Retries loading the inventory list following a failed load attempt.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    void this.service.load();
  }

  /**
   * Retries loading the orchard context following an initialization failure.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Opens the inventory item form drawer in create mode with blank state.
   *
   * @returns {void}
   */
  protected openCreate(): void {
    this.formMode.set('create');
    this.formItem.set(null);
    this.formVisible.set(true);
  }

  /**
   * Opens the inventory item detail drawer for the specified item.
   *
   * @param item - The inventory item whose details should be displayed.
   * @returns {void}
   */
  protected openDetail(item: InventoryItemDto): void {
    this.detailId.set(item.id);
    this.detailVisible.set(true);
  }

  /**
   * Opens the inventory item form in edit mode for the given item, closing the detail drawer.
   *
   * @param item - The inventory item to populate into the edit form.
   * @returns {void}
   */
  protected openEdit(item: InventoryItemDto): void {
    this.detailVisible.set(false);
    this.formMode.set('edit');
    this.formItem.set(item);
    this.formVisible.set(true);
  }

  /**
   * Records a concurrency conflict reported by the inventory item form and presents the conflict dialog.
   *
   * @param error - The parsed conflict error payload from the failed save operation.
   * @returns {void}
   */
  protected onFormConflict(error: ParsedInventoryItemError): void {
    this.conflict.set({
      source: 'form',
      itemId: this.formItem()?.id ?? null,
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
  protected onDetailConflict(error: ParsedInventoryItemError): void {
    this.conflict.set({
      source: 'detail',
      itemId: this.detailId(),
      error,
    });
    this.conflictVisible.set(true);
  }

  /**
   * Discards the active form draft and reloads latest item data into the detail drawer.
   *
   * @returns {void}
   */
  protected reloadLatest(): void {
    const currentConflict = this.conflict();
    const itemId = currentConflict?.itemId ?? null;
    this.conflictVisible.set(false);
    this.formVisible.set(false);
    if (itemId !== null) {
      this.detailId.set(itemId);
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
   * Handles 404 not found emitted by child components by reloading the inventory list.
   *
   * @returns {void}
   */
  protected onItemGone(): void {
    void this.service.load();
  }
}
