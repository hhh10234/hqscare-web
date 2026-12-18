import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FindingService } from './finding.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

describe('FindingService', () => {
  const orchardA = '11111111-1111-4111-8111-111111111111';
  const orchardB = '22222222-2222-4222-8222-222222222222';
  const findingId = '33333333-3333-4333-8333-333333333333';
  const photoId = '44444444-4444-4444-8444-444444444444';
  const itemId = '55555555-5555-4555-8555-555555555555';
  const taskId = '66666666-6666-4666-8666-666666666666';

  let service: FindingService;
  let httpTesting: HttpTestingController;
  let mockEpoch: ReturnType<typeof signal<number>>;
  let mockOrchardId: ReturnType<typeof signal<string | null>>;
  let mockContextData: ReturnType<typeof signal<OrchardContextData | null>>;
  let mockIsNoOrchard: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    mockEpoch = signal(1);
    mockOrchardId = signal<string | null>(orchardA);
    mockContextData = signal<OrchardContextData | null>({
      orchardId: orchardA,
      orchardName: 'Orchard Alpha',
      hasBoundary: true,
    });
    mockIsNoOrchard = signal(false);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        FindingService,
        {
          provide: AuthService,
          useValue: { sessionEpoch: mockEpoch },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: mockOrchardId,
            data: mockContextData,
            isNoOrchard: mockIsNoOrchard,
            ensureInitialized: vi.fn().mockImplementation(() => Promise.resolve(mockContextData())),
            retry: vi.fn().mockImplementation(() => Promise.resolve(mockContextData())),
          },
        },
      ],
    });

    service = TestBed.inject(FindingService);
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

  it('loads findings while preventing conflicting status=Resolved + isUnresolved=true query params', async () => {
    const loadPromise = service.init({ status: 'Resolved', isUnresolved: true });
    await Promise.resolve();
    await Promise.resolve();

    const req = httpTesting.expectOne((r) => r.url.includes(`/api/orchards/${orchardA}/findings`));
    expect(req.request.params.get('status')).toBe('Resolved');
    expect(req.request.params.has('isUnresolved')).toBe(false);
    req.flush({
      items: [{ id: findingId, status: 'Resolved', descriptionSnippet: 'Leaf spot' }],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });

    await loadPromise;
    expect(service.items()).toHaveLength(1);
    expect(service.filters().isUnresolved).toBe(false);
  });

  it('uploads photo with Idempotency-Key and downloads Blob photos or parses bounded Blob ProblemDetails', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'leaf.png', { type: 'image/png' });
    const uploadPromise = service.uploadPhoto(findingId, file, 'idem-key-123');
    expect(service.uploadingPhotos()).toBe(true);

    const uploadReq = httpTesting.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}/photos`),
    );
    expect(uploadReq.request.headers.get('Idempotency-Key')).toBe('idem-key-123');
    expect(uploadReq.request.body instanceof FormData).toBe(true);
    uploadReq.flush({
      id: photoId,
      findingId,
      fileName: 'leaf.png',
      contentType: 'image/png',
      fileSize: 3,
      width: 100,
      height: 100,
      uploadedAt: '2026-11-27T01:00:00Z',
    });

    const uploadRes = await uploadPromise;
    expect(uploadRes.ok).toBe(true);
    expect(service.uploadingPhotos()).toBe(false);

    const blobPromise = service.getPhotoBlob(findingId, photoId, 'image/webp');
    const getReq = httpTesting.expectOne(
      (r) =>
        r.method === 'GET' &&
        r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}/photos/${photoId}`),
    );
    expect(getReq.request.headers.get('Accept')).toBe('image/webp');
    getReq.flush(new Blob(['webp-bytes'], { type: 'image/webp' }));

    const blobRes = await blobPromise;
    expect(blobRes.ok).toBe(true);

    const errBlobPromise = service.getPhotoBlob(findingId, photoId, 'image/jpeg');
    const errGetReq = httpTesting.expectOne(
      (r) =>
        r.method === 'GET' &&
        r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}/photos/${photoId}`),
    );
    errGetReq.flush(
      new Blob(
        [
          JSON.stringify({
            status: 503,
            errorCode: API_ERROR_CODES.Storage_BlobUnavailable,
            traceId: 'blob-tr',
          }),
        ],
        { type: 'application/problem+json' },
      ),
      { status: 503, statusText: 'Service Unavailable' },
    );

    const errBlobRes = await errBlobPromise;
    expect(errBlobRes.ok).toBe(false);
    if (!errBlobRes.ok) {
      expect(errBlobRes.error.kind).toBe('storageUnavailable');
      expect(errBlobRes.error.traceId).toBe('blob-tr');
    }
  });

  it('submits addObservation, resolve, and createCorrectiveTask with snapshot resource error attribution', async () => {
    const obsPromise = service.addObservation(findingId, {
      observationDate: '2026-11-27',
      observation: 'New spots observed',
      rowVersion: 'rv-1',
    });
    const obsReq = httpTesting.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}/observations`),
    );
    obsReq.flush({ id: 'obs-1', updatedFindingRowVersion: 'rv-2' });
    const obsRes = await obsPromise;
    expect(obsRes.ok).toBe(true);

    const resolvePromise = service.resolve(findingId, {
      resolvedDate: '2026-11-27',
      concludingObservation: 'Resolved cleanly',
      rowVersion: 'rv-2',
    });
    const resolveReq = httpTesting.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}/resolve`),
    );
    expect(resolveReq.request.body).toEqual({
      resolvedDate: '2026-11-27',
      concludingObservation: 'Resolved cleanly',
      rowVersion: 'rv-2',
    });
    resolveReq.flush({ id: findingId, status: 'Resolved', rowVersion: 'rv-3' });
    const resolveRes = await resolvePromise;
    expect(resolveRes.ok).toBe(true);

    const correctivePromise = service.createCorrectiveTask(
      findingId,
      {
        executionDate: '2026-11-28',
        chosenTreatment: 'Copper spray',
        workInstructions: 'Spray dawn',
        notes: null,
        findingRowVersion: 'rv-3',
        plannedResources: [{ inventoryItemId: itemId, plannedQuantity: 4 }],
      },
      [{ uid: 'row-uid-1' }],
    );
    const correctiveReq = httpTesting.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}/corrective-tasks`),
    );
    correctiveReq.flush({
      id: taskId,
      updatedFindingRowVersion: 'rv-4',
      shortageWarnings: [{ inventoryItemId: itemId, shortageQuantity: 1 }],
    });
    const correctiveRes = await correctivePromise;
    expect(correctiveRes.ok).toBe(true);
    if (correctiveRes.ok) {
      expect(correctiveRes.value.updatedFindingRowVersion).toBe('rv-4');
      expect(correctiveRes.value.shortageWarnings).toHaveLength(1);
    }

    const correctiveFailPromise = service.createCorrectiveTask(
      findingId,
      {
        executionDate: '2026-11-28',
        chosenTreatment: 'Copper spray',
        workInstructions: null,
        notes: null,
        findingRowVersion: 'rv-4',
        plannedResources: [{ inventoryItemId: itemId, plannedQuantity: 0 }],
      },
      [{ uid: 'row-uid-fail' }],
    );
    const failReq = httpTesting.expectOne(
      (r) =>
        r.method === 'POST' &&
        r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}/corrective-tasks`),
    );
    failReq.flush(
      {
        errorCode: API_ERROR_CODES.Common_ValidationFailed,
        validationErrors: [
          {
            field: 'plannedResources[0].plannedQuantity',
            code: API_ERROR_CODES.CareTask_PlannedResources_InvalidQuantity,
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    const failRes = await correctiveFailPromise;
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.error.resourceErrors['row-uid-fail']?.['plannedQuantity']).toBe(
        'Planned quantity must be greater than 0 with at most 4 decimal places.',
      );
    }
  });

  it('discards delayed getById / createCorrectiveTask responses when sessionEpoch or orchardId changes mid-flight', async () => {
    const getPromise = service.getById(findingId);
    const req = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardA}/findings/${findingId}`),
    );

    mockOrchardId.set(orchardB);
    TestBed.tick();

    req.flush({ id: findingId, status: 'OpenMonitoring' });
    const res = await getPromise;
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.kind).toBe('discarded');
    }

    mockEpoch.set(2);
    TestBed.tick();
    expect(service.orchardState()).toBe('idle');
    expect(service.items()).toEqual([]);

    // Also verify mutation/download methods without per-call tokens rely strictly on isOperationCurrent
    let stillOwned = true;
    const uploadPromise = service.uploadPhoto(
      findingId,
      new File([new Uint8Array([1, 2])], 'late.jpg', { type: 'image/jpeg' }),
      'late-key-1',
      () => stillOwned,
    );
    const uploadReq = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardB}/findings/${findingId}/photos`),
    );
    stillOwned = false;
    uploadReq.flush({ id: photoId });
    const uploadRes = await uploadPromise;
    expect(uploadRes.ok).toBe(false);
    if (!uploadRes.ok) {
      expect(uploadRes.error.kind).toBe('discarded');
    }
    expect(service.uploadingPhotos()).toBe(false);

    const taskPromise = service.createCorrectiveTask(
      findingId,
      {
        executionDate: '2026-11-28',
        chosenTreatment: 'Copper spray',
        workInstructions: null,
        notes: null,
        findingRowVersion: 'rv-1',
        plannedResources: [],
      },
      [],
    );
    const taskReq = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardB}/findings/${findingId}/corrective-tasks`),
    );
    mockEpoch.set(3);
    TestBed.tick();
    taskReq.flush({ id: taskId, updatedFindingRowVersion: 'rv-2', shortageWarnings: [] });
    const taskRes = await taskPromise;
    expect(taskRes.ok).toBe(false);
    if (!taskRes.ok) {
      expect(taskRes.error.kind).toBe('discarded');
    }
    expect(service.saving()).toBe(false);
  });
});
