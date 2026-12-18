import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { CostBreakdownResponse as CostBreakdownDto } from '@api/models/cost-breakdown-response';
import { CostSummaryRowResponse as CostSummaryRowDto } from '@api/models/cost-summary-row-response';
import { OperationalCostSummaryResponse as OperationalCostSummaryDto } from '@api/models/operational-cost-summary-response';
import { AuthService } from '@core/auth/auth.service';
import { CostSummaryService } from './cost-summary.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const summaryUrl = '/api/orchards/orchard-1/operational-cost-summary';

/**
 * Builds a cost breakdown fixture.
 * @param overrides - Optional property overrides.
 * @returns {CostBreakdownDto} Breakdown fixture.
 */
function makeBreakdown(overrides: Partial<CostBreakdownDto> = {}): CostBreakdownDto {
  return {
    consumableCost: 0,
    directExpenses: 0,
    estimatedOperationalCost: 0,
    hasInconsistentAttribution: false,
    hasUnknownConsumableCost: false,
    hasUnrecordedLaborCost: false,
    laborCost: 0,
    taskCount: 0,
    unrecordedLaborTaskCount: 0,
    ...overrides,
  };
}

/**
 * Builds a summary row fixture.
 * @param overrides - Optional property overrides.
 * @returns {CostSummaryRowDto} Row fixture.
 */
function makeRow(overrides: Partial<CostSummaryRowDto> = {}): CostSummaryRowDto {
  return {
    ...makeBreakdown(),
    cropSeasonId: null,
    cropSeasonName: null,
    cropSeasonStatus: null,
    endDate: null,
    executionDate: null,
    startDate: null,
    targetId: 'zone-1',
    taskStatus: null,
    taskType: null,
    zoneId: 'zone-1',
    zoneName: 'Mango zone',
    ...overrides,
  };
}

/**
 * Builds an operational cost summary fixture.
 * @param rows - Rows on the current page.
 * @param totalCount - Total number of rows.
 * @param overrides - Optional property overrides.
 * @returns {OperationalCostSummaryDto} Summary fixture.
 */
function makeSummary(
  rows: CostSummaryRowDto[] = [makeRow()],
  totalCount = rows.length,
  overrides: Partial<OperationalCostSummaryDto> = {},
): OperationalCostSummaryDto {
  return {
    allocated: makeBreakdown({ laborCost: 1000 }),
    directExpensesByCategory: [],
    fromDate: '2026-11-01',
    hasCostData: true,
    hasUnknownToolPurchaseAmount: false,
    rows: {
      items: rows,
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount,
        totalPages: Math.ceil(totalCount / 12),
        hasPreviousPage: false,
        hasNextPage: totalCount > 12,
      },
    },
    scope: 'Zone',
    targetId: null,
    toDate: '2026-11-30',
    toolPurchaseCount: 0,
    toolPurchaseSpending: 0,
    unallocated: makeBreakdown(),
    ...overrides,
  };
}

describe('CostSummaryService', () => {
  let service: CostSummaryService;
  let http: HttpTestingController;
  const auth = { sessionEpoch: signal(1) };
  const context = {
    data: signal<OrchardContextData | null>(orchard),
    orchardId: signal<string | null>('orchard-1'),
    isNoOrchard: signal(false),
    state: signal('READY'),
    ensureInitialized: vi.fn<() => Promise<OrchardContextData | null>>(),
    retry: vi.fn<() => Promise<OrchardContextData | null>>(),
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 13));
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
        CostSummaryService,
      ],
    });
    service = TestBed.inject(CostSummaryService);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.useRealTimers();
    }
  });

  it('init loads the orchard context then the current month by zone', async () => {
    const pending = service.init();
    expect(service.orchardState()).toBe('loading');
    const req = await vi.waitFor(() =>
      http.expectOne((r) => r.url === summaryUrl && r.method === 'GET'),
    );
    expect(req.request.params.get('scope')).toBe('Zone');
    expect(req.request.params.get('fromDate')).toBe('2026-11-01');
    expect(req.request.params.get('toDate')).toBe('2026-11-30');
    expect(req.request.params.get('pageNumber')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('12');
    expect(req.request.params.has('targetId')).toBe(false);
    req.flush(makeSummary());
    await pending;
    expect(service.orchardState()).toBe('ready');
    expect(service.orchardName()).toBe('Test orchard');
    expect(service.report()).toEqual(makeSummary());
  });

  it('sets noOrchard when the owner has no orchard', async () => {
    context.data.set(null);
    context.orchardId.set(null);
    context.isNoOrchard.set(true);
    context.ensureInitialized.mockResolvedValue(null);
    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    await service.load();
    http.expectNone(() => true);
  });

  it('setScope clears the target, returns to page 1 and reloads', async () => {
    const paged = service.setPage({ pageIndex: 1, pageSize: 12, first: 12 });
    http.expectOne((r) => r.url === summaryUrl).flush(makeSummary([makeRow()], 24));
    await paged;
    const filtered = service.setFilter({ ...service.filter(), targetId: 'zone-1' });
    http.expectOne((r) => r.url === summaryUrl).flush(makeSummary());
    await filtered;

    const pending = service.setScope('Task');
    const req = http.expectOne((r) => r.url === summaryUrl);
    expect(req.request.params.get('scope')).toBe('Task');
    expect(req.request.params.get('pageNumber')).toBe('1');
    expect(req.request.params.has('targetId')).toBe(false);
    req.flush(makeSummary([], 0, { scope: 'Task' }));
    await pending;
    expect(service.filter().scope).toBe('Task');
    expect(service.filter().targetId).toBeNull();
    expect(service.pageIndex()).toBe(0);
  });

  it('setFilter sends the target and blocks the request when the end date is before the start', async () => {
    const pending = service.setFilter({
      scope: 'CropSeason',
      fromDate: '2026-01-01',
      toDate: '2026-06-30',
      targetId: 'season-1',
    });
    const req = http.expectOne((r) => r.url === summaryUrl);
    expect(req.request.params.get('scope')).toBe('CropSeason');
    expect(req.request.params.get('targetId')).toBe('season-1');
    expect(req.request.params.get('fromDate')).toBe('2026-01-01');
    expect(req.request.params.get('toDate')).toBe('2026-06-30');
    req.flush(makeSummary([], 0, { scope: 'CropSeason', unallocated: null }));
    await pending;

    await service.setFilter({
      scope: 'Zone',
      fromDate: '2026-11-10',
      toDate: '2026-11-05',
      targetId: null,
    });
    expect(service.filterError()).toBe('The end date must be on or after the start date.');
    expect(service.loading()).toBe(false);
    http.expectNone(() => true);
  });

  it('drops a stale response when a newer load started', async () => {
    const first = service.load();
    const firstReq = http.expectOne((r) => r.url === summaryUrl);
    const second = service.load();
    const secondReq = http.expectOne((r) => r.url === summaryUrl);

    firstReq.flush(makeSummary([makeRow({ targetId: 'stale' })]));
    await first;
    expect(service.loading()).toBe(true);
    expect(service.report()).toBeNull();

    secondReq.flush(makeSummary([makeRow({ targetId: 'fresh' })]));
    await second;
    expect(service.loading()).toBe(false);
    expect(service.report()?.rows.items[0]?.targetId).toBe('fresh');
  });

  it('sets orchardNotFound on MemberOrchard.NotFound and loadError on 500 with traceId', async () => {
    const notFound = service.load();
    http
      .expectOne((r) => r.url === summaryUrl)
      .flush({ errorCode: 'MemberOrchard.NotFound' }, { status: 404, statusText: 'Not Found' });
    await notFound;
    expect(service.orchardState()).toBe('orchardNotFound');
    expect(service.loadError()).toBeNull();

    const failed = service.load();
    http
      .expectOne((r) => r.url === summaryUrl)
      .flush(
        { errorCode: 'Common.UnexpectedError', traceId: 'trace-500' },
        { status: 500, statusText: 'Internal Server Error' },
      );
    await failed;
    expect(service.loadError()).toMatchObject({
      kind: 'network',
      status: 500,
      traceId: 'trace-500',
    });

    const retried = service.retry();
    expect(service.loadError()).toBeNull();
    http.expectOne((r) => r.url === summaryUrl).flush(makeSummary());
    await retried;
    expect(service.orchardState()).toBe('ready');
  });

  it('clears the target and sets targetError on Zone.NotFound without reloading', async () => {
    const loaded = service.load();
    http.expectOne((r) => r.url === summaryUrl).flush(makeSummary());
    await loaded;

    const pending = service.setFilter({ ...service.filter(), targetId: 'zone-gone' });
    http
      .expectOne((r) => r.url === summaryUrl && r.params.get('targetId') === 'zone-gone')
      .flush({ errorCode: 'Zone.NotFound' }, { status: 404, statusText: 'Not Found' });
    await pending;
    expect(service.filter().targetId).toBeNull();
    expect(service.targetError()).toBe('The selected zone no longer exists. Select another one.');
    expect(service.report()).toBeNull();
    expect(service.loadError()).toBeNull();
    http.expectNone(() => true);
  });

  it('sets filterError and clears the report on a date validation error', async () => {
    const loaded = service.load();
    http.expectOne((r) => r.url === summaryUrl).flush(makeSummary());
    await loaded;

    const pending = service.load();
    http
      .expectOne((r) => r.url === summaryUrl)
      .flush(
        {
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            {
              field: 'toDate',
              code: 'OperationalCostSummary.ToDate.OutOfRange',
              message: 'out of range',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;
    expect(service.filterError()).toBe('The end date must be between 01/01/2000 and 31/12/2100.');
    expect(service.report()).toBeNull();
    expect(service.loadError()).toBeNull();
  });

  it('moves back to the last page when the current page becomes empty', async () => {
    const pending = service.setPage({ pageIndex: 2, pageSize: 12, first: 24 });
    http
      .expectOne((r) => r.url === summaryUrl && r.params.get('pageNumber') === '3')
      .flush(makeSummary([], 12));
    await vi.waitFor(() => {
      http
        .expectOne((r) => r.url === summaryUrl && r.params.get('pageNumber') === '1')
        .flush(makeSummary([makeRow({ targetId: 'p1' })], 12));
    });
    await pending;
    expect(service.pageIndex()).toBe(0);
    expect(service.report()?.rows.items[0]?.targetId).toBe('p1');
  });

  it('resets state when the session epoch changes', async () => {
    const paged = service.setPage({ pageIndex: 1, pageSize: 25, first: 25 });
    http.expectOne((r) => r.url === summaryUrl).flush(makeSummary([makeRow()], 40));
    await paged;
    const scoped = service.setScope('Task');
    http.expectOne((r) => r.url === summaryUrl).flush(makeSummary());
    await scoped;
    expect(service.report()).not.toBeNull();

    auth.sessionEpoch.set(2);
    TestBed.tick();

    expect(service.report()).toBeNull();
    expect(service.pageIndex()).toBe(0);
    expect(service.pageSize()).toBe(12);
    expect(service.filter()).toEqual({
      scope: 'Zone',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      targetId: null,
    });
    expect(service.loading()).toBe(false);
    expect(service.loadError()).toBeNull();
    expect(service.filterError()).toBeNull();
    expect(service.targetError()).toBeNull();
    expect(service.orchardState()).toBe('idle');
  });
});
