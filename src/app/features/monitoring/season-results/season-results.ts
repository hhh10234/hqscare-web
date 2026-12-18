import { CropSeasonGradeYieldResponse as CropSeasonGradeYieldDto } from '@api/models/crop-season-grade-yield-response';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { injectListRouteQuery } from '@core/routing/utils/list-route-query';
import { queryId } from '@core/orchard-context/utils/orchard-list-query.util';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { ProgressBar } from 'primeng/progressbar';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  HARVEST_SEASON_STATUS_LABELS,
  HARVEST_SEASON_STATUS_SEVERITY,
} from '@core/harvests/constants/harvest-record.constants';
import { COST_UNAVAILABLE_REASON_LABELS } from './constants/season-results.constants';
import { CropSeasonOption } from '@core/harvests/models/harvest-record.model';
import { CostUnavailableReason } from './models/season-results.model';
import { SeasonResultsService } from './services/season-results.service';
import { formatCalendarDate, formatQuantity } from '@core/harvests/utils/harvest-record.util';
import {
  costUnavailableReasons,
  formatMoney,
  formatPercent,
  isMarginNegative,
  sharePercent,
} from './utils/season-results.util';

type YieldRow =
  | { readonly kind: 'grade'; readonly key: string; readonly grade: CropSeasonGradeYieldDto }
  | {
      readonly kind: 'summary';
      readonly key: 'discarded' | 'ungraded';
      readonly label: string;
      readonly quantityKg: number;
      readonly share: number;
    };

/**
 * Composite view state for the season results page.
 */
export type SeasonResultsViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'seasonsError'
  | 'noSeasons'
  | 'noSelection'
  | 'resultsError'
  | 'resultsLoading'
  | 'data';

/**
 * Displays production results of a crop season including yield by grade, financials and tool spending.
 */
@Component({
  selector: 'app-season-results',
  imports: [
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    FormsModule,
    RouterLink,
    Select,
    Tag,
    Message,
    Skeleton,
    ProgressBar,
    Button,
    ButtonDirective,
  ],
  templateUrl: './season-results.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonResults implements OnInit {
  protected readonly service = inject(SeasonResultsService);
  private readonly language = inject(LanguageService);

  protected readonly lang = computed(() => this.language.currentLang());
  protected readonly seasonLabels = HARVEST_SEASON_STATUS_LABELS;
  protected readonly seasonSeverity = HARVEST_SEASON_STATUS_SEVERITY;
  protected readonly harvestsRoute = ROUTE_LINKS.orchardHarvests.router;
  protected readonly compareRoute = ROUTE_LINKS.monitoringCompare.router;
  protected readonly publishRoute = ROUTE_LINKS.monitoringProductionSummary.router;
  protected readonly costSummaryRoute = ROUTE_LINKS.orchardCostSummary.router;
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  protected readonly headerTitleKey = 'Season Results — {{name}}';
  protected readonly startsKey = 'Starts {{date}}';
  protected readonly endsKey = 'Ends {{date}}';
  protected readonly asOfKey = 'As of {{date}}.';
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly quantityKgKey = '{{quantity}} kg';
  protected readonly amountKey = '{{amount}} đ';
  protected readonly transactionsKey = '{{count}} transactions';
  protected readonly unrecordedLaborKey =
    '{{count}} tasks have no recorded labor cost; the cost shown does not include them yet.';
  protected readonly toolPeriodKey = 'Orchard tool purchases in the period {{from}}–{{to}}';
  protected readonly purchasesKey = '{{count}} purchases';
  protected readonly reasonLabels = COST_UNAVAILABLE_REASON_LABELS;

  protected readonly viewState = computed<SeasonResultsViewState>(() => {
    const orchardState = this.service.orchardState();
    if (orchardState === 'idle' || orchardState === 'loading') {
      return 'loading';
    }
    if (orchardState === 'noOrchard') {
      return 'noOrchard';
    }
    if (orchardState === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchardState === 'error') {
      return 'orchardError';
    }
    if (this.service.seasonsError() !== null) {
      return 'seasonsError';
    }
    if (this.service.seasonsLoaded() && this.service.seasons().length === 0) {
      return 'noSeasons';
    }
    if (this.service.selectedSeasonId() === null) {
      return 'noSelection';
    }
    if (this.service.resultsError() !== null) {
      return 'resultsError';
    }
    if (this.service.results() === null) {
      return 'resultsLoading';
    }
    return 'data';
  });

  /** Keeps the grade order from the API, followed by the discarded and ungraded totals. */
  protected readonly yieldRows = computed<readonly YieldRow[]>(() => {
    const result = this.service.results();
    if (!result) return [];
    const { grades, estimatedDiscardedQuantityKg, ungradedQuantityKg, totalYieldKg } = result.yield;
    const rows: YieldRow[] = grades.map((grade) => ({
      kind: 'grade',
      key: grade.harvestGradeId,
      grade,
    }));
    return [
      ...rows,
      {
        kind: 'summary',
        key: 'discarded',
        label: 'Estimated discarded',
        quantityKg: estimatedDiscardedQuantityKg,
        share: sharePercent(estimatedDiscardedQuantityKg, totalYieldKg),
      },
      {
        kind: 'summary',
        key: 'ungraded',
        label: 'Ungraded',
        quantityKg: ungradedQuantityKg,
        share: sharePercent(ungradedQuantityKg, totalYieldKg),
      },
    ];
  });

  protected readonly costReasons = computed<CostUnavailableReason[]>(() => {
    const r = this.service.results();
    return r ? costUnavailableReasons(r.financials) : [];
  });

  protected readonly marginNegative = computed(() => {
    const r = this.service.results();
    return r ? isMarginNegative(r.financials) : false;
  });

  protected readonly toolAmountUnknown = computed(() => {
    const t = this.service.results()?.toolPurchaseSpending;
    return t ? t.amount === null || t.hasUnknownAmount : false;
  });

  private readonly listQuery = injectListRouteQuery();

  ngOnInit(): void {
    let lastSelection: string | null | undefined;
    this.listQuery.watch((params) => {
      const id = queryId(params, 'CropSeasonId');
      const initial = lastSelection === undefined;
      if (lastSelection !== id) {
        lastSelection = id;
        if (initial) void this.service.init(id);
        else void this.service.selectSeason(id);
      }
    });
  }

  /**
   * Handles user selection of a crop season in the dropdown.
   * @param id - Selected crop season identifier or null if cleared.
   * @returns {void}
   */
  protected onSeasonChange(id: string | null): void {
    this.listQuery.update({ CropSeasonId: id });
  }

  /**
   * Retries orchard context initialization upon error.
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Retries loading the list of crop seasons.
   * @returns {void}
   */
  protected onRetrySeasons(): void {
    void this.service.loadSeasons();
  }

  /**
   * Retries fetching production results for the active season selection.
   * @returns {void}
   */
  protected onRetryResults(): void {
    void this.service.reloadResults();
  }

  /**
   * Formats a calendar date from YYYY-MM-DD into DD/MM/YYYY.
   * @param value - Date string in YYYY-MM-DD format.
   * @returns {string} Date string formatted as DD/MM/YYYY.
   */
  protected formatDate(value: string): string {
    return formatCalendarDate(value);
  }

  /**
   * Formats a numeric mass value using locale-aware formatting.
   * @param value - Mass quantity in kilograms.
   * @returns {string} Formatted number string.
   */
  protected formatKg(value: number): string {
    return formatQuantity(value, this.lang());
  }

  /**
   * Formats a numeric percentage with two decimal places and percent sign.
   * @param value - Percentage value.
   * @returns {string} Formatted percentage string.
   */
  protected formatPercentValue(value: number): string {
    return formatPercent(value, this.lang());
  }

  /**
   * Formats a numeric monetary value using locale-aware formatting.
   * @param value - Numeric monetary value.
   * @returns {string} Formatted number string without currency symbol.
   */
  protected moneyText(value: number): string {
    return formatMoney(value, this.lang());
  }

  /**
   * Type guard to check if an arbitrary object conforms to CropSeasonOption.
   * @param option - Value to test.
   * @returns {boolean} True if the value is a valid CropSeasonOption.
   */
  protected isSeasonOption(option: unknown): option is CropSeasonOption {
    return (
      typeof option === 'object' &&
      option !== null &&
      'status' in option &&
      (option.status === 'Active' || option.status === 'Closed')
    );
  }
}
