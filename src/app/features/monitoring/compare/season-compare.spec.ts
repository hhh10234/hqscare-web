import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CropSeasonComparisonDto,
  SeasonBadgeRegistry,
  SeasonCompareError,
  SeasonOption,
  ZoneOption,
} from '@core/monitoring/models/season-compare.model';
import { MonitoringDevSampleService } from '@core/monitoring/services/monitoring-dev-sample.service';
import { SeasonCompareService } from './services/season-compare.service';
import { SeasonCompare } from './season-compare';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('SeasonCompare Page', () => {
  let fixture: ComponentFixture<SeasonCompare>;
  let component: SeasonCompare;

  let isAuthorizedSignal: ReturnType<typeof signal<boolean>>;
  let zonesSignal: ReturnType<typeof signal<readonly ZoneOption[]>>;
  let selectedZoneIdSignal: ReturnType<typeof signal<string | null>>;
  let seasonsSignal: ReturnType<typeof signal<readonly SeasonOption[]>>;
  let selectedSeasonIdsSignal: ReturnType<typeof signal<readonly string[]>>;
  let loadingSignal: ReturnType<typeof signal<boolean>>;
  let errorSignal: ReturnType<typeof signal<SeasonCompareError | null>>;
  let comparisonSignal: ReturnType<typeof signal<CropSeasonComparisonDto | null>>;
  let badgeRegistrySignal: ReturnType<typeof signal<SeasonBadgeRegistry>>;
  let isSampleActiveSignal: ReturnType<typeof signal<boolean>>;

  let mockService: {
    isAuthorized: typeof isAuthorizedSignal;
    zones: typeof zonesSignal;
    selectedZoneId: typeof selectedZoneIdSignal;
    seasons: typeof seasonsSignal;
    selectedSeasonIds: typeof selectedSeasonIdsSignal;
    loading: typeof loadingSignal;
    error: typeof errorSignal;
    failedRead: ReturnType<typeof signal<'zones' | 'seasons' | undefined>>;
    comparison: typeof comparisonSignal;
    badgeRegistry: typeof badgeRegistrySignal;
    selectZone: ReturnType<typeof vi.fn>;
    toggleSeason: ReturnType<typeof vi.fn>;
    compareSeasons: ReturnType<typeof vi.fn>;
    loadZones: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };

  let mockDevSampleService: {
    isDev: boolean;
    isSampleModeActive: typeof isSampleActiveSignal;
    toggleSampleMode: ReturnType<typeof vi.fn>;
    disableSampleMode: ReturnType<typeof vi.fn>;
  };

  const mockComparisonData: CropSeasonComparisonDto = {
    orchardId: 'orchard-1',
    orchardName: 'Grand Orchard',
    zoneId: 'z-1',
    zoneName: 'Zone Alpha',
    seasons: [
      {
        cropSeasonId: 's-1',
        seasonName: 'Spring 2025',
        variety: 'Ri6',
        startDate: '2025-01-01',
        endDate: '2025-06-30',
        status: 'Completed',
        yieldMetrics: {
          totalActualYieldKg: 25000,
        },
        financialMetrics: {
          totalRecordedLaborCost: 20000000,
          totalVerifiedConsumableCost: 15000000,
          totalDirectExpenses: 5000000,
          totalRecordedRevenue: 80000000,
          estimatedOperationalCost: 40000000,
          estimatedMargin: 40000000,
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
          unrecordedLaborTasksCount: 0,
        },
      },
      {
        cropSeasonId: 's-2',
        seasonName: 'Spring 2026',
        variety: 'Ri6',
        startDate: '2026-01-01',
        endDate: null,
        status: 'Active',
        yieldMetrics: {
          totalActualYieldKg: 30000,
        },
        financialMetrics: {
          totalRecordedLaborCost: 22000000,
          totalVerifiedConsumableCost: 18000000,
          totalDirectExpenses: 6000000,
          totalRecordedRevenue: 90000000,
          estimatedOperationalCost: 46000000,
          estimatedMargin: 44000000,
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
          unrecordedLaborTasksCount: 0,
        },
      },
    ],
  };

  beforeEach(async () => {
    isAuthorizedSignal = signal<boolean>(true);
    zonesSignal = signal<readonly ZoneOption[]>([{ id: 'z-1', name: 'Zone Alpha' }]);
    selectedZoneIdSignal = signal<string | null>('z-1');
    seasonsSignal = signal<readonly SeasonOption[]>([
      {
        id: 's-1',
        name: 'Spring 2025',
        variety: 'Ri6',
        status: 'Completed',
        startDate: '2025-01-01',
        endDate: '2025-06-30',
      },
      {
        id: 's-2',
        name: 'Spring 2026',
        variety: 'Ri6',
        status: 'Active',
        startDate: '2026-01-01',
        endDate: null,
      },
    ]);
    selectedSeasonIdsSignal = signal<readonly string[]>(['s-1', 's-2']);
    loadingSignal = signal<boolean>(false);
    errorSignal = signal<SeasonCompareError | null>(null);
    comparisonSignal = signal<CropSeasonComparisonDto | null>(null);
    badgeRegistrySignal = signal<SeasonBadgeRegistry>(new Map<string, string>());

    isSampleActiveSignal = signal<boolean>(false);

    mockService = {
      isAuthorized: isAuthorizedSignal,
      zones: zonesSignal,
      selectedZoneId: selectedZoneIdSignal,
      seasons: seasonsSignal,
      selectedSeasonIds: selectedSeasonIdsSignal,
      loading: loadingSignal,
      error: errorSignal,
      failedRead: signal<'zones' | 'seasons' | undefined>(undefined),
      comparison: comparisonSignal,
      badgeRegistry: badgeRegistrySignal,
      selectZone: vi.fn(),
      toggleSeason: vi.fn(),
      compareSeasons: vi.fn(),
      loadZones: vi.fn(),
      clear: vi.fn(),
    };

    mockDevSampleService = {
      isDev: true,
      isSampleModeActive: isSampleActiveSignal,
      toggleSampleMode: vi.fn(),
      disableSampleMode: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [SeasonCompare],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
        { provide: MonitoringDevSampleService, useValue: mockDevSampleService },
      ],
    })
      .overrideComponent(SeasonCompare, {
        set: {
          providers: [{ provide: SeasonCompareService, useValue: mockService }],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(SeasonCompare);
    component = fixture.componentInstance;
  });

  it('renders unauthorized banner when role check fails', () => {
    isAuthorizedSignal.set(false);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.data-unauthorized-banner');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('Access restricted to Orchard Owner role.');
  });

  it('renders the authorized selector without any manual refresh control', () => {
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    expect(
      compiled.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(compiled.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    expect(compiled.querySelector('.data-unauthorized-banner')).toBeFalsy();
    expect(compiled.textContent).toContain('Season Compare');
    expect(compiled.querySelector('app-season-compare-selector')).toBeTruthy();
  });

  it('renders error notification banner when error is present', () => {
    errorSignal.set({
      kind: 'http',
      message: 'Could not load comparison data.',
    });
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.data-error-banner');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('Could not load comparison data.');
    expect(banner.querySelector('button')).toBeNull();
    expect(selectedSeasonIdsSignal()).toEqual(['s-1', 's-2']);
  });

  it('retries only the failed zone or season lookup, never the comparison', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    mockService.loadZones.mockClear();
    errorSignal.set({ kind: 'http', message: 'Offline' });
    mockService.failedRead.set('zones');
    await fixture.whenStable();
    const retry = root.querySelector<HTMLButtonElement>('.data-error-banner button');
    expect(retry?.textContent?.trim()).toBe('Retry');
    retry?.click();
    expect(mockService.loadZones).toHaveBeenCalledTimes(1);
    expect(mockService.selectZone).not.toHaveBeenCalled();
    mockService.failedRead.set('seasons');
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('.data-error-banner button')?.click();
    expect(mockService.selectZone).toHaveBeenCalledExactlyOnceWith('z-1');
    expect(mockService.loadZones).toHaveBeenCalledTimes(1);
    expect(mockService.compareSeasons).not.toHaveBeenCalled();
    isAuthorizedSignal.set(false);
    await fixture.whenStable();
    expect(root.querySelector('.data-error-banner')).toBeNull();
  });

  it('renders loading spinner when loading with no comparison data', () => {
    loadingSignal.set(true);
    fixture.detectChanges();

    const spinner = fixture.nativeElement.querySelector('.data-loading-spinner');
    expect(spinner).toBeTruthy();
    expect(spinner.textContent).toContain('Loading season comparison...');
  });

  it('keeps season facts in one column with reading guidance before the unchanged detail table', async () => {
    comparisonSignal.set(mockComparisonData);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const results = root.querySelector('.data-results-section');
    const help = results?.querySelector('[data-compare-reading-help]');
    const facts = results?.querySelector('[data-compare-facts]');
    const table = results?.querySelector('app-season-compare-table');
    expect(help?.textContent).toContain(
      'Read each season’s figures below. Open a chart if you want to compare the bars.',
    );
    expect(help?.compareDocumentPosition(facts ?? root)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(facts?.classList.contains('grid-cols-1')).toBe(true);
    expect(facts?.classList.contains('lg:grid-cols-2')).toBe(false);
    expect(facts?.compareDocumentPosition(table ?? root)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(facts?.querySelectorAll('[data-yield-season]')).toHaveLength(2);
    expect(facts?.querySelectorAll('[data-financial-season]')).toHaveLength(2);
  });

  it('renders charts and table when comparison data is available', () => {
    comparisonSignal.set(mockComparisonData);
    fixture.detectChanges();

    const results = fixture.nativeElement.querySelector('.data-results-section');
    expect(results).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-season-compare-yield-chart')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-season-compare-financial-chart')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-season-compare-table')).toBeTruthy();
  });

  it('delegates user actions to the service', () => {
    fixture.detectChanges();

    component.onZoneChange('z-2');
    expect(mockService.selectZone).toHaveBeenCalledWith('z-2');

    component.onSeasonToggle('s-3');
    expect(mockService.toggleSeason).toHaveBeenCalledWith('s-3');

    component.onCompare();
    expect(mockService.compareSeasons).toHaveBeenCalled();

    expect(mockService.loadZones).toHaveBeenCalled();
  });

  it('renders synthetic sample comparison data when sample mode is active and comparison is empty', () => {
    isSampleActiveSignal.set(true);
    comparisonSignal.set(null);
    fixture.detectChanges();

    const results = fixture.nativeElement.querySelector('.data-results-section');
    expect(results).toBeTruthy();
    expect(component.effectiveComparedSeasons().length).toBe(3);
    expect(component.effectiveComparedSeasons()[0].seasonName).toBe('Vụ Mùa 2024');
  });

  it('handles sample zone change, season toggle and compare in sample mode', () => {
    isSampleActiveSignal.set(true);
    fixture.detectChanges();

    component.onZoneChange('dev-zone-02');
    expect(component.sampleSelectedZoneId()).toBe('dev-zone-02');
    expect(component.sampleSelectedSeasonIds()).toEqual(['season-2024', 'season-2025']);

    // Toggle new season
    component.onSeasonToggle('season-2026');
    expect(component.sampleSelectedSeasonIds()).toContain('season-2026');

    // Toggle existing season when length > 2
    component.onSeasonToggle('season-2026');
    expect(component.sampleSelectedSeasonIds()).not.toContain('season-2026');

    // Toggle existing season when length <= 2 (min 2 seasons enforced)
    component.onSeasonToggle('season-2025');
    expect(component.sampleSelectedSeasonIds()).toContain('season-2025');

    // onCompare in sample mode is noop
    mockService.compareSeasons.mockClear();
    component.onCompare();
    expect(mockService.compareSeasons).not.toHaveBeenCalled();

    const root: HTMLElement = fixture.nativeElement;
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    expect(component.sampleSelectedSeasonIds()).toEqual(['season-2024', 'season-2025']);
  });

  it('handles sample mode entry by clearing live service and exit by reloading live zones (R1)', () => {
    isSampleActiveSignal.set(false);
    fixture.detectChanges();

    // Transition: enter sample mode
    isSampleActiveSignal.set(true);
    fixture.detectChanges();

    expect(mockService.clear).toHaveBeenCalled();

    // Transition: exit sample mode
    mockService.loadZones.mockClear();
    isSampleActiveSignal.set(false);
    fixture.detectChanges();

    expect(mockService.loadZones).toHaveBeenCalled();
  });
});
