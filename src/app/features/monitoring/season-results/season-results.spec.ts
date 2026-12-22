import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { computed, Signal, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Message } from 'primeng/message';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CropSeasonProductionResultsResponse as CropSeasonProductionResultsDto } from '@api/models/crop-season-production-results-response';
import { LanguageService } from '@core/i18n/language.service';
import { AppLang } from '@core/i18n/models/language.model';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { CropSeasonOption } from '@core/harvests/models/harvest-record.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { ParsedSeasonResultsError } from './models/season-results.model';
import { SeasonResultsService } from './services/season-results.service';
import { SeasonResults } from './season-results';

registerLocaleData(localeVi, 'vi');

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}
interface PathModule {
  resolve: (...paths: string[]) => string;
}
interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}
declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');
const viContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/vi.json'), 'utf-8');
const viCatalog: Record<string, string> = JSON.parse(viContent);

const NEW_KEYS = [
  'Season Results',
  'Season Results — {{name}}',
  'View the yield, revenue and estimated cost of a crop season; figures stay provisional until the season is closed.',
  'Choose a crop season of the orchard to view its results. A season in progress gives provisional results.',
  'Choose a crop season to view its results.',
  'Results include yield, revenue, estimated cost and tool purchase spending.',
  'Create a crop season for a zone before viewing results.',
  'Starts {{date}}',
  'Ends {{date}}',
  'Provisional results; they will be final when the crop season is closed.',
  'As of {{date}}.',
  'No harvest has been recorded for this crop season.',
  'Yield',
  'Total yield',
  'Number of harvests',
  '{{quantity}} kg',
  'Harvest grade',
  'Quantity (kg)',
  'Share of total',
  'No yield by grade yet.',
  'Estimated discarded',
  'Ungraded',
  'Crop season not found. It may have been deleted or does not belong to your orchard.',
  'Could not load the season results.',
  'some materials have no cost basis',
  'some costs are linked to conflicting crop seasons',
  'cost data is incomplete',
  'Financials',
  'Recorded revenue',
  '{{count}} transactions',
  'Verified materials',
  'Estimated margin (operational estimate)',
  'An operational estimate, not accounting profit.',
  'Not enough cost data:',
  'View cost summary',
  '{{count}} tasks have no recorded labor cost; the cost shown does not include them yet.',
  'Orchard tool purchases in the period {{from}}–{{to}}',
  'Counted for the whole orchard, shown separately, not added to the operational cost or the estimated margin.',
  '{{count}} purchases',
  'No purchase in the period',
  'Some purchases have no amount.',
  'Compare crop seasons',
  'Publish to cooperative',
] as const;

/**
 * Creates a CropSeasonOption test fixture with default values and optional overrides.
 * @param overrides - Partial fields to override.
 * @returns {CropSeasonOption} Constructed CropSeasonOption object.
 */
function makeCropSeasonOption(overrides: Partial<CropSeasonOption> = {}): CropSeasonOption {
  return {
    id: 's-01',
    label: 'Vụ Bưởi 2026 · Khu A · Bưởi Da Xanh',
    seasonName: 'Vụ Bưởi 2026',
    status: 'Active',
    startDate: '2026-03-01',
    ...overrides,
  };
}

/**
 * Creates a full CropSeasonProductionResultsDto test fixture with default values and optional overrides.
 * @param overrides - Partial fields to override.
 * @returns {CropSeasonProductionResultsDto} Constructed CropSeasonProductionResultsDto object.
 */
function makeResults(
  overrides: Partial<CropSeasonProductionResultsDto> = {},
): CropSeasonProductionResultsDto {
  return {
    cropSeasonId: 's-01',
    seasonName: 'Vụ Bưởi 2026',
    zoneId: 'z-01',
    zoneName: 'Khu A',
    varietyId: 'var-01',
    varietyName: 'Bưởi Da Xanh',
    status: 'Active',
    startDate: '2026-03-01',
    endDate: null,
    asOfDate: '2026-11-27',
    isProvisional: true,
    hasHarvest: true,
    yield: {
      harvestRecordCount: 6,
      totalYieldKg: 12450.5,
      gradedQuantityKg: 11250.5,
      estimatedDiscardedQuantityKg: 700,
      ungradedQuantityKg: 500,
      grades: [
        {
          harvestGradeId: 'g-01',
          gradeName: 'Loại 1',
          gradeOrder: 1,
          gradeStatus: 'Active',
          quantityKg: 6200,
          percentageOfTotalYield: 49.8,
        },
        {
          harvestGradeId: 'g-02',
          gradeName: 'Loại 2',
          gradeOrder: 2,
          gradeStatus: 'Retired',
          quantityKg: 3800,
          percentageOfTotalYield: 30.52,
        },
        {
          harvestGradeId: 'g-03',
          gradeName: 'Loại 3',
          gradeOrder: 3,
          gradeStatus: 'Active',
          quantityKg: 1250.5,
          percentageOfTotalYield: 10.04,
        },
      ],
    },
    financials: {
      recordedRevenue: 150000000,
      revenueTransactionCount: 5,
      verifiedConsumableCost: 40000000,
      hasUnknownConsumableCost: false,
      recordedLaborCost: 25000000,
      unrecordedLaborTaskCount: 0,
      hasUnrecordedLaborCost: false,
      directExpenses: 5000000,
      hasInconsistentCostAttribution: false,
      estimatedOperationalCost: 70000000,
      estimatedMargin: 80000000,
    },
    toolPurchaseSpending: {
      periodFrom: '2026-03-01',
      periodTo: '2026-11-27',
      purchaseCount: 2,
      amount: 15000000,
      hasUnknownAmount: false,
    },
    ...overrides,
  };
}

describe('SeasonResults', () => {
  let fixture: ComponentFixture<SeasonResults>;
  let component: SeasonResults;
  let translate: TranslateService;

  let mockCurrentLang: WritableSignal<AppLang>;

  let mockOrchardState: WritableSignal<InventoryOrchardState>;
  let mockOrchardName: WritableSignal<string>;
  let mockSeasons: WritableSignal<CropSeasonOption[]>;
  let mockSeasonsLoading: WritableSignal<boolean>;
  let mockSeasonsLoaded: WritableSignal<boolean>;
  let mockSeasonsError: WritableSignal<ParsedSeasonResultsError | null>;
  let mockSeasonsTruncated: WritableSignal<boolean>;
  let mockSelectedSeasonId: WritableSignal<string | null>;
  let mockResults: WritableSignal<CropSeasonProductionResultsDto | null>;
  let mockResultsLoading: WritableSignal<boolean>;
  let mockResultsError: WritableSignal<ParsedSeasonResultsError | null>;
  let mockNotice: WritableSignal<ParsedSeasonResultsError | null>;

  let fakeService: {
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: Signal<string>;
    seasons: WritableSignal<CropSeasonOption[]>;
    seasonsLoading: WritableSignal<boolean>;
    seasonsLoaded: WritableSignal<boolean>;
    seasonsError: WritableSignal<ParsedSeasonResultsError | null>;
    seasonsTruncated: WritableSignal<boolean>;
    selectedSeasonId: WritableSignal<string | null>;
    selectedSeason: Signal<CropSeasonOption | null>;
    results: WritableSignal<CropSeasonProductionResultsDto | null>;
    resultsLoading: WritableSignal<boolean>;
    resultsError: WritableSignal<ParsedSeasonResultsError | null>;
    notice: WritableSignal<ParsedSeasonResultsError | null>;
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    loadSeasons: ReturnType<typeof vi.fn>;
    selectSeason: ReturnType<typeof vi.fn>;
    reloadResults: ReturnType<typeof vi.fn>;
    clearNotice: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockCurrentLang = signal<AppLang>('vi');

    mockOrchardState = signal<InventoryOrchardState>('ready');
    mockOrchardName = signal<string>('Vườn Thử Nghiệm');
    mockSeasons = signal<CropSeasonOption[]>([makeCropSeasonOption()]);
    mockSeasonsLoading = signal<boolean>(false);
    mockSeasonsLoaded = signal<boolean>(true);
    mockSeasonsError = signal<ParsedSeasonResultsError | null>(null);
    mockSeasonsTruncated = signal<boolean>(false);
    mockSelectedSeasonId = signal<string | null>('s-01');
    mockResults = signal<CropSeasonProductionResultsDto | null>(makeResults());
    mockResultsLoading = signal<boolean>(false);
    mockResultsError = signal<ParsedSeasonResultsError | null>(null);
    mockNotice = signal<ParsedSeasonResultsError | null>(null);

    fakeService = {
      orchardState: mockOrchardState,
      orchardName: computed(() => mockOrchardName()),
      seasons: mockSeasons,
      seasonsLoading: mockSeasonsLoading,
      seasonsLoaded: mockSeasonsLoaded,
      seasonsError: mockSeasonsError,
      seasonsTruncated: mockSeasonsTruncated,
      selectedSeasonId: mockSelectedSeasonId,
      selectedSeason: computed(
        () => mockSeasons().find((s) => s.id === mockSelectedSeasonId()) ?? null,
      ),
      results: mockResults,
      resultsLoading: mockResultsLoading,
      resultsError: mockResultsError,
      notice: mockNotice,
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      loadSeasons: vi.fn().mockResolvedValue(undefined),
      selectSeason: vi.fn().mockImplementation((id: string | null) => {
        mockSelectedSeasonId.set(id);
        return Promise.resolve();
      }),
      reloadResults: vi.fn().mockResolvedValue(undefined),
      clearNotice: vi.fn().mockImplementation(() => {
        mockNotice.set(null);
      }),
    };

    await TestBed.configureTestingModule({
      imports: [SeasonResults],
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: LanguageService, useValue: { currentLang: mockCurrentLang } },
        { provide: SeasonResultsService, useValue: fakeService },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(SeasonResults);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('calls init on start and does not select a season automatically', () => {
    expect(fakeService.init).toHaveBeenCalledTimes(1);
    expect(fakeService.selectSeason).not.toHaveBeenCalled();
  });

  it('loads the chosen season immediately from the shared filter', () => {
    const filterPanel = fixture.debugElement.query(By.directive(AppFilterComponent));
    const selectDe = filterPanel.query(By.css('p-select'));
    expect(selectDe).toBeTruthy();
    selectDe.triggerEventHandler('ngModelChange', '22222222-2222-4222-8222-222222222222');
    expect(fakeService.selectSeason).toHaveBeenCalledExactlyOnceWith(
      '22222222-2222-4222-8222-222222222222',
    );
  });

  it('renders each orchard and season list state', () => {
    // 1. loading
    mockOrchardState.set('loading');
    fixture.detectChanges();
    expect(component['viewState']()).toBe('loading');

    // 2. noOrchard
    mockOrchardState.set('noOrchard');
    fixture.detectChanges();
    expect(component['viewState']()).toBe('noOrchard');
    expect(fixture.nativeElement.textContent).toContain('Chưa được gán vườn');

    // 3. orchardNotFound
    mockOrchardState.set('orchardNotFound');
    fixture.detectChanges();
    expect(component['viewState']()).toBe('orchardNotFound');
    expect(fixture.nativeElement.textContent).toContain('Không tìm thấy vườn');

    // 4. orchardError + retryContext
    mockOrchardState.set('error');
    fixture.detectChanges();
    expect(component['viewState']()).toBe('orchardError');
    expect(fixture.nativeElement.textContent).toContain('Không tải được thông tin vườn');
    fixture.debugElement.query(By.css('p-button')).triggerEventHandler('onClick');
    expect(fakeService.retryContext).toHaveBeenCalledTimes(1);

    // 5. seasonsError + traceId + loadSeasons
    mockOrchardState.set('ready');
    mockSeasonsError.set({
      kind: 'network',
      status: 0,
      message: "Couldn't load the crop season list",
      traceId: 'trace-101',
    });
    fixture.detectChanges();
    expect(component['viewState']()).toBe('seasonsError');
    expect(fixture.nativeElement.textContent).toContain('Không tải được danh sách mùa vụ');
    expect(fixture.nativeElement.textContent).not.toContain('trace-101');
    fixture.debugElement.query(By.css('p-button')).triggerEventHandler('onClick');
    expect(fakeService.loadSeasons).toHaveBeenCalledTimes(1);

    // 6. noSeasons
    mockSeasonsError.set(null);
    mockSeasonsLoaded.set(true);
    mockSeasons.set([]);
    fixture.detectChanges();
    expect(component['viewState']()).toBe('noSeasons');
    expect(fixture.nativeElement.textContent).toContain('Vườn chưa có mùa vụ nào.');
    expect(fixture.nativeElement.textContent).toContain(
      'Tạo mùa vụ cho khu trong vườn trước khi xem kết quả.',
    );

    // 7. noSelection
    mockSeasons.set([makeCropSeasonOption()]);
    mockSelectedSeasonId.set(null);
    fixture.detectChanges();
    expect(component['viewState']()).toBe('noSelection');
    expect(fixture.nativeElement.textContent).toContain('Chọn một mùa vụ để xem kết quả.');
  });

  it('shows the results skeleton while results are loading', () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockResults.set(null);
    fixture.detectChanges();

    expect(component['viewState']()).toBe('resultsLoading');
    const skeletonEl = fixture.debugElement.query(By.css('[data-skeleton="results"]'));
    expect(skeletonEl).toBeTruthy();
  });

  it('shows the load error with trace id and retries the results', () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockResultsError.set({
      kind: 'unknown',
      status: 500,
      message: 'Could not load the season results.',
      traceId: 'trace-err-888',
    });
    fixture.detectChanges();

    expect(component['viewState']()).toBe('resultsError');
    expect(fixture.nativeElement.textContent).toContain('Không tải được kết quả mùa vụ.');
    expect(fixture.nativeElement.textContent).not.toContain('trace-err-888');

    const retryBtn = fixture.debugElement.query(By.css('[data-action="retry-results"]'));
    expect(retryBtn).toBeTruthy();
    retryBtn.triggerEventHandler('onClick');
    expect(fakeService.reloadResults).toHaveBeenCalledTimes(1);
  });

  it('shows the closable not-found notice and clears it', () => {
    mockNotice.set({
      kind: 'seasonNotFound',
      status: 404,
      message:
        'Crop season not found. It may have been deleted or does not belong to your orchard.',
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Không tìm thấy mùa vụ. Mùa vụ có thể đã bị xoá hoặc không thuộc vườn của bạn.',
    );

    const noticeDe = fixture.debugElement.query(By.directive(Message));
    expect(noticeDe).toBeTruthy();
    noticeDe.componentInstance.onClose.emit({ originalEvent: new Event('click') });
    expect(fakeService.clearNotice).toHaveBeenCalledTimes(1);
  });

  it('shows the provisional banner with the as-of date in dd/MM/yyyy', () => {
    mockResults.set(makeResults({ isProvisional: true, asOfDate: '2026-11-27' }));
    fixture.detectChanges();

    const banner = fixture.debugElement.query(By.css('[data-banner="provisional"]'));
    expect(banner).toBeTruthy();
    expect(banner.nativeElement.textContent).toContain(
      'Kết quả tạm tính, sẽ chốt khi đóng mùa vụ.',
    );
    expect(banner.nativeElement.textContent).toContain('27/11/2026');
  });

  it('shows the no-harvest banner with a link to the harvest page', () => {
    mockResults.set(makeResults({ isProvisional: false, hasHarvest: false }));
    fixture.detectChanges();

    const banner = fixture.debugElement.query(By.css('[data-banner="no-harvest"]'));
    expect(banner).toBeTruthy();
    expect(banner.nativeElement.textContent).toContain('Mùa vụ chưa ghi nhận lần thu hoạch nào.');

    const link = banner.query(By.css('a'));
    expect(link).toBeTruthy();
    expect(link.nativeElement.textContent).toContain('Ghi thu hoạch');
    expect(link.attributes['href']).toBe('/harvest-supply/harvests');
  });

  it('shows both banners together when provisional and without harvest', () => {
    mockResults.set(makeResults({ isProvisional: true, hasHarvest: false }));
    fixture.detectChanges();

    const provisionalBanner = fixture.debugElement.query(By.css('[data-banner="provisional"]'));
    const noHarvestBanner = fixture.debugElement.query(By.css('[data-banner="no-harvest"]'));
    expect(provisionalBanner).toBeTruthy();
    expect(noHarvestBanner).toBeTruthy();
  });

  it('hides the provisional banner for a closed season and shows the end date', () => {
    mockResults.set(
      makeResults({
        isProvisional: false,
        status: 'Closed',
        startDate: '2026-03-01',
        endDate: '2026-10-15',
      }),
    );
    fixture.detectChanges();

    const provisionalBanner = fixture.debugElement.query(By.css('[data-banner="provisional"]'));
    expect(provisionalBanner).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('15/10/2026');
  });

  it('renders grade rows in backend order with a retired tag only on retired grades', () => {
    mockResults.set(makeResults());
    fixture.detectChanges();

    const gradeRows = fixture.debugElement.queryAll(By.css('app-table tr:has([data-grade-row])'));
    expect(gradeRows.length).toBe(3);

    expect(gradeRows[0].nativeElement.textContent).toContain('Loại 1');
    expect(gradeRows[0].query(By.css('p-tag'))).toBeNull();

    expect(gradeRows[1].nativeElement.textContent).toContain('Loại 2');
    const retiredTag = gradeRows[1].query(By.css('p-tag'));
    expect(retiredTag).toBeTruthy();
    expect(retiredTag.nativeElement.textContent).toContain('Ngưng dùng');

    expect(gradeRows[2].nativeElement.textContent).toContain('Loại 3');
    expect(gradeRows[2].query(By.css('p-tag'))).toBeNull();
  });

  it('renders the discarded and ungraded rows with their shares', () => {
    mockResults.set(makeResults());
    fixture.detectChanges();

    const discardedRow = fixture.debugElement.query(
      By.css('app-table tr:has([data-row="discarded"])'),
    );
    expect(discardedRow).toBeTruthy();
    expect(discardedRow.nativeElement.textContent).toContain('700');
    expect(discardedRow.nativeElement.textContent).toContain('5,62 %');

    const ungradedRow = fixture.debugElement.query(
      By.css('app-table tr:has([data-row="ungraded"])'),
    );
    expect(ungradedRow).toBeTruthy();
    expect(ungradedRow.nativeElement.textContent).toContain('500');
    expect(ungradedRow.nativeElement.textContent).toContain('4,02 %');
  });

  it('shows the empty grade row when there is no yield by grade', () => {
    const defaultRes = makeResults();
    mockResults.set(
      makeResults({
        yield: {
          ...defaultRes.yield,
          grades: [],
        },
      }),
    );
    fixture.detectChanges();

    expect(fixture.debugElement.queryAll(By.css('app-table tbody tr'))).toHaveLength(2);
    expect(fixture.debugElement.query(By.css('app-table [data-row="discarded"]'))).not.toBeNull();
    expect(fixture.debugElement.query(By.css('app-table [data-row="ungraded"]'))).not.toBeNull();
    const emptyRow = fixture.debugElement.query(By.css('[data-grade-empty]'));
    expect(emptyRow).toBeTruthy();
    expect(emptyRow.nativeElement.textContent).toContain('Chưa có sản lượng theo hạng.');
  });

  it('formats kg and percentages for vi and en', () => {
    const totalText = (): string =>
      fixture.debugElement.query(By.css('[data-kpi="total"]')).nativeElement.textContent;
    const firstGradeText = (): string =>
      fixture.debugElement.query(By.css('app-table tr:has([data-grade-row])')).nativeElement
        .textContent;

    mockCurrentLang.set('vi');
    fixture.detectChanges();
    expect(totalText()).toContain('12.450,5 kg');
    expect(firstGradeText()).toContain('49,80 %');

    mockCurrentLang.set('en');
    fixture.detectChanges();
    expect(totalText()).toContain('12,450.5 kg');
    expect(firstGradeText()).toContain('49.80 %');
  });

  it('renders the six financial lines with the transaction count', () => {
    mockResults.set(
      makeResults({
        financials: {
          recordedRevenue: 186500000,
          revenueTransactionCount: 3,
          verifiedConsumableCost: 24380250.75,
          hasUnknownConsumableCost: false,
          recordedLaborCost: 18600000,
          unrecordedLaborTaskCount: 0,
          hasUnrecordedLaborCost: false,
          directExpenses: 6250000,
          hasInconsistentCostAttribution: false,
          estimatedOperationalCost: 49230250.75,
          estimatedMargin: 137269749.25,
        },
      }),
    );
    fixture.detectChanges();

    const revenueLine = fixture.debugElement.query(By.css('[data-fin="revenue"]'));
    expect(revenueLine.nativeElement.textContent).toContain('186.500.000 đ');
    expect(revenueLine.nativeElement.textContent).toContain('3 giao dịch');

    const materialsLine = fixture.debugElement.query(By.css('[data-fin="materials"]'));
    expect(materialsLine.nativeElement.textContent).toContain('24.380.250,75 đ');

    const laborLine = fixture.debugElement.query(By.css('[data-fin="labor"]'));
    expect(laborLine.nativeElement.textContent).toContain('18.600.000 đ');

    const directLine = fixture.debugElement.query(By.css('[data-fin="direct"]'));
    expect(directLine.nativeElement.textContent).toContain('6.250.000 đ');

    const costLine = fixture.debugElement.query(By.css('[data-fin="cost"]'));
    expect(costLine.nativeElement.textContent).toContain('49.230.250,75 đ');

    const marginLine = fixture.debugElement.query(By.css('[data-fin="margin"]'));
    expect(marginLine.nativeElement.textContent).toContain('137.269.749,25 đ');
  });

  it('always shows the operational estimate note under the margin', () => {
    mockResults.set(makeResults());
    fixture.detectChanges();

    const note = fixture.debugElement.query(By.css('[data-note="gbr-114"]'));
    expect(note).toBeTruthy();
    expect(note.nativeElement.textContent).toContain(
      'Chỉ số ước tính vận hành, không phải lợi nhuận kế toán.',
    );
  });

  it('shows dashes and the unknown material reason when the cost is unavailable', () => {
    mockResults.set(
      makeResults({
        financials: {
          recordedRevenue: 100000000,
          revenueTransactionCount: 2,
          verifiedConsumableCost: 20000000,
          hasUnknownConsumableCost: true,
          recordedLaborCost: 15000000,
          unrecordedLaborTaskCount: 0,
          hasUnrecordedLaborCost: false,
          directExpenses: 5000000,
          hasInconsistentCostAttribution: false,
          estimatedOperationalCost: null,
          estimatedMargin: null,
        },
      }),
    );
    fixture.detectChanges();

    const costLine = fixture.debugElement.query(By.css('[data-fin="cost"]'));
    expect(costLine.nativeElement.textContent).toContain('—');

    const marginLine = fixture.debugElement.query(By.css('[data-fin="margin"]'));
    expect(marginLine.nativeElement.textContent).toContain('—');

    const message = fixture.debugElement.query(By.css('[data-message="cost-unavailable"]'));
    expect(message).toBeTruthy();
    expect(message.nativeElement.textContent).toContain('có vật tư chưa có giá vốn');
    expect(message.query(By.css('[data-link="cost-summary"]'))).toBeNull();
  });

  it('joins both reasons and links to the cost summary for inconsistent attribution', () => {
    mockResults.set(
      makeResults({
        financials: {
          recordedRevenue: 100000000,
          revenueTransactionCount: 2,
          verifiedConsumableCost: 20000000,
          hasUnknownConsumableCost: true,
          recordedLaborCost: 15000000,
          unrecordedLaborTaskCount: 0,
          hasUnrecordedLaborCost: false,
          directExpenses: 5000000,
          hasInconsistentCostAttribution: true,
          estimatedOperationalCost: null,
          estimatedMargin: null,
        },
      }),
    );
    fixture.detectChanges();

    const message = fixture.debugElement.query(By.css('[data-message="cost-unavailable"]'));
    expect(message).toBeTruthy();
    expect(message.nativeElement.textContent).toContain(
      'có vật tư chưa có giá vốn; có chi phí gắn mâu thuẫn mùa vụ',
    );

    const costSummaryLink = message.query(By.css('[data-link="cost-summary"]'));
    expect(costSummaryLink).toBeTruthy();
    expect(costSummaryLink.nativeElement.getAttribute('href')).toMatch(
      /\/cost-management\/cost-summary$/,
    );
  });

  it('warns about unrecorded labor while keeping the cost figures', () => {
    mockResults.set(
      makeResults({
        financials: {
          recordedRevenue: 100000000,
          revenueTransactionCount: 2,
          verifiedConsumableCost: 20000000,
          hasUnknownConsumableCost: false,
          recordedLaborCost: 15000000,
          unrecordedLaborTaskCount: 3,
          hasUnrecordedLaborCost: true,
          directExpenses: 5000000,
          hasInconsistentCostAttribution: false,
          estimatedOperationalCost: 40000000,
          estimatedMargin: 60000000,
        },
      }),
    );
    fixture.detectChanges();

    const unrecordedMessage = fixture.debugElement.query(
      By.css('[data-message="unrecorded-labor"]'),
    );
    expect(unrecordedMessage).toBeTruthy();
    expect(unrecordedMessage.nativeElement.textContent).toContain('3');
    expect(unrecordedMessage.nativeElement.textContent).toContain(
      'công việc chưa ghi chi phí nhân công',
    );

    const costLine = fixture.debugElement.query(By.css('[data-fin="cost"]'));
    expect(costLine.nativeElement.textContent).toContain('40.000.000 đ');
  });

  it('marks a negative margin with a negative tag', () => {
    mockResults.set(
      makeResults({
        financials: {
          recordedRevenue: 50000000,
          revenueTransactionCount: 1,
          verifiedConsumableCost: 30000000,
          hasUnknownConsumableCost: false,
          recordedLaborCost: 20000000,
          unrecordedLaborTaskCount: 0,
          hasUnrecordedLaborCost: false,
          directExpenses: 7350000,
          hasInconsistentCostAttribution: false,
          estimatedOperationalCost: 57350000,
          estimatedMargin: -7350000,
        },
      }),
    );
    fixture.detectChanges();

    const marginLine = fixture.debugElement.query(By.css('[data-fin="margin"]'));
    const negativeTag = marginLine.query(By.css('[data-tag="negative"]'));
    expect(negativeTag).toBeTruthy();
    expect(negativeTag.nativeElement.textContent).toContain('Âm');
    expect(marginLine.nativeElement.textContent).toContain('-7.350.000 đ');

    mockResults.set(makeResults());
    fixture.detectChanges();

    const positiveMarginLine = fixture.debugElement.query(By.css('[data-fin="margin"]'));
    expect(positiveMarginLine.query(By.css('[data-tag="negative"]'))).toBeNull();
  });

  it('renders tool purchase spending outside the financial panel', () => {
    mockResults.set(
      makeResults({
        toolPurchaseSpending: {
          periodFrom: '2026-03-01',
          periodTo: '2026-11-27',
          purchaseCount: 2,
          amount: 3450000,
          hasUnknownAmount: false,
        },
      }),
    );
    fixture.detectChanges();

    const financialsPanel = fixture.debugElement.query(By.css('[data-panel="financials"]'));
    const toolPurchase = fixture.debugElement.query(By.css('[data-tool-purchase]'));
    expect(toolPurchase).toBeTruthy();
    expect(financialsPanel.query(By.css('[data-tool-purchase]'))).toBeNull();
    expect(toolPurchase.nativeElement.textContent).toContain('01/03/2026–27/11/2026');
    expect(toolPurchase.nativeElement.textContent).toContain('3.450.000 đ');
    expect(toolPurchase.nativeElement.textContent).toContain('2 lần mua');
  });

  it('shows a dash and a notice when a tool purchase has no amount', () => {
    mockResults.set(
      makeResults({
        toolPurchaseSpending: {
          periodFrom: '2026-03-01',
          periodTo: '2026-11-27',
          purchaseCount: 2,
          amount: null,
          hasUnknownAmount: true,
        },
      }),
    );
    fixture.detectChanges();

    const toolPurchase = fixture.debugElement.query(By.css('[data-tool-purchase]'));
    expect(toolPurchase.nativeElement.textContent).toContain('—');

    const unknownNotice = toolPurchase.query(By.css('[data-tool-unknown]'));
    expect(unknownNotice).toBeTruthy();
    expect(unknownNotice.nativeElement.textContent).toContain('Có lần mua chưa có số tiền.');
  });

  it('shows the no-purchase text when there was no purchase', () => {
    mockResults.set(
      makeResults({
        toolPurchaseSpending: {
          periodFrom: '2026-03-01',
          periodTo: '2026-11-27',
          purchaseCount: 0,
          amount: 0,
          hasUnknownAmount: false,
        },
      }),
    );
    fixture.detectChanges();

    const toolPurchase = fixture.debugElement.query(By.css('[data-tool-purchase]'));
    expect(toolPurchase.nativeElement.textContent).toContain('0 đ');
    expect(toolPurchase.nativeElement.textContent).toContain('Không có lần mua trong kỳ');
    expect(toolPurchase.query(By.css('[data-tool-unknown]'))).toBeNull();
  });

  it('links to season compare and to publishing with the season id', () => {
    mockResults.set(makeResults({ cropSeasonId: 's-test-99' }));
    fixture.detectChanges();

    const compareLink = fixture.debugElement.query(By.css('[data-link="compare"]'));
    expect(compareLink).toBeTruthy();
    expect(compareLink.nativeElement.tagName).toBe('A');
    expect(compareLink.nativeElement.tabIndex).toBe(0);
    expect(compareLink.nativeElement.getAttribute('href')).toMatch(/\/monitoring\/compare$/);

    const publishLink = fixture.debugElement.query(By.css('[data-link="publish"]'));
    expect(publishLink).toBeTruthy();
    expect(publishLink.nativeElement.tagName).toBe('A');
    expect(publishLink.nativeElement.tabIndex).toBe(0);
    expect(publishLink.nativeElement.getAttribute('href')).toMatch(
      /\/monitoring\/production-summary\?cropSeasonId=s-test-99$/,
    );
  });

  it('formats money for en', () => {
    mockResults.set(
      makeResults({
        financials: {
          recordedRevenue: 186500000,
          revenueTransactionCount: 3,
          verifiedConsumableCost: 24380250.75,
          hasUnknownConsumableCost: false,
          recordedLaborCost: 18600000,
          unrecordedLaborTaskCount: 0,
          hasUnrecordedLaborCost: false,
          directExpenses: 6250000,
          hasInconsistentCostAttribution: false,
          estimatedOperationalCost: 49230250.75,
          estimatedMargin: 137269749.25,
        },
      }),
    );
    mockCurrentLang.set('en');
    fixture.detectChanges();

    const revenueLine = fixture.debugElement.query(By.css('[data-fin="revenue"]'));
    expect(revenueLine.nativeElement.textContent).toContain('186,500,000 đ');

    const materialsLine = fixture.debugElement.query(By.css('[data-fin="materials"]'));
    expect(materialsLine.nativeElement.textContent).toContain('24,380,250.75 đ');
  });

  it('uses only Vietnamese catalog values for new keys', () => {
    for (const key of NEW_KEYS) {
      expect(viCatalog[key]).toBeDefined();
      if (key !== '{{quantity}} kg') {
        expect(viCatalog[key]).not.toBe(key);
      }
    }
  });
});
