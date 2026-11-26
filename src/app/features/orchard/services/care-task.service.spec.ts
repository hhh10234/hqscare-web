import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { CareTaskService } from './care-task.service';
import { OrchardContextData, OrchardContextService } from './orchard-context.service';

describe('CareTaskService', () => {
  const orchardA = '11111111-1111-4111-8111-111111111111';
  const orchardB = '22222222-2222-4222-8222-222222222222';
  const zoneId = '33333333-3333-4333-8333-333333333333';
  const taskId = '44444444-4444-4444-8444-444444444444';

  let service: CareTaskService;
  let httpTesting: HttpTestingController;
  let mockEpoch: ReturnType<typeof signal<number>>;
  let mockOrchardId: ReturnType<typeof signal<string | null>>;
  let mockContextData: ReturnType<typeof signal<OrchardContextData | null>>;
  let mockIsNoOrchard: ReturnType<typeof signal<boolean>>;
  let ensureInitializedSpy: ReturnType<typeof vi.fn>;
  let retrySpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockEpoch = signal(1);
    mockOrchardId = signal<string | null>(orchardA);
    mockContextData = signal<OrchardContextData | null>({
      orchardId: orchardA,
      orchardCode: 'ORCH-A',
      orchardName: 'Orchard Alpha',
      hasBoundary: true,
    });
    mockIsNoOrchard = signal(false);

    ensureInitializedSpy = vi.fn().mockImplementation(() => Promise.resolve(mockContextData()));
    retrySpy = vi.fn().mockImplementation(() => Promise.resolve(mockContextData()));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        CareTaskService,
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

    service = TestBed.inject(CareTaskService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('initializes orchard context, zones, crop seasons, and scoped care task list', async () => {
    const seasonId = '55555555-5555-4555-8555-555555555555';
    const initPromise = service.init({ cropSeasonId: seasonId });
    await Promise.resolve();
    await Promise.resolve();

    httpTesting.expectOne(`/api/orchards/${orchardA}/zones/all`).flush({
      items: [{ id: zoneId, zoneCode: 'Z1', zoneName: 'Zone One' }],
    });
    httpTesting
      .expectOne(`/api/crop-seasons?memberOrchardId=${orchardA}&pageNumber=1&pageSize=100`)
      .flush({
        items: [
          {
            id: seasonId,
            seasonName: '2026 Season',
            zoneName: 'Zone One',
            status: 'Active',
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

    const listReq = httpTesting.expectOne(
      (req) =>
        req.url === '/api/care-tasks' &&
        req.params.get('memberOrchardId') === orchardA &&
        req.params.get('cropSeasonId') === seasonId,
    );
    expect(listReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    listReq.flush({
      items: [
        {
          id: taskId,
          taskType: 'RoutineCare',
          status: 'Scheduled',
          targetScope: 'Zone',
          targetDescription: 'Zone One',
          executionDate: '2026-11-28',
          executionMethod: 'Personal',
          isOverdue: false,
          plannedResourceCount: 1,
          rowVersion: 'rv-1',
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
    expect(service.zones().options).toHaveLength(1);
    expect(service.allCropSeasons().options).toHaveLength(1);
    expect(service.items()).toHaveLength(1);
  });

  it('discards stale getById response when orchardId changes synchronously mid-flight (before flushEffects)', async () => {
    await service.ensureOrchardReady();

    const detailPromise = service.getById(taskId);
    const req = httpTesting.expectOne(`/api/care-tasks/${taskId}`);
    expect(req.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);

    // Synchronous orchard switch before TestBed.flushEffects() runs
    mockOrchardId.set(orchardB);
    mockContextData.set({
      orchardId: orchardB,
      orchardCode: 'ORCH-B',
      orchardName: 'Orchard Beta',
      hasBoundary: true,
    });

    req.flush({
      id: taskId,
      memberOrchardId: orchardA,
      taskType: 'RoutineCare',
      status: 'Scheduled',
      targetScope: 'Zone',
      targetZoneId: zoneId,
      specificPlantIds: [],
      executionDate: '2026-11-28',
      executionMethod: 'Personal',
      isOverdue: false,
      resources: [],
      rowVersion: 'rv-1',
    });

    const result = await detailPromise;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('discarded');
    }
  });

  it('discards stale list and active plant search responses when sessionEpoch increments mid-flight', async () => {
    await service.ensureOrchardReady();

    const loadPromise = service.load();
    const listReq = httpTesting.expectOne((req) => req.url === '/api/care-tasks');

    const plantSearchPromise = service.searchActivePlants({ zoneId });
    const searchReq = httpTesting.expectOne(
      `/api/orchardmap/search?ZoneId=${zoneId}&LifecycleStatuses=Active&ObjectTypes=Plant`,
    );

    mockEpoch.set(2);

    listReq.flush({
      items: [
        {
          id: taskId,
          taskType: 'RoutineCare',
          status: 'Scheduled',
          targetScope: 'Zone',
          targetDescription: 'Zone One',
          executionDate: '2026-11-28',
          executionMethod: 'Personal',
          isOverdue: false,
          plannedResourceCount: 0,
          rowVersion: 'rv-1',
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

    searchReq.flush({
      hasBoundary: true,
      plants: [],
      positions: [],
      rows: [],
      zones: [],
      truncatedTypes: ['Plant'],
    });

    await loadPromise;
    const plantResult = await plantSearchPromise;

    expect(service.items()).toEqual([]);
    expect(plantResult.ok).toBe(false);
    if (!plantResult.ok) {
      expect(plantResult.error.kind).toBe('discarded');
    }
  });

  it('reports truncated plant search results when orchardMapSearch includes Plant in truncatedTypes', async () => {
    await service.ensureOrchardReady();

    const searchPromise = service.searchActivePlants({ zoneId, searchTerm: 'Ri6' });
    const req = httpTesting.expectOne(
      `/api/orchardmap/search?SearchTerm=Ri6&ZoneId=${zoneId}&LifecycleStatuses=Active&ObjectTypes=Plant`,
    );
    req.flush({
      hasBoundary: true,
      plants: [
        {
          id: '66666666-6666-4666-8666-666666666666',
          zoneId,
          rowId: '77777777-7777-4777-8777-777777777777',
          positionId: '88888888-8888-4888-8888-888888888888',
          positionCode: 5,
          varietyId: '99999999-9999-4999-8999-999999999999',
          varietyCode: 'RI6',
          varietyName: 'Ri6 Durian',
          rowCode: 'R01',
          zoneCode: 'Z1',
          lifecycleStatus: 'Active',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-01-01',
          location: { type: 'Point', coordinates: [106, 10] },
        },
      ],
      positions: [],
      rows: [],
      zones: [],
      truncatedTypes: ['Plant'],
    });

    const result = await searchPromise;
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.truncated).toBe(true);
      expect(result.value.options).toHaveLength(1);
    }
  });

  it('uses FEATURE_FORM_ERRORS for reschedule and cancel mutations and classifies 409/400 errors', async () => {
    await service.ensureOrchardReady();

    const reschedulePromise = service.reschedule(taskId, {
      newExecutionDate: '2026-12-01',
      reason: 'Rain',
      rowVersion: 'rv-1',
    });
    const resReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/reschedule`);
    expect(resReq.request.method).toBe('PATCH');
    expect(resReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    resReq.flush(
      { status: 409, errorCode: 'CareTask.DetailsLockedAfterStart', traceId: 't-lock' },
      { status: 409, statusText: 'Conflict' },
    );

    const resResult = await reschedulePromise;
    expect(resResult.ok).toBe(false);
    if (!resResult.ok) {
      expect(resResult.error.kind).toBe('detailsLocked');
      expect(resResult.error.traceId).toBe('t-lock');
    }

    const cancelPromise = service.cancel(taskId, {
      cancellationReason: 'No longer needed',
      rowVersion: 'rv-1',
    });
    const cancelReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/cancel`);
    expect(cancelReq.request.method).toBe('POST');
    expect(cancelReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    cancelReq.flush({
      id: taskId,
      status: 'Cancelled',
      cancellationReason: 'No longer needed',
      rowVersion: 'rv-2',
    });

    const cancelResult = await cancelPromise;
    expect(cancelResult.ok).toBe(true);
    if (cancelResult.ok) {
      expect(cancelResult.value.status).toBe('Cancelled');
      expect(cancelResult.value.rowVersion).toBe('rv-2');
    }
  });

  it('sets noOrchard state when ensureOrchardReady detects missing orchard assignment', async () => {
    mockOrchardId.set(null);
    mockContextData.set(null);
    mockIsNoOrchard.set(true);

    const resolved = await service.ensureOrchardReady();
    expect(resolved).toBeNull();
    expect(service.orchardState()).toBe('noOrchard');
  });

  it('dispatches CareSchedule timeline to cropSeasonsGetCareSchedule vs orchardsGetCareSchedule, classifies 503 ConsistentReadUnavailable, and guards race tokens (UC-051)', async () => {
    const seasonId = '55555555-5555-4555-8555-555555555555';
    const stageId = '66666666-6666-4666-8666-666666666666';

    const initPromise = service.initCareSchedule({ cropSeasonId: seasonId, stageId });
    await Promise.resolve();
    await Promise.resolve();

    httpTesting.expectOne(`/api/orchards/${orchardA}/zones/all`).flush({ items: [] });
    httpTesting
      .expectOne(`/api/crop-seasons?memberOrchardId=${orchardA}&pageNumber=1&pageSize=100`)
      .flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    httpTesting.expectOne(`/api/crop-seasons/${seasonId}`).flush({
      id: seasonId,
      stages: [{ stageId, stageOrder: 1, stageName: 'Flowering', status: 'Active' }],
    });

    const seasonReq = httpTesting.expectOne(
      (req) =>
        req.url === `/api/crop-seasons/${seasonId}/care-schedule` &&
        req.params.get('stageId') === stageId,
    );
    expect(seasonReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    seasonReq.flush({
      orchardId: orchardA,
      orchardName: 'Orchard Alpha',
      cropSeasonId: seasonId,
      cropSeasonName: '2026 Season',
      hasSeasonalPlan: true,
      asOfDate: '2026-11-26',
      summaryMetrics: {
        totalItems: 3,
        overdueCount: 1,
        dueCount: 1,
        waitingVerificationCount: 0,
        completedVerifiedCount: 0,
        plannedCount: 1,
      },
      pagedTimeline: {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
    });
    await initPromise;

    expect(service.scheduleData()?.summaryMetrics?.totalItems).toBe(3);
    expect(service.scheduleStages().map((s) => s.id)).toEqual([stageId]);

    // Switching cropSeasonId to null uses orchardsGetCareSchedule with comma-separated status & operationalState
    const orchardSchedulePromise = service.setScheduleFilters({
      cropSeasonId: null,
      zoneId,
      stageId: null,
      careType: 'Recurring',
      statuses: ['Scheduled', 'Planned'],
      operationalStates: ['Overdue', 'Due'],
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
    });

    const orchardReq = httpTesting.expectOne(
      (req) =>
        req.url === `/api/orchards/${orchardA}/care-schedule` &&
        req.params.get('zoneId') === zoneId &&
        req.params.get('careType') === 'Recurring' &&
        req.params.get('status') === 'Scheduled,Planned' &&
        req.params.get('operationalState') === 'Overdue,Due',
    );
    orchardReq.flush(
      {
        status: 503,
        errorCode: 'CareSchedule.ConsistentReadUnavailable',
        traceId: 'trace-503-svc',
      },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await orchardSchedulePromise;

    expect(service.scheduleError()?.kind).toBe('consistentReadUnavailable');
    expect(service.scheduleError()?.traceId).toBe('trace-503-svc');

    // Race guard: orchard change invalidates in-flight schedule read
    const staleLoad = service.loadCareSchedule();
    const staleReq = httpTesting.expectOne(
      (req) => req.url === `/api/orchards/${orchardA}/care-schedule`,
    );
    mockOrchardId.set(orchardB);
    staleReq.flush({
      orchardId: orchardA,
      orchardName: 'Stale Orchard',
      asOfDate: '2026-11-26',
      summaryMetrics: {
        totalItems: 99,
        overdueCount: 0,
        dueCount: 0,
        waitingVerificationCount: 0,
        completedVerifiedCount: 0,
        plannedCount: 0,
      },
      pagedTimeline: {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
    });
    await staleLoad;
    expect(service.scheduleData()?.summaryMetrics?.totalItems).not.toBe(99);
    TestBed.flushEffects();
    expect(service.scheduleData()).toBeNull();
  });
});
