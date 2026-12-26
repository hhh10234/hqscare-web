import { RECEIPT_REFRESH } from './services/inventory-movement.service';
import { ParamMap } from '@angular/router';
import {
  injectOrchardListQuery,
  queryOption,
  queryValue,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { merge, startWith, switchMap } from 'rxjs';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonModule } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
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
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  INVENTORY_ITEM_DEFAULT_FILTER,
  INVENTORY_ITEM_SORT_FIELDS,
} from './constants/inventory-item.constants';
import { InventoryItemDetail } from './components/inventory-item-detail';
import { InventoryItemForm } from './components/inventory-item-form';
import {
  InventoryItemFilter,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';
import { InventoryItemService } from './services/inventory-item.service';
import { toInventoryItemSort } from './utils/inventory-item-form.util';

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
  'loading' | 'noOrchard' | 'orchardNotFound' | 'orchardError' | 'inventoryError' | 'data';

/**
 * Orchard inventory list component managing consumables and reusable tools.
 */
@Component({
  selector: 'app-inventory-item-list',
  providers: [
    {
      provide: RECEIPT_REFRESH,
      deps: [forwardRef(() => InventoryItemList)],
      useFactory: (list: InventoryItemList) => (id: string) => list.refreshReceipt(id),
    },
  ],
  imports: [
    DecimalPipe,
    TranslatePipe,
    ButtonModule,
    Dialog,
    ModalFocus,
    Tag,
    Skeleton,
    Tooltip,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    InventoryItemForm,
    InventoryItemDetail,
  ],
  templateUrl: './inventory-item-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryItemList implements OnInit {
  /**
   * Refreshes both inventory summaries and the originating drawer after a price change.
   * @param id - Item whose receipt was corrected.
   */
  refreshReceipt(id: string): void {
    if (this.detailVisible() && this.detailId() === id) this.detailComponent()?.refreshAfterEdit();
    void this.service.load();
  }

  protected readonly service = inject(InventoryItemService);
  private readonly translate = inject(TranslateService);

  private readonly filterComponent = viewChild(AppFilterComponent);
  private readonly formComponent = viewChild(InventoryItemForm);
  private readonly detailComponent = viewChild(InventoryItemDetail);
  private readonly addItemButton = viewChild<ElementRef<HTMLButtonElement>>('addItemButton');
  private readonly pageHeading = viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  private formTrigger: HTMLElement | null = null;
  private editingFromDetail = false;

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
        textSize: 'code',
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
    return 'data';
  });

  protected readonly filterInitialValues = computed<Record<string, unknown>>(() => {
    const filter = this.service.filter();
    return { searchTerm: filter.searchTerm, itemType: filter.itemType, status: filter.status };
  });

  protected readonly filterInitialSort = computed<FilterSort | null>(() => {
    const sort = this.service.filter().sort;
    return sort
      ? { sortBy: sort.sortBy, sortType: sort.sortDirection === 'Desc' ? 'DESC' : 'ASC' }
      : null;
  });
  private readonly listQuery = injectOrchardListQuery<InventoryItemFilter>(
    (params) => ({
      searchTerm: (queryValue(params, 'SearchTerm') ?? '').trim().slice(0, 100),
      itemType: queryOption(params, 'ItemType', ['ConsumableMaterial', 'ReusableTool']),
      status: queryOption(params, 'Status', ['Active', 'Retired']),
      sort: this.readSort(params),
    }),
    (filter) => ({
      SearchTerm: filter.searchTerm.trim() || null,
      ItemType: filter.itemType,
      Status: filter.status,
      SortBy: filter.sort?.sortBy ?? null,
      SortDirection: filter.sort?.sortDirection ?? null,
    }),
  );

  /**
   * Reads a recognized sort field and direction.
   * @param params - Active query parameters.
   * @returns A valid inventory sort or null.
   */
  private readSort(params: ParamMap): InventoryItemFilter['sort'] {
    const sortBy = queryOption(
      params,
      'SortBy',
      this.sortFields.map((field) => field.key),
    );
    const sortDirection = queryOption(params, 'SortDirection', ['Asc', 'Desc']);
    return sortBy && sortDirection ? { sortBy, sortDirection } : null;
  }

  ngOnInit(): void {
    this.listQuery.watch((state, initial, filterChanged) => {
      const { filter, page } = state;
      if (initial) {
        void this.service.init(state);
      } else if (filterChanged) {
        this.filterComponent()?.form.markAsPristine();
        this.filterComponent()?.sortDirty.set(false);
        if (page.pageIndex === 0 && page.pageSize === this.service.pageSize()) {
          void this.service.setFilter(filter);
        } else {
          void this.service.setFilter(filter, page);
        }
      } else {
        void this.service.setPage(page);
      }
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
    this.listQuery.applyFilter(this.toFilter(payload.values, payload.sort));
  }

  /**
   * Resets filters back to the default filter and reloads.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    this.listQuery.applyFilter(INVENTORY_ITEM_DEFAULT_FILTER);
  }

  /**
   * Handles pagination navigation and page size adjustments.
   *
   * @param event - Standardized pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    this.listQuery.selectPage(event, this.service.pageSize());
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
    const pageIndex = this.service.pageIndex();
    const pageSize = this.service.pageSize();
    void this.service.retryContext({
      filter: this.service.filter(),
      page: { pageIndex, pageSize, first: pageIndex * pageSize },
    });
  }

  /**
   * Opens a blank inventory item dialog.
   *
   * @param trigger - Button that opened the dialog.
   * @returns {void}
   */
  protected openCreate(trigger: HTMLButtonElement): void {
    this.formTrigger = trigger;
    this.editingFromDetail = false;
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
   * Opens the edit dialog and keeps the detail drawer available when it launched the form.
   *
   * @param item - The inventory item to populate into the edit form.
   * @param trigger - The row button, or null when editing from the detail drawer.
   * @returns {void}
   */
  protected openEdit(item: InventoryItemDto, trigger: EventTarget | null): void {
    this.formTrigger = trigger instanceof HTMLElement ? trigger : null;
    this.editingFromDetail = trigger === null && this.detailVisible();
    this.formMode.set('edit');
    this.formItem.set(item);
    this.formVisible.set(true);
  }

  /** Restores focus after the dialog has left, with a page fallback for a removed opener. */
  protected restoreFormFocus(): void {
    if (this.formVisible()) return;

    const trigger = this.formTrigger;
    const fromDetail = this.editingFromDetail;
    this.formTrigger = null;
    this.editingFromDetail = false;
    if (fromDetail && this.detailVisible() && this.detailComponent()?.restoreEditFocus()) return;

    const target = trigger?.isConnected ? trigger : this.addItemButton()?.nativeElement;
    (target ?? this.pageHeading().nativeElement).focus({ preventScroll: true });
  }

  /** Refreshes the visible detail drawer after an edit saved from that drawer. */
  protected onFormSaved(): void {
    if (this.editingFromDetail && this.detailVisible()) {
      this.detailComponent()?.refreshAfterEdit();
    }
  }

  /** Returns to the draft's error summary after closing its conflict dialog. */
  protected restoreConflictFocus(): void {
    if (this.formVisible() && this.conflict()?.source === 'form') {
      this.formComponent()?.focusErrorSummary();
    }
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
      if (this.detailVisible() && this.detailId() === itemId) {
        this.detailComponent()?.refreshAfterEdit();
      }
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
