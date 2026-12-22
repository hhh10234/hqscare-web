import { SEASON_FEATURE_PROVIDERS } from '@app/season-feature.composition';
import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { computed, Signal, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideRouter } from '@angular/router';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { LanguageService } from '@core/i18n/language.service';
import { isNonEmptyDictionary } from '@core/i18n/utils/dictionary.util';
import { MessageService } from 'primeng/api';
import { HarvestRecordDialog } from './components/harvest-record-dialog';
import { AppLang } from '@core/i18n/models/language.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { DEFAULT_PAGE_SIZE } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import {
  CropSeasonOption,
  HarvestSeasonDetail,
  HarvestUnitOption,
  ParsedHarvestRecordError,
} from '@core/harvests/models/harvest-record.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { HarvestRecordBlockReason, HarvestRecordService } from './services/harvest-record.service';
import { HarvestRecordList } from './harvest-record-list';

registerLocaleData(localeVi, 'vi');

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}
declare const process: { getBuiltinModule: (id: 'fs') => FsModule };

const VI_CATALOG_PATH = '/i18n/vi.json';

/**
 * Reads the real Vietnamese catalog from disk in jsdom or from the test server in Chromium.
 * @returns {Promise<string>} The contents of the production Vietnamese catalog.
 */
async function readViCatalog(): Promise<string> {
  if (typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function') {
    return process.getBuiltinModule('fs').readFileSync(`public${VI_CATALOG_PATH}`, 'utf-8');
  }

  const response = await fetch(VI_CATALOG_PATH);
  if (!response.ok) {
    throw new Error(`Failed to load ${VI_CATALOG_PATH}: HTTP ${response.status}`);
  }
  return response.text();
}

/**
 * Checks that the catalog contains Vietnamese translation entries.
 * @param value - Parsed catalog contents.
 * @returns {boolean} Whether the catalog is a non-empty map of string translations.
 */
function isStringCatalog(value: unknown): value is Record<string, string> {
  return (
    isNonEmptyDictionary(value) && Object.values(value).every((entry) => typeof entry === 'string')
  );
}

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
    startDate: '2026-05-01',
    ...overrides,
  };
}

/**
 * Creates a HarvestSeasonDetail test fixture with default values and optional overrides.
 * @param overrides - Partial fields to override.
 * @returns {HarvestSeasonDetail} Constructed HarvestSeasonDetail object.
 */
function makeHarvestSeasonDetail(
  overrides: Partial<HarvestSeasonDetail> = {},
): HarvestSeasonDetail {
  return {
    id: 's-01',
    varietyId: 'var-01',
    startDate: '2026-05-01',
    status: 'Active',
    ...overrides,
  };
}

/**
 * Creates a HarvestRecordDto test fixture with default values and optional overrides.
 * @param overrides - Partial fields to override.
 * @returns {HarvestRecordDto} Constructed HarvestRecordDto object.
 */
function makeHarvestRecordDto(overrides: Partial<HarvestRecordDto> = {}): HarvestRecordDto {
  return {
    id: 'rec-01',
    cropSeasonId: 's-01',
    zoneId: 'zone-01',
    harvestDate: '2026-06-15',
    measurementUnitId: 'unit-kg',
    measurementUnitCode: 'KG',
    measurementUnitName: 'Kg',
    enteredQuantity: 500,
    totalHarvestedQuantityKg: 500,
    estimatedDiscardedQuantityKg: null,
    gradedQuantityKg: 500,
    correctionReason: null,
    isCorrected: false,
    rowVersion: 'AAAAAAAAB9A=',
    gradeQuantities: [],
    ...overrides,
  };
}

describe('HarvestRecordList', () => {
  let fixture: ComponentFixture<HarvestRecordList>;
  let translate: TranslateService;
  let viCatalog: Record<string, string>;

  let mockCurrentLang: WritableSignal<AppLang>;

  let mockSeasons: WritableSignal<CropSeasonOption[]>;
  let mockSeasonsLoading: WritableSignal<boolean>;
  let mockSeasonsLoaded: WritableSignal<boolean>;
  let mockSeasonsError: WritableSignal<ParsedHarvestRecordError | null>;
  let mockSeasonsTruncated: WritableSignal<boolean>;
  let mockSelectedSeasonId: WritableSignal<string | null>;
  let mockSeasonDetail: WritableSignal<HarvestSeasonDetail | null>;
  let mockSeasonDetailLoading: WritableSignal<boolean>;
  let mockSeasonDetailError: WritableSignal<ParsedHarvestRecordError | null>;
  let mockRecords: WritableSignal<HarvestRecordDto[]>;
  let mockRecordsLoading: WritableSignal<boolean>;
  let mockRecordsError: WritableSignal<ParsedHarvestRecordError | null>;
  let mockPageIndex: WritableSignal<number>;
  let mockPageSize: WritableSignal<PageSize>;
  let mockTotalCount: WritableSignal<number>;
  let mockUnits: WritableSignal<HarvestUnitOption[]>;
  let mockUnitsLoading: WritableSignal<boolean>;
  let mockUnitsLoaded: WritableSignal<boolean>;
  let mockUnitsError: WritableSignal<ParsedHarvestRecordError | null>;
  let mockRecordBlockReason: WritableSignal<HarvestRecordBlockReason | null>;
  let mockCanRecord: WritableSignal<boolean>;
  let mockNotice: WritableSignal<ParsedHarvestRecordError | null>;
  let mockOrchardState: WritableSignal<InventoryOrchardState>;
  let mockOrchardName: WritableSignal<string>;
  let mockSaving: WritableSignal<boolean>;
  let mockGrades: WritableSignal<HarvestGradeDto[]>;
  let mockGradesLoading: WritableSignal<boolean>;
  let mockGradesError: WritableSignal<ParsedHarvestRecordError | null>;
  let mockUnitDtos: WritableSignal<UnitDto[]>;
  let mockMessageService: { add: ReturnType<typeof vi.fn> };

  let fakeService: {
    seasons: WritableSignal<CropSeasonOption[]>;
    seasonsLoading: WritableSignal<boolean>;
    seasonsLoaded: WritableSignal<boolean>;
    seasonsError: WritableSignal<ParsedHarvestRecordError | null>;
    seasonsTruncated: WritableSignal<boolean>;
    selectedSeasonId: WritableSignal<string | null>;
    selectedSeason: Signal<CropSeasonOption | null>;
    seasonDetail: WritableSignal<HarvestSeasonDetail | null>;
    seasonDetailLoading: WritableSignal<boolean>;
    seasonDetailError: WritableSignal<ParsedHarvestRecordError | null>;
    isSeasonClosed: Signal<boolean>;
    records: WritableSignal<HarvestRecordDto[]>;
    recordsLoading: WritableSignal<boolean>;
    recordsError: WritableSignal<ParsedHarvestRecordError | null>;
    pageIndex: WritableSignal<number>;
    pageSize: WritableSignal<PageSize>;
    totalCount: WritableSignal<number>;
    units: WritableSignal<HarvestUnitOption[]>;
    unitsLoading: WritableSignal<boolean>;
    unitsLoaded: WritableSignal<boolean>;
    unitsError: WritableSignal<ParsedHarvestRecordError | null>;
    recordBlockReason: WritableSignal<HarvestRecordBlockReason | null>;
    canRecord: WritableSignal<boolean>;
    notice: WritableSignal<ParsedHarvestRecordError | null>;
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: Signal<string>;
    saving: WritableSignal<boolean>;
    grades: WritableSignal<HarvestGradeDto[]>;
    gradesLoading: WritableSignal<boolean>;
    gradesError: WritableSignal<ParsedHarvestRecordError | null>;
    unitDtos: WritableSignal<UnitDto[]>;
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    loadSeasons: ReturnType<typeof vi.fn>;
    selectSeason: ReturnType<typeof vi.fn>;
    reloadSeason: ReturnType<typeof vi.fn>;
    loadRecords: ReturnType<typeof vi.fn>;
    loadUnits: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
    clearNotice: ReturnType<typeof vi.fn>;
    loadGrades: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    correct: ReturnType<typeof vi.fn>;
    refreshRecord: ReturnType<typeof vi.fn>;
  };

  beforeAll(async () => {
    const catalog: unknown = JSON.parse(await readViCatalog());
    if (!isStringCatalog(catalog)) {
      throw new Error(`Expected ${VI_CATALOG_PATH} to contain Vietnamese string translations`);
    }
    viCatalog = catalog;
  });

  beforeEach(async () => {
    mockCurrentLang = signal<AppLang>('vi');

    mockSeasons = signal<CropSeasonOption[]>([makeCropSeasonOption()]);
    mockSeasonsLoading = signal<boolean>(false);
    mockSeasonsLoaded = signal<boolean>(true);
    mockSeasonsError = signal<ParsedHarvestRecordError | null>(null);
    mockSeasonsTruncated = signal<boolean>(false);
    mockSelectedSeasonId = signal<string | null>('s-01');
    mockSeasonDetail = signal<HarvestSeasonDetail | null>(makeHarvestSeasonDetail());
    mockSeasonDetailLoading = signal<boolean>(false);
    mockSeasonDetailError = signal<ParsedHarvestRecordError | null>(null);
    mockRecords = signal<HarvestRecordDto[]>([makeHarvestRecordDto()]);
    mockRecordsLoading = signal<boolean>(false);
    mockRecordsError = signal<ParsedHarvestRecordError | null>(null);
    mockPageIndex = signal<number>(0);
    mockPageSize = signal<PageSize>(DEFAULT_PAGE_SIZE);
    mockTotalCount = signal<number>(1);
    mockUnits = signal<HarvestUnitOption[]>([]);
    mockUnitsLoading = signal<boolean>(false);
    mockUnitsLoaded = signal<boolean>(true);
    mockUnitsError = signal<ParsedHarvestRecordError | null>(null);
    mockRecordBlockReason = signal<HarvestRecordBlockReason | null>(null);
    mockCanRecord = signal<boolean>(true);
    mockNotice = signal<ParsedHarvestRecordError | null>(null);
    mockOrchardState = signal<InventoryOrchardState>('ready');
    mockOrchardName = signal<string>('Vườn Bưởi Ba Tri');
    mockSaving = signal<boolean>(false);
    mockGrades = signal<HarvestGradeDto[]>([]);
    mockGradesLoading = signal<boolean>(false);
    mockGradesError = signal<ParsedHarvestRecordError | null>(null);
    mockUnitDtos = signal<UnitDto[]>([
      {
        id: 'unit-kg',
        code: 'KG',
        name: 'Kg',
        status: 'Active',
        description: null,
        rowVersion: 'AAAA',
      },
    ]);
    mockMessageService = {
      add: vi.fn(),
    };

    fakeService = {
      seasons: mockSeasons,
      seasonsLoading: mockSeasonsLoading,
      seasonsLoaded: mockSeasonsLoaded,
      seasonsError: mockSeasonsError,
      seasonsTruncated: mockSeasonsTruncated,
      selectedSeasonId: mockSelectedSeasonId,
      selectedSeason: computed(
        () => mockSeasons().find((s) => s.id === mockSelectedSeasonId()) ?? null,
      ),
      seasonDetail: mockSeasonDetail,
      seasonDetailLoading: mockSeasonDetailLoading,
      seasonDetailError: mockSeasonDetailError,
      isSeasonClosed: computed(
        () =>
          (mockSeasonDetail()?.status ??
            mockSeasons().find((s) => s.id === mockSelectedSeasonId())?.status) === 'Closed',
      ),
      records: mockRecords,
      recordsLoading: mockRecordsLoading,
      recordsError: mockRecordsError,
      pageIndex: mockPageIndex,
      pageSize: mockPageSize,
      totalCount: mockTotalCount,
      units: mockUnits,
      unitsLoading: mockUnitsLoading,
      unitsLoaded: mockUnitsLoaded,
      unitsError: mockUnitsError,
      recordBlockReason: mockRecordBlockReason,
      canRecord: mockCanRecord,
      notice: mockNotice,
      orchardState: mockOrchardState,
      orchardName: computed(() => mockOrchardName()),
      saving: mockSaving,
      grades: mockGrades,
      gradesLoading: mockGradesLoading,
      gradesError: mockGradesError,
      unitDtos: mockUnitDtos,
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      loadSeasons: vi.fn().mockResolvedValue(undefined),
      selectSeason: vi.fn().mockImplementation((id: string | null) => {
        mockSelectedSeasonId.set(id);
        return Promise.resolve();
      }),
      reloadSeason: vi.fn().mockResolvedValue(undefined),
      loadRecords: vi.fn().mockResolvedValue(undefined),
      loadUnits: vi.fn().mockResolvedValue(undefined),
      setPage: vi.fn().mockImplementation((e: PageChangeEvent) => {
        mockPageIndex.set(e.pageIndex);
        return Promise.resolve();
      }),
      clearNotice: vi.fn().mockImplementation(() => {
        mockNotice.set(null);
      }),
      loadGrades: vi.fn().mockResolvedValue(undefined),
      create: vi.fn().mockResolvedValue({ success: true, value: 'rec-01' }),
      correct: vi.fn().mockResolvedValue({ success: true, value: undefined }),
      refreshRecord: vi.fn().mockResolvedValue({ success: true, value: makeHarvestRecordDto() }),
    };

    await TestBed.configureTestingModule({
      imports: [HarvestRecordList],
      providers: [
        ...SEASON_FEATURE_PROVIDERS,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTranslateService(),
        { provide: HarvestRecordService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
        {
          provide: LanguageService,
          useValue: {
            currentLang: mockCurrentLang,
          },
        },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(HarvestRecordList);
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.querySelectorAll('.p-tooltip, .p-select-overlay, .p-dialog').forEach((el) => {
      el.remove();
    });
  });

  it('calls init on start', () => {
    fixture.detectChanges();
    expect(fakeService.init).toHaveBeenCalled();
  });

  it('shows loading, no orchard, orchard not found and orchard error states', async () => {
    // 1. loading
    mockOrchardState.set('loading');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.debugElement.queryAll(By.css('p-skeleton')).length).toBe(5);

    // 2. noOrchard
    mockOrchardState.set('noOrchard');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No orchard assigned yet']);

    // 3. orchardNotFound
    mockOrchardState.set('orchardNotFound');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Orchard not found']);

    // 4. orchardError
    mockOrchardState.set('error');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load your orchard"]);

    const retryBtn = fixture.debugElement.query(By.css('section p-button[icon="pi pi-refresh"]'));
    expect(retryBtn).toBeTruthy();
    retryBtn.triggerEventHandler('onClick');
    expect(fakeService.retryContext).toHaveBeenCalled();
  });

  it('shows the seasons error with a retry that reloads seasons', async () => {
    mockOrchardState.set('ready');
    mockSeasonsError.set({
      kind: 'network',
      status: 0,
      traceId: 'tr-seasons-01',
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog["Couldn't load the crop season list"],
    );
    expect(fixture.nativeElement.outerHTML).not.toContain('tr-seasons-01');

    const retryBtn = fixture.debugElement.query(By.css('section p-button[icon="pi pi-refresh"]'));
    expect(retryBtn).toBeTruthy();
    retryBtn.triggerEventHandler('onClick');
    expect(fakeService.loadSeasons).toHaveBeenCalled();
  });

  it('shows the no-seasons state when the orchard has no crop seasons', async () => {
    mockOrchardState.set('ready');
    mockSeasonsError.set(null);
    mockSeasonsLoaded.set(true);
    mockSeasons.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['The orchard has no crop seasons yet.'],
    );
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Create a crop season for a zone before recording harvests.'],
    );
  });

  it('shows the choose-a-season state before selection', async () => {
    mockOrchardState.set('ready');
    mockSeasonsError.set(null);
    mockSeasonsLoaded.set(true);
    mockSeasons.set([makeCropSeasonOption()]);
    mockSelectedSeasonId.set(null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Choose a crop season to view and record harvests.'],
    );
  });

  it('selecting a crop season calls selectSeason', async () => {
    mockOrchardState.set('ready');
    mockSeasons.set([
      makeCropSeasonOption({ id: 's-01' }),
      makeCropSeasonOption({ id: '22222222-2222-4222-8222-222222222222', seasonName: 'Vụ 2' }),
    ]);
    mockSelectedSeasonId.set('s-01');
    fixture.detectChanges();
    await fixture.whenStable();

    const selectDe = fixture.debugElement.query(By.directive(Select));
    expect(selectDe).toBeTruthy();
    selectDe.triggerEventHandler('ngModelChange', '22222222-2222-4222-8222-222222222222');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fakeService.selectSeason).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222', {
      pageIndex: 0,
      pageSize: 12,
      first: 0,
    });
  });

  it('renders season options with a status tag', async () => {
    mockOrchardState.set('ready');
    mockSeasons.set([
      makeCropSeasonOption({ id: 's-01', status: 'Active' }),
      makeCropSeasonOption({ id: '22222222-2222-4222-8222-222222222222', status: 'Closed' }),
    ]);
    mockSelectedSeasonId.set('s-01');
    fixture.detectChanges();
    await fixture.whenStable();

    const select = fixture.debugElement.query(By.directive(Select)).injector.get(Select);
    select.show();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.body.textContent).toContain(viCatalog['Season in progress']);
    expect(document.body.textContent).toContain(viCatalog['Season closed']);
  });

  it('keeps the full season name and status in the responsive picker while filtering and choosing', async () => {
    const seasonId = '22222222-2222-4222-8222-222222222222';
    const longLabel = 'VụBưởiDaXanhTênDàiKhôngCóKhoảngTrắng · Khu vườn số 2';
    mockSeasons.set([
      makeCropSeasonOption(),
      makeCropSeasonOption({ id: seasonId, label: longLabel, status: 'Closed' }),
    ]);
    mockSelectedSeasonId.set(null);
    fixture.detectChanges();
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const combobox = host.querySelector<HTMLElement>('#harvest-record-season');
    combobox?.click();
    await fixture.whenStable();
    expect(combobox?.getAttribute('aria-expanded')).toBe('true');

    const searchbox = host.querySelector<HTMLInputElement>('[role="searchbox"]');
    expect(searchbox).toBeTruthy();
    searchbox?.setRangeText('TênDàiKhôngCóKhoảngTrắng');
    searchbox?.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();

    const listbox = host.querySelector('[role="listbox"]');
    const options = listbox?.querySelectorAll<HTMLElement>('[role="option"]');
    expect(options).toHaveLength(1);
    const option = options?.[0];
    const panel = listbox?.closest('.p-select-overlay');
    expect(panel?.classList.contains('w-full')).toBe(true);
    expect(panel?.closest('.p-overlay')?.classList.contains('w-full')).toBe(true);
    expect(option?.textContent).toContain(longLabel);
    expect(option?.querySelector('p-tag')?.textContent).toContain(viCatalog['Season closed']);
    option?.click();
    await fixture.whenStable();

    expect(fakeService.selectSeason).toHaveBeenCalledOnce();
    expect(fakeService.selectSeason).toHaveBeenCalledWith(seasonId, {
      pageIndex: 0,
      pageSize: 12,
      first: 0,
    });
    expect(combobox?.textContent).toContain(longLabel);
    expect(combobox?.querySelector('p-tag')?.textContent).toContain(viCatalog['Season closed']);

    for (const item of [option, combobox]) {
      expect(item?.querySelector('div > span')?.classList.contains('wrap-anywhere')).toBe(true);
      expect(item?.querySelector('p-tag')?.classList.contains('shrink-0')).toBe(true);
    }
  });

  it('shows the start date and harvest count under the selector', async () => {
    mockOrchardState.set('ready');
    mockSeasons.set([makeCropSeasonOption({ id: 's-01', startDate: '2026-05-01' })]);
    mockSelectedSeasonId.set('s-01');
    mockTotalCount.set(15);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('01/05/2026');
    expect(fixture.nativeElement.textContent).toContain('15');
  });

  it('shows the closed-season banner and disables Record harvest', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockSeasonDetail.set(makeHarvestSeasonDetail({ status: 'Closed' }));
    mockCanRecord.set(false);
    mockRecordBlockReason.set('seasonClosed');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog[
        'The crop season is closed. New harvests cannot be recorded; you can still correct recorded harvests, each with a reason.'
      ],
    );

    const recordBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-plus"]'));
    expect(recordBtn).toBeTruthy();
    expect(recordBtn.componentInstance.disabled).toBe(true);
  });

  it('shows the block reason note next to the disabled Record harvest button', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordBlockReason.set('unitsLoading');
    mockCanRecord.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['Loading units…']);

    mockSelectedSeasonId.set(null);
    mockRecordBlockReason.set('noSeason');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).not.toContain(
      viCatalog['Choose a crop season first'],
    );
  });

  it('shows the unit error banner with retry and the no-units banner', async () => {
    mockOrchardState.set('ready');
    mockUnitsError.set({
      kind: 'network',
      status: 0,
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load the unit list."]);
    const retryBtn = fixture.debugElement.query(By.css('p-message p-button'));
    expect(retryBtn).toBeTruthy();
    retryBtn.triggerEventHandler('onClick');
    expect(fakeService.loadUnits).toHaveBeenCalled();

    mockUnitsError.set(null);
    mockRecordBlockReason.set('noUnits');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog[
        'No active kg, quintal or tonne unit in the catalog. Contact the cooperative to add one.'
      ],
    );
  });

  it('shows translated season detail and records errors with retry', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockSeasonDetailError.set({
      kind: 'network',
      status: 0,
      traceId: 'tr-detail-01',
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load the crop season"]);
    expect(fixture.nativeElement.outerHTML).not.toContain('tr-detail-01');

    const retrySeasonBtn = fixture.debugElement.query(
      By.css('section p-button[icon="pi pi-refresh"]'),
    );
    expect(retrySeasonBtn).toBeTruthy();
    retrySeasonBtn.triggerEventHandler('onClick');
    expect(fakeService.reloadSeason).toHaveBeenCalled();

    mockSeasonDetailError.set(null);
    mockRecordsError.set({
      kind: 'network',
      status: 0,
      traceId: 'tr-records-01',
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog["Couldn't load the harvest list"],
    );
    expect(fixture.nativeElement.outerHTML).not.toContain('tr-records-01');

    const retryRecordsBtn = fixture.debugElement.query(
      By.css('section p-button[icon="pi pi-refresh"]'),
    );
    expect(retryRecordsBtn).toBeTruthy();
    retryRecordsBtn.triggerEventHandler('onClick');
    expect(fakeService.loadRecords).toHaveBeenCalled();
  });

  it('shows skeletons while records load and the empty state with Record harvest', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(true);
    mockRecords.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain(viCatalog['This crop season has no harvests yet']);

    mockRecordsLoading.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['This crop season has no harvests yet'],
    );
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Record the first harvest once it has been weighed.'],
    );

    expect(root.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['This crop season has no harvests yet'],
    );
    expect(root.querySelector('app-pagination')).toBeNull();

    /**
     * Finds every harvest creation control in the page.
     * @returns {HTMLButtonElement[]} Matching buttons in the page.
     */
    const recordButtons = (): HTMLButtonElement[] =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === viCatalog['Record harvest'],
      );
    expect(recordButtons()).toHaveLength(1);
    expect(recordButtons()[0]?.closest('app-filter')).not.toBeNull();
    expect(recordButtons()[0]?.type).toBe('button');

    mockRecords.set([makeHarvestRecordDto()]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('app-table table')).toBe(table);
    expect(recordButtons()).toHaveLength(1);
    expect(recordButtons()[0]?.closest('app-filter')).not.toBeNull();

    mockRecords.set([]);
    fixture.detectChanges();
    await fixture.whenStable();
    recordButtons()[0]?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance['dialogVisible']()).toBe(true);
    expect(fixture.componentInstance['correctingRecord']()).toBeNull();
  });

  it('renders harvest rows with formatted dates and quantities', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(false);
    mockRecords.set([
      makeHarvestRecordDto({
        harvestDate: '2026-10-15',
        enteredQuantity: 12.5,
        measurementUnitName: 'Tạ',
        totalHarvestedQuantityKg: 1250,
        gradedQuantityKg: 1000,
        estimatedDiscardedQuantityKg: 250,
      }),
    ]);
    mockCurrentLang.set('vi');
    fixture.detectChanges();
    await fixture.whenStable();

    const textVi = fixture.nativeElement.textContent;
    expect(textVi).toContain('15/10/2026');
    expect(textVi).toContain('12,5 Tạ');
    expect(textVi).toContain('1.250');

    mockCurrentLang.set('en');
    translate.use('en');
    fixture.detectChanges();
    await fixture.whenStable();

    const textEn = fixture.nativeElement.textContent;
    expect(textEn).toContain('1,250');
  });

  it('bounds long grade names independently of quantity and retired status', async () => {
    const gradeName = 'ExportGrade'.repeat(10);
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(false);
    mockRecords.set([
      makeHarvestRecordDto({
        id: 'rec-01',
        gradeQuantities: [
          {
            harvestGradeId: 'g-01',
            gradeName,
            gradeOrder: 1,
            gradeStatus: 'Retired',
            quantityKg: 800,
          },
        ],
      }),
      makeHarvestRecordDto({
        id: 'rec-02',
        gradeQuantities: [],
      }),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();

    const gradeText = fixture.debugElement
      .queryAll(By.directive(AppTableTextComponent))
      .find((element) => element.injector.get(AppTableTextComponent).value() === gradeName);
    expect(gradeText?.injector.get(AppTableTextComponent).size()).toBe('name');
    expect(gradeText?.nativeElement.parentElement?.textContent).toBe(gradeName + ': 800 kg');
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Retired']);
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Not graded']);
  });

  it('shows the Corrected tag only for corrected records', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(false);
    mockRecords.set([
      makeHarvestRecordDto({
        id: 'rec-01',
        isCorrected: true,
        correctionReason: 'Sai số cân ban đầu',
      }),
      makeHarvestRecordDto({
        id: 'rec-02',
        isCorrected: false,
      }),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();

    const tagDes = fixture.debugElement.queryAll(By.directive(Tag));
    const correctedTags = tagDes.filter(
      (de) => de.componentInstance.value === viCatalog['Corrected'],
    );
    expect(correctedTags.length).toBe(1);
  });

  it('Correct opens the correction state for the row and Record harvest opens the create state', async () => {
    const row = makeHarvestRecordDto({ id: 'rec-correct' });
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(false);
    mockRecords.set([row]);
    mockCanRecord.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const correctBtn = fixture.debugElement.query(
      By.css('app-table p-button[icon="pi pi-pencil"]'),
    );
    expect(correctBtn).toBeTruthy();
    correctBtn.triggerEventHandler('onClick');
    fixture.detectChanges();

    expect(fixture.componentInstance['dialogVisible']()).toBe(true);
    expect(fixture.componentInstance['correctingRecord']()).toBe(row);

    const recordBtn = fixture.debugElement.query(
      By.css('app-filter p-button[appFilterActions][icon="pi pi-plus"]'),
    );
    expect(recordBtn).toBeTruthy();
    recordBtn.triggerEventHandler('onClick');
    fixture.detectChanges();

    expect(fixture.componentInstance['dialogVisible']()).toBe(true);
    expect(fixture.componentInstance['correctingRecord']()).toBeNull();
  });

  it('page change calls setPage', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(false);
    mockRecords.set([makeHarvestRecordDto()]);
    mockTotalCount.set(50);
    mockPageIndex.set(0);
    mockPageSize.set(DEFAULT_PAGE_SIZE);
    fixture.detectChanges();
    await fixture.whenStable();

    const paginationDe = fixture.debugElement.query(By.directive(AppPaginationComponent));
    expect(paginationDe).toBeTruthy();
    const paginationComp = paginationDe.injector.get(AppPaginationComponent);
    paginationComp.pageChange.emit({ pageIndex: 1, pageSize: 25, first: 25 });
    fixture.detectChanges();

    expect(fakeService.setPage).toHaveBeenCalledWith({ pageIndex: 0, pageSize: 25, first: 0 });
  });

  it('shows the notice banner with severity by kind and clears it on close', async () => {
    mockNotice.set({
      kind: 'seasonClosed',
      status: 409,
      traceId: 'tr-notice-01',
      fieldErrors: {},
      gradeLineErrors: {},
      gradesErrors: [],
      balanceErrors: [],
      formErrors: ['Mùa vụ đã đóng'],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Mùa vụ đã đóng');
    expect(fixture.nativeElement.outerHTML).not.toContain('tr-notice-01');

    const noticeDe = fixture.debugElement.query(By.directive(Message));
    expect(noticeDe).toBeTruthy();
    expect(noticeDe.componentInstance.severity).toBe('warn');

    noticeDe.componentInstance.onClose.emit({ originalEvent: new Event('click') });
    expect(fakeService.clearNotice).toHaveBeenCalled();
  });

  it('Record harvest opens the dialog in create mode', async () => {
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockCanRecord.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const recordBtn = fixture.debugElement.query(
      By.css('app-filter p-button[appFilterActions][icon="pi pi-plus"]'),
    );
    expect(recordBtn).toBeTruthy();
    recordBtn.triggerEventHandler('onClick');
    fixture.detectChanges();
    await fixture.whenStable();

    const dialogDebug = fixture.debugElement.query(By.directive(HarvestRecordDialog));
    expect(dialogDebug).not.toBeNull();
    if (!dialogDebug) {
      return;
    }
    const dialogComponent = dialogDebug.injector.get(HarvestRecordDialog);
    expect(dialogComponent.visible()).toBe(true);
    expect(dialogComponent.record()).toBeNull();
  });

  it('Correct opens the dialog with the row record', async () => {
    const row = makeHarvestRecordDto({ id: 'rec-row-correct' });
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(false);
    mockRecords.set([row]);
    fixture.detectChanges();
    await fixture.whenStable();

    const tableRows = fixture.debugElement.queryAll(By.css('tbody tr'));
    expect(tableRows.length).toBe(1);
    const rowElement = tableRows[0];
    if (!rowElement) {
      return;
    }
    const correctBtn = rowElement.query(By.css('p-button[icon="pi pi-pencil"]'));
    expect(correctBtn).toBeTruthy();
    correctBtn.triggerEventHandler('onClick');
    fixture.detectChanges();
    await fixture.whenStable();

    const dialogDebug = fixture.debugElement.query(By.directive(HarvestRecordDialog));
    expect(dialogDebug).not.toBeNull();
    if (!dialogDebug) {
      return;
    }
    const dialogComponent = dialogDebug.injector.get(HarvestRecordDialog);
    expect(dialogComponent.visible()).toBe(true);
    expect(dialogComponent.record()).toEqual(row);
  });

  it('closing the dialog keeps the page state', async () => {
    const row = makeHarvestRecordDto({ id: 'rec-keep-state' });
    mockOrchardState.set('ready');
    mockSelectedSeasonId.set('s-01');
    mockRecordsLoading.set(false);
    mockRecords.set([row]);
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance;
    component['openCorrect'](row);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['dialogVisible']()).toBe(true);
    expect(component['correctingRecord']()).toBe(row);

    const dialogDebug = fixture.debugElement.query(By.directive(HarvestRecordDialog));
    expect(dialogDebug).not.toBeNull();
    if (!dialogDebug) {
      return;
    }
    const dialogComponent = dialogDebug.injector.get(HarvestRecordDialog);
    expect(dialogComponent.visible()).toBe(true);

    dialogComponent.visible.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['dialogVisible']()).toBe(false);
    expect(component['correctingRecord']()).toBe(row);
  });
});
