import { CooperativeSupplementaryRequestSummaryResponse } from '@api/models/cooperative-supplementary-request-summary-response';
import { OverviewChart } from '../components/overview-chart/overview-chart';
import {
  OverviewChartModel,
  withOverviewPriorityBars,
} from '../components/overview-chart/overview-chart.model';
import { ProtocolGovernanceSummaryResponse } from '@api/models/protocol-governance-summary-response';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { ActivatedRoute, Router } from '@angular/router';
import { isCooperativeCanonicalIndicator } from '../utils/cooperative-record-detail.util';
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
import { CooperativeCampaignItemDemandSummaryResponse as CooperativeCampaignItemDemandSummaryDto } from '@api/models/cooperative-campaign-item-demand-summary-response';
import { CooperativeContractSummaryResponse as CooperativeContractSummaryDto } from '@api/models/cooperative-contract-summary-response';
import { CooperativeIndicatorItemResponse as CooperativeIndicatorItemDto } from '@api/models/cooperative-indicator-item-response';
import { PublishedSeasonSummaryResponse as PublishedSeasonSummaryDto } from '@api/models/published-season-summary-response';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Paginator, PaginatorState } from 'primeng/paginator';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { AuthService } from '@core/auth/auth.service';
import { CooperativeContractsTable } from '../components/cooperative-contracts-table/cooperative-contracts-table';
import { CooperativeLogisticsTable } from '../components/cooperative-logistics-table/cooperative-logistics-table';
import { CooperativePublishedTable } from '../components/cooperative-published-table/cooperative-published-table';
import { CooperativeRecordDetailDrawer } from '../components/cooperative-record-detail-drawer/cooperative-record-detail-drawer';
import {
  CooperativeCanonicalIndicator,
  CooperativeSafeRecordType,
} from '@core/monitoring/models/cooperative-dashboard.model';
import { CooperativeDashboardService } from '../services/cooperative-dashboard.service';
import { LanguageService } from '@core/i18n/language.service';
import { getMonitoringLocale } from '@core/monitoring/utils/monitoring-locale.util';
import {
  cooperativeStatusKey,
  hasCooperativeNameSubtitle,
} from '../utils/cooperative-presentation.util';

/**
 * Smart container page coordinating the UC-084 Cooperative Coordination Monitoring dashboard.
 * Manages cooperative overview, logistics streams, output contracts, published summaries,
 * paginated indicator queries, and safe record details.
 */
@Component({
  selector: 'app-cooperative-dashboard',
  imports: [
    OverviewChart,
    CooperativeLogisticsTable,
    CooperativeContractsTable,
    CooperativePublishedTable,
    CooperativeRecordDetailDrawer,
    ButtonDirective,
    FormsModule,
    Message,
    Paginator,
    Select,
    Skeleton,
    Tag,
    TranslatePipe,
    RouterLink,
  ],
  providers: [CooperativeDashboardService],
  templateUrl: './cooperative-dashboard.html',
  styleUrl: './cooperative-dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeDashboard implements OnInit, OnDestroy {
  readonly cooperativeService = inject(CooperativeDashboardService);
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly revealIndicator = signal<CooperativeCanonicalIndicator | null>(null);
  private readonly indicatorResults = viewChild<ElementRef<HTMLElement>>('indicatorResults');

  /**
   * Reactive application language signal.
   */
  readonly currentLang = this.languageService.currentLang;

  /**
   * View child handle to detail drawer for controlled idempotent closure.
   */
  readonly detailDrawer = viewChild(CooperativeRecordDetailDrawer);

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

  readonly dashboard = this.cooperativeService.data;
  readonly loadingDashboard = this.cooperativeService.loading;
  readonly overviewError = this.cooperativeService.error;
  readonly indicatorPage = this.cooperativeService.indicatorPage;
  readonly loadingIndicator = this.cooperativeService.loadingIndicator;
  readonly indicatorError = this.cooperativeService.indicatorError;
  readonly selectedIndicator = this.cooperativeService.selectedIndicator;
  readonly recordDetail = this.cooperativeService.recordDetail;
  readonly loadingDetail = this.cooperativeService.loadingDetail;
  readonly detailError = this.cooperativeService.detailError;
  readonly contractProgress = this.cooperativeService.contractProgress;
  readonly loadingContractProgress = this.cooperativeService.loadingContractProgress;
  readonly contractProgressError = this.cooperativeService.contractProgressError;

  /** Retries progress without changing the currently open safe record. */
  onRetryContractProgress(): void {
    void this.cooperativeService.loadContractProgress();
  }

  /**
   * Canonical cooperative indicators displayed in overview cards.
   */
  readonly overviewIndicators: readonly CooperativeCanonicalIndicator[] = [
    'OpenSupplementaryRequests',
    'ActiveCampaigns',
    'ItemDemands',
    'OutputContracts',
    'UnpublishedOrchards',
    'PublishedSummaries',
  ];

  protected readonly complianceRoute = ROUTE_LINKS.cooperativeProtocolCompliance;
  protected readonly previewScopeKey = 'Showing {{shown}} of {{total}}';
  protected readonly statusKey = cooperativeStatusKey;
  protected readonly hasNameSubtitle = hasCooperativeNameSubtitle;

  protected readonly governancePriorities = [
    {
      count: 'activePhiWarningsCount',
      label: 'Active PHI warnings',
      route: ROUTE_LINKS.cooperativeProtocolCompliance,
      icon: 'pi pi-exclamation-triangle',
      color: 'var(--p-red-500)',
    },
    {
      count: 'pendingAdoptionAcknowledgmentsCount',
      label: 'Pending acknowledgments',
      route: ROUTE_LINKS.cooperativeProtocolCompliance,
      icon: 'pi pi-inbox',
      color: 'var(--p-amber-600)',
    },
    {
      count: 'overdueMandatoryCareCount',
      label: 'Overdue mandatory care',
      route: ROUTE_LINKS.cooperativeProtocolCompliance,
      icon: 'pi pi-clock',
      color: 'var(--p-red-500)',
    },
    {
      count: 'pendingProtocolExceptionsCount',
      label: 'Pending exceptions',
      route: ROUTE_LINKS.cooperativeProtocolExceptions,
      icon: 'pi pi-flag',
      color: 'var(--p-amber-600)',
    },
    {
      count: 'upcomingMandatoryCareCount',
      label: 'Upcoming mandatory care',
      route: ROUTE_LINKS.cooperativeProtocolCompliance,
      icon: 'pi pi-calendar',
    },
    {
      count: 'publishedProtocolsCount',
      label: 'Published protocols',
      route: ROUTE_LINKS.cooperativeVarietyLifecycles,
      icon: 'pi pi-book',
    },
  ] satisfies readonly {
    count: keyof ProtocolGovernanceSummaryResponse;
    label: string;
    route: (typeof ROUTE_LINKS)[keyof typeof ROUTE_LINKS];
    icon: string;
    color?: string;
  }[];

  protected readonly governancePriorityRows = computed(() => {
    const governance = this.dashboard()?.protocolGovernance;
    return withOverviewPriorityBars(
      this.governancePriorities.map(({ count: key, ...priority }) => ({
        ...priority,
        key,
        count: governance?.[key] ?? null,
      })),
    );
  });

  protected readonly demandItems = computed(
    () => this.dashboard()?.inputDemandSummary.itemDemands ?? [],
  );

  protected readonly campaignItemOptions = computed(() =>
    this.demandItems().map((item) => ({
      campaignItemId: item.campaignItemId,
      label: `${item.campaignName || this.translatedText('Not available')} · ${item.productName} (${item.unitName})`,
    })),
  );

  protected readonly selectedCampaignItemId = linkedSignal<
    { epoch: number; items: readonly CooperativeCampaignItemDemandSummaryDto[] },
    string
  >({
    source: () => ({ epoch: this.authService.sessionEpoch(), items: this.demandItems() }),
    computation: ({ epoch, items }, previous) =>
      previous?.source.epoch === epoch &&
      items.some((item) => item.campaignItemId === previous.value)
        ? previous.value
        : (items[0]?.campaignItemId ?? ''),
  });

  protected readonly selectedCampaignItem = computed(() =>
    this.demandItems().find((item) => item.campaignItemId === this.selectedCampaignItemId()),
  );

  protected readonly purchaseChart = computed<Exclude<OverviewChartModel, { kind: 'priorityBar' }>>(
    () => {
      const item = this.selectedCampaignItem();
      return {
        kind: 'bar',
        title: this.translatedText('Purchasing progress'),
        unit: item?.unitName || '',
        points: item
          ? [
              {
                label: this.translatedText('Requested'),
                value: item.totalRequestedQuantity ?? null,
              },
              {
                label: this.translatedText('Purchased'),
                value: item.totalPurchasedQuantity ?? null,
              },
              {
                label: this.translatedText('Handed over'),
                value: item.totalHandedOverQuantity ?? null,
              },
            ]
          : [],
      };
    },
  );

  protected readonly publishedChart = computed<
    Exclude<OverviewChartModel, { kind: 'priorityBar' }>
  >(() => ({
    kind: 'bar',
    title: this.translatedText('Published production by season'),
    unit: 'kg',
    points: (this.dashboard()?.publishedSummaries.items ?? []).map((summary) => ({
      label: `${summary.seasonName} · ${summary.orchardName}`,
      value: summary.totalYieldKg ?? null,
    })),
    interactive: true,
  }));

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
   * Resolves an English-text key when the application locale settles.
   * @param key - Source text in the translation catalog.
   * @returns {string} Localized text.
   */
  private translatedText(key: string): string {
    this.languageService.lastSettlement();
    const value: unknown = this.translate.instant(key);
    return typeof value === 'string' ? value : key;
  }

  /**
   * Formats dashboard quantities and counts in the active application locale.
   * @param value - A quantity or count supplied by the dashboard.
   * @returns {string} Localized decimal string.
   */
  protected formatAmount(value: number): string {
    return new Intl.NumberFormat(getMonitoringLocale(this.currentLang())).format(value);
  }

  /**
   * Opens the published record represented by the selected point.
   * @param index - Index in the bounded overview response.
   */
  protected onSelectPublishedPoint(index: number): void {
    const summary = this.dashboard()?.publishedSummaries.items[index];
    if (summary) this.onSelectPublishedSummary(summary);
  }

  /**
   * Resolves natural English translation key for a canonical cooperative indicator.
   *
   * @param {CooperativeCanonicalIndicator} indicator - Canonical indicator type.
   * @returns {string} English translation key.
   */
  getIndicatorTitleKey(indicator: CooperativeCanonicalIndicator): string {
    switch (indicator) {
      case 'ActiveCampaigns':
        return 'Active Campaigns';
      case 'OutputContracts':
        return 'Output Contracts';
      case 'OpenSupplementaryRequests':
        return 'Open Supplementary Requests';
      case 'PublishedSummaries':
        return 'Published Summaries';
      case 'UnpublishedOrchards':
        return 'Unpublished Orchards';
      case 'ItemDemands':
        return 'Item Demands';
    }
  }

  private indicatorQuery: {
    indicator: Parameters<typeof isCooperativeCanonicalIndicator>[0] | null;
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
        const selected = isCooperativeCanonicalIndicator(indicator) ? indicator : null;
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
      if (this.selectedIndicator()) this.cooperativeService.clearIndicator();
      return;
    }
    this.cooperativeService.clearRecordDetail();
    void this.cooperativeService.loadIndicator(query.indicator, query.pageNumber, query.pageSize);
  }

  /**
   * Lifecycle initialization triggering cooperative dashboard fetch.
   */
  ngOnInit(): void {
    void this.cooperativeService.loadDashboard();
  }

  /**
   * Lifecycle teardown clearing active subscriptions and in-flight generations.
   */
  ngOnDestroy(): void {
    this.cooperativeService.clear();
  }

  /**
   * Retrieves authoritative total count for a given canonical cooperative indicator.
   * Uses server section totalCount rather than items.length.
   *
   * @param {CooperativeCanonicalIndicator} indicator - The canonical indicator type.
   * @returns {number | null} Authoritative count or null.
   */
  getIndicatorCount(indicator: CooperativeCanonicalIndicator): number | null {
    const dash = this.dashboard();
    if (!dash) {
      return null;
    }

    switch (indicator) {
      case 'ActiveCampaigns':
        return dash.activeCampaigns.totalCount;
      case 'OutputContracts':
        return dash.outputContracts.totalCount;
      case 'OpenSupplementaryRequests':
        return dash.openSupplementaryRequests.totalCount;
      case 'PublishedSummaries':
        return dash.publishedSummaries.totalCount;
      case 'UnpublishedOrchards':
        return dash.unpublishedOrchards.totalCount;
      case 'ItemDemands':
        return dash.inputDemandSummary.totalItemsCount;
      default:
        return null;
    }
  }

  /**
   * Selects an indicator card, invalidating detail and loading page 1 with approved pageSize 20.
   *
   * @param {CooperativeCanonicalIndicator} indicator - The canonical indicator to select.
   * @param reveal - Whether to focus the list opened from farther down the page.
   */
  onSelectIndicator(indicator: CooperativeCanonicalIndicator, reveal = false): void {
    this.revealIndicator.set(reveal ? indicator : null);
    if (this.isDrawerOpen()) {
      this.detailDrawer()?.beginClose(false);
    }
    this.isDrawerOpen.set(false);
    this.cooperativeService.clearRecordDetail();
    if (this.routed) {
      this.listRoute.update({ Indicator: indicator, PageNumber: null, PageSize: null });
    } else {
      this.indicatorQuery = { indicator, pageNumber: 1, pageSize: 20 };
      void this.cooperativeService.loadIndicator(indicator, 1, 20);
    }
  }

  /**
   * Maps canonical indicator to whitelisted safe record type.
   *
   * @param {CooperativeCanonicalIndicator} indicator - Canonical indicator type.
   * @returns {CooperativeSafeRecordType | null} Corresponding safe record type or null.
   */
  mapIndicatorToRecordType(
    indicator: CooperativeCanonicalIndicator,
  ): CooperativeSafeRecordType | null {
    switch (indicator) {
      case 'ActiveCampaigns':
      case 'ItemDemands':
        return 'InputCampaign';
      case 'OutputContracts':
        return 'OutputContract';
      case 'OpenSupplementaryRequests':
        return 'SupplementaryRequest';
      case 'PublishedSummaries':
        return 'SeasonProductionSummary';
      default:
        return null;
    }
  }

  /**
   * Handles pagination page change event from PrimeNG Paginator.
   *
   * @param {PaginatorState} event - PrimeNG PaginatorState.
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
        void this.cooperativeService.loadIndicator(selected, pageNumber, pageSize);
      }
    }
  }

  /**
   * Opens a supplementary request returned in the bounded dashboard response.
   * @param request - The selected request.
   */
  protected onSelectSupplementaryRequest(
    request: CooperativeSupplementaryRequestSummaryResponse,
  ): void {
    this.isDrawerOpen.set(true);
    void this.cooperativeService.loadRecordDetail('SupplementaryRequest', request.id);
  }

  /**
   * Opens detail drawer for a logistics stream item.
   *
   * @param {CooperativeCampaignItemDemandSummaryDto} item - The demand item.
   * @returns {void}
   */
  onSelectLogisticsItem(item: CooperativeCampaignItemDemandSummaryDto): void {
    const campaignId = item.campaignId;
    if (!campaignId?.trim()) return;
    this.isDrawerOpen.set(true);
    void this.cooperativeService.loadRecordDetail('InputCampaign', campaignId);
  }

  /**
   * Opens detail drawer for an output contract row.
   *
   * @param {CooperativeContractSummaryDto} contract - The contract item.
   * @returns {void}
   */
  onSelectContract(contract: CooperativeContractSummaryDto): void {
    this.isDrawerOpen.set(true);
    void this.cooperativeService.loadRecordDetail('OutputContract', contract.id);
  }

  /**
   * Opens detail drawer for a published summary row.
   *
   * @param {PublishedSeasonSummaryDto} summary - The published summary item.
   * @returns {void}
   */
  onSelectPublishedSummary(summary: PublishedSeasonSummaryDto): void {
    this.isDrawerOpen.set(true);
    void this.cooperativeService.loadRecordDetail('SeasonProductionSummary', summary.summaryId);
  }

  /**
   * Opens detail drawer for an item clicked in the paginated indicator list.
   *
   * @param {CooperativeIndicatorItemDto} item - Selected indicator item.
   * @returns {void}
   */
  onSelectIndicatorItem(item: CooperativeIndicatorItemDto): void {
    const selected = this.selectedIndicator();
    if (!selected) {
      return;
    }
    const recordType = this.mapIndicatorToRecordType(selected);
    if (!recordType) {
      return;
    }
    const recordId = selected === 'ItemDemands' ? item.itemMetrics?.campaignId : item.id;
    if (!recordId?.trim()) return;
    this.isDrawerOpen.set(true);
    void this.cooperativeService.loadRecordDetail(recordType, recordId);
  }

  /**
   * Closes detail drawer and resets detail state in service.
   *
   * @returns {void}
   */
  onCloseDrawer(): void {
    if (!this.isDrawerOpen()) {
      return;
    }
    this.detailDrawer()?.beginClose(false);
    this.isDrawerOpen.set(false);
    this.cooperativeService.clearRecordDetail();
  }

  /** Retries loading the dashboard overview. */
  protected retryOverview(): void {
    if (this.overviewError() && !this.loadingDashboard()) {
      void this.cooperativeService.loadDashboard();
    }
  }

  /** Retries the current indicator query without loading the dashboard overview. */
  protected retryIndicator(): void {
    const selected = this.selectedIndicator();
    if (selected && this.indicatorError() && !this.loadingIndicator()) {
      void this.cooperativeService.loadIndicator(
        selected,
        this.indicatorQuery?.pageNumber ?? 1,
        this.indicatorQuery?.pageSize ?? 20,
      );
    }
  }
}
