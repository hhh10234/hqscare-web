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
import { CurrentSeasonZoneSummaryDto } from '@api/models/current-season-zone-summary-dto';
import { OrchardIndicatorItemDto } from '@api/models/orchard-indicator-item-dto';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Paginator, PaginatorState } from 'primeng/paginator';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { AuthService } from '@core/auth/auth.service';
import { OwnerCostBreakdownChart } from '@app/features/monitoring/components/owner-cost-breakdown-chart/owner-cost-breakdown-chart';
import { OwnerIndicatorCard } from '@app/features/monitoring/components/owner-indicator-card/owner-indicator-card';
import { OwnerQualityAlerts } from '@app/features/monitoring/components/owner-quality-alerts/owner-quality-alerts';
import { OwnerRecordDetailDrawer } from '@app/features/monitoring/components/owner-record-detail-drawer/owner-record-detail-drawer';
import { OwnerSeasonTable } from '@app/features/monitoring/components/owner-season-table/owner-season-table';
import { DevSampleBanner } from '@app/features/monitoring/components/dev-sample-banner/dev-sample-banner';
import {
  CanonicalIndicator,
  SafeRecordType,
  ValidatedRecordDetail,
} from '@app/features/monitoring/models/owner-indicator.model';
import {
  SYNTHETIC_OWNER_DASHBOARD,
  SYNTHETIC_OWNER_INDICATOR_PAGE,
  SYNTHETIC_OWNER_RECORD_DETAIL,
} from '@app/features/monitoring/fixtures/monitoring-synthetic-data';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';
import { OwnerIndicatorDataService } from '@app/features/monitoring/services/owner-indicator-data.service';
import { OwnerOperationalDataService } from '@app/features/monitoring/services/owner-operational-data.service';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Smart container page coordinating the UC-083 Owner Operational Monitoring dashboard.
 * Manages overview KPIs, authoritative section cards, indicator pagination,
 * data quality alerts, season metrics, and safe record detail drawer.
 * Seamlessly isolates DEV-ONLY sample mode from live backend APIs.
 */
@Component({
  selector: 'app-owner-dashboard',
  imports: [
    DevSampleBanner,
    OwnerCostBreakdownChart,
    OwnerIndicatorCard,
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerDashboard implements OnInit, OnDestroy {
  readonly operationalData = inject(OwnerOperationalDataService);
  readonly indicatorData = inject(OwnerIndicatorDataService);
  readonly devSampleService = inject(MonitoringDevSampleService);
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);

  private previousSampleMode: boolean | null = null;

  /**
   * Tracks canonical indicator selection in DEV-ONLY sample mode, bound to mode and session epoch.
   */
  readonly sampleSelectedIndicator = linkedSignal<
    readonly [boolean, number],
    CanonicalIndicator | null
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
    ValidatedRecordDetail | null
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
  readonly detailDrawer = viewChild(OwnerRecordDetailDrawer);

  /**
   * Local drawer open state signal.
   */
  readonly isDrawerOpen = signal<boolean>(false);

  /**
   * Effective overview snapshot: returns synthetic preview in sample mode.
   */
  readonly dashboard = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? SYNTHETIC_OWNER_DASHBOARD
      : this.operationalData.data();
  });

  /**
   * Overall loading state for dashboard overview.
   */
  readonly loadingDashboard = computed(() => {
    return this.devSampleService.isSampleModeActive() ? false : this.operationalData.loading();
  });

  /**
   * Operational error state for dashboard overview.
   */
  readonly overviewError = computed(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.operationalData.error();
  });

  /**
   * Distinct flag for exact HTTP 404 Dashboard.OrchardNotFound error.
   */
  readonly isOrchardNotFound = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? false
      : this.operationalData.isOrchardNotFound();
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
      if (selected === 'TodayWork') {
        return SYNTHETIC_OWNER_INDICATOR_PAGE;
      }
      if (selected === 'PendingVerification') {
        return {
          items: [
            {
              id: 'task-verify-01',
              title: 'Xác nhận khối lượng phân bón nhập kho đợt 3',
              status: 'PendingVerification',
              subtitle: 'Khu A - Lô Cổ Thụ',
              date: '2026-11-24T10:00:00Z',
              indicator: 'PendingVerification',
              additionalInfo: 'Mùa Xoài Cát Hòa Lộc 2026',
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
      if (selected === 'UnresolvedFindings') {
        return {
          items: [
            {
              id: 'finding-01',
              title: 'Phát hiện vết bọ trĩ nhẹ trên lá non khu A',
              status: 'Open',
              subtitle: 'Khu A',
              date: '2026-11-23T09:00:00Z',
              indicator: 'UnresolvedFindings',
              additionalInfo: 'Mức độ nhẹ',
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
      if (selected === 'InventoryShortages') {
        return {
          items: [
            {
              id: 'inv-shortage-01',
              title: 'Bao bì trái cây chuyên dụng 15x20cm',
              status: 'Shortage',
              subtitle: 'Vật tư đóng gói',
              date: '2026-11-25T08:00:00Z',
              indicator: 'InventoryShortages',
              additionalInfo: 'Khả dụng: 500 Cái',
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
      if (selected === 'ActiveSeasons') {
        return {
          items: [
            {
              id: 'dev-season-2026-draft',
              title: 'Mùa Xoài Cát Hòa Lộc 2026 (Xuân Hè)',
              status: 'Active',
              subtitle: 'Khu A - Lô Cổ Thụ',
              date: '2026-01-12',
              indicator: 'ActiveSeasons',
              additionalInfo: 'Ra hoa & Đậu trái',
            },
            {
              id: 'dev-season-2026-02',
              title: 'Mùa Xoài Cát Chu 2026',
              status: 'Active',
              subtitle: 'Khu B - Vườn Ghép Mới',
              date: '2026-02-01',
              indicator: 'ActiveSeasons',
              additionalInfo: 'Nuôi trái non',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 2,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };
      }
      return SYNTHETIC_OWNER_INDICATOR_PAGE;
    }
    return this.indicatorData.indicatorPage();
  });

  /**
   * Loading state for indicator pagination query.
   */
  readonly loadingIndicator = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? false
      : this.indicatorData.loadingIndicator();
  });

  /**
   * Error state for indicator pagination query.
   */
  readonly indicatorError = computed(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.indicatorData.indicatorError();
  });

  /**
   * Currently active canonical indicator selection.
   */
  readonly selectedIndicator = computed<CanonicalIndicator | null>(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleSelectedIndicator()
      : this.indicatorData.selectedIndicator();
  });

  /**
   * Validated safe record detail payload.
   */
  readonly recordDetail = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleRecordDetail()
      : this.indicatorData.recordDetail();
  });

  /**
   * Loading state for safe record detail drawer query.
   */
  readonly loadingDetail = computed(() => {
    return this.devSampleService.isSampleModeActive() ? false : this.indicatorData.loadingDetail();
  });

  /**
   * Error state for safe record detail drawer query.
   */
  readonly detailError = computed(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.indicatorData.detailError();
  });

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
    'TodayWork',
    'UpcomingWork',
    'OverdueWork',
    'DueCare',
    'OverdueCare',
    'PendingVerification',
    'UnresolvedFindings',
    'InventoryShortages',
  ];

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
        this.operationalData.clear();
        this.indicatorData.clear();
        this.detailDrawer()?.beginClose(false);
        this.isDrawerOpen.set(false);
        this.sampleSelectedIndicator.set(null);
        this.sampleRecordDetail.set(null);
      } else if (this.previousSampleMode && !isSample) {
        // Exit from SAMPLE mode: reset sample state and reload authoritative operational dashboard
        this.previousSampleMode = isSample;
        this.sampleSelectedIndicator.set(null);
        this.sampleRecordDetail.set(null);
        this.detailDrawer()?.beginClose(false);
        this.isDrawerOpen.set(false);
        void this.operationalData.loadDashboard();
      } else {
        this.previousSampleMode = isSample;
      }
    });
  }

  /**
   * Lifecycle initialization triggering operational dashboard fetch.
   */
  ngOnInit(): void {
    if (!this.devSampleService.isSampleModeActive()) {
      void this.operationalData.loadDashboard();
    }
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
    const locale = this.currentLang() === 'en' ? 'en-US' : 'vi-VN';
    return new Intl.NumberFormat(locale).format(amount);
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
   * @returns {void}
   */
  onSelectIndicator(indicator: CanonicalIndicator): void {
    if (this.isDrawerOpen()) {
      this.detailDrawer()?.beginClose(false);
    }
    this.isDrawerOpen.set(false);
    this.indicatorData.clearRecordDetail();
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleSelectedIndicator.set(indicator);
      this.sampleRecordDetail.set(null);
      return;
    }
    void this.indicatorData.loadIndicator(indicator, 1, 20);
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
      rows <= 0
    ) {
      return;
    }

    const pageNumber = Math.floor(first / rows) + 1;
    const pageSize = rows;
    const selected = this.selectedIndicator();

    if (selected && !this.devSampleService.isSampleModeActive()) {
      void this.indicatorData.loadIndicator(selected, pageNumber, pageSize);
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
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleRecordDetail.set({
        recordType: 'CropSeason',
        recordId: season.cropSeasonId ?? 'dev-season-2026-draft',
        status: season.status ?? 'Active',
        title: `${season.seasonName ?? 'Mùa vụ'} (Mẫu DEV)`,
        cropSeason: {
          id: season.cropSeasonId ?? 'dev-season-2026-draft',
          seasonName: season.seasonName ?? 'Mùa Xoài Cát Hòa Lộc 2026',
          status: season.status ?? 'Active',
          startDate: season.startDate ?? '2026-01-12',
          endDate: season.endDate ?? '2026-06-18',
          zoneId: season.zoneId ?? 'dev-zone-01',
          zoneName: season.zoneName ?? 'Khu A',
        },
      });
      return;
    }
    void this.indicatorData.loadRecordDetail('CropSeason', season.cropSeasonId);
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
    if (this.devSampleService.isSampleModeActive()) {
      if (recordType === 'CareTask') {
        this.sampleRecordDetail.set({
          recordType: 'CareTask',
          recordId: item.id ?? 'care-task-01',
          status: item.status ?? 'InProgress',
          title: `${item.title ?? 'Công việc chăm sóc'} (Mẫu DEV)`,
          careTask: {
            ...SYNTHETIC_OWNER_RECORD_DETAIL.careTask,
            id: item.id ?? 'care-task-01',
            taskName: item.title ?? 'Công việc chăm sóc',
            status: item.status ?? 'InProgress',
            executionDate: item.date ?? '2026-11-25',
          },
        });
      } else if (recordType === 'Finding') {
        this.sampleRecordDetail.set({
          recordType: 'Finding',
          recordId: item.id ?? 'finding-01',
          status: item.status ?? 'Open',
          title: `${item.title ?? 'Phát hiện'} (Mẫu DEV)`,
          finding: {
            id: item.id ?? 'finding-01',
            description: item.title ?? 'Phát hiện vết bọ trĩ nhẹ',
            status: item.status ?? 'Open',
            observationDate: item.date ?? '2026-11-23',
            affectedScope: item.subtitle ?? 'Khu A',
            notes: null,
          },
        });
      } else if (recordType === 'InventoryItem') {
        this.sampleRecordDetail.set({
          recordType: 'InventoryItem',
          recordId: item.id ?? 'inv-shortage-01',
          status: item.status ?? 'Shortage',
          title: `${item.title ?? 'Vật tư tồn kho'} (Mẫu DEV)`,
          inventoryItem: {
            id: item.id ?? 'inv-shortage-01',
            itemName: item.title ?? 'Vật tư đóng gói',
            itemType: 'Packaging',
            onHandQuantity: 500,
            availableQuantity: 500,
            reservedQuantity: 0,
            unitName: 'Cái',
          },
        });
      } else if (recordType === 'CropSeason') {
        this.sampleRecordDetail.set({
          recordType: 'CropSeason',
          recordId: item.id ?? 'dev-season-2026-draft',
          status: item.status ?? 'Active',
          title: `${item.title ?? 'Mùa vụ'} (Mẫu DEV)`,
          cropSeason: {
            id: item.id ?? 'dev-season-2026-draft',
            seasonName: item.title ?? 'Mùa vụ',
            status: item.status ?? 'Active',
            startDate: item.date ?? '2026-01-12',
            endDate: '2026-06-18',
            zoneId: 'dev-zone-01',
            zoneName: 'Khu A',
          },
        });
      } else {
        this.sampleRecordDetail.set({
          recordType: 'ExpectedCare',
          recordId: item.id ?? 'care-01',
          status: item.status ?? 'Pending',
          title: `${item.title ?? 'Kế hoạch chăm sóc'} (Mẫu DEV)`,
          expectedCare: {
            id: item.id ?? 'care-01',
            careType: item.title ?? 'Kế hoạch chăm sóc',
            cropSeasonId: 'dev-season-2026-draft',
            expectedDate: item.date ?? '2026-11-25',
            stageName: item.subtitle ?? 'Ra hoa & Đậu trái',
          },
        });
      }
      return;
    }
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
    void this.operationalData.loadDashboard();
    const selected = this.selectedIndicator();
    if (selected) {
      void this.indicatorData.loadIndicator(selected, 1, 20);
    }
  }
}
