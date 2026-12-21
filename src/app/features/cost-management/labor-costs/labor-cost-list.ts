import { ParamMap } from '@angular/router';
import {
  injectOrchardListQuery,
  queryDate,
  queryOption,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { DatePipe, DecimalPipe } from '@angular/common';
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
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { merge, startWith, switchMap } from 'rxjs';
import { ExecutedCareTaskResponse as ExecutedCareTaskDto } from '@api/models/executed-care-task-response';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_STATUS_SEVERITY,
  CARE_TASK_TYPE_LABELS,
  CARE_TASK_TYPE_SEVERITY,
  LABOR_COST_DATE_MAX,
  LABOR_COST_DATE_MIN,
  LABOR_COST_DEFAULT_FILTER,
} from '@core/labor-costs/constants/labor-cost.constants';
import { LaborCostDialog } from './components/labor-cost-dialog';
import {
  ExecutedTaskStatus,
  LaborCostFilter,
  TargetLabel,
} from '@core/labor-costs/models/labor-cost.model';
import { LaborCostService } from './services/labor-cost.service';
import { targetLabel } from '@core/labor-costs/utils/labor-cost.util';

const COLUMN_KEYS = [
  'Execution date',
  'Task',
  'Target',
  'Method',
  'Completed at',
  'Status',
  'Labor cost',
  'Actions',
] as const;

/**
 * Composite view state for the executed task labor cost list view.
 */
export type LaborCostListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'listError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * Lists executed care tasks of the orchard to view, record, and edit labor costs.
 */
@Component({
  selector: 'app-labor-cost-list',
  imports: [
    Tooltip,
    DatePipe,
    DecimalPipe,
    TranslatePipe,
    Button,
    Message,
    Skeleton,
    Tag,
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    LaborCostDialog,
  ],
  templateUrl: './labor-cost-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LaborCostList implements OnInit {
  protected readonly service = inject(LaborCostService);
  private readonly translate = inject(TranslateService);

  protected readonly filterComponent = viewChild(AppFilterComponent);

  protected readonly selectedTaskId = signal<string | null>(null);
  protected readonly dialogVisible = signal(false);

  protected readonly typeLabels = CARE_TASK_TYPE_LABELS;
  protected readonly typeSeverity = CARE_TASK_TYPE_SEVERITY;
  protected readonly statusLabels = CARE_TASK_STATUS_LABELS;
  protected readonly statusSeverity = CARE_TASK_STATUS_SEVERITY;
  protected readonly amountPattern = '{{amount}} đ';
  protected readonly workersKey = 'Hired workers · {{count}}';
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  protected readonly filterFields: readonly FilterField[] = [
    {
      type: 'select',
      key: 'status',
      labelKey: 'Status',
      placeholderKey: 'All',
      showClear: true,
      options: [
        { labelKey: 'Awaiting verification', value: 'Completed' },
        { labelKey: 'Verified', value: 'Verified' },
      ],
    },
    {
      type: 'select',
      key: 'laborCost',
      labelKey: 'Labor cost',
      placeholderKey: 'All',
      showClear: true,
      options: [
        { labelKey: 'Not recorded', value: 'notRecorded' },
        { labelKey: 'Recorded', value: 'recorded' },
      ],
    },
    {
      type: 'date-range',
      key: 'executionDate',
      labelKey: 'Execution date',
      showClear: true,
      allowPartial: true,
      minDate: LABOR_COST_DATE_MIN,
      maxDate: LABOR_COST_DATE_MAX,
    },
  ];

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<ExecutedCareTaskDto>[]>(() => {
    const labels = this.columnLabels();
    return [
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Execution date'),
        key: 'executionDate',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Task'),
        key: 'task',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Target'),
        key: 'target',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Method'),
        key: 'method',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Completed at'),
        key: 'completedAt',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Status'),
        key: 'status',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Labor cost'),
        key: 'laborCost',
        align: 'end',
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
      current.status !== null ||
      current.laborCostRecorded !== null ||
      current.fromDate !== null ||
      current.toDate !== null
    );
  });

  protected readonly viewState = computed<LaborCostListViewState>(() => {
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
      return 'listError';
    }
    if (this.service.loading() && this.service.items().length === 0) {
      return 'data';
    }
    if (this.service.items().length === 0) {
      return this.isFilterActive() ? 'emptyFiltered' : 'empty';
    }
    return 'data';
  });

  /**
   * Initializes the labor cost service and loads orchard context and initial tasks.
   *
   * @returns {void}
   */
  protected readonly filterInitialValues = computed<Record<string, unknown>>(() => {
    const filter = this.service.filter();
    return {
      status: filter.status,
      laborCost:
        filter.laborCostRecorded === null
          ? null
          : filter.laborCostRecorded
            ? 'recorded'
            : 'notRecorded',
      executionDate: [filter.fromDate, filter.toDate],
    };
  });

  private readonly listQuery = injectOrchardListQuery<LaborCostFilter>(
    (params) => ({
      status: queryOption(params, 'Status', ['Completed', 'Verified']),
      laborCostRecorded: this.readRecordedFilter(params),
      fromDate: queryDate(params, 'FromDate'),
      toDate: queryDate(params, 'ToDate'),
    }),
    (filter) => ({
      Status: filter.status,
      LaborCostRecorded: filter.laborCostRecorded,
      FromDate: filter.fromDate,
      ToDate: filter.toDate,
    }),
  );

  /**
   * Reads the recorded-cost filter, distinguishing false from an absent value.
   * @param params - Active query parameters.
   * @returns The requested boolean filter or null.
   */
  private readRecordedFilter(params: ParamMap): boolean | null {
    const value = queryOption(params, 'LaborCostRecorded', ['true', 'false']);
    return value === null ? null : value === 'true';
  }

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
    });
  }

  /**
   * Selects a care task and opens the labor cost dialog.
   *
   * @param row - The executed care task whose labor cost is being recorded or edited.
   * @returns {void}
   */
  protected openCost(row: ExecutedCareTaskDto): void {
    this.selectedTaskId.set(row.taskId);
    this.dialogVisible.set(true);
  }

  /**
   * Reloads the executed care tasks list when a task no longer exists.
   *
   * @returns {void}
   */
  protected onTaskGone(): void {
    void this.service.load();
  }

  /**
   * Composes a localized target label for an executed care task row.
   *
   * @param row - The executed care task to extract target label information from.
   * @returns {TargetLabel} The translation key and parameter mapping.
   */
  protected targetLabelOf(row: ExecutedCareTaskDto): TargetLabel {
    return targetLabel(row);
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
   * Normalizes filter component form values into a domain LaborCostFilter.
   *
   * @param values - Form values emitted by the filter component.
   * @returns {LaborCostFilter} The normalized labor cost filter.
   */
  private toFilter(values: FilterValues): LaborCostFilter {
    const rawStatus = values['status'];
    let status: ExecutedTaskStatus | null = null;
    if (rawStatus === 'Completed' || rawStatus === 'Verified') {
      status = rawStatus;
    }

    const rawLaborCost = values['laborCost'];
    let laborCostRecorded: boolean | null = null;
    if (rawLaborCost === 'recorded') {
      laborCostRecorded = true;
    } else if (rawLaborCost === 'notRecorded') {
      laborCostRecorded = false;
    }

    const rawDate = values['executionDate'];
    let fromDate: string | null = null;
    let toDate: string | null = null;
    if (Array.isArray(rawDate) && rawDate.length >= 2) {
      const start = rawDate[0];
      const end = rawDate[1];
      fromDate = typeof start === 'string' ? start : null;
      toDate = typeof end === 'string' ? end : null;
    }

    return {
      status,
      laborCostRecorded,
      fromDate,
      toDate,
    };
  }

  /**
   * Handles filter application from the filter component and updates the list.
   *
   * @param payload - Applied filter payload containing raw form values.
   * @returns {void}
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    this.listQuery.applyFilter(this.toFilter(payload.values));
  }

  /**
   * Resets filters back to default filter settings and reloads the first page.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    this.listQuery.applyFilter(LABOR_COST_DEFAULT_FILTER);
  }

  /**
   * Clears active filters by invoking component reset or falling back to default reset.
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
   * Forwards pagination navigation events to the labor cost service.
   *
   * @param event - Standardized pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    this.listQuery.selectPage(event, this.service.pageSize());
  }

  /**
   * Retries loading the executed care tasks list after a load failure.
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
}
