import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { HttpClient, HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { firstValueFrom, Subscription } from 'rxjs';
import { Api } from '@api/api';
import { orchardsConfigureBoundary } from '@api/fn/orchards/orchards-configure-boundary';
import { orchardsGetBoundary } from '@api/fn/orchards/orchards-get-boundary';
import { orchardsRelocateOrchard } from '@api/fn/orchards/orchards-relocate-orchard';
import { BoundaryResponse as BoundaryDto } from '@api/models/boundary-response';
import { ConfigureBoundaryRequest } from '@api/models/configure-boundary-request';
import { PositionCoordinates as PositionCoordinatesDto } from '@api/models/position-coordinates';
import { RelocateOrchardResponse as RelocateOrchardResponseDto } from '@api/models/relocate-orchard-response';
import { AuthService } from '@core/auth/auth.service';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { BoundaryDraft, PolygonCoordinates, SafeSaveState } from '../models/orchard-geo.model';
import {
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';
import { deepCloneCoordinates } from '../utils/orchard-geo.util';

/**
 * Service managing Orchard Boundary retrieval, state machine lifecycle,
 * and concurrency-safe configuration updates (UC-033).
 */
@Injectable({
  providedIn: 'root',
})
export class OrchardBoundaryService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);

  private activeLoadSub: Subscription | null = null;
  private currentRequestToken = 0;
  private activeEpoch = this.authService.sessionEpoch();

  // State signals
  private readonly _currentOrchardId = signal<string | null>(null);
  private readonly _boundary = signal<BoundaryDto | null>(null);
  private readonly _isLoading = signal<boolean>(false);
  private readonly _loadError = signal<string | null>(null);
  private readonly _saveState = signal<SafeSaveState>('IDLE_PRISTINE');
  private readonly _saveError = signal<string | null>(null);
  private readonly _fieldErrors = signal<Record<string, string[]>>({});
  private readonly _unmappedErrors = signal<string[]>([]);
  private readonly _traceId = signal<string | null>(null);

  /** Active orchard ID */
  readonly currentOrchardId = this._currentOrchardId.asReadonly();

  /** Current boundary server DTO */
  readonly boundary = this._boundary.asReadonly();

  /** Whether the boundary is currently loading */
  readonly isLoading = this._isLoading.asReadonly();

  /** Error message from load operation, if any */
  readonly loadError = this._loadError.asReadonly();

  /** Safe-save mutation state machine status */
  readonly saveState = this._saveState.asReadonly();

  /** Error message from save mutation, if any */
  readonly saveError = this._saveError.asReadonly();

  /** Field-level validation errors keyed by field name */
  readonly fieldErrors = this._fieldErrors.asReadonly();

  /** Unmapped, empty, or indexed validation errors destined for general form banner */
  readonly unmappedErrors = this._unmappedErrors.asReadonly();

  /** RFC 9457 Trace ID from server response if available */
  readonly traceId = this._traceId.asReadonly();

  /** Whether the orchard boundary has been configured on the server */
  readonly isConfigured = computed<boolean>(() => {
    const b = this._boundary();
    return b !== null && b.boundary !== null && b.boundary !== undefined;
  });

  /** Current canonical draft coordinates */
  readonly canonicalCoordinates = computed<PolygonCoordinates>(() => {
    const b = this._boundary();
    if (b?.boundary?.coordinates && Array.isArray(b.boundary.coordinates)) {
      return deepCloneCoordinates(b.boundary.coordinates);
    }
    return [];
  });

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();

      if (state !== 'authenticated' || role !== 'OrchardOwner') {
        if (this._boundary() !== null || this._currentOrchardId() !== null) {
          this.resetState(null);
        }
      } else if (epoch !== this.activeEpoch) {
        this.activeEpoch = epoch;
        if (this._boundary() !== null || this._currentOrchardId() !== null) {
          this.resetState(null);
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.cancelPendingLoad();
  }

  /**
   * Resets local state when switching orchards or leaving feature.
   *
   * @param {string | null} orchardId - New orchard ID or null to clear.
   */
  resetState(orchardId: string | null = null): void {
    this.cancelPendingLoad();
    this.currentRequestToken++;
    this.activeEpoch = this.authService.sessionEpoch();
    this._currentOrchardId.set(orchardId);
    this._boundary.set(null);
    this._isLoading.set(false);
    this._loadError.set(null);
    this._saveState.set('IDLE_PRISTINE');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);
  }

  /**
   * Sets the save state machine explicitly (e.g. when user edits geometry or dismisses errors).
   *
   * @param {SafeSaveState} state - New safe-save state.
   */
  setSaveState(state: SafeSaveState): void {
    this._saveState.set(state);
    if (state === 'EDITING_DIRTY' || state === 'IDLE_PRISTINE') {
      this._saveError.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);
    }
  }

  /**
   * Sets canonical boundary model directly for unit testing.
   *
   * @param {BoundaryDto | null} boundary - Boundary DTO to set.
   */
  setCanonicalBoundary(boundary: BoundaryDto | null): void {
    this._boundary.set(boundary);
  }

  /**
   * Sets save error and validation details for UI testing.
   *
   * @param {string | null} error - Form level error message.
   * @param {string | null} traceId - Diagnostic trace ID.
   * @param {Record<string, string[]>} fieldErrors - Field level validation errors.
   * @param {string[]} unmappedErrors - Unmapped or general validation errors.
   */
  setSaveErrorDetails(
    error: string | null,
    traceId: string | null = null,
    fieldErrors: Record<string, string[]> = {},
    unmappedErrors: string[] = [],
  ): void {
    this._saveError.set(error);
    this._traceId.set(traceId);
    this._fieldErrors.set(fieldErrors);
    this._unmappedErrors.set(unmappedErrors);
  }

  /**
   * Loads the boundary configuration for the specified orchard from the server.
   * Guarantees stale response rejection when switching orchards rapidly.
   *
   * @param {string} orchardId - The UUID of the target orchard.
   * @returns {Promise<BoundaryDraft>} Resolves to the initialized boundary draft.
   */
  async loadBoundary(orchardId: string): Promise<BoundaryDraft> {
    this.cancelPendingLoad();

    const token = ++this.currentRequestToken;
    this.activeEpoch = this.authService.sessionEpoch();
    this._currentOrchardId.set(orchardId);
    this._isLoading.set(true);
    this._loadError.set(null);

    try {
      const response = await firstValueFrom(
        orchardsGetBoundary(this.http, this.api.rootUrl, { orchardId }),
      );

      // Guard against stale response
      if (
        token !== this.currentRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      this._boundary.set(response.body);
      this._isLoading.set(false);
      if (this._saveState() !== 'SAVING_LOCKED') {
        this._saveState.set('IDLE_PRISTINE');
        this._saveError.set(null);
        this._fieldErrors.set({});
        this._traceId.set(null);
      }

      const isConfigured = response.body.boundary !== null && response.body.boundary !== undefined;
      const coords = isConfigured ? deepCloneCoordinates(response.body.boundary?.coordinates) : [];

      return {
        coordinates: coords,
        isConfigured,
        rowVersion: response.body.rowVersion,
      };
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (token === this.currentRequestToken && this._currentOrchardId() === orchardId) {
        this._isLoading.set(false);
        const parsed = parseOrchardError(err);
        if (parsed.isSessionDiscarded) {
          this.resetState();
        } else {
          this._loadError.set(
            getBackendErrorMessageKey(parsed.errorCode) ?? 'Failed to load orchard boundary',
          );
        }
      }
      throw err;
    }
  }

  /**
   * Saves the configured or adjusted boundary polygon to the backend.
   * Implements strict safe-save state transitions:
   * - SAVING_LOCKED during network transit
   * - UNKNOWN_OUTCOME_LOCKED on status 0 / timeout / 5xx (mutation remains locked)
   * - CONFLICT_409 on Common.ConcurrencyConflict
   * - BUSINESS_ERROR_409 on domain validation errors (e.g. MemberOrchard.ZonesOutsideCorrectedBoundary)
   * - SAVE_SUCCESS on HTTP 200
   *
   * @param {string} orchardId - The UUID of the target orchard.
   * @param {PolygonCoordinates} coordinates - WGS84 coordinates to save.
   * @param {string} rowVersion - Concurrency control token.
   * @returns {Promise<BoundaryDto>} Updated BoundaryDto from server.
   */
  async saveBoundary(
    orchardId: string,
    coordinates: PolygonCoordinates,
    rowVersion: string,
  ): Promise<BoundaryDto> {
    if (this._saveState() === 'SAVING_LOCKED' || this._saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Save operation is currently locked.');
    }

    const saveToken = ++this.currentRequestToken;
    this._currentOrchardId.set(orchardId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._traceId.set(null);

    const body: ConfigureBoundaryRequest = {
      boundary: {
        type: 'Polygon',
        coordinates,
      },
      rowVersion,
    };

    try {
      const response = await firstValueFrom(
        orchardsConfigureBoundary(this.http, this.api.rootUrl, { orchardId, body }),
      );

      if (
        saveToken !== this.currentRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return response.body;
      }

      this._boundary.set(response.body);
      this._saveState.set('SAVE_SUCCESS');
      this._saveError.set(null);
      this._fieldErrors.set({});
      this._traceId.set(null);
      return response.body;
    } catch (err: unknown) {
      if (
        saveToken !== this.currentRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }

      const parsed = parseOrchardError(err);
      if (parsed.isSessionDiscarded) {
        this.resetState();
        throw err;
      }

      if (parsed.status === 0 || parsed.status >= 500) {
        // Network drop, timeout, or server crash: LOCK mutation, preserve draft, prevent blind replay
        this._saveState.set('UNKNOWN_OUTCOME_LOCKED');
        this._saveError.set(
          'Server connection interrupted or unavailable. Your draft is preserved, but saving is locked to prevent duplicate changes.',
        );
      } else if (parsed.status === 409) {
        if (parsed.errorCode === 'Common.ConcurrencyConflict') {
          this._saveState.set('CONFLICT_409');
          this._saveError.set(
            'The orchard boundary was updated by another session. Please reload to review the latest state.',
          );
        } else {
          this._saveState.set('BUSINESS_ERROR_409');
          this._saveError.set(
            getBackendErrorMessageKey(parsed.errorCode) ??
              'Boundary adjustment rejected due to conflicting orchard constraints.',
          );
        }
      } else if (parsed.status === 400) {
        this._saveState.set('EDITING_DIRTY');
        this._fieldErrors.set(parsed.fieldErrors || {});
        this._unmappedErrors.set(parsed.unmappedErrors || []);
        this._traceId.set(parsed.traceId || null);
        const firstMsg =
          parsed.validationErrors && parsed.validationErrors.length > 0
            ? resolveValidationErrorText(parsed.validationErrors[0])
            : null;
        const codeMsg = parsed.errorCode
          ? resolveValidationErrorText({ code: parsed.errorCode })
          : null;
        const fallbackMsg = 'Submitted data is invalid.';
        this._saveError.set(firstMsg || codeMsg || fallbackMsg);
      } else {
        this._saveState.set('BUSINESS_ERROR_409');
        this._saveError.set(
          getBackendErrorMessageKey(parsed.errorCode) ?? 'Validation error while saving boundary.',
        );
      }

      throw err;
    }
  }

  /**
   * Relocates the orchard boundary along with all zones, rows, and positions to a new target center.
   *
   * @param {string} orchardId - Active member orchard UUID.
   * @param {PositionCoordinatesDto} targetCenter - New WGS84 center coordinates.
   * @param {string} boundaryRowVersion - Current orchard boundary concurrency token.
   * @returns {Promise<RelocateOrchardResponseDto>} Relocation summary and captured pre-relocate snapshot ID.
   */
  async relocateOrchard(
    orchardId: string,
    targetCenter: PositionCoordinatesDto,
    boundaryRowVersion: string,
  ): Promise<RelocateOrchardResponseDto> {
    if (this._saveState() === 'SAVING_LOCKED' || this._saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Save operation is currently locked.');
    }

    const token = ++this.currentRequestToken;
    const epochAtStart = this.authService.sessionEpoch();
    this._currentOrchardId.set(orchardId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    try {
      const response = await firstValueFrom(
        orchardsRelocateOrchard(
          this.http,
          this.api.rootUrl,
          {
            orchardId,
            body: {
              targetCenter,
              boundaryRowVersion,
            },
          },
          new HttpContext().set(FEATURE_FORM_ERRORS, true),
        ),
      );

      if (
        token !== this.currentRequestToken ||
        this._currentOrchardId() !== orchardId ||
        epochAtStart !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return response.body;
      }

      this._boundary.set({
        orchardId: response.body.orchardId,
        boundary: response.body.boundary,
        rowVersion: response.body.boundaryRowVersion,
      });
      this._saveState.set('SAVE_SUCCESS');
      return response.body;
    } catch (err: unknown) {
      if (
        token !== this.currentRequestToken ||
        this._currentOrchardId() !== orchardId ||
        epochAtStart !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }

      this._saveState.set('IDLE_PRISTINE');
      const parsed = parseOrchardError(err);
      if (parsed.isSessionDiscarded) {
        this.resetState();
      }
      throw err;
    }
  }

  /**
   * Explicitly reconciles boundary state from server following an unknown outcome.
   * If server load succeeds, unlocks saveState to IDLE_PRISTINE.
   * If server load fails, preserves UNKNOWN_OUTCOME_LOCKED.
   *
   * @param {string} orchardId - Orchard UUID.
   * @returns {Promise<BoundaryDraft>} Loaded server draft.
   */
  async reconcileBoundary(orchardId: string): Promise<BoundaryDraft> {
    const token = ++this.currentRequestToken;
    this._currentOrchardId.set(orchardId);
    try {
      const response = await firstValueFrom(
        orchardsGetBoundary(this.http, this.api.rootUrl, { orchardId }),
      );

      if (token !== this.currentRequestToken || this._currentOrchardId() !== orchardId) {
        throw new Error('STALE_REQUEST');
      }

      this._boundary.set(response.body);
      this._saveState.set('IDLE_PRISTINE');
      this._saveError.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);

      const isConfigured = response.body.boundary !== null && response.body.boundary !== undefined;
      const coords = isConfigured ? deepCloneCoordinates(response.body.boundary?.coordinates) : [];

      return {
        coordinates: coords,
        isConfigured,
        rowVersion: response.body.rowVersion,
      };
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (token !== this.currentRequestToken || this._currentOrchardId() !== orchardId) {
        throw err;
      }
      // Reconcile failed: KEEP UNKNOWN_OUTCOME_LOCKED and KEEP local draft intact
      const parsed = parseOrchardError(err);
      if (parsed.isSessionDiscarded) {
        this.resetState();
      }
      throw err;
    }
  }

  private cancelPendingLoad(): void {
    if (this.activeLoadSub) {
      this.activeLoadSub.unsubscribe();
      this.activeLoadSub = null;
    }
  }
}
