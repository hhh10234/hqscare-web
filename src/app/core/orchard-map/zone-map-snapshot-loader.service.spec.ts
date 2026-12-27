import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiConfiguration } from '@api/api-configuration';
import { GeoJsonPolygon as GeoJsonPolygonDto } from '@api/models/geo-json-polygon';
import { MapZoneResponse as MapZoneDto } from '@api/models/map-zone-response';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { AuthService } from '@core/auth/auth.service';
import { MapConfigService } from '@core/config/map-config.service';
import { ZoneMapSnapshotLoaderService } from './zone-map-snapshot-loader.service';

const ORCHARD_ID = '59f76790-0e77-4c55-ba78-a1e72d410985';
const ZONE_1_ID = '11111111-1111-4111-8111-111111111111';

const BOUNDARY_POLYGON: GeoJsonPolygonDto = {
  type: 'Polygon',
  coordinates: [
    [
      [106.6, 10.6],
      [106.61, 10.6],
      [106.61, 10.61],
      [106.6, 10.61],
      [106.6, 10.6],
    ],
  ],
};

const ZONE_1_POLYGON: GeoJsonPolygonDto = {
  type: 'Polygon',
  coordinates: [
    [
      [106.601, 10.601],
      [106.604, 10.601],
      [106.604, 10.604],
      [106.601, 10.604],
      [106.601, 10.601],
    ],
  ],
};

function buildMapDto(orchardName = 'Huy Hoang Orchard'): OrchardMapDto {
  const zones: MapZoneDto[] = [
    {
      id: ZONE_1_ID,
      zoneName: 'Zone Alpha',
      polygon: ZONE_1_POLYGON,
      careAttentionCount: 1,
      unresolvedFindingCount: 0,
    },
  ];
  return {
    orchardId: ORCHARD_ID,
    orchardName,
    hasBoundary: true,
    boundary: BOUNDARY_POLYGON,
    status: 'Active',
    truncatedLayers: [],
    zones,
    rows: [],
    positions: [],
  };
}

describe('ZoneMapSnapshotLoaderService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('reuses epoch-scoped cache and refetches on forceRefresh or sessionEpoch change', async () => {
    const epoch = signal(1);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: 'https://api.example.test' } },
        { provide: AuthService, useValue: { sessionEpoch: epoch } },
      ],
    });

    const service = TestBed.inject(ZoneMapSnapshotLoaderService);
    const httpTesting = TestBed.inject(HttpTestingController);

    const p1 = service.loadSnapshot(false);
    const req1 = httpTesting.expectOne(
      (req) =>
        req.url === 'https://api.example.test/api/orchardmap' &&
        req.params.getAll('Layers')?.join(',') === 'Boundary,Zones',
    );
    req1.flush(buildMapDto('Vườn 1'));
    const r1 = await p1;
    expect(r1.ok).toBe(true);

    // Same epoch cached hit -> 0 HTTP requests
    const r2 = await service.loadSnapshot(false);
    expect(r2.ok).toBe(true);
    httpTesting.expectNone('https://api.example.test/api/orchardmap');

    // forceRefresh triggers fresh fetch
    const p3 = service.loadSnapshot(true);
    const req3 = httpTesting.expectOne(
      (req) =>
        req.url === 'https://api.example.test/api/orchardmap' &&
        req.params.getAll('Layers')?.join(',') === 'Boundary,Zones',
    );
    req3.flush(buildMapDto('Vườn 2'));
    const r3 = await p3;
    expect(r3.ok).toBe(true);
    if (r3.ok) {
      expect(r3.value.orchardName).toBe('Vườn 2');
    }

    // Session epoch change invalidates cached snapshot
    epoch.set(2);
    const p4 = service.loadSnapshot(false);
    const req4 = httpTesting.expectOne(
      (req) =>
        req.url === 'https://api.example.test/api/orchardmap' &&
        req.params.getAll('Layers')?.join(',') === 'Boundary,Zones',
    );
    req4.flush(buildMapDto('Vườn 3'));
    const r4 = await p4;
    expect(r4.ok).toBe(true);
    if (r4.ok) {
      expect(r4.value.orchardName).toBe('Vườn 3');
    }
    httpTesting.verify();
  });

  it('maps HTTP errors cleanly and handles missing HttpClient without throwing', async () => {
    TestBed.configureTestingModule({ providers: [] });
    const bareService = TestBed.inject(ZoneMapSnapshotLoaderService);
    const bareRes = await bareService.loadSnapshot(false);
    expect(bareRes).toEqual({ ok: false, errorKey: 'Could not load orchard map zones.' });
    TestBed.resetTestingModule();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: 'https://api.example.test' } },
      ],
    });
    const service = TestBed.inject(ZoneMapSnapshotLoaderService);
    const httpTesting = TestBed.inject(HttpTestingController);

    const errPromise = service.loadSnapshot(false);
    const errReq = httpTesting.expectOne(
      (req) => req.url === 'https://api.example.test/api/orchardmap',
    );
    errReq.flush(
      { status: 404, errorCode: 'MemberOrchard.NotFoundForOwner' },
      { status: 404, statusText: 'Not Found' },
    );
    const errRes = await errPromise;
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.errorKey).toBe(
        'Your account is not linked to any member orchard yet. Please contact the cooperative.',
      );
    }
    httpTesting.verify();
  });

  it('skips external requests when MapConfigService has no key and validates + caches satellite TileJSON when configured', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }));

    TestBed.configureTestingModule({
      providers: [MapConfigService],
    });
    const service = TestBed.inject(ZoneMapSnapshotLoaderService);

    expect(await service.loadSatelliteTiles()).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    TestBed.resetTestingModule();
    vi.restoreAllMocks();

    const apiKey = 'test-map-key-123';
    const tileTemplate = `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${apiKey}`;
    const validFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === '/config/map-config.json') {
        return Promise.resolve(
          new Response(JSON.stringify({ maptilerApiKey: apiKey }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${apiKey}`) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              tiles: [tileTemplate],
              minzoom: 0,
              maxzoom: 20,
              tileSize: 256,
              attribution: '<a href="https://www.maptiler.com/copyright/">© MapTiler</a>',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch URL: ${url}`));
    });

    TestBed.configureTestingModule({
      providers: [MapConfigService],
    });
    const configuredService = TestBed.inject(ZoneMapSnapshotLoaderService);

    const firstTiles = await configuredService.loadSatelliteTiles();
    expect(firstTiles).not.toBeNull();
    expect(firstTiles?.tileSize).toBe(256);
    expect(firstTiles?.tileUrlTemplate).toBe(tileTemplate);
    expect(
      firstTiles?.validateTileUrl?.(
        `https://api.maptiler.com/tiles/satellite-v2/16/52190/30890.jpg?key=${apiKey}`,
      ),
    ).toBe(true);
    expect(firstTiles?.validateTileUrl?.('https://evil.example/tiles/0/0/0.jpg')).toBe(false);

    // Second call uses cached metadata without repeating external network request
    const cachedTiles = await configuredService.loadSatelliteTiles();
    expect(cachedTiles).toEqual(firstTiles);
    expect(validFetchSpy).toHaveBeenCalledTimes(2);
  });

  it('skips satellite requests when the picker closes during import and cancels an in-flight tile request', async () => {
    TestBed.configureTestingModule({ providers: [MapConfigService] });
    const service = TestBed.inject(ZoneMapSnapshotLoaderService);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const closedDuringImport = new AbortController();
    const early = service.loadSatelliteTiles(closedDuringImport.signal);
    closedDuringImport.abort();
    expect(await early).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ maptilerApiKey: 'test-map-key-123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockImplementationOnce((_, options) => {
        const requestSignal = options?.signal;
        return new Promise<Response>((_, reject) => {
          requestSignal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            {
              once: true,
            },
          );
        });
      });

    const closedDuringRequest = new AbortController();
    const loading = service.loadSatelliteTiles(closedDuringRequest.signal);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    const requestSignal = fetchSpy.mock.calls[1]?.[1]?.signal;
    expect(requestSignal?.aborted).toBe(false);
    closedDuringRequest.abort();
    expect(await loading).toBeNull();
    expect(requestSignal?.aborted).toBe(true);
  });
});
