import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKER_PORTAL_RECOVERY_STORAGE_KEY } from '../constants/worker-portal.constants';
import { WorkerPortalSessionService } from './worker-portal-session.service';

describe('WorkerPortalSessionService (Q1 = 1B hybrid isolation)', () => {
  let service: WorkerPortalSessionService;
  const taskId = '11111111-1111-4111-8111-111111111111';
  const requestId = '22222222-2222-4222-8222-222222222222';
  const sid = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(WorkerPortalSessionService);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
    localStorage.clear();
  });

  it('keeps WorkerJoin and WorkerTask strictly in-memory without touching localStorage, app.auth.*, or hqscare_rt', () => {
    localStorage.setItem('app.auth.marker', 'owner-active');
    const now = 1_700_000_000_000;

    expect(
      service.setWorkerJoinPrincipal(
        {
          scheme: 'WorkerJoin',
          accessToken: 'join-jwt',
          expiresAtMs: now + 300_000,
          taskId,
          sid,
          generation: 1,
          admissionReceiptId: 'rec-1',
        },
        now,
      ),
    ).toBe(true);
    expect(service.activeScheme()).toBe('WorkerJoin');
    expect(service.getValidTokenForScheme('WorkerJoin', now)).toBe('join-jwt');
    expect(service.getValidTokenForScheme('WorkerTask', now)).toBeNull();
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();

    expect(
      service.setWorkerTaskPrincipal(
        {
          scheme: 'WorkerTask',
          accessToken: 'task-jwt',
          expiresAtMs: now + 28_800_000,
          taskId,
          workerId: 'w-1',
          participantId: 'p-1',
        },
        now,
      ),
    ).toBe(true);
    expect(service.activeScheme()).toBe('WorkerTask');
    expect(service.getValidTokenForScheme('WorkerTask', now)).toBe('task-jwt');
    expect(service.getValidTokenForScheme('WorkerJoin', now)).toBeNull();
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem('app.auth.marker')).toBe('owner-active');
  });

  it('persists ONLY WorkerRecovery in sessionStorage[hqscare_wp_recovery_v1] and clears it on redeem/expire/clear', () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const expiresAtIso = new Date(now + 900_000).toISOString();

    expect(
      service.setWorkerRecoveryPrincipal(
        {
          scheme: 'WorkerRecovery',
          accessToken: 'recovery-jwt',
          expiresAtMs: now + 900_000,
          expiresAtIso,
          taskId,
          requestId,
          admissionReceiptId: 'rec-2',
          status: 'Pending',
        },
        now,
      ),
    ).toBe(true);

    const saved = sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY);
    expect(saved).not.toBeNull();
    expect(localStorage.length).toBe(0);

    // Hydrate into a clean state check
    service.setPhase('entry');
    sessionStorage.setItem(
      WORKER_PORTAL_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        taskId,
        requestId,
        admissionReceiptId: 'rec-2',
        accessToken: 'recovery-jwt',
        expiresAt: expiresAtIso,
      }),
    );
    const restored = service.restoreRecoveryFromStorage(now + 1000);
    expect(restored?.requestId).toBe(requestId);
    expect(service.activeScheme()).toBe('WorkerRecovery');

    // Transition to WorkerTask immediately clears recovery storage
    service.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt-redeemed',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-2',
        participantId: 'p-2',
      },
      now + 2000,
    );
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();
  });

  it('runs cleanup callbacks (for Blob revocation), bumps generation, and transitions to expired when 8h timer elapses', () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const cleanupSpy = vi.fn();
    service.registerCleanupCallback(cleanupSpy);

    service.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 5000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    const genDuringTask = service.sessionGeneration();
    expect(service.owns(genDuringTask, taskId)).toBe(true);

    vi.advanceTimersByTime(6000);
    expect(service.phase()).toBe('expired');
    expect(service.getValidTokenForScheme('WorkerTask', Date.now())).toBeNull();
    expect(service.owns(genDuringTask, taskId)).toBe(false);
    expect(cleanupSpy).toHaveBeenCalled();
  });

  it('purges corrupt or expired sessionStorage recovery snapshot fail-closed', () => {
    const now = 1_700_000_000_000;
    sessionStorage.setItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY, '{corrupt-json');
    expect(service.restoreRecoveryFromStorage(now)).toBeNull();
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();

    sessionStorage.setItem(
      WORKER_PORTAL_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        taskId,
        requestId,
        admissionReceiptId: 'rec-old',
        accessToken: 'old-jwt',
        expiresAt: new Date(now - 1000).toISOString(),
      }),
    );
    expect(service.restoreRecoveryFromStorage(now)).toBeNull();
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();
  });
});
