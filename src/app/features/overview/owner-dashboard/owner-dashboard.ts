import { OverviewChart } from '../components/overview-chart/overview-chart';
import {
  OverviewChartModel,
  withOverviewPriorityBars,
} from '../components/overview-chart/overview-chart.model';
import { OrchardTaskSummaryResponse } from '@api/models/orchard-task-summary-response';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { ActivatedRoute, Router } from '@angular/router';
import { isCanonicalIndicator } from '../utils/owner-record-detail.util';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  OnDestroy,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { CurrentSeasonZoneSummaryResponse as CurrentSeasonZoneSummaryDto } from '@api/models/current-season-zone-summary-response';
import { OrchardIndicatorItemResponse as OrchardIndicatorItemDto } from '@api/models/orchard-indicator-item-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Paginator, PaginatorState } from 'primeng/paginator';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { AuthService } from '@core/auth/auth.service';
import { OwnerQualityAlerts } from '../components/owner-quality-alerts/owner-quality-alerts';
import { OwnerRecordDetailDrawer } from '../components/owner-record-detail-drawer/owner-record-detail-drawer';
import { OwnerSeasonTable } from '../components/owner-season-table/owner-season-table';
import { CanonicalIndicator, SafeRecordType } from '@core/monitoring/models/owner-indicator.model';
import { OwnerIndicatorDataService } from '../services/owner-indicator-data.service';
import { OwnerOperationalDataService } from '../services/owner-operational-data.service';
import { LanguageService } from '@core/i18n/language.service';
import { getMonitoringLocale } from '@core/monitoring/utils/monitoring-locale.util';
import { careObligationStatusLabel } from '@core/monitoring/utils/care-obligation-presentation.util';
import { formatDrawerDateOnly } from '@core/monitoring/utils/notification-drawer-formatting.util';
import {
  ownerIndicatorContext,
  ownerShortageQuantities,
  ownerSystemLabel,
  ownerTaskName,
} from '../utils/owner-presentation.util';

const PRIORITY_COLORS: Partial<Record<CanonicalIndicator, string>> = {
  OverdueWork: 'var(--p-red-500)',
  OverdueCare: 'var(--p-red-500)',
  UnresolvedFindings: 'var(--p-red-500)',
  PendingVerification: 'var(--p-amber-600)',
  DueCare: 'var(--p-amber-600)',
  InventoryShortages: 'var(--p-amber-600)',
};

/**
 * Smart container page coordinating the UC-083 Owner Operational Monitoring dashboard.
 * Manages overview KPIs, authoritative section cards, indicator pagination,
 * data quality alerts, season metrics, and safe record detail drawer.
 */
@Component({
  selector: 'app-owner-dashboard',
  imports: [
    OverviewChart,
    OwnerQualityAlerts,
    OwnerSeasonTable,
    OwnerRecordDetailDrawer,
    ButtonDirective,
    Message,
    Paginator,
    Skeleton,
    Tag,
    TranslatePipe,
  ],
  providers: [OwnerOperationalDataService, OwnerIndicatorDataService],
  templateUrl: './owner-dashboard.html',
  styleUrl: './owner-dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerDashboard implements OnInit, OnDestroy {
  protected readonly obligationStatus = careObligationStatusLabel;
  protected readonly obligationDate = formatDrawerDateOnly;
  protected readonly systemLabel = ownerSystemLabel;
  protected readonly taskNameKey = ownerTaskName;
  protected readonly indicatorContext = ownerIndicatorContext;
  protected readonly shortageQuantities = ownerShortageQuantities;
  protected readonly shortageSummaryKey =
    'Stock on hand: {{onHand}}; reserved: {{reserved}}; available: {{available}}';

  protected readonly pagedSeasons = computed(() =>
    (this.indicatorPage()?.items ?? []).flatMap((item) =>
      item.seasonMetrics?.cropSeasonId === item.id ? [item.seasonMetrics] : [],
    ),
  );
  protected readonly seasonsWithoutMetrics = computed(() =>
    (this.indicatorPage()?.items ?? []).filter(
      (item) => item.seasonMetrics?.cropSeasonId !== item.id,
    ),
  );
  readonly operationalData = inject(OwnerOperationalDataService);
  readonly indicatorData = inject(OwnerIndicatorDataService);
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly revealIndicator = signal<CanonicalIndicator | null>(null);
  private readonly indicatorResults = viewChild<ElementRef<HTMLElement>>('indicatorResults');

  /**
   * Reactive application language signal.
   */
  readonly currentLang = this.languageService.currentLang;

  /**
   * View child handle to detail drawer for controlled idempotent closure.
   */
  readonly detailDrawer = viewChild(OwnerRecordDetailDrawer);

  /**
   * Local drawer open state signal.
   */
  readonly isDrawerOpen = linkedSignal({
    source: () => [
      this.authService.sessionState(),
      this.authService.role(),
      this.authService.sessionEpoch(),
    ],
    computation: () => false,
  });

  readonly dashboard = this.operationalData.data;
  readonly loadingDashboard = this.operationalData.loading;
  readonly overviewError = this.operationalData.error;
  readonly isOrchardNotFound = this.operationalData.isOrchardNotFound;
  readonly indicatorPage = this.indicatorData.indicatorPage;
  readonly loadingIndicator = this.indicatorData.loadingIndicator;
  readonly indicatorError = this.indicatorData.indicatorError;
  readonly selectedIndicator = this.indicatorData.selectedIndicator;
  readonly recordDetail = this.indicatorData.recordDetail;
  readonly loadingDetail = this.indicatorData.loadingDetail;
  readonly detailError = this.indicatorData.detailError;

  /**
   * All-time tool purchase spending number or null when unknown.
   */
  readonly toolSpendingAmount = computed<number | null>(() => {
    const kpis = this.dashboard()?.financialKpis;
    if (!kpis || kpis.hasUnknownToolPurchaseSpending || kpis.orchardToolPurchaseSpending == null) {
      return null;
    }
    return kpis.orchardToolPurchaseSpending;
  });

  /**
   * Canonical 8 operational indicators displayed in overview cards.
   */
  readonly overviewIndicators: readonly CanonicalIndicator[] = [
    'OverdueWork',
    'TodayWork',
    'PendingVerification',
    'OverdueCare',
    'DueCare',
    'InventoryShortages',
    'UnresolvedFindings',
    'UpcomingWork',
  ];

  protected readonly inconsistentAttribution = computed(() => {
    const status = this.dashboard()?.financialKpis.costAttributionStatus?.trim().toLowerCase();
    return status === 'inconsistentattribution' || status === 'inconsistent';
  });

  protected readonly priorityRows = computed(() =>
    withOverviewPriorityBars(
      this.overviewIndicators.map((indicator) => ({
        indicator,
        count: this.getIndicatorCount(indicator),
        color: PRIORITY_COLORS[indicator],
      })),
    ),
  );

  protected readonly financialChart = computed<Exclude<
    OverviewChartModel,
    { kind: 'priorityBar' }
  > | null>(() => {
    const kpis = this.dashboard()?.financialKpis;
    if (!kpis) return null;

    const inconsistent = this.inconsistentAttribution();
    return {
      kind: 'bar',
      title: this.chartText('Seasonal financial results'),
      unit: this.chartText('VND'),
      points: [
        { label: this.chartText('Recorded Revenue'), value: kpis.totalRecordedRevenue ?? null },
        {
          label: this.chartText('Estimated Operational Cost'),
          value: inconsistent ? null : (kpis.estimatedOperationalCost ?? null),
        },
        {
          label: this.chartText('Comparison estimated income less costs'),
          value: inconsistent ? null : (kpis.estimatedMargin ?? null),
        },
      ],
    };
  });

  protected readonly costChart = computed<Exclude<
    OverviewChartModel,
    { kind: 'priorityBar' }
  > | null>(() => {
    const kpis = this.dashboard()?.financialKpis;
    if (!kpis || this.inconsistentAttribution()) return null;

    return {
      kind: 'donut',
      title: this.chartText('Operational Cost Breakdown'),
      unit: this.chartText('VND'),
      points: [
        {
          label: this.chartText('Verified Consumable Cost'),
          value: kpis.totalVerifiedConsumableCost ?? null,
        },
        {
          label: this.chartText('Recorded Labor Cost'),
          value: kpis.totalRecordedLaborCost ?? null,
        },
        { label: this.chartText('Direct Expenses'), value: kpis.totalDirectExpenses ?? null },
      ],
    };
  });

  /**
   * Formats an API date for the dashboard header or preview.
   * @param value - Date returned by the dashboard.
   * @returns {string} Localized calendar date.
   */
  protected formatDate(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat(getMonitoringLocale(this.currentLang()), {
          dateStyle: 'medium',
          timeZone: 'Asia/Ho_Chi_Minh',
        }).format(date);
  }

  /**
   * Resolves an English-text key for a chart after locale changes.
   * @param key - Source text in the translation catalog.
   * @returns {string} Translated chart text.
   */
  private chartText(key: string): string {
    this.languageService.lastSettlement();
    const value: unknown = this.translate.instant(key);
    return typeof value === 'string' ? value : key;
  }

  /**
   * Resolves natural English translation key for a canonical indicator.
   *
   * @param {CanonicalIndicator} indicator - Canonical indicator type.
   * @returns {string} English translation key.
   */
  getIndicatorTitleKey(indicator: CanonicalIndicator): string {
    switch (indicator) {
      case 'TodayWork':
        return "Today's Work";
      case 'UpcomingWork':
        return 'Upcoming Work';
      case 'OverdueWork':
        return 'Overdue Work';
      case 'DueCare':
        return 'Due Care';
      case 'OverdueCare':
        return 'Overdue Care';
      case 'PendingVerification':
        return 'Pending Verification';
      case 'UnresolvedFindings':
        return 'Unresolved Findings';
      case 'InventoryShortages':
        return 'Inventory Shortages';
      case 'ActiveSeasons':
        return 'Active Seasons';
    }
  }

  private indicatorQuery: {
    indicator: Parameters<typeof isCanonicalIndicator>[0] | null;
    pageNumber: number;
    pageSize: number;
  } | null = null;
  private readonly listRoute = injectListRouteQuery();
  private readonly router = inject(Router, { optional: true });
  private readonly activeRoute = inject(ActivatedRoute, { optional: true });
  private readonly routed =
    !!this.router && !!this.activeRoute && this.activeRoute !== this.router.routerState.root;

  constructor() {
    afterRenderEffect(() => {
      const requested = this.revealIndicator();
      const target = this.indicatorResults();
      if (requested && requested === this.selectedIndicator() && target) {
        target.nativeElement.focus();
        this.revealIndicator.set(null);
      }
    });

    if (this.routed) {
      this.listRoute.watch((params) => {
        const indicator = readSingleListParam(params, 'Indicator') ?? '';
        const rawSize = readSingleListParam(params, 'PageSize') ?? '';
        const parsedSize = /^[1-9]\d?$|^100$/.test(rawSize) ? Number(rawSize) : 20;
        const pageNumber =
          readListPageIndex(readSingleListParam(params, 'PageNumber'), parsedSize) + 1;
        const selected = isCanonicalIndicator(indicator) ? indicator : null;
        const previous = this.indicatorQuery;
        if (
          previous?.indicator === selected &&
          previous.pageNumber === pageNumber &&
          previous.pageSize === parsedSize
        )
          return;
        this.indicatorQuery = { indicator: selected, pageNumber, pageSize: parsedSize };
        this.restoreIndicator();
      });
    }
  }

  /** Restores the current URL selection and closes any previous record detail. */
  private restoreIndicator(): void {
    const query = this.indicatorQuery;
    if (this.isDrawerOpen()) this.detailDrawer()?.beginClose(false);
    this.isDrawerOpen.set(false);
    if (!query?.indicator) {
      if (this.selectedIndicator()) this.indicatorData.clear();
      return;
    }
    this.indicatorData.clearRecordDetail();
    void this.indicatorData.loadIndicator(query.indicator, query.pageNumber, query.pageSize);
  }

  /**
   * Lifecycle initialization triggering operational dashboard fetch.
   */
  ngOnInit(): void {
    void this.operationalData.getDashboard();
  }

  /**
   * Lifecycle teardown clearing active subscriptions and in-flight generations.
   */
  ngOnDestroy(): void {
    this.indicatorData.clear();
    this.operationalData.clear();
  }

  /**
   * Formats numeric amounts using reactive locale representation.
   *
   * @param {number} amount - Amount to format.
   * @returns {string} Formatted number string.
   */
  formatAmount(amount: number): string {
    return new Intl.NumberFormat(getMonitoringLocale(this.currentLang())).format(amount);
  }

  /**
   * Retrieves authoritative total count for a given canonical indicator.
   * Uses totalCount rather than items.length to preserve server count semantics.
   *
   * @param {CanonicalIndicator} indicator - The canonical indicator type.
   * @returns {number | null} Authoritative total count or null.
   */
  getIndicatorCount(indicator: CanonicalIndicator): number | null {
    const dash = this.dashboard();
    if (!dash) {
      return null;
    }

    switch (indicator) {
      case 'TodayWork':
        return dash.todayWork.totalCount;
      case 'UpcomingWork':
        return dash.upcomingWork.totalCount;
      case 'OverdueWork':
        return dash.overdueWork.totalCount;
      case 'DueCare':
        return dash.dueCare.totalCount;
      case 'OverdueCare':
        return dash.overdueCare.totalCount;
      case 'PendingVerification':
        return dash.pendingVerification.totalCount;
      case 'UnresolvedFindings':
        return dash.unresolvedFindings.totalCount;
      case 'InventoryShortages':
        return dash.inventoryShortages.totalCount;
      case 'ActiveSeasons':
        return dash.currentSeasons.totalCount;
      default:
        return null;
    }
  }

  /**
   * Selects an indicator card, invalidating detail and loading page 1 with approved pageSize 20.
   *
   * @param {CanonicalIndicator} indicator - The canonical indicator to select.
   * @param reveal - Whether to focus the list opened from farther down the page.
   */
  onSelectIndicator(indicator: CanonicalIndicator, reveal = false): void {
    this.revealIndicator.set(reveal ? indicator : null);
    if (this.isDrawerOpen()) {
      this.detailDrawer()?.beginClose(false);
    }
    this.isDrawerOpen.set(false);
    this.indicatorData.clearRecordDetail();
    if (this.routed) {
      this.listRoute.update({ Indicator: indicator, PageNumber: null, PageSize: null });
    } else {
      this.indicatorQuery = { indicator, pageNumber: 1, pageSize: 20 };
      void this.indicatorData.loadIndicator(indicator, 1, 20);
    }
  }

  /**
   * Maps canonical indicator to whitelisted safe record type.
   *
   * @param {CanonicalIndicator} indicator - Canonical indicator type.
   * @returns {SafeRecordType} The corresponding safe record type.
   */
  mapIndicatorToRecordType(indicator: CanonicalIndicator): SafeRecordType {
    switch (indicator) {
      case 'TodayWork':
      case 'UpcomingWork':
      case 'OverdueWork':
      case 'PendingVerification':
        return 'CareTask';
      case 'DueCare':
      case 'OverdueCare':
        return 'ExpectedCare';
      case 'UnresolvedFindings':
        return 'Finding';
      case 'InventoryShortages':
        return 'InventoryItem';
      case 'ActiveSeasons':
        return 'CropSeason';
    }
  }

  /**
   * Handles pagination page change event from PrimeNG Paginator.
   *
   * @param {PaginatorState} event - PrimeNG PaginatorState containing first and rows.
   * @returns {void}
   */
  onPageChange(event: PaginatorState): void {
    const first = event.first;
    const rows = event.rows;

    if (
      first == null ||
      rows == null ||
      !Number.isFinite(first) ||
      !Number.isInteger(first) ||
      first < 0 ||
      !Number.isFinite(rows) ||
      !Number.isInteger(rows) ||
      rows <= 0 ||
      rows > 100 ||
      first > 2_147_483_647
    ) {
      return;
    }

    const pageNumber = Math.floor(first / rows) + 1;
    const pageSize = rows;
    const selected = this.selectedIndicator();

    if (selected) {
      if (this.routed) {
        this.listRoute.update({
          PageNumber: pageSize === (this.indicatorQuery?.pageSize ?? 20) ? pageNumber : 1,
          PageSize: pageSize,
        });
      } else {
        this.indicatorQuery = { indicator: selected, pageNumber, pageSize };
        void this.indicatorData.loadIndicator(selected, pageNumber, pageSize);
      }
    }
  }

  /**
   * Opens detail drawer for a selected season item from the season table.
   *
   * @param {CurrentSeasonZoneSummaryDto} season - Selected season item.
   * @returns {void}
   */
  onSelectSeason(season: CurrentSeasonZoneSummaryDto): void {
    this.isDrawerOpen.set(true);
    void this.indicatorData.loadRecordDetail('CropSeason', season.cropSeasonId);
  }

  /**
   * Opens a task from the bounded view of today's work.
   * @param task - A task returned for the current orchard.
   */
  protected onSelectTodayTask(task: OrchardTaskSummaryResponse): void {
    this.isDrawerOpen.set(true);
    void this.indicatorData.loadRecordDetail('CareTask', task.id);
  }

  /**
   * Opens detail drawer for an item clicked in the paginated indicator list.
   *
   * @param {OrchardIndicatorItemDto} item - Selected indicator item.
   * @returns {void}
   */
  onSelectIndicatorItem(item: OrchardIndicatorItemDto): void {
    const selected = this.selectedIndicator();
    if (!selected) {
      return;
    }
    const recordType = this.mapIndicatorToRecordType(selected);
    this.isDrawerOpen.set(true);
    void this.indicatorData.loadRecordDetail(recordType, item.id);
  }

  /**
   * Closes detail drawer and resets detail state in indicator data service.
   *
   * @returns {void}
   */
  onCloseDrawer(): void {
    if (!this.isDrawerOpen()) {
      return;
    }
    this.detailDrawer()?.beginClose(false);
    this.isDrawerOpen.set(false);
    this.indicatorData.clearRecordDetail();
  }

  /** Retries loading the dashboard overview. */
  protected retryOverview(): void {
    if (this.overviewError() && !this.loadingDashboard()) {
      void this.operationalData.getDashboard();
    }
  }

  /** Retries the current indicator query without loading the dashboard overview. */
  protected retryIndicator(): void {
    const selected = this.selectedIndicator();
    if (selected && this.indicatorError() && !this.loadingIndicator()) {
      void this.indicatorData.loadIndicator(
        selected,
        this.indicatorQuery?.pageNumber ?? 1,
        this.indicatorQuery?.pageSize ?? 20,
      );
    }
  }
}
