import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { CropSeasonProductionResultsResponse as CropSeasonProductionResultsDto } from '@api/models/crop-season-production-results-response';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardContextData } from '@core/orchard-context/services/orchard-context.service';
import { SeasonResultsService } from './season-results.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const seasonsUrl = '/api/crop-seasons';
const resultsUrl = (id: string): string => `/api/crop-seasons/${id}/results`;

/**
 * Builds a crop season summary DTO fixture for tests.
 * @param overrides - Optional property overrides.
 * @returns {CropSeasonSummaryDto} Populated summary DTO.
 */
function makeSeasonSummary(overrides: Partial<CropSeasonSummaryDto> = {}): CropSeasonSummaryDto {
  return {
    id: 's1',
    seasonName: 'Mùa Xoài 2026',
    zoneName: 'Khu A',
    varietyName: 'Xoài Cát Chu',
    startDate: '2026-03-01',
    status: 'Active',
    ...overrides,
  };
}

/**
 * Builds a crop season production results DTO fixture with all required fields.
 * @param overrides - Optional property overrides.
 * @returns {CropSeasonProductionResultsDto} Populated production results DTO.
 */
function makeResults(
  overrides: Partial<CropSeasonProductionResultsDto> = {},
): CropSeasonProductionResultsDto {
  return {
    cropSeasonId: 's1',
    seasonName: 'Mùa Xoài 2026',
    zoneId: 'z1',
    zoneName: 'Khu A',
    varietyId: 'v1',
    varietyName: 'Xoài Cát Chu',
    status: 'Active',
    startDate: '2026-03-01',
    endDate: null,
    asOfDate: '2026-11-27',
    isProvisional: true,
    hasHarvest: true,
    yield: {
      harvestRecordCount: 5,
      totalYieldKg: 1000,
      estimatedDiscardedQuantityKg: 100,
    },
    financials: {
      recordedRevenue: 50000000,
      revenueTransactionCount: 4,
      verifiedConsumableCost: 10000000,
      hasUnknownConsumableCost: false,
      recordedLaborCost: 8000000,
      unrecordedLaborTaskCount: 0,
      hasUnrecordedLaborCost: false,
      directExpenses: 2000000,
      hasInconsistentCostAttribution: false,
      estimatedOperationalCost: 20000000,
      estimatedMargin: 30000000,
    },
    toolPurchaseSpending: {
      periodFrom: '2026-03-01',
      periodTo: '2026-11-27',
      purchaseCount: 2,
      amount: 1500000,
      hasUnknownAmount: false,
    },
    ...overrides,
  };
}

/**
 * Builds a paginated response wrapper with full metadata.
 * @param items - Item list on the page.
 * @param overrides - Optional metadata overrides.
 * @returns Paginated response object.
 */
function page<T>(
  items: T[],
  overrides: Partial<{
    pageNumber: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasPreviousPage: boolean;
    hasNextPage: boolean;
  }> = {},
) {
  const pageNumber = overrides.pageNumber ?? 1;
  const pageSize = overrides.pageSize ?? 100;
  const totalCount = overrides.totalCount ?? items.length;
  const hasNextPage = overrides.hasNextPage ?? false;
  return {
    items,
    metadata: {
      pageNumber,
      pageSize,
      totalCount,
      totalPages: overrides.totalPages ?? (hasNextPage ? pageNumber + 1 : pageNumber),
      hasPreviousPage: overrides.hasPreviousPage ?? pageNumber > 1,
      hasNextPage,
    },
  };
}

describe('SeasonResultsService', () => {
  let service: SeasonResultsService;
  let http: HttpTestingController;

  const auth = {
    sessionEpoch: signal(1),
  };
  const context = {
    data: signal<OrchardContextData | null>(orchard),
    orchardId: signal<string | null>('orchard-1'),
    selectionRevision: signal(0),
    isNoOrchard: signal(false),
    state: signal('READY'),
    ensureInitialized: vi.fn<() => Promise<OrchardContextData | null>>(),
    retry: vi.fn<() => Promise<OrchardContextData | null>>(),
  };

  /**
   * Initializes the service context and satisfies initial seasons query with an Active and Closed season.
   * @returns {Promise<void>} Resolves when ready.
   */
  async function ready(): Promise<void> {
    const pending = service.init();
    const reqSeasons = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    reqSeasons.flush(
      page([
        makeSeasonSummary({ id: 's1', seasonName: 'Mùa 1', status: 'Active' }),
        makeSeasonSummary({ id: 's2', seasonName: 'Mùa 2', status: 'Closed' }),
      ]),
    );
    await pending;
  }

  beforeEach(() => {
    auth.sessionEpoch.set(1);
    context.data.set(orchard);
    context.orchardId.set('orchard-1');
    context.isNoOrchard.set(false);
    context.ensureInitialized.mockReset().mockResolvedValue(orchard);
    context.retry.mockReset().mockResolvedValue(orchard);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: auth },
        { provide: OrchardContextService, useValue: context },
        SeasonResultsService,
      ],
    });

    service = TestBed.inject(SeasonResultsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it.each(['success', 'error'])(
    'discards late A results %s and keeps B loading',
    async (outcome) => {
      const oldLoad = service.selectSeason('s1');
      const old = http.expectOne(resultsUrl('s1'));
      context.orchardId.set('orchard-2');
      const currentLoad = service.selectSeason('s-b');
      const current = http.expectOne(resultsUrl('s-b'));
      if (outcome === 'success') old.flush(makeResults());
      else
        old.flush({ errorCode: 'CropSeason.NotFound' }, { status: 404, statusText: 'Not Found' });
      await oldLoad;
      expect(service.results()).toBeNull();
      expect(service.resultsError()).toBeNull();
      expect(service.selectedSeasonId()).toBe('s-b');
      expect(service.resultsLoading()).toBe(true);
      http.expectNone((request) => request.url === seasonsUrl);
      current.flush(makeResults({ cropSeasonId: 's-b' }));
      await currentLoad;
      expect(service.results()?.cropSeasonId).toBe('s-b');
    },
  );

  it('discards old season pagination without clearing the new lookup spinner', async () => {
    const oldLoad = service.loadSeasons();
    const old = http.expectOne((request) => request.url === seasonsUrl);
    context.orchardId.set('orchard-2');
    const currentLoad = service.loadSeasons();
    const current = http.expectOne((request) => request.url === seasonsUrl);
    expect(current.request.params.get('memberOrchardId')).toBe('orchard-2');
    old.flush(page([makeSeasonSummary()], { hasNextPage: true }));
    await oldLoad;
    expect(service.seasons()).toEqual([]);
    expect(service.seasonsLoading()).toBe(true);
    http.expectNone((request) => request.params.get('pageNumber') === '2');
    current.flush(page([makeSeasonSummary({ id: 's-b' })]));
    await currentLoad;
    expect(service.seasons().map((value) => value.id)).toEqual(['s-b']);
  });

  it('preserves route season through cold orchard selection', async () => {
    context.orchardId.set(null);
    context.ensureInitialized.mockImplementation(async () => {
      context.orchardId.set('orchard-1');
      return orchard;
    });
    const pending = service.init('s1');
    const seasons = await vi.waitFor(() => http.expectOne((request) => request.url === seasonsUrl));
    seasons.flush(page([makeSeasonSummary()]));
    const results = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));
    results.flush(makeResults());
    await pending;
    expect(service.selectedSeasonId()).toBe('s1');
    expect(service.orchardState()).toBe('ready');
  });

  it('loads all crop season pages without a status filter and stops at the page limit', async () => {
    const pending = service.init();
    const req1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    expect(req1.request.params.has('status')).toBe(false);
    expect(req1.request.params.get('pageSize')).toBe('100');
    expect(req1.request.params.get('memberOrchardId')).toBe('orchard-1');
    req1.flush(page([makeSeasonSummary({ id: 's1' })], { pageNumber: 1, hasNextPage: true }));

    const req2 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '2'),
    );
    expect(req2.request.params.has('status')).toBe(false);
    req2.flush(page([makeSeasonSummary({ id: 's2' })], { pageNumber: 2, hasNextPage: false }));
    await pending;

    expect(service.seasons().length).toBe(2);
    expect(service.seasonsTruncated()).toBe(false);
    expect(service.seasonsLoaded()).toBe(true);

    const limitPending = service.loadSeasons();
    for (let p = 1; p <= 10; p++) {
      const req = await vi.waitFor(() =>
        http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === `${p}`),
      );
      expect(req.request.params.has('status')).toBe(false);
      req.flush(
        page([makeSeasonSummary({ id: `page-${p}` })], { pageNumber: p, hasNextPage: true }),
      );
    }
    await limitPending;

    expect(service.seasons().length).toBe(10);
    expect(service.seasonsTruncated()).toBe(true);
  });

  it('does not select a season automatically after loading seasons', async () => {
    await ready();
    expect(service.seasons().length).toBe(2);
    expect(service.selectedSeasonId()).toBeNull();
    expect(service.selectedSeason()).toBeNull();
    expect(service.results()).toBeNull();
    expect(service.resultsLoading()).toBe(false);
  });

  it('sets noOrchard or error when the orchard context is missing', async () => {
    context.ensureInitialized.mockResolvedValueOnce(null);
    context.isNoOrchard.set(true);
    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    expect(service.seasons().length).toBe(0);

    context.retry.mockResolvedValueOnce(null);
    context.isNoOrchard.set(false);
    await service.retryContext();
    expect(service.orchardState()).toBe('error');
  });

  it('calls the results endpoint once with the selected season id', async () => {
    await ready();
    const selectPending = service.selectSeason('s1');
    const req = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));
    expect(req.request.method).toBe('GET');
    expect(service.resultsLoading()).toBe(true);

    const dto = makeResults({ cropSeasonId: 's1' });
    req.flush(dto);
    await selectPending;

    expect(service.results()).toEqual(dto);
    expect(service.resultsLoading()).toBe(false);
    expect(service.resultsError()).toBeNull();
    expect(service.selectedSeason()?.id).toBe('s1');
  });

  it('clears results without calling the API when the selection is cleared', async () => {
    await ready();
    const selectPending = service.selectSeason('s1');
    const req = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));
    req.flush(makeResults({ cropSeasonId: 's1' }));
    await selectPending;
    expect(service.results()).not.toBeNull();

    await service.selectSeason(null);
    expect(service.selectedSeasonId()).toBeNull();
    expect(service.selectedSeason()).toBeNull();
    expect(service.results()).toBeNull();
    expect(service.resultsLoading()).toBe(false);
  });

  it('discards a late response from a previously selected season', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));

    const p2 = service.selectSeason('s2');
    const req2 = await vi.waitFor(() => http.expectOne(resultsUrl('s2')));

    req2.flush(makeResults({ cropSeasonId: 's2', seasonName: 'Season 2' }));
    await p2;
    expect(service.results()?.cropSeasonId).toBe('s2');

    req1.flush(makeResults({ cropSeasonId: 's1', seasonName: 'Season 1' }));
    await p1;
    expect(service.results()?.cropSeasonId).toBe('s2');
  });

  it('discards a late response after the selection is cleared', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));

    const pClear = service.selectSeason(null);
    await pClear;

    req1.flush(makeResults({ cropSeasonId: 's1' }));
    await p1;

    expect(service.selectedSeasonId()).toBeNull();
    expect(service.results()).toBeNull();
    expect(service.resultsLoading()).toBe(false);
  });

  it('resets state and discards responses when the session epoch changes', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));

    auth.sessionEpoch.set(2);
    TestBed.flushEffects();

    req1.flush(makeResults({ cropSeasonId: 's1' }));
    await p1;

    expect(service.selectedSeasonId()).toBeNull();
    expect(service.results()).toBeNull();
    expect(service.orchardState()).toBe('idle');
    expect(service.seasons().length).toBe(0);
  });

  it('clears the selection, sets a notice and reloads seasons on CropSeason.NotFound', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));

    req1.flush(
      { errorCode: 'CropSeason.NotFound', traceId: 't1' },
      { status: 404, statusText: 'Not Found' },
    );

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    reloadReq.flush(page([makeSeasonSummary({ id: 's2' })]));
    await p1;

    expect(service.notice()?.kind).toBe('seasonNotFound');
    expect(service.notice()?.traceId).toBe('t1');
    expect(service.selectedSeasonId()).toBeNull();
    expect(service.results()).toBeNull();
    expect(service.seasons().length).toBe(1);
    expect(service.seasons()[0]?.id).toBe('s2');
  });

  it('keeps the selection and exposes resultsError on other failures', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));

    req1.flush(
      { errorCode: 'InternalError', traceId: 't2' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    await p1;

    expect(service.resultsError()?.kind).toBe('network');
    expect(service.resultsError()?.traceId).toBe('t2');
    expect(service.selectedSeasonId()).toBe('s1');
    expect(service.results()).toBeNull();
    expect(service.resultsLoading()).toBe(false);
  });

  it('reloads the results of the selected season on retry', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));
    req1.flush(
      { errorCode: 'InternalError' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    await p1;

    expect(service.resultsError()).not.toBeNull();

    const retryPending = service.reloadResults();
    const reqRetry = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));
    const dto = makeResults({ cropSeasonId: 's1' });
    reqRetry.flush(dto);
    await retryPending;

    expect(service.results()).toEqual(dto);
    expect(service.resultsError()).toBeNull();
  });

  it('clears the selection when the selected season disappears from a reloaded list', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));
    req1.flush(makeResults({ cropSeasonId: 's1' }));
    await p1;
    expect(service.selectedSeasonId()).toBe('s1');

    const reloadPending = service.loadSeasons();
    const reqSeasons = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    reqSeasons.flush(page([makeSeasonSummary({ id: 's2' })]));
    await reloadPending;

    expect(service.selectedSeasonId()).toBeNull();
    expect(service.results()).toBeNull();
  });

  it('clears the notice on demand', async () => {
    await ready();
    const p1 = service.selectSeason('s1');
    const req1 = await vi.waitFor(() => http.expectOne(resultsUrl('s1')));
    req1.flush({ errorCode: 'CropSeason.NotFound' }, { status: 404, statusText: 'Not Found' });
    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    reloadReq.flush(page([]));
    await p1;

    expect(service.notice()).not.toBeNull();
    service.clearNotice();
    expect(service.notice()).toBeNull();
  });
});
