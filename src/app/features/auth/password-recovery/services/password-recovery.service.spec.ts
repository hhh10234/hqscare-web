import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { environment } from '@env/environment';
import { Subject } from 'rxjs';
import {
  DEFAULT_COOLDOWN_SECONDS,
  NOTICE_TICKET_TTL_MS,
} from '../constants/password-recovery.constants';
import { RecoveryOperationResult } from '../models/password-recovery.model';
import { PasswordRecoveryService } from './password-recovery.service';

describe('PasswordRecoveryService', () => {
  let service: PasswordRecoveryService;
  let httpTesting: HttpTestingController;
  let routerEvents$: Subject<unknown>;
  let routerMock: {
    events: Subject<unknown>;
    url: string;
    navigate: ReturnType<typeof vi.fn>;
    getCurrentNavigation: ReturnType<typeof vi.fn>;
  };
  let authServiceMock: {
    sessionState: WritableSignal<SessionState>;
    sessionEpoch: WritableSignal<number>;
    currentEpoch: number;
  };

  const dummyLease = 'forgot-lease-1';

  beforeEach(() => {
    routerEvents$ = new Subject<unknown>();
    routerMock = {
      events: routerEvents$,
      url: '/auth/forgot-password',
      navigate: vi.fn().mockResolvedValue(true),
      getCurrentNavigation: vi.fn().mockReturnValue(null),
    };

    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      sessionEpoch: signal<number>(1),
      currentEpoch: 1,
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        PasswordRecoveryService,
        { provide: Router, useValue: routerMock },
        { provide: AuthService, useValue: authServiceMock },
      ],
    });

    service = TestBed.inject(PasswordRecoveryService);
    httpTesting = TestBed.inject(HttpTestingController);
    service.registerPageLease(dummyLease, 1, 'forgot');
  });

  afterEach(() => {
    httpTesting.verify();
    service.clearContext();
    TestBed.resetTestingModule();
  });

  describe('Request Password Reset Flow (FE-009, FE-011, FE-017)', () => {
    it('should successfully request password reset and set cooldown timer and recovery email', async () => {
      const email = 'user@example.com';
      const promise = service.requestPasswordReset(email, dummyLease);

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/request`,
      );
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email });
      req.flush(null, { status: 202, statusText: 'Accepted' });

      const result = await promise;
      expect(result.status).toBe('success');
      expect(service.recoveryEmail()).toBe(email);
      expect(service.requiresNewCode()).toBe(false);
      expect(service.remainingCooldownSeconds()).toBeGreaterThanOrEqual(
        DEFAULT_COOLDOWN_SECONDS - 1,
      );
      expect(service.remainingCooldownSeconds()).toBeLessThanOrEqual(DEFAULT_COOLDOWN_SECONDS);
    });

    it('should guard against concurrent mutation requests (M3 busy guard)', async () => {
      const promise1 = service.requestPasswordReset('user@example.com', dummyLease);
      expect(service.isPendingMutation()).toBe(true);

      // Second concurrent call while first is in-flight
      const promise2 = service.requestPasswordReset('user2@example.com', dummyLease);
      let reqs: TestRequest[] = [];
      try {
        reqs = httpTesting.match(`${environment.apiBaseUrl}/api/auth/password-reset/request`);
        expect(reqs).toHaveLength(1);
        if (reqs.length > 0 && !reqs[0].cancelled) {
          reqs[0].flush(null, { status: 202, statusText: 'Accepted' });
        }

        const [result1, result2] = await Promise.all([promise1, promise2]);
        expect(result1.status).toBe('success');
        expect(result2.status).toBe('stale');
        expect(service.isPendingMutation()).toBe(false);
      } finally {
        for (const req of reqs) {
          if (!req.cancelled) {
            req.flush(null, { status: 202, statusText: 'Accepted' });
          }
        }
        await Promise.allSettled([promise1, promise2]);
      }
    });

    it('should adjust cooldown deadline upon receiving HTTP 429 with Retry-After (M9)', async () => {
      const email = 'user@example.com';
      const promise = service.requestPasswordReset(email, dummyLease);

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/request`,
      );
      req.flush(
        { message: 'Too Many Requests' },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '120' } },
      );

      const result = await promise;
      expect(result.status).toBe('handled-error');
      expect(service.remainingCooldownSeconds()).toBeGreaterThanOrEqual(118);
      expect(service.remainingCooldownSeconds()).toBeLessThanOrEqual(120);

      // Verify M9: If candidate retry-after is shorter than existing deadline, existing deadline is preserved
      const existingDeadline = service.cooldownDeadline();
      service.cooldownDeadline.set(0);
      const promise2 = service.requestPasswordReset(email, dummyLease);
      const req2 = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/request`,
      );
      service.cooldownDeadline.set(existingDeadline);
      req2.flush(
        { message: 'Too Many Requests' },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '10' } },
      );
      await promise2;

      expect(service.cooldownDeadline()).toBe(existingDeadline);
    });

    it('should reject requestPasswordReset immediately when cooldown is active without dispatching HTTP, and permit request after cooldown expires', async () => {
      expect(service.hasValidLease(dummyLease)).toBe(true);
      expect(authServiceMock.sessionState()).toBe('anonymous');
      expect(service.isPendingMutation()).toBe(false);

      const futureDeadline = Date.now() + 30000;
      service.cooldownDeadline.set(futureDeadline);
      service.currentTimestamp.set(Date.now());
      expect(service.remainingCooldownSeconds()).toBeGreaterThan(0);

      const snapshotEmail = service.recoveryEmail();
      const snapshotDeadline = service.cooldownDeadline();
      const snapshotLease = service.activePageLeaseId();
      const snapshotEpoch = service.committedSessionEpoch();

      let unexpectedReqs: TestRequest[] = [];
      try {
        const promise = service.requestPasswordReset('user@example.com', dummyLease);

        unexpectedReqs = httpTesting.match(
          (r) => r.method === 'POST' && r.url.endsWith('/api/auth/password-reset/request'),
        );
        expect(unexpectedReqs).toHaveLength(0);

        const activeResult = await promise;
        expect(activeResult.status).toBe('handled-error');
        if (activeResult.status === 'handled-error' && activeResult.error instanceof Error) {
          expect(activeResult.error.message).toBe('Cooldown active');
        }

        expect(service.recoveryEmail()).toBe(snapshotEmail);
        expect(service.cooldownDeadline()).toBe(snapshotDeadline);
        expect(service.activePageLeaseId()).toBe(snapshotLease);
        expect(service.committedSessionEpoch()).toBe(snapshotEpoch);
        expect(service.isPendingMutation()).toBe(false);
      } finally {
        for (const req of unexpectedReqs) {
          if (!req.cancelled) {
            req.flush(null, { status: 202, statusText: 'Accepted' });
          }
        }
      }

      // Positive control: after deadline expires, request is dispatched and succeeds
      service.cooldownDeadline.set(0);
      service.currentTimestamp.set(Date.now());
      expect(service.remainingCooldownSeconds()).toBe(0);

      const positivePromise = service.requestPasswordReset('user@example.com', dummyLease);
      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/request`,
      );
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email: 'user@example.com' });
      req.flush(null, { status: 202, statusText: 'Accepted' });

      const positiveResult = await positivePromise;
      expect(positiveResult.status).toBe('success');
      expect(service.recoveryEmail()).toBe('user@example.com');
      expect(service.remainingCooldownSeconds()).toBeGreaterThan(0);
    });

    it('should set numeric deadline to current timestamp when receiving HTTP 429 with Retry-After 0, while keeping deadline on absent or invalid header', async () => {
      const originalNow = Date.now;
      const mockNow = 1_700_000_000_000;
      try {
        Date.now = vi.fn().mockReturnValue(mockNow);
        service.cooldownDeadline.set(0);
        service.currentTimestamp.set(mockNow);

        const promise0 = service.requestPasswordReset('user@example.com', dummyLease);
        const req0 = httpTesting.expectOne(
          `${environment.apiBaseUrl}/api/auth/password-reset/request`,
        );
        req0.flush(
          { message: 'Too Many Requests' },
          { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '0' } },
        );

        const result0 = await promise0;
        expect(result0.status).toBe('handled-error');
        // Explicit 0 must set the numeric deadline to current timestamp without falling back to default or skipping
        expect(service.cooldownDeadline()).toBe(mockNow);
        expect(service.remainingCooldownSeconds()).toBe(0);

        // Absent Retry-After on 429 preserves existing deadline without modification
        service.cooldownDeadline.set(0);
        service.currentTimestamp.set(mockNow);
        const promiseAbsent = service.requestPasswordReset('user@example.com', dummyLease);
        const reqAbsent = httpTesting.expectOne(
          `${environment.apiBaseUrl}/api/auth/password-reset/request`,
        );
        reqAbsent.flush(
          { message: 'Too Many Requests' },
          { status: 429, statusText: 'Too Many Requests' },
        );
        const resultAbsent = await promiseAbsent;
        expect(resultAbsent.status).toBe('handled-error');
        expect(service.cooldownDeadline()).toBe(0);
        expect(service.remainingCooldownSeconds()).toBe(0);

        // Invalid non-numeric Retry-After on 429 preserves existing deadline without modification
        service.cooldownDeadline.set(0);
        service.currentTimestamp.set(mockNow);
        const promiseInvalid = service.requestPasswordReset('user@example.com', dummyLease);
        const reqInvalid = httpTesting.expectOne(
          `${environment.apiBaseUrl}/api/auth/password-reset/request`,
        );
        reqInvalid.flush(
          { message: 'Too Many Requests' },
          {
            status: 429,
            statusText: 'Too Many Requests',
            headers: { 'Retry-After': 'not-a-valid-number' },
          },
        );
        const resultInvalid = await promiseInvalid;
        expect(resultInvalid.status).toBe('handled-error');
        expect(service.cooldownDeadline()).toBe(0);
        expect(service.remainingCooldownSeconds()).toBe(0);
      } finally {
        Date.now = originalNow;
      }
    });
  });

  describe('Confirm Password Reset Flow & Q5 Durable Latch (FE-010, FE-018, FE-020)', () => {
    it('should preserve OTP code as exact string preserving leading zeros (M4)', async () => {
      const command = {
        code: '012345',
        email: 'user@example.com',
        newPassword: 'Password123!',
      };

      const promise = service.confirmPasswordReset(command, dummyLease);

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/confirm`,
      );
      expect(req.request.method).toBe('POST');
      expect(req.request.body.code).toBe('012345');
      req.flush(null, { status: 200, statusText: 'OK' });

      const result = await promise;
      expect(result.status).toBe('success');
    });

    it('should activate durable Q5 latch on 500 error and block further confirm calls at service boundary (M8)', async () => {
      const command = {
        code: '123456',
        email: 'user@example.com',
        newPassword: 'ValidPassword123!',
      };

      const promise1 = service.confirmPasswordReset(command, dummyLease);

      const req1 = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/confirm`,
      );
      req1.flush({ message: 'Internal Server Error' }, { status: 500, statusText: 'Server Error' });

      const result1 = await promise1;
      expect(result1.status).toBe('handled-error');
      expect(service.requiresNewCode()).toBe(true);

      // Direct service call when requiresNewCode is active must be rejected immediately without sending HTTP request
      let matchedRequests: TestRequest[] = [];
      let confirmPromise: Promise<RecoveryOperationResult> | null = null;
      try {
        confirmPromise = service.confirmPasswordReset(command, dummyLease);
        matchedRequests = httpTesting.match(
          (r) => r.method === 'POST' && r.url.endsWith('/api/auth/password-reset/confirm'),
        );
        expect(matchedRequests.length).toBe(0);
        const result2 = await confirmPromise;
        expect(result2.status).toBe('handled-error');
        if (result2.status === 'handled-error' && result2.error instanceof Error) {
          expect(result2.error.message).toBe('Requires new code');
        }
      } finally {
        for (const req of matchedRequests) {
          if (!req.cancelled) {
            req.flush(null, { status: 200, statusText: 'OK' });
          }
        }
        if (confirmPromise) {
          await confirmPromise.catch(() => null);
        }
      }
    });

    it('should handle HTTP 429 on confirm without activating Q5 latch', async () => {
      const command = {
        code: '123456',
        email: 'user@example.com',
        newPassword: 'ValidPassword123!',
      };

      const promise = service.confirmPasswordReset(command, dummyLease);
      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/confirm`,
      );
      req.flush(
        { message: 'Too Many Requests' },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '45' } },
      );

      const result = await promise;
      expect(result.status).toBe('handled-error');
      expect(service.requiresNewCode()).toBe(false);
      expect(service.remainingConfirmCooldownSeconds()).toBeGreaterThanOrEqual(44);
      expect(service.remainingConfirmCooldownSeconds()).toBeLessThanOrEqual(45);
    });

    it('should unlock durable Q5 latch only when Resend Code receives HTTP 202', async () => {
      service.requiresNewCode.set(true);

      const promise = service.requestPasswordReset('user@example.com', dummyLease);
      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/request`,
      );
      req.flush(null, { status: 202, statusText: 'Accepted' });

      await promise;
      expect(service.requiresNewCode()).toBe(false);
    });

    it('should generate and consume one-time success notice ticket within TTL (FE-007)', async () => {
      const command = {
        code: '123456',
        email: 'user@example.com',
        newPassword: 'Password123!',
      };

      const promise = service.confirmPasswordReset(command, dummyLease);
      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/confirm`,
      );
      req.flush(null, { status: 200, statusText: 'OK' });

      const result = await promise;
      expect(result.status).toBe('success');

      // Consume first time
      const ticket = service.consumeSuccessNotice();
      expect(ticket).not.toBeNull();
      expect(ticket?.targetRoute).toBe(ROUTE_LINKS.login.router);
      expect(ticket?.summaryKey).toBe('Password Reset Successful');
      expect(ticket?.detailKey).toContain('username');

      // Consume second time returns null (single use)
      const ticketSecond = service.consumeSuccessNotice();
      expect(ticketSecond).toBeNull();
    });

    it('should discard expired success notice ticket after TTL (5000ms)', async () => {
      const command = {
        code: '123456',
        email: 'user@example.com',
        newPassword: 'Password123!',
      };

      const promise = service.confirmPasswordReset(command, dummyLease);
      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/confirm`,
      );
      req.flush(null, { status: 200, statusText: 'OK' });
      await promise;

      // Mock Date.now to exceed NOTICE_TICKET_TTL_MS
      const originalNow = Date.now;
      try {
        Date.now = vi.fn().mockReturnValue(originalNow() + NOTICE_TICKET_TTL_MS + 100);
        const ticket = service.consumeSuccessNotice();
        expect(ticket).toBeNull();
      } finally {
        Date.now = originalNow;
      }
    });
  });

  describe('Lifecycle, Lease & Navigation Synchronization', () => {
    it('leaves recovery for the overview when a session settles as authenticated', () => {
      service.recoveryEmail.set('user@example.com');
      authServiceMock.sessionState.set('authenticated');
      TestBed.tick();

      expect(service.recoveryEmail()).toBeNull();
      expect(routerMock.navigate).toHaveBeenCalledExactlyOnceWith(['/overview']);
    });

    it('does not replace a navigation already underway when recovery loses its lease', () => {
      routerMock.getCurrentNavigation.mockReturnValue({ id: 1 });
      authServiceMock.sessionState.set('authenticated');
      TestBed.tick();

      expect(service.activePageLeaseId()).toBeNull();
      expect(routerMock.navigate).not.toHaveBeenCalled();
    });

    it('should mark in-flight operation as stale when page lease unregisters', async () => {
      const promise = service.requestPasswordReset('user@example.com', dummyLease);

      // Unregister lease before response returns
      service.unregisterPageLease(dummyLease);

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/request`,
      );
      req.flush(null, { status: 202, statusText: 'Accepted' });

      const result = await promise;
      expect(result.status).toBe('stale');
      expect(service.recoveryEmail()).toBeNull();
    });

    it('should reject lease registration and navigate to forgot password if recoveryEmail is null on reset page', () => {
      routerMock.url = '/auth/reset-password';
      service.recoveryEmail.set(null);
      const granted = service.registerPageLease('reset-lease-1', 1, 'reset');
      expect(granted).toBe(false);
      expect(service.hasValidLease('reset-lease-1')).toBe(false);
      expect(routerMock.navigate).toHaveBeenCalledWith([ROUTE_LINKS.forgotPassword.router]);
    });

    it('should clear context when navigating away from recovery routes', () => {
      service.recoveryEmail.set('user@example.com');
      service.cooldownDeadline.set(Date.now() + 60000);

      routerEvents$.next(new NavigationEnd(1, '/auth/login', '/auth/login'));

      expect(service.recoveryEmail()).toBeNull();
      expect(service.cooldownDeadline()).toBe(0);
    });

    it('should not clear context when navigating between forgot and reset password routes', () => {
      service.recoveryEmail.set('user@example.com');
      service.cooldownDeadline.set(Date.now() + 60000);

      routerEvents$.next(new NavigationEnd(1, '/auth/reset-password', '/auth/reset-password'));

      expect(service.recoveryEmail()).toBe('user@example.com');
      expect(service.cooldownDeadline()).toBeGreaterThan(0);
    });

    it('should invalidate context when auth state transitions to checking', () => {
      const initialGen = service.activeContextGeneration();
      authServiceMock.sessionState.set('checking');
      TestBed.flushEffects();

      expect(service.activeContextGeneration()).toBeGreaterThan(initialGen);
      expect(service.activePageLeaseId()).toBeNull();
    });

    it('should preserve recoveryEmail and cooldownDeadline across anonymous -> checking -> anonymous in same epoch', () => {
      service.recoveryEmail.set('user@example.com');
      const deadline = Date.now() + 60000;
      service.cooldownDeadline.set(deadline);
      service.requiresNewCode.set(true);

      // Transition to checking
      authServiceMock.sessionState.set('checking');
      TestBed.flushEffects();

      expect(service.activePageLeaseId()).toBeNull();
      expect(service.recoveryEmail()).toBe('user@example.com');
      expect(service.cooldownDeadline()).toBe(deadline);
      expect(service.requiresNewCode()).toBe(true);

      // Transition back to anonymous in same epoch
      authServiceMock.sessionState.set('anonymous');
      TestBed.flushEffects();

      expect(service.recoveryEmail()).toBe('user@example.com');
      expect(service.cooldownDeadline()).toBe(deadline);
      expect(service.requiresNewCode()).toBe(true);
      expect(service.committedSessionEpoch()).toBe(1);
    });
  });

  describe('Operation Currency & Context Generation Isolation', () => {
    it('should validate operation currency predicate strictly against context generation', () => {
      const opId = 77;
      service.currentOperationId.set(opId);
      const currentGen = service.activeContextGeneration();
      const currentEpoch = authServiceMock.currentEpoch;

      // Positive control: exact matching opId, lease, generation, and epoch in anonymous state
      expect(service.isOperationCurrent(opId, dummyLease, currentGen, currentEpoch)).toBe(true);

      // Isolated generation mismatch: lease, opId, and epoch match, but generation differs
      expect(service.isOperationCurrent(opId, dummyLease, currentGen + 1, currentEpoch)).toBe(
        false,
      );
      expect(service.isOperationCurrent(opId, dummyLease, currentGen - 1, currentEpoch)).toBe(
        false,
      );
      expect(service.isOperationCurrent(opId, dummyLease, 9999, currentEpoch)).toBe(false);
    });

    it('should discard in-flight request response as stale when generation changes even if lease is re-granted with same ID', async () => {
      const email = 'stale-gen@example.com';
      const initialGen = service.activeContextGeneration();
      const epoch = authServiceMock.currentEpoch;

      const promise = service.requestPasswordReset(email, dummyLease);

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/request`,
      );
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email });

      const opId = service.currentOperationId();

      // Invalidate context to advance generation (gen -> gen + 1) and revoke lease
      service.invalidateContext();
      expect(service.activeContextGeneration()).toBe(initialGen + 1);

      // Intentionally re-register the EXACT SAME lease ID under the same epoch and anonymous state.
      // This ensures leaseId, opId, epoch, and sessionState all match, isolating generation as
      // the sole discriminating factor preventing in-flight response processing.
      const reGranted = service.registerPageLease(dummyLease, epoch, 'forgot');
      expect(reGranted).toBe(true);
      expect(service.activePageLeaseId()).toBe(dummyLease);
      expect(service.currentOperationId()).toBe(opId);
      expect(authServiceMock.sessionEpoch()).toBe(epoch);
      expect(service.activeContextGeneration()).not.toBe(initialGen);

      req.flush(null, { status: 202, statusText: 'Accepted' });

      const result = await promise;
      expect(result.status).toBe('stale');
      expect(service.recoveryEmail()).toBeNull();
      expect(service.cooldownDeadline()).toBe(0);
      expect(service.remainingCooldownSeconds()).toBe(0);
    });

    it('should discard in-flight confirm response as stale when generation changes even if lease is re-granted with same ID', async () => {
      // Setup reset state with email in memory
      service.recoveryEmail.set('user@example.com');
      const resetLease = 'reset-lease-same';
      service.registerPageLease(resetLease, 1, 'reset');

      const initialGen = service.activeContextGeneration();
      const epoch = authServiceMock.currentEpoch;

      const command = {
        code: '123456',
        email: 'user@example.com',
        newPassword: 'ValidPassword123!',
      };

      const promise = service.confirmPasswordReset(command, resetLease);

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/auth/password-reset/confirm`,
      );
      expect(req.request.method).toBe('POST');

      const opId = service.currentOperationId();

      // Invalidate context to advance generation and clear lease
      service.invalidateContext();
      expect(service.activeContextGeneration()).toBe(initialGen + 1);

      // Re-grant the same lease ID with email present in reset state
      service.recoveryEmail.set('user@example.com');
      const reGranted = service.registerPageLease(resetLease, epoch, 'reset');
      expect(reGranted).toBe(true);
      expect(service.activePageLeaseId()).toBe(resetLease);
      expect(service.currentOperationId()).toBe(opId);
      expect(authServiceMock.sessionEpoch()).toBe(epoch);
      expect(service.activeContextGeneration()).not.toBe(initialGen);

      req.flush(null, { status: 200, statusText: 'OK' });

      const result = await promise;
      expect(result.status).toBe('stale');
      expect(service.consumeSuccessNotice()).toBeNull();
      expect(service.requiresNewCode()).toBe(false);
    });
  });
});
