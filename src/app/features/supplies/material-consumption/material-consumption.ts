import {
  injectOrchardListQuery,
  queryDate,
  queryId,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnInit,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { map, merge, startWith, switchMap } from 'rxjs';
import { MaterialConsumptionRowResponse as MaterialConsumptionRowDto } from '@api/models/material-consumption-row-response';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterChangePayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { MATERIAL_CONSUMPTION_DEFAULT_FILTER } from './constants/material-consumption.constants';
import {
  EXPENSE_FILTER_MAX_DATE,
  EXPENSE_FILTER_MIN_DATE,
} from '@core/operational-expenses/constants/operational-expense.constants';
import { MaterialConsumptionFilter, UnknownCostLabel } from './models/material-consumption.model';
import { MaterialConsumptionService } from './services/material-consumption.service';
import { OperationalExpenseLookupService } from '@core/operational-expenses/services/operational-expense-lookup.service';
import { hasActiveFilter, unknownCostLabel } from './utils/material-consumption.util';

const COLUMN_KEYS = ['Material', 'Quantity used', 'Tasks', 'Estimated cost', 'Warnings'] as const;

/** Composite view state of the material consumption page. */
export type MaterialConsumptionViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'loadError'
  | 'none'
  | 'noConsumption'
  | 'data';

/**
 * Reads an optional entity id from filter values.
 * @param values - Filter values.
 * @param key - Field key.
 * @returns {string | null} Non-empty id or null.
 */
function idValue(values: FilterValues, key: string): string | null {
  const raw = values[key];
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/**
 * Shows the material consumption report (UC-077) filtered by zone, crop season, material and period.
 * Quantities are per material in its stock unit; there is no total quantity across materials.
 */
@Component({
  selector: 'app-material-consumption',
  imports: [
    DecimalPipe,
    TranslatePipe,
    Button,
    Message,
    Skeleton,
    Tag,
    Tooltip,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
  ],
  providers: [OperationalExpenseLookupService],
  templateUrl: './material-consumption.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaterialConsumption implements OnInit {
  protected readonly service = inject(MaterialConsumptionService);
  protected readonly lookup = inject(OperationalExpenseLookupService);
  private readonly translate = inject(TranslateService);

  protected readonly filterComponent = viewChild(AppFilterComponent);
  protected readonly amountPattern = '{{amount}} đ';
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];
  private lastDraftZoneId: string | null = null;

  private readonly retiredLabel = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get('Retired')),
      map((value: unknown) => (typeof value === 'string' ? value : 'Retired')),
    ),
    { initialValue: 'Retired' },
  );

  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const retired = this.retiredLabel();
    return [
      {
        type: 'select',
        key: 'zoneId',
        labelKey: 'Zone',
        placeholderKey: 'All',
        showClear: true,
        options: this.lookup.zones().options.map((o) => ({ labelKey: o.text, value: o.id })),
      },
      {
        type: 'select',
        key: 'cropSeasonId',
        labelKey: 'Crop season',
        placeholderKey: 'All',
        showClear: true,
        options: this.service.seasonOptions().options.map((o) => ({
          labelKey: o.text,
          value: o.id,
        })),
      },
      {
        type: 'select',
        key: 'inventoryItemId',
        labelKey: 'Material',
        placeholderKey: 'All',
        showClear: true,
        options: this.service.itemOptions().options.map((o) => ({
          labelKey: o.retired ? `${o.name} (${retired})` : o.name,
          value: o.id,
        })),
      },
      {
        type: 'date-range',
        key: 'period',
        labelKey: 'Date range',
        showClear: true,
        allowPartial: true,
        minDate: EXPENSE_FILTER_MIN_DATE,
        maxDate: EXPENSE_FILTER_MAX_DATE,
      },
    ];
  });

  protected readonly filterInitialValues = computed<Record<string, unknown>>(() => {
    const filter = this.service.filter();
    return {
      zoneId: filter.zoneId,
      cropSeasonId: filter.cropSeasonId,
      inventoryItemId: filter.inventoryItemId,
      period: [filter.fromDate, filter.toDate],
    };
  });

  protected readonly isFilterActive = computed(() => hasActiveFilter(this.service.filter()));

  protected readonly optionsFailed = computed(
    () => this.service.seasonOptions().failed || this.service.itemOptions().failed,
  );

  protected readonly optionsTruncated = computed(
    () => this.service.seasonOptions().truncated || this.service.itemOptions().truncated,
  );

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<MaterialConsumptionRowDto>[]>(
    () => {
      const labels = this.columnLabels();
      return [
        { kind: 'custom', key: 'item', name: this.labelFor(labels, 'Material') },
        {
          kind: 'custom',
          key: 'quantityUsed',
          name: this.labelFor(labels, 'Quantity used'),
          align: 'end',
        },
        { kind: 'custom', key: 'taskCount', name: this.labelFor(labels, 'Tasks'), align: 'end' },
        {
          kind: 'custom',
          key: 'estimatedCost',
          name: this.labelFor(labels, 'Estimated cost'),
          align: 'end',
        },
        { kind: 'custom', key: 'flags', name: this.labelFor(labels, 'Warnings') },
      ];
    },
  );

  protected readonly viewState = computed<MaterialConsumptionViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'idle' || orchard === 'loading') return 'loading';
    if (orchard === 'noOrchard') return 'noOrchard';
    if (orchard === 'orchardNotFound') return 'orchardNotFound';
    if (orchard === 'error') return 'orchardError';
    if (this.service.loadError() !== null) return 'loadError';
    const report = this.service.report();
    if (this.service.loading() && report === null) return 'data';
    if (report === null) return 'none';
    if (!report.hasConsumption) return 'noConsumption';
    return 'data';
  });

  constructor() {
    // A removed zone must disappear from the zone dropdown (§M2); seasons/items are reloaded by the service.
    effect(() => {
      if (this.service.filterTargetError()?.target !== 'zoneId') return;
      untracked(() => void this.lookup.reloadZones());
    });
  }

  private readonly listQuery = injectOrchardListQuery<MaterialConsumptionFilter>(
    (params) => ({
      zoneId: queryId(params, 'ZoneId'),
      cropSeasonId: queryId(params, 'CropSeasonId'),
      inventoryItemId: queryId(params, 'InventoryItemId'),
      fromDate: queryDate(params, 'FromDate'),
      toDate: queryDate(params, 'ToDate'),
    }),
    (filter) => ({
      ZoneId: filter.zoneId,
      CropSeasonId: filter.cropSeasonId,
      InventoryItemId: filter.inventoryItemId,
      FromDate: filter.fromDate,
      ToDate: filter.toDate,
    }),
  );

  ngOnInit(): void {
    this.listQuery.watch((state, initial, filterChanged) => {
      const { filter, page } = state;
      if (initial) {
        void this.service.init(state);
      } else if (filterChanged) {
        this.filterComponent()?.form.markAsPristine();
        if (page.pageIndex === 0 && page.pageSize === this.service.pageSize()) {
          void this.service.setFilter(filter);
        } else {
          void this.service.setFilter(filter, page);
        }
      } else {
        void this.service.setPage(page);
      }
      if (filterChanged && filter.zoneId !== this.lastDraftZoneId) {
        this.lastDraftZoneId = filter.zoneId;
        if (!initial) void this.service.loadSeasonOptions(filter.zoneId);
      }
    });
    void this.lookup.ensureZones();
  }

  /**
   * Reloads crop season options when the zone chosen in the draft filter changes (D9).
   * @param payload - Draft values emitted by the filter component.
   */
  protected onValuesChange(payload: FilterChangePayload): void {
    const zoneId = idValue(payload.values, 'zoneId');
    if (zoneId === this.lastDraftZoneId) return;
    this.lastDraftZoneId = zoneId;
    void this.service.loadSeasonOptions(zoneId);
  }

  /**
   * Converts filter values into report filters.
   * @param values - Values emitted by the filter component.
   * @returns {MaterialConsumptionFilter} Report filter.
   */
  private toFilter(values: FilterValues): MaterialConsumptionFilter {
    const rawPeriod = values['period'];
    let fromDate: string | null = null;
    let toDate: string | null = null;
    if (Array.isArray(rawPeriod) && rawPeriod.length >= 2) {
      const start: unknown = rawPeriod[0];
      const end: unknown = rawPeriod[1];
      fromDate = typeof start === 'string' ? start : null;
      toDate = typeof end === 'string' ? end : null;
    }
    return {
      zoneId: idValue(values, 'zoneId'),
      cropSeasonId: idValue(values, 'cropSeasonId'),
      inventoryItemId: idValue(values, 'inventoryItemId'),
      fromDate,
      toDate,
    };
  }

  /**
   * Applies all report filters.
   * @param payload - Applied filter payload.
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    this.listQuery.applyFilter(this.toFilter(payload.values));
  }

  /** Clears every filter, reloads the whole-orchard report and all crop seasons. */
  protected onFilterReset(): void {
    this.listQuery.applyFilter(MATERIAL_CONSUMPTION_DEFAULT_FILTER);
  }

  /** Clears the filters through the filter component when available. */
  protected onClearFilters(): void {
    const filterComp = this.filterComponent();
    if (filterComp !== undefined) {
      filterComp.onReset();
    } else {
      this.onFilterReset();
    }
  }

  /**
   * Forwards pagination changes to the service.
   * @param event - Pagination change event.
   */
  protected onPageChange(event: PageChangeEvent): void {
    this.listQuery.selectPage(event, this.service.pageSize());
  }

  /** Retries loading the report after a failure. */
  protected onRetryLoad(): void {
    void this.service.retry();
  }

  /** Retries loading the orchard context after an initialization failure. */
  protected onRetryContext(): void {
    const pageIndex = this.service.pageIndex();
    const pageSize = this.service.pageSize();
    void this.service.retryContext({
      filter: this.service.filter(),
      page: { pageIndex, pageSize, first: pageIndex * pageSize },
    });
  }

  /**
   * Resolves the unknown unit cost warning of a row.
   * @param row - Report row.
   * @returns {UnknownCostLabel | null} Warning parameters or null.
   */
  protected unknownOf(row: MaterialConsumptionRowDto): UnknownCostLabel | null {
    return unknownCostLabel(row);
  }

  /**
   * Resolves a translated column label with a safe fallback.
   * @param labels - Translation dictionary emission.
   * @param key - Label key.
   * @returns {string} Translated label or the key.
   */
  private labelFor(labels: unknown, key: string): string {
    if (this.isRecord(labels) && Object.prototype.hasOwnProperty.call(labels, key)) {
      const value = labels[key];
      if (typeof value === 'string') return value;
    }
    return key;
  }

  /**
   * Checks whether a value is a non-null object record.
   * @param value - Value to inspect.
   * @returns {boolean} Whether the value is a record.
   */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
