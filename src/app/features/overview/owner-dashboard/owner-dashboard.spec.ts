import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CurrentSeasonZoneSummaryResponse as CurrentSeasonZoneSummaryDto } from '@api/models/current-season-zone-summary-response';
import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';
import { PaginatedListOfOrchardIndicatorItemResponse as PaginatedListOfOrchardIndicatorItemDto } from '@api/models/paginated-list-of-orchard-indicator-item-response';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { OverviewChart } from '../components/overview-chart/overview-chart';
import {
  CanonicalIndicator,
  OwnerDetailError,
  OwnerIndicatorError,
  SafeRecordType,
  ValidatedRecordDetail,
} from '@core/monitoring/models/owner-indicator.model';
import { OwnerOperationalError } from '@core/monitoring/models/owner-operational-state.model';
import { OwnerIndicatorDataService } from '../services/owner-indicator-data.service';
import { OwnerOperationalDataService } from '../services/owner-operational-data.service';
import { LanguageService } from '@core/i18n/language.service';
import { OwnerDashboard } from './owner-dashboard';

declare const require: (id: 'fs') => { readFileSync(path: string, encoding: string): string };
declare const process: { cwd(): string };
const shippedVi: Record<string, string> = JSON.parse(
  require('fs').readFileSync(`${process.cwd()}/public/i18n/vi.json`, 'utf8'),
);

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

  /** Track dashboard fetch requests using the current service contract. */
  getDashboard(): Promise<void> {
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
      .overrideComponent(OverviewChart, { set: { template: '', imports: [] } })
      .compileComponents();

    fixture = TestBed.createComponent(OwnerDashboard);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders page-two season metrics beyond the five-row preview and opens the correct season', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', shippedVi);
    translate.use('vi');
    const base = makeMockDashboard().currentSeasons.items[0];
    const seasons = Array.from({ length: 6 }, (_, index) => ({
      ...base,
      cropSeasonId: `season-${index + 1}`,
      seasonName: `English season ${index + 1}`,
    }));
    mockOpService.data.set({
      ...makeMockDashboard(),
      currentSeasons: { totalCount: 6, items: seasons.slice(0, 5) },
    });
    mockIndService.selectedIndicator.set('ActiveSeasons');
    mockIndService.indicatorPage.set({
      items: [
        {
          id: 'season-6',
          title: 'English season 6',
          indicator: 'ActiveSeasons',
          status: 'Active',
          subtitle: null,
          additionalInfo: null,
          date: null,
          seasonMetrics: {
            ...seasons[5],
            totalActualYieldKg: 6789,
            totalRecordedRevenue: 0,
            estimatedOperationalCost: 900,
            estimatedMargin: -900,
          },
        },
      ],
      metadata: {
        pageNumber: 2,
        pageSize: 5,
        totalCount: 6,
        totalPages: 2,
        hasNextPage: false,
        hasPreviousPage: true,
      },
    });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('.data-paged-season-metrics');
    expect(table?.textContent).toContain('English season 6');
    expect(table?.textContent).toContain('6.789');
    expect(table?.textContent).toContain('-900');
    expect(table?.textContent).not.toContain('English season 1');
    const view = table?.querySelector<HTMLButtonElement>('.data-season-view-btn');
    view?.click();
    expect(mockIndService.loadRecordCalls).toContainEqual({
      recordType: 'CropSeason',
      recordId: 'season-6',
    });
    expect(root.querySelector('p-paginator')).toBeTruthy();

    mockIndService.indicatorPage.update((page) =>
      page
        ? {
            ...page,
            items: page.items.map((item) => ({
              ...item,
              seasonMetrics: item.seasonMetrics
                ? {
                    ...item.seasonMetrics,
                    hasUnknownCost: true,
                    estimatedOperationalCost: null,
                    estimatedMargin: null,
                  }
                : null,
            })),
          }
        : page,
    );
    await fixture.whenStable();
    expect(table?.textContent).toContain('Chưa xác định');
    expect(table?.textContent).not.toContain('-900');
  });

  it('retains seasons with missing or mismatched metrics without displaying another season data', async () => {
    mockIndService.selectedIndicator.set('ActiveSeasons');
    mockIndService.indicatorPage.set({
      items: [
        {
          id: 'missing',
          title: 'Missing metrics season',
          indicator: 'ActiveSeasons',
          status: 'Active',
          subtitle: null,
          additionalInfo: null,
          date: null,
        },
        {
          id: 'mismatch',
          title: 'Mismatched metrics season',
          indicator: 'ActiveSeasons',
          status: 'Active',
          subtitle: null,
          additionalInfo: null,
          date: null,
          seasonMetrics: makeMockDashboard().currentSeasons.items[0],
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.data-paged-season-metrics')).toBeNull();
    const rows = root.querySelectorAll('.data-season-metrics-unavailable');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Missing metrics season');
    rows[1].querySelector<HTMLButtonElement>('button')?.click();
    expect(mockIndService.loadRecordCalls).toContainEqual({
      recordType: 'CropSeason',
      recordId: 'mismatch',
    });
  });

  it('renders Vietnamese task and shortage labels while preserving user-entered English names', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', shippedVi);
    translate.use('vi');
    mockIndService.selectedIndicator.set('TodayWork');
    const metadata = {
      pageNumber: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    };
    const item = {
      id: 'task',
      title: 'RoutineCare',
      indicator: 'TodayWork',
      status: 'InProgress',
      subtitle: 'English season name',
      additionalInfo: 'English zone name',
      date: null,
    };
    mockIndService.indicatorPage.set({ items: [item], metadata });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.overview-record')?.textContent).toContain(
      'Công việc chăm sóc định kỳ',
    );
    expect(root.querySelector('.overview-record')?.textContent).not.toContain('InProgress');
    expect(root.querySelector('.overview-record')?.textContent).toContain('English season name');
    mockIndService.selectedIndicator.set('InventoryShortages');
    mockIndService.indicatorPage.set({
      items: [
        {
          ...item,
          title: 'High',
          status: 'ReusableTool',
          subtitle: 'OnHand: 0, Reserved: 2.50',
          additionalInfo: 'Available: -2.50',
        },
      ],
      metadata,
    });
    await fixture.whenStable();
    const text = root.querySelector('.overview-record')?.textContent;
    expect(text).toContain('High');
    expect(text).toContain('Dụng cụ dùng nhiều lần');
    expect(text).toContain('Đang có: 0; đã giữ cho công việc: 2.50; còn có thể dùng: -2.50');
    expect(text).not.toMatch(/OnHand|Reserved|Available|kg/);
    mockIndService.indicatorPage.set({
      items: [
        {
          ...item,
          title: 'English stock',
          status: 'UnknownWire',
          subtitle: 'unexpected English metadata',
        },
      ],
      metadata,
    });
    await fixture.whenStable();
    expect(root.querySelector('.overview-record')?.textContent).toContain(
      'Mở chi tiết để xem số lượng vật tư.',
    );
    expect(root.querySelector('.overview-record')?.textContent).not.toMatch(
      /UnknownWire|unexpected English metadata/,
    );
  });

  it('shows server obligation bounds and occurrence without duplicating linked work', () => {
    mockIndService.selectedIndicator.set('DueCare');
    mockIndService.indicatorPage.set({
      items: [
        {
          id: 'care-window',
          indicator: 'DueCare',
          title: 'Fertilization',
          subtitle: null,
          additionalInfo: null,
          date: '2026-12-21',
          status: 'UnknownWireStatus',
          expectedCare: {
            id: 'care-window',
            careType: 'Fertilization',
            cropSeasonId: 'private-season-id',
            seasonName: 'Durian season',
            stageName: 'Flowering',
            expectedDate: '2026-12-21',
            dueWindowStart: '2026-12-20',
            dueWindowEnd: '2026-12-22',
            occurrenceNumber: 3,
            complianceStatus: 'ExceptionApproved',
            enforcementLevel: 'Mandatory',
            linkedCareTaskId: '11111111-1111-4111-8111-111111111111',
            linkedCareTaskStatus: 'PendingScheduling',
          },
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector('.overview-record');
    expect(row?.textContent).toContain('20/12/2026 – 22/12/2026');
    expect(row?.textContent).toContain('Occurrence number: 3');
    expect(row?.textContent).toContain('Durian season · Flowering');
    expect(row?.textContent).toContain('Care exception approved, not verified');
    expect(row?.textContent).not.toContain('UnknownWireStatus');
    expect(row?.textContent).not.toContain('private-season-id');
    expect(root.querySelectorAll('.overview-record')).toHaveLength(1);
    expect(root.querySelector('.data-indicator-total')?.textContent).toContain('1');
  });

  it('ngOnInit triggers loadDashboard on operational service', () => {
    expect(mockOpService.loadCalled).toBeGreaterThanOrEqual(1);
  });

  it('binds the authoritative total and keeps priorities when there are no active seasons', () => {
    const dashboard = makeMockDashboard();
    dashboard.currentSeasons = { totalCount: 0, items: [] };
    mockOpService.data.set(dashboard);
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const today = root.querySelector('button[data-indicator="TodayWork"]');
    expect(root.querySelectorAll('button[data-indicator]')).toHaveLength(8);
    expect(today?.querySelector('.priority-count')?.textContent?.trim()).toBe('15');
    expect(today?.getAttribute('aria-pressed')).toBe('false');
    const bars = fixture.debugElement
      .queryAll(By.css('button[data-indicator] .priority-bar'))
      .map((chart) => chart.injector.get(OverviewChart).model());
    expect(bars).toHaveLength(8);
    expect(bars).toContainEqual(
      expect.objectContaining({ kind: 'priorityBar', value: 15, maximum: 15 }),
    );
    expect(bars).toContainEqual(
      expect.objectContaining({ kind: 'priorityBar', value: 2, maximum: 15 }),
    );
  });

  it('formats tool purchase spending cleanly: preserves known 0, formats positive values, and shows Undetermined for unknown/null', () => {
    const langService = TestBed.inject(LanguageService);
    langService.currentLang.set('vi');
    fixture.detectChanges();

    // 1. Positive value in Vietnamese locale: '5.000.000'
    const spendingEl = fixture.nativeElement.querySelector('.data-tool-spending');
    expect(spendingEl.textContent.trim()).toBe('5.000.000 VND');

    // Change language to English: formatted as '5,000,000'
    langService.currentLang.set('en');
    fixture.detectChanges();
    expect(spendingEl.textContent.trim()).toBe('5,000,000 VND');

    // 2. Known 0 spending: must NOT fall back to Undetermined, must display '0'
    const zeroSpendingDash = makeMockDashboard();
    zeroSpendingDash.financialKpis.orchardToolPurchaseSpending = 0;
    zeroSpendingDash.financialKpis.hasUnknownToolPurchaseSpending = false;
    mockOpService.data.set(zeroSpendingDash);
    fixture.detectChanges();

    expect(spendingEl.textContent.trim()).toBe('0 VND');
    expect(spendingEl.textContent).not.toContain('Undetermined');

    // In Vietnamese, 0 is also '0'
    langService.currentLang.set('vi');
    fixture.detectChanges();
    expect(spendingEl.textContent.trim()).toBe('0 VND');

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

  it('retries only the failed dashboard region and retains the requested indicator page', async () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    component.onSelectIndicator('TodayWork');
    component.onPageChange({ first: 40, rows: 20 });
    mockOpService.loadCalled = 0;
    mockIndService.loadIndicatorCalls = [];
    mockOpService.error.set({ kind: 'http', status: 500, errorCode: 'Unavailable' });
    mockIndService.indicatorError.set({ kind: 'http', status: 500, errorCode: 'Unavailable' });
    await fixture.whenStable();
    const overview = root.querySelector<HTMLButtonElement>('.data-overview-error button');
    const indicator = root.querySelector<HTMLButtonElement>('.data-indicator-error button');
    expect(overview?.textContent?.trim()).toBe('Retry');
    expect(indicator?.textContent?.trim()).toBe('Retry');
    overview?.click();
    expect(mockOpService.loadCalled).toBe(1);
    expect(mockIndService.loadIndicatorCalls).toEqual([]);
    indicator?.click();
    expect(mockIndService.loadIndicatorCalls).toEqual([
      { indicator: 'TodayWork', pageNumber: 3, pageSize: 20 },
    ]);
    expect(mockOpService.loadCalled).toBe(1);
    mockOpService.error.set(null);
    mockIndService.indicatorError.set(null);
    await fixture.whenStable();
    expect(root.querySelector('.data-overview-error, .data-indicator-error')).toBeNull();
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

  it('preserves backend shortage membership and reusable availability even when consumable subtraction would disagree', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', shippedVi);
    await translate.use('vi');
    mockIndService.selectedIndicator.set('InventoryShortages');
    mockIndService.indicatorPage.set({
      items: [
        {
          id: 'tool-pool',
          indicator: 'InventoryShortages',
          title: 'Reusable sprayer',
          status: 'ReusableTool',
          subtitle: 'OnHand: 10, Reserved: 2',
          additionalInfo: 'Available: 0',
          date: null,
        },
        {
          id: 'material',
          indicator: 'InventoryShortages',
          title: 'Fertilizer',
          status: 'Consumable',
          subtitle: 'OnHand: 5, Reserved: 7',
          additionalInfo: 'Available: -2',
          date: null,
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 17,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const rows = root.querySelectorAll('.overview-record');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Reusable sprayer');
    expect(rows[0]?.textContent).toContain('còn có thể dùng: 0');
    expect(rows[0]?.textContent).not.toContain('còn có thể dùng: 8');
    expect(rows[1]?.textContent).toContain('Fertilizer');
    expect(rows[1]?.textContent).toContain('còn có thể dùng: -2');
    expect(component.getIndicatorCount('InventoryShortages')).toBe(1);
    expect(mockIndService.indicatorPage()?.metadata?.totalCount).toBe(17);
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

  it('shows the three financial values without inferring a missing cost or clamping losses', () => {
    const dashboard = makeMockDashboard();
    dashboard.financialKpis.totalRecordedRevenue = 0;
    dashboard.financialKpis.estimatedOperationalCost = null;
    dashboard.financialKpis.estimatedMargin = -42;
    mockOpService.data.set(dashboard);
    fixture.detectChanges();

    const models = fixture.debugElement
      .queryAll(By.directive(OverviewChart))
      .map((chart) => chart.injector.get(OverviewChart).model())
      .filter((model) => model.kind !== 'priorityBar');
    expect(models.find((model) => model.kind === 'bar')).toMatchObject({
      unit: 'VND',
      points: [
        { value: 0 },
        { value: null },
        { label: 'Comparison estimated income less costs', value: -42 },
      ],
    });
    expect(
      models.find((model) => model.kind === 'donut')?.points.map((point) => point.value),
    ).toEqual([0, 40000000, 20000000]);
  });

  it('suppresses the cost distribution and estimated amounts when attribution is inconsistent', () => {
    const dashboard = makeMockDashboard();
    dashboard.financialKpis.costAttributionStatus = 'InconsistentAttribution';
    mockOpService.data.set(dashboard);
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const models = fixture.debugElement
      .queryAll(By.directive(OverviewChart))
      .map((chart) => chart.injector.get(OverviewChart).model());

    const figureModels = models.filter((model) => model.kind !== 'priorityBar');
    expect(figureModels.map((model) => model.kind)).toEqual(['bar']);
    expect(figureModels[0]?.points.map((point) => point.value)).toEqual([100000000, null, null]);
    expect(root.querySelector('.data-alert-inconsistent-attribution')).toBeTruthy();
    expect(root.querySelector('.data-tool-spending')?.textContent).toContain('VND');
  });

  it('puts readable Vietnamese money facts before optional closed charts without changing zeros, losses or unknown costs', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', shippedVi);
    translate.setTranslation('en', {});
    TestBed.inject(LanguageService).currentLang.set('vi');
    await translate.use('vi');
    const data = makeMockDashboard();
    data.financialKpis.totalRecordedRevenue = 0;
    data.financialKpis.estimatedOperationalCost = null;
    data.financialKpis.estimatedMargin = -42000;
    mockOpService.data.set(data);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const summary = root.querySelector('[data-owner-financial-summary]');
    expect(summary?.querySelectorAll('dd')).toHaveLength(3);
    expect(
      Array.from(summary?.querySelectorAll('dd') ?? [], (element) => element.textContent?.trim()),
    ).toEqual(['0 đồng', 'Chưa xác định', '-42.000 đồng']);
    expect(root.querySelector('[data-owner-priority-help]')?.textContent).toContain(
      'không cộng các số này',
    );
    expect(root.querySelector('[data-owner-estimate-help]')?.textContent).toContain(
      'chưa phải lợi nhuận cuối cùng',
    );
    const details = root.querySelector<HTMLDetailsElement>('[data-owner-financial-chart]');
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')?.textContent).toContain('Xem biểu đồ thu và chi');
    expect(summary?.nextElementSibling).toBe(details);
    expect(root.querySelector<HTMLDetailsElement>('[data-owner-cost-chart]')?.open).toBe(false);
    expect(root.querySelector('[data-owner-cost-summary]')?.textContent).toContain(
      '40.000.000 đồng',
    );
    expect(root.querySelector('.data-tool-spending')?.textContent).toContain('5.000.000 đồng');
    expect(root.querySelectorAll('button[data-indicator]')).toHaveLength(8);
    root.querySelector<HTMLButtonElement>('button[data-indicator="TodayWork"]')?.click();
    await fixture.whenStable();
    expect(mockIndService.loadIndicatorCalls.at(-1)?.indicator).toBe('TodayWork');
    data.financialKpis.costAttributionStatus = 'InconsistentAttribution';
    mockOpService.data.set({ ...data, financialKpis: { ...data.financialKpis } });
    await fixture.whenStable();
    expect(root.querySelector('[data-owner-cost-summary]')).toBeNull();
    expect(
      Array.from(root.querySelectorAll('[data-owner-financial-summary] dd'), (element) =>
        element.textContent?.trim(),
      ),
    ).toEqual(['0 đồng', 'Chưa xác định', 'Chưa xác định']);
    expect(root.querySelector('.data-alert-inconsistent-attribution')).not.toBeNull();
    await translate.use('en');
    await fixture.whenStable();
    expect(root.querySelector('[data-owner-financial-summary]')?.textContent).toContain('0 VND');
    expect(root.querySelector('[data-owner-financial-chart] summary')?.textContent).toContain(
      'View the money chart',
    );
  });

  it('opens today’s preview item through the authorized CareTask detail path', () => {
    const root: HTMLElement = fixture.nativeElement;
    root
      .querySelector<HTMLButtonElement>('[aria-labelledby="owner-today-heading"] .record-row')
      ?.click();

    expect(mockIndService.loadRecordCalls).toEqual([
      { recordType: 'CareTask', recordId: 'task-1' },
    ]);
  });
});
