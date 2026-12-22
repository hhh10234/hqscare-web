import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { CareTaskSummaryResponse as CareTaskSummaryDto } from '@api/models/care-task-summary-response';
import { ScheduleCareTaskRequest as ScheduleCareTaskRequestDto } from '@api/models/schedule-care-task-request';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { CareTaskService } from './care-task.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

describe('CareTaskService', () => {
  const orchardA = '11111111-1111-4111-8111-111111111111';
  const orchardB = '22222222-2222-4222-8222-222222222222';
  const zoneId = '33333333-3333-4333-8333-333333333333';
  const taskId = '44444444-4444-4444-8444-444444444444';
  const scheduleBody = {
    rowVersion: 'AAAAAAAAAAE=',
    executionDate: '2026-12-08',
    targetScope: 'Zone',
    targetZoneId: zoneId,
    executionMethod: 'Personal',
  } satisfies ScheduleCareTaskRequestDto;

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

  it('gets names in timeline batches by pending task ID and stops when the visible rows are found', async () => {
    const row: CareTaskSummaryDto = {
      id: taskId,
      status: 'PendingScheduling',
      taskType: 'RoutineCare',
      executionDate: null,
      executionMethod: null,
      targetDescription: null,
      targetScope: null,
      plannedResourceCount: 0,
      rowVersion: 'v1',
      isOverdue: false,
      expectedDate: '2026-12-08',
    };
    const anotherTaskId = '55555555-5555-4555-8555-555555555555';
    const pending = service.getPendingTaskNames(
      [row, { ...row, id: anotherTaskId, expectedDate: '2026-12-01' }],
      () => true,
    );

    const url = '/api/orchards/' + orchardA + '/care-schedule';
    const firstPage = httpTesting.expectOne(
      (req) => req.url === url && req.params.get('pageNumber') === '1',
    );
    expect(firstPage.request.params.get('status')).toBe('Planned');
    expect(firstPage.request.params.get('fromDate')).toBe('2026-12-01');
    expect(firstPage.request.params.get('toDate')).toBe('2026-12-08');
    expect(firstPage.request.params.get('pageSize')).toBe('100');
    firstPage.flush({
      pagedTimeline: {
        items: [
          { id: anotherTaskId, careActionName: 'Unlinked' },
          { pendingCareTaskId: taskId, careActionName: 'Watering' },
        ],
        metadata: { hasNextPage: true },
      },
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    const secondPage = httpTesting.expectOne(
      (req) => req.url === url && req.params.get('pageNumber') === '2',
    );
    secondPage.flush({
      pagedTimeline: {
        items: [{ pendingCareTaskId: anotherTaskId, careActionName: 'Garden check' }],
        metadata: { hasNextPage: true },
      },
    });
    await expect(pending).resolves.toEqual(
      new Map([
        [taskId, 'Watering'],
        [anotherTaskId, 'Garden check'],
      ]),
    );
    httpTesting.expectNone((req) => req.url === url);

    const stale = service.getPendingTaskNames([row], () => true);
    const staleRequest = httpTesting.expectOne((req) => req.url === url);
    mockOrchardId.set(orchardB);
    staleRequest.flush({
      pagedTimeline: { items: [{ pendingCareTaskId: taskId, careActionName: 'Old orchard' }] },
    });
    await expect(stale).resolves.toEqual(new Map());
  });

  it('initializes orchard context, zones, crop seasons, and scoped care task list', async () => {
    const seasonId = '55555555-5555-4555-8555-555555555555';
    const initPromise = service.init({ cropSeasonId: seasonId });
    await Promise.resolve();
    await Promise.resolve();

    httpTesting.expectOne(`/api/orchards/${orchardA}/zones/all`).flush({
      items: [{ id: zoneId, zoneName: 'Zone One' }],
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

  it('requests worker updates in pages of twelve without replacing the detail request', async () => {
    await service.ensureOrchardReady();
    const detail = service.getById(taskId);
    for (const pageNumber of [1, 2]) {
      const pending =
        pageNumber === 1
          ? service.getProgressUpdates(taskId)
          : service.getProgressUpdates(taskId, pageNumber);
      const req = httpTesting.expectOne(
        (request) => request.url === '/api/care-tasks/' + taskId + '/progress-updates',
      );
      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('pageNumber')).toBe(String(pageNumber));
      expect(req.request.params.get('pageSize')).toBe('12');
      const value = {
        items: [],
        metadata: {
          pageNumber,
          pageSize: 12,
          totalPages: 2,
          totalCount: 13,
          hasPreviousPage: pageNumber > 1,
          hasNextPage: pageNumber < 2,
        },
      };
      req.flush(value);
      expect(await pending).toEqual({ ok: true, value });
    }
    httpTesting.expectOne('/api/care-tasks/' + taskId).flush({ id: taskId });
    expect((await detail).ok).toBe(true);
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

  it.each([false, true])(
    'sends one same-ID PUT with exact resource semantics (explicit: %s)',
    async (explicit) => {
      const body = explicit ? { ...scheduleBody, plannedResources: [] } : scheduleBody;
      const pending = service.schedule(taskId, body, []);
      expect(service.saving()).toBe(true);
      const req = httpTesting.expectOne({
        method: 'PUT',
        url: `/api/care-tasks/${taskId}/schedule`,
      });
      expect(req.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
      expect(req.request.serializeBody()).toBe(JSON.stringify(body));
      const saved = {
        id: taskId,
        status: 'Scheduled',
        rowVersion: 'AAAAAAAAAAI=',
        shortageWarnings: [{ inventoryItemId: zoneId, shortageQuantity: 7 }],
      };
      req.flush(saved);

      await expect(pending).resolves.toEqual({ ok: true, value: saved });
      expect(service.saving()).toBe(false);
    },
  );

  it.each([
    [400, 'Common.ValidationFailed', 'validation'],
    [403, 'AccessDenied', 'forbidden'],
    [404, API_ERROR_CODES.CareTask_NotFound, 'notFound'],
    [409, API_ERROR_CODES.Common_ConcurrencyConflict, 'conflict'],
    [409, API_ERROR_CODES.CareTask_InvalidStatusTransition, 'invalidTransition'],
    [409, API_ERROR_CODES.CarePlanAdjustment_PhiEvidenceInsufficient, 'error'],
    [409, API_ERROR_CODES.CarePlanAdjustment_PhiShorteningForbidden, 'error'],
  ])('classifies a scheduling rejection (%s, %s)', async (status, errorCode, kind) => {
    const pending = service.schedule(taskId, scheduleBody, []);
    const req = httpTesting.expectOne({ method: 'PUT', url: `/api/care-tasks/${taskId}/schedule` });
    req.flush(
      {
        status,
        title: 'Backend detail is not user-facing',
        errorCode,
        validationErrors:
          status === 400
            ? [
                {
                  field: 'executionDate',
                  code: API_ERROR_CODES.CareTask_PastExecutionDateNotAllowed,
                },
              ]
            : [],
      },
      { status, statusText: 'Rejected' },
    );
    const result = await pending;
    expect(result).toMatchObject({ ok: false, error: { kind, errorCode } });
    if (errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiEvidenceInsufficient) {
      expect(result).toMatchObject({
        error: { messageKey: 'PHI evidence is insufficient for this care plan adjustment.' },
      });
    }
    if (errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiShorteningForbidden) {
      expect(result).toMatchObject({
        error: { messageKey: 'PHI cannot be shortened by a care plan adjustment.' },
      });
    }
  });

  it('discards a schedule response after the orchard changes during the PUT', async () => {
    const pending = service.schedule(taskId, scheduleBody, []);
    const req = httpTesting.expectOne({ method: 'PUT', url: `/api/care-tasks/${taskId}/schedule` });
    mockOrchardId.set(orchardB);
    req.flush({
      id: taskId,
      status: 'Scheduled',
      rowVersion: 'AAAAAAAAAAI=',
      shortageWarnings: [],
    });
    await expect(pending).resolves.toMatchObject({ ok: false, error: { kind: 'discarded' } });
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
          varietyName: 'Ri6 Durian',
          rowName: 'Row 1',
          zoneName: 'Zone A',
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

  it('handles start, multipart upload with Idempotency-Key, photo Blob fetch/error parsing, complete, rework, and verify (UC-057, UC-058)', async () => {
    const startPromise = service.startTask(taskId, 'rv-1');
    const startReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/start`);
    expect(startReq.request.method).toBe('POST');
    expect(startReq.request.body).toEqual({ rowVersion: 'rv-1' });
    startReq.flush({ id: taskId, status: 'InProgress', rowVersion: 'rv-2' });
    const startRes = await startPromise;
    expect(startRes.ok).toBe(true);

    const file = new File([new Uint8Array([1, 2, 3])], 'proof.png', { type: 'image/png' });
    const uploadPromise = service.uploadPhoto(taskId, file, 'idem-key-uuid-1');
    expect(service.uploadingPhotos()).toBe(true);
    const uploadReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/photos`);
    expect(uploadReq.request.method).toBe('POST');
    expect(uploadReq.request.headers.get('Idempotency-Key')).toBe('idem-key-uuid-1');
    expect(uploadReq.request.body instanceof FormData).toBe(true);
    uploadReq.flush({
      id: 'photo-1',
      taskId,
      fileName: 'proof.png',
      fileSize: 3,
      contentType: 'image/png',
      width: 100,
      height: 100,
      uploadedAt: '2026-11-27T01:00:00Z',
    });
    const uploadRes = await uploadPromise;
    expect(uploadRes.ok).toBe(true);
    expect(service.uploadingPhotos()).toBe(false);

    // GetPhoto WebP variant + Blob error extraction
    const blobOkPromise = service.getPhotoBlob(taskId, 'photo-1', 'image/webp');
    const blobOkReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/photos/photo-1`);
    expect(blobOkReq.request.headers.get('Accept')).toBe('image/webp');
    expect(blobOkReq.request.responseType).toBe('blob');
    blobOkReq.flush(new Blob([new Uint8Array([9, 8])], { type: 'image/webp' }));
    const blobOkRes = await blobOkPromise;
    expect(blobOkRes.ok).toBe(true);

    const blobErrPromise = service.getPhotoBlob(taskId, 'photo-2', 'image/png');
    const blobErrReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/photos/photo-2`);
    expect(blobErrReq.request.headers.get('Accept')).toBe('image/png');
    blobErrReq.flush(
      new Blob(
        [
          JSON.stringify({
            status: 503,
            errorCode: 'Storage.BlobUnavailable',
            traceId: 'trace-photo-503',
          }),
        ],
        { type: 'application/problem+json' },
      ),
      { status: 503, statusText: 'Service Unavailable' },
    );
    const blobErrRes = await blobErrPromise;
    expect(blobErrRes.ok).toBe(false);
    if (!blobErrRes.ok) {
      expect(blobErrRes.error.kind).toBe('storageUnavailable');
      expect(blobErrRes.error.traceId).toBe('trace-photo-503');
    }

    // Complete & Rework & Verify (mapping resourceVerifications[0] error)
    const completePromise = service.completeTask(taskId, {
      photoAttachmentIds: ['photo-1'],
      completionNotes: 'Finished spraying',
      rowVersion: 'rv-2',
    });
    const completeReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/complete`);
    expect(completeReq.request.body).toEqual({
      photoAttachmentIds: ['photo-1'],
      completionNotes: 'Finished spraying',
      rowVersion: 'rv-2',
    });
    completeReq.flush({ id: taskId, status: 'Completed', rowVersion: 'rv-3' });
    expect((await completePromise).ok).toBe(true);

    const reworkPromise = service.reworkTask(taskId, {
      reworkReason: 'Blurry photo',
      rowVersion: 'rv-3',
    });
    const reworkReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/rework`);
    expect(reworkReq.request.body).toEqual({ reworkReason: 'Blurry photo', rowVersion: 'rv-3' });
    reworkReq.flush({ id: taskId, status: 'InProgress', rowVersion: 'rv-4' });
    expect((await reworkPromise).ok).toBe(true);

    const verifyErrPromise = service.verifyTask(
      taskId,
      {
        actualVerifiedDate: '2026-11-27',
        totalLaborCost: 200000,
        resourceVerifications: [
          {
            inventoryItemId: 'item-tool-1',
            actualQuantityUsed: null,
            returnedQuantity: 1,
            damagedQuantity: 0,
            lostQuantity: 0,
          },
        ],
        rowVersion: 'rv-4',
      },
      ['item-tool-1'],
    );
    const verifyReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/verify`);
    verifyReq.flush(
      {
        status: 400,
        errorCode: 'CareTask.ToolQuantityMismatch',
        validationErrors: [
          {
            field: 'resourceVerifications[0].returnedQuantity',
            code: 'CareTask.ResourceVerifications.ItemInvalid',
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    const verifyRes = await verifyErrPromise;
    expect(verifyRes.ok).toBe(false);
    if (!verifyRes.ok) {
      expect(verifyRes.error.kind).toBe('toolQuantityMismatch');
    }
  });

  it('handles WorkerInvitation 404 empty state, X-Task-RowVersion header extraction, rejoin mutations, labor cost, and session race guard (UC-056)', async () => {
    const invGetPromise = service.getWorkerInvitation(taskId);
    const invGetReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/worker-invitation`);
    expect(invGetReq.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    invGetReq.flush(
      { status: 404, errorCode: 'WorkerPortal.InvitationNotFound' },
      { status: 404, statusText: 'Not Found' },
    );
    const invGetRes = await invGetPromise;
    expect(invGetRes.ok).toBe(false);
    if (!invGetRes.ok) {
      expect(invGetRes.error.kind).toBe('invitationNotFound');
    }

    const createInvPromise = service.createOrReturnWorkerInvitation(taskId, 'rv-1');
    const createInvReq = httpTesting.expectOne(`/api/care-tasks/${taskId}/worker-invitation`);
    expect(createInvReq.request.method).toBe('POST');
    createInvReq.flush({
      taskId,
      invitationUrl: 'https://portal.hqscare.local/join/abc',
      generation: 1,
      invitationActive: true,
      rowVersion: 'rv-2',
    });
    expect((await createInvPromise).ok).toBe(true);

    const revokeInvPromise = service.revokeWorkerInvitation(taskId, 'rv-2');
    const revokeInvReq = httpTesting.expectOne(
      `/api/care-tasks/${taskId}/worker-invitation/revoke`,
    );
    expect(revokeInvReq.request.body).toEqual({ rowVersion: 'rv-2' });
    revokeInvReq.flush({ taskId, invitationActive: false, rowVersion: 'rv-3' });
    expect((await revokeInvPromise).ok).toBe(true);

    // Rejoin queue with empty items[] MUST preserve X-Task-RowVersion header
    const rejoinPromise = service.getWorkerRejoinRequests(taskId, 1, 10, 'rv-old');
    const rejoinReq = httpTesting.expectOne(
      `/api/care-tasks/${taskId}/worker-rejoin-requests?pageNumber=1&pageSize=10`,
    );
    rejoinReq.flush(
      {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 10,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      { headers: { 'X-Task-RowVersion': 'rv-hdr-from-server' } },
    );
    const rejoinRes = await rejoinPromise;
    expect(rejoinRes.ok).toBe(true);
    if (rejoinRes.ok) {
      expect(rejoinRes.value.taskRowVersion).toBe('rv-hdr-from-server');
    }

    const reservePromise = service.reserveWorkerRejoinAdmission(taskId, {
      admissionReceiptId: 'rcpt-123',
      taskRowVersion: 'rv-hdr-from-server',
    });
    const reserveReq = httpTesting.expectOne(
      `/api/care-tasks/${taskId}/worker-rejoin-admission-reservations`,
    );
    expect(reserveReq.request.body).toEqual({
      admissionReceiptId: 'rcpt-123',
      taskRowVersion: 'rv-hdr-from-server',
    });
    reserveReq.flush({
      reservationId: 'res-1',
      taskId,
      admissionReceiptId: 'rcpt-123',
      status: 'Active',
      expiresAt: '2026-11-27T02:00:00Z',
      taskRowVersion: 'rv-4',
    });
    expect((await reservePromise).ok).toBe(true);

    const approvePromise = service.approveWorkerRejoinRequest(taskId, 'req-1', {
      selectedWorkerId: zoneId,
      requestRowVersion: 'rrv-1',
      taskRowVersion: 'rv-4',
    });
    const approveReq = httpTesting.expectOne(
      `/api/care-tasks/${taskId}/worker-rejoin-requests/req-1/approve`,
    );
    expect(approveReq.request.body).toEqual({
      selectedWorkerId: zoneId,
      requestRowVersion: 'rrv-1',
      taskRowVersion: 'rv-4',
    });
    approveReq.flush({
      requestId: 'req-1',
      status: 'Approved',
      requestRowVersion: 'rrv-2',
      taskRowVersion: 'rv-5',
    });
    expect((await approvePromise).ok).toBe(true);

    const denyPromise = service.denyWorkerRejoinRequest(taskId, 'req-2', {
      requestRowVersion: 'rrv-10',
      taskRowVersion: 'rv-5',
    });
    const denyReq = httpTesting.expectOne(
      `/api/care-tasks/${taskId}/worker-rejoin-requests/req-2/deny`,
    );
    expect(denyReq.request.body).toEqual({
      requestRowVersion: 'rrv-10',
      taskRowVersion: 'rv-5',
    });
    denyReq.flush({
      requestId: 'req-2',
      status: 'Denied',
      requestRowVersion: 'rrv-11',
      taskRowVersion: 'rv-6',
    });
    expect((await denyPromise).ok).toBe(true);

    const laborPromise = service.getLaborCost(taskId);
    const laborReq = httpTesting.expectOne(
      `/api/orchards/${orchardA}/care-tasks/${taskId}/labor-cost`,
    );
    laborReq.flush({
      taskId,
      taskType: 'RoutineCare',
      status: 'InProgress',
      executionMethod: 'Worker',
      executionDate: '2026-11-27',
      startedAt: '2026-11-27T01:00:00Z',
      completedAt: null,
      verifiedAt: null,
      workers: [],
      totalLaborCost: 150000,
      laborCostNote: null,
      rowVersion: 'rv-6',
    });
    expect((await laborPromise).ok).toBe(true);

    // Session epoch drift discards late rejoin queue response
    const staleRejoinPromise = service.getWorkerRejoinRequests(taskId, 1, 10, 'rv-6');
    const staleRejoinReq = httpTesting.expectOne(
      `/api/care-tasks/${taskId}/worker-rejoin-requests?pageNumber=1&pageSize=10`,
    );
    mockEpoch.set(2);
    staleRejoinReq.flush(
      {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 10,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      { headers: { 'X-Task-RowVersion': 'rv-stale-epoch' } },
    );
    const staleRejoinRes = await staleRejoinPromise;
    expect(staleRejoinRes.ok).toBe(false);
    if (!staleRejoinRes.ok) {
      expect(staleRejoinRes.error.kind).toBe('discarded');
    }
  });
});
