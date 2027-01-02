import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { provideApiConfiguration } from '@api/api-configuration';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { errorInterceptor } from '@core/http/error.interceptor';
import { LanguageService } from '@core/i18n/language.service';
import { SettlementState } from '@core/i18n/models/language.model';
import { environment } from '@env/environment';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of, Subject } from 'rxjs';
import { SelectedOrchardContextService as OrchardContextService } from './selected-orchard-context.service';

/**
 * Resolves a real owned-list bootstrap before matching an explicitly scoped map request.
 * @param http - The active HTTP testing controller.
 * @param orchardId - The first server-sorted orchard for this session.
 * @returns {Promise<TestRequest>} The selected orchard's pending map request.
 */
async function expectSelectedMap(
  http: HttpTestingController,
  orchardId = '11111111-1111-1111-1111-111111111111',
): Promise<TestRequest> {
  const lists = http.match((request) => request.url.endsWith('/api/member-orchards/mine'));
  expect(lists.length).toBeLessThanOrEqual(1);
  for (const list of lists) {
    expect(list.request.params.get('PageSize')).toBe('20');
    list.flush({ items: [{ id: orchardId }], metadata: { totalCount: 1 } });
  }
  await Promise.resolve();
  await Promise.resolve();
  const map = http.expectOne((request) => request.url.endsWith('/api/orchardmap'));
  expect(map.request.params.get('OrchardId')).toBe(orchardId);
  return map;
}

describe('OrchardContextService', () => {
  let service: OrchardContextService;
  let httpTesting: HttpTestingController;

  const mockSessionState = signal<SessionState>('authenticated');
  const mockCurrentRole = signal<string | null>('OrchardOwner');
  const mockSessionEpoch = signal<number>(1);

  const mockAuthService = {
    sessionState: mockSessionState.asReadonly(),
    currentRole: mockCurrentRole.asReadonly(),
    sessionEpoch: mockSessionEpoch.asReadonly(),
  };

  const validOrchardId = '11111111-1111-1111-1111-111111111111';

  const mockMapDto: OrchardMapDto = {
    orchardId: validOrchardId,
    orchardName: 'Green Valley Orchard',
    hasBoundary: true,
    boundary: null,
    positions: [],
    rows: [],
    status: 'Active',
    truncatedLayers: [],
    zones: [],
  };

  beforeEach(() => {
    mockSessionState.set('authenticated');
    mockCurrentRole.set('OrchardOwner');
    mockSessionEpoch.set(1);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        OrchardContextService,
        { provide: AuthService, useValue: mockAuthService },
      ],
    });

    service = TestBed.inject(OrchardContextService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  /**
   * Bootstraps the selected orchard before testing a separate summary request.
   * @returns {Promise<void>} Resolves after the boundary context is ready.
   */
  async function initializeSelectedContext(): Promise<void> {
    const pending = service.ensureInitialized();
    (await expectSelectedMap(httpTesting)).flush(mockMapDto);
    await pending;
  }

  it('should initialize in IDLE state with null data', () => {
    expect(service.state()).toBe('IDLE');
    expect(service.data()).toBeNull();
    expect(service.orchardId()).toBeNull();
    expect(service.hasBoundary()).toBe(false);
    expect(service.isLoading()).toBe(false);
    expect(service.isReady()).toBe(false);
    expect(service.isNoOrchard()).toBe(false);
    expect(service.isError()).toBe(false);
  });

  it('should not fetch when user is anonymous or unauthenticated', async () => {
    mockSessionState.set('anonymous');
    const result = await service.ensureInitialized();

    expect(result).toBeNull();
    expect(service.state()).toBe('IDLE');
    httpTesting.expectNone((req) => req.url.includes('/api/orchardmap'));
  });

  it('should not fetch when user role is not OrchardOwner', async () => {
    mockCurrentRole.set('Worker');
    const result = await service.ensureInitialized();

    expect(result).toBeNull();
    expect(service.state()).toBe('IDLE');
    httpTesting.expectNone((req) => req.url.includes('/api/orchardmap'));
  });

  it('should fetch orchard map with Layers: ["Boundary"] and enter READY state upon success', async () => {
    const promise = service.ensureInitialized();
    expect(service.state()).toBe('LOADING');
    expect(service.isLoading()).toBe(true);

    const req = await expectSelectedMap(httpTesting);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('Layers')).toBe('Boundary');

    req.flush(mockMapDto);
    const result = await promise;

    expect(result).toEqual({
      orchardId: validOrchardId,
      orchardName: 'Green Valley Orchard',
      hasBoundary: true,
    });
    expect(service.state()).toBe('READY');
    expect(service.isReady()).toBe(true);
    expect(service.orchardId()).toBe(validOrchardId);
    expect(service.hasBoundary()).toBe(true);
  });

  it('should enforce singleflight for concurrent initialize calls', async () => {
    const promise1 = service.ensureInitialized();
    const promise2 = service.ensureInitialized();

    // Exactly one HTTP request is sent
    const req = await expectSelectedMap(httpTesting);
    req.flush(mockMapDto);

    const [res1, res2] = await Promise.all([promise1, promise2]);
    expect(res1).toEqual(res2);
    expect(res1?.orchardId).toBe(validOrchardId);
  });

  it('should reuse cached READY data without sending another HTTP request', async () => {
    const promise1 = service.ensureInitialized();
    const req = await expectSelectedMap(httpTesting);
    req.flush(mockMapDto);
    await promise1;

    // Second call without forceRefresh
    const promise2 = service.ensureInitialized();
    httpTesting.expectNone((r) => r.url === '/api/orchardmap');

    const res2 = await promise2;
    expect(res2?.orchardId).toBe(validOrchardId);
  });

  it('should return active pending promise when retry() is called while loading without creating duplicate request', async () => {
    const promise1 = service.ensureInitialized();
    expect(service.state()).toBe('LOADING');

    const retryPromise = service.retry();
    expect(retryPromise).toBe(promise1);

    const req = await expectSelectedMap(httpTesting);
    req.flush(mockMapDto);

    const [res1, resRetry] = await Promise.all([promise1, retryPromise]);
    expect(res1).toEqual(resRetry);
  });

  it('should classify a missing explicit orchard as ERROR rather than an empty owned list', async () => {
    const promise = service.ensureInitialized();
    const req = await expectSelectedMap(httpTesting);

    req.flush(
      {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5',
        title: 'Not Found',
        status: 404,
        errorCode: 'MemberOrchard.NotFoundForOwner',
        detail: 'No orchard found for current owner.',
        traceId: 'TRC-NO-ORCHARD',
      },
      {
        status: 404,
        statusText: 'Not Found',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result = await promise;
    expect(result).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(service.isNoOrchard()).toBe(false);
    expect(service.errorMessage()).toBeTruthy();
    expect(service.errorCode()).toBe('MemberOrchard.NotFoundForOwner');
    expect(service.data()).toBeNull();
  });

  it('should classify generic 404 without MemberOrchard.NotFoundForOwner as ERROR state', async () => {
    const promise = service.ensureInitialized();
    const req = await expectSelectedMap(httpTesting);

    req.flush(
      {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5',
        title: 'Not Found',
        status: 404,
        errorCode: 'Common.NotFound',
        detail: 'Endpoint not found.',
        traceId: 'TRC-404',
      },
      {
        status: 404,
        statusText: 'Not Found',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result = await promise;
    expect(result).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(service.isError()).toBe(true);
    expect(service.errorCode()).toBe('Common.NotFound');
    expect(service.traceId()).toBe('TRC-404');
    expect(service.errorMessage()).toBe('Requested resource not found.');
  });

  it('should classify 500 server error as ERROR state, preserve traceId, and map to safe translated key without exposing raw backend detail', async () => {
    const promise = service.ensureInitialized();
    const req = await expectSelectedMap(httpTesting);

    req.flush(
      {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.6.1',
        title: 'Internal Server Error',
        status: 500,
        errorCode: 'Common.InternalServerError',
        detail: 'NAV_PRIVATE_BACKEND_DETAIL',
        traceId: 'TRC-500-SECRET',
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result = await promise;
    expect(result).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(service.isError()).toBe(true);
    expect(service.errorCode()).toBe('Common.InternalServerError');
    expect(service.traceId()).toBe('TRC-500-SECRET');
    expect(service.errorMessage()).toBe('Internal server error. Please try again later.');
    expect(service.errorMessage()).not.toContain('NAV_PRIVATE_BACKEND_DETAIL');
  });

  it('should safely fall back to HTTP status message when errorCode is an inherited property name like constructor or toString', async () => {
    // 1. Inherited errorCode: 'constructor' on HTTP 500
    const promise1 = service.ensureInitialized();
    const req1 = await expectSelectedMap(httpTesting);

    req1.flush(
      {
        title: 'Server Error',
        status: 500,
        errorCode: 'constructor',
        traceId: 'TRC-CONSTRUCTOR',
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result1 = await promise1;
    expect(result1).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(typeof service.errorMessage()).toBe('string');
    expect(typeof service.errorMessage()).not.toBe('function');
    expect(service.errorMessage()).toBe('Internal server error. Please try again later.');
    expect(service.errorCode()).toBe('constructor');
    expect(service.traceId()).toBe('TRC-CONSTRUCTOR');

    // 2. Inherited errorCode: 'toString' on unmapped status 418
    service.reset();
    const promise2 = service.ensureInitialized();
    const req2 = await expectSelectedMap(httpTesting);

    req2.flush(
      {
        title: 'Teapot',
        status: 418,
        errorCode: 'toString',
        traceId: 'TRC-TOSTRING',
      },
      {
        status: 418,
        statusText: "I'm a teapot",
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result2 = await promise2;
    expect(result2).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(typeof service.errorMessage()).toBe('string');
    expect(typeof service.errorMessage()).not.toBe('function');
    expect(service.errorMessage()).toBe('An unexpected error occurred.');
    expect(service.errorCode()).toBe('toString');
    expect(service.traceId()).toBe('TRC-TOSTRING');
  });

  it('should classify status 0 network error as ERROR state with network message key', async () => {
    const promise = service.ensureInitialized();
    const req = await expectSelectedMap(httpTesting);

    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    const result = await promise;
    expect(result).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(service.isError()).toBe(true);
    expect(service.errorMessage()).toBe(
      'Could not connect to server. Please check your network connection.',
    );
  });

  it('should classify malformed or invalid UUID in response as ERROR state with safe fallback key', async () => {
    const promise = service.ensureInitialized();
    const req = await expectSelectedMap(httpTesting);

    req.flush({
      ...mockMapDto,
      orchardId: 'not-a-valid-uuid',
    });

    const result = await promise;
    expect(result).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(service.isError()).toBe(true);
    expect(service.errorCode()).toBe('MemberOrchard.InvalidId');
    expect(service.errorMessage()).toBe('An error occurred while loading orchard details.');
    expect(service.traceId()).toBeNull();
  });

  it('should immediately and synchronously mask public signals to IDLE/null upon session identity changes before effects fire', async () => {
    // 1. Successfully load initial orchard in session 1
    const promise1 = service.ensureInitialized();
    (await expectSelectedMap(httpTesting)).flush(mockMapDto);
    await promise1;
    expect(service.isReady()).toBe(true);
    expect(service.data()?.orchardId).toBe(validOrchardId);
    expect(service.orchardId()).toBe(validOrchardId);

    // 2. Change session epoch from 1 to 2
    mockSessionEpoch.set(2);

    // Synchronous assertions: public facade MUST immediately return IDLE/null without waiting for effect
    expect(service.state()).toBe('IDLE');
    expect(service.data()).toBeNull();
    expect(service.orchardId()).toBeNull();
    expect(service.isReady()).toBe(false);
    expect(service.isLoading()).toBe(false);

    // 3. Reset back to epoch 1 and re-fetch to READY
    mockSessionEpoch.set(1);
    service.reset();
    const promise1b = service.ensureInitialized();
    (await expectSelectedMap(httpTesting)).flush(mockMapDto);
    await promise1b;
    expect(service.isReady()).toBe(true);

    // 4. Role changes to Worker -> immediate synchronous masking
    mockCurrentRole.set('Worker');
    expect(service.state()).toBe('IDLE');
    expect(service.data()).toBeNull();
    expect(service.orchardId()).toBeNull();
    expect(service.isReady()).toBe(false);

    // 5. Restore role to OrchardOwner, reset and re-fetch
    mockCurrentRole.set('OrchardOwner');
    service.reset();
    const promise1c = service.ensureInitialized();
    (await expectSelectedMap(httpTesting)).flush(mockMapDto);
    await promise1c;
    expect(service.isReady()).toBe(true);

    // 6. Session state changes to 'checking' -> immediate synchronous masking
    mockSessionState.set('checking');
    expect(service.state()).toBe('IDLE');
    expect(service.data()).toBeNull();
    expect(service.orchardId()).toBeNull();
    expect(service.isReady()).toBe(false);
  });

  it('should synchronously synchronize session identity on epoch change before read/dispatch and fetch new orchard', async () => {
    // Successfully load initial orchard
    const promise1 = service.ensureInitialized();
    (await expectSelectedMap(httpTesting)).flush(mockMapDto);
    await promise1;
    expect(service.isReady()).toBe(true);

    // Bump epoch (simulating logout/login or token refresh epoch bump)
    mockSessionEpoch.set(2);

    // Before reactive effect fires, calling ensureInitialized() synchronously detects epoch change
    const promise2 = service.ensureInitialized();
    expect(service.state()).toBe('LOADING');

    const req2 = await expectSelectedMap(httpTesting, '22222222-2222-2222-2222-222222222222');
    req2.flush({
      ...mockMapDto,
      orchardId: '22222222-2222-2222-2222-222222222222',
      orchardName: 'Second Orchard',
    });

    const result2 = await promise2;
    expect(result2?.orchardId).toBe('22222222-2222-2222-2222-222222222222');
    expect(service.orchardId()).toBe('22222222-2222-2222-2222-222222222222');
  });

  it('should discard in-flight response when session epoch changes before response arrives', async () => {
    const promise = service.ensureInitialized();
    const req = await expectSelectedMap(httpTesting);

    // Epoch changes while request is in flight
    mockSessionEpoch.set(2);

    req.flush(mockMapDto);
    const result = await promise;

    // Result is discarded due to epoch mismatch guard
    expect(result).toBeNull();
    expect(service.data()).toBeNull();
  });

  it('should ensure older generation finally does not clear newer generation pending promise across epoch transition', async () => {
    // Request generation 1 starts for Epoch 1
    const promise1 = service.ensureInitialized();
    const req1 = await expectSelectedMap(httpTesting);

    // Epoch changes to 2 while request 1 is in-flight, starting generation 2
    mockSessionEpoch.set(2);
    const promise2 = service.ensureInitialized();
    const req2 = await expectSelectedMap(httpTesting, '33333333-3333-3333-3333-333333333333');

    // Request 1 completes first (older generation)
    req1.flush(mockMapDto);
    await promise1;

    // Calling retry() should still see generation 2 pending promise active
    const retryPromise = service.retry();
    expect(retryPromise).toBe(promise2);

    req2.flush({
      ...mockMapDto,
      orchardId: '33333333-3333-3333-3333-333333333333',
    });
    const result2 = await promise2;
    expect(result2?.orchardId).toBe('33333333-3333-3333-3333-333333333333');
  });

  it('should fetch map summary with Layers=Boundary,Zones,Rows,Positions and settle summary signals', async () => {
    const richDto: OrchardMapDto = {
      ...mockMapDto,
      zones: [
        {
          id: 'zone-1',
          zoneName: 'Zone 1',
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          polygon: {
            type: 'Polygon',
            coordinates: [
              [
                [106.0, 10.0],
                [106.1, 10.0],
                [106.1, 10.1],
                [106.0, 10.1],
                [106.0, 10.0],
              ],
            ],
          },
        },
      ],
      rows: [
        {
          id: 'row-1',
          zoneId: 'zone-1',
          rowName: 'Row 1',
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          line: {
            type: 'LineString',
            coordinates: [
              [106.01, 10.01],
              [106.05, 10.05],
            ],
          },
        },
      ],
      positions: [
        {
          id: 'pos-1',
          rowId: 'row-1',
          positionCode: 1,
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          location: {
            type: 'Point',
            coordinates: [106.02, 10.02],
          },
          currentPlant: null,
        },
      ],
    };

    await initializeSelectedContext();
    const summaryPromise = service.refreshMapSummary();
    await Promise.resolve();
    expect(service.isMapSummaryLoading()).toBe(true);

    const req = await expectSelectedMap(httpTesting);
    const layerParams = req.request.params.getAll('Layers');
    expect(layerParams).toEqual(['Boundary', 'Zones', 'Rows', 'Positions']);

    req.flush(richDto);
    const result = await summaryPromise;

    expect(result).toEqual(richDto);
    expect(service.isMapSummaryLoading()).toBe(false);
    expect(service.isMapSummarySettled()).toBe(true);
    expect(service.mapSummaryError()).toBeNull();
    expect(service.summaryHasBoundary()).toBe(true);
    expect(service.summaryZones()).toHaveLength(1);
    expect(service.summaryRows()).toHaveLength(1);
    expect(service.summaryPositions()).toHaveLength(1);
    expect(service.isReady()).toBe(true);
  });

  it('should mark settled cleanly when summary returns empty orchard without error', async () => {
    const emptyDto: OrchardMapDto = {
      ...mockMapDto,
      hasBoundary: false,
      zones: [],
      rows: [],
      positions: [],
    };

    await initializeSelectedContext();
    const summaryPromise = service.refreshMapSummary();
    const req = await expectSelectedMap(httpTesting);
    req.flush(emptyDto);
    await summaryPromise;

    expect(service.isMapSummarySettled()).toBe(true);
    expect(service.mapSummaryError()).toBeNull();
    expect(service.summaryHasBoundary()).toBe(false);
    expect(service.summaryZones()).toEqual([]);
    expect(service.summaryRows()).toEqual([]);
    expect(service.summaryPositions()).toEqual([]);
  });

  it('should distinguish failed summary fetch from settled-empty state and reset summary on epoch change', async () => {
    await initializeSelectedContext();
    const failedPromise = service.refreshMapSummary();
    const req1 = await expectSelectedMap(httpTesting);
    req1.flush(
      {
        title: 'Internal Server Error',
        status: 500,
      },
      { status: 500, statusText: 'Internal Server Error' },
    );

    const failedResult = await failedPromise;
    expect(failedResult).toBeNull();
    expect(service.isMapSummarySettled()).toBe(false);
    expect(service.mapSummaryError()).toBeTruthy();

    const okPromise = service.refreshMapSummary();
    const req2 = await expectSelectedMap(httpTesting);
    req2.flush({
      ...mockMapDto,
      positions: [
        {
          id: 'pos-2',
          rowId: 'row-1',
          positionCode: 2,
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          location: {
            type: 'Point',
            coordinates: [106.03, 10.03],
          },
          currentPlant: null,
        },
      ],
    });
    await okPromise;

    expect(service.isMapSummarySettled()).toBe(true);
    expect(service.mapSummaryError()).toBeNull();
    expect(service.summaryPositions()).toHaveLength(1);

    // Bump epoch -> synchronous masking clears summary reads immediately
    mockSessionEpoch.set(2);
    expect(service.mapSummary()).toBeNull();
    expect(service.isMapSummarySettled()).toBe(false);
    expect(service.summaryRows()).toEqual([]);
    expect(service.summaryPositions()).toEqual([]);
  });

  it('refreshMapBaseSummary sends Boundary/Zones/Rows and settles isMapPositionsSettled=true when rows is empty', async () => {
    const baseDtoEmptyRows: OrchardMapDto = {
      ...mockMapDto,
      hasBoundary: true,
      zones: [
        {
          id: 'zone-empty',
          zoneName: 'Zone Empty',
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          polygon: {
            type: 'Polygon',
            coordinates: [
              [
                [106.0, 10.0],
                [106.1, 10.0],
                [106.1, 10.1],
                [106.0, 10.1],
                [106.0, 10.0],
              ],
            ],
          },
        },
      ],
      rows: [],
      positions: [],
    };

    await initializeSelectedContext();
    const basePromise = service.refreshMapBaseSummary();
    await Promise.resolve();
    expect(service.isMapSummaryLoading()).toBe(true);

    const req = await expectSelectedMap(httpTesting);
    expect(req.request.params.getAll('Layers')).toEqual(['Boundary', 'Zones', 'Rows']);
    req.flush(baseDtoEmptyRows);

    const result = await basePromise;
    expect(result).toEqual(baseDtoEmptyRows);
    expect(service.isMapSummaryLoading()).toBe(false);
    expect(service.isMapSummarySettled()).toBe(true);
    expect(service.mapSummaryError()).toBeNull();
    expect(service.summaryZones()).toHaveLength(1);
    expect(service.summaryRows()).toEqual([]);
    expect(service.isMapPositionsSettled()).toBe(true);
    expect(service.mapPositionsError()).toBeNull();
  });

  it('refreshMapPositionsSummary sends Layers=Positions and merges positions without wiping structural layers', async () => {
    const baseWithRows: OrchardMapDto = {
      ...mockMapDto,
      hasBoundary: true,
      zones: [
        {
          id: 'zone-1',
          zoneName: 'Zone 1',
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          polygon: {
            type: 'Polygon',
            coordinates: [
              [
                [106.0, 10.0],
                [106.1, 10.0],
                [106.1, 10.1],
                [106.0, 10.1],
                [106.0, 10.0],
              ],
            ],
          },
        },
      ],
      rows: [
        {
          id: 'row-1',
          zoneId: 'zone-1',
          rowName: 'Row 1',
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          line: {
            type: 'LineString',
            coordinates: [
              [106.01, 10.01],
              [106.05, 10.05],
            ],
          },
        },
      ],
      positions: [],
      truncatedLayers: ['Rows'],
    };

    await initializeSelectedContext();
    const basePromise = service.refreshMapBaseSummary();
    const baseReq = await expectSelectedMap(httpTesting);
    expect(baseReq.request.params.getAll('Layers')).toEqual(['Boundary', 'Zones', 'Rows']);
    baseReq.flush(baseWithRows);
    await basePromise;

    expect(service.isMapPositionsSettled()).toBe(false);
    expect(service.summaryRows()).toHaveLength(1);

    const posPromise = service.refreshMapPositionsSummary();
    await Promise.resolve();
    expect(service.isMapPositionsLoading()).toBe(true);

    const posReq = await expectSelectedMap(httpTesting);
    expect(posReq.request.params.getAll('Layers')).toEqual(['Positions']);
    posReq.flush({
      ...mockMapDto,
      zones: [],
      rows: [],
      positions: [
        {
          id: 'pos-merged-1',
          rowId: 'row-1',
          positionCode: 1,
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          location: { type: 'Point', coordinates: [106.02, 10.02] },
          currentPlant: null,
        },
      ],
      truncatedLayers: ['Positions'],
    });

    const merged = await posPromise;
    expect(service.isMapPositionsLoading()).toBe(false);
    expect(service.isMapPositionsSettled()).toBe(true);
    expect(service.mapPositionsError()).toBeNull();
    expect(merged?.zones).toHaveLength(1);
    expect(merged?.rows).toHaveLength(1);
    expect(merged?.positions).toHaveLength(1);
    expect(merged?.truncatedLayers).toEqual(['Rows', 'Positions']);
  });

  it('failed refreshMapPositionsSummary sets mapPositionsError while keeping mapSummaryError null and rows intact', async () => {
    const baseWithRows: OrchardMapDto = {
      ...mockMapDto,
      hasBoundary: true,
      rows: [
        {
          id: 'row-keep',
          zoneId: 'zone-1',
          rowName: 'Row Keep',
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          line: {
            type: 'LineString',
            coordinates: [
              [106.01, 10.01],
              [106.04, 10.01],
            ],
          },
        },
      ],
      positions: [],
    };

    await initializeSelectedContext();
    const basePromise = service.refreshMapBaseSummary();
    (await expectSelectedMap(httpTesting)).flush(baseWithRows);
    await basePromise;

    const posPromise = service.refreshMapPositionsSummary();
    const posReq = await expectSelectedMap(httpTesting);
    posReq.flush(
      { title: 'Gateway Timeout', status: 504 },
      { status: 504, statusText: 'Gateway Timeout' },
    );

    const failedPosResult = await posPromise;
    expect(failedPosResult).toBeNull();
    expect(service.isMapPositionsLoading()).toBe(false);
    expect(service.isMapPositionsSettled()).toBe(false);
    expect(service.mapPositionsError()).toBeTruthy();
    expect(service.mapSummaryError()).toBeNull();
    expect(service.isMapSummarySettled()).toBe(true);
    expect(service.summaryRows()).toHaveLength(1);
  });

  it('warm refreshMapBaseSummary for the same orchardId preserves cached positions until refreshMapPositionsSummary resolves', async () => {
    const initialFull: OrchardMapDto = {
      ...mockMapDto,
      hasBoundary: true,
      rows: [
        {
          id: 'row-warm-1',
          zoneId: 'zone-1',
          rowName: 'Warm Row 1',
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          line: {
            type: 'LineString',
            coordinates: [
              [106.01, 10.01],
              [106.04, 10.01],
            ],
          },
        },
      ],
      positions: [
        {
          id: 'pos-cached-1',
          rowId: 'row-warm-1',
          positionCode: 1,
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          location: { type: 'Point', coordinates: [106.02, 10.01] },
          currentPlant: null,
        },
      ],
      truncatedLayers: ['Positions'],
    };

    await initializeSelectedContext();
    const fullPromise = service.refreshMapSummary();
    (await expectSelectedMap(httpTesting)).flush(initialFull);
    await fullPromise;

    const warmBasePromise = service.refreshMapBaseSummary();
    const warmBaseReq = await expectSelectedMap(httpTesting);
    expect(warmBaseReq.request.params.getAll('Layers')).toEqual(['Boundary', 'Zones', 'Rows']);
    warmBaseReq.flush({
      ...initialFull,
      positions: [],
      truncatedLayers: [],
    });
    await warmBasePromise;

    expect(service.summaryPositions()).toHaveLength(1);
    expect(service.summaryPositions()[0].id).toBe('pos-cached-1');
    expect(service.mapSummary()?.truncatedLayers).toEqual(['Positions']);
    expect(service.isMapPositionsSettled()).toBe(true);

    const bgPosPromise = service.refreshMapPositionsSummary();
    const bgPosReq = await expectSelectedMap(httpTesting);
    expect(bgPosReq.request.params.getAll('Layers')).toEqual(['Positions']);
    bgPosReq.flush({
      ...mockMapDto,
      zones: [],
      rows: [],
      positions: [
        {
          id: 'pos-fresh-2',
          rowId: 'row-warm-1',
          positionCode: 2,
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
          location: { type: 'Point', coordinates: [106.03, 10.01] },
          currentPlant: null,
        },
      ],
      truncatedLayers: [],
    });
    await bgPosPromise;

    expect(service.summaryPositions()).toHaveLength(1);
    expect(service.summaryPositions()[0].id).toBe('pos-fresh-2');
    expect(service.mapSummary()?.truncatedLayers).toEqual([]);
  });
});

describe('Real errorInterceptor integration with OrchardContextService (Issue #57)', () => {
  let integrationService: OrchardContextService;
  let integrationHttpTesting: HttpTestingController;
  let mockMessageService: { add: ReturnType<typeof vi.fn> };
  let mockLanguageService: { waitForSettlement: ReturnType<typeof vi.fn> };
  let settlementSubject: Subject<SettlementState>;

  const mockIntegrationSessionState = signal<SessionState>('authenticated');
  const mockIntegrationCurrentRole = signal<string | null>('OrchardOwner');
  const mockIntegrationSessionEpoch = signal<number>(1);

  const mockIntegrationAuthService = {
    sessionState: mockIntegrationSessionState.asReadonly(),
    currentRole: mockIntegrationCurrentRole.asReadonly(),
    sessionEpoch: mockIntegrationSessionEpoch.asReadonly(),
  };

  beforeEach(() => {
    mockIntegrationSessionState.set('authenticated');
    mockIntegrationCurrentRole.set('OrchardOwner');
    mockIntegrationSessionEpoch.set(1);

    settlementSubject = new Subject<SettlementState>();
    mockMessageService = { add: vi.fn() };
    mockLanguageService = {
      waitForSettlement: vi.fn().mockReturnValue(settlementSubject.asObservable()),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        Api,
        provideApiConfiguration(environment.apiBaseUrl),
        OrchardContextService,
        { provide: AuthService, useValue: mockIntegrationAuthService },
        { provide: MessageService, useValue: mockMessageService },
        { provide: LanguageService, useValue: mockLanguageService },
        {
          provide: TranslateService,
          useValue: {
            instant: (k: string) => k,
          },
        },
        {
          provide: TokenStorageService,
          useValue: {
            getSharedEpoch: () => 1,
            getTombstone: () => null,
            getRevokedEpoch: () => null,
            isRevoked: () => false,
          },
        },
      ],
    });

    integrationService = TestBed.inject(OrchardContextService);
    integrationHttpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      integrationHttpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('should expose a missing selected orchard as ERROR while preserving real interceptor toast ownership', async () => {
    const promise = integrationService.ensureInitialized();
    expect(integrationService.state()).toBe('LOADING');

    const req = await expectSelectedMap(integrationHttpTesting);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('Layers')).toBe('Boundary');

    req.flush(
      {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5',
        title: 'Not Found',
        status: 404,
        errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
        detail: 'No member orchard is assigned to the current owner.',
        traceId: 'trc-no-orchard-int',
      },
      {
        status: 404,
        statusText: 'Not Found',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result = await promise;
    expect(result).toBeNull();
    expect(integrationService.state()).toBe('ERROR');
    expect(integrationService.isNoOrchard()).toBe(false);
    expect(integrationService.errorCode()).toBe(API_ERROR_CODES.MemberOrchard_NotFoundForOwner);
    expect(integrationService.data()).toBeNull();
    expect(integrationService.errorMessage()).toBeTruthy();
    expect(integrationService.traceId()).toBe('trc-no-orchard-int');

    // Crucial: Global toast was NOT emitted
    expect(mockMessageService.add).not.toHaveBeenCalled();

    // Trigger delayed i18n settlement: toast must still never be emitted
    settlementSubject.next({ status: 'target-success', lang: 'vi', requestId: 1 });
    settlementSubject.complete();
    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('should transition to ERROR state and display global error toast when 404 has different errorCode (negative control)', async () => {
    // Immediate settlement for error toast
    mockLanguageService.waitForSettlement.mockReturnValue(
      of<SettlementState>({ status: 'target-success', lang: 'vi', requestId: 1 }),
    );

    const promise = integrationService.ensureInitialized();
    const req = await expectSelectedMap(integrationHttpTesting);

    req.flush(
      {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5',
        title: 'Not Found',
        status: 404,
        errorCode: 'Common.NotFound',
        detail: 'Endpoint not found.',
        traceId: 'trc-diff-404',
      },
      {
        status: 404,
        statusText: 'Not Found',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result = await promise;
    expect(result).toBeNull();
    expect(integrationService.state()).toBe('ERROR');
    expect(integrationService.isError()).toBe(true);
    expect(integrationService.errorCode()).toBe('Common.NotFound');
    expect(integrationService.traceId()).toBe('trc-diff-404');

    // Global toast was emitted
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
      }),
    );
  });

  it('should transition to ERROR state and display error toast when errorCode is MemberOrchard.NotFoundForOwner but status is 500 (negative control)', async () => {
    mockLanguageService.waitForSettlement.mockReturnValue(
      of<SettlementState>({ status: 'target-success', lang: 'vi', requestId: 1 }),
    );

    const promise = integrationService.ensureInitialized();
    const req = await expectSelectedMap(integrationHttpTesting);

    req.flush(
      {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.6.1',
        title: 'Internal Server Error',
        status: 500,
        errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
        detail: 'Database error',
        traceId: 'trc-500-code-mismatch',
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );

    const result = await promise;
    expect(result).toBeNull();
    expect(integrationService.state()).toBe('ERROR');
    expect(integrationService.isError()).toBe(true);
    expect(integrationService.errorCode()).toBe(API_ERROR_CODES.MemberOrchard_NotFoundForOwner);
    expect(integrationService.traceId()).toBe('trc-500-code-mismatch');

    // Global toast was emitted for 500
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
      }),
    );
  });

  it('should transition to ERROR state and display network error toast on status 0 network failure (negative control)', async () => {
    mockLanguageService.waitForSettlement.mockReturnValue(
      of<SettlementState>({ status: 'target-success', lang: 'vi', requestId: 1 }),
    );

    const promise = integrationService.ensureInitialized();
    const req = await expectSelectedMap(integrationHttpTesting);

    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    const result = await promise;
    expect(result).toBeNull();
    expect(integrationService.state()).toBe('ERROR');
    expect(integrationService.isError()).toBe(true);

    // Global toast was emitted for status 0
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
      }),
    );
  });
});
