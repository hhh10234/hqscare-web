import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  TestRequest,
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideApiConfiguration } from '@api/api-configuration';
import { CareScheduleResponse } from '@api/models/care-schedule-response';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
  INSPECTION_OPTIONAL_CARE_SCHEDULE,
} from '@core/constants/http-context.constants';
import { errorInterceptor } from '@core/http/error.interceptor';
import { LanguageService } from '@core/i18n/language.service';
import { environment } from '@env/environment';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { InspectionService } from './inspection.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

describe('InspectionService', () => {
  const orchardA = '11111111-1111-4111-8111-111111111111';
  const orchardB = '22222222-2222-4222-8222-222222222222';
  const zoneId = '33333333-3333-4333-8333-333333333333';
  const rowId = '44444444-4444-4444-8444-444444444444';
  const inspectionId = '55555555-5555-4555-8555-555555555555';
  const careActionId = '66666666-6666-4666-8666-666666666666';

  let add: ReturnType<typeof vi.fn>;
  let service: InspectionService;
  let httpTesting: HttpTestingController;
  let mockEpoch: ReturnType<typeof signal<number>>;
  let mockOrchardId: ReturnType<typeof signal<string | null>>;
  let mockContextData: ReturnType<typeof signal<OrchardContextData | null>>;
  let mockIsNoOrchard: ReturnType<typeof signal<boolean>>;
  let ensureInitializedSpy: ReturnType<typeof vi.fn>;
  let retrySpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    add = vi.fn();
    mockEpoch = signal(1);
    mockOrchardId = signal<string | null>(orchardA);
    mockContextData = signal<OrchardContextData | null>({
      orchardId: orchardA,
      orchardName: 'Orchard Alpha',
      hasBoundary: true,
    });
    mockIsNoOrchard = signal(false);

    ensureInitializedSpy = vi.fn().mockImplementation(() => Promise.resolve(mockContextData()));
    retrySpy = vi.fn().mockImplementation(() => Promise.resolve(mockContextData()));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideApiConfiguration(environment.apiBaseUrl),
        { provide: MessageService, useValue: { add } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: LanguageService, useValue: null },
        Api,
        InspectionService,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: mockEpoch,
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: mockOrchardId,
            data: mockContextData,
            isNoOrchard: mockIsNoOrchard,
            ensureInitialized: ensureInitializedSpy,
            retry: retrySpy,
          },
        },
      ],
    });

    service = TestBed.inject(InspectionService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('initializes orchard context and loads paginated field inspections', async () => {
    const initPromise = service.init({ scope: 'Zone' });
    await Promise.resolve();
    await Promise.resolve();

    const req = httpTesting.expectOne(
      (r) =>
        r.url.includes(`/api/orchards/${orchardA}/inspections`) &&
        r.params.get('scope') === 'Zone' &&
        r.params.get('pageNumber') === '1' &&
        r.params.get('pageSize') === '12',
    );
    expect(req.request.method).toBe('GET');
    req.flush({
      items: [
        {
          id: inspectionId,
          inspectionDate: '2026-11-27',
          scope: 'Zone',
          targetDisplayName: 'Zone Alpha',
          result: 'AbnormalityFound',
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });

    await initPromise;
    expect(service.orchardState()).toBe('ready');
    expect(service.items()).toHaveLength(1);
    expect(service.totalCount()).toBe(1);
  });

  it('creates an inspection and classifies future date validation errors', async () => {
    const createOkPromise = service.create({
      inspectionDate: '2026-11-27',
      scope: 'Zone',
      targetZoneId: zoneId,
      targetRowId: null,
      targetPlantId: null,
      plannedCareActionId: careActionId,
      result: 'NoAbnormality',
      notes: 'Clean canopy',
    });

    const createReq = httpTesting.expectOne(
      (r) => r.method === 'POST' && r.url.includes(`/api/orchards/${orchardA}/inspections`),
    );
    expect(createReq.request.body).toEqual({
      inspectionDate: '2026-11-27',
      scope: 'Zone',
      targetZoneId: zoneId,
      targetRowId: null,
      targetPlantId: null,
      plannedCareActionId: careActionId,
      result: 'NoAbnormality',
      notes: 'Clean canopy',
    });
    createReq.flush({ id: inspectionId, result: 'NoAbnormality' });

    const okRes = await createOkPromise;
    expect(okRes.ok).toBe(true);
    expect(service.saving()).toBe(false);

    const createErrPromise = service.create({
      inspectionDate: '2099-01-01',
      scope: 'Zone',
      targetZoneId: zoneId,
      targetRowId: null,
      targetPlantId: null,
      plannedCareActionId: null,
      result: 'NoAbnormality',
      notes: null,
    });
    const errReq = httpTesting.expectOne(
      (r) => r.method === 'POST' && r.url.includes(`/api/orchards/${orchardA}/inspections`),
    );
    expect(errReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    errReq.flush(
      { errorCode: API_ERROR_CODES.Inspection_FutureDateNotAllowed },
      { status: 400, statusText: 'Bad Request' },
    );

    const errRes = await createErrPromise;
    expect(add).not.toHaveBeenCalled();
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.kind).toBe('validation');
      expect(errRes.error.fieldErrors['inspectionDate']).toBe(
        'Inspection date cannot be in the future.',
      );
    }
  });

  const base = environment.apiBaseUrl + '/api/orchards/' + orchardA;
  const unavailable = { status: 503, statusText: 'Unavailable' };
  const schedule = {
    pagedTimeline: { items: [{ careActionId, careActionName: 'Foliar Spray' }] },
  } satisfies CareScheduleResponse;

  /**
   * Checks the generated request and its feature-specific presentation context.
   * @returns {TestRequest} The pending lookup to complete in the test.
   */
  function expectSchedule(): TestRequest {
    const req = httpTesting.expectOne(
      (r) =>
        r.method === 'GET' &&
        r.url === base + '/care-schedule' &&
        r.params.get('pageSize') === '100',
    );
    const context = req.request.context;
    expect(context.get(INSPECTION_OPTIONAL_CARE_SCHEDULE)).toBe(true);
    expect(context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(context.get(FEATURE_REQUEST_OWNERSHIP)).toBeNull();
    return req;
  }

  it('loads care action options on the first request', async () => {
    const initial = service.ensureCareActions();
    expectSchedule().flush(schedule);
    await initial;
    expect(service.careActions().loaded).toBe(true);
    expect(service.careActions().options[0]?.id).toBe(careActionId);
  });

  it.each([503, 0])(
    'recovers the optional lookup after HTTP %i without a toast',
    async (status) => {
      const initial = service.ensureCareActions();
      const req = expectSchedule();
      if (status === 0) req.error(new ProgressEvent('error'));
      else req.flush({ detail: 'private detail', traceId: 'private-trace' }, unavailable);
      await initial;
      expect(service.careActions()).toEqual({
        failed: true,
        loaded: false,
        loading: false,
        options: [],
        truncated: false,
      });
      expect(add).not.toHaveBeenCalled();

      const retry = service.reloadCareActions();
      expectSchedule().flush(schedule);
      await retry;
      expect(service.careActions()).toMatchObject({
        loaded: true,
        loading: false,
        failed: false,
        options: [{ id: careActionId, name: 'Foliar Spray' }],
      });
      expect(add).not.toHaveBeenCalled();
    },
  );

  it('ignores a late lookup failure after a successful reload', async () => {
    const first = service.ensureCareActions();
    const stale = expectSchedule();
    const reload = service.reloadCareActions();
    expectSchedule().flush(schedule);
    await reload;
    stale.flush({}, unavailable);
    await first;
    expect(service.careActions()).toMatchObject({
      failed: false,
      loaded: true,
      options: [{ id: careActionId }],
    });
    expect(add).not.toHaveBeenCalled();
  });

  it('keeps zone and inspection creation failures visible', async () => {
    const zones = service.ensureZones();
    const get = httpTesting.expectOne({ method: 'GET', url: base + '/zones/all' });
    expect(get.request.context.get(INSPECTION_OPTIONAL_CARE_SCHEDULE)).toBe(false);
    get.flush({}, unavailable);
    await zones;
    expect(service.zones().failed).toBe(true);
    expect(add).toHaveBeenCalledTimes(1);

    const creation = service.create({
      inspectionDate: '2026-11-27',
      scope: 'Zone',
      targetZoneId: zoneId,
      targetRowId: null,
      targetPlantId: null,
      plannedCareActionId: null,
      result: 'NoAbnormality',
      notes: null,
    });
    const post = httpTesting.expectOne({ method: 'POST', url: base + '/inspections' });
    expect(post.request.context.get(INSPECTION_OPTIONAL_CARE_SCHEDULE)).toBe(false);
    post.flush({}, unavailable);
    expect(await creation).toMatchObject({ ok: false, globallyHandled: true });
    expect(add).toHaveBeenCalledTimes(2);
  });

  it('loads rows and active plants', async () => {
    const rowsPromise = service.loadPlantingRows(zoneId);
    const rowsReq = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardA}/zones/${zoneId}/rows`),
    );
    rowsReq.flush({
      items: [{ id: rowId, zoneId, rowName: 'Row 1' }],
      metadata: { pageNumber: 1, pageSize: 100, totalCount: 1 },
    });
    const rowsRes = await rowsPromise;
    expect(rowsRes.ok).toBe(true);

    const plantsPromise = service.searchActivePlants({ zoneId, rowId, searchTerm: 'Mango' });
    const plantsReq = httpTesting.expectOne(
      (r) =>
        r.url.includes('/api/orchardmap/search') &&
        r.params.get('ZoneId') === zoneId &&
        r.params.get('RowId') === rowId,
    );
    plantsReq.flush({
      plants: [
        {
          id: '77777777-7777-4777-8777-777777777777',
          zoneId,
          rowId,
          positionCode: 12,
          varietyName: 'Cat Chu',
          rowName: 'Row 1',
          zoneName: 'Zone Alpha',
        },
      ],
      truncatedTypes: ['Plant'],
    });
    const plantsRes = await plantsPromise;
    expect(plantsRes.ok).toBe(true);
    if (plantsRes.ok) {
      expect(plantsRes.value.truncated).toBe(true);
      expect(plantsRes.value.options).toHaveLength(1);
    }
  });

  it('discards stale getById and mutation responses when orchardId or sessionEpoch changes mid-flight', async () => {
    const getPromise = service.getById(inspectionId);
    const getReq = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardA}/inspections/${inspectionId}`),
    );

    mockOrchardId.set(orchardB);
    TestBed.tick();

    getReq.flush({ id: inspectionId, scope: 'Zone', result: 'NoAbnormality' });
    const discarded = await getPromise;
    expect(discarded.ok).toBe(false);
    if (!discarded.ok) {
      expect(discarded.error.kind).toBe('discarded');
    }

    mockEpoch.set(2);
    TestBed.tick();
    expect(service.orchardState()).toBe('idle');
    expect(service.items()).toEqual([]);
  });

  const discardedResult = { ok: false, error: { kind: 'discarded' } };
  const missing = { status: 404, statusText: 'Not Found' };
  const missingOrchard = { errorCode: API_ERROR_CODES.MemberOrchard_NotFound };
  const body = {
    inspectionDate: '2026-11-27',
    scope: 'Zone',
    targetZoneId: zoneId,
    result: 'NoAbnormality',
  } satisfies Parameters<InspectionService['create']>[0];
  const inspections = base + '/inspections';
  const detail = inspections + '/' + inspectionId;
  const rows = base + '/zones/' + zoneId + '/rows';
  const plantUrl = environment.apiBaseUrl + '/api/orchardmap/search';
  const zoneUrl = base + '/zones/all';

  /**
   * Matches a single generated GET independently of query parameter order.
   * @param url - Endpoint without its query string.
   * @returns {TestRequest} Pending request for the caller to complete.
   */
  function pendingGet(url: string): TestRequest {
    return httpTesting.expectOne((r) => r.method === 'GET' && r.url === url);
  }

  it('keeps lookups idle and discards form operations without an orchard', async () => {
    mockOrchardId.set(null);
    mockContextData.set(null);
    mockIsNoOrchard.set(true);
    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    expect(service.orchardId()).toBeNull();
    expect(service.orchardName()).toBe('');
    await Promise.all([service.load(), service.ensureZones(), service.ensureCareActions()]);
    expect(service.careActions()).toMatchObject({ loading: false, loaded: false, failed: false });
    expect(service.zones().loading).toBe(false);
    expect(await service.getById(inspectionId)).toMatchObject(discardedResult);
    expect(await service.create(body)).toMatchObject(discardedResult);
    expect(await service.loadPlantingRows(zoneId)).toMatchObject(discardedResult);
    expect(await service.searchActivePlants({})).toMatchObject(discardedResult);
    httpTesting.expectNone(() => true);
  });

  it('caches empty schedules and zones and suppresses duplicate loads', async () => {
    const first = Promise.all([service.ensureCareActions(), service.ensureZones()]);
    expect(service.careActions().loading).toBe(true);
    const duplicate = Promise.all([service.ensureCareActions(), service.ensureZones()]);
    expectSchedule().flush({} satisfies CareScheduleResponse);
    pendingGet(zoneUrl).flush({ items: [{ id: zoneId, zoneName: ' North ' }] });
    await Promise.all([first, duplicate]);
    expect(service.careActions()).toEqual({
      options: [],
      loaded: true,
      loading: false,
      failed: false,
      truncated: false,
    });
    expect(service.zones()).toMatchObject({
      loaded: true,
      options: [{ id: zoneId, name: 'North' }],
    });
    const cached = Promise.all([service.ensureCareActions(), service.ensureZones()]);
    httpTesting.expectNone(() => true);
    await cached;
  });

  it('keeps the newest schedule and zone results when older successes arrive last', async () => {
    const initial = Promise.all([service.ensureCareActions(), service.ensureZones()]);
    const oldSchedule = expectSchedule();
    const oldZones = pendingGet(zoneUrl);
    const reload = Promise.all([service.reloadCareActions(), service.reloadZones()]);
    expectSchedule().flush({
      pagedTimeline: {
        ...schedule.pagedTimeline,
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 101,
          totalPages: 2,
          hasNextPage: true,
          hasPreviousPage: false,
        },
      },
    } satisfies CareScheduleResponse);
    pendingGet(zoneUrl).flush({ items: [] });
    await reload;
    oldSchedule.flush({});
    oldZones.flush({ items: [{ id: zoneId, zoneName: 'Old' }] });
    await initial;
    expect(service.careActions()).toMatchObject({
      truncated: true,
      options: [{ id: careActionId }],
    });
    expect(service.zones()).toMatchObject({ loaded: true, options: [] });
  });

  it('drops pending lookup failures when the orchard changes', async () => {
    const pending = Promise.all([service.ensureCareActions(), service.ensureZones()]);
    mockOrchardId.set(orchardB);
    TestBed.tick();
    expectSchedule().flush({}, unavailable);
    pendingGet(zoneUrl).flush({}, unavailable);
    await pending;
    expect(service.careActions().failed).toBe(false);
    expect(service.zones().failed).toBe(false);
  });

  it('skips requests for a closed form', async () => {
    const owns = vi.fn(() => false);
    expect(await service.getById(inspectionId, owns)).toMatchObject(discardedResult);
    expect(await service.loadPlantingRows(zoneId, owns)).toMatchObject(discardedResult);
    expect(await service.searchActivePlants({}, owns)).toMatchObject(discardedResult);
    expect(await service.create(body, owns)).toMatchObject(discardedResult);
    expect(service.saving()).toBe(false);
    httpTesting.expectNone(() => true);
  });

  it.each(['success', 'failure'])(
    'discards a late form %s after ownership ends',
    async (outcome) => {
      const owns = signal(true);
      const pending = [
        service.getById(inspectionId, owns),
        service.loadPlantingRows(zoneId, owns),
        service.searchActivePlants({}, owns),
        service.create(body, owns),
      ];
      const requests = [
        pendingGet(detail),
        pendingGet(rows),
        pendingGet(plantUrl),
        httpTesting.expectOne({ method: 'POST', url: inspections }),
      ];
      expect(service.saving()).toBe(true);
      owns.set(false);
      for (const req of requests) {
        expect(req.request.context.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
        expect(req.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
        expect(req.request.context.get(INSPECTION_OPTIONAL_CARE_SCHEDULE)).toBe(false);
        if (outcome === 'failure') req.flush(missingOrchard, missing);
        else req.flush({});
      }
      for (const result of await Promise.all(pending))
        expect(result).toMatchObject(discardedResult);
      expect(service.saving()).toBe(false);
      expect(service.orchardState()).toBe('idle');
      expect(add).not.toHaveBeenCalled();
    },
  );

  it('keeps saving until both current submissions settle despite a prior session response', async () => {
    const old = service.create(body);
    const previous = httpTesting.expectOne(inspections);
    mockEpoch.set(2);
    TestBed.tick();
    const first = service.create(body);
    const current = httpTesting.expectOne(inspections);
    const second = service.create(body);
    previous.flush({ id: inspectionId });
    expect(await old).toMatchObject(discardedResult);
    current.flush({ id: inspectionId });
    expect(await first).toMatchObject({ ok: true });
    expect(service.saving()).toBe(true);
    httpTesting.expectOne(inspections).flush(missingOrchard, missing);
    expect(await second).toMatchObject({ ok: false, error: { kind: 'orchardNotFound' } });
    expect(service.orchardState()).toBe('orchardNotFound');
    expect(service.saving()).toBe(false);
  });

  it('omits blank plant filters and returns a complete empty result', async () => {
    const search = service.searchActivePlants({ zoneId: ' ', rowId: '', searchTerm: '  ' });
    const req = pendingGet(plantUrl);
    for (const key of ['ZoneId', 'RowId', 'SearchTerm'])
      expect(req.request.params.has(key)).toBe(false);
    req.flush({ plants: [], truncatedTypes: [] });
    expect(await search).toEqual({ ok: true, value: { options: [], truncated: false } });
  });

  it.each(['rows', 'plants', 'detail'])(
    'distinguishes a missing orchard from a failed %s request',
    async (kind) => {
      const url = kind === 'rows' ? rows : kind === 'plants' ? plantUrl : detail;
      for (const gone of [false, true]) {
        const pending =
          kind === 'rows'
            ? service.loadPlantingRows(zoneId)
            : kind === 'plants'
              ? service.searchActivePlants({})
              : service.getById(inspectionId);
        pendingGet(url).flush(gone ? missingOrchard : {}, gone ? missing : unavailable);
        expect(await pending).toMatchObject({ ok: false });
        expect(service.orchardState()).toBe(gone ? 'orchardNotFound' : 'idle');
      }
    },
  );

  it('returns only the latest detail and identifies a missing inspection', async () => {
    const first = service.getById(inspectionId);
    const stale = pendingGet(detail);
    const latest = service.getById(inspectionId);
    pendingGet(detail).flush({ id: inspectionId });
    expect(await latest).toEqual({ ok: true, value: { id: inspectionId } });
    stale.flush(missingOrchard, missing);
    expect(await first).toMatchObject(discardedResult);
    const absent = service.getById(inspectionId);
    pendingGet(detail).flush({ errorCode: API_ERROR_CODES.Inspection_NotFound }, missing);
    expect(await absent).toMatchObject({ ok: false, error: { kind: 'notFound' } });
    expect(service.orchardState()).toBe('idle');
  });

  it('retries a context failure and applies pending pagination once ready', async () => {
    ensureInitializedSpy.mockResolvedValueOnce(null);
    await service.init();
    expect(service.orchardState()).toBe('error');
    const retry = service.retryContext(
      { result: 'NoAbnormality' },
      { pageIndex: 0, first: 0, pageSize: 25 },
    );
    expect(service.orchardState()).toBe('loading');
    const page = service.setPage({ pageIndex: 1, first: 50, pageSize: 50 });
    httpTesting.expectNone(() => true);
    await page;
    await Promise.resolve();
    const req = pendingGet(inspections);
    expect(req.request.params.get('pageNumber')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('50');
    expect(req.request.params.get('result')).toBe('NoAbnormality');
    req.flush({ items: [{ id: inspectionId }], metadata: { totalCount: 51 } });
    await retry;
    expect(retrySpy).toHaveBeenCalledOnce();
    expect(service.orchardName()).toBe('Orchard Alpha');
    expect(service.orchardState()).toBe('ready');
  });

  it('discards context resolutions superseded by a retry or session change', async () => {
    const first = service.ensureOrchardReady();
    const latest = service.ensureOrchardReady(true);
    expect(await first).toBeNull();
    expect(await latest).toBe(orchardA);
    const old = service.ensureOrchardReady();
    mockEpoch.set(2);
    TestBed.tick();
    expect(await old).toBeNull();
    expect(service.orchardState()).toBe('idle');
  });

  it('trims date filters and reloads the last available page after a count decrease', async () => {
    const pending = service.setFilters(
      {
        scope: null,
        result: null,
        fromDate: ' 2026-11-01 ',
        toDate: ' 2026-11-30 ',
      },
      { pageIndex: 3, first: 75, pageSize: 25 },
    );
    const req = pendingGet(inspections);
    expect(req.request.params.get('fromDate')).toBe('2026-11-01');
    expect(req.request.params.get('toDate')).toBe('2026-11-30');
    expect(req.request.params.get('pageNumber')).toBe('4');
    req.flush({ items: [], metadata: { totalCount: 26 } });
    await vi.waitFor(() => expect(service.pageIndex()).toBe(1));
    const fallback = pendingGet(inspections);
    expect(fallback.request.params.get('pageNumber')).toBe('2');
    expect(fallback.request.params.get('pageSize')).toBe('25');
    fallback.flush({ items: [{ id: inspectionId }], metadata: { totalCount: 26 } });
    await pending;
    expect(service.items()).toEqual([{ id: inspectionId }]);
    expect(service.loading()).toBe(false);
  });

  it('normalizes blank dates and retains the supported size for invalid page events', async () => {
    const filtered = service.setFilters(
      { scope: null, result: null, fromDate: ' ', toDate: '' },
      { pageIndex: 0, first: 0, pageSize: 7 },
    );
    pendingGet(inspections).flush({});
    await filtered;
    expect(service.filters()).toMatchObject({ fromDate: null, toDate: null });
    expect(service.totalCount()).toBe(0);
    expect(service.items()).toEqual([]);
    const page = service.setPage({ pageIndex: 0, first: 0, pageSize: 0 });
    const req = pendingGet(inspections);
    expect(req.request.params.get('pageSize')).toBe('12');
    req.flush({ items: [] });
    await page;
    expect(service.pageSize()).toBe(12);
  });

  it('clears list errors on retry and reports a missing orchard separately', async () => {
    const initial = service.load();
    pendingGet(inspections).flush({}, unavailable);
    await initial;
    expect(service.loadError()).not.toBeNull();
    expect(service.loading()).toBe(false);
    const retry = service.load();
    expect(service.loadError()).toBeNull();
    pendingGet(inspections).flush(missingOrchard, missing);
    await retry;
    expect(service.orchardState()).toBe('orchardNotFound');
    expect(service.loadError()).toBeNull();
  });

  it('ignores older list data and failures while the latest request is pending', async () => {
    const first = service.load();
    const stale = pendingGet(inspections);
    const second = service.load();
    const failed = pendingGet(inspections);
    const latest = service.load();
    stale.flush({ items: [{ id: inspectionId }], metadata: { totalCount: 1 } });
    failed.flush(missingOrchard, missing);
    await Promise.all([first, second]);
    expect(service.loading()).toBe(true);
    expect(service.items()).toEqual([]);
    expect(service.orchardState()).toBe('idle');
    pendingGet(inspections).flush({ items: [] });
    await latest;
    expect(service.orchardState()).toBe('ready');
    expect(service.loading()).toBe(false);
  });
});
