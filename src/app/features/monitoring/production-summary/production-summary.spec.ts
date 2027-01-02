import { signal } from '@angular/core';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Params, Router } from '@angular/router';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  NormalizedProductionSummary,
  ProductionSummaryError,
} from '@core/monitoring/models/production-summary.model';
import { SYNTHETIC_SUMMARY_AVAILABLE_SEASONS } from '@core/monitoring/fixtures/monitoring-synthetic-data';
import { MonitoringDevSampleService } from '@core/monitoring/services/monitoring-dev-sample.service';
import { ProductionSummaryService } from './services/production-summary.service';
import { ProductionSummary } from './production-summary';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('ProductionSummary', () => {
  let fixture: ComponentFixture<ProductionSummary>;
  let component: ProductionSummary;

  const queryParamsSubject = new Subject<Params>();

  const isOwnerSignal = signal<boolean>(true);
  const isCooperativeSignal = signal<boolean>(false);
  const isAuthorizedSignal = signal<boolean>(true);
  const summarySignal = signal<NormalizedProductionSummary | null>(null);
  const loadingSignal = signal<boolean>(false);
  const publishingSignal = signal<boolean>(false);
  const errorSignal = signal<ProductionSummaryError | null>(null);
  const publishSuccessSignal = signal<boolean>(false);
  const modeSignal = signal<'preview' | 'published'>('preview');
  const canPublishSignal = signal<boolean>(true);
  const isSampleActiveSignal = signal<boolean>(false);
  const availableSeasonsSignal = signal<{ id: string; name: string }[]>([]);
  const loadingAvailableSeasonsSignal = signal<boolean>(false);
  const errorAvailableSeasonsSignal = signal<ProductionSummaryError | null>(null);

  const mockService = {
    isOwner: isOwnerSignal,
    isCooperative: isCooperativeSignal,
    isAuthorized: isAuthorizedSignal,
    summary: summarySignal,
    loading: loadingSignal,
    publishing: publishingSignal,
    error: errorSignal,
    publishSuccess: publishSuccessSignal,
    mode: modeSignal,
    canPublish: canPublishSignal,
    availableSeasons: availableSeasonsSignal,
    seasonsLoading: loadingAvailableSeasonsSignal,
    seasonsError: errorAvailableSeasonsSignal,
    loadSummary: vi.fn().mockResolvedValue(undefined),
    publishSummary: vi.fn().mockResolvedValue(true),
    loadAvailableSeasons: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
    clearSelection: vi.fn(),
  };

  const mockDevSampleService = {
    isDev: true,
    isSampleModeActive: isSampleActiveSignal,
    toggleSampleMode: vi.fn(),
    disableSampleMode: vi.fn(),
  };

  const mockRouter = {
    navigate: vi.fn().mockResolvedValue(true),
  };

  const mockSummaryData: NormalizedProductionSummary = {
    cropSeasonId: '90fb78bd-2051-44f1-94c3-6aa982b04099',
    seasonName: 'Summer 2026',
    orchardId: 'orchard-1',
    orchardName: 'Sunny Orchard',
    zoneId: 'zone-2',
    zoneName: 'Central Zone',
    totalYield: 50000,
    isPublished: false,
    publicationDate: null,
    publishedAt: null,
    harvestRecordsCount: 18,
  };

  beforeEach(async () => {
    isOwnerSignal.set(true);
    isCooperativeSignal.set(false);
    isAuthorizedSignal.set(true);
    summarySignal.set(null);
    loadingSignal.set(false);
    publishingSignal.set(false);
    errorSignal.set(null);
    publishSuccessSignal.set(false);
    modeSignal.set('preview');
    canPublishSignal.set(true);
    isSampleActiveSignal.set(false);
    availableSeasonsSignal.set([]);
    loadingAvailableSeasonsSignal.set(false);
    errorAvailableSeasonsSignal.set(null);
    vi.clearAllMocks();

    await TestBed.configureTestingModule({
      imports: [ProductionSummary],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams: queryParamsSubject.asObservable(),
            snapshot: { queryParams: {} },
          },
        },
        {
          provide: Router,
          useValue: mockRouter,
        },
        {
          provide: MonitoringDevSampleService,
          useValue: mockDevSampleService,
        },
      ],
    })
      .overrideComponent(ProductionSummary, {
        set: {
          providers: [{ provide: ProductionSummaryService, useValue: mockService }],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ProductionSummary);
    component = fixture.componentInstance;
  });

  it('keeps exact-code lookup secondary and collapsed while preserving selection, Enter and loading guards', async () => {
    const seasonId = mockSummaryData.cropSeasonId;
    availableSeasonsSignal.set([{ id: seasonId, name: 'Season available by name' }]);
    component.inputSeasonId.set(seasonId);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const lookup = root.querySelector<HTMLDetailsElement>('[data-season-code-lookup]');
    expect(lookup).not.toBeNull();
    expect(lookup?.open).toBe(false);
    expect(lookup?.querySelector('summary')?.textContent).toContain('Find by season code');
    expect(root.querySelector('.data-season-select')).not.toBeNull();
    const input = lookup?.querySelector<HTMLInputElement>('#summary-season-code');
    expect(input?.value).toBe(seasonId);
    lookup?.setAttribute('open', '');
    input?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(mockRouter.navigate).toHaveBeenCalledExactlyOnceWith(
      [],
      expect.objectContaining({ queryParams: { cropSeasonId: seasonId } }),
    );
    expect(mockService.loadSummary).not.toHaveBeenCalled();
    expect(mockService.publishSummary).not.toHaveBeenCalled();
    loadingSignal.set(true);
    await fixture.whenStable();
    expect(lookup?.querySelector<HTMLButtonElement>('.data-load-btn')?.disabled).toBe(true);
    expect(input?.value).toBe(seasonId);
    expect(lookup?.open).toBe(true);
  });

  it('shows only the exact no-harvest response as informational with collapsed diagnostics', () => {
    errorSignal.set({
      kind: 'http',
      status: 400,
      errorCode: API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords,
      message: 'No harvest records. Support reference: example-reference',
    });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const info = root.querySelector('.data-no-harvest');
    expect(info?.classList.contains('p-message-info')).toBe(true);
    expect(info?.textContent).toContain('This season has no harvest data yet');
    expect(info?.textContent).toContain('Choose another season to view its report.');
    const details = info?.querySelector('details');
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain('example-reference');
    expect(root.querySelector('.data-error-banner')).toBeNull();
    expect(root.querySelector('.data-retry-btn')).toBeNull();
    expect(root.querySelector('.data-empty-prompt')).toBeNull();
    expect(mockService.loadSummary).not.toHaveBeenCalled();
  });

  it('refreshes the same season from the informational no-harvest state', async () => {
    const seasonId = mockSummaryData.cropSeasonId;
    fixture.componentRef.injector.get(ActivatedRoute).snapshot.queryParams['cropSeasonId'] =
      seasonId;
    await fixture.whenStable();
    queryParamsSubject.next({ cropSeasonId: seasonId });
    expect(mockService.loadSummary).toHaveBeenCalledTimes(1);
    errorSignal.set({
      kind: 'http',
      status: 400,
      errorCode: API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords,
    });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const refresh = root.querySelector<HTMLButtonElement>('.data-no-harvest .data-refresh-summary');
    expect(refresh?.textContent).toContain('Refresh production report');
    expect(refresh?.classList.contains('min-h-[44px]')).toBe(true);
    refresh?.click();
    await fixture.whenStable();
    expect(mockService.loadSummary).toHaveBeenCalledTimes(2);
    expect(mockService.loadSummary).toHaveBeenLastCalledWith(seasonId);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
    expect(mockService.publishSummary).not.toHaveBeenCalled();
  });

  it('keeps real errors and their retry handler for every nonmatching response', () => {
    const cases: ProductionSummaryError[] = [
      { kind: 'http', status: 400, errorCode: 'Other.Code' },
      {
        kind: 'http',
        status: 403,
        errorCode: API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords,
      },
      { kind: 'http', status: 0 },
      { kind: 'http', status: 500 },
      {
        kind: 'authorization',
        status: 400,
        errorCode: API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords,
      },
    ];
    component.inputSeasonId.set('90fb78bd-2051-44f1-94c3-6aa982b04124');
    const root: HTMLElement = fixture.nativeElement;
    for (const error of cases) {
      errorSignal.set({ ...error, message: 'Preserved error details' });
      fixture.detectChanges();
      expect(root.querySelector('.data-no-harvest')).toBeNull();
      expect(root.querySelector('.data-error-banner')?.classList.contains('p-message-error')).toBe(
        true,
      );
      expect(root.textContent).toContain('Preserved error details');
      const retry = root.querySelector<HTMLButtonElement>('.data-retry-btn');
      expect(retry).toBeTruthy();
      retry?.click();
      expect(mockService.loadSummary).toHaveBeenLastCalledWith(
        '90fb78bd-2051-44f1-94c3-6aa982b04124',
      );
    }
    expect(mockService.loadSummary).toHaveBeenCalledTimes(cases.length);
  });

  it('renders page header with title', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Production Summary');
  });

  it('clears the selected season when browser history returns to the unfiltered view', () => {
    fixture.detectChanges();
    queryParamsSubject.next({ cropSeasonId: '90fb78bd-2051-44f1-94c3-6aa982b04099' });
    queryParamsSubject.next({ view: 'keep' });
    expect(mockService.clearSelection).toHaveBeenCalledOnce();
    expect(component.inputSeasonId()).toBe('');
  });

  it('subscribes to route queryParams and triggers loadSummary when cropSeasonId is provided', () => {
    fixture.detectChanges();
    queryParamsSubject.next({ cropSeasonId: '90fb78bd-2051-44f1-94c3-6aa982b04099' });

    expect(component.inputSeasonId()).toBe('90fb78bd-2051-44f1-94c3-6aa982b04099');
    expect(mockService.loadSummary).toHaveBeenCalledWith('90fb78bd-2051-44f1-94c3-6aa982b04099');
  });

  it('renders loading skeleton when loading is true', () => {
    loadingSignal.set(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-loading-skeleton')).toBeTruthy();
  });

  it('renders error banner and retry button when error is set', () => {
    errorSignal.set({
      kind: 'http',
      status: 500,
      message: 'Failed to fetch production summary',
    });
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    const banner = compiled.querySelector('.data-error-banner');
    expect(banner).toBeTruthy();
    expect(banner?.textContent).toContain('Failed to fetch production summary');

    component.inputSeasonId.set('90fb78bd-2051-44f1-94c3-6aa982b04099');
    const retryBtn = compiled.querySelector('.data-retry-btn');
    expect(retryBtn).toBeTruthy();
    retryBtn.click();

    expect(mockService.loadSummary).toHaveBeenCalledWith('90fb78bd-2051-44f1-94c3-6aa982b04099');
  });

  it('renders empty prompt when no summary is loaded and not loading/error', () => {
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('.data-empty-prompt')).toBeTruthy();
    expect(compiled.textContent).toContain('Choose a season to view its production report');
  });

  it('renders the details when summary is populated', () => {
    summarySignal.set(mockSummaryData);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('app-production-summary-details')).toBeTruthy();
    expect(compiled.querySelector('.data-empty-prompt')).toBeFalsy();
  });

  it('keeps readable guidance and report facts without removed grade plots or opening code lookup', async () => {
    summarySignal.set(mockSummaryData);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('header p')?.classList.contains('text-lg')).toBe(true);
    const details = root.querySelector('app-production-summary-details');
    const grades = root.querySelector('app-production-summary-yield-chart');
    expect(details).not.toBeNull();
    expect(details?.querySelector('[data-summary-facts]')).not.toBeNull();
    expect(grades).toBeNull();
    expect(root.querySelector<HTMLDetailsElement>('[data-season-code-lookup]')?.open).toBe(false);
    expect(mockService.publishSummary).not.toHaveBeenCalled();
  });

  it('delegates publishTriggered event to service.publishSummary', () => {
    summarySignal.set(mockSummaryData);
    fixture.detectChanges();

    component.onPublishTriggered('90fb78bd-2051-44f1-94c3-6aa982b04099');
    expect(mockService.publishSummary).toHaveBeenCalledWith('90fb78bd-2051-44f1-94c3-6aa982b04099');
  });

  it('labels the season selector and code lookup without removing the secondary path', async () => {
    availableSeasonsSignal.set([
      { id: '90fb78bd-2051-44f1-94c3-6aa982b04099', name: 'Summer 2026' },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('label[for="summary-season"]')?.textContent).toContain(
      'Report crop season',
    );
    expect(element.querySelector('#summary-season[role="combobox"]')).not.toBeNull();
    const input = element.querySelector<HTMLInputElement>('#summary-season-code');
    expect(element.querySelector('label[for="summary-season-code"]')?.textContent).toContain(
      'Find a report by season code',
    );
    expect(input?.getAttribute('aria-describedby')).toBe('summary-season-code-help');
    expect(element.querySelector('#summary-season-code-help')?.textContent).toContain(
      'If you already have a season code',
    );
  });

  it('opens a report through the visible code lookup button and Enter key', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const input = element.querySelector<HTMLInputElement>('#summary-season-code');
    const button = element.querySelector<HTMLButtonElement>('.data-load-btn');
    if (!input || !button) throw new Error('Missing code lookup controls');
    expect(button.disabled).toBe(true);
    input.value = '90fb78bd-2051-44f1-94c3-6aa982b04123';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(button.textContent).toContain('View production report');
    expect(button.disabled).toBe(false);
    button.click();
    expect(mockRouter.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { cropSeasonId: '90fb78bd-2051-44f1-94c3-6aa982b04123' },
      }),
    );
    mockRouter.navigate.mockClear();
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    expect(mockRouter.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { cropSeasonId: '90fb78bd-2051-44f1-94c3-6aa982b04123' },
      }),
    );
    expect(mockService.publishSummary).not.toHaveBeenCalled();
  });

  it('waits for Load or Enter after editing a manual season ID in the shared filter', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const filterPanel = fixture.debugElement.query(By.directive(AppFilterComponent));
    const input: HTMLInputElement = filterPanel.query(By.css('.data-season-input')).nativeElement;
    const loadButton: HTMLButtonElement = filterPanel.query(By.css('.data-load-btn')).nativeElement;
    const manualId = '90fb78bd-2051-44f1-94c3-6aa982b04123';
    expect(loadButton.disabled).toBe(true);
    input.value = ` ${manualId} `;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(loadButton.disabled).toBe(false);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
    expect(mockService.loadSummary).not.toHaveBeenCalled();

    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));

    expect(mockRouter.navigate).toHaveBeenCalledExactlyOnceWith([], {
      relativeTo: expect.anything(),
      queryParams: { cropSeasonId: manualId },
      queryParamsHandling: 'merge',
      preserveFragment: true,
    });
    queryParamsSubject.next({ cropSeasonId: manualId });
    queryParamsSubject.next({ cropSeasonId: manualId });
    expect(mockService.loadSummary).toHaveBeenCalledExactlyOnceWith(manualId);

    mockRouter.navigate.mockClear();
    input.value = 'malformed-id';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    loadButton.click();
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('navigates immediately on a season dropdown selection in the shared filter', () => {
    const listedSeason = { id: mockSummaryData.cropSeasonId, name: mockSummaryData.seasonName };
    availableSeasonsSignal.set([listedSeason]);
    fixture.detectChanges();
    const filterPanel = fixture.debugElement.query(By.directive(AppFilterComponent));
    const select = filterPanel.query(By.css('.data-season-select'));

    select.triggerEventHandler('ngModelChange', listedSeason.id);

    expect(mockRouter.navigate).toHaveBeenCalledExactlyOnceWith([], {
      relativeTo: expect.anything(),
      queryParams: { cropSeasonId: listedSeason.id },
      queryParamsHandling: 'merge',
      preserveFragment: true,
    });
    expect(mockService.loadSummary).not.toHaveBeenCalled();
  });

  it('renders synthetic sample data when sample mode is active even if summary is null', () => {
    isSampleActiveSignal.set(true);
    summarySignal.set(null);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('app-production-summary-details')).toBeTruthy();
    expect(component.effectiveSummary()?.seasonName).toContain('Mùa Xoài Cát Hòa Lộc 2026');
  });

  it('suppresses live publishSummary mutation and executes local sample publish when sample mode is active', () => {
    isSampleActiveSignal.set(true);
    fixture.detectChanges();

    expect(component.samplePublished()).toBe(false);
    expect(component.canPublish()).toBe(true);

    component.onPublishTriggered('00000000-0000-0000-0000-000000000001');
    expect(mockService.publishSummary).not.toHaveBeenCalled();
    expect(component.samplePublished()).toBe(true);
    expect(component.canPublish()).toBe(false);
    expect(component.effectiveSummary()?.isPublished).toBe(true);
    expect(component.effectiveSummary()?.seasonName).toContain(
      '(Sample Published - Local Preview Only)',
    );
  });

  it('renders season discovery loading state', () => {
    loadingAvailableSeasonsSignal.set(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Loading available seasons...');
  });

  it('renders season discovery error state and retries on button click', () => {
    errorAvailableSeasonsSignal.set({
      kind: 'http',
      status: 500,
      message: 'Failed to discover crop seasons',
    });
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Failed to discover crop seasons');

    const retrySeasonsBtn = compiled.querySelector('.data-retry-seasons-btn');
    expect(retrySeasonsBtn).toBeTruthy();
    retrySeasonsBtn.click();
    expect(mockService.loadAvailableSeasons).toHaveBeenCalled();
  });

  it('handles sample season selection, sample search, and suppresses retries in sample mode', () => {
    isSampleActiveSignal.set(true);
    fixture.detectChanges();

    // Select second synthetic season (published)
    const publishedSeasonId = SYNTHETIC_SUMMARY_AVAILABLE_SEASONS[1].id;
    component.onSeasonSelect(publishedSeasonId);
    expect(component.sampleSelectedSeasonId()).toBe(publishedSeasonId);
    expect(component.effectiveSummary()?.isPublished).toBe(true);

    // Select null -> noop
    component.onSeasonSelect(null);
    expect(component.sampleSelectedSeasonId()).toBe(publishedSeasonId);

    // Search in sample mode
    const draftSeasonId = SYNTHETIC_SUMMARY_AVAILABLE_SEASONS[0].id;
    component.inputSeasonId.set(draftSeasonId);
    component.onSearch();
    expect(component.sampleSelectedSeasonId()).toBe(draftSeasonId);

    // Retries in sample mode are noops
    mockService.loadAvailableSeasons.mockClear();
    mockService.loadSummary.mockClear();
    component.onRetrySeasons();
    component.onRetry();
    expect(mockService.loadAvailableSeasons).not.toHaveBeenCalled();
    expect(mockService.loadSummary).not.toHaveBeenCalled();
  });

  it('resolves season discovery error message correctly', () => {
    expect(component.getSeasonsErrorMessage('Direct error string')).toBe('Direct error string');
    expect(component.getSeasonsErrorMessage({ message: 'Object error message' })).toBe(
      'Object error message',
    );
    expect(component.getSeasonsErrorMessage(null)).toBe('');
    expect(component.getSeasonsErrorMessage(42)).toBe('');
  });

  it('handles sample mode entry by clearing live service and sample mode exit by reloading live context (R1)', () => {
    // Initial state: live mode
    isSampleActiveSignal.set(false);
    fixture.detectChanges();

    // Transition: enter sample mode
    isSampleActiveSignal.set(true);
    fixture.detectChanges();

    expect(mockService.clear).toHaveBeenCalled();
    expect(component.samplePublished()).toBe(false);

    // Transition: exit sample mode
    mockService.loadAvailableSeasons.mockClear();
    isSampleActiveSignal.set(false);
    fixture.detectChanges();

    expect(mockService.loadAvailableSeasons).toHaveBeenCalled();
  });
});
