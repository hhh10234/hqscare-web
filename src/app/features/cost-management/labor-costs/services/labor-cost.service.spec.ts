import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { ExecutedCareTaskResponse as ExecutedCareTaskDto } from '@api/models/executed-care-task-response';
import { PaginatedListOfExecutedCareTaskResponse as PaginatedListOfExecutedCareTaskDto } from '@api/models/paginated-list-of-executed-care-task-response';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { AuthService } from '@core/auth/auth.service';
import { LABOR_COST_DEFAULT_FILTER } from '@core/labor-costs/constants/labor-cost.constants';
import { LaborCostFormValue } from '@core/labor-costs/models/labor-cost.model';
import { LaborCostService } from './labor-cost.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const listUrl = '/api/orchards/orchard-1/care-tasks/executed';
const costUrl = '/api/orchards/orchard-1/care-tasks/task-1/labor-cost';

/**
 * Builds an executed care task fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {ExecutedCareTaskDto} Populated DTO instance.
 */
function makeTask(overrides: Partial<ExecutedCareTaskDto> = {}): ExecutedCareTaskDto {
  return {
    completedAt: null,
    cropSeasonId: null,
    cropSeasonName: null,
    executionDate: '2026-11-12',
    executionMethod: 'Personal',
    plantId: null,
    plantPositionCode: null,
    rowId: null,
    rowName: null,
    status: 'Completed',
    targetPlantCount: null,
    targetScope: 'Zone',
    taskId: 'task-1',
    taskType: 'RoutineCare',
    totalLaborCost: null,
    verifiedAt: null,
    workerCount: 0,
    zoneId: 'zone-1',
    zoneName: 'Vùng A',
    ...overrides,
  };
}

/**
 * Builds a task labor cost detail fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {TaskLaborCostDto} Populated DTO instance.
 */
function makeLaborCost(overrides: Partial<TaskLaborCostDto> = {}): TaskLaborCostDto {
  return {
    completedAt: null,
    executionDate: '2026-11-12',
    executionMethod: 'Personal',
    laborCostNote: null,
    rowVersion: 'AAAAAAAAB9E=',
    startedAt: null,
    status: 'Completed',
    taskId: 'task-1',
    taskType: 'RoutineCare',
    totalLaborCost: null,
    verifiedAt: null,
    workers: [],
    ...overrides,
  };
}

/**
 * Builds a generated executed care tasks page fixture.
 * @param items - Items on the page.
 * @param totalCount - Total matching records.
 * @returns {PaginatedListOfExecutedCareTaskDto} Paginated response.
 */
function page(
  items: ExecutedCareTaskDto[] = [makeTask()],
  totalCount = items.length,
): PaginatedListOfExecutedCareTaskDto {
  return {
    items,
    metadata: {
      pageNumber: 1,
      pageSize: 12,
      totalCount,
      totalPages: Math.ceil(totalCount / 12),
      hasPreviousPage: false,
      hasNextPage: totalCount > 12,
    },
  };
}

describe('LaborCostService', () => {
  let service: LaborCostService;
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
        LaborCostService,
      ],
    });
    service = TestBed.inject(LaborCostService);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  /**
   * Waits for a generated Promise continuation and answers its list refresh.
   * @returns {Promise<void>} Completes once the refresh request has been answered.
   */
  async function flushReload(): Promise<void> {
    await vi.waitFor(() =>
      http.expectOne((r) => r.url === listUrl && r.method === 'GET').flush(page()),
    );
  }

  it('init loads the orchard context then the first page with default filters', async () => {
    const finish = vi.fn<(value: OrchardContextData) => void>();
    context.ensureInitialized.mockReturnValue(
      new Promise((resolve) => finish.mockImplementation(resolve)),
    );
    const pending = service.init();
    expect(service.orchardState()).toBe('loading');
    expect(context.ensureInitialized).toHaveBeenCalledOnce();
    http.expectNone((r) => r.url === listUrl);
    finish(orchard);
    const req = await vi.waitFor(() =>
      http.expectOne((r) => r.url === listUrl && r.method === 'GET'),
    );
    expect(req.request.params.get('pageNumber')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('12');
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('laborCostRecorded')).toBe(false);
    expect(req.request.params.has('fromDate')).toBe(false);
    expect(req.request.params.has('toDate')).toBe(false);
    req.flush(page());
    await pending;
    expect(service.orchardState()).toBe('ready');
    expect(service.orchardName()).toBe('Test orchard');
    expect(service.items()).toEqual([makeTask()]);
    expect(service.filter()).toEqual(LABOR_COST_DEFAULT_FILTER);
  });

  it('sets noOrchard when the owner has no orchard', async () => {
    context.data.set(null);
    context.orchardId.set(null);
    context.isNoOrchard.set(true);
    context.ensureInitialized.mockResolvedValue(null);
    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    expect(service.orchardName()).toBe('');
    await service.load();
    const formVal: LaborCostFormValue = {
      totalLaborCost: 1000,
      laborCostNote: '',
      correctionReason: '',
    };
    expect(await service.recordLaborCost('task-1', formVal, makeLaborCost())).toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    expect(await service.getLaborCost('task-1')).toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    http.expectNone(() => true);
  });

  it('setFilter sends status, laborCostRecorded false and dates and returns to page 1', async () => {
    const pagePending = service.setPage({ pageIndex: 2, pageSize: 25, first: 50 });
    http.expectOne((r) => r.url === listUrl).flush(page([], 100));
    await pagePending;
    expect(service.pageIndex()).toBe(2);

    const filterPending = service.setFilter({
      status: 'Completed',
      laborCostRecorded: false,
      fromDate: '2026-11-01',
      toDate: '2026-11-10',
    });
    const req = http.expectOne((r) => r.url === listUrl);
    expect(req.request.params.get('pageNumber')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('25');
    expect(req.request.params.get('status')).toBe('Completed');
    expect(req.request.params.get('laborCostRecorded')).toBe('false');
    expect(req.request.params.get('fromDate')).toBe('2026-11-01');
    expect(req.request.params.get('toDate')).toBe('2026-11-10');
    req.flush(page());
    await filterPending;
    expect(service.pageIndex()).toBe(0);
    expect(service.items()).toEqual([makeTask()]);
  });

  it('blocks the request when the end date is before the start date', async () => {
    const initialLoad = service.load();
    http.expectOne((r) => r.url === listUrl).flush(page([makeTask({ taskId: 'task-keep' })]));
    await initialLoad;
    expect(service.items()).toEqual([makeTask({ taskId: 'task-keep' })]);

    await service.setFilter({
      ...LABOR_COST_DEFAULT_FILTER,
      fromDate: '2026-11-10',
      toDate: '2026-11-05',
    });
    expect(service.filterError()).toBe('The end date must be on or after the start date.');
    expect(service.items()).toEqual([makeTask({ taskId: 'task-keep' })]);
    expect(service.loading()).toBe(false);
    http.expectNone(() => true);
  });

  it('drops a stale list response when a newer load started', async () => {
    const first = service.load();
    const firstReq = http.expectOne((r) => r.url === listUrl);
    const second = service.load();
    const secondReq = http.expectOne((r) => r.url === listUrl);

    firstReq.flush(page([makeTask({ taskId: 'task-stale' })]));
    await first;
    expect(service.loading()).toBe(true);
    expect(service.items()).toEqual([]);

    secondReq.flush(page([makeTask({ taskId: 'task-fresh' })]));
    await second;
    expect(service.loading()).toBe(false);
    expect(service.items()).toEqual([makeTask({ taskId: 'task-fresh' })]);
  });

  it('sets orchardNotFound on MemberOrchard.NotFound and loadError on 500 with traceId', async () => {
    const notFoundPending = service.load();
    http
      .expectOne((r) => r.url === listUrl)
      .flush({ errorCode: 'MemberOrchard.NotFound' }, { status: 404, statusText: 'Not Found' });
    await notFoundPending;
    expect(service.orchardState()).toBe('orchardNotFound');
    expect(service.loadError()).toBeNull();

    const err500Pending = service.load();
    http
      .expectOne((r) => r.url === listUrl)
      .flush(
        { errorCode: 'Common.UnexpectedError', traceId: 'trace-500' },
        { status: 500, statusText: 'Internal Server Error' },
      );
    await err500Pending;
    expect(service.loadError()).toMatchObject({
      kind: 'network',
      status: 500,
      traceId: 'trace-500',
    });

    const retryPending = service.load();
    expect(service.loadError()).toBeNull();
    http.expectOne((r) => r.url === listUrl).flush(page([makeTask()]));
    await retryPending;
    expect(service.orchardState()).toBe('ready');
    expect(service.loadError()).toBeNull();
  });

  it('moves back to the last page when the current page becomes empty', async () => {
    const setPagePromise = service.setPage({ pageIndex: 2, pageSize: 12, first: 24 });
    const firstReq = http.expectOne((r) => r.url === listUrl && r.params.get('pageNumber') === '3');
    firstReq.flush({
      items: [],
      metadata: {
        pageNumber: 3,
        pageSize: 12,
        totalCount: 12,
        totalPages: 1,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
    await vi.waitFor(() => {
      const secondReq = http.expectOne(
        (r) => r.url === listUrl && r.params.get('pageNumber') === '1',
      );
      secondReq.flush(page([makeTask({ taskId: 'task-p1' })], 12));
    });
    await setPagePromise;
    expect(service.pageIndex()).toBe(0);
    expect(service.items()).toEqual([makeTask({ taskId: 'task-p1' })]);
  });

  it('getLaborCost calls the labor cost endpoint and returns the dto', async () => {
    const costDto = makeLaborCost({ taskId: 'task-1', totalLaborCost: 1500000 });
    const pending = service.getLaborCost('task-1');
    const req = http.expectOne(costUrl);
    expect(req.request.method).toBe('GET');
    req.flush(costDto);
    const result = await pending;
    expect(result).toEqual({ ok: true, value: costDto });
  });

  it('getLaborCost returns notFound on CareTask.NotFound', async () => {
    const pending = service.getLaborCost('task-1');
    const req = http.expectOne(costUrl);
    req.flush(
      { errorCode: 'CareTask.NotFound', traceId: 'trace-404' },
      { status: 404, statusText: 'Not Found' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'notFound',
        status: 404,
        errorCode: 'CareTask.NotFound',
        traceId: 'trace-404',
      },
    });
  });

  it('recordLaborCost sends the first recording without a correction reason and reloads the list', async () => {
    const current = makeLaborCost({ totalLaborCost: null, rowVersion: 'V_ROW_1' });
    const formVal: LaborCostFormValue = {
      totalLaborCost: 0,
      laborCostNote: '   ',
      correctionReason: 'Some reason',
    };
    const pending = service.recordLaborCost('task-1', formVal, current);
    expect(service.saving()).toBe(true);

    const req = http.expectOne(costUrl);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      totalLaborCost: 0,
      laborCostNote: null,
      correctionReason: null,
      rowVersion: 'V_ROW_1',
    });
    req.flush(null);

    await flushReload();
    const result = await pending;
    expect(result).toEqual({ ok: true, value: undefined });
    expect(service.saving()).toBe(false);
  });

  it('recordLaborCost sends the correction reason for a recorded cost', async () => {
    const current = makeLaborCost({ totalLaborCost: 500000, rowVersion: 'V_ROW_2' });
    const formVal: LaborCostFormValue = {
      totalLaborCost: 650000,
      laborCostNote: '  updated note  ',
      correctionReason: '  typo fix  ',
    };
    const pending = service.recordLaborCost('task-1', formVal, current);
    expect(service.saving()).toBe(true);

    const req = http.expectOne(costUrl);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      totalLaborCost: 650000,
      laborCostNote: 'updated note',
      correctionReason: 'typo fix',
      rowVersion: 'V_ROW_2',
    });
    req.flush(null);

    await flushReload();
    const result = await pending;
    expect(result).toEqual({ ok: true, value: undefined });
    expect(service.saving()).toBe(false);
  });

  it('recordLaborCost returns unchanged, notAllowed and conflict without reloading', async () => {
    const current = makeLaborCost({ totalLaborCost: 500000, rowVersion: 'V_ROW_3' });
    const formVal: LaborCostFormValue = {
      totalLaborCost: 500000,
      laborCostNote: '',
      correctionReason: 'reason',
    };

    // 1. unchanged (400)
    const p1 = service.recordLaborCost('task-1', formVal, current);
    expect(service.saving()).toBe(true);
    const req1 = http.expectOne(costUrl);
    req1.flush(
      { errorCode: 'CareTask.LaborCostUnchanged' },
      { status: 400, statusText: 'Bad Request' },
    );
    const r1 = await p1;
    expect(r1).toMatchObject({ ok: false, error: { kind: 'unchanged' } });
    http.expectNone(listUrl);
    expect(service.saving()).toBe(false);

    // 2. notAllowed (409)
    const p2 = service.recordLaborCost('task-1', formVal, current);
    expect(service.saving()).toBe(true);
    const req2 = http.expectOne(costUrl);
    req2.flush(
      { errorCode: 'CareTask.LaborCostNotAllowed' },
      { status: 409, statusText: 'Conflict' },
    );
    const r2 = await p2;
    expect(r2).toMatchObject({ ok: false, error: { kind: 'notAllowed' } });
    http.expectNone(listUrl);
    expect(service.saving()).toBe(false);

    // 3. conflict (409)
    const p3 = service.recordLaborCost('task-1', formVal, current);
    expect(service.saving()).toBe(true);
    const req3 = http.expectOne(costUrl);
    req3.flush(
      { errorCode: 'Common.ConcurrencyConflict' },
      { status: 409, statusText: 'Conflict' },
    );
    const r3 = await p3;
    expect(r3).toMatchObject({ ok: false, error: { kind: 'conflict' } });
    http.expectNone(listUrl);
    expect(service.saving()).toBe(false);
  });

  it('resets state when the session epoch changes', async () => {
    const loaded = service.setPage({ pageIndex: 2, pageSize: 50, first: 100 });
    http.expectOne((r) => r.url === listUrl).flush(page([makeTask()], 100));
    await loaded;
    expect(service.pageIndex()).toBe(2);
    expect(service.pageSize()).toBe(50);
    expect(service.items().length).toBe(1);

    auth.sessionEpoch.set(2);
    TestBed.tick();

    expect(service.items()).toEqual([]);
    expect(service.totalCount()).toBe(0);
    expect(service.pageIndex()).toBe(0);
    expect(service.pageSize()).toBe(12);
    expect(service.filter()).toEqual(LABOR_COST_DEFAULT_FILTER);
    expect(service.filterError()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.loadError()).toBeNull();
    expect(service.saving()).toBe(false);
    expect(service.orchardState()).toBe('idle');
  });
});
