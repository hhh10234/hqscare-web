import { ParamMap, RouterLink } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  injectOrchardListQuery,
  queryDate,
  queryId,
  queryOption,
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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { merge, startWith, switchMap } from 'rxjs';
import { CostBreakdownResponse as CostBreakdownDto } from '@api/models/cost-breakdown-response';
import { CostSummaryRowResponse as CostSummaryRowDto } from '@api/models/cost-summary-row-response';
import { CostSummaryScope } from '@api/models/cost-summary-scope';
import { CropSeasonStatus } from '@api/models/crop-season-status';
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
  COST_SUMMARY_DEFAULT_SCOPE,
  COST_SUMMARY_SCOPE_OPTIONS,
  COST_SUMMARY_SCOPES,
} from './constants/cost-summary.constants';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_STATUS_SEVERITY,
  CARE_TASK_TYPE_LABELS,
  CARE_TASK_TYPE_SEVERITY,
} from '@core/labor-costs/constants/labor-cost.constants';
import {
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FILTER_MAX_DATE,
  EXPENSE_FILTER_MIN_DATE,
} from '@core/operational-expenses/constants/operational-expense.constants';
import {
  CostFlagView,
  CostSummaryFilter,
  EstimateView,
  ToolPurchaseView,
} from './models/cost-summary.model';
import { ExpenseTagSeverity } from '@core/operational-expenses/models/operational-expense.model';
import { CostSummaryService } from './services/cost-summary.service';
import { OperationalExpenseLookupService } from '@core/operational-expenses/services/operational-expense-lookup.service';
import {
  cropSeasonStatusTag,
  currentMonthRange,
  estimateView,
  rowFlags,
  seasonPeriodLabel,
  summaryFlags,
  toolPurchaseView,
  zoneLabel,
} from './utils/cost-summary.util';
import { formatDateOnly } from '@core/operational-expenses/utils/operational-expense.util';

const COLUMN_KEYS = [
  'Execution date',
  'Task type',
  'Status',
  'Zone',
  'Crop season',
  'Period',
  'Tasks',
  'Materials',
  'Labor',
  'Direct',
  'Estimate',
  'Warnings',
] as const;

type ColumnKey = (typeof COLUMN_KEYS)[number];

/** One summary card: allocated or unallocated breakdown. */
interface BreakdownCard {
  readonly id: 'allocated' | 'unallocated';
  readonly titleKey: string;
  readonly subtitleKey: string;
  readonly breakdown: CostBreakdownDto;
  readonly estimate: EstimateView;
}

/** Composite view state of the cost summary page. */
export type CostSummaryViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'loadError'
  | 'none'
  | 'noCosts'
  | 'data';

/**
 * Shows the operational cost summary (UC-076) by task, zone or crop season for a date range.
 * Amounts are displayed exactly as calculated by the backend, formatted only for display.
 */
@Component({
  selector: 'app-cost-summary',
  imports: [
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    Message,
    SelectButton,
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
  templateUrl: './cost-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CostSummary implements OnInit {
  protected readonly careTaskRoute = ROUTE_LINKS.orchardCareTasks.router;
  protected readonly service = inject(CostSummaryService);
  protected readonly lookup = inject(OperationalExpenseLookupService);
  private readonly translate = inject(TranslateService);

  protected readonly scopeOptions = [...COST_SUMMARY_SCOPE_OPTIONS];
  protected readonly scopeControl = new FormControl<CostSummaryScope>(COST_SUMMARY_DEFAULT_SCOPE, {
    nonNullable: true,
  });
  protected readonly amountPattern = '{{amount}} đ';
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];
  protected readonly categoryLabels = EXPENSE_CATEGORY_LABELS;
  protected readonly taskTypeLabels = CARE_TASK_TYPE_LABELS;
  protected readonly taskTypeSeverity = CARE_TASK_TYPE_SEVERITY;
  protected readonly taskStatusLabels = CARE_TASK_STATUS_LABELS;
  protected readonly taskStatusSeverity = CARE_TASK_STATUS_SEVERITY;

  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const scope = this.service.filter().scope;
    const period: FilterField = {
      type: 'date-range',
      key: 'period',
      labelKey: 'Date range',
      required: true,
      allowPartial: false,
      showClear: false,
      minDate: EXPENSE_FILTER_MIN_DATE,
      maxDate: EXPENSE_FILTER_MAX_DATE,
    };
    if (scope === 'Zone') {
      return [
        period,
        {
          type: 'select',
          key: 'targetId',
          labelKey: 'Zone',
          placeholderKey: 'All',
          showClear: true,
          options: this.lookup.zones().options.map((o) => ({ labelKey: o.text, value: o.id })),
        },
      ];
    }
    if (scope === 'CropSeason') {
      return [
        period,
        {
          type: 'select',
          key: 'targetId',
          labelKey: 'Crop season',
          placeholderKey: 'All',
          showClear: true,
          options: this.lookup.cropSeasons().options.map((o) => ({
            labelKey: o.subtitle ? `${o.text} · ${o.subtitle}` : o.text,
            value: o.id,
          })),
        },
      ];
    }
    return [period];
  });

  protected readonly filterInitialValues = computed<Record<string, unknown>>(() => {
    const filter = this.service.filter();
    return { period: [filter.fromDate, filter.toDate], targetId: filter.targetId };
  });

  protected readonly summaryFlags = computed<CostFlagView[]>(() => {
    const report = this.service.report();
    return report ? summaryFlags(report) : [];
  });

  protected readonly toolView = computed<ToolPurchaseView | null>(() => {
    const report = this.service.report();
    return report ? toolPurchaseView(report) : null;
  });

  protected readonly cards = computed<BreakdownCard[]>(() => {
    const report = this.service.report();
    if (!report) return [];
    const cards: BreakdownCard[] = [
      {
        id: 'allocated',
        titleKey: 'Allocated',
        subtitleKey: 'Costs linked to a task, zone or crop season',
        breakdown: report.allocated,
        estimate: estimateView(report.allocated),
      },
    ];
    if (report.unallocated !== null) {
      cards.push({
        id: 'unallocated',
        titleKey: 'Unallocated',
        subtitleKey: 'Costs not linked to any task, zone or crop season',
        breakdown: report.unallocated,
        estimate: estimateView(report.unallocated),
      });
    }
    return cards;
  });

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<CostSummaryRowDto>[]>(() => {
    const labels = this.columnLabels();
    /**
     * Builds one custom column with a translated header.
     * @param key - Cell template key.
     * @param name - English-text header key.
     * @param end - Whether the column is end-aligned.
     * @returns {AppTableColumn<CostSummaryRowDto>} Column definition.
     */
    const col = (key: string, name: ColumnKey, end = false): AppTableColumn<CostSummaryRowDto> =>
      end
        ? { kind: 'custom', key, name: this.labelFor(labels, name), align: 'end' }
        : { kind: 'custom', key, name: this.labelFor(labels, name) };
    const money = [
      col('consumableCost', 'Materials', true),
      col('laborCost', 'Labor', true),
      col('directExpenses', 'Direct', true),
      col('estimate', 'Estimate', true),
      col('flags', 'Warnings'),
    ];
    switch (this.service.filter().scope) {
      case 'Task':
        return [
          col('executionDate', 'Execution date'),
          col('taskType', 'Task type'),
          col('taskStatus', 'Status'),
          col('zone', 'Zone'),
          col('cropSeason', 'Crop season'),
          ...money,
        ];
      case 'CropSeason':
        return [
          col('cropSeason', 'Crop season'),
          col('zone', 'Zone'),
          col('period', 'Period'),
          col('taskCount', 'Tasks', true),
          ...money,
        ];
      default:
        return [col('zone', 'Zone'), col('taskCount', 'Tasks', true), ...money];
    }
  });

  protected readonly viewState = computed<CostSummaryViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'idle' || orchard === 'loading') return 'loading';
    if (orchard === 'noOrchard') return 'noOrchard';
    if (orchard === 'orchardNotFound') return 'orchardNotFound';
    if (orchard === 'error') return 'orchardError';
    if (this.service.loadError() !== null) return 'loadError';
    const report = this.service.report();
    if (this.service.loading() && report === null) return 'data';
    if (report === null) return 'none';
    if (!report.hasCostData) return 'noCosts';
    return 'data';
  });

  constructor() {
    // Keep the select button in sync with the service scope (e.g. after a session reset).
    effect(() => {
      const scope = this.service.filter().scope;
      untracked(() => this.scopeControl.setValue(scope, { emitEvent: false }));
    });
    // A removed target must disappear from its dropdown source (§M1).
    effect(() => {
      if (this.service.targetError() === null) return;
      untracked(() => {
        const scope = this.service.filter().scope;
        if (scope === 'Zone') void this.lookup.reloadZones();
        else if (scope === 'CropSeason') void this.lookup.reloadCropSeasons();
      });
    });
  }

  private readonly listQuery = injectOrchardListQuery<CostSummaryFilter>(
    (params) => ({
      ...this.readReportFilter(params),
    }),
    (filter) => ({
      Scope: filter.scope === COST_SUMMARY_DEFAULT_SCOPE ? null : filter.scope,
      TargetId: filter.targetId,
      FromDate: filter.fromDate,
      ToDate: filter.toDate,
    }),
  );

  /**
   * Reads cost-summary scope and its matching target and report period.
   * @param params - Active query parameters.
   * @returns A validated report filter.
   */
  private readReportFilter(params: ParamMap): CostSummaryFilter {
    const scope = queryOption(params, 'Scope', COST_SUMMARY_SCOPES) ?? COST_SUMMARY_DEFAULT_SCOPE;
    const defaultRange = currentMonthRange(new Date());
    const fromDate = queryDate(params, 'FromDate') ?? defaultRange.fromDate;
    const toDate = queryDate(params, 'ToDate') ?? defaultRange.toDate;
    return {
      scope,
      ...(fromDate <= toDate ? { fromDate, toDate } : defaultRange),
      targetId: scope === 'Task' ? null : queryId(params, 'TargetId'),
    };
  }

  private readonly filterComponent = viewChild(AppFilterComponent);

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
      void this.ensureLookupFor(filter.scope);
    });
  }

  /**
   * Loads the dropdown source needed by a scope.
   * @param scope - Grouping scope being shown.
   * @returns {Promise<void>} Completes when the source is available or the load settles.
   */
  private ensureLookupFor(scope: CostSummaryScope): Promise<void> {
    if (scope === 'Zone') return this.lookup.ensureZones();
    if (scope === 'CropSeason') return this.lookup.ensureCropSeasons();
    return Promise.resolve();
  }

  /**
   * Narrows an unknown select button value to a supported scope.
   * @param value - Emitted value.
   * @returns {boolean} Whether the value is a CostSummaryScope.
   */
  private isScope(value: unknown): value is CostSummaryScope {
    return COST_SUMMARY_SCOPES.some((scope) => scope === value);
  }

  /**
   * Switches the grouping scope chosen in the select button.
   * @param value - Value emitted by the select button.
   */
  protected onScopeChange(value: unknown): void {
    if (!this.isScope(value)) return;
    this.listQuery.applyFilter({ ...this.service.filter(), scope: value, targetId: null });
  }

  /**
   * Converts filter values into a summary filter for the current scope.
   * @param values - Values emitted by the filter component.
   * @returns {CostSummaryFilter} Summary filter.
   */
  private toFilter(values: FilterValues): CostSummaryFilter {
    const rawPeriod = values['period'];
    let fromDate: string | null = null;
    let toDate: string | null = null;
    if (Array.isArray(rawPeriod) && rawPeriod.length >= 2) {
      const start: unknown = rawPeriod[0];
      const end: unknown = rawPeriod[1];
      fromDate = typeof start === 'string' ? start : null;
      toDate = typeof end === 'string' ? end : null;
    }
    const rawTarget = values['targetId'];
    const targetId = typeof rawTarget === 'string' && rawTarget.length > 0 ? rawTarget : null;
    return { scope: this.service.filter().scope, fromDate, toDate, targetId };
  }

  /**
   * Applies the date range and optional target.
   * @param payload - Applied filter payload.
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    this.listQuery.applyFilter(this.toFilter(payload.values));
  }

  /** Resets the filter to the current month and no target, keeping the scope. */
  protected onFilterReset(): void {
    const filter = {
      scope: this.service.filter().scope,
      fromDate: null,
      toDate: null,
      targetId: null,
    };
    this.listQuery.applyFilter(filter);
  }

  /**
   * Forwards pagination changes to the service.
   * @param event - Pagination change event.
   */
  protected onPageChange(event: PageChangeEvent): void {
    this.listQuery.selectPage(event, this.service.pageSize());
  }

  /** Retries loading the summary after a failure. */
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
   * Resolves the estimate view of a row.
   * @param row - Summary row.
   * @returns {EstimateView} Backend estimate or reason key.
   */
  protected estimateOf(row: CostSummaryRowDto): EstimateView {
    return estimateView(row);
  }

  /**
   * Resolves the data-quality flags of a row.
   * @param row - Summary row.
   * @returns {CostFlagView[]} Active flags.
   */
  protected flagsOf(row: CostSummaryRowDto): CostFlagView[] {
    return rowFlags(row);
  }

  /**
   * Formats the zone of a row.
   * @param row - Summary row.
   * @returns {string} Zone label.
   */
  protected zoneOf(row: CostSummaryRowDto): string {
    return zoneLabel(row);
  }

  /**
   * Formats the crop season period of a row.
   * @param row - Summary row.
   * @returns {string} Period label.
   */
  protected periodOf(row: CostSummaryRowDto): string {
    return seasonPeriodLabel(row);
  }

  /**
   * Resolves the crop season status tag.
   * @param status - Crop season status or null.
   * @returns {{ labelKey: string; severity: ExpenseTagSeverity } | null} Tag presentation.
   */
  protected seasonTagOf(
    status: CropSeasonStatus | null,
  ): { labelKey: string; severity: ExpenseTagSeverity } | null {
    return cropSeasonStatusTag(status);
  }

  /**
   * Formats a calendar date for display.
   * @param value - Date in yyyy-MM-dd.
   * @returns {string} Date in dd/MM/yyyy.
   */
  protected dateOf(value: string): string {
    return formatDateOnly(value);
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
