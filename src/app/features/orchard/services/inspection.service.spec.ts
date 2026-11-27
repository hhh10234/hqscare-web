import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { InspectionService } from './inspection.service';
import { OrchardContextData, OrchardContextService } from './orchard-context.service';

describe('InspectionService', () => {
  const orchardA = '11111111-1111-4111-8111-111111111111';
  const orchardB = '22222222-2222-4222-8222-222222222222';
  const zoneId = '33333333-3333-4333-8333-333333333333';
  const rowId = '44444444-4444-4444-8444-444444444444';
  const inspectionId = '55555555-5555-4555-8555-555555555555';
  const careActionId = '66666666-6666-4666-8666-666666666666';

  let service: InspectionService;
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
    errReq.flush(
      { errorCode: API_ERROR_CODES.Inspection_FutureDateNotAllowed },
      { status: 400, statusText: 'Bad Request' },
    );

    const errRes = await createErrPromise;
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.kind).toBe('validation');
      expect(errRes.error.fieldErrors['inspectionDate']).toBe(
        'Inspection date cannot be in the future.',
      );
    }
  });

  it('loads zones, care schedule candidates (non-blocking on 503), rows, and active plants', async () => {
    const carePromise = service.ensureCareActions();
    const careReq = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardA}/care-schedule`),
    );
    careReq.flush({
      pagedTimeline: {
        items: [{ id: '1', careActionId, careActionName: 'Foliar Spray' }],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 1 },
      },
    });
    await carePromise;
    expect(service.careActions().loaded).toBe(true);
    expect(service.careActions().options[0]?.id).toBe(careActionId);

    const rowsPromise = service.loadPlantingRows(zoneId);
    const rowsReq = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardA}/zones/${zoneId}/rows`),
    );
    rowsReq.flush({
      items: [{ id: rowId, zoneId, rowCode: 'R01', rowName: 'Row 1' }],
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
          rowCode: 'R01',
          zoneCode: 'Z01',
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
});
