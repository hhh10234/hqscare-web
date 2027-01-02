import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '@api/api';
import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';
import { SessionDiscardedError, WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import {
  fixtureEmptyDashboardDto,
  fixtureNumericKpis,
  mockDashboardDto,
  OVERVIEW_ENDPOINT,
  OVERVIEW_URL,
  OwnerOperationalTestContext,
  setupOwnerOperationalTestBed,
  tearDownOwnerOperationalTestBed,
} from './owner-operational-data.spec-support';
import { OwnerOperationalDataService } from './owner-operational-data.service';

describe('OwnerOperationalDataService', () => {
  let service: OwnerOperationalDataService;
  let httpTesting: HttpTestingController;
  let ctx: OwnerOperationalTestContext;

  let sessionStateSignal: OwnerOperationalTestContext['sessionStateSignal'];
  let sessionRoleSignal: OwnerOperationalTestContext['sessionRoleSignal'];
  let sessionEpochSignal: OwnerOperationalTestContext['sessionEpochSignal'];
  let tokenSignal: OwnerOperationalTestContext['tokenSignal'];
  let mockAuthService: OwnerOperationalTestContext['mockAuthService'];
  let mockMessageService: OwnerOperationalTestContext['mockMessageService'];

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = setupOwnerOperationalTestBed();
    sessionStateSignal = ctx.sessionStateSignal;
    sessionRoleSignal = ctx.sessionRoleSignal;
    sessionEpochSignal = ctx.sessionEpochSignal;
    tokenSignal = ctx.tokenSignal;
    mockAuthService = ctx.mockAuthService;
    mockMessageService = ctx.mockMessageService;

    TestBed.configureTestingModule({
      providers: [OwnerOperationalDataService],
    });

    service = TestBed.inject(OwnerOperationalDataService);
    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.flushEffects();
  });

  afterEach(() => {
    tearDownOwnerOperationalTestBed(httpTesting);
  });

  it('scopes requests to the selected orchard and ignores A success and error after switching to B', async () => {
    const oldSuccess = service.getDashboard();
    const requestA = httpTesting.expectOne(OVERVIEW_URL);
    const oldError = service.getDashboard();
    const errorA = httpTesting.expectOne(OVERVIEW_URL);
    const secondId = '22222222-2222-2222-2222-222222222222';
    ctx.orchardIdSignal.set(secondId);
    ctx.orchardRevisionSignal.update((value) => value + 1);
    expect(service.data()).toBeNull();
    expect(service.state()).toBe('idle');
    const current = service.getDashboard();
    const requestB = httpTesting.expectOne(
      (request) =>
        request.url === OVERVIEW_ENDPOINT && request.params.get('orchardId') === secondId,
    );
    requestA.flush(mockDashboardDto);
    errorA.flush({}, { status: 500, statusText: 'Server Error' });
    await Promise.all([oldSuccess, oldError]);
    expect(service.loading()).toBe(true);
    expect(service.error()).toBeNull();
    requestB.flush(fixtureEmptyDashboardDto);
    await current;
    expect(service.data()?.orchardId).toBe(secondId);
  });

  describe('Initial State and Authorization Guards', () => {
    it('should initialize with idle snapshot and null/false projections', () => {
      expect(service.data()).toBeNull();
      expect(service.error()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('idle');

      httpTesting.expectNone(OVERVIEW_URL);
    });

    it('should not dispatch request or alter idle state when unauthenticated', async () => {
      sessionStateSignal.set('anonymous');
      TestBed.flushEffects();

      await service.getDashboard();

      expect(service.data()).toBeNull();
      expect(service.error()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('idle');

      httpTesting.expectNone(OVERVIEW_URL);
    });

    it('should not dispatch request when user has non-Owner role', async () => {
      sessionRoleSignal.set(SYSTEM_ROLES[0]); // 'CooperativeRepresentative'
      TestBed.flushEffects();

      await service.getDashboard();

      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
      httpTesting.expectNone(OVERVIEW_URL);
    });

    it('should not dispatch request when sessionState is checking', async () => {
      sessionStateSignal.set('checking');
      sessionRoleSignal.set(null);
      TestBed.flushEffects();

      await service.getDashboard();

      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
      httpTesting.expectNone(OVERVIEW_URL);
    });

    it('should mask projections to idle/null/false when user role changes away from Owner', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);
      req.flush(mockDashboardDto);
      await loadPromise;

      expect(service.state()).toBe('success');
      expect(service.data()).toEqual(mockDashboardDto);

      // Change role away from OrchardOwner
      sessionRoleSignal.set('CooperativeRepresentative');
      TestBed.flushEffects();

      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
      expect(service.loading()).toBe(false);
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.error()).toBeNull();
    });
  });

  describe('Successful Overview Data Fetching and Fixture Matrix (AC1, AC2)', () => {
    it('should invoke generated operation with default boundedLimit 5 and populate state on success', async () => {
      const loadPromise = service.getDashboard();

      expect(service.loading()).toBe(true);
      expect(service.state()).toBe('loading');

      // Match request by endpoint URL then assert boundedLimit param to avoid cascade/timeout on param mismatch
      const req = httpTesting.expectOne((r) => r.url === OVERVIEW_ENDPOINT);
      expect(req.request.method).toBe('GET');
      // M4 Detector: assert exact boundedLimit param is 5
      expect(req.request.params.get('boundedLimit')).toBe('5');
      expect(req.request.headers.get('Authorization')).toBe('Bearer valid-owner-token');

      req.flush(mockDashboardDto);
      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('success');
      expect(service.error()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);

      // AC2 & M6 Detector: preserve exact nulls and totals (assert dedicated null before whole DTO)
      expect(service.data()?.financialKpis.estimatedOperationalCost).toBeNull();
      expect(service.data()?.currentSeasons.totalCount).toBe(3);
      expect(service.data()?.currentSeasons.items.length).toBe(1);
      expect(service.data()).toEqual(mockDashboardDto);
    });

    it('should correctly preserve numeric zeroes, non-zero spending and opaque attribution without mutation (AC2)', async () => {
      const originalInput = JSON.parse(JSON.stringify(fixtureNumericKpis));
      const loadPromise = service.getDashboard();

      const req = httpTesting.expectOne(OVERVIEW_URL);
      req.flush(fixtureNumericKpis);
      await loadPromise;

      expect(service.state()).toBe('success');
      expect(service.data()?.financialKpis.estimatedOperationalCost).toBe(0);
      expect(service.data()?.financialKpis.estimatedMargin).toBe(0);
      expect(service.data()?.financialKpis.orchardToolPurchaseSpending).toBe(1500000);
      expect(service.data()?.financialKpis.hasUnknownToolPurchaseSpending).toBe(false);
      expect(service.data()?.currentSeasons.items[0].costAttributionStatus).toBe('Direct');

      // Assert no input mutation
      expect(fixtureNumericKpis).toEqual(originalInput);
    });

    it('should populate success state for success-empty DTO fixture with 0 counts (AC2)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);
      req.flush(fixtureEmptyDashboardDto);
      await loadPromise;

      expect(service.state()).toBe('success');
      expect(service.data()).toEqual(fixtureEmptyDashboardDto);
      expect(service.data()?.activeStages).toEqual([]);
      expect(service.data()?.currentSeasons.totalCount).toBe(0);
    });

    it('should clear state back to idle upon calling clear()', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);
      req.flush(mockDashboardDto);
      await loadPromise;

      expect(service.state()).toBe('success');

      service.clear();

      expect(service.data()).toBeNull();
      expect(service.error()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('idle');
    });

    it('should reset state to loading and re-fetch dashboard when loadDashboard() is called again', async () => {
      const p1 = service.getDashboard();
      const req1 = httpTesting.expectOne(OVERVIEW_URL);
      req1.flush(mockDashboardDto);
      await p1;

      expect(service.state()).toBe('success');

      const p2 = service.getDashboard();
      expect(service.loading()).toBe(true);
      expect(service.state()).toBe('loading');

      const req2 = httpTesting.expectOne(OVERVIEW_URL);
      const updatedDto: OrchardOperationalDashboardDto = {
        ...mockDashboardDto,
        orchardName: 'Vườn Sầu Riêng Tân Phú',
      };
      req2.flush(updatedDto);
      await p2;

      expect(service.state()).toBe('success');
      expect(service.data()?.orchardName).toBe('Vườn Sầu Riêng Tân Phú');
    });
  });

  describe('Session Transitions, Out-of-Order Discard and Lifecycle (AC3, M1, M2, M5)', () => {
    it('should not dispatch HTTP request when service is destroyed (M5 Detector)', async () => {
      service.ngOnDestroy();

      try {
        const loadPromise = service.getDashboard();
        // M5 Assertion: immediate assertion without await
        httpTesting.expectNone(OVERVIEW_URL);
        await loadPromise;
      } finally {
        // Cleanup guard to cancel any unexpected requests if mutant slipped through
        const openRequests = httpTesting.match(OVERVIEW_URL);
        for (const req of openRequests) {
          if (!req.cancelled) {
            req.flush(null, { status: 499, statusText: 'Cancelled in test cleanup' });
          }
        }
      }

      expect(service.state()).toBe('idle');
      expect(service.data()).toBeNull();
    });

    it('should discard in-flight response when service is destroyed during pending request', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      service.ngOnDestroy();

      req.flush(mockDashboardDto);
      await loadPromise;

      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
    });

    it('should discard in-flight error when service is destroyed during pending request', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      service.ngOnDestroy();

      req.flush(
        { status: 500, errorCode: 'Server.Internal', detail: 'Boom' },
        { status: 500, statusText: 'Internal Error' },
      );
      await loadPromise;

      expect(service.data()).toBeNull();
      expect(service.error()).toBeNull();
      expect(service.state()).toBe('idle');
    });

    it('should discard earlier in-flight request when a newer request completes first (M2 Detector)', async () => {
      const p1 = service.getDashboard();
      const req1 = httpTesting.expectOne(OVERVIEW_URL);

      const p2 = service.getDashboard();
      const req2 = httpTesting.expectOne(OVERVIEW_URL);

      const dto2: OrchardOperationalDashboardDto = {
        ...mockDashboardDto,
        orchardName: 'Vườn Đợt 2',
      };

      req2.flush(dto2);
      await p2;

      expect(service.state()).toBe('success');
      expect(service.data()?.orchardName).toBe('Vườn Đợt 2');

      const dto1: OrchardOperationalDashboardDto = {
        ...mockDashboardDto,
        orchardName: 'Vườn Đợt 1',
      };
      req1.flush(dto1);
      await p1;

      // M2 Assertion: must NOT be overwritten by dto1
      expect(service.state()).toBe('success');
      expect(service.data()?.orchardName).toBe('Vườn Đợt 2');
    });

    it('should discard in-flight response when session logs out and re-authenticates (M1 Detector)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      // Session transitions authenticated -> checking -> authenticated at SAME epoch without reading intermediate signal getters
      sessionStateSignal.set('checking');
      sessionStateSignal.set('authenticated');
      sessionRoleSignal.set(SYSTEM_ROLES[1]);
      TestBed.flushEffects();

      req.flush(mockDashboardDto);
      await loadPromise;

      // M1 Assertion: contextToken mismatch must discard stale response
      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
    });

    it('should discard in-flight error response when session logs out and re-authenticates (M1b Detector)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      // Session transitions authenticated -> checking -> authenticated at SAME epoch without reading intermediate signal getters
      sessionStateSignal.set('checking');
      sessionStateSignal.set('authenticated');
      sessionRoleSignal.set(SYSTEM_ROLES[1]);
      TestBed.flushEffects();

      req.flush(
        { status: 500, errorCode: 'Server.Error', traceId: 'trace-500' },
        { status: 500, statusText: 'Server Error' },
      );
      await loadPromise;

      // M1b Assertion: contextToken mismatch must discard stale error
      expect(service.error()).toBeNull();
      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
    });

    it('should not resurrect DTO on same-final-tuple roundtrip (authenticated -> checking -> authenticated) without intermediate read', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);
      req.flush(mockDashboardDto);
      await loadPromise;

      expect(service.state()).toBe('success');
      expect(service.data()).toEqual(mockDashboardDto);

      // Direct tuple change without reading service getter in between
      sessionStateSignal.set('checking');
      sessionRoleSignal.set(null);
      sessionStateSignal.set('authenticated');
      sessionRoleSignal.set(SYSTEM_ROLES[1]);
      TestBed.flushEffects();

      // Upon read, previous DTO must NOT be resurrected
      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
    });

    it('should not resurrect DTO on role roundtrip (Owner -> OtherRole -> Owner) without intermediate read', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);
      req.flush(mockDashboardDto);
      await loadPromise;

      expect(service.data()).toEqual(mockDashboardDto);

      sessionRoleSignal.set('CooperativeRepresentative');
      sessionRoleSignal.set(SYSTEM_ROLES[1]);
      TestBed.flushEffects();

      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
    });

    it('should allow immediate new load after context change without intermediate getter read', async () => {
      const p1 = service.getDashboard();
      const req1 = httpTesting.expectOne(OVERVIEW_URL);
      req1.flush(mockDashboardDto);
      await p1;

      expect(service.state()).toBe('success');

      // Change epoch and immediately trigger loadDashboard() without reading getters
      sessionEpochSignal.set(2);
      TestBed.flushEffects();

      const p2 = service.getDashboard();
      const req2 = httpTesting.expectOne(OVERVIEW_URL);
      const dtoEpoch2: OrchardOperationalDashboardDto = {
        ...mockDashboardDto,
        orchardName: 'Vườn Epoch 2',
      };
      req2.flush(dtoEpoch2);
      await p2;

      expect(service.state()).toBe('success');
      expect(service.data()?.orchardName).toBe('Vườn Epoch 2');
    });

    it('should mask populated error and traceId when session epoch changes', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);
      req.flush(
        {
          status: 404,
          errorCode: API_ERROR_CODES.Dashboard_OrchardNotFound,
          traceId: 'trace-epoch-1',
          detail: 'Not found',
        },
        { status: 404, statusText: 'Not Found' },
      );
      await loadPromise;

      expect(service.isOrchardNotFound()).toBe(true);
      expect(service.error()?.traceId).toBe('trace-epoch-1');

      sessionEpochSignal.set(2);
      TestBed.flushEffects();

      expect(service.error()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.state()).toBe('idle');
    });

    it('should discard pending success response after clear()', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      service.clear();

      req.flush(mockDashboardDto);
      await loadPromise;

      expect(service.data()).toBeNull();
      expect(service.state()).toBe('idle');
      expect(service.loading()).toBe(false);
    });

    it('should discard pending error response after clear()', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      service.clear();

      req.flush(
        { status: 500, errorCode: 'Server.Error' },
        { status: 500, statusText: 'Server Error' },
      );
      await loadPromise;

      expect(service.error()).toBeNull();
      expect(service.state()).toBe('idle');
      expect(service.loading()).toBe(false);
    });

    it('should preserve newer settled error when older success settles later', async () => {
      const p1 = service.getDashboard();
      const req1 = httpTesting.expectOne(OVERVIEW_URL);

      const p2 = service.getDashboard();
      const req2 = httpTesting.expectOne(OVERVIEW_URL);

      // Req 2 flushes 404 OrchardNotFound first
      req2.flush(
        {
          status: 404,
          errorCode: API_ERROR_CODES.Dashboard_OrchardNotFound,
          traceId: 'trace-req-2',
        },
        { status: 404, statusText: 'Not Found' },
      );
      await p2;

      expect(service.isOrchardNotFound()).toBe(true);
      expect(service.error()?.traceId).toBe('trace-req-2');

      // Older Req 1 flushes 200 OK later
      req1.flush(mockDashboardDto);
      await p1;

      expect(service.data()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(true);
      expect(service.error()?.traceId).toBe('trace-req-2');
    });

    it('should preserve newer settled error when older error settles later', async () => {
      const p1 = service.getDashboard();
      const req1 = httpTesting.expectOne(OVERVIEW_URL);

      const p2 = service.getDashboard();
      const req2 = httpTesting.expectOne(OVERVIEW_URL);

      // Req 2 flushes 400 Bad Request
      req2.flush(
        { status: 400, errorCode: 'General.BadRequest', traceId: 'trace-400' },
        { status: 400, statusText: 'Bad Request' },
      );
      await p2;

      expect(service.error()?.errorCode).toBe('General.BadRequest');

      // Older Req 1 flushes 500 later
      req1.flush(
        { status: 500, errorCode: 'Server.Error', traceId: 'trace-500' },
        { status: 500, statusText: 'Server Error' },
      );
      await p1;

      expect(service.error()?.errorCode).toBe('General.BadRequest');
      expect(service.error()?.traceId).toBe('trace-400');
    });

    it('should preserve newer settled success when older request error settles later (AC3, R2)', async () => {
      const p1 = service.getDashboard();
      const req1 = httpTesting.expectOne(OVERVIEW_URL);

      const p2 = service.getDashboard();
      const req2 = httpTesting.expectOne(OVERVIEW_URL);

      // Newer Req 2 succeeds
      req2.flush(mockDashboardDto);
      await p2;

      expect(service.state()).toBe('success');
      expect(service.data()).toEqual(mockDashboardDto);
      expect(service.error()).toBeNull();

      // Older Req 1 fails later with 500
      req1.flush(
        { status: 500, errorCode: 'Server.Error', traceId: 'trace-500' },
        { status: 500, statusText: 'Server Error' },
      );
      await p1;

      expect(service.state()).toBe('success');
      expect(service.data()).toEqual(mockDashboardDto);
      expect(service.error()).toBeNull();
    });

    it('should not turn off loading for newer request when older request settles', async () => {
      const p1 = service.getDashboard();
      const req1 = httpTesting.expectOne(OVERVIEW_URL);

      const p2 = service.getDashboard();
      const req2 = httpTesting.expectOne(OVERVIEW_URL);

      expect(service.loading()).toBe(true);

      try {
        // Resolve older req1 and await its microtask settlement
        req1.flush(mockDashboardDto);
        await p1;

        // Newer req2 is still in-flight
        expect(service.loading()).toBe(true);

        req2.flush(mockDashboardDto);
        await p2;

        expect(service.loading()).toBe(false);
        expect(service.state()).toBe('success');
      } finally {
        const openRequests = httpTesting.match(OVERVIEW_URL);
        for (const req of openRequests) {
          if (!req.cancelled) {
            req.flush(null, { status: 499, statusText: 'Cleanup' });
          }
        }
      }
    });
  });

  describe('HTTP Boundary, 401 Replay and Interceptor Matrix (AC4, R1)', () => {
    it('should successfully replay request on 401 when token refresh succeeds (R1 Replay Success)', async () => {
      mockAuthService.refreshToken.mockImplementation(async (failedToken?: string | null) => {
        expect(failedToken).toBe('valid-owner-token');
        tokenSignal.set('new-refreshed-token');
        return 'new-refreshed-token';
      });

      const loadPromise = service.getDashboard();

      // First overview request
      const req1 = httpTesting.expectOne(OVERVIEW_URL);
      expect(req1.request.headers.get('Authorization')).toBe('Bearer valid-owner-token');

      // Backend returns 401
      req1.flush(
        { status: 401, errorCode: 'Auth.Unauthorized' },
        { status: 401, statusText: 'Unauthorized' },
      );

      // refreshInterceptor catches 401 and calls authService.refreshToken()
      await Promise.resolve();

      // Second overview request (replayed)
      const req2 = httpTesting.expectOne(OVERVIEW_URL);
      expect(req2.request.headers.get('Authorization')).toBe('Bearer new-refreshed-token');

      req2.flush(mockDashboardDto);
      await loadPromise;

      expect(service.state()).toBe('success');
      expect(service.data()).toEqual(mockDashboardDto);
      expect(mockAuthService.refreshToken).toHaveBeenCalledTimes(1);
      expect(mockAuthService.refreshToken).toHaveBeenCalledWith('valid-owner-token');
      expect(mockAuthService.logout).not.toHaveBeenCalled();
      expect(mockMessageService.add).not.toHaveBeenCalled();

      // Confirm 0 call to refresh endpoint
      httpTesting.expectNone('/api/auth/refresh-token');
    });

    it('should logout and transition to safe idle on terminal 401 replay failure (R1 Terminal Replay)', async () => {
      mockAuthService.refreshToken.mockImplementation(async (failedToken?: string | null) => {
        expect(failedToken).toBe('valid-owner-token');
        tokenSignal.set('new-refreshed-token');
        return 'new-refreshed-token';
      });
      mockAuthService.logout.mockImplementation(async (explicitTargetEpoch?: number) => {
        expect(explicitTargetEpoch).toBe(1);
        sessionStateSignal.set('anonymous');
        sessionRoleSignal.set(null);
      });

      const loadPromise = service.getDashboard();

      // Request 1
      const req1 = httpTesting.expectOne(OVERVIEW_URL);
      req1.flush(
        { status: 401, errorCode: 'Auth.Unauthorized' },
        { status: 401, statusText: 'Unauthorized' },
      );

      await Promise.resolve();

      // Request 2 (Replayed)
      const req2 = httpTesting.expectOne(OVERVIEW_URL);
      expect(req2.request.headers.get('Authorization')).toBe('Bearer new-refreshed-token');

      // Replay also fails with 401 -> terminal replay
      req2.flush(
        { status: 401, errorCode: 'Auth.Unauthorized' },
        { status: 401, statusText: 'Unauthorized' },
      );

      await loadPromise;

      expect(mockAuthService.refreshToken).toHaveBeenCalledTimes(1);
      expect(mockAuthService.refreshToken).toHaveBeenCalledWith('valid-owner-token');
      expect(mockAuthService.logout).toHaveBeenCalledTimes(1);
      expect(mockAuthService.logout).toHaveBeenCalledWith(1);
      // No third request & 0 refresh endpoint
      httpTesting.expectNone(OVERVIEW_URL);
      httpTesting.expectNone('/api/auth/refresh-token');

      // Safe idle state after logout
      expect(service.state()).toBe('idle');
      expect(service.data()).toBeNull();
      expect(service.error()).toBeNull();
    });

    it('should transition to safe error on 401 when token refresh rejects (R1 Refresh Reject)', async () => {
      mockAuthService.refreshToken.mockImplementation(async (failedToken?: string | null) => {
        expect(failedToken).toBe('valid-owner-token');
        throw new Error('Refresh rejected');
      });

      const loadPromise = service.getDashboard();

      const req1 = httpTesting.expectOne(OVERVIEW_URL);
      req1.flush(
        { status: 401, errorCode: 'Auth.Unauthorized' },
        { status: 401, statusText: 'Unauthorized' },
      );

      await loadPromise;

      expect(mockAuthService.refreshToken).toHaveBeenCalledTimes(1);
      expect(mockAuthService.refreshToken).toHaveBeenCalledWith('valid-owner-token');
      expect(mockAuthService.logout).not.toHaveBeenCalled();
      // 0 replay request & 0 refresh endpoint
      httpTesting.expectNone(OVERVIEW_URL);
      httpTesting.expectNone('/api/auth/refresh-token');

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.data()).toBeNull();
      expect(service.error()?.kind).toBe('unknown');
    });

    it('should unwrap 400 ProblemDetails with ValidationErrors without leaking raw message or detail (AC4, R2)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'One or more validation errors occurred.',
          status: 400,
          errorCode: 'General.ValidationFailed',
          traceId: 'val-trace-400',
          detail: 'RAW SERVER DETAIL THAT MUST BE STRIPPED',
          validationErrors: [
            {
              field: 'boundedLimit',
              code: 'Range',
              message: 'RAW VALIDATION MESSAGE THAT MUST BE STRIPPED',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.data()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);

      const err = service.error();
      expect(err?.kind).toBe('validation');
      expect(err?.errorCode).toBe('General.ValidationFailed');
      expect(err?.traceId).toBe('val-trace-400');
      expect(err?.validationErrors).toEqual([{ field: 'boundedLimit', code: 'Range' }]);

      // AC4 & Privacy assertions: explicit absence of raw detail and message
      expect(Reflect.has(err ?? {}, 'detail')).toBe(false);
      expect(Reflect.has(err?.validationErrors?.[0] ?? {}, 'message')).toBe(false);
    });

    it('should identify 404 Dashboard.OrchardNotFound and set isOrchardNotFound flag to true (M3 Detector)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush(
        {
          status: 404,
          errorCode: API_ERROR_CODES.Dashboard_OrchardNotFound,
          traceId: 'orchard-not-found-trace',
          detail: 'No orchard associated with user account.',
        },
        { status: 404, statusText: 'Not Found' },
      );

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.data()).toBeNull();
      // M3 Assertion: isOrchardNotFound is true
      expect(service.isOrchardNotFound()).toBe(true);

      const err = service.error();
      expect(err?.kind).toBe('http');
      expect(err?.status).toBe(404);
      expect(err?.errorCode).toBe(API_ERROR_CODES.Dashboard_OrchardNotFound);
      expect(err?.traceId).toBe('orchard-not-found-trace');
      expect(Reflect.has(err ?? {}, 'detail')).toBe(false);
    });

    it('should keep isOrchardNotFound as false when 404 has different error code (M3 Negative Detector)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush(
        {
          status: 404,
          errorCode: 'General.ResourceNotFound',
          traceId: 'resource-not-found-trace',
          detail: 'Unknown endpoint or entity',
        },
        { status: 404, statusText: 'Not Found' },
      );

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.error()?.status).toBe(404);
    });

    it('should keep isOrchardNotFound as false when error code is Dashboard.OrchardNotFound but status is 400 (R2 Status Check)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush(
        {
          status: 400,
          errorCode: API_ERROR_CODES.Dashboard_OrchardNotFound,
          traceId: 'wrong-status-trace',
          detail: 'Bad request with orchard code',
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await loadPromise;

      expect(service.state()).toBe('error');
      // Must NOT be orchard not found because status is 400, not 404
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.error()?.status).toBe(400);
    });

    it('should handle 403 Forbidden with exactly 1 core toast and 0 feature toast duplicate (AC4, R1)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush(
        {
          status: 403,
          errorCode: 'Auth.Forbidden',
          traceId: 'forbidden-trace',
          detail: 'User does not hold the required owner permission.',
        },
        { status: 403, statusText: 'Forbidden' },
      );

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.error()?.kind).toBe('http');
      expect(service.error()?.status).toBe(403);
      expect(service.error()?.errorCode).toBe('Auth.Forbidden');
      expect(service.error()?.traceId).toBe('forbidden-trace');

      // Exactly 1 core toast from error.interceptor, 0 duplicate from service
      expect(mockMessageService.add).toHaveBeenCalledTimes(1);
    });

    it('should handle 500 Internal Server Error with exactly 1 core toast (AC4, R1)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush(
        {
          status: 500,
          errorCode: 'Server.InternalError',
          traceId: 'server-500-trace',
          detail: 'An unexpected database error occurred.',
        },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.data()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.error()?.kind).toBe('http');
      expect(service.error()?.status).toBe(500);
      expect(service.error()?.traceId).toBe('server-500-trace');

      // Exactly 1 core toast
      expect(mockMessageService.add).toHaveBeenCalledTimes(1);
    });

    it('should handle Network Error (status 0) safely without crash (AC4)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.isOrchardNotFound()).toBe(false);
      expect(service.error()?.kind).toBe('http');
      expect(service.error()?.status).toBe(0);
    });

    it('should handle malformed non-JSON error payload gracefully (R2 Malformed Payload)', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush('<html><body>502 Bad Gateway</body></html>', {
        status: 502,
        statusText: 'Bad Gateway',
      });

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.error()?.kind).toBe('http');
      expect(service.error()?.status).toBe(502);
      expect(Reflect.has(service.error() ?? {}, 'detail')).toBe(false);
    });

    it('should reset state to idle when SessionDiscardedError is thrown', async () => {
      const api = TestBed.inject(Api);
      const invokeSpy = vi
        .spyOn(api, 'invoke')
        .mockRejectedValue(new SessionDiscardedError('Test discarded'));

      await service.getDashboard();

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('idle');
      expect(service.data()).toBeNull();
      expect(service.error()).toBeNull();
      expect(service.isOrchardNotFound()).toBe(false);

      invokeSpy.mockRestore();
    });

    it('should handle WaiterTimeoutError gracefully with timeout error kind', async () => {
      const api = TestBed.inject(Api);
      const invokeSpy = vi
        .spyOn(api, 'invoke')
        .mockRejectedValue(new WaiterTimeoutError('Sync timeout'));

      await service.getDashboard();

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.error()?.kind).toBe('timeout');
      expect(service.isOrchardNotFound()).toBe(false);

      invokeSpy.mockRestore();
    });

    it('should handle unknown thrown error with unknown error kind', async () => {
      const api = TestBed.inject(Api);
      const invokeSpy = vi
        .spyOn(api, 'invoke')
        .mockRejectedValue('completely unexpected string exception');

      await service.getDashboard();

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.error()?.kind).toBe('unknown');
      expect(service.isOrchardNotFound()).toBe(false);

      invokeSpy.mockRestore();
    });

    it('should handle 400 ProblemDetails without validationErrors array', async () => {
      const loadPromise = service.getDashboard();
      const req = httpTesting.expectOne(OVERVIEW_URL);

      req.flush(
        {
          status: 400,
          errorCode: 'General.BadRequest',
          traceId: 'bad-request-trace',
          detail: 'Malformed payload without validationErrors array',
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.state()).toBe('error');
      expect(service.error()?.kind).toBe('http');
      expect(service.error()?.status).toBe(400);
      expect(service.error()?.errorCode).toBe('General.BadRequest');
      expect(service.error()?.traceId).toBe('bad-request-trace');
    });
  });
});
