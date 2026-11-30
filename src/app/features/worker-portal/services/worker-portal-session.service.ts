import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { WorkerPortalAuthScheme } from '@core/constants/http-context.constants';
import { WORKER_PORTAL_RECOVERY_STORAGE_KEY } from '../constants/worker-portal.constants';
import {
  isWorkerRecoverySnapshotV1,
  WorkerJoinPrincipal,
  WorkerPortalPhase,
  WorkerRecoveryPrincipal,
  WorkerRecoverySnapshotV1,
  WorkerTaskPrincipal,
} from '../models/worker-portal.model';

/**
 * Typed Principal and Session store strictly isolated to the Worker Portal (`ADR-FE-009` `R2`, `Q1 = 1B`).
 * Holds `WorkerJoin` (`5m`) and `WorkerTask` (`8h` absolute, no refresh) in signal memory only, and persists
 * `WorkerRecovery` (`15m`) solely inside tab-scoped `sessionStorage['hqscare_wp_recovery_v1']`.
 */
@Injectable({ providedIn: 'root' })
export class WorkerPortalSessionService {
  private readonly destroyRef = inject(DestroyRef);

  private readonly phaseState = signal<WorkerPortalPhase>('entry');
  private readonly joinPrincipalState = signal<WorkerJoinPrincipal | null>(null);
  private readonly recoveryPrincipalState = signal<WorkerRecoveryPrincipal | null>(null);
  private readonly taskPrincipalState = signal<WorkerTaskPrincipal | null>(null);
  private readonly generationCounter = signal<number>(0);
  private readonly remainingSecondsState = signal<number | null>(null);
  private readonly cleanupCallbacks = new Set<() => void>();

  private expiryTimerId: ReturnType<typeof setInterval> | null = null;
  private isDestroyed = false;

  /** Read-only current Worker Portal phase signal. */
  readonly phase = this.phaseState.asReadonly();
  /** Read-only in-memory `WorkerJoin` principal signal. */
  readonly joinPrincipal = this.joinPrincipalState.asReadonly();
  /** Read-only `WorkerRecovery` principal signal. */
  readonly recoveryPrincipal = this.recoveryPrincipalState.asReadonly();
  /** Read-only in-memory `WorkerTask` principal signal. */
  readonly taskPrincipal = this.taskPrincipalState.asReadonly();
  /** Monotonic Worker session generation counter for `owns(...)` staleness guards (`FE-WP-014`). */
  readonly sessionGeneration = this.generationCounter.asReadonly();
  /** Remaining whole seconds until the active Worker principal expires, or `null` if inactive. */
  readonly remainingSeconds = this.remainingSecondsState.asReadonly();

  /** Active care task ID bound to the current Worker principal, if any. */
  readonly activeTaskId = computed<string | null>(() => {
    return (
      this.taskPrincipalState()?.taskId ??
      this.recoveryPrincipalState()?.taskId ??
      this.joinPrincipalState()?.taskId ??
      null
    );
  });

  /** Active Worker token scheme currently loaded, or `null` when unauthenticated. */
  readonly activeScheme = computed<Exclude<WorkerPortalAuthScheme, 'bootstrap'> | null>(() => {
    if (this.taskPrincipalState()) {
      return 'WorkerTask';
    }
    if (this.recoveryPrincipalState()) {
      return 'WorkerRecovery';
    }
    if (this.joinPrincipalState()) {
      return 'WorkerJoin';
    }
    return null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.stopExpiryTimer();
      this.clearAllState('entry');
      this.cleanupCallbacks.clear();
    });
  }

  /**
   * Registers a callback invoked whenever Worker credentials expire or clear (e.g. revoking `blob:` URLs).
   *
   * @param {() => void} callback - Cleanup handler to run on session reset or expiration.
   * @returns {() => void} Unregister function.
   */
  registerCleanupCallback(callback: () => void): () => void {
    this.cleanupCallbacks.add(callback);
    return () => {
      this.cleanupCallbacks.delete(callback);
    };
  }

  /**
   * Updates the portal phase cleanly while incrementing generation when leaving active credentials.
   *
   * @param {WorkerPortalPhase} nextPhase - Non-credential portal phase (`entry | bootstrapping | invalid | expired`).
   * @returns {void}
   */
  setPhase(
    nextPhase: Extract<WorkerPortalPhase, 'entry' | 'bootstrapping' | 'invalid' | 'expired'>,
  ): void {
    if (nextPhase !== 'bootstrapping') {
      this.clearAllState(nextPhase);
      return;
    }
    this.clearAllState('bootstrapping');
  }

  /**
   * Stores an in-memory `WorkerJoin` (`5m`) principal and clears any previous recovery or task state.
   *
   * @param {WorkerJoinPrincipal} principal - Verified `WorkerJoin` principal.
   * @param {number} [nowMs=Date.now()] - Reference timestamp in milliseconds.
   * @returns {boolean} True when accepted (not already expired), otherwise fail-closed false.
   */
  setWorkerJoinPrincipal(principal: WorkerJoinPrincipal, nowMs: number = Date.now()): boolean {
    if (principal.expiresAtMs <= nowMs) {
      this.clearAllState('expired');
      return false;
    }
    this.runCleanupCallbacks();
    this.removeRecoverySnapshot();
    this.taskPrincipalState.set(null);
    this.recoveryPrincipalState.set(null);
    this.joinPrincipalState.set(principal);
    this.phaseState.set('join');
    this.bumpGeneration();
    this.startExpiryMonitor(nowMs);
    return true;
  }

  /**
   * Stores a `WorkerRecovery` (`15m`) principal and persists minimal recovery metadata in tab-scoped `sessionStorage` (`Q1 = 1B`).
   *
   * @param {WorkerRecoveryPrincipal} principal - Active recovery principal from `202` or `rejoin-requests`.
   * @param {number} [nowMs=Date.now()] - Reference timestamp in milliseconds.
   * @returns {boolean} True when accepted and not expired, otherwise clears recovery and returns false.
   */
  setWorkerRecoveryPrincipal(
    principal: WorkerRecoveryPrincipal,
    nowMs: number = Date.now(),
  ): boolean {
    if (principal.expiresAtMs <= nowMs) {
      this.clearAllState('expired');
      return false;
    }
    this.runCleanupCallbacks();
    this.joinPrincipalState.set(null);
    this.taskPrincipalState.set(null);
    this.recoveryPrincipalState.set(principal);
    this.phaseState.set('recovery');
    this.persistRecoverySnapshot({
      taskId: principal.taskId,
      requestId: principal.requestId,
      admissionReceiptId: principal.admissionReceiptId,
      accessToken: principal.accessToken,
      expiresAt: principal.expiresAtIso,
    });
    this.bumpGeneration();
    this.startExpiryMonitor(nowMs);
    return true;
  }

  /**
   * Updates the current `WorkerRecovery` display status (e.g., `Pending`, `Approved`, `Denied`, `Expired`)
   * without altering credentials or replacing the stored recovery token.
   *
   * @param {string} status - Latest rejoin status from `WorkerPortal_GetRejoinRequestStatus`.
   * @returns {void}
   */
  updateRecoveryStatus(status: string): void {
    const current = this.recoveryPrincipalState();
    if (!current) {
      return;
    }
    this.recoveryPrincipalState.set({ ...current, status });
  }

  /**
   * Stores an in-memory `WorkerTask` (`8h` absolute) principal and immediately clears `WorkerRecovery` storage (`FE-WP-006`).
   *
   * @param {WorkerTaskPrincipal} principal - Verified `WorkerTask` principal returned by `join` or `redeem`.
   * @param {number} [nowMs=Date.now()] - Reference timestamp in milliseconds.
   * @returns {boolean} True when principal is unexpired and activated, otherwise fail-closed false.
   */
  setWorkerTaskPrincipal(principal: WorkerTaskPrincipal, nowMs: number = Date.now()): boolean {
    if (principal.expiresAtMs <= nowMs) {
      this.clearAllState('expired');
      return false;
    }
    this.runCleanupCallbacks();
    this.removeRecoverySnapshot();
    this.joinPrincipalState.set(null);
    this.recoveryPrincipalState.set(null);
    this.taskPrincipalState.set(principal);
    this.phaseState.set('task');
    this.bumpGeneration();
    this.startExpiryMonitor(nowMs);
    return true;
  }

  /**
   * Attempts to hydrate a valid unexpired `WorkerRecovery` principal from tab-scoped `sessionStorage`.
   * Removes corrupt or expired snapshots fail-closed.
   *
   * @param {number} [nowMs=Date.now()] - Reference timestamp in milliseconds.
   * @returns {WorkerRecoveryPrincipal | null} Restored recovery principal when valid and unexpired, else `null`.
   */
  restoreRecoveryFromStorage(nowMs: number = Date.now()): WorkerRecoveryPrincipal | null {
    const storage = this.getSessionStorageSafely();
    if (!storage) {
      return null;
    }

    let rawValue: string | null;
    try {
      rawValue = storage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY);
    } catch {
      return null;
    }

    if (!rawValue) {
      return null;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawValue);
    } catch {
      this.removeRecoverySnapshot();
      return null;
    }

    if (!isWorkerRecoverySnapshotV1(parsed)) {
      this.removeRecoverySnapshot();
      return null;
    }

    const expiresAtMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
      this.removeRecoverySnapshot();
      return null;
    }

    const restored: WorkerRecoveryPrincipal = {
      scheme: 'WorkerRecovery',
      accessToken: parsed.accessToken,
      expiresAtMs,
      expiresAtIso: parsed.expiresAt,
      taskId: parsed.taskId,
      requestId: parsed.requestId,
      admissionReceiptId: parsed.admissionReceiptId,
      status: 'Pending',
    };

    this.setWorkerRecoveryPrincipal(restored, nowMs);
    return restored;
  }

  /**
   * Returns the unexpired Bearer token for the requested Worker scheme, or `null` if missing,
   * scheme-mismatched, or expired (`FE-WP-005`, `FE-WP-006`).
   *
   * @param {Exclude<WorkerPortalAuthScheme, 'bootstrap'>} expectedScheme - Required scheme for the endpoint.
   * @param {number} [nowMs=Date.now()] - Reference timestamp in milliseconds.
   * @returns {string | null} Raw JWT string when valid and matching, otherwise `null`.
   */
  getValidTokenForScheme(
    expectedScheme: Exclude<WorkerPortalAuthScheme, 'bootstrap'>,
    nowMs: number = Date.now(),
  ): string | null {
    if (expectedScheme === 'WorkerTask') {
      const principal = this.taskPrincipalState();
      if (!principal) {
        return null;
      }
      if (principal.expiresAtMs <= nowMs) {
        this.expireCurrentPrincipal();
        return null;
      }
      return principal.accessToken;
    }

    if (expectedScheme === 'WorkerRecovery') {
      const principal = this.recoveryPrincipalState();
      if (!principal) {
        return null;
      }
      if (principal.expiresAtMs <= nowMs) {
        this.expireCurrentPrincipal();
        return null;
      }
      return principal.accessToken;
    }

    const principal = this.joinPrincipalState();
    if (!principal) {
      return null;
    }
    if (principal.expiresAtMs <= nowMs) {
      this.expireCurrentPrincipal();
      return null;
    }
    return principal.accessToken;
  }

  /**
   * Clears all Worker Portal credentials (memory and recovery `sessionStorage`), revokes registered media URLs,
   * and moves the portal to the requested terminal or entry phase without touching User `AuthService` state.
   *
   * @param {Exclude<WorkerPortalPhase, 'join' | 'recovery' | 'task'>} [nextPhase='entry'] - Target phase after reset.
   * @returns {void}
   */
  clearSession(
    nextPhase: Exclude<WorkerPortalPhase, 'join' | 'recovery' | 'task'> = 'entry',
  ): void {
    this.clearAllState(nextPhase);
  }

  /**
   * Verifies that an async continuation still owns the active Worker session generation and optional task ID (`FE-WP-014`).
   *
   * @param {number} capturedGeneration - Generation snapshot recorded before awaiting async work.
   * @param {string | null} [capturedTaskId] - Optional task ID snapshot recorded before awaiting async work.
   * @returns {boolean} True when service is mounted and session generation/task remain unchanged.
   */
  owns(capturedGeneration: number, capturedTaskId?: string | null): boolean {
    if (this.isDestroyed || this.generationCounter() !== capturedGeneration) {
      return false;
    }
    if (capturedTaskId !== undefined && capturedTaskId !== null) {
      return this.activeTaskId() === capturedTaskId;
    }
    return true;
  }

  /**
   * Expires the active Worker principal immediately, clearing tokens and media URLs.
   *
   * @returns {void}
   */
  expireCurrentPrincipal(): void {
    this.clearAllState('expired');
  }

  /**
   * Clears in-memory principals and recovery `sessionStorage`, increments generation, and runs cleanup callbacks.
   *
   * @param {Exclude<WorkerPortalPhase, 'join' | 'recovery' | 'task'>} nextPhase - Terminal/idle phase to transition into.
   * @returns {void}
   */
  private clearAllState(nextPhase: Exclude<WorkerPortalPhase, 'join' | 'recovery' | 'task'>): void {
    this.stopExpiryTimer();
    this.runCleanupCallbacks();
    this.removeRecoverySnapshot();
    this.joinPrincipalState.set(null);
    this.recoveryPrincipalState.set(null);
    this.taskPrincipalState.set(null);
    this.remainingSecondsState.set(null);
    this.phaseState.set(nextPhase);
    this.bumpGeneration();
  }

  /**
   * Increments the monotonic session generation counter for stale-async protection.
   *
   * @returns {void}
   */
  private bumpGeneration(): void {
    this.generationCounter.update((value) => value + 1);
  }

  /**
   * Starts a 1-second timer to track active principal countdown and auto-expire when time elapses.
   *
   * @param {number} initialNowMs - Initial clock timestamp in milliseconds.
   * @returns {void}
   */
  private startExpiryMonitor(initialNowMs: number): void {
    this.stopExpiryTimer();
    this.updateRemainingCountdown(initialNowMs);
    this.expiryTimerId = setInterval(() => {
      this.updateRemainingCountdown(Date.now());
    }, 1000);
  }

  /**
   * Stops the active principal expiry interval timer if running.
   *
   * @returns {void}
   */
  private stopExpiryTimer(): void {
    if (this.expiryTimerId !== null) {
      clearInterval(this.expiryTimerId);
      this.expiryTimerId = null;
    }
  }

  /**
   * Recomputes remaining seconds on the active principal and triggers hard expiration once elapsed.
   *
   * @param {number} nowMs - Current timestamp in milliseconds.
   * @returns {void}
   */
  private updateRemainingCountdown(nowMs: number): void {
    const expiresAtMs =
      this.taskPrincipalState()?.expiresAtMs ??
      this.recoveryPrincipalState()?.expiresAtMs ??
      this.joinPrincipalState()?.expiresAtMs ??
      null;

    if (expiresAtMs === null) {
      this.remainingSecondsState.set(null);
      this.stopExpiryTimer();
      return;
    }

    const deltaMs = expiresAtMs - nowMs;
    if (deltaMs <= 0) {
      this.expireCurrentPrincipal();
      return;
    }

    this.remainingSecondsState.set(Math.ceil(deltaMs / 1000));
  }

  /**
   * Invokes registered resource cleanup callbacks (such as revoking `blob:` object URLs).
   *
   * @returns {void}
   */
  private runCleanupCallbacks(): void {
    for (const cb of this.cleanupCallbacks) {
      try {
        cb();
      } catch {
        // Keep session reset resilient even if an individual UI cleanup callback throws.
      }
    }
  }

  /**
   * Persists `WorkerRecovery` state solely to tab-scoped `sessionStorage` (`Q1 = 1B`).
   *
   * @param {WorkerRecoverySnapshotV1} snapshot - Serializable `WorkerRecovery` payload.
   * @returns {void}
   */
  private persistRecoverySnapshot(snapshot: WorkerRecoverySnapshotV1): void {
    const storage = this.getSessionStorageSafely();
    if (!storage) {
      return;
    }
    try {
      storage.setItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota or restricted context failures; signal state remains authoritative for active tab.
    }
  }

  /**
   * Removes any `WorkerRecovery` entry from `sessionStorage`.
   *
   * @returns {void}
   */
  private removeRecoverySnapshot(): void {
    const storage = this.getSessionStorageSafely();
    if (!storage) {
      return;
    }
    try {
      storage.removeItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY);
    } catch {
      // Ignore storage access restrictions when cleaning up recovery key.
    }
  }

  /**
   * Safely accesses `window.sessionStorage` inside `try/catch` for restricted environments.
   *
   * @returns {Storage | null} Browser `sessionStorage` when accessible, otherwise `null`.
   */
  private getSessionStorageSafely(): Storage | null {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return window.sessionStorage;
      }
    } catch {
      return null;
    }
    return null;
  }
}
