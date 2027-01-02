import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Api } from '@api/api';
import { orchardMapGetMap } from '@api/fn/orchard-map/orchard-map-get-map';
import { ownedOrchardsGetPaged } from '@api/fn/owned-orchards/owned-orchards-get-paged';
import { PaginatedListOfOwnedOrchardResponse } from '@api/models/paginated-list-of-owned-orchard-response';
import { MapPositionResponse as MapPositionDto } from '@api/models/map-position-response';
import { MapRowResponse as MapRowDto } from '@api/models/map-row-response';
import { MapZoneResponse as MapZoneDto } from '@api/models/map-zone-response';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { OrchardMapLayer } from '@api/models/orchard-map-layer';
import { AuthService } from '@core/auth/auth.service';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { isPasswordChangeRequiredProblem } from '@core/http/utils/http-error.util';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { ORCHARD_WRITE_STATE } from '../orchard-write-state';
import type { ParsedOrchardError } from '../utils/orchard-error.util';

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
  /** Name of the orchard. */
  orchardName: string;
  /** Whether an authoritative boundary polygon has been configured. */
  hasBoundary: boolean;
}

/**
 * Session-scoped context for the fixed legacy orchard resolved by the backend's first-boundary rule.
 * The selected-context specialization resolves an owned-list entry and allows explicit switching.
 * Binds strictly to session epoch, synchronizes identity synchronously before reads, and guards
 * generation tokens across success, error, and finally blocks to prevent stale data application.
 */
@Injectable({
  providedIn: 'root',
})
export class OrchardContextService {
  protected readonly selectable: boolean = false;
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  // Private writable signals
  private readonly _selectedOrchardId = signal<string | null>(null);
  private readonly _selectionRevision = signal(0);
  private readonly _pendingWrites = signal(0);
  private readonly writeState = inject(ORCHARD_WRITE_STATE);
  private readonly _switching = this.writeState.switching;
  private readonly switchGuards = new Set<() => boolean | Promise<boolean>>();
  private readonly _state = signal<OrchardContextState>('IDLE');
  private readonly _data = signal<OrchardContextData | null>(null);
  private readonly _errorMessage = signal<string | null>(null);
  private readonly _errorCode = signal<string | null>(null);
  private readonly _traceId = signal<string | null>(null);
  private readonly _mapSummary = signal<OrchardMapDto | null>(null);
  private readonly _isMapSummarySettled = signal<boolean>(false);
  private readonly _isMapSummaryLoading = signal<boolean>(false);
  private readonly _mapSummaryError = signal<string | null>(null);
  private readonly _isMapPositionsSettled = signal<boolean>(false);
  private readonly _isMapPositionsLoading = signal<boolean>(false);
  private readonly _mapPositionsError = signal<string | null>(null);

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
  /** Authoritative multi-layer map summary (`Boundary`, `Zones`, `Rows`, `Positions`). */
  readonly mapSummary = computed<OrchardMapDto | null>(() =>
    this.isSessionIdentityValid() ? this._mapSummary() : null,
  );
  /** Whether the multi-layer summary fetch settled cleanly at least once for the current session. */
  readonly isMapSummarySettled = computed<boolean>(() =>
    this.isSessionIdentityValid() ? this._isMapSummarySettled() : false,
  );
  /** Whether a multi-layer summary refresh request is currently active. */
  readonly isMapSummaryLoading = computed<boolean>(() =>
    this.isSessionIdentityValid() ? this._isMapSummaryLoading() : false,
  );
  /** Error message key from the most recent failed map summary fetch; null when clean. */
  readonly mapSummaryError = computed<string | null>(() =>
    this.isSessionIdentityValid() ? this._mapSummaryError() : null,
  );
  /** Whether background or full map positions summary settled cleanly for the current session. */
  readonly isMapPositionsSettled = computed<boolean>(() =>
    this.isSessionIdentityValid() ? this._isMapPositionsSettled() : false,
  );
  /** Whether the `Positions` layer summary fetch is currently active. */
  readonly isMapPositionsLoading = computed<boolean>(() =>
    this.isSessionIdentityValid() ? this._isMapPositionsLoading() : false,
  );
  /** Error message key from the most recent failed `Positions` summary fetch; null when clean. */
  readonly mapPositionsError = computed<string | null>(() =>
    this.isSessionIdentityValid() ? this._mapPositionsError() : null,
  );
  /** Boundary presence indicator derived from the multi-layer summary. */
  readonly summaryHasBoundary = computed<boolean>(() => Boolean(this.mapSummary()?.hasBoundary));
  /** Summary zone snapshots returned from the multi-layer summary. */
  readonly summaryZones = computed<readonly MapZoneDto[]>(() => this.mapSummary()?.zones ?? []);
  /** Summary planting row snapshots returned across all orchard zones. */
  readonly summaryRows = computed<readonly MapRowDto[]>(() => this.mapSummary()?.rows ?? []);
  /** Summary plant position snapshots returned across all orchard rows. */
  readonly summaryPositions = computed<readonly MapPositionDto[]>(
    () => this.mapSummary()?.positions ?? [],
  );

  /** Revision used by the owner layout to destroy the previous orchard workspace. */
  readonly selectionRevision = this._selectionRevision.asReadonly();
  /** Whether a confirmed orchard transition is in progress. */
  readonly switching = this._switching.asReadonly();
  /** Whether an orchard write is still awaiting completion. */
  readonly hasPendingWrites = computed(
    () =>
      this.isSessionIdentityValid() &&
      (this._pendingWrites() > 0 || (this.writeState.pending().get(this._activeEpoch()) ?? 0) > 0),
  );

  /** Convenience signal returning the orchard UUID string or null. */
  readonly orchardId = computed<string | null>(() => this.data()?.orchardId ?? null);
  /** Convenience signal returning whether a boundary is already configured. */
  readonly hasBoundary = computed<boolean>(() => this.data()?.hasBoundary ?? false);

  /** Whether context bootstrap is actively loading. */
  readonly isLoading = computed<boolean>(() => this.state() === 'LOADING');
  /** Whether context bootstrap completed successfully with valid orchard metadata. */
  readonly isReady = computed<boolean>(() => this.state() === 'READY');
  /** Whether a successful owned-list response confirmed that the owner has no assigned orchard. */
  readonly isNoOrchard = computed<boolean>(() => this.state() === 'NO_ORCHARD');
  /** Whether context bootstrap encountered an error (network, 500, non-owner 404, or malformed ID). */
  readonly isError = computed<boolean>(() => this.state() === 'ERROR');

  // Internal concurrency and epoch synchronization state
  private switchGeneration = 0;
  private requestGeneration = 0;
  private pendingPromise: Promise<OrchardContextData | null> | null = null;
  private summaryRequestGeneration = 0;
  private positionsRequestGeneration = 0;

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
          this._pendingWrites.set(0);
          this._switching.set(false);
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
      this._pendingWrites.set(0);
      this._switching.set(false);
      this.reset();
    }
  }

  /**
   * Resets internal signals, cancels continuation of pending generation tokens,
   * and clears cached in-memory data back to IDLE state.
   */
  public reset(): void {
    this._selectedOrchardId.set(null);
    ++this.requestGeneration;
    this.pendingPromise = null;
    ++this.summaryRequestGeneration;
    ++this.positionsRequestGeneration;
    this._state.set('IDLE');
    this._data.set(null);
    this._errorMessage.set(null);
    this._errorCode.set(null);
    this._traceId.set(null);
    this._mapSummary.set(null);
    this._isMapSummarySettled.set(false);
    this._isMapSummaryLoading.set(false);
    this._mapSummaryError.set(null);
    this._isMapPositionsSettled.set(false);
    this._isMapPositionsLoading.set(false);
    this._mapPositionsError.set(null);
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
        let selectedId = this._selectedOrchardId();
        if (selectedId === null && this.selectable) {
          const page = await this.getOwnedOrchardsPage();
          if (this.requestGeneration !== currentGen || !this.isCurrentOwnerSession(currentEpoch)) {
            return null;
          }
          const first = page.items?.[0];
          if (!first && page.metadata?.totalCount === 0) {
            this.transitionToNoOrchardState();
            return null;
          }
          if (!first || !isValidUuid(first.id)) {
            this._state.set('ERROR');
            this._errorCode.set('MemberOrchard.InvalidId');
            this._errorMessage.set('An error occurred while loading orchard details.');
            return null;
          }
          selectedId = first.id;
          this._selectedOrchardId.set(selectedId);
        }
        const res = await firstValueFrom(
          orchardMapGetMap(this.http, this.api.rootUrl, {
            Layers: ['Boundary'],
            ...(selectedId ? { OrchardId: selectedId } : {}),
          }),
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
        if (
          !mapDto ||
          !isValidUuid(mapDto.orchardId) ||
          (selectedId !== null && mapDto.orchardId !== selectedId)
        ) {
          this._state.set('ERROR');
          this._data.set(null);
          this._errorCode.set('MemberOrchard.InvalidId');
          this._errorMessage.set('An error occurred while loading orchard details.');
          this._traceId.set(null);
          return null;
        }

        const contextData: OrchardContextData = {
          orchardId: mapDto.orchardId,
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

        const { ORCHARD_VALIDATION_ERROR_MESSAGES, parseOrchardError } =
          await import('../utils/orchard-error.util');
        if (this.requestGeneration !== currentGen || !this.isCurrentOwnerSession(currentEpoch)) {
          return null;
        }
        const parsed = parseOrchardError(err);
        if (!this.selectable && parsed.errorCode === 'MemberOrchard.NotFoundForOwner') {
          this.transitionToNoOrchardState();
          return null;
        }
        if (parsed.isSessionDiscarded) {
          return null;
        }

        // An explicit target disappearing does not prove that the owner's orchard list is empty.
        // Only a successful empty owned-list response may enter NO_ORCHARD.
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

        if (isPasswordChangeRequiredProblem(parsed, parsed.status)) {
          safeMessageKey = PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY;
        } else if (backendMsg) {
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
    const selectedId = this._selectedOrchardId();
    this.reset();
    this._selectedOrchardId.set(selectedId);
    return this.ensureInitialized();
  }

  /**
   * Registers a live workspace guard without depending on feature components from core.
   * @param guard - Confirmation callback; false preserves the active orchard and draft.
   * @returns {() => void} Unregisters the callback when its workspace is destroyed.
   */
  public registerSwitchGuard(guard: () => boolean | Promise<boolean>): () => void {
    this.switchGuards.add(guard);
    return () => this.switchGuards.delete(guard);
  }

  /**
   * Holds orchard selection stable while a write is pending.
   * @returns {() => void} An idempotent completion callback for the write's finally block.
   */
  public beginWrite(): () => void {
    this.syncSessionIdentity();
    if (this._switching()) {
      throw new Error('An orchard switch is in progress.');
    }
    const epoch = this._activeEpoch();
    this._pendingWrites.update((count) => count + 1);
    let released = false;
    return () => {
      if (!released && this._activeEpoch() === epoch) {
        this._pendingWrites.update((count) => Math.max(0, count - 1));
      }
      released = true;
    };
  }

  /**
   * Confirms the current workspace before invalidating every selected-orchard cache/request.
   * The target remains subject to backend ownership validation during explicit map loading.
   * @param orchardId - Target selected from the owner's paginated list.
   * @returns {Promise<boolean>} True only when the selected orchard changed successfully.
   */
  public async selectOrchard(orchardId: string): Promise<boolean> {
    this.syncSessionIdentity();
    if (
      !this.selectable ||
      !isValidUuid(orchardId) ||
      !this.isCurrentOwnerSession(this._activeEpoch()) ||
      this._switching() ||
      this.hasPendingWrites()
    ) {
      return false;
    }
    if (orchardId === this._selectedOrchardId()) {
      return true;
    }
    const epoch = this._activeEpoch();
    const generation = this.requestGeneration;
    const switchGeneration = ++this.switchGeneration;
    this._switching.set(true);
    try {
      for (const guard of this.switchGuards) {
        if (!(await guard())) {
          return false;
        }
      }
      if (
        !this.isCurrentOwnerSession(epoch) ||
        this.requestGeneration !== generation ||
        this.hasPendingWrites()
      ) {
        return false;
      }
      this.reset();
      this._selectedOrchardId.set(orchardId);
      this._selectionRevision.update((revision) => revision + 1);
      const selected = await this.ensureInitialized();
      return selected?.orchardId === orchardId;
    } finally {
      if (this.switchGeneration === switchGeneration && this.isCurrentOwnerSession(epoch)) {
        this._switching.set(false);
      }
    }
  }

  /**
   * Reads one server-filtered page without caching user-owned records across sessions.
   * @param pageNumber - One-based page number.
   * @param searchTerm - Optional orchard name filter.
   * @returns {Promise<PaginatedListOfOwnedOrchardResponse>} The owned orchard page.
   */
  public async getOwnedOrchardsPage(
    pageNumber = 1,
    searchTerm?: string,
  ): Promise<PaginatedListOfOwnedOrchardResponse> {
    this.syncSessionIdentity();
    if (!this.isCurrentOwnerSession(this._activeEpoch())) {
      throw new Error('An authenticated orchard owner session is required.');
    }
    const epoch = this._activeEpoch();
    const response = await firstValueFrom(
      ownedOrchardsGetPaged(this.http, this.api.rootUrl, {
        PageNumber: pageNumber,
        PageSize: 20,
        SearchTerm: searchTerm?.trim() || undefined,
      }),
    );
    if (!this.isCurrentOwnerSession(epoch)) {
      throw new Error('The orchard owner session changed while loading the list.');
    }
    return response.body;
  }

  /**
   * Fetches a fresh orchard summary snapshot via
   * `GET /api/orchardmap?Layers=Boundary&Layers=Zones&Layers=Rows&Layers=Positions`
   * (including `'Positions'`), updating summary signals and context boundary flags on success.
   *
   * @returns {Promise<OrchardMapDto | null>} Resolves with the validated map summary DTO or null on error/cancellation.
   */
  public async refreshMapSummary(): Promise<OrchardMapDto | null> {
    this.syncSessionIdentity();

    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      return null;
    }

    const context = await this.ensureInitialized();
    if (!context || context.orchardId !== this.orchardId()) {
      return null;
    }
    const selectedId = context.orchardId;
    const currentGen = ++this.summaryRequestGeneration;
    const currentPosGen = ++this.positionsRequestGeneration;
    const currentEpoch = this._activeEpoch();
    this._isMapSummaryLoading.set(true);
    this._mapSummaryError.set(null);
    this._isMapPositionsLoading.set(true);
    this._mapPositionsError.set(null);

    try {
      const res = await firstValueFrom(
        orchardMapGetMap(this.http, this.api.rootUrl, {
          Layers: ['Boundary', 'Zones', 'Rows', 'Positions'],
          OrchardId: selectedId,
        }),
      );

      if (
        this.summaryRequestGeneration !== currentGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }

      const mapDto = res.body;
      if (!mapDto || !isValidUuid(mapDto.orchardId) || mapDto.orchardId !== selectedId) {
        this._mapSummaryError.set('An error occurred while loading orchard details.');
        this._mapPositionsError.set('An error occurred while loading orchard details.');
        return null;
      }

      this._mapSummary.set(mapDto);
      this._isMapSummarySettled.set(true);
      this._mapSummaryError.set(null);
      this._isMapPositionsSettled.set(true);
      this._mapPositionsError.set(null);
      this.applySummaryOwnerReadyData(mapDto);
      return mapDto;
    } catch (err: unknown) {
      if (
        this.summaryRequestGeneration !== currentGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }

      const { ORCHARD_VALIDATION_ERROR_MESSAGES, parseOrchardError } =
        await import('../utils/orchard-error.util');
      if (
        this.summaryRequestGeneration !== currentGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }
      const parsed = parseOrchardError(err);
      if (parsed.isSessionDiscarded) {
        return null;
      }

      const errorKey = this.resolveErrorMessageKey(parsed, ORCHARD_VALIDATION_ERROR_MESSAGES);
      this._mapSummaryError.set(errorKey);
      this._mapPositionsError.set(errorKey);
      return null;
    } finally {
      if (this.summaryRequestGeneration === currentGen) {
        this._isMapSummaryLoading.set(false);
      }
      if (this.positionsRequestGeneration === currentPosGen) {
        this._isMapPositionsLoading.set(false);
      }
    }
  }

  /**
   * Fetches the fast structural orchard map summary (`Boundary`, `Zones`, `Rows`) without waiting on
   * `Positions`, enabling progressive rendering while preserving cached positions across warm reloads
   * for the same orchard.
   *
   * @returns {Promise<OrchardMapDto | null>} Resolves with the merged summary DTO or null on error/cancellation.
   */
  public async refreshMapBaseSummary(): Promise<OrchardMapDto | null> {
    this.syncSessionIdentity();

    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      return null;
    }

    const context = await this.ensureInitialized();
    if (!context || context.orchardId !== this.orchardId()) {
      return null;
    }
    const selectedId = context.orchardId;
    const currentGen = ++this.summaryRequestGeneration;
    ++this.positionsRequestGeneration;
    const currentEpoch = this._activeEpoch();
    this._isMapSummaryLoading.set(true);
    this._mapSummaryError.set(null);
    this._isMapPositionsLoading.set(false);
    this._mapPositionsError.set(null);

    try {
      const res = await firstValueFrom(
        orchardMapGetMap(this.http, this.api.rootUrl, {
          Layers: ['Boundary', 'Zones', 'Rows'],
          OrchardId: selectedId,
        }),
      );

      if (
        this.summaryRequestGeneration !== currentGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }

      const mapDto = res.body;
      if (!mapDto || !isValidUuid(mapDto.orchardId) || mapDto.orchardId !== selectedId) {
        this._mapSummaryError.set('An error occurred while loading orchard details.');
        return null;
      }

      const prevSummary = this._mapSummary();
      const sameOrchardPrev =
        prevSummary !== null && prevSummary.orchardId === mapDto.orchardId ? prevSummary : null;
      const hasRows = Boolean(mapDto.hasBoundary) && (mapDto.rows?.length ?? 0) > 0;
      const preservedPositions =
        hasRows && sameOrchardPrev ? (sameOrchardPrev.positions ?? []) : [];
      const preservedPosTruncated =
        hasRows && Boolean(sameOrchardPrev?.truncatedLayers?.includes('Positions'));
      const mergedTruncated: OrchardMapLayer[] = (mapDto.truncatedLayers ?? []).filter(
        (l) => l !== 'Positions',
      );
      if (preservedPosTruncated) {
        mergedTruncated.push('Positions');
      }
      const mergedDto: OrchardMapDto = {
        ...mapDto,
        positions: preservedPositions,
        truncatedLayers: mergedTruncated,
      };

      this._mapSummary.set(mergedDto);
      this._isMapSummarySettled.set(true);
      this._mapSummaryError.set(null);

      if (!hasRows) {
        this._isMapPositionsSettled.set(true);
        this._mapPositionsError.set(null);
      } else if (!sameOrchardPrev) {
        this._isMapPositionsSettled.set(false);
      }

      this.applySummaryOwnerReadyData(mergedDto);
      return mergedDto;
    } catch (err: unknown) {
      if (
        this.summaryRequestGeneration !== currentGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }

      const { ORCHARD_VALIDATION_ERROR_MESSAGES, parseOrchardError } =
        await import('../utils/orchard-error.util');
      if (
        this.summaryRequestGeneration !== currentGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }
      const parsed = parseOrchardError(err);
      if (parsed.isSessionDiscarded) {
        return null;
      }

      this._mapSummaryError.set(
        this.resolveErrorMessageKey(parsed, ORCHARD_VALIDATION_ERROR_MESSAGES),
      );
      return null;
    } finally {
      if (this.summaryRequestGeneration === currentGen) {
        this._isMapSummaryLoading.set(false);
      }
    }
  }

  /**
   * Fetches only the `Positions` layer snapshot in the background and merges it into the active
   * orchard summary without clobbering already-loaded `Boundary`, `Zones`, or `Rows` data on error.
   *
   * @returns {Promise<OrchardMapDto | null>} Resolves with the updated summary DTO or null on error/cancellation.
   */
  public async refreshMapPositionsSummary(): Promise<OrchardMapDto | null> {
    this.syncSessionIdentity();

    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      return null;
    }

    const context = await this.ensureInitialized();
    if (!context || context.orchardId !== this.orchardId()) {
      return null;
    }
    const selectedId = context.orchardId;
    const currentPosGen = ++this.positionsRequestGeneration;
    const currentEpoch = this._activeEpoch();
    this._isMapPositionsLoading.set(true);
    this._mapPositionsError.set(null);

    try {
      const res = await firstValueFrom(
        orchardMapGetMap(this.http, this.api.rootUrl, {
          Layers: ['Positions'],
          OrchardId: selectedId,
        }),
      );

      if (
        this.positionsRequestGeneration !== currentPosGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }

      const mapDto = res.body;
      if (!mapDto || !isValidUuid(mapDto.orchardId) || mapDto.orchardId !== selectedId) {
        this._mapPositionsError.set('An error occurred while loading orchard details.');
        return null;
      }

      const currentSummary = this._mapSummary();
      if (currentSummary !== null && currentSummary.orchardId === mapDto.orchardId) {
        const nextTruncated: OrchardMapLayer[] = (currentSummary.truncatedLayers ?? []).filter(
          (l) => l !== 'Positions',
        );
        if ((mapDto.truncatedLayers ?? []).includes('Positions')) {
          nextTruncated.push('Positions');
        }
        this._mapSummary.set({
          ...currentSummary,
          positions: mapDto.positions ?? [],
          truncatedLayers: nextTruncated,
        });
      } else if (currentSummary === null) {
        this._mapSummary.set(mapDto);
        this._isMapSummarySettled.set(true);
      } else {
        return null;
      }

      this._isMapPositionsSettled.set(true);
      this._mapPositionsError.set(null);
      return this._mapSummary();
    } catch (err: unknown) {
      if (
        this.positionsRequestGeneration !== currentPosGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }

      const { ORCHARD_VALIDATION_ERROR_MESSAGES, parseOrchardError } =
        await import('../utils/orchard-error.util');
      if (
        this.positionsRequestGeneration !== currentPosGen ||
        !this.isCurrentOwnerSession(currentEpoch)
      ) {
        return null;
      }
      const parsed = parseOrchardError(err);
      if (parsed.isSessionDiscarded) {
        return null;
      }

      this._mapPositionsError.set(
        this.resolveErrorMessageKey(parsed, ORCHARD_VALIDATION_ERROR_MESSAGES),
      );
      return null;
    } finally {
      if (this.positionsRequestGeneration === currentPosGen) {
        this._isMapPositionsLoading.set(false);
      }
    }
  }

  /**
   * Checks whether the current authenticated OrchardOwner session still matches the captured epoch.
   *
   * @param {number} epoch - Captured session epoch token.
   * @returns {boolean} True when the session remains valid for in-flight async completion.
   */
  private isCurrentOwnerSession(epoch: number): boolean {
    return (
      this.authService.sessionEpoch() === epoch &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner'
    );
  }

  /**
   * Synchronizes READY context metadata from an authoritative orchard summary payload.
   *
   * @param {OrchardMapDto} mapDto - Validated orchard summary DTO.
   */
  private applySummaryOwnerReadyData(mapDto: OrchardMapDto): void {
    if (this._data() === null || this._data()?.orchardId === mapDto.orchardId) {
      this._data.set({
        orchardId: mapDto.orchardId,
        orchardName: mapDto.orchardName || '',
        hasBoundary: Boolean(mapDto.hasBoundary),
      });
      this._state.set('READY');
    }
  }

  /**
   * Clears cached orchard and summary signals after a successful empty owned-list response.
   */
  private transitionToNoOrchardState(): void {
    this._state.set('NO_ORCHARD');
    this._data.set(null);
    this._mapSummary.set(null);
    this._isMapSummarySettled.set(false);
    this._mapSummaryError.set(null);
    this._isMapPositionsSettled.set(false);
    this._mapPositionsError.set(null);
  }

  /**
   * Maps a parsed HTTP/domain error to a safe i18n message key without leaking raw backend messages.
   *
   * @param parsed - Normalized error details.
   * @param validationMessages - Lazily loaded domain validation translation keys.
   * @returns {string} Localized fallback message key.
   */
  private resolveErrorMessageKey(
    parsed: ParsedOrchardError,
    validationMessages: Readonly<Record<string, string>>,
  ): string {
    const backendMsg = getBackendErrorMessageKey(parsed.errorCode);
    const validationMsg =
      parsed.errorCode &&
      Object.prototype.hasOwnProperty.call(validationMessages, parsed.errorCode) &&
      typeof validationMessages[parsed.errorCode] === 'string'
        ? validationMessages[parsed.errorCode]
        : undefined;
    const statusMsg = getHttpStatusMessageKey(parsed.status);

    if (backendMsg) {
      return backendMsg;
    }
    if (validationMsg) {
      return validationMsg;
    }
    if (parsed.status === 0) {
      return NETWORK_ERROR_MESSAGE;
    }
    if (statusMsg) {
      return statusMsg;
    }
    return UNKNOWN_ERROR_MESSAGE;
  }
}
