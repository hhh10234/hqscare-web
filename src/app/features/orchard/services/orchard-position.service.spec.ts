import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { OrchardContextService } from './orchard-context.service';
import { OrchardPositionService } from './orchard-position.service';

describe('OrchardPositionService', () => {
  let service: OrchardPositionService;
  let httpMock: HttpTestingController;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let orchardId: ReturnType<typeof signal<string | null>>;

  beforeEach(() => {
    sessionEpoch = signal(1);
    orchardId = signal<string | null>('orchard-1');

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        OrchardPositionService,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: sessionEpoch.asReadonly(),
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: orchardId.asReadonly(),
          },
        },
      ],
    });

    service = TestBed.inject(OrchardPositionService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('loads positions with GET and ownership context flags', async () => {
    const promise = service.getPositions('orchard-1', 'zone-1', 'row-1');
    const req = httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions');
    expect(req.request.method).toBe('GET');

    req.flush({
      rowId: 'row-1',
      rowCount: 1,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          coordinates: { longitude: 106.1, latitude: 10.2 },
          hasPlant: false,
          rowVersion: 'rv-1',
        },
      ],
    });

    const result = await promise;
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.positions.length).toBe(1);
      expect(result.value.positions[0].positionCode).toBe(1);
    }
  });

  it('previews and configures positions with layoutSnapshotToken and parses LayoutStale 409 + traceId', async () => {
    const previewPromise = service.previewPositions('orchard-1', 'zone-1', 'row-1', {
      mode: 'Generate',
      count: 10,
    });
    const previewReq = httpMock.expectOne(
      '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/preview',
    );
    expect(previewReq.request.method).toBe('POST');
    expect(previewReq.request.body).toEqual({ mode: 'Generate', count: 10 });

    previewReq.flush({
      mode: 'Generate',
      count: 10,
      layoutSnapshotToken: 'snap-123',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotReduceDueToHistory: false,
      cannotRegenerateDueToPlants: false,
      boundingBox: null,
      positions: [],
    });

    const previewResult = await previewPromise;
    expect(previewResult.ok).toBe(true);

    const configurePromise = service.configurePositions('orchard-1', 'zone-1', 'row-1', {
      mode: 'Generate',
      count: 10,
      layoutSnapshotToken: 'snap-123',
    });
    const configReq = httpMock.expectOne(
      '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions',
    );
    expect(configReq.request.method).toBe('POST');
    configReq.flush(
      {
        status: 409,
        errorCode: 'PlantPosition.LayoutStale',
        traceId: 'trace-layout-9',
        detail: 'Stale',
      },
      { status: 409, statusText: 'Conflict' },
    );

    const configureResult = await configurePromise;
    expect(configureResult.ok).toBe(false);
    if (!configureResult.ok) {
      expect(configureResult.error.kind).toBe('layoutStale');
      expect(configureResult.error.errorCode).toBe('PlantPosition.LayoutStale');
      expect(configureResult.error.traceId).toBe('trace-layout-9');
      expect(configureResult.error.messageKey).toBe(
        'Row layout changed in another session. Reload before continuing.',
      );
    }
  });

  it('parses RFC 9457 coordinate validation errors and Common.ConcurrencyConflict on coordinate correction', async () => {
    const valPromise = service.correctCoordinates('orchard-1', 'zone-1', 'row-1', 'pos-1', {
      coordinates: { longitude: 200, latitude: 10.2 },
      rowVersion: 'rv-1',
    });
    const valReq = httpMock.expectOne(
      '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1',
    );
    expect(valReq.request.method).toBe('PATCH');
    valReq.flush(
      {
        status: 400,
        errorCode: 'Common.ValidationFailed',
        traceId: 'trace-val-1',
        validationErrors: [
          {
            field: '$.coordinates.longitude',
            code: 'PlantPosition.Coordinates.LongitudeOutOfRange',
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );

    const valResult = await valPromise;
    expect(valResult.ok).toBe(false);
    if (!valResult.ok) {
      expect(valResult.error.kind).toBe('validation');
      expect(valResult.error.traceId).toBe('trace-val-1');
      expect(valResult.error.fieldErrors['longitude']).toBe(
        'Longitude must be between -180 and 180.',
      );
    }

    const conflictPromise = service.correctCoordinates('orchard-1', 'zone-1', 'row-1', 'pos-1', {
      coordinates: { longitude: 106.2, latitude: 10.2 },
      rowVersion: 'rv-1',
    });
    const conflictReq = httpMock.expectOne(
      '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1',
    );
    conflictReq.flush(
      {
        status: 409,
        errorCode: 'Common.ConcurrencyConflict',
        traceId: 'trace-cc-1',
      },
      { status: 409, statusText: 'Conflict' },
    );

    const conflictResult = await conflictPromise;
    expect(conflictResult.ok).toBe(false);
    if (!conflictResult.ok) {
      expect(conflictResult.error.kind).toBe('conflict');
      expect(conflictResult.error.traceId).toBe('trace-cc-1');
    }
  });

  it('discards result safely when sessionEpoch or orchardId changes mid-flight', async () => {
    const p1 = service.getPositions('orchard-1', 'zone-1', 'row-1');
    const req1 = httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions');
    sessionEpoch.set(2);
    req1.flush({ rowId: 'row-1', rowCount: 0, positions: [] });

    const r1 = await p1;
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.error.kind).toBe('discarded');
    }

    const p2 = service.getPositions('orchard-1', 'zone-1', 'row-1');
    const req2 = httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions');
    orchardId.set('orchard-2');
    req2.flush({ rowId: 'row-1', rowCount: 0, positions: [] });

    const r2 = await p2;
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.error.kind).toBe('discarded');
    }
  });
});
