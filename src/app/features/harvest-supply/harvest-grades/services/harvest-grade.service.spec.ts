import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { PaginatedListOfVarietyResponse as PaginatedListOfVarietyDto } from '@api/models/paginated-list-of-variety-response';
import { VarietyResponse as VarietyDto } from '@api/models/variety-response';
import { AuthService } from '@core/auth/auth.service';
import { HarvestGradeFormValue } from '../models/harvest-grade.model';
import { HarvestGradeService } from './harvest-grade.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const varietiesUrl = '/api/varieties';
const gradesUrl = '/api/orchards/orchard-1/varieties/v1/harvest-grades';

/**
 * Builds a harvest grade DTO fixture with all required fields.
 * @param overrides - Optional property overrides.
 * @returns {HarvestGradeDto} Fully populated DTO instance.
 */
function makeGrade(overrides: Partial<HarvestGradeDto> = {}): HarvestGradeDto {
  return {
    description: null,
    gradeName: 'Grade 1',
    gradeOrder: 1,
    id: 'g1',
    isUsed: false,
    rowVersion: 'AAAAAAAAB9E=',
    status: 'Active',
    varietyId: 'v1',
    ...overrides,
  };
}

/**
 * Builds a variety DTO fixture with all required fields.
 * @param overrides - Optional property overrides.
 * @returns {VarietyDto} Fully populated DTO instance.
 */
function makeVariety(overrides: Partial<VarietyDto> = {}): VarietyDto {
  return {
    description: null,
    fruitTypeId: 'ft-1',
    fruitTypeName: 'Mango',
    id: 'v1',
    name: 'Cat Chu',
    rowVersion: 'AAAAAAAAB9F=',
    status: 'Active',
    ...overrides,
  };
}

/**
 * Builds a paginated variety response fixture.
 * @param items - Items on the current page.
 * @param hasNextPage - Whether additional pages follow.
 * @param pageNumber - Current 1-based page number.
 * @returns {PaginatedListOfVarietyDto} Paginated response DTO.
 */
function varietyPage(
  items: VarietyDto[],
  hasNextPage = false,
  pageNumber = 1,
): PaginatedListOfVarietyDto {
  return {
    items,
    metadata: {
      hasNextPage,
      hasPreviousPage: pageNumber > 1,
      pageNumber,
      pageSize: 100,
      totalCount: items.length,
      totalPages: hasNextPage ? pageNumber + 1 : pageNumber,
    },
  };
}

describe('HarvestGradeService', () => {
  let service: HarvestGradeService;
  let http: HttpTestingController;

  const auth = {
    sessionEpoch: signal(1),
  };
  const context = {
    data: signal<OrchardContextData | null>(orchard),
    orchardId: signal<string | null>('orchard-1'),
    isNoOrchard: signal(false),
    state: signal('READY'),
    ensureInitialized: vi.fn<() => Promise<OrchardContextData | null>>(),
    retry: vi.fn<() => Promise<OrchardContextData | null>>(),
  };

  /**
   * Completes initialization and populates initial varieties.
   * @returns {Promise<void>} Resolves when ready.
   */
  async function ready(): Promise<void> {
    const pending = service.init();
    const req = await vi.waitFor(() => http.expectOne((r) => r.url === varietiesUrl));
    req.flush(
      varietyPage([makeVariety({ id: 'v1' }), makeVariety({ id: 'v2', status: 'Inactive' })]),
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
        HarvestGradeService,
      ],
    });
    service = TestBed.inject(HarvestGradeService);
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

  it('init loads the orchard context then all variety pages without status filters', async () => {
    const initPending = service.init();
    expect(service.orchardState()).toBe('loading');

    const req1 = await vi.waitFor(() => http.expectOne((r) => r.url === varietiesUrl));
    expect(req1.request.params.get('PageNumber')).toBe('1');
    expect(req1.request.params.get('PageSize')).toBe('100');
    expect(req1.request.params.has('Status')).toBe(false);
    req1.flush(
      varietyPage(
        [makeVariety({ id: 'v1', name: 'V1' }), makeVariety({ id: 'v2', name: 'V2' })],
        true,
        1,
      ),
    );

    const req2 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === varietiesUrl && r.params.get('PageNumber') === '2'),
    );
    expect(req2.request.params.get('PageSize')).toBe('100');
    expect(req2.request.params.has('Status')).toBe(false);
    req2.flush(varietyPage([makeVariety({ id: 'v3', name: 'V3' })], false, 2));

    await initPending;
    expect(service.orchardState()).toBe('ready');
    expect(service.orchardName()).toBe('Test orchard');
    expect(service.varieties().map((v) => v.id)).toEqual(['v1', 'v2', 'v3']);
    expect(service.varietiesTruncated()).toBe(false);
    http.expectNone((r) => r.url === gradesUrl);
  });

  it('init stops after ten variety pages and flags truncation', async () => {
    const initPending = service.init();

    for (let p = 1; p <= 10; p++) {
      const req = await vi.waitFor(() =>
        http.expectOne((r) => r.url === varietiesUrl && r.params.get('PageNumber') === String(p)),
      );
      req.flush(varietyPage([makeVariety({ id: `v${p}` })], true, p));
    }

    await initPending;
    expect(service.varietiesTruncated()).toBe(true);
    expect(service.varieties().length).toBe(10);
    http.expectNone((r) => r.url === varietiesUrl);
  });

  it('init reports no orchard and context errors without loading varieties', async () => {
    context.data.set(null);
    context.orchardId.set(null);
    context.isNoOrchard.set(true);
    context.ensureInitialized.mockResolvedValue(null);

    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    http.expectNone(() => true);

    context.isNoOrchard.set(false);
    context.retry.mockResolvedValue(null);

    await service.retryContext();
    expect(service.orchardState()).toBe('error');
    http.expectNone(() => true);
  });

  it('loadVarieties stores a parsed error and keeps loading false', async () => {
    const loadPending = service.loadVarieties();
    expect(service.varietiesLoading()).toBe(true);

    const req = await vi.waitFor(() => http.expectOne((r) => r.url === varietiesUrl));
    req.flush(
      { errorCode: 'Common.UnexpectedError', traceId: 'trace-500' },
      { status: 500, statusText: 'Internal Server Error' },
    );

    await loadPending;
    expect(service.varietiesLoading()).toBe(false);
    expect(service.varietiesError()).toMatchObject({
      kind: 'network',
      status: 500,
      traceId: 'trace-500',
    });
  });

  it('selectVariety loads all grades without a status parameter', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    expect(service.gradesLoading()).toBe(true);

    const req = http.expectOne((r) => r.url === gradesUrl);
    expect(req.request.params.has('status')).toBe(false);
    req.flush([
      makeGrade({ id: 'g1', status: 'Active' }),
      makeGrade({ id: 'g2', status: 'Retired' }),
    ]);

    await selectPending;
    expect(service.gradesLoading()).toBe(false);
    expect(service.grades().length).toBe(2);
    expect(service.visibleGrades().length).toBe(2);

    service.setStatusFilter('Active');
    expect(service.visibleGrades().map((g) => g.id)).toEqual(['g1']);
  });

  it('setStatusFilter filters on the client without a request', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http
      .expectOne((r) => r.url === gradesUrl)
      .flush([
        makeGrade({ id: 'g1', status: 'Active' }),
        makeGrade({ id: 'g2', status: 'Retired' }),
      ]);
    await selectPending;

    service.setStatusFilter('Active');
    http.expectNone((r) => r.url === gradesUrl);
    expect(service.visibleGrades().map((g) => g.id)).toEqual(['g1']);

    service.setStatusFilter('Retired');
    http.expectNone((r) => r.url === gradesUrl);
    expect(service.visibleGrades().map((g) => g.id)).toEqual(['g2']);

    service.setStatusFilter('All');
    http.expectNone((r) => r.url === gradesUrl);
    expect(service.visibleGrades().length).toBe(2);
  });

  it('selectVariety ignores a late response for the previous variety', async () => {
    await ready();
    const p1 = service.selectVariety('v1');
    const req1 = http.expectOne((r) => r.url === gradesUrl);

    const p2 = service.selectVariety('v2');
    const req2 = http.expectOne(
      (r) => r.url === '/api/orchards/orchard-1/varieties/v2/harvest-grades',
    );

    req2.flush([makeGrade({ id: 'g-v2', varietyId: 'v2' })]);
    await p2;

    req1.flush([makeGrade({ id: 'g-v1', varietyId: 'v1' })]);
    await p1;

    expect(service.grades().map((g) => g.id)).toEqual(['g-v2']);
  });

  it('selectVariety null clears grades and errors', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http.expectOne((r) => r.url === gradesUrl).flush([makeGrade({ id: 'g1' })]);
    await selectPending;
    expect(service.grades().length).toBe(1);

    await service.selectVariety(null);
    expect(service.selectedVarietyId()).toBeNull();
    expect(service.grades()).toEqual([]);
    expect(service.gradesError()).toBeNull();
    expect(service.gradesLoading()).toBe(false);
    http.expectNone(() => true);
  });

  it('loadGrades maps MemberOrchard.NotFound to orchardNotFound', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    const req = http.expectOne((r) => r.url === gradesUrl);
    req.flush({ errorCode: 'MemberOrchard.NotFound' }, { status: 404, statusText: 'Not Found' });
    await selectPending;

    expect(service.orchardState()).toBe('orchardNotFound');
    expect(service.gradesError()).toBeNull();
  });

  it('loadGrades on Variety.NotFound sets the notice, clears the selection and reloads varieties', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    const req = http.expectOne((r) => r.url === gradesUrl);
    req.flush(
      { errorCode: 'Variety.NotFound', traceId: 'trace-vnf' },
      { status: 404, statusText: 'Not Found' },
    );

    const reloadReq = await vi.waitFor(() => http.expectOne((r) => r.url === varietiesUrl));
    reloadReq.flush(varietyPage([makeVariety({ id: 'v2' })]));

    await selectPending;
    expect(service.notice()).toMatchObject({ kind: 'varietyNotFound' });
    expect(service.selectedVarietyId()).toBeNull();
    expect(service.grades()).toEqual([]);
    expect(service.varieties().map((v) => v.id)).toEqual(['v2']);
  });

  it('loadGrades stores other errors as gradesError', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http
      .expectOne((r) => r.url === gradesUrl)
      .flush({ errorCode: 'Common.Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await selectPending;

    expect(service.gradesError()).toMatchObject({ kind: 'forbidden', status: 403 });
    expect(service.notice()).toBeNull();
  });

  it('canCreate is false while loading, for an inactive variety and at 50 grades', async () => {
    expect(service.canCreate()).toBe(false);

    await ready();
    const inactiveSelect = service.selectVariety('v2');
    http
      .expectOne((r) => r.url === '/api/orchards/orchard-1/varieties/v2/harvest-grades')
      .flush([]);
    await inactiveSelect;
    expect(service.canCreate()).toBe(false);

    const activeSelect = service.selectVariety('v1');
    expect(service.canCreate()).toBe(false);
    const grades50 = Array.from({ length: 50 }, (_, i) =>
      makeGrade({ id: `g${i}`, gradeOrder: i + 1 }),
    );
    http.expectOne((r) => r.url === gradesUrl).flush(grades50);
    await activeSelect;
    expect(service.canCreate()).toBe(false);

    const activeSelect49 = service.selectVariety('v1');
    http.expectOne((r) => r.url === gradesUrl).flush(grades50.slice(0, 49));
    await activeSelect49;
    expect(service.canCreate()).toBe(true);
  });

  it('create posts exactly three keys and reloads grades', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http.expectOne((r) => r.url === gradesUrl).flush([]);
    await selectPending;

    const createPending = service.create({
      gradeName: '  Grade A  ',
      gradeOrder: 1,
      description: '   ',
    });
    expect(service.saving()).toBe(true);

    const createReq = http.expectOne((r) => r.url === gradesUrl && r.method === 'POST');
    expect(Object.keys(createReq.request.body).sort()).toEqual([
      'description',
      'gradeName',
      'gradeOrder',
    ]);
    expect(createReq.request.body).toEqual({
      gradeName: 'Grade A',
      gradeOrder: 1,
      description: null,
    });
    createReq.flush({ id: 'g-new' }, { status: 201, statusText: 'Created' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    expect(service.saving()).toBe(true);
    reloadReq.flush([makeGrade({ id: 'g-new', gradeName: 'Grade A' })]);

    const result = await createPending;
    expect(result).toEqual({ ok: true, value: 'g-new' });
    expect(service.saving()).toBe(false);
    expect(service.grades().map((g) => g.id)).toEqual(['g-new']);
  });

  it('update puts the form values with the grade row version', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http
      .expectOne((r) => r.url === gradesUrl)
      .flush([makeGrade({ id: 'g1', rowVersion: 'AAAA=' })]);
    await selectPending;

    const formValue: HarvestGradeFormValue = {
      gradeName: '  Updated Grade  ',
      gradeOrder: 2,
      description: 'Some note',
    };
    const updatePending = service.update(makeGrade({ id: 'g1', rowVersion: 'AAAA=' }), formValue);
    const updateReq = http.expectOne(
      (r) => r.url === '/api/orchards/orchard-1/varieties/v1/harvest-grades/g1',
    );
    expect(updateReq.request.method).toBe('PUT');
    expect(updateReq.request.body).toEqual({
      gradeName: 'Updated Grade',
      gradeOrder: 2,
      description: 'Some note',
      rowVersion: 'AAAA=',
    });
    updateReq.flush(null, { status: 200, statusText: 'OK' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    reloadReq.flush([makeGrade({ id: 'g1', gradeName: 'Updated Grade' })]);

    const result = await updatePending;
    expect(result).toEqual({ ok: true, value: undefined });
  });

  it('retire posts the row version and marks the grade busy until it settles', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http
      .expectOne((r) => r.url === gradesUrl)
      .flush([makeGrade({ id: 'g1', rowVersion: 'AAAA=' })]);
    await selectPending;

    const retirePending = service.retire(makeGrade({ id: 'g1', rowVersion: 'AAAA=' }));
    expect(service.busyGradeId()).toBe('g1');

    const retireReq = http.expectOne(
      (r) => r.url === '/api/orchards/orchard-1/varieties/v1/harvest-grades/g1/retire',
    );
    expect(retireReq.request.method).toBe('POST');
    expect(retireReq.request.body).toEqual({ rowVersion: 'AAAA=' });
    retireReq.flush(null, { status: 200, statusText: 'OK' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    expect(service.busyGradeId()).toBe('g1');
    reloadReq.flush([makeGrade({ id: 'g1', status: 'Retired' })]);

    const result = await retirePending;
    expect(result).toEqual({ ok: true, value: undefined });
    expect(service.busyGradeId()).toBeNull();
  });

  it('remove sends the row version as a query parameter', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http
      .expectOne((r) => r.url === gradesUrl)
      .flush([makeGrade({ id: 'g1', rowVersion: 'BBBB=' })]);
    await selectPending;

    const removePending = service.remove(makeGrade({ id: 'g1', rowVersion: 'BBBB=' }));
    const removeReq = http.expectOne(
      (r) =>
        r.url === '/api/orchards/orchard-1/varieties/v1/harvest-grades/g1' && r.method === 'DELETE',
    );
    expect(removeReq.request.params.get('rowVersion')).toBe('BBBB=');
    removeReq.flush(null, { status: 200, statusText: 'OK' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    reloadReq.flush([]);

    const result = await removePending;
    expect(result).toEqual({ ok: true, value: undefined });
  });

  it('conflict errors set the notice and reload grades', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http.expectOne((r) => r.url === gradesUrl).flush([makeGrade({ id: 'g1' })]);
    await selectPending;

    const cases = [
      { code: 'HarvestGrade.LimitExceeded', status: 409, kind: 'limitExceeded' },
      { code: 'Common.ConcurrencyConflict', status: 409, kind: 'concurrency' },
      { code: 'HarvestGrade.AlreadyRetired', status: 409, kind: 'alreadyRetired' },
      { code: 'HarvestGrade.CannotDeleteReferenced', status: 409, kind: 'cannotDeleteReferenced' },
      { code: 'HarvestGrade.NotFound', status: 404, kind: 'gradeNotFound' },
    ];

    for (const item of cases) {
      const retirePending = service.retire(makeGrade({ id: 'g1' }));
      const req = http.expectOne(
        (r) => r.url === '/api/orchards/orchard-1/varieties/v1/harvest-grades/g1/retire',
      );
      req.flush(
        { errorCode: item.code, traceId: 'trace-conflict' },
        { status: item.status, statusText: item.status === 404 ? 'Not Found' : 'Conflict' },
      );
      const reloadReq = await vi.waitFor(() =>
        http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
      );
      reloadReq.flush([makeGrade({ id: 'g1' })]);
      const result = await retirePending;
      expect(result.ok).toBe(false);
      expect(service.notice()?.kind).toBe(item.kind);
    }
  });

  it('Variety.Inactive on create sets the notice and reloads varieties and grades', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http.expectOne((r) => r.url === gradesUrl).flush([]);
    await selectPending;

    const createPending = service.create({
      gradeName: 'Grade X',
      gradeOrder: 1,
      description: '',
    });
    const createReq = http.expectOne((r) => r.url === gradesUrl && r.method === 'POST');
    createReq.flush({ errorCode: 'Variety.Inactive' }, { status: 409, statusText: 'Conflict' });

    const varietyReloadReq = await vi.waitFor(() => http.expectOne((r) => r.url === varietiesUrl));
    varietyReloadReq.flush(
      varietyPage([
        makeVariety({ id: 'v1', status: 'Inactive' }),
        makeVariety({ id: 'v2', status: 'Inactive' }),
      ]),
    );

    const gradesReloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    gradesReloadReq.flush([]);

    const result = await createPending;
    expect(result.ok).toBe(false);
    expect(service.notice()?.kind).toBe('varietyInactive');
  });

  it('DuplicateName on create returns the field error without notice or reload', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http.expectOne((r) => r.url === gradesUrl).flush([]);
    await selectPending;

    const createPending = service.create({
      gradeName: 'Duplicate',
      gradeOrder: 1,
      description: '',
    });
    const createReq = http.expectOne((r) => r.url === gradesUrl && r.method === 'POST');
    createReq.flush(
      { errorCode: 'HarvestGrade.DuplicateName' },
      { status: 409, statusText: 'Conflict' },
    );

    const result = await createPending;
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'duplicateName',
        fieldErrors: {
          gradeName: ['This grade name already exists for the variety (including retired grades).'],
        },
      },
    });
    expect(service.notice()).toBeNull();
    http.expectNone((r) => r.url === gradesUrl);
  });

  it('general errors go to the notice only for retire and remove', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    http.expectOne((r) => r.url === gradesUrl).flush([makeGrade({ id: 'g1' })]);
    await selectPending;

    const updatePending = service.update(makeGrade({ id: 'g1' }), {
      gradeName: 'Up',
      gradeOrder: 1,
      description: '',
    });
    const updateReq = http.expectOne(
      (r) => r.url === '/api/orchards/orchard-1/varieties/v1/harvest-grades/g1',
    );
    updateReq.flush(
      { errorCode: 'Common.UnexpectedError', traceId: 'trace-500' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    const updateResult = await updatePending;
    expect(updateResult.ok).toBe(false);
    expect(service.notice()).toBeNull();

    const removePending = service.remove(makeGrade({ id: 'g1' }));
    const removeReq = http.expectOne(
      (r) =>
        r.url === '/api/orchards/orchard-1/varieties/v1/harvest-grades/g1' && r.method === 'DELETE',
    );
    removeReq.flush(
      { errorCode: 'Common.UnexpectedError', traceId: 'trace-500' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    const removeResult = await removePending;
    expect(removeResult.ok).toBe(false);
    expect(service.notice()?.kind).toBe('network');
  });

  it('a session change discards pending results and resets state', async () => {
    await ready();
    const selectPending = service.selectVariety('v1');
    const req = http.expectOne((r) => r.url === gradesUrl);

    auth.sessionEpoch.set(2);
    TestBed.tick();

    req.flush([makeGrade({ id: 'g-stale' })]);
    await selectPending;

    expect(service.varieties()).toEqual([]);
    expect(service.varietiesLoading()).toBe(false);
    expect(service.varietiesError()).toBeNull();
    expect(service.varietiesTruncated()).toBe(false);
    expect(service.selectedVarietyId()).toBeNull();
    expect(service.grades()).toEqual([]);
    expect(service.gradesLoading()).toBe(false);
    expect(service.gradesError()).toBeNull();
    expect(service.statusFilter()).toBe('All');
    expect(service.notice()).toBeNull();
    expect(service.orchardState()).toBe('idle');
    expect(service.saving()).toBe(false);
    expect(service.busyGradeId()).toBeNull();
  });
});
