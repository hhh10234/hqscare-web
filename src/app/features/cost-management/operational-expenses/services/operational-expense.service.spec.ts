import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { OperationalExpenseResponse as OperationalExpenseDto } from '@api/models/operational-expense-response';
import { PaginatedListOfOperationalExpenseResponse as PaginatedListOfOperationalExpenseDto } from '@api/models/paginated-list-of-operational-expense-response';
import { AuthService } from '@core/auth/auth.service';
import { OPERATIONAL_EXPENSE_DEFAULT_FILTER } from '@core/operational-expenses/constants/operational-expense.constants';
import { OperationalExpenseFormValue } from '@core/operational-expenses/models/operational-expense.model';
import { OperationalExpenseService } from './operational-expense.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const listUrl = '/api/orchards/orchard-1/operational-expenses';
const detailUrl = '/api/orchards/orchard-1/operational-expenses/exp-1';

/**
 * Builds an operational expense DTO fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {OperationalExpenseDto} Populated DTO instance.
 */
function makeExpense(overrides: Partial<OperationalExpenseDto> = {}): OperationalExpenseDto {
  return {
    amount: 500000,
    category: 'Transport',
    expenseDate: '2026-11-12',
    id: 'exp-1',
    note: null,
    relatedCareTaskExecutionDate: null,
    relatedCareTaskId: null,
    relatedCareTaskType: null,
    relatedCropSeasonId: null,
    relatedCropSeasonName: null,
    relatedZoneId: null,
    relatedZoneName: null,
    rowVersion: 'AAAAAAAAB9E=',
    ...overrides,
  };
}

/**
 * Builds a generated operational expenses page fixture.
 * @param items - Items on the page.
 * @param totalCount - Total matching records.
 * @returns {PaginatedListOfOperationalExpenseDto} Paginated response.
 */
function page(
  items: OperationalExpenseDto[] = [makeExpense()],
  totalCount = items.length,
): PaginatedListOfOperationalExpenseDto {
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

describe('OperationalExpenseService', () => {
  let service: OperationalExpenseService;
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
        OperationalExpenseService,
      ],
    });
    service = TestBed.inject(OperationalExpenseService);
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
    expect(req.request.params.has('category')).toBe(false);
    expect(req.request.params.has('fromDate')).toBe(false);
    expect(req.request.params.has('toDate')).toBe(false);
    req.flush(page());
    await pending;
    expect(service.orchardState()).toBe('ready');
    expect(service.orchardName()).toBe('Test orchard');
    expect(service.items()).toEqual([makeExpense()]);
    expect(service.filter()).toEqual(OPERATIONAL_EXPENSE_DEFAULT_FILTER);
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
    const formVal: OperationalExpenseFormValue = {
      expenseDate: '2026-11-12',
      amount: 1000,
      category: 'Transport',
      note: '',
      linkType: 'None',
      targetId: null,
    };
    expect(await service.create(formVal)).toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    expect(await service.getById('exp-1')).toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    http.expectNone(() => true);
  });

  it('setFilter sends category and dates and returns to page 1', async () => {
    const pagePending = service.setPage({ pageIndex: 2, pageSize: 25, first: 50 });
    http.expectOne((r) => r.url === listUrl).flush(page([], 100));
    await pagePending;
    expect(service.pageIndex()).toBe(2);

    const filterPending = service.setFilter({
      category: 'Transport',
      fromDate: '2026-11-01',
      toDate: '2026-11-10',
    });
    const req = http.expectOne((r) => r.url === listUrl);
    expect(req.request.params.get('pageNumber')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('25');
    expect(req.request.params.get('category')).toBe('Transport');
    expect(req.request.params.get('fromDate')).toBe('2026-11-01');
    expect(req.request.params.get('toDate')).toBe('2026-11-10');
    req.flush(page());
    await filterPending;
    expect(service.pageIndex()).toBe(0);
    expect(service.items()).toEqual([makeExpense()]);
  });

  it('blocks the request when the end date is before the start date', async () => {
    const initialLoad = service.load();
    http.expectOne((r) => r.url === listUrl).flush(page([makeExpense({ id: 'exp-keep' })]));
    await initialLoad;
    expect(service.items()).toEqual([makeExpense({ id: 'exp-keep' })]);

    await service.setFilter({
      ...OPERATIONAL_EXPENSE_DEFAULT_FILTER,
      fromDate: '2026-11-10',
      toDate: '2026-11-05',
    });
    expect(service.filterError()).toBe('The end date must be on or after the start date.');
    expect(service.items()).toEqual([makeExpense({ id: 'exp-keep' })]);
    expect(service.loading()).toBe(false);
    http.expectNone(() => true);
  });

  it('drops a stale list response when a newer load started', async () => {
    const first = service.load();
    const firstReq = http.expectOne((r) => r.url === listUrl);
    const second = service.load();
    const secondReq = http.expectOne((r) => r.url === listUrl);

    firstReq.flush(page([makeExpense({ id: 'exp-stale' })]));
    await first;
    expect(service.loading()).toBe(true);
    expect(service.items()).toEqual([]);

    secondReq.flush(page([makeExpense({ id: 'exp-fresh' })]));
    await second;
    expect(service.loading()).toBe(false);
    expect(service.items()).toEqual([makeExpense({ id: 'exp-fresh' })]);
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
    http.expectOne((r) => r.url === listUrl).flush(page([makeExpense()]));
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
      secondReq.flush(page([makeExpense({ id: 'exp-p1' })], 12));
    });
    await setPagePromise;
    expect(service.pageIndex()).toBe(0);
    expect(service.items()).toEqual([makeExpense({ id: 'exp-p1' })]);
  });

  it('getById calls the detail endpoint and returns the dto', async () => {
    const dto = makeExpense({ id: 'exp-1', amount: 1500000 });
    const pending = service.getById('exp-1');
    const req = http.expectOne(detailUrl);
    expect(req.request.method).toBe('GET');
    req.flush(dto);
    const result = await pending;
    expect(result).toEqual({ ok: true, value: dto });
  });

  it('getById returns expenseNotFound on OperationalExpense.NotFound', async () => {
    const pending = service.getById('exp-1');
    const req = http.expectOne(detailUrl);
    req.flush(
      { errorCode: 'OperationalExpense.NotFound', traceId: 'trace-404' },
      { status: 404, statusText: 'Not Found' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'expenseNotFound',
        status: 404,
        errorCode: 'OperationalExpense.NotFound',
        traceId: 'trace-404',
      },
    });
  });

  it('create posts all seven keys with a single link and reloads page 1', async () => {
    const pagePending = service.setPage({ pageIndex: 2, pageSize: 12, first: 24 });
    http.expectOne((r) => r.url === listUrl).flush(page([], 36));
    await pagePending;
    expect(service.pageIndex()).toBe(2);

    const formVal: OperationalExpenseFormValue = {
      expenseDate: '2026-11-12',
      amount: 250000,
      category: 'EquipmentRental',
      note: 'Some note',
      linkType: 'Zone',
      targetId: 'zone-1',
    };
    const pending = service.create(formVal);
    expect(service.saving()).toBe(true);

    const req = http.expectOne(listUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      expenseDate: '2026-11-12',
      amount: 250000,
      category: 'EquipmentRental',
      note: 'Some note',
      relatedCareTaskId: null,
      relatedZoneId: 'zone-1',
      relatedCropSeasonId: null,
    });
    req.flush({ id: 'exp-created-1' }, { status: 201, statusText: 'Created' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === listUrl && r.method === 'GET'),
    );
    expect(reloadReq.request.params.get('pageNumber')).toBe('1');
    reloadReq.flush(page([makeExpense({ id: 'exp-created-1' })]));

    const result = await pending;
    expect(result).toEqual({ ok: true, value: 'exp-created-1' });
    expect(service.pageIndex()).toBe(0);
    expect(service.saving()).toBe(false);
  });

  it('create returns taskCancelled on 409 RelatedCareTaskCancelled without reloading', async () => {
    const formVal: OperationalExpenseFormValue = {
      expenseDate: '2026-11-12',
      amount: 250000,
      category: 'Transport',
      note: '',
      linkType: 'CareTask',
      targetId: 'task-1',
    };
    const pending = service.create(formVal);
    expect(service.saving()).toBe(true);

    const req = http.expectOne((r) => r.url === listUrl && r.method === 'POST');
    req.flush(
      { errorCode: 'OperationalExpense.RelatedCareTaskCancelled', traceId: 'trace-409' },
      { status: 409, statusText: 'Conflict' },
    );

    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'taskCancelled',
        errorCode: 'OperationalExpense.RelatedCareTaskCancelled',
      },
    });
    http.expectNone((r) => r.method === 'GET');
    expect(service.saving()).toBe(false);
  });

  it('create returns field errors on 400 validation without reloading', async () => {
    const formVal: OperationalExpenseFormValue = {
      expenseDate: '2026-11-12',
      amount: 0,
      category: 'Transport',
      note: '',
      linkType: 'None',
      targetId: null,
    };
    const pending = service.create(formVal);
    expect(service.saving()).toBe(true);

    const req = http.expectOne((r) => r.url === listUrl && r.method === 'POST');
    req.flush(
      {
        errorCode: 'OperationalExpense.Amount.OutOfRange',
        validationErrors: [{ field: 'amount', code: 'OperationalExpense.Amount.OutOfRange' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );

    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'validation',
        fieldErrors: {
          amount: ['Amount must be greater than 0 with at most 2 decimal places.'],
        },
      },
    });
    http.expectNone((r) => r.method === 'GET');
    expect(service.saving()).toBe(false);
  });

  it('saving is true while create is pending', async () => {
    const formVal: OperationalExpenseFormValue = {
      expenseDate: '2026-11-12',
      amount: 10000,
      category: 'Other',
      note: '',
      linkType: 'None',
      targetId: null,
    };
    const pending = service.create(formVal);
    expect(service.saving()).toBe(true);

    const req = http.expectOne((r) => r.url === listUrl && r.method === 'POST');
    req.flush({ id: 'exp-1' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === listUrl && r.method === 'GET'),
    );
    expect(service.saving()).toBe(true);
    reloadReq.flush(page());

    await pending;
    expect(service.saving()).toBe(false);
  });

  it('resets state when the session epoch changes', async () => {
    const loaded = service.setPage({ pageIndex: 2, pageSize: 50, first: 100 });
    http.expectOne((r) => r.url === listUrl).flush(page([makeExpense()], 100));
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
    expect(service.filter()).toEqual(OPERATIONAL_EXPENSE_DEFAULT_FILTER);
    expect(service.filterError()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.loadError()).toBeNull();
    expect(service.saving()).toBe(false);
    expect(service.orchardState()).toBe('idle');
  });
});
