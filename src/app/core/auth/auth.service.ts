import { computed, inject, Injectable, OnDestroy, signal, untracked } from '@angular/core';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, Subscription } from 'rxjs';
import { catchError, take, timeout } from 'rxjs/operators';
import { Api } from '@api/api';
import { authLogin } from '@api/fn/auth/auth-login';
import { authLogout } from '@api/fn/auth/auth-logout';
import { authRefreshToken } from '@api/fn/auth/auth-refresh-token';
import { AuthResponse as AuthResponseDto } from '@api/models/auth-response';
import { LoginRequest as LoginCommand } from '@api/models/login-request';
import { extractProblemDetails, parseRetryAfterHeader } from '@core/http/utils/http-error.util';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { EXPLICIT_LOGOUT_NAVIGATION } from '@core/routing/utils/logout-navigation.util';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import {
  IS_LOGOUT_REQUEST,
  LOGOUT_CREDENTIAL_SNAPSHOT,
  SKIP_REFRESH,
} from '@core/constants/http-context.constants';
import { HttpTimeoutError, withTimeout } from '@core/utils/async-timeout.util';
import {
  AttemptCancelledError,
  SessionDiscardedError,
  WaiterTimeoutError,
} from './utils/auth-errors.util';
import { generateAttemptId } from './utils/auth-id.util';
import { SessionState } from './models/auth.model';
import { REFRESH_COOKIE_NAME } from './constants/auth-storage.constants';
import { SharedStateSnapshot } from './models/token-storage.model';
import { AuthBroadcastMessage, TokenAnswerMessage } from './models/tab-sync.model';
import { TokenStorageService } from './token-storage.service';
import { TabSyncService } from './tab-sync.service';

@Injectable({
  providedIn: 'root',
})
export class AuthService implements OnDestroy {
  private readonly router = inject(Router);
  private readonly api = inject(Api);
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly tabSync = inject(TabSyncService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly languageService = inject(LanguageService, { optional: true });

  /**
   * Schedules a toast notification to display after i18n dictionary settlement, verifying session epoch validity.
   *
   * @param action - Callback that executes toast presentation via MessageService.
   * @param options - Optional epoch filtering constraints and logout flag.
   */
  private scheduleToast(
    action: () => void,
    options?: { originEpoch?: number; isLogout?: boolean },
  ): void {
    if (!this.messageService) {
      return;
    }
    const originEpoch = options?.originEpoch;
    const isLogout = options?.isLogout ?? false;

    /**
     * Executes the toast display action if the active session epoch has not been invalidated or superseded.
     */
    const executeIfValid = () => {
      if (!isLogout && originEpoch !== undefined) {
        if (
          this._currentEpoch !== originEpoch ||
          this.tokenStorage.getSharedEpoch() !== originEpoch
        ) {
          return;
        }
      }
      action();
    };

    if (!this.languageService) {
      executeIfValid();
      return;
    }
    this.languageService
      .waitForSettlement()
      .pipe(
        take(1),
        timeout({ first: 3000, with: () => of(null) }),
        catchError(() => of(null)),
      )
      .subscribe((settlement) => {
        if (!settlement || settlement.status === 'all-failed') {
          return;
        }
        executeIfValid();
      });
  }

  private readonly _sessionState = signal<SessionState>('checking');
  readonly sessionState = this._sessionState.asReadonly();

  private readonly _currentRole = signal<string | null>(null);
  readonly currentRole = this._currentRole.asReadonly();
  readonly role = this._currentRole.asReadonly();

  private readonly _expiresAt = signal<number | null>(null);
  readonly expiresAt = this._expiresAt.asReadonly();

  readonly mustChangePassword = this.tokenStorage.mustChangePassword;

  /**
   * Updates the temporary-password change requirement state for the active session.
   *
   * @param required - True when the user must change their temporary password first.
   */
  setMustChangePassword(required: boolean): void {
    this.tokenStorage.setMustChangePassword(required);
  }

  readonly isAuthenticated = computed(() => this._sessionState() === 'authenticated');
  readonly isChecking = computed(() => this._sessionState() === 'checking');
  readonly isAnonymous = computed(() => this._sessionState() === 'anonymous');

  private readonly _sessionEpoch = signal<number>(1);
  /**
   * Public readonly signal exposing the active session epoch counter for reactive consumers.
   */
  readonly sessionEpoch = this._sessionEpoch.asReadonly();

  /**
   * Internal accessor maintaining single-source backing signal compatibility.
   *
   * @returns {number} The current epoch value untracked.
   */
  private get _currentEpoch(): number {
    return untracked(this._sessionEpoch);
  }

  /**
   * Internal mutator updating the single-source backing signal.
   *
   * @param {number} val - The new epoch integer value.
   */
  private set _currentEpoch(val: number) {
    this._sessionEpoch.set(val);
  }

  /**
   * Retrieves the current local session epoch counter for this browser tab.
   * Untracked to preserve non-reactive reading semantics for legacy consumers.
   *
   * @returns {number} The current integer epoch number.
   */
  get currentEpoch(): number {
    return untracked(this._sessionEpoch);
  }

  private currentAttemptId: string | null = null;
  private attemptBaseline: {
    attemptId: string;
    epoch: number;
    tombstone: string | null;
    revokedEpoch: number | null;
  } | null = null;
  private refreshPromise: { epoch: number; promise: Promise<string> } | null = null;
  private proactiveRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly broadcastSub: Subscription;
  private readonly reconcileSub: Subscription;

  private isReconciling = false;
  private rerunRequested = false;
  private currentReconcilePromise: Promise<void> | null = null;
  private reconcileGeneration = 0;
  private readonly MAX_RECONCILE_DRAIN_ITERATIONS = 5;

  private readonly MAX_TOTAL_RECOVERY_ATTEMPTS = 1;
  private totalRecoveryAttempts = 0;
  private recoveryTimerId: ReturnType<typeof setTimeout> | null = null;

  private bootstrapGeneration = 0;

  /**
   * Event listener callback handling the browser 'online' event to trigger proactive token refresh if near expiry.
   */
  private readonly handleOnline = (): void => {
    if (this.isAuthenticated()) {
      const exp = this._expiresAt();
      if (exp && exp - Date.now() <= 60_000) {
        void this.refreshToken(null, true).catch(() => undefined);
      }
    }
  };

  constructor() {
    this._currentEpoch = this.tokenStorage.getSharedEpoch();

    this.tabSync.setLocalTokenProvider(() => {
      const token = this.tokenStorage.accessToken();
      const expiresAt = this._expiresAt();
      const role = this._currentRole();
      if (token && expiresAt && role) {
        return { accessToken: token, expiresAt, role, epoch: this._currentEpoch };
      }
      return null;
    });

    this.broadcastSub = this.tabSync.messages$.subscribe((msg: AuthBroadcastMessage) => {
      this.handleBroadcastMessage(msg);
    });

    this.reconcileSub = this.tabSync.reconcileSignal$.subscribe((triggerSource: string) => {
      void this.reconcileSharedState(triggerSource);
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }
    this.clearProactiveRefresh();
    this.cancelRecoveryTimer();
    this.broadcastSub.unsubscribe();
    this.reconcileSub.unsubscribe();
    this.cancelAllAttempts();
  }

  /**
   * Cancels and invalidates any currently tracked in-flight login attempts.
   */
  cancelAllAttempts(): void {
    this.currentAttemptId = null;
    this.attemptBaseline = null;
  }

  /**
   * Cancels any pending recovery timer scheduled during drain iteration overflow.
   */
  private cancelRecoveryTimer(): void {
    if (this.recoveryTimerId !== null) {
      if (typeof clearTimeout !== 'undefined') {
        clearTimeout(this.recoveryTimerId);
      }
      this.recoveryTimerId = null;
    }
  }

  /**
   * Clears in-memory credentials, roles, expiration timestamps, attempt baselines, and proactive refresh timers.
   */
  private clearSessionState(): void {
    this.currentAttemptId = null;
    this.attemptBaseline = null;
    this.tokenStorage.clearAccessToken();
    this._expiresAt.set(null);
    this._currentRole.set(null);
    this.cancelAllAttempts();
    this.clearProactiveRefresh();
  }

  /**
   * Captures a baseline snapshot of shared storage epoch, tombstone, and revoked state before an async auth attempt.
   *
   * @param attemptId - The unique attempt identifier.
   * @param epoch - The current session epoch at the start of the attempt.
   * @returns {{ attemptId: string; epoch: number; tombstone: string | null; revokedEpoch: number | null }} The baseline state snapshot.
   */
  private captureAttemptBaseline(
    attemptId: string,
    epoch: number,
  ): {
    attemptId: string;
    epoch: number;
    tombstone: string | null;
    revokedEpoch: number | null;
  } {
    try {
      return {
        attemptId,
        epoch,
        tombstone: this.tokenStorage.getTombstone(),
        revokedEpoch: this.tokenStorage.getRevokedEpoch(),
      };
    } catch {
      return {
        attemptId,
        epoch,
        tombstone: null,
        revokedEpoch: null,
      };
    }
  }

  /**
   * Safely reads the shared session epoch from storage without throwing on I/O errors.
   *
   * @returns {number | null} The shared epoch integer, or null if storage access threw.
   */
  private safeGetSharedEpoch(): number | null {
    return this.tokenStorage.safeGetSharedEpoch();
  }

  /**
   * Safely reads a shared state snapshot with fallback to this service's current epoch on I/O errors.
   *
   * @returns {SharedStateSnapshot} The captured snapshot or fallback I/O error snapshot.
   */
  private safeReadSnapshot(): SharedStateSnapshot {
    return this.tokenStorage.safeReadSnapshot(this._currentEpoch);
  }

  /**
   * Schedules a background timer to proactively refresh tokens approximately 60 seconds before expiration.
   *
   * @param expiresAtMs - The epoch millisecond timestamp when the access token expires.
   */
  private scheduleProactiveRefresh(expiresAtMs: number): void {
    this.clearProactiveRefresh();
    const leadTimeMs = 60_000;
    const skewMarginMs = 5_000;
    const now = Date.now();
    const delay = expiresAtMs - now - leadTimeMs;

    if (delay <= 0) {
      if (expiresAtMs - now > skewMarginMs) {
        if (this.isAuthenticated() && (typeof navigator === 'undefined' || navigator.onLine)) {
          void this.refreshToken(null, true).catch(() => undefined);
        }
      }
      return;
    }

    this.proactiveRefreshTimer = setTimeout(() => {
      if (this.isAuthenticated() && (typeof navigator === 'undefined' || navigator.onLine)) {
        void this.refreshToken(null, true).catch(() => undefined);
      }
    }, delay);
  }

  /**
   * Clears any active proactive refresh timer.
   */
  private clearProactiveRefresh(): void {
    if (this.proactiveRefreshTimer) {
      clearTimeout(this.proactiveRefreshTimer);
      this.proactiveRefreshTimer = null;
    }
  }

  /**
   * Reconciles local memory state with shared storage, handling multi-tab login, logout, and token rotation events.
   * Runs under shared state locks and drains queued rerun requests up to MAX_RECONCILE_DRAIN_ITERATIONS.
   *
   * @param triggerSource - Diagnostic string identifying the reason for triggering reconciliation.
   * @returns {Promise<void>} Promise resolving when reconciliation and any drained iterations complete.
   */
  async reconcileSharedState(triggerSource: string): Promise<void> {
    if (triggerSource !== 'DRAIN_LIMIT_RECOVERY') {
      this.cancelRecoveryTimer();
      this.totalRecoveryAttempts = 0;
    }

    if (this.isReconciling && this.currentReconcilePromise) {
      if (triggerSource !== 'PUBLIC_BOOTSTRAP' && triggerSource !== 'INTERNAL_RETRY') {
        this.rerunRequested = true;
      }
      return this.currentReconcilePromise;
    }

    this.isReconciling = true;
    this.rerunRequested = false;
    const activeGen = ++this.reconcileGeneration;

    this.currentReconcilePromise = (async () => {
      let iteration = 0;
      while (true) {
        iteration++;

        const snapshot = await this.readSharedStateSnapshotUnderLock();
        await this.processSharedStateSnapshot(snapshot);

        if (!this.rerunRequested) {
          break;
        }

        this.rerunRequested = false;

        if (iteration >= this.MAX_RECONCILE_DRAIN_ITERATIONS) {
          this.clearSessionState();
          this._sessionState.set('anonymous');

          if (this.totalRecoveryAttempts < this.MAX_TOTAL_RECOVERY_ATTEMPTS) {
            this.totalRecoveryAttempts++;
            if (typeof setTimeout !== 'undefined') {
              this.recoveryTimerId = setTimeout(() => {
                this.recoveryTimerId = null;
                void this.reconcileSharedState('DRAIN_LIMIT_RECOVERY');
              }, 100);
            }
          }
          break;
        }
      }
    })().finally(() => {
      if (this.reconcileGeneration === activeGen) {
        this.isReconciling = false;
        this.currentReconcilePromise = null;
      }
    });

    return this.currentReconcilePromise;
  }

  /**
   * Acquires the cross-tab shared state lock and captures a consistent shared storage snapshot.
   *
   * @returns {Promise<SharedStateSnapshot>} Promise resolving with the captured shared state snapshot.
   */
  private async readSharedStateSnapshotUnderLock(): Promise<SharedStateSnapshot> {
    try {
      return await this.tabSync.acquireSharedStateLock(async () => {
        return this.safeReadSnapshot();
      });
    } catch {
      return {
        epoch: this._currentEpoch,
        tokenVersion: null,
        tombstone: 'IO_ERROR',
        revokedEpoch: null,
        hasRawRtCookie: false,
        ioError: true,
        isPartiallyCommitted: false,
      };
    }
  }

  /**
   * Evaluates a shared state snapshot and transitions local session state (anonymous, checking, authenticated).
   *
   * @param snapshot - The point-in-time shared state snapshot read from storage.
   * @returns {Promise<void>} Promise resolving when snapshot processing completes.
   */
  private async processSharedStateSnapshot(snapshot: SharedStateSnapshot): Promise<void> {
    if (snapshot.epoch < this._currentEpoch) {
      return;
    }

    const currentDiskEpoch = this.safeGetSharedEpoch();
    if (currentDiskEpoch === null) {
      this.clearSessionState();
      this._sessionState.set('anonymous');
      this.rerunRequested = false;
      return;
    }
    if (snapshot.epoch < currentDiskEpoch) {
      this.rerunRequested = true;
      return;
    }

    if (snapshot.ioError || snapshot.isPartiallyCommitted) {
      this.clearSessionState();
      this._sessionState.set('anonymous');
      this.rerunRequested = false;
      return;
    }

    const isTerminatedOnDisk =
      snapshot.tombstone !== null ||
      (snapshot.revokedEpoch !== null && snapshot.revokedEpoch >= snapshot.epoch) ||
      !snapshot.hasRawRtCookie;

    if (isTerminatedOnDisk) {
      if (snapshot.epoch > this._currentEpoch) {
        this.clearSessionState();
        this._currentEpoch = snapshot.epoch;
        if (snapshot.revokedEpoch !== null && snapshot.revokedEpoch >= snapshot.epoch) {
          this.tokenStorage.setRevoked(true, snapshot.epoch);
        }
        this._sessionState.set('anonymous');
        this.rerunRequested = false;
        return;
      }

      let isGenuineInvalidation = false;

      if (this._sessionState() !== 'anonymous') {
        isGenuineInvalidation = true;
      } else if (snapshot.epoch !== this._currentEpoch) {
        isGenuineInvalidation = true;
      } else if (this.currentAttemptId !== null) {
        if (
          this.attemptBaseline !== null &&
          this.attemptBaseline.attemptId === this.currentAttemptId
        ) {
          const isNewTombstone =
            snapshot.tombstone !== null && snapshot.tombstone !== this.attemptBaseline.tombstone;
          const isNewRevoke =
            snapshot.revokedEpoch !== null &&
            snapshot.revokedEpoch >= snapshot.epoch &&
            snapshot.revokedEpoch !== this.attemptBaseline.revokedEpoch;
          const isEpochChange = snapshot.epoch !== this.attemptBaseline.epoch;

          if (isNewTombstone || isNewRevoke || isEpochChange) {
            isGenuineInvalidation = true;
          }
        } else {
          if (
            snapshot.tombstone !== null ||
            (snapshot.revokedEpoch !== null && snapshot.revokedEpoch >= snapshot.epoch)
          ) {
            isGenuineInvalidation = true;
          }
        }
      }

      if (isGenuineInvalidation) {
        this.clearSessionState();
      } else {
        this.tokenStorage.clearAccessToken();
        this._expiresAt.set(null);
        this._currentRole.set(null);
        this.clearProactiveRefresh();
      }

      if (snapshot.revokedEpoch !== null && snapshot.revokedEpoch >= snapshot.epoch) {
        this.tokenStorage.setRevoked(true, snapshot.epoch);
      }
      this._sessionState.set('anonymous');
      this.rerunRequested = false;
      return;
    }

    if (snapshot.epoch > this._currentEpoch) {
      if (this.tokenStorage.isRevoked()) {
        const pillEpoch = this.tokenStorage.getRevokedAtEpoch();
        if (pillEpoch === null || pillEpoch >= snapshot.epoch) {
          this.clearSessionState();
          this._sessionState.set('anonymous');
          this.rerunRequested = false;
          return;
        }
      }

      if (!this.isTransitionEligible(snapshot)) {
        this.clearSessionState();
        this._sessionState.set('anonymous');
        this.rerunRequested = false;
        return;
      }

      this.clearSessionState();
      this._currentEpoch = snapshot.epoch;
      this.tokenStorage.setRevoked(false);
      await this.executeBootstrap(snapshot.epoch);
      return;
    }

    if (snapshot.epoch === this._currentEpoch) {
      if (this.tokenStorage.isRevoked()) {
        const pillEpoch = this.tokenStorage.getRevokedAtEpoch();

        if (pillEpoch !== null && pillEpoch < snapshot.epoch) {
          const isDiskCleanForEpoch =
            snapshot.hasRawRtCookie &&
            snapshot.tombstone === null &&
            (snapshot.revokedEpoch === null || snapshot.revokedEpoch < snapshot.epoch) &&
            !snapshot.ioError &&
            !snapshot.isPartiallyCommitted;

          if (isDiskCleanForEpoch) {
            this.tokenStorage.setRevoked(false);
          } else {
            this.clearSessionState();
            this._sessionState.set('anonymous');
            this.rerunRequested = false;
            return;
          }
        } else {
          this.clearSessionState();
          this._sessionState.set('anonymous');
          this.rerunRequested = false;
          return;
        }
      }

      const hasValidMemoryToken = this.tokenStorage.accessToken() !== null;
      if (this._sessionState() === 'authenticated' && hasValidMemoryToken) {
        const completionOutcome = this.evaluatePostAwaitCompletion(this._currentEpoch);
        switch (completionOutcome) {
          case 'VALID':
            return;
          case 'SUPERSEDED_MEMORY':
          case 'SUPERSEDED_DISK':
            this.rerunRequested = true;
            return;
          case 'TERMINATED':
          case 'IO_ERROR':
            this.clearSessionState();
            this._sessionState.set('anonymous');
            this.rerunRequested = false;
            return;
        }
      }

      await this.executeBootstrap(snapshot.epoch);
      return;
    }
  }

  /**
   * Determines whether a higher-epoch shared state snapshot represents an eligible clean transition.
   *
   * @param snapshot - The shared state snapshot to evaluate.
   * @returns {boolean} True if the snapshot is eligible for transition and bootstrap, otherwise false.
   */
  private isTransitionEligible(snapshot: SharedStateSnapshot): boolean {
    const currentDiskEpoch = this.safeGetSharedEpoch();
    return (
      currentDiskEpoch !== null &&
      snapshot.epoch > this._currentEpoch &&
      snapshot.epoch === currentDiskEpoch &&
      !snapshot.ioError &&
      !snapshot.isPartiallyCommitted &&
      snapshot.hasRawRtCookie &&
      snapshot.tombstone === null &&
      (snapshot.revokedEpoch === null || snapshot.revokedEpoch < snapshot.epoch)
    );
  }

  /**
   * Evaluates post-await session state integrity across memory and disk to detect superseding or revocation.
   *
   * @param targetEpoch - The expected target session epoch.
   * @param expectedGeneration - Optional expected bootstrap generation counter.
   * @returns {'VALID' | 'SUPERSEDED_MEMORY' | 'SUPERSEDED_DISK' | 'TERMINATED' | 'IO_ERROR'} The evaluation verdict.
   */
  private evaluatePostAwaitCompletion(
    targetEpoch: number,
    expectedGeneration?: number,
  ): 'VALID' | 'SUPERSEDED_MEMORY' | 'SUPERSEDED_DISK' | 'TERMINATED' | 'IO_ERROR' {
    if (
      targetEpoch !== this._currentEpoch ||
      (expectedGeneration !== undefined && this.bootstrapGeneration !== expectedGeneration)
    ) {
      return 'SUPERSEDED_MEMORY';
    }

    let currentSharedEpoch: number | null;
    let hasTombstone: boolean;
    let revokedEpoch: number | null;
    let isLocalRevoked: boolean;

    try {
      currentSharedEpoch = this.tokenStorage.getSharedEpoch();
      hasTombstone = this.tokenStorage.hasTombstone();
      revokedEpoch = this.tokenStorage.getRevokedEpoch();
      isLocalRevoked = this.tokenStorage.isRevoked();
    } catch {
      return 'IO_ERROR';
    }

    if (currentSharedEpoch === null) {
      return 'IO_ERROR';
    }

    if (currentSharedEpoch > targetEpoch) {
      return 'SUPERSEDED_DISK';
    }

    if (currentSharedEpoch < targetEpoch) {
      return 'IO_ERROR';
    }

    if (hasTombstone || (revokedEpoch !== null && revokedEpoch >= targetEpoch) || isLocalRevoked) {
      return 'TERMINATED';
    }

    return 'VALID';
  }

  /**
   * Convenience check verifying if post-await session state evaluates strictly to 'VALID'.
   *
   * @param targetEpoch - The expected target session epoch.
   * @param expectedGeneration - Optional expected bootstrap generation counter.
   * @returns {boolean} True if the post-await state is VALID, otherwise false.
   */
  private isPostAwaitStateValid(targetEpoch: number, expectedGeneration?: number): boolean {
    return this.evaluatePostAwaitCompletion(targetEpoch, expectedGeneration) === 'VALID';
  }

  /**
   * Initiates session bootstrap by triggering shared state reconciliation from public application startup.
   *
   * @returns {Promise<void>} Promise resolving when initial bootstrap reconciliation finishes.
   */
  async bootstrap(): Promise<void> {
    return await this.reconcileSharedState('PUBLIC_BOOTSTRAP');
  }

  /**
   * Internal bootstrap execution: queries peer tabs for valid tokens or initiates single-flight refresh.
   *
   * @param startEpoch - The target session epoch under which bootstrap was initiated.
   * @returns {Promise<void>} Promise resolving when bootstrap execution completes.
   */
  private async executeBootstrap(startEpoch: number): Promise<void> {
    this._currentEpoch = startEpoch;
    const activeBootstrapGen = ++this.bootstrapGeneration;

    const snapshot = this.safeReadSnapshot();

    if (snapshot.ioError) {
      if (startEpoch === this._currentEpoch) {
        this.clearSessionState();
        this._sessionState.set('anonymous');
        this.rerunRequested = false;
      }
      return;
    }

    if (snapshot.tombstone !== null || !snapshot.hasRawRtCookie || snapshot.tokenVersion === null) {
      const currentEpochOnDisk = this.safeGetSharedEpoch();
      if (currentEpochOnDisk !== null && currentEpochOnDisk !== startEpoch) {
        this.rerunRequested = true;
        return;
      }
      if (startEpoch === this._currentEpoch) {
        this.clearSessionState();
        this._sessionState.set('anonymous');
        this.rerunRequested = false;
      }
      return;
    }

    this._sessionState.set('checking');

    let queryAnswer: TokenAnswerMessage | null;
    try {
      queryAnswer = await this.tabSync.requestTokenAnswer(
        {
          queryId: generateAttemptId(),
          epoch: startEpoch,
          tokenVersion: snapshot.tokenVersion,
          originSessionEpoch: startEpoch,
        },
        300,
      );
    } catch {
      if (this._currentEpoch !== startEpoch || activeBootstrapGen !== this.bootstrapGeneration) {
        if (this._sessionState() === 'checking') {
          this.rerunRequested = true;
        }
        return;
      }

      this.clearSessionState();
      this._sessionState.set('anonymous');

      const currentDiskEpoch = this.safeGetSharedEpoch();
      if (currentDiskEpoch === null || currentDiskEpoch <= startEpoch) {
        this.rerunRequested = false;
      }
      return;
    }

    if (this._currentEpoch !== startEpoch || activeBootstrapGen !== this.bootstrapGeneration) {
      if (this._sessionState() === 'checking') {
        this.rerunRequested = true;
        return;
      }
      if (this._sessionState() === 'authenticated') {
        return;
      }
      return;
    }

    const latestSharedEpoch = this.safeGetSharedEpoch();
    if (latestSharedEpoch === null) {
      this.clearSessionState();
      this._sessionState.set('anonymous');
      this.rerunRequested = false;
      return;
    }

    if (startEpoch !== latestSharedEpoch) {
      this.rerunRequested = true;
      return;
    }

    if (queryAnswer) {
      const outcome = this.evaluatePostAwaitCompletion(startEpoch, activeBootstrapGen);
      switch (outcome) {
        case 'VALID':
          this.tokenStorage.setAccessToken(queryAnswer.accessToken);
          this._expiresAt.set(queryAnswer.expiresAt);
          this._currentRole.set(queryAnswer.role);
          this._sessionState.set('authenticated');
          this.scheduleProactiveRefresh(queryAnswer.expiresAt);
          return;

        case 'SUPERSEDED_MEMORY':
          if (this._sessionState() === 'checking') {
            this.rerunRequested = true;
          }
          return;

        case 'SUPERSEDED_DISK':
          this.rerunRequested = true;
          return;

        case 'TERMINATED':
          this.clearSessionState();
          this._sessionState.set('anonymous');
          this.tokenStorage.setRevoked(true, startEpoch);
          this.rerunRequested = false;
          return;

        case 'IO_ERROR':
          this.clearSessionState();
          this._sessionState.set('anonymous');
          this.rerunRequested = false;
          return;
      }
    }

    try {
      await this.refreshToken();
    } catch (err: unknown) {
      const outcome = this.evaluatePostAwaitCompletion(startEpoch, activeBootstrapGen);
      if (outcome === 'SUPERSEDED_MEMORY') {
        if (this._sessionState() === 'checking') {
          this.rerunRequested = true;
        }
        return;
      }

      if (outcome === 'SUPERSEDED_DISK') {
        this.rerunRequested = true;
        return;
      }

      if (err instanceof WaiterTimeoutError) {
        this.scheduleToast(
          () => {
            this.messageService?.add({
              severity: 'warn',
              summary: this.translate?.instant('Synchronization Timeout') ?? '',
              detail:
                this.translate?.instant(
                  'Multi-tab session synchronization timed out. Please retry manually or sign in again.',
                ) ?? '',
            });
          },
          { originEpoch: startEpoch },
        );
      }

      this.clearSessionState();
      this._sessionState.set('anonymous');
      this.rerunRequested = false;
      this.navigateToLoginUnlessWorkerPortal();
      return;
    }

    const outcome = this.evaluatePostAwaitCompletion(startEpoch, activeBootstrapGen);
    switch (outcome) {
      case 'VALID':
        return;

      case 'SUPERSEDED_MEMORY':
        if (this._sessionState() === 'checking') {
          this.rerunRequested = true;
        }
        return;

      case 'SUPERSEDED_DISK':
        this.rerunRequested = true;
        return;

      case 'TERMINATED':
      case 'IO_ERROR':
        this.clearSessionState();
        this._sessionState.set('anonymous');
        this.rerunRequested = false;
        return;
    }
  }

  /**
   * Performs user authentication via API, validates baseline epoch guards, and commits new credentials to storage.
   *
   * @param command - The login credentials payload containing an identifier (username or email) and an unchanged password.
   * @returns {Promise<AuthResponseDto>} Promise resolving with the authentication response DTO.
   */
  async login(command: LoginCommand): Promise<AuthResponseDto> {
    const attemptId = generateAttemptId();
    const diskEpoch = this.tokenStorage.getSharedEpoch();
    if (this._sessionState() === 'anonymous' && diskEpoch > this._currentEpoch) {
      this._currentEpoch = diskEpoch;
    }
    const attemptEpoch = this._currentEpoch;
    this.currentAttemptId = attemptId;
    this.attemptBaseline = this.captureAttemptBaseline(attemptId, attemptEpoch);

    try {
      const dto = await withTimeout(this.api.invoke(authLogin, { body: command }), 15000);

      if (this.currentAttemptId !== attemptId) {
        throw new AttemptCancelledError();
      }

      await this.tabSync.acquireSharedStateLock(() => {
        const success = this.tokenStorage.recoverSessionOnLogin({
          attemptId,
          attemptEpoch,
          validateAttempt: () =>
            this.currentAttemptId === attemptId && this._currentEpoch === attemptEpoch,
          refreshToken: dto.refreshToken,
          newAccessToken: dto.accessToken,
          role: dto.role,
        });
        if (!success) {
          throw new SessionDiscardedError('Failed to verify cookie on login');
        }
      });

      const newEpoch = this.tokenStorage.getSharedEpoch();
      this._currentEpoch = newEpoch;
      const expMs = new Date(dto.expiresAt).getTime();
      this._expiresAt.set(expMs);
      this._currentRole.set(dto.role);
      this.tokenStorage.setMustChangePassword(Boolean(dto.mustChangePassword));
      this._sessionState.set('authenticated');
      this.scheduleProactiveRefresh(expMs);

      this.tabSync.broadcast({
        type: 'LOGIN_SUCCESS',
        epoch: newEpoch,
      });

      return dto;
    } finally {
      if (this.currentAttemptId === attemptId) {
        this.currentAttemptId = null;
        this.attemptBaseline = null;
      }
    }
  }

  /**
   * Initiates single-flight token refresh, deduping concurrent calls within the same session epoch.
   *
   * @param failedAccessToken - Optional previous access token that failed with 401, for deduplication.
   * @param force - Whether to force token refresh even if memory token appears unexpired.
   * @returns {Promise<string>} Promise resolving with the newly issued access token string.
   */
  async refreshToken(failedAccessToken?: string | null, force = false): Promise<string> {
    const currentSharedEpoch = this.tokenStorage.getSharedEpoch();
    if (this.refreshPromise && this.refreshPromise.epoch === currentSharedEpoch) {
      return await this.refreshPromise.promise;
    }

    const currentEpoch = currentSharedEpoch;
    const promise = this.executeRefresh(failedAccessToken, force).finally(() => {
      if (this.refreshPromise?.promise === promise) {
        this.refreshPromise = null;
      }
    });

    this.refreshPromise = { epoch: currentEpoch, promise };
    return await promise;
  }

  /**
   * Coordinates single-flight refresh under Web Locks, handles crash recovery, token rotation, and broadcasts.
   *
   * @param failedAccessToken - Optional access token that triggered the refresh call.
   * @param force - Whether to bypass local cache checks.
   * @returns {Promise<string>} Promise resolving with the fresh access token string.
   */
  private async executeRefresh(failedAccessToken?: string | null, force = false): Promise<string> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new SessionDiscardedError('Browser is offline, refresh postponed');
    }

    if (this.tokenStorage.isRevoked() || this.tokenStorage.hasTombstone()) {
      throw new SessionDiscardedError('Session is revoked or has tombstone');
    }

    return await this.tabSync.acquireRefreshFlightLock(async () => {
      if (this.tokenStorage.hasTombstone() || this.tokenStorage.isRevoked()) {
        throw new SessionDiscardedError('Session is revoked');
      }

      const currentVersion = this.tokenStorage.getTokenVersion();
      const recovery = await this.tabSync.recoverFromCrash(currentVersion);
      if (recovery.status === 'FAIL_CLOSED') {
        this._sessionState.set('anonymous');
        this.navigateToLoginUnlessWorkerPortal();
        throw new SessionDiscardedError('Crash recovery triggered fail-closed');
      }

      const existingToken = this.tokenStorage.accessToken();
      const existingExpiresAt = this._expiresAt();
      if (
        !force &&
        existingToken &&
        (!failedAccessToken || existingToken !== failedAccessToken) &&
        existingExpiresAt &&
        existingExpiresAt > Date.now() + 5000
      ) {
        return existingToken;
      }

      if (recovery.status === 'ROTATED_CLEANED') {
        const queryAnswer = await this.tabSync.requestTokenAnswer(
          {
            queryId: generateAttemptId(),
            epoch: this._currentEpoch,
            tokenVersion: currentVersion ?? 1,
            originSessionEpoch: this._currentEpoch,
          },
          300,
        );

        if (queryAnswer) {
          this.tokenStorage.setAccessToken(queryAnswer.accessToken);
          this._expiresAt.set(queryAnswer.expiresAt);
          this._currentRole.set(queryAnswer.role);
          this._sessionState.set('authenticated');
          this.scheduleProactiveRefresh(queryAnswer.expiresAt);
          return queryAnswer.accessToken;
        }
      }

      let cookieVal: string | null = null;
      let reqEpoch = 1;
      let reqVersion = 1;

      await this.tabSync.acquireSharedStateLock(() => {
        reqEpoch = this.tokenStorage.getSharedEpoch();
        const ver = this.tokenStorage.getTokenVersion();
        if (ver === null) {
          throw new SessionDiscardedError('Missing token version');
        }
        reqVersion = ver;
        cookieVal = this.tokenStorage.getRefreshToken();
        if (!cookieVal) {
          throw new SessionDiscardedError('No refresh token available');
        }
        this.tabSync.writeInflightMarker(reqVersion, reqEpoch);
      });

      if (!cookieVal) {
        throw new SessionDiscardedError('No refresh token found');
      }

      let dto: AuthResponseDto;
      try {
        dto = await withTimeout(
          this.api.invoke(authRefreshToken, { body: { refreshToken: cookieVal } }),
          15000,
        );
      } catch (error: unknown) {
        const recoveredToken = await this.handleRefreshError(error, reqEpoch);
        if (recoveredToken) {
          return recoveredToken;
        }
        throw error;
      }

      let expMs = 0;
      let newVersion = reqVersion + 1;
      let shouldBootstrap = false;
      let abortReason: string | null = null;

      await this.tabSync.acquireSharedStateLock(() => {
        const tombstone = this.tokenStorage.getTombstone();
        const revokedEpoch = this.tokenStorage.getRevokedEpoch();
        const sharedEpoch = this.tokenStorage.getSharedEpoch();

        const hasInvalidation =
          tombstone !== null ||
          (revokedEpoch !== null && revokedEpoch >= reqEpoch) ||
          this.tokenStorage.isRevoked();

        if (hasInvalidation || sharedEpoch !== reqEpoch) {
          this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
          if (!hasInvalidation && this._currentEpoch === reqEpoch) {
            this.tokenStorage.clearAccessToken();
            this._expiresAt.set(null);
            this._currentRole.set(null);
            this.cancelAllAttempts();
            this.clearProactiveRefresh();
            this._sessionState.set('checking');
            shouldBootstrap = true;
          }
          abortReason = 'Aborted commit due to invalidation intent or changed epoch';
          return;
        }

        const committed = this.tokenStorage.commitRefreshTokenRotation(dto.refreshToken);
        if (!committed) {
          this._sessionState.set('anonymous');
          this.tabSync.broadcast({
            type: 'SESSION_TERMINATED',
            reason: 'COOKIE_VERIFY_FAILED',
            epoch: reqEpoch,
          });
          this.navigateToLoginUnlessWorkerPortal();
          abortReason = 'Cookie commit verification failed';
          return;
        }

        newVersion = this.tokenStorage.getTokenVersion() ?? reqVersion + 1;
        expMs = new Date(dto.expiresAt).getTime();
        this.tokenStorage.setAccessToken(dto.accessToken);
        this._expiresAt.set(expMs);
        this._currentRole.set(dto.role);
        this.tokenStorage.setMustChangePassword(Boolean(dto.mustChangePassword));
        this._sessionState.set('authenticated');
        this.scheduleProactiveRefresh(expMs);
      });

      if (abortReason) {
        if (shouldBootstrap) {
          void this.bootstrap();
        }
        throw new SessionDiscardedError(abortReason);
      }

      this.tabSync.broadcast({
        type: 'REFRESH_SUCCESS',
        accessToken: dto.accessToken,
        expiresAt: expMs,
        role: dto.role,
        epoch: reqEpoch,
        tokenVersion: newVersion,
      });

      return dto.accessToken;
    });
  }

  /**
   * Validates whether a REFRESH_SUCCESS broadcast message aligns with active storage state and epoch.
   *
   * @param msg - The typed REFRESH_SUCCESS broadcast message payload.
   * @param expectedEpoch - The expected session epoch (defaults to currentEpoch).
   * @returns {boolean} True if the message represents valid credentials for the current epoch, otherwise false.
   */
  private isRefreshSuccessValid(
    msg: Extract<AuthBroadcastMessage, { type: 'REFRESH_SUCCESS' }>,
    expectedEpoch: number = this._currentEpoch,
  ): boolean {
    const sharedEpoch = this.tokenStorage.getSharedEpoch();
    const tombstone = this.tokenStorage.getTombstone();
    const revokedEpoch = this.tokenStorage.getRevokedEpoch();
    const currentVersion = this.tokenStorage.getTokenVersion();

    return (
      msg.epoch === expectedEpoch &&
      msg.epoch === this._currentEpoch &&
      msg.epoch === sharedEpoch &&
      tombstone === null &&
      (revokedEpoch === null || revokedEpoch < msg.epoch) &&
      !this.tokenStorage.isRevoked() &&
      msg.expiresAt > Date.now() + 5000 &&
      (currentVersion === null || msg.tokenVersion >= currentVersion)
    );
  }

  /**
   * Awaits a REFRESH_SUCCESS broadcast message from another tab when encountering ConcurrencyConflict (409).
   *
   * @param reqEpoch - The session epoch at the time of the refresh request.
   * @param timeoutMs - Maximum wait time in milliseconds before timing out (defaults to 5000ms).
   * @returns {Promise<string | null>} Promise resolving with the winning access token or null on timeout.
   */
  private waitForWinningRefresh(reqEpoch: number, timeoutMs = 5000): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const sub = this.tabSync.messages$.subscribe((msg) => {
        if (msg.type === 'REFRESH_SUCCESS') {
          if (this.isRefreshSuccessValid(msg, reqEpoch)) {
            if (timer) {
              clearTimeout(timer);
            }
            sub.unsubscribe();
            resolve(msg.accessToken);
          }
        }
      });
      timer = setTimeout(() => {
        sub.unsubscribe();
        resolve(null);
      }, timeoutMs);
    });
  }

  /**
   * Handles HTTP error responses from the refresh token endpoint, managing 401, 403, 409, 429, and network failures.
   *
   * @param error - The error caught during the refresh HTTP request.
   * @param reqEpoch - The session epoch under which the refresh request was dispatched.
   * @returns {Promise<string | null>} Promise resolving with a recovered token if concurrency conflict resolved, or null.
   */
  private async handleRefreshError(error: unknown, reqEpoch: number): Promise<string | null> {
    const problem = extractProblemDetails(error);
    const status = error instanceof HttpErrorResponse ? error.status : (problem?.status ?? null);
    const errorCode = problem?.errorCode;

    if (status === 401 && errorCode === 'Auth.RefreshTokenReused') {
      await this.tabSync.acquireSharedStateLock(() => {
        const currentSharedEpoch = this.tokenStorage.getSharedEpoch();
        if (reqEpoch === currentSharedEpoch) {
          this.tokenStorage.setRevoked(true, reqEpoch);
          this.tokenStorage.setTombstone('TOKEN_REUSED');
          this.tokenStorage.deleteCookie(REFRESH_COOKIE_NAME);
          this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
          const newEpoch = currentSharedEpoch + 1;
          this.tokenStorage.setSharedEpoch(newEpoch);
          this._currentEpoch = newEpoch;
          this.tokenStorage.clearAccessToken();
          this._currentRole.set(null);
          this._expiresAt.set(null);
          this.cancelAllAttempts();
          this.clearProactiveRefresh();
          this._sessionState.set('anonymous');
          this.tabSync.broadcast({
            type: 'SESSION_TERMINATED',
            reason: 'Auth.RefreshTokenReused',
            epoch: newEpoch,
          });
          this.scheduleToast(
            () => {
              this.messageService?.add({
                severity: 'error',
                summary: this.translate?.instant('Security Warning') ?? '',
                detail:
                  this.translate?.instant(
                    'Insecure session detected or refresh token reused. You have been signed out.',
                  ) ?? '',
                sticky: true,
              });
            },
            { originEpoch: newEpoch },
          );
          this.navigateToLoginUnlessWorkerPortal();
        }
      });
      return null;
    }

    if (status === 409 && errorCode === 'Common.ConcurrencyConflict') {
      const winningToken = await this.waitForWinningRefresh(reqEpoch, 5000);
      if (winningToken) {
        await this.tabSync.acquireSharedStateLock(() => {
          this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
        });
        return winningToken;
      }
      let shouldBootstrap = false;
      await this.tabSync.acquireSharedStateLock(() => {
        const latestEpoch = this.tokenStorage.getSharedEpoch();
        if (reqEpoch === latestEpoch && reqEpoch === this._currentEpoch) {
          this.tokenStorage.setRevoked(true, reqEpoch);
          this.tokenStorage.setTombstone('CONCURRENCY_TIMEOUT');
          this.tokenStorage.deleteCookie(REFRESH_COOKIE_NAME);
          this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
          this.tokenStorage.clearAccessToken();
          this._currentRole.set(null);
          this._expiresAt.set(null);
          this.cancelAllAttempts();
          this.clearProactiveRefresh();
          this._sessionState.set('anonymous');
          this.navigateToLoginUnlessWorkerPortal();
        } else if (this._currentEpoch === reqEpoch) {
          this.tokenStorage.clearAccessToken();
          this._expiresAt.set(null);
          this._currentRole.set(null);
          this.cancelAllAttempts();
          this.clearProactiveRefresh();
          this._sessionState.set('checking');
          shouldBootstrap = true;
        }
      });
      if (shouldBootstrap) {
        void this.bootstrap();
      }
      return null;
    }

    if (status === 429) {
      await this.tabSync.acquireSharedStateLock(() => {
        this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
      });
      const retryAfter =
        error instanceof HttpErrorResponse
          ? parseRetryAfterHeader(error.headers.get('Retry-After'))
          : null;
      this.scheduleToast(
        () => {
          const detail =
            retryAfter !== null
              ? (this.translate?.instant('Please try again in {{seconds}} seconds.', {
                  seconds: retryAfter,
                }) ?? '')
              : (this.translate?.instant(
                  'System is busy due to too many requests. Please try again later.',
                ) ?? '');
          this.messageService?.add({
            severity: 'warn',
            summary: this.translate?.instant('Too Many Requests') ?? '',
            detail,
          });
        },
        { originEpoch: reqEpoch },
      );
      return null;
    }

    if (status === 401) {
      let shouldBootstrap = false;
      let shouldShowExpiredToast = false;
      let traceId: string | null = null;
      await this.tabSync.acquireSharedStateLock(() => {
        const currentSharedEpoch = this.tokenStorage.getSharedEpoch();
        if (reqEpoch === currentSharedEpoch && reqEpoch === this._currentEpoch) {
          this.tokenStorage.setRevoked(true, reqEpoch);
          this.tokenStorage.setTombstone('REFRESH_FAILED');
          this.tokenStorage.deleteCookie(REFRESH_COOKIE_NAME);
          this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
          this.tokenStorage.clearAccessToken();
          this._currentRole.set(null);
          this._expiresAt.set(null);
          this.cancelAllAttempts();
          this.clearProactiveRefresh();
          this._sessionState.set('anonymous');
          this.navigateToLoginUnlessWorkerPortal();
          if (errorCode === 'Auth.InvalidRefreshToken') {
            shouldShowExpiredToast = true;
            traceId = problem?.traceId ?? null;
          }
        } else if (this._currentEpoch === reqEpoch) {
          this.tokenStorage.clearAccessToken();
          this._expiresAt.set(null);
          this._currentRole.set(null);
          this.cancelAllAttempts();
          this.clearProactiveRefresh();
          this._sessionState.set('checking');
          shouldBootstrap = true;
        }
      });
      if (shouldShowExpiredToast) {
        this.scheduleToast(
          () => {
            let detail =
              this.translate?.instant('Your session has expired. Please sign in again.') ?? '';
            if (traceId) {
              const suffix = this.translate?.instant(' (Trace ID: {{traceId}})', { traceId });
              if (suffix) {
                detail += suffix;
              }
            }
            this.messageService?.add({
              severity: 'warn',
              summary: this.translate?.instant('Session Expired') ?? '',
              detail,
            });
          },
          { originEpoch: reqEpoch },
        );
      }
      if (shouldBootstrap) {
        void this.bootstrap();
      }
      return null;
    }

    if (status === 403) {
      let shouldBootstrap = false;
      let shouldShowLockedToast = false;
      let traceId: string | null = null;
      await this.tabSync.acquireSharedStateLock(() => {
        const currentSharedEpoch = this.tokenStorage.getSharedEpoch();
        if (reqEpoch === currentSharedEpoch && reqEpoch === this._currentEpoch) {
          this.tokenStorage.setRevoked(true, reqEpoch);
          this.tokenStorage.setTombstone('REFRESH_FAILED');
          this.tokenStorage.deleteCookie(REFRESH_COOKIE_NAME);
          this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
          this.tokenStorage.clearAccessToken();
          this._currentRole.set(null);
          this._expiresAt.set(null);
          this.cancelAllAttempts();
          this.clearProactiveRefresh();
          this._sessionState.set('anonymous');
          this.navigateToLoginUnlessWorkerPortal();
          if (errorCode === 'User.AccountLocked') {
            shouldShowLockedToast = true;
            traceId = problem?.traceId ?? null;
          }
        } else if (this._currentEpoch === reqEpoch) {
          this.tokenStorage.clearAccessToken();
          this._expiresAt.set(null);
          this._currentRole.set(null);
          this.cancelAllAttempts();
          this.clearProactiveRefresh();
          this._sessionState.set('checking');
          shouldBootstrap = true;
        }
      });
      if (shouldShowLockedToast) {
        this.scheduleToast(
          () => {
            const summary = this.translate?.instant('Account Locked') ?? '';
            let detail =
              this.translate?.instant(
                'Your account has been locked. Please contact administrator.',
              ) ?? '';
            if (traceId) {
              const suffix = this.translate?.instant(' (Trace ID: {{traceId}})', { traceId });
              if (suffix) {
                detail += suffix;
              }
            }
            this.messageService?.add({
              severity: 'error',
              summary,
              detail,
            });
          },
          { originEpoch: reqEpoch },
        );
      }
      if (shouldBootstrap) {
        void this.bootstrap();
      }
      return null;
    }

    let shouldBootstrap = false;
    await this.tabSync.acquireSharedStateLock(() => {
      const currentSharedEpoch = this.tokenStorage.getSharedEpoch();
      if (reqEpoch === currentSharedEpoch && reqEpoch === this._currentEpoch) {
        this.tokenStorage.setRevoked(true, reqEpoch);
        this.tokenStorage.setTombstone('NETWORK_FAILED');
        this.tokenStorage.deleteCookie(REFRESH_COOKIE_NAME);
        this.tabSync.clearInflightMarkerIfOwned(reqEpoch);
        this.tokenStorage.clearAccessToken();
        this._currentRole.set(null);
        this._expiresAt.set(null);
        this.cancelAllAttempts();
        this.clearProactiveRefresh();
        this._sessionState.set('anonymous');
        this.navigateToLoginUnlessWorkerPortal();
      } else if (this._currentEpoch === reqEpoch) {
        this.tokenStorage.clearAccessToken();
        this._expiresAt.set(null);
        this._currentRole.set(null);
        this.cancelAllAttempts();
        this.clearProactiveRefresh();
        this._sessionState.set('checking');
        shouldBootstrap = true;
      }
    });
    if (shouldBootstrap) {
      void this.bootstrap();
    }
    return null;
  }

  /**
   * Initiates user logout: invalidates local state, sets tombstone on disk, broadcasts intent, and calls backend API.
   *
   * @param explicitTargetEpoch - Optional target epoch to logout, preventing stale logout races.
   * @returns {Promise<void>} Promise resolving when local and remote logout actions conclude.
   */
  async logout(explicitTargetEpoch?: number): Promise<void> {
    const targetSessionEpoch = explicitTargetEpoch ?? this._currentEpoch;
    if (
      explicitTargetEpoch !== undefined &&
      (explicitTargetEpoch !== this._currentEpoch ||
        explicitTargetEpoch !== this.tokenStorage.getSharedEpoch())
    ) {
      return;
    }
    const snapshotAccessToken = this.tokenStorage.accessToken();

    this.cancelAllAttempts();
    this.clearProactiveRefresh();
    this.tokenStorage.clearAccessToken();
    this._currentRole.set(null);
    this._expiresAt.set(null);
    this._sessionState.set('anonymous');
    this.navigateToLoginUnlessWorkerPortal(explicitTargetEpoch === undefined);

    let snapshotRefreshToken: string | null = null;
    let proceedToHttp = false;

    await this.tabSync.acquireSharedStateLock(() => {
      const latestSharedEpoch = this.tokenStorage.getSharedEpoch();
      if (latestSharedEpoch !== targetSessionEpoch) {
        return;
      }

      const cookieVal = this.tokenStorage.readCookie(REFRESH_COOKIE_NAME);

      if (!snapshotAccessToken || !cookieVal) {
        return;
      }

      snapshotRefreshToken = cookieVal;
      proceedToHttp = true;

      this.tokenStorage.setTombstone('LOGOUT');
      this.tokenStorage.setRevokedEpoch(targetSessionEpoch);
      this.tokenStorage.deleteCookie(REFRESH_COOKIE_NAME);
      this.tabSync.clearInflightMarkerIfOwned(targetSessionEpoch);
      this.tabSync.broadcast({
        type: 'LOGOUT_INTENT',
        targetEpoch: targetSessionEpoch,
      });
    });

    if (!proceedToHttp || !snapshotRefreshToken || !snapshotAccessToken) {
      return;
    }

    let finalNewEpoch = targetSessionEpoch + 1;
    let finalizeCommitted = false;

    await this.tabSync.acquireSharedStateLock(() => {
      const latestSharedEpoch = this.tokenStorage.getSharedEpoch();
      if (latestSharedEpoch !== targetSessionEpoch) {
        finalNewEpoch = latestSharedEpoch;
        return;
      }

      finalNewEpoch = latestSharedEpoch + 1;
      this.tokenStorage.setSharedEpoch(finalNewEpoch);
      this.tokenStorage.setTombstone('LOGOUT');
      this.tokenStorage.clearRevokedEpoch();
      finalizeCommitted = true;
    });

    this._currentEpoch = finalNewEpoch;

    if (finalizeCommitted) {
      this.tabSync.broadcast({
        type: 'LOGOUT_COMMITTED',
        newEpoch: finalNewEpoch,
      });
    }

    try {
      const context = new HttpContext()
        .set(IS_LOGOUT_REQUEST, true)
        .set(LOGOUT_CREDENTIAL_SNAPSHOT, {
          accessToken: snapshotAccessToken,
          refreshToken: snapshotRefreshToken,
        })
        .set(SKIP_REFRESH, true);

      await withTimeout(
        this.api.invoke(authLogout, { body: { refreshToken: snapshotRefreshToken } }, context),
        5000,
      );
    } catch (error: unknown) {
      if (error instanceof SessionDiscardedError) {
        return;
      }
      if (error instanceof HttpTimeoutError) {
        this.scheduleToast(
          () => {
            const summary = this.translate?.instant('Sign Out Error') ?? '';
            const detail =
              this.translate?.instant('Server sign out failed. Local session was cleared.') ?? '';
            this.messageService?.add({
              severity: 'warn',
              summary,
              detail,
            });
          },
          { isLogout: true },
        );
      }
    }
  }

  /**
   * Handles incoming BroadcastChannel events (REFRESH_SUCCESS, LOGOUT_COMMITTED, SESSION_TERMINATED, LOGIN_SUCCESS).
   *
   * @param msg - The typed AuthBroadcastMessage payload received from peer tabs.
   */
  private handleBroadcastMessage(msg: AuthBroadcastMessage): void {
    if (msg.type === 'REFRESH_SUCCESS') {
      if (this._sessionState() === 'anonymous') {
        return;
      }
      if (this.isRefreshSuccessValid(msg)) {
        this.tokenStorage.setAccessToken(msg.accessToken);
        this._expiresAt.set(msg.expiresAt);
        this._currentRole.set(msg.role);
        this._sessionState.set('authenticated');
        this.scheduleProactiveRefresh(msg.expiresAt);
      }
      return;
    }

    if (msg.type === 'LOGOUT_COMMITTED') {
      if (msg.newEpoch > this._currentEpoch) {
        this._currentEpoch = msg.newEpoch;
        this.clearSessionState();
        this._sessionState.set('anonymous');
        this.navigateToLoginUnlessWorkerPortal();
      }
      return;
    }

    if (msg.type === 'SESSION_TERMINATED') {
      if (msg.epoch !== undefined && msg.epoch < this._currentEpoch) {
        return;
      }
      if (msg.epoch !== undefined && msg.epoch > this._currentEpoch) {
        this._currentEpoch = msg.epoch;
      }
      this.clearSessionState();
      this._sessionState.set('anonymous');
      this.navigateToLoginUnlessWorkerPortal();
      if (msg.reason === 'Auth.RefreshTokenReused') {
        this.scheduleToast(
          () => {
            this.messageService?.add({
              severity: 'error',
              summary: this.translate?.instant('Security Warning') ?? '',
              detail:
                this.translate?.instant(
                  'Insecure session detected or refresh token reused. You have been signed out.',
                ) ?? '',
              sticky: true,
            });
          },
          { originEpoch: this._currentEpoch },
        );
      }
      return;
    }

    if (msg.type === 'LOGIN_SUCCESS') {
      if (msg.epoch > this._currentEpoch) {
        this._currentEpoch = msg.epoch;
        this.clearSessionState();
        this._sessionState.set('checking');
        void this.reconcileSharedState('LOGIN_SUCCESS');
      }
    }
  }

  /**
   * Navigates to the owner login page unless the current router URL or browser pathname is within the public Worker Portal.
   *
   * @param explicitLogout - True when triggered by an explicit local `logout()` without a target epoch.
   */
  private navigateToLoginUnlessWorkerPortal(explicitLogout = false): void {
    const workerPath = ROUTE_LINKS.workerPortal.router;
    const routerUrl = typeof this.router.url === 'string' ? this.router.url : '';
    const routerPath = routerUrl.split(/[?#]/)[0];
    const browserPath = typeof window !== 'undefined' ? window.location.pathname : '';
    if (
      routerPath === workerPath ||
      routerPath.startsWith(`${workerPath}/`) ||
      browserPath === workerPath ||
      browserPath.startsWith(`${workerPath}/`)
    ) {
      return;
    }
    if (explicitLogout) {
      void this.router.navigate([ROUTE_LINKS.login.router], {
        info: EXPLICIT_LOGOUT_NAVIGATION,
      });
      return;
    }
    void this.router.navigate([ROUTE_LINKS.login.router]);
  }
}
