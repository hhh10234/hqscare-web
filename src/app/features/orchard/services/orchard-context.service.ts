import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Api } from '@api/api';
import { orchardMapGetMap } from '@api/fn/orchard-map/orchard-map-get-map';
import { AuthService } from '@core/auth/auth.service';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { ORCHARD_VALIDATION_ERROR_MESSAGES, parseOrchardError } from '../utils/orchard-error.util';

/**
 * Lifecycle state representation for the owner orchard context bootstrap.
 */
export type OrchardContextState = 'IDLE' | 'LOADING' | 'READY' | 'NO_ORCHARD' | 'ERROR';

/**
 * Minimal in-memory metadata payload for the owner's member orchard.
 */
export interface OrchardContextData {
  /** Canonical UUID identifier of the member orchard. */
  orchardId: string;
  /** Human-readable short code for the orchard. */
  orchardCode: string;
  /** Name of the orchard. */
  orchardName: string;
  /** Whether an authoritative boundary polygon has been configured. */
  hasBoundary: boolean;
}

/**
 * Feature-local, in-memory context service managing the single-orchard bootstrap for OrchardOwner users.
 * Performs a single-flight fetch of the orchard map using generated `orchardMapGetMap({ Layers: ['Boundary'] })`.
 * Binds strictly to session epoch, synchronizes identity synchronously before reads, and guards
 * generation tokens across success, error, and finally blocks to prevent stale data application.
 */
@Injectable({
  providedIn: 'root',
})
export class OrchardContextService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  // Private writable signals
  private readonly _state = signal<OrchardContextState>('IDLE');
  private readonly _data = signal<OrchardContextData | null>(null);
  private readonly _errorMessage = signal<string | null>(null);
  private readonly _errorCode = signal<string | null>(null);
  private readonly _traceId = signal<string | null>(null);

  // Active identity tracking
  private readonly _activeEpoch = signal<number>(this.authService.sessionEpoch());
  private readonly _activeRole = signal<string | null>(this.authService.currentRole());

  /**
   * Internal predicate evaluating whether current in-memory data matches current session identity.
   * Immediately invalidates public reads synchronously upon epoch, role, or auth changes
   * before asynchronous framework effects fire.
   */
  private readonly isSessionIdentityValid = computed<boolean>(() => {
    return (
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.authService.sessionEpoch() === this._activeEpoch() &&
      this.authService.currentRole() === this._activeRole()
    );
  });

  // Public readonly state facade: dynamically masked by identity validity
  /** Current state of the orchard context bootstrap. */
  readonly state = computed<OrchardContextState>(() =>
    this.isSessionIdentityValid() ? this._state() : 'IDLE',
  );
  /** Current orchard metadata if successfully loaded in READY state; null otherwise. */
  readonly data = computed<OrchardContextData | null>(() =>
    this.isSessionIdentityValid() ? this._data() : null,
  );
  /** Detailed safe error message key when in ERROR state; null otherwise. */
  readonly errorMessage = computed<string | null>(() =>
    this.isSessionIdentityValid() ? this._errorMessage() : null,
  );
  /** Backend error code when in ERROR or NO_ORCHARD state; null otherwise. */
  readonly errorCode = computed<string | null>(() =>
    this.isSessionIdentityValid() ? this._errorCode() : null,
  );
  /** Diagnostic trace ID when present in RFC 9457 error response; null otherwise. */
  readonly traceId = computed<string | null>(() =>
    this.isSessionIdentityValid() ? this._traceId() : null,
  );

  /** Convenience signal returning the orchard UUID string or null. */
  readonly orchardId = computed<string | null>(() => this.data()?.orchardId ?? null);
  /** Convenience signal returning whether a boundary is already configured. */
  readonly hasBoundary = computed<boolean>(() => this.data()?.hasBoundary ?? false);

  /** Whether context bootstrap is actively loading. */
  readonly isLoading = computed<boolean>(() => this.state() === 'LOADING');
  /** Whether context bootstrap completed successfully with valid orchard metadata. */
  readonly isReady = computed<boolean>(() => this.state() === 'READY');
  /** Whether the authenticated owner has no assigned orchard (MemberOrchard.NotFoundForOwner). */
  readonly isNoOrchard = computed<boolean>(() => this.state() === 'NO_ORCHARD');
  /** Whether context bootstrap encountered an error (network, 500, non-owner 404, or malformed ID). */
  readonly isError = computed<boolean>(() => this.state() === 'ERROR');

  // Internal concurrency and epoch synchronization state
  private requestGeneration = 0;
  private pendingPromise: Promise<OrchardContextData | null> | null = null;

  constructor() {
    effect(() => {
      const epoch = this.authService.sessionEpoch();
      const role = this.authService.currentRole();
      const sessionState = this.authService.sessionState();

      untracked(() => {
        if (
          epoch !== this._activeEpoch() ||
          role !== this._activeRole() ||
          sessionState !== 'authenticated'
        ) {
          this._activeEpoch.set(epoch);
          this._activeRole.set(role);
          this.reset();
        }
      });
    });

    this.destroyRef.onDestroy(() => {
      this.reset();
    });
  }

  /**
   * Synchronously verifies and synchronizes session epoch and role before cache reuse or API dispatch.
   * Ensures state invalidation occurs even if reactive effects have not yet executed.
   */
  private syncSessionIdentity(): void {
    const epoch = this.authService.sessionEpoch();
    const role = this.authService.currentRole();
    const sessionState = this.authService.sessionState();

    if (
      epoch !== this._activeEpoch() ||
      role !== this._activeRole() ||
      sessionState !== 'authenticated'
    ) {
      this._activeEpoch.set(epoch);
      this._activeRole.set(role);
      this.reset();
    }
  }

  /**
   * Resets internal signals, cancels continuation of pending generation tokens,
   * and clears cached in-memory data back to IDLE state.
   */
  public reset(): void {
    ++this.requestGeneration;
    this.pendingPromise = null;
    this._state.set('IDLE');
    this._data.set(null);
    this._errorMessage.set(null);
    this._errorCode.set(null);
    this._traceId.set(null);
  }

  /**
   * Ensures that the owner orchard context is initialized and available in memory.
   * If already READY, returns the existing cached metadata.
   * If a fetch is currently in-flight, returns the active single-flight promise.
   * If uninitialized, initiates a single-flight request to `orchardMapGetMap` with Layers: ['Boundary'].
   *
   * @returns {Promise<OrchardContextData | null>} Resolves with metadata if READY; null if NO_ORCHARD, ERROR, or cancelled.
   */
  public ensureInitialized(): Promise<OrchardContextData | null> {
    this.syncSessionIdentity();

    // Guard: Must be authenticated OrchardOwner
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      return Promise.resolve(null);
    }

    // Cache hit: already loaded and valid
    if (this._state() === 'READY' && this._data() !== null) {
      return Promise.resolve(this._data());
    }

    // Single-flight: return active pending promise if one exists
    if (this.pendingPromise) {
      return this.pendingPromise;
    }

    const currentGen = ++this.requestGeneration;
    const currentEpoch = this._activeEpoch();

    this._state.set('LOADING');
    this._errorMessage.set(null);
    this._errorCode.set(null);
    this._traceId.set(null);

    const promise = (async (): Promise<OrchardContextData | null> => {
      try {
        const res = await firstValueFrom(
          orchardMapGetMap(this.http, this.api.rootUrl, { Layers: ['Boundary'] }),
        );

        // Epoch and generation guards on success
        if (
          this.requestGeneration !== currentGen ||
          this.authService.sessionEpoch() !== currentEpoch ||
          this.authService.sessionState() !== 'authenticated' ||
          this.authService.currentRole() !== 'OrchardOwner'
        ) {
          return null;
        }

        const mapDto = res.body;
        if (!mapDto || !isValidUuid(mapDto.orchardId)) {
          this._state.set('ERROR');
          this._data.set(null);
          this._errorCode.set('MemberOrchard.InvalidId');
          this._errorMessage.set('An error occurred while loading orchard details.');
          this._traceId.set(null);
          return null;
        }

        const contextData: OrchardContextData = {
          orchardId: mapDto.orchardId,
          orchardCode: mapDto.orchardCode || '',
          orchardName: mapDto.orchardName || '',
          hasBoundary: Boolean(mapDto.hasBoundary),
        };

        this._data.set(contextData);
        this._state.set('READY');
        return contextData;
      } catch (err: unknown) {
        // Epoch and generation guards on error
        if (
          this.requestGeneration !== currentGen ||
          this.authService.sessionEpoch() !== currentEpoch ||
          this.authService.sessionState() !== 'authenticated' ||
          this.authService.currentRole() !== 'OrchardOwner'
        ) {
          return null;
        }

        const parsed = parseOrchardError(err);
        if (parsed.isSessionDiscarded) {
          return null;
        }

        // Strict 404 discrimination: only MemberOrchard.NotFoundForOwner qualifies as NO_ORCHARD
        if (parsed.status === 404 && parsed.errorCode === 'MemberOrchard.NotFoundForOwner') {
          this._state.set('NO_ORCHARD');
          this._data.set(null);
          this._errorCode.set('MemberOrchard.NotFoundForOwner');
          this._traceId.set(parsed.traceId ?? null);
          this._errorMessage.set(null);
          return null;
        }

        // All other errors (generic 404, 500, status 0 network error) map to ERROR
        this._state.set('ERROR');
        this._data.set(null);
        this._errorCode.set(parsed.errorCode ?? 'HttpError');
        this._traceId.set(parsed.traceId ?? null);

        let safeMessageKey: string;
        const backendMsg = getBackendErrorMessageKey(parsed.errorCode);
        const validationMsg =
          parsed.errorCode &&
          Object.prototype.hasOwnProperty.call(
            ORCHARD_VALIDATION_ERROR_MESSAGES,
            parsed.errorCode,
          ) &&
          typeof ORCHARD_VALIDATION_ERROR_MESSAGES[parsed.errorCode] === 'string'
            ? ORCHARD_VALIDATION_ERROR_MESSAGES[parsed.errorCode]
            : undefined;
        const statusMsg = getHttpStatusMessageKey(parsed.status);

        if (backendMsg) {
          safeMessageKey = backendMsg;
        } else if (validationMsg) {
          safeMessageKey = validationMsg;
        } else if (parsed.status === 0) {
          safeMessageKey = NETWORK_ERROR_MESSAGE;
        } else if (statusMsg) {
          safeMessageKey = statusMsg;
        } else {
          safeMessageKey = UNKNOWN_ERROR_MESSAGE;
        }
        this._errorMessage.set(safeMessageKey);
        return null;
      } finally {
        // Guard finally: only clear pendingPromise if generation matches to prevent finallyA clearing B
        if (this.requestGeneration === currentGen) {
          this.pendingPromise = null;
        }
      }
    })();

    this.pendingPromise = promise;
    return promise;
  }

  /**
   * Retries fetching the owner orchard context.
   * If a request is already actively in-flight, returns the active pending promise without
   * creating a duplicate concurrent request.
   *
   * @returns {Promise<OrchardContextData | null>} Resolves with metadata if READY; null otherwise.
   */
  public retry(): Promise<OrchardContextData | null> {
    this.syncSessionIdentity();
    if (this.pendingPromise) {
      return this.pendingPromise;
    }
    this.reset();
    return this.ensureInitialized();
  }
}
