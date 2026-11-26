import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CurrentSeasonZoneSummaryDto } from '@api/models/current-season-zone-summary-dto';
import { OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-dto';
import { PaginatedListOfOrchardIndicatorItemDto } from '@api/models/paginated-list-of-orchard-indicator-item-dto';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { OwnerIndicatorCard } from '@app/features/monitoring/components/owner-indicator-card/owner-indicator-card';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';
import {
  CanonicalIndicator,
  OwnerDetailError,
  OwnerIndicatorError,
  SafeRecordType,
  ValidatedRecordDetail,
} from '@app/features/monitoring/models/owner-indicator.model';
import { OwnerOperationalError } from '@app/features/monitoring/models/owner-operational-state.model';
import { OwnerIndicatorDataService } from '@app/features/monitoring/services/owner-indicator-data.service';
import { OwnerOperationalDataService } from '@app/features/monitoring/services/owner-operational-data.service';
import { LanguageService } from '@core/i18n/language.service';
import { OwnerDashboard } from './owner-dashboard';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

function makeMockDashboard(): OrchardOperationalDashboardDto {
  const mockSeason: CurrentSeasonZoneSummaryDto = {
    cropSeasonId: 'season-1',
    seasonName: 'Durian Season 2026',
    zoneId: 'zone-1',
    zoneName: 'Zone Alpha',
    currentStageName: 'Flowering',
    startDate: '2026-05-01',
    endDate: '2026-11-30',
    status: 'Active',
    totalRecordedRevenue: 100000000,
    estimatedOperationalCost: 60000000,
    estimatedMargin: 40000000,
    hasUnknownCost: false,
    hasUnrecordedLaborCost: false,
    costAttributionStatus: 'Attributed',
    totalActualYieldKg: 5000,
    totalDirectExpenses: 20000000,
    totalRecordedLaborCost: 40000000,
    totalVerifiedConsumableCost: 0,
    unrecordedLaborTasksCount: 0,
  };

  return {
    orchardId: 'orchard-1',
    orchardName: 'Green Valley Orchard',
    asOfDate: '2026-11-08 10:00',
    todayWork: {
      totalCount: 15,
      items: [
        {
          id: 'task-1',
          taskName: 'Pruning',
          status: 'Scheduled',
          priority: 'High',
          executionDate: '2026-11-08',
          cropSeasonId: 'season-1',
          zoneId: 'zone-1',
          zoneName: 'Zone Alpha',
        },
      ],
    },
    upcomingWork: { totalCount: 4, items: [] },
    overdueWork: { totalCount: 2, items: [] },
    dueCare: { totalCount: 3, items: [] },
    overdueCare: { totalCount: 1, items: [] },
    pendingVerification: { totalCount: 5, items: [] },
    unresolvedFindings: { totalCount: 2, items: [] },
    inventoryShortages: { totalCount: 1, items: [] },
    currentSeasons: { totalCount: 1, items: [mockSeason] },
    activeStages: [],
    financialKpis: {
      hasUnknownCost: false,
      hasUnrecordedLaborCost: false,
      unrecordedLaborTasksCount: 0,
      totalRecordedRevenue: 100000000,
      totalDirectExpenses: 20000000,
      totalRecordedLaborCost: 40000000,
      totalVerifiedConsumableCost: 0,
      estimatedOperationalCost: 60000000,
      estimatedMargin: 40000000,
      orchardToolPurchaseSpending: 5000000,
      hasUnknownToolPurchaseSpending: false,
      costAttributionStatus: 'Attributed',
    },
  };
}

class MockOperationalService {
  readonly data = signal<OrchardOperationalDashboardDto | null>(makeMockDashboard());
  readonly loading = signal<boolean>(false);
  readonly error = signal<OwnerOperationalError | null>(null);
  readonly isOrchardNotFound = signal<boolean>(false);

  loadCalled = 0;
  clearCalled = 0;

  loadDashboard(): Promise<void> {
    this.loadCalled++;
    return Promise.resolve();
  }

  clear(): void {
    this.clearCalled++;
  }
}

class MockIndicatorService {
  readonly indicatorPage = signal<PaginatedListOfOrchardIndicatorItemDto | null>(null);
  readonly loadingIndicator = signal<boolean>(false);
  readonly selectedIndicator = signal<CanonicalIndicator | null>(null);
  readonly recordDetail = signal<ValidatedRecordDetail | null>(null);
  readonly loadingDetail = signal<boolean>(false);
  readonly detailError = signal<OwnerDetailError | null>(null);
  readonly indicatorError = signal<OwnerIndicatorError | null>(null);

  loadIndicatorCalls: { indicator: CanonicalIndicator; pageNumber: number; pageSize: number }[] =
    [];
  loadRecordCalls: { recordType: SafeRecordType; recordId: string }[] = [];
  clearCalled = 0;
  clearDetailCalled = 0;

  loadIndicator(
    indicator: CanonicalIndicator,
    pageNumber: number,
    pageSize: number,
  ): Promise<void> {
    this.selectedIndicator.set(indicator);
    this.loadIndicatorCalls.push({ indicator, pageNumber, pageSize });
    return Promise.resolve();
  }

  loadRecordDetail(recordType: SafeRecordType, recordId: string): Promise<void> {
    this.loadRecordCalls.push({ recordType, recordId });
    return Promise.resolve();
  }

  clear(): void {
    this.clearCalled++;
  }

  clearRecordDetail(): void {
    this.clearDetailCalled++;
    this.recordDetail.set(null);
  }
}

describe('OwnerDashboard', () => {
  let fixture: ComponentFixture<OwnerDashboard>;
  let component: OwnerDashboard;
  let mockOpService: MockOperationalService;
  let mockIndService: MockIndicatorService;

  beforeEach(async () => {
    mockOpService = new MockOperationalService();
    mockIndService = new MockIndicatorService();

    await TestBed.configureTestingModule({
      imports: [OwnerDashboard],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    })
      .overrideComponent(OwnerDashboard, {
        set: {
          providers: [
            { provide: OwnerOperationalDataService, useValue: mockOpService },
            { provide: OwnerIndicatorDataService, useValue: mockIndService },
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(OwnerDashboard);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('ngOnInit triggers loadDashboard on operational service', () => {
    expect(mockOpService.loadCalled).toBeGreaterThanOrEqual(1);
  });

  it('M3: binds authoritative totalCount rather than items.length to indicator card count', () => {
    const cards = fixture.debugElement.queryAll(By.directive(OwnerIndicatorCard));
    expect(cards.length).toBe(8);

    const todayCard = cards.find((c) => c.componentInstance.indicatorType() === 'TodayWork');
    expect(todayCard).toBeTruthy();
    expect(todayCard?.componentInstance.count()).toBe(15);
  });

  it('M7: preserves overview indicator cards even when currentSeasons is empty', () => {
    const emptySeasonsDash = makeMockDashboard();
    emptySeasonsDash.currentSeasons = { totalCount: 0, items: [] };
    mockOpService.data.set(emptySeasonsDash);
    fixture.detectChanges();

    const todayCard = fixture.debugElement.query(
      By.css('app-owner-indicator-card[data-indicator="TodayWork"]'),
    );
    expect(todayCard).toBeTruthy();
    expect(todayCard.componentInstance.count()).toBe(15);
  });

  it('formats tool purchase spending cleanly: preserves known 0, formats positive values, and shows Undetermined for unknown/null', () => {
    const langService = TestBed.inject(LanguageService);
    langService.currentLang.set('vi');
    fixture.detectChanges();

    // 1. Positive value in Vietnamese locale: '5.000.000'
    const spendingEl = fixture.nativeElement.querySelector('.data-tool-spending');
    expect(spendingEl.textContent.trim()).toBe('5.000.000');

    // Change language to English: formatted as '5,000,000'
    langService.currentLang.set('en');
    fixture.detectChanges();
    expect(spendingEl.textContent.trim()).toBe('5,000,000');

    // 2. Known 0 spending: must NOT fall back to Undetermined, must display '0'
    const zeroSpendingDash = makeMockDashboard();
    zeroSpendingDash.financialKpis.orchardToolPurchaseSpending = 0;
    zeroSpendingDash.financialKpis.hasUnknownToolPurchaseSpending = false;
    mockOpService.data.set(zeroSpendingDash);
    fixture.detectChanges();

    expect(spendingEl.textContent.trim()).toBe('0');
    expect(spendingEl.textContent).not.toContain('Undetermined');

    // In Vietnamese, 0 is also '0'
    langService.currentLang.set('vi');
    fixture.detectChanges();
    expect(spendingEl.textContent.trim()).toBe('0');

    // 3. Unknown tool purchase spending: must display Undetermined
    const unknownDash = makeMockDashboard();
    unknownDash.financialKpis.hasUnknownToolPurchaseSpending = true;
    mockOpService.data.set(unknownDash);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.data-tool-spending').textContent).toContain(
      'Undetermined',
    );

    // 4. Null tool purchase spending: must display Undetermined
    const nullDash = makeMockDashboard();
    nullDash.financialKpis.orchardToolPurchaseSpending = null;
    nullDash.financialKpis.hasUnknownToolPurchaseSpending = false;
    mockOpService.data.set(nullDash);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.data-tool-spending').textContent).toContain(
      'Undetermined',
    );
  });

  it('displays authoritative total only on successful response and keeps paginator on empty later page', () => {
    mockIndService.selectedIndicator.set('TodayWork');

    // 1. Loading state: header total must NOT render fallback 0
    mockIndService.loadingIndicator.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.data-indicator-total')).toBeNull();

    // 2. Error state: header total must NOT render fallback 0
    mockIndService.loadingIndicator.set(false);
    mockIndService.indicatorError.set({ kind: 'http', status: 500, errorCode: 'Failed' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.data-indicator-total')).toBeNull();

    // 3. Successful later page with empty items but totalCount > 0
    mockIndService.indicatorError.set(null);
    mockIndService.indicatorPage.set({
      items: [],
      metadata: {
        pageNumber: 3,
        pageSize: 20,
        totalCount: 45,
        totalPages: 3,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
    fixture.detectChanges();

    // Total must be authoritatively 45
    const totalEl = fixture.nativeElement.querySelector('.data-indicator-total');
    expect(totalEl).toBeTruthy();
    expect(totalEl.textContent).toContain('45');

    // Empty message is rendered
    expect(fixture.nativeElement.querySelector('.data-indicator-empty')).toBeTruthy();

    // Paginator is STILL reachable so user can navigate back
    const paginator = fixture.nativeElement.querySelector('p-paginator');
    expect(paginator).toBeTruthy();
  });

  it('renders distinct orchard not found error state without leaking raw error', () => {
    mockOpService.isOrchardNotFound.set(true);
    fixture.detectChanges();

    const errBox = fixture.nativeElement.querySelector('.data-orchard-not-found');
    expect(errBox).toBeTruthy();
    expect(errBox.textContent).toContain(
      'Orchard not found or you do not have permission to view this orchard.',
    );
  });

  it('renders distinct overview error state without leaking raw error', () => {
    mockOpService.error.set({ kind: 'http', status: 500, errorCode: 'Confidential stacktrace' });
    fixture.detectChanges();

    const errBox = fixture.nativeElement.querySelector('.data-overview-error');
    expect(errBox).toBeTruthy();
    expect(errBox.textContent).toContain('Unable to load operational dashboard. Please try again.');
    expect(errBox.textContent).not.toContain('Confidential stacktrace');
  });

  it('selecting an indicator card loads page 1 with approved pageSize 20', () => {
    component.onSelectIndicator('DueCare');
    fixture.detectChanges();

    expect(mockIndService.loadIndicatorCalls).toContainEqual({
      indicator: 'DueCare',
      pageNumber: 1,
      pageSize: 20,
    });
  });

  it('ActiveSeasons entrypoint triggers pagination of ActiveSeasons with pageSize 20', () => {
    const viewAllBtn = fixture.nativeElement.querySelector('.data-view-all-seasons-btn');
    expect(viewAllBtn).toBeTruthy();
    viewAllBtn.click();
    fixture.detectChanges();

    expect(mockIndService.loadIndicatorCalls).toContainEqual({
      indicator: 'ActiveSeasons',
      pageNumber: 1,
      pageSize: 20,
    });
    expect(component.mapIndicatorToRecordType('ActiveSeasons')).toBe('CropSeason');
  });

  it('renders distinct indicatorError state when indicator pagination query fails', () => {
    mockIndService.selectedIndicator.set('TodayWork');
    mockIndService.indicatorError.set({ kind: 'http', status: 500, errorCode: 'Indicator failed' });
    fixture.detectChanges();

    const errBox = fixture.nativeElement.querySelector('.data-indicator-error');
    expect(errBox).toBeTruthy();
    expect(errBox.textContent).toContain('Unable to load indicator items. Please try again.');
    expect(fixture.nativeElement.querySelector('.data-indicator-empty')).toBeFalsy();
  });

  it('selecting a season row from season table opens record detail drawer with CropSeason', () => {
    const season = makeMockDashboard().currentSeasons.items[0];
    component.onSelectSeason(season);
    fixture.detectChanges();

    expect(component.isDrawerOpen()).toBe(true);
    expect(mockIndService.loadRecordCalls).toContainEqual({
      recordType: 'CropSeason',
      recordId: 'season-1',
    });
  });

  it('selecting an item from indicator page opens detail drawer with mapped record type', () => {
    mockIndService.selectedIndicator.set('TodayWork');
    fixture.detectChanges();

    component.onSelectIndicatorItem({
      id: 'task-99',
      title: 'Watering',
      indicator: 'TodayWork',
      status: 'Scheduled',
      subtitle: null,
      date: null,
      additionalInfo: null,
    });
    fixture.detectChanges();

    expect(component.isDrawerOpen()).toBe(true);
    expect(mockIndService.loadRecordCalls).toContainEqual({
      recordType: 'CareTask',
      recordId: 'task-99',
    });
  });

  it('closing drawer sets isDrawerOpen to false and clears detail state', () => {
    component.isDrawerOpen.set(true);
    component.onCloseDrawer();
    expect(component.isDrawerOpen()).toBe(false);
    expect(mockIndService.clearDetailCalled).toBe(1);
  });

  it('paginator page change requests next page with validated bounds', () => {
    mockIndService.selectedIndicator.set('TodayWork');
    fixture.detectChanges();

    component.onPageChange({ first: 40, rows: 20 });
    expect(mockIndService.loadIndicatorCalls).toContainEqual({
      indicator: 'TodayWork',
      pageNumber: 3,
      pageSize: 20,
    });
  });

  it('refresh reloads operational dashboard and active indicator with pageSize 20', () => {
    mockIndService.selectedIndicator.set('TodayWork');
    mockOpService.loadCalled = 0;
    mockIndService.loadIndicatorCalls = [];

    component.refresh();

    expect(mockOpService.loadCalled).toBe(1);
    expect(mockIndService.loadIndicatorCalls).toContainEqual({
      indicator: 'TodayWork',
      pageNumber: 1,
      pageSize: 20,
    });
  });

  it('mapIndicatorToRecordType maps all canonical indicators correctly', () => {
    expect(component.mapIndicatorToRecordType('TodayWork')).toBe('CareTask');
    expect(component.mapIndicatorToRecordType('UpcomingWork')).toBe('CareTask');
    expect(component.mapIndicatorToRecordType('OverdueWork')).toBe('CareTask');
    expect(component.mapIndicatorToRecordType('PendingVerification')).toBe('CareTask');
    expect(component.mapIndicatorToRecordType('DueCare')).toBe('ExpectedCare');
    expect(component.mapIndicatorToRecordType('OverdueCare')).toBe('ExpectedCare');
    expect(component.mapIndicatorToRecordType('UnresolvedFindings')).toBe('Finding');
    expect(component.mapIndicatorToRecordType('InventoryShortages')).toBe('InventoryItem');
    expect(component.mapIndicatorToRecordType('ActiveSeasons')).toBe('CropSeason');
  });

  it('getIndicatorCount extracts counts from dashboard or returns null', () => {
    expect(component.getIndicatorCount('TodayWork')).toBe(15);
    expect(component.getIndicatorCount('UpcomingWork')).toBe(4);
    expect(component.getIndicatorCount('OverdueWork')).toBe(2);
    expect(component.getIndicatorCount('DueCare')).toBe(3);
    expect(component.getIndicatorCount('OverdueCare')).toBe(1);
    expect(component.getIndicatorCount('PendingVerification')).toBe(5);
    expect(component.getIndicatorCount('UnresolvedFindings')).toBe(2);
    expect(component.getIndicatorCount('InventoryShortages')).toBe(1);
    expect(component.getIndicatorCount('ActiveSeasons')).toBe(1);

    mockOpService.data.set(null);
    expect(component.getIndicatorCount('TodayWork')).toBeNull();
  });

  it('onSelectIndicatorItem returns early when selectedIndicator is null', () => {
    mockIndService.selectedIndicator.set(null);
    mockIndService.loadRecordCalls = [];
    component.onSelectIndicatorItem({
      id: 'task-1',
      title: 'Task',
      indicator: 'TodayWork',
      status: 'Scheduled',
      subtitle: null,
      date: null,
      additionalInfo: null,
    });
    expect(mockIndService.loadRecordCalls).toHaveLength(0);
  });

  it('onPageChange ignores invalid pagination events', () => {
    mockIndService.selectedIndicator.set('TodayWork');
    mockIndService.loadIndicatorCalls = [];

    component.onPageChange({ first: undefined, rows: 20 });
    component.onPageChange({ first: 0, rows: undefined });
    component.onPageChange({ first: -1, rows: 20 });
    component.onPageChange({ first: 0, rows: 0 });
    component.onPageChange({ first: 0, rows: -5 });
    component.onPageChange({ first: NaN, rows: 20 });
    component.onPageChange({ first: 0, rows: NaN });

    expect(mockIndService.loadIndicatorCalls).toHaveLength(0);
  });

  it('onSelectIndicator closes existing open drawer before loading new indicator', () => {
    component.isDrawerOpen.set(true);
    component.onSelectIndicator('UpcomingWork');
    expect(component.isDrawerOpen()).toBe(false);
    expect(mockIndService.clearDetailCalled).toBeGreaterThanOrEqual(1);
  });

  it('renders operational cost breakdown chart when dashboard financial KPIs are present', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement;
    const chart = compiled.querySelector('app-owner-cost-breakdown-chart');
    expect(chart).toBeTruthy();
  });

  describe('DEV-ONLY sample mode', () => {
    let devSampleService: MonitoringDevSampleService;

    beforeEach(() => {
      devSampleService = TestBed.inject(MonitoringDevSampleService);
      devSampleService.enableSampleMode();
      fixture.detectChanges();
    });

    afterEach(() => {
      devSampleService.disableSampleMode();
    });

    it('renders synthetic sample data and indicators when sample mode is active', () => {
      expect(component.dashboard()?.orchardName).toBe('Vườn Xoài Đồng Tháp Mười (Mẫu DEV)');
      expect(component.loadingDashboard()).toBe(false);
      expect(component.overviewError()).toBeNull();
      expect(component.isOrchardNotFound()).toBe(false);
    });

    it('handles indicator selection across canonical indicators in sample mode', () => {
      component.onSelectIndicator('PendingVerification');
      expect(component.sampleSelectedIndicator()).toBe('PendingVerification');
      expect(component.indicatorPage()?.items[0].id).toBe('task-verify-01');

      component.onSelectIndicator('UnresolvedFindings');
      expect(component.sampleSelectedIndicator()).toBe('UnresolvedFindings');
      expect(component.indicatorPage()?.items[0].id).toBe('finding-01');

      component.onSelectIndicator('InventoryShortages');
      expect(component.sampleSelectedIndicator()).toBe('InventoryShortages');
      expect(component.indicatorPage()?.items[0].id).toBe('inv-shortage-01');

      component.onSelectIndicator('ActiveSeasons');
      expect(component.sampleSelectedIndicator()).toBe('ActiveSeasons');
      expect(component.indicatorPage()?.items[0].id).toBe('dev-season-2026-draft');

      component.onSelectIndicator('TodayWork');
      expect(component.sampleSelectedIndicator()).toBe('TodayWork');
      expect(component.indicatorPage()?.items.length).toBeGreaterThan(0);
    });

    it('opens drawer with matching ValidatedRecordDetail on item click in sample mode', () => {
      // CareTask
      component.onSelectIndicator('TodayWork');
      component.onSelectIndicatorItem({
        id: 'task-1',
        title: 'Task 1',
        indicator: 'TodayWork',
        status: 'InProgress',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.isDrawerOpen()).toBe(true);
      expect(component.sampleRecordDetail()?.recordType).toBe('CareTask');

      // Finding
      component.onSelectIndicator('UnresolvedFindings');
      component.onSelectIndicatorItem({
        id: 'finding-1',
        title: 'Finding 1',
        indicator: 'UnresolvedFindings',
        status: 'Open',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.sampleRecordDetail()?.recordType).toBe('Finding');

      // InventoryItem
      component.onSelectIndicator('InventoryShortages');
      component.onSelectIndicatorItem({
        id: 'inv-1',
        title: 'Inventory 1',
        indicator: 'InventoryShortages',
        status: 'Shortage',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.sampleRecordDetail()?.recordType).toBe('InventoryItem');

      // CropSeason
      component.onSelectIndicator('ActiveSeasons');
      component.onSelectIndicatorItem({
        id: 'season-1',
        title: 'Season 1',
        indicator: 'ActiveSeasons',
        status: 'Active',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.sampleRecordDetail()?.recordType).toBe('CropSeason');

      // ExpectedCare
      component.onSelectIndicator('DueCare');
      component.onSelectIndicatorItem({
        id: 'care-1',
        title: 'Care 1',
        indicator: 'DueCare',
        status: 'Pending',
        subtitle: null,
        date: null,
        additionalInfo: null,
      });
      expect(component.sampleRecordDetail()?.recordType).toBe('ExpectedCare');
    });

    it('opens CropSeason drawer on season select and clears on drawer close in sample mode', () => {
      const season = makeMockDashboard().currentSeasons.items[0];
      component.onSelectSeason(season);
      expect(component.isDrawerOpen()).toBe(true);
      expect(component.sampleRecordDetail()?.recordType).toBe('CropSeason');

      component.onCloseDrawer();
      expect(component.isDrawerOpen()).toBe(false);
      expect(component.sampleRecordDetail()).toBeNull();
    });

    it('suppresses live calls on refresh and onPageChange in sample mode', () => {
      mockOpService.loadCalled = 0;
      mockIndService.loadIndicatorCalls = [];

      component.refresh();
      expect(mockOpService.loadCalled).toBe(0);

      component.onPageChange({ first: 0, rows: 10 });
      expect(mockIndService.loadIndicatorCalls.length).toBe(0);
    });

    it('handles sample mode exit by reloading live operational dashboard (R1)', () => {
      mockOpService.loadCalled = 0;
      devSampleService.disableSampleMode();
      TestBed.flushEffects();

      expect(mockOpService.loadCalled).toBe(1);
    });

    it('handles sample mode entry by clearing operational and indicator data (R1)', () => {
      devSampleService.disableSampleMode();
      TestBed.flushEffects();
      mockOpService.clearCalled = 0;
      mockIndService.clearCalled = 0;

      devSampleService.enableSampleMode();
      TestBed.flushEffects();

      expect(mockOpService.clearCalled).toBeGreaterThanOrEqual(1);
      expect(mockIndService.clearCalled).toBeGreaterThanOrEqual(1);
    });
  });
});
