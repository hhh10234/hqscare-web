import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  OnDestroy,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { CooperativeCampaignItemDemandSummaryDto } from '@api/models/cooperative-campaign-item-demand-summary-dto';
import { CooperativeContractSummaryDto } from '@api/models/cooperative-contract-summary-dto';
import { CooperativeIndicatorItemDto } from '@api/models/cooperative-indicator-item-dto';
import { PublishedSeasonSummaryDto } from '@api/models/published-season-summary-dto';
import { RouterLink } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Paginator, PaginatorState } from 'primeng/paginator';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { AuthService } from '@core/auth/auth.service';
import { CooperativeContractsTable } from '@app/features/monitoring/components/cooperative-contracts-table/cooperative-contracts-table';
import { CooperativeIndicatorCard } from '@app/features/monitoring/components/cooperative-indicator-card/cooperative-indicator-card';
import { CooperativeLogisticsTable } from '@app/features/monitoring/components/cooperative-logistics-table/cooperative-logistics-table';
import { CooperativePublishedTable } from '@app/features/monitoring/components/cooperative-published-table/cooperative-published-table';
import { CooperativeRecordDetailDrawer } from '@app/features/monitoring/components/cooperative-record-detail-drawer/cooperative-record-detail-drawer';
import { DevSampleBanner } from '@app/features/monitoring/components/dev-sample-banner/dev-sample-banner';
import {
  SYNTHETIC_COOPERATIVE_INDICATOR_PAGE,
  SYNTHETIC_COOPERATIVE_OVERVIEW,
} from '@app/features/monitoring/fixtures/monitoring-synthetic-data';
import {
  CooperativeCanonicalIndicator,
  CooperativeSafeRecordType,
  ValidatedCooperativeRecordDetail,
} from '@app/features/monitoring/models/cooperative-dashboard.model';
import { CooperativeDashboardService } from '@app/features/monitoring/services/cooperative-dashboard.service';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Smart container page coordinating the UC-084 Cooperative Coordination Monitoring dashboard.
 * Manages cooperative overview, logistics streams, output contracts, published summaries,
 * paginated indicator queries, and safe record details.
 * Seamlessly isolates DEV-ONLY sample mode from live backend APIs.
 */
@Component({
  selector: 'app-cooperative-dashboard',
  imports: [
    DevSampleBanner,
    CooperativeIndicatorCard,
    CooperativeLogisticsTable,
    CooperativeContractsTable,
    CooperativePublishedTable,
    CooperativeRecordDetailDrawer,
    ButtonDirective,
    Message,
    Paginator,
    Skeleton,
    Tag,
    TranslatePipe,
    RouterLink,
  ],
  providers: [CooperativeDashboardService],
  templateUrl: './cooperative-dashboard.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeDashboard implements OnInit, OnDestroy {
  readonly cooperativeService = inject(CooperativeDashboardService);
  readonly devSampleService = inject(MonitoringDevSampleService);
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);

  private previousSampleMode: boolean | null = null;

  /**
   * Tracks canonical indicator selection in DEV-ONLY sample mode, bound to mode and session epoch.
   */
  readonly sampleSelectedIndicator = linkedSignal<
    readonly [boolean, number],
    CooperativeCanonicalIndicator | null
  >({
    source: () =>
      [this.devSampleService.isSampleModeActive(), this.authService.sessionEpoch()] as const,
    computation: () => null,
  });

  /**
   * Tracks safe record detail in DEV-ONLY sample mode, bound to mode and session epoch.
   */
  readonly sampleRecordDetail = linkedSignal<
    readonly [boolean, number],
    ValidatedCooperativeRecordDetail | null
  >({
    source: () =>
      [this.devSampleService.isSampleModeActive(), this.authService.sessionEpoch()] as const,
    computation: () => null,
  });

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
  readonly isDrawerOpen = signal<boolean>(false);

  protected readonly registry = ROUTES_REGISTRY;

  protected readonly governanceRoutes = [
    ROUTES_REGISTRY.cooperativeVarietyLifecycles,
    ROUTES_REGISTRY.cooperativeProtocolExceptions,
    ROUTES_REGISTRY.cooperativeProtocolCompliance,
  ];

  /** Effective overview snapshot from service or synthetic sample. */
  readonly dashboard = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? SYNTHETIC_COOPERATIVE_OVERVIEW
      : this.cooperativeService.data();
  });

  /**
   * Overall loading state for dashboard overview.
   */
  readonly loadingDashboard = computed(() => {
    return this.devSampleService.isSampleModeActive() ? false : this.cooperativeService.loading();
  });

  /**
   * Error state for dashboard overview.
   */
  readonly overviewError = computed(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.cooperativeService.error();
  });

  /**
   * Paginated list items of currently selected indicator.
   */
  readonly indicatorPage = computed(() => {
    if (this.devSampleService.isSampleModeActive()) {
      const selected = this.sampleSelectedIndicator();
      if (!selected) {
        return null;
      }
      if (selected === 'ActiveCampaigns') {
        return SYNTHETIC_COOPERATIVE_INDICATOR_PAGE;
      }
      if (selected === 'OutputContracts') {
        return {
          items: [
            {
              id: 'contract-01',
              title: 'HD-XK-2026-08',
              subtitle: 'Công ty TNHH Nông sản Quốc tế VinaExport',
              date: '2026-08-15',
              status: 'InExecution',
              indicator: 'OutputContracts',
              additionalInfo: '65.000 / 100.000 kg',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };
      }
      if (selected === 'OpenSupplementaryRequests') {
        return {
          items: [
            {
              id: 'supp-req-01',
              title: 'Yêu cầu bổ sung 5.000 kg Xoài Cát Chu',
              subtitle: 'Hợp đồng HD-XK-2026-08',
              date: '2026-11-20',
              status: 'Pending',
              indicator: 'OpenSupplementaryRequests',
              additionalInfo: 'Đang chờ phân bổ vườn',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };
      }
      if (selected === 'PublishedSummaries') {
        return {
          items: [
            {
              id: 'summary-01',
              title: 'Mùa Xoài Cát Hòa Lộc 2025 (Chính vụ)',
              subtitle: 'Vườn Xoài Đồng Tháp Mười',
              date: '2025-11-20',
              status: 'Published',
              indicator: 'PublishedSummaries',
              additionalInfo: '34.500 kg',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };
      }
      return SYNTHETIC_COOPERATIVE_INDICATOR_PAGE;
    }
    return this.cooperativeService.indicatorPage();
  });

  /**
   * Loading state for indicator pagination query.
   */
  readonly loadingIndicator = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? false
      : this.cooperativeService.loadingIndicator();
  });

  /**
   * Error state for indicator pagination query.
   */
  readonly indicatorError = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? null
      : this.cooperativeService.indicatorError();
  });

  /**
   * Currently active canonical indicator selection.
   */
  readonly selectedIndicator = computed<CooperativeCanonicalIndicator | null>(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleSelectedIndicator()
      : this.cooperativeService.selectedIndicator();
  });

  /**
   * Validated safe record detail payload.
   */
  readonly recordDetail = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleRecordDetail()
      : this.cooperativeService.recordDetail();
  });

  /**
   * Loading state for safe record detail drawer query.
   */
  readonly loadingDetail = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? false
      : this.cooperativeService.loadingDetail();
  });

  /**
   * Error state for safe record detail drawer query.
   */
  readonly detailError = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? null
      : this.cooperativeService.detailError();
  });

  /**
   * Canonical cooperative indicators displayed in overview cards.
   */
  readonly overviewIndicators: readonly CooperativeCanonicalIndicator[] = [
    'ActiveCampaigns',
    'OutputContracts',
    'OpenSupplementaryRequests',
    'PublishedSummaries',
    'UnpublishedOrchards',
    'ItemDemands',
  ];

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

  constructor() {
    // Watch sample mode transitions to invalidate live requests upon entry and reload live context upon exit (R1)
    effect(() => {
      const isSample = this.devSampleService.isSampleModeActive();
      if (this.previousSampleMode === null) {
        this.previousSampleMode = isSample;
        return;
      }
      if (!this.previousSampleMode && isSample) {
        // Entry into SAMPLE mode: invalidate pending requests, close drawer, clear live transient state
        this.previousSampleMode = isSample;
        this.cooperativeService.clear();
        this.detailDrawer()?.beginClose(false);
        this.isDrawerOpen.set(false);
        this.sampleSelectedIndicator.set(null);
        this.sampleRecordDetail.set(null);
      } else if (this.previousSampleMode && !isSample) {
        // Exit from SAMPLE mode: reset sample state and reload authoritative cooperative dashboard
        this.previousSampleMode = isSample;
        this.sampleSelectedIndicator.set(null);
        this.sampleRecordDetail.set(null);
        this.detailDrawer()?.beginClose(false);
        this.isDrawerOpen.set(false);
        void this.cooperativeService.loadDashboard();
      } else {
        this.previousSampleMode = isSample;
      }
    });
  }

  /**
   * Lifecycle initialization triggering cooperative dashboard fetch.
   */
  ngOnInit(): void {
    if (!this.devSampleService.isSampleModeActive()) {
      void this.cooperativeService.loadDashboard();
    }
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
   * @returns {void}
   */
  onSelectIndicator(indicator: CooperativeCanonicalIndicator): void {
    if (this.isDrawerOpen()) {
      this.detailDrawer()?.beginClose(false);
    }
    this.isDrawerOpen.set(false);
    this.cooperativeService.clearRecordDetail();
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleSelectedIndicator.set(indicator);
      this.sampleRecordDetail.set(null);
      return;
    }
    void this.cooperativeService.loadIndicator(indicator, 1, 20);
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
      rows <= 0
    ) {
      return;
    }

    const pageNumber = Math.floor(first / rows) + 1;
    const pageSize = rows;
    const selected = this.selectedIndicator();

    if (selected && !this.devSampleService.isSampleModeActive()) {
      void this.cooperativeService.loadIndicator(selected, pageNumber, pageSize);
    }
  }

  /**
   * Opens detail drawer for a logistics stream item.
   *
   * @param {CooperativeCampaignItemDemandSummaryDto} item - The demand item.
   * @returns {void}
   */
  onSelectLogisticsItem(item: CooperativeCampaignItemDemandSummaryDto): void {
    const campaignId = item.campaignId ?? item.campaignItemId;
    this.isDrawerOpen.set(true);
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleRecordDetail.set({
        recordType: 'InputCampaign',
        recordId: campaignId ?? 'camp-01',
        status: 'Active',
        title: `${item.campaignName ?? 'Chiến dịch thu mua'} (Mẫu DEV)`,
        inputCampaign: {
          id: campaignId ?? 'camp-01',
          campaignName: item.campaignName ?? 'Chiến dịch cung ứng vật tư',
          status: 'Active',
          startDate: '2026-10-01',
          endDate: '2026-12-31',
          itemsCount: 1,
          items: [],
        },
      });
      return;
    }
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
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleRecordDetail.set({
        recordType: 'OutputContract',
        recordId: contract.id ?? 'contract-01',
        status: contract.status ?? 'InExecution',
        title: `${contract.contractNumber ?? 'Hợp đồng xuất khẩu'} (Mẫu DEV)`,
        outputContract: {
          id: contract.id ?? 'contract-01',
          contractCode: contract.contractNumber ?? 'HD-XK-2026-08',
          deliveryDeadline: contract.contractDate ?? '2026-08-15',
          totalQuantity: contract.totalContractedQuantity ?? 100000,
          acceptedQuantity: contract.totalAcceptedQuantity ?? 65000,
          status: contract.status ?? 'InExecution',
        },
      });
      return;
    }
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
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleRecordDetail.set({
        recordType: 'SeasonProductionSummary',
        recordId: summary.summaryId ?? 'summary-01',
        status: 'Published',
        title: `${summary.seasonName ?? 'Tổng kết mùa vụ'} (Mẫu DEV)`,
        seasonProductionSummary: {
          id: summary.summaryId ?? 'summary-01',
          cropSeasonId: summary.cropSeasonId ?? 'dev-season-2025-published',
          seasonName: summary.seasonName ?? 'Mùa Xoài Cát Hòa Lộc 2025 (Chính vụ)',
          totalYieldKg: summary.totalYieldKg ?? 34500,
          publishedAt: summary.publishedAt ?? '2025-11-20T08:30:00Z',
          grades: [],
        },
      });
      return;
    }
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
    this.isDrawerOpen.set(true);
    if (this.devSampleService.isSampleModeActive()) {
      if (recordType === 'InputCampaign') {
        this.sampleRecordDetail.set({
          recordType: 'InputCampaign',
          recordId: item.id ?? 'camp-01',
          status: item.status ?? 'Active',
          title: `${item.title ?? 'Chiến dịch'} (Mẫu DEV)`,
          inputCampaign: {
            id: item.id ?? 'camp-01',
            campaignName: item.title ?? 'Chiến dịch thu mua',
            status: item.status ?? 'Active',
            startDate: item.date ?? '2026-10-01',
            endDate: '2026-12-31',
            itemsCount: 2,
            items: [],
          },
        });
      } else if (recordType === 'OutputContract') {
        this.sampleRecordDetail.set({
          recordType: 'OutputContract',
          recordId: item.id ?? 'contract-01',
          status: item.status ?? 'InExecution',
          title: `${item.title ?? 'Hợp đồng xuất khẩu'} (Mẫu DEV)`,
          outputContract: {
            id: item.id ?? 'contract-01',
            contractCode: item.title ?? 'HD-XK-2026-08',
            deliveryDeadline: item.date ?? '2026-08-15',
            status: item.status ?? 'InExecution',
            totalQuantity: 100000,
            acceptedQuantity: 65000,
          },
        });
      } else if (recordType === 'SupplementaryRequest') {
        this.sampleRecordDetail.set({
          recordType: 'SupplementaryRequest',
          recordId: item.id ?? 'supp-req-01',
          status: item.status ?? 'Pending',
          title: `${item.title ?? 'Yêu cầu bổ sung vật tư'} (Mẫu DEV)`,
          supplementaryRequest: {
            id: item.id ?? 'supp-req-01',
            requestCode: item.title ?? 'YEU-CAU-01',
            memberOrchardId: 'orchard-01',
            reason: item.subtitle ?? 'Bổ sung vật tư',
            additionalQuantity: 5000,
            status: item.status ?? 'Pending',
          },
        });
      } else if (recordType === 'SeasonProductionSummary') {
        this.sampleRecordDetail.set({
          recordType: 'SeasonProductionSummary',
          recordId: item.id ?? 'summary-01',
          status: 'Published',
          title: `${item.title ?? 'Tổng kết mùa vụ'} (Mẫu DEV)`,
          seasonProductionSummary: {
            id: item.id ?? 'summary-01',
            cropSeasonId: 'dev-season-2025-published',
            seasonName: item.title ?? 'Mùa vụ xuất khẩu',
            totalYieldKg: 34500,
            publishedAt: '2025-11-20T08:30:00Z',
            grades: [],
          },
        });
      }
      return;
    }
    void this.cooperativeService.loadRecordDetail(recordType, item.id);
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
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleRecordDetail.set(null);
    }
  }

  /**
   * Refreshes dashboard overview and currently open indicator page.
   *
   * @returns {void}
   */
  refresh(): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    void this.cooperativeService.loadDashboard();
    const selected = this.selectedIndicator();
    if (selected) {
      void this.cooperativeService.loadIndicator(selected, 1, 20);
    }
  }
}
