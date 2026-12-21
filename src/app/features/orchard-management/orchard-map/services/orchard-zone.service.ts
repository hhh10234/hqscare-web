import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { featureError } from '@core/http/utils/form-error.util';
import { HttpClient } from '@angular/common/http';
import { effect, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { firstValueFrom, Subscription } from 'rxjs';
import { Api } from '@api/api';
import { orchardsCreateZone } from '@api/fn/orchards/orchards-create-zone';
import { orchardsDeleteZone } from '@api/fn/orchards/orchards-delete-zone';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { orchardsGetZone } from '@api/fn/orchards/orchards-get-zone';
import { orchardsGetZones } from '@api/fn/orchards/orchards-get-zones';
import { orchardsUpdateZone } from '@api/fn/orchards/orchards-update-zone';
import { CreateZoneRequest } from '@api/models/create-zone-request';
import { PaginatedListOfZoneResponse as PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-response';
import { UpdateZoneRequest } from '@api/models/update-zone-request';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { ZoneMapListResponse as ZoneMapListDto } from '@api/models/zone-map-list-response';
import { AuthService } from '@core/auth/auth.service';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import { PolygonCoordinates, SafeSaveState } from '../models/orchard-geo.model';
import {
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';

/**
 * Options for zone mutation operations to control background list refresh behavior.
 */
export interface ZoneMutationOptions {
  refreshPolicy?: 'paged' | 'none';
}

/**
 * Service managing Zone CRUD operations, pagination, server-side search/sorting,
 * detail loading, and concurrency conflict resolution (UC-034).
 */
@Injectable({
  providedIn: 'root',
})
export class OrchardZoneService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);

  private activeLoadSub: Subscription | null = null;
  private activeAllZonesSub: Subscription | null = null;
  private currentRequestToken = 0;
  private detailRequestToken = 0;
  private mutationRequestToken = 0;
  private allZonesRequestToken = 0;
  private pendingAllZonesReject: ((reason?: unknown) => void) | null = null;
  private contextGeneration = 0;
  private activeEpoch = this.authService.sessionEpoch();
  private hasUnknownCreate = false;

  // State signals
  private readonly _currentOrchardId = signal<string | null>(null);
  private readonly _zones = signal<ZoneDto[]>([]);
  private readonly _totalCount = signal<number>(0);
  private readonly _pageIndex = signal<number>(0); // 0-based for AppPaginationComponent
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _selectedZone = signal<ZoneDto | null>(null);
  private readonly _isLoading = signal<boolean>(false);
  private readonly _loadError = signal<string | null>(null);
  private readonly _saveState = signal<SafeSaveState>('IDLE_PRISTINE');
  private readonly _saveError = signal<string | null>(null);
  private readonly _fieldErrors = signal<Record<string, string[]>>({});
  private readonly _unmappedErrors = signal<string[]>([]);
  private readonly _traceId = signal<string | null>(null);

  /** Active orchard ID */
  readonly currentOrchardId = this._currentOrchardId.asReadonly();

  /** Current page items list */
  readonly zones = this._zones.asReadonly();

  /** Total number of zones matching query */
  readonly totalCount = this._totalCount.asReadonly();

  /** Current 0-based pagination page index */
  readonly pageIndex = this._pageIndex.asReadonly();

  /** Current page size */
  readonly pageSize = this._pageSize.asReadonly();

  /** Currently selected zone in list or map */
  readonly selectedZone = this._selectedZone.asReadonly();

  /** Loading state indicator */
  readonly isLoading = this._isLoading.asReadonly();

  /** Loading error message if any */
  readonly loadError = this._loadError.asReadonly();

  /** Mutation safe-save state machine status */
  readonly saveState = this._saveState.asReadonly();

  /** Mutation error message if any */
  readonly saveError = this._saveError.asReadonly();

  /** Normalized field-level errors keyed by control field name */
  readonly fieldErrors = this._fieldErrors.asReadonly();

  /** Safe translation keys for validation errors without an editable zone field */
  readonly unmappedErrors = this._unmappedErrors.asReadonly();

  /** RFC 9457 Trace ID for diagnostic tracking if returned */
  readonly traceId = this._traceId.asReadonly();

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();

      if (state !== 'authenticated' || role !== 'OrchardOwner') {
        if (
          this._zones().length > 0 ||
          this._selectedZone() !== null ||
          this._currentOrchardId() !== null ||
          this.activeAllZonesSub !== null
        ) {
          this.resetState(null);
        }
      } else if (epoch !== this.activeEpoch) {
        this.activeEpoch = epoch;
        if (
          this._zones().length > 0 ||
          this._selectedZone() !== null ||
          this._currentOrchardId() !== null ||
          this.activeAllZonesSub !== null
        ) {
          this.resetState(null);
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.cancelPendingLoad();
    this.cancelPendingAllZonesLoad();
  }

  /**
   * Resets local state when switching orchards or leaving feature.
   *
   * @param {string | null} orchardId - New orchard ID or null to clear.
   */
  resetState(orchardId: string | null = null): void {
    this.cancelPendingLoad();
    this.cancelPendingAllZonesLoad();
    this.contextGeneration++;
    this.currentRequestToken++;
    this.detailRequestToken++;
    this.mutationRequestToken++;
    this.allZonesRequestToken++;
    this.hasUnknownCreate = false;
    this.activeEpoch = this.authService.sessionEpoch();
    this._currentOrchardId.set(orchardId);
    this._zones.set([]);
    this._totalCount.set(0);
    this._pageIndex.set(0);
    this._selectedZone.set(null);
    this._isLoading.set(false);
    this._loadError.set(null);
    this._saveState.set('IDLE_PRISTINE');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);
  }

  /**
   * Explicitly sets the safe-save state (e.g. to EDITING_DIRTY when user modifies form).
   *
   * @param {SafeSaveState} state - New safe-save state.
   */
  setSaveState(state: SafeSaveState): void {
    if (this.hasUnknownCreate) return;
    this._saveState.set(state);
    if (state === 'EDITING_DIRTY' || state === 'IDLE_PRISTINE') {
      this._saveError.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);
    }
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
   * Clears validation for a changed field or a discarded draft.
   * @param field - Editable field to clear. Omit to clear the draft's validation.
   */
  clearDraftValidation(field?: 'zoneName' | 'zonePolygon'): void {
    if (this._saveState() !== 'EDITING_DIRTY') return;
    if (field) {
      this._fieldErrors.update((errors) => {
        const remaining = { ...errors };
        delete remaining[field];
        return remaining;
      });
      return;
    }
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
  }

  /**
   * Selects a zone to view or highlight on the map.
   *
   * @param {ZoneDto | null} zone - Target zone or null to deselect.
   */
  setSelectedZone(zone: ZoneDto | null): void {
    this._selectedZone.set(zone);
  }

  /**
   * Loads all zones of an orchard for map spatial visualization (UC-034).
   * Independent loader without pagination, caching, or mutation state coupling.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @returns {Promise<ZoneMapListDto>} Complete list of zones with full geometries.
   */
  loadAllZones(orchardId: string): Promise<ZoneMapListDto> {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      return Promise.reject(new Error('UNAUTHORIZED_ORCHARD_CONTEXT'));
    }

    const activeOrchard = this._currentOrchardId();
    if (activeOrchard !== null && activeOrchard !== orchardId) {
      return Promise.reject(new Error('ORCHARD_CONTEXT_MISMATCH'));
    }

    this.cancelPendingAllZonesLoad();

    const token = ++this.allZonesRequestToken;
    const contextGen = this.contextGeneration;
    const capturedEpoch = this.authService.sessionEpoch();
    const capturedOrchardId = activeOrchard;

    let isSynchronous = true;
    let subscription: Subscription | null = null;

    return new Promise<ZoneMapListDto>((resolve, reject) => {
      this.pendingAllZonesReject = reject;

      subscription = orchardsGetAllZones(this.http, this.api.rootUrl, {
        orchardId,
      }).subscribe({
        next: (response) => {
          if (!isSynchronous && this.activeAllZonesSub === subscription) {
            this.activeAllZonesSub = null;
            this.pendingAllZonesReject = null;
          }

          const currentOrchard = this._currentOrchardId();
          const isOrchardMismatch =
            (capturedOrchardId !== null && currentOrchard !== capturedOrchardId) ||
            (currentOrchard !== null && currentOrchard !== orchardId);

          if (
            contextGen !== this.contextGeneration ||
            token !== this.allZonesRequestToken ||
            capturedEpoch !== this.authService.sessionEpoch() ||
            this.authService.sessionState() !== 'authenticated' ||
            this.authService.currentRole() !== 'OrchardOwner' ||
            isOrchardMismatch
          ) {
            reject(new Error('STALE_REQUEST'));
            return;
          }

          resolve(response.body);
        },
        error: (err: unknown) => {
          if (!isSynchronous && this.activeAllZonesSub === subscription) {
            this.activeAllZonesSub = null;
            this.pendingAllZonesReject = null;
          }

          const currentOrchard = this._currentOrchardId();
          const isOrchardMismatch =
            (capturedOrchardId !== null && currentOrchard !== capturedOrchardId) ||
            (currentOrchard !== null && currentOrchard !== orchardId);

          if (
            contextGen !== this.contextGeneration ||
            token !== this.allZonesRequestToken ||
            capturedEpoch !== this.authService.sessionEpoch() ||
            this.authService.sessionState() !== 'authenticated' ||
            this.authService.currentRole() !== 'OrchardOwner' ||
            isOrchardMismatch
          ) {
            reject(new Error('STALE_REQUEST'));
            return;
          }

          reject(err);
        },
      });

      isSynchronous = false;
      if (subscription && !subscription.closed) {
        this.activeAllZonesSub = subscription;
      } else {
        this.activeAllZonesSub = null;
        this.pendingAllZonesReject = null;
      }
    });
  }

  /**
   * Loads a paginated list of zones for the orchard.
   * Converts 0-based UI pageIndex to 1-based API pageNumber.
   * Discards stale responses if the active orchard has changed.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {number} pageIndex - 0-based page index.
   * @param {number} pageSize - Number of items per page.
   * @returns {Promise<PaginatedListOfZoneDto>} Paginated list response.
   */
  async loadZones(
    orchardId: string,
    pageIndex = this._pageIndex(),
    pageSize = this._pageSize(),
  ): Promise<PaginatedListOfZoneDto> {
    this.cancelPendingLoad();

    if (this._currentOrchardId() !== orchardId) {
      this.contextGeneration++;
      this.currentRequestToken++;
      this.detailRequestToken++;
      this.mutationRequestToken++;
      this._zones.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._selectedZone.set(null);
      this.hasUnknownCreate = false;
      this._saveState.set('IDLE_PRISTINE');
      this._saveError.set(null);
      this._loadError.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);
    }

    const token = ++this.currentRequestToken;
    const contextGen = this.contextGeneration;
    this.activeEpoch = this.authService.sessionEpoch();
    this._currentOrchardId.set(orchardId);
    this._isLoading.set(true);
    this._loadError.set(null);

    // Convert 0-based UI pageIndex to 1-based API pageNumber
    const pageNumber = pageIndex + 1;

    try {
      const response = await firstValueFrom(
        orchardsGetZones(this.http, this.api.rootUrl, {
          orchardId,
          pageNumber,
          pageSize,
        }),
      );

      // Guard against stale response
      if (
        contextGen !== this.contextGeneration ||
        token !== this.currentRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      this._zones.set(response.body.items || []);
      this._totalCount.set(response.body.metadata?.totalCount || 0);
      this._pageIndex.set(pageIndex);
      this._pageSize.set(pageSize);
      this._isLoading.set(false);

      return response.body;
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen === this.contextGeneration &&
        token === this.currentRequestToken &&
        this._currentOrchardId() === orchardId
      ) {
        this._isLoading.set(false);
        const parsed = parseOrchardError(err);
        if (parsed.isSessionDiscarded) {
          this.resetState();
        } else {
          this._loadError.set(
            getBackendErrorMessageKey(parsed.errorCode) ?? 'Failed to load zones',
          );
        }
      }
      throw err;
    }
  }

  /**
   * Loads a zone in the active request context and rejects detail that does not match both requested IDs.
   *
   * @param {string} orchardId - Orchard UUID.
   * @param {string} zoneId - Zone UUID.
   * @param {boolean} [applySelection] - Whether the response may replace the current selection.
   * @returns {Promise<ZoneDto>} Loaded Zone DTO.
   */
  async loadZoneDetail(orchardId: string, zoneId: string, applySelection = true): Promise<ZoneDto> {
    if (!applySelection && this._currentOrchardId() !== orchardId) {
      throw new Error('STALE_REQUEST');
    }
    const contextGen = this.contextGeneration;
    const token = ++this.detailRequestToken;
    if (applySelection) this._currentOrchardId.set(orchardId);
    try {
      const response = await firstValueFrom(
        orchardsGetZone(this.http, this.api.rootUrl, { orchardId, zoneId }),
      );
      if (
        contextGen !== this.contextGeneration ||
        token !== this.detailRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }
      if (response.body?.id !== zoneId || response.body.orchardId !== orchardId) {
        throw new Error('MALFORMED_ZONE_DETAIL_RESPONSE');
      }
      if (applySelection) this._selectedZone.set(response.body);
      return response.body;
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen === this.contextGeneration &&
        token === this.detailRequestToken &&
        this._currentOrchardId() === orchardId
      ) {
        const parsed = parseOrchardError(err);
        if (parsed.isSessionDiscarded) {
          this.resetState();
        } else {
          this._loadError.set(
            getBackendErrorMessageKey(parsed.errorCode) ?? 'Failed to load zone detail',
          );
        }
      }
      throw err;
    }
  }

  /**
   * Creates a new zone in the orchard.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {object} draft - New zone data including name and polygon coordinates.
   * @param {ZoneMutationOptions} [options] - Optional mutation options such as refresh policy.
   * @returns {Promise<ZoneDto>} Created ZoneDto.
   */
  async createZone(
    orchardId: string,
    draft: { zoneName: string; coordinates: PolygonCoordinates },
    options?: ZoneMutationOptions,
  ): Promise<ZoneDto> {
    if (this._saveState() === 'SAVING_LOCKED' || this._saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Zone mutation operation is currently locked.');
    }

    const contextGen = this.contextGeneration;
    const mutationToken = ++this.mutationRequestToken;
    this._currentOrchardId.set(orchardId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    const body: CreateZoneRequest = {
      zoneName: draft.zoneName.trim(),
      zonePolygon: {
        type: 'Polygon',
        coordinates: draft.coordinates,
      },
    };

    let created: ZoneDto;
    try {
      const response = await firstValueFrom(
        orchardsCreateZone(this.http, this.api.rootUrl, { orchardId, body }),
      );
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return response.body;
      }
      created = response.body;
      if (!created?.id || !created.rowVersion) {
        throw new Error('MALFORMED_ZONE_CREATE_RESPONSE');
      }
      this._saveState.set('SAVE_SUCCESS');
      this._saveError.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);
    } catch (err: unknown) {
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }
      this.handleMutationError(err, true);
      this.hasUnknownCreate = this._saveState() === 'UNKNOWN_OUTCOME_LOCKED';
      throw err;
    }

    // Refresh list to include newly created zone if active orchard matches and refreshPolicy is paged
    const refreshPolicy = options?.refreshPolicy ?? 'paged';
    if (
      refreshPolicy === 'paged' &&
      contextGen === this.contextGeneration &&
      this._currentOrchardId() === orchardId &&
      mutationToken === this.mutationRequestToken
    ) {
      try {
        await this.loadZones(orchardId, 0, this._pageSize());
      } catch {
        // Background list refresh failure does not fail the mutation
      }
    }

    return created;
  }

  /**
   * Updates an existing zone's name and polygon geometry.
   * Note: id and orchardId are immutable.
   *
   * @param {string} orchardId - Orchard UUID.
   * @param {string} zoneId - Target Zone UUID.
   * @param {object} draft - Updated zone data with name, coordinates, and rowVersion.
   * @param {ZoneMutationOptions} [options] - Optional mutation options such as refresh policy.
   * @returns {Promise<ZoneDto>} Updated ZoneDto.
   */
  async updateZone(
    orchardId: string,
    zoneId: string,
    draft: { zoneName: string; coordinates: PolygonCoordinates; rowVersion: string },
    options?: ZoneMutationOptions,
  ): Promise<ZoneDto> {
    if (this._saveState() === 'SAVING_LOCKED' || this._saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Zone mutation operation is currently locked.');
    }

    const contextGen = this.contextGeneration;
    const mutationToken = ++this.mutationRequestToken;
    this._currentOrchardId.set(orchardId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    const body: UpdateZoneRequest = {
      zoneName: draft.zoneName.trim(),
      zonePolygon: {
        type: 'Polygon',
        coordinates: draft.coordinates,
      },
      rowVersion: draft.rowVersion,
    };

    let updated: ZoneDto;
    try {
      const response = await firstValueFrom(
        orchardsUpdateZone(this.http, this.api.rootUrl, { orchardId, zoneId, body }),
      );
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return response.body;
      }
      updated = response.body;
      this._saveState.set('SAVE_SUCCESS');
      this._saveError.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);
      this._selectedZone.set(updated);
    } catch (err: unknown) {
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }
      this.handleMutationError(err, true);
      throw err;
    }

    // Refresh list to update displayed list row if active orchard matches and refreshPolicy is paged
    const refreshPolicy = options?.refreshPolicy ?? 'paged';
    if (
      refreshPolicy === 'paged' &&
      contextGen === this.contextGeneration &&
      this._currentOrchardId() === orchardId &&
      mutationToken === this.mutationRequestToken
    ) {
      try {
        await this.loadZones(orchardId, this._pageIndex(), this._pageSize());
      } catch {
        // Background list refresh failure does not fail the mutation
      }
    }

    return updated;
  }

  /**
   * Deletes a zone after confirmation.
   * Automatically reconciles pagination if the deleted item was the only item on the current page.
   *
   * @param {string} orchardId - Orchard UUID.
   * @param {string} zoneId - Zone UUID.
   * @param {string} [rowVersion] - Concurrency rowVersion token.
   * @param {ZoneMutationOptions} [options] - Optional mutation options such as refresh policy.
   * @returns {Promise<void>}
   */
  async deleteZone(
    orchardId: string,
    zoneId: string,
    rowVersion?: string,
    options?: ZoneMutationOptions,
  ): Promise<void> {
    if (this._saveState() === 'SAVING_LOCKED' || this._saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Zone mutation operation is currently locked.');
    }

    const contextGen = this.contextGeneration;
    const mutationToken = ++this.mutationRequestToken;
    this._currentOrchardId.set(orchardId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    try {
      await firstValueFrom(
        orchardsDeleteZone(this.http, this.api.rootUrl, {
          orchardId,
          zoneId,
          rowVersion,
        }),
      );

      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }

      this._saveState.set('SAVE_SUCCESS');
      this._saveError.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);
      if (this._selectedZone()?.id === zoneId) {
        this._selectedZone.set(null);
      }
    } catch (err: unknown) {
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }
      this.handleMutationError(err);
      throw err;
    }

    // Reconcile pagination if active orchard matches and refreshPolicy is paged
    const refreshPolicy = options?.refreshPolicy ?? 'paged';
    if (
      refreshPolicy === 'paged' &&
      contextGen === this.contextGeneration &&
      this._currentOrchardId() === orchardId &&
      mutationToken === this.mutationRequestToken
    ) {
      try {
        let targetPageIndex = this._pageIndex();
        if (this._zones().length <= 1 && targetPageIndex > 0) {
          targetPageIndex--;
        }

        await this.loadZones(orchardId, targetPageIndex, this._pageSize());
      } catch {
        // Background list refresh failure does not fail the mutation
      }
    }
  }

  /**
   * Reconciles unknown save outcome by attempting to fetch the latest zones list from server.
   * A successful read never resolves an unknown CREATE.
   *
   * @param {string} orchardId - Active orchard ID.
   * @returns {Promise<void>}
   */
  async reconcileUnknown(orchardId: string): Promise<void> {
    if (this.hasUnknownCreate && this._currentOrchardId() !== orchardId) {
      throw new Error('STALE_REQUEST');
    }
    if (this._currentOrchardId() !== orchardId) {
      this.contextGeneration++;
      this.currentRequestToken++;
      this.detailRequestToken++;
      this.mutationRequestToken++;
      this._currentOrchardId.set(orchardId);
    }
    const contextGen = this.contextGeneration;
    const token = ++this.mutationRequestToken;
    try {
      await this.loadZones(orchardId, this._pageIndex(), this._pageSize());
      if (
        contextGen !== this.contextGeneration ||
        token !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this.activeEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }
      this.setSaveState('IDLE_PRISTINE');
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen !== this.contextGeneration ||
        token !== this.mutationRequestToken ||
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
      }
      throw err;
    }
  }

  /**
   * Reconciles unknown save outcome by attempting to fetch the complete authoritative zones list from server.
   * A successful read never resolves an unknown CREATE.
   *
   * @param {string} orchardId - Active orchard ID.
   * @returns {Promise<ZoneMapListDto>} Complete list response from server.
   */
  async reconcileUnknownAll(orchardId: string): Promise<ZoneMapListDto> {
    if (this._saveState() !== 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Zone mutation operation is not locked in unknown outcome.');
    }
    if (
      !orchardId ||
      this._currentOrchardId() !== orchardId ||
      this.activeEpoch !== this.authService.sessionEpoch() ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      throw new Error('Zone reconcile rejected: invalid owner or session context.');
    }

    const contextGen = this.contextGeneration;
    const token = ++this.mutationRequestToken;
    const capturedEpoch = this.activeEpoch;

    try {
      const response = await firstValueFrom(
        orchardsGetAllZones(this.http, this.api.rootUrl, { orchardId }),
      );
      if (
        contextGen !== this.contextGeneration ||
        token !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        capturedEpoch !== this.activeEpoch ||
        capturedEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }
      this.setSaveState('IDLE_PRISTINE');
      return response.body;
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen !== this.contextGeneration ||
        token !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        capturedEpoch !== this.activeEpoch ||
        capturedEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }
      const parsed = parseOrchardError(err);
      if (parsed.isSessionDiscarded) {
        this.resetState();
      }
      throw err;
    }
  }

  /**
   * Maps a zone mutation response error to the safe-save state.
   * @param err - Mutation failure or invalid response.
   * @param hasDraft - Whether this mutation owns an editable create or update draft.
   */
  private handleMutationError(err: unknown, hasDraft = false): void {
    if (err instanceof Error && err.message === 'MALFORMED_ZONE_CREATE_RESPONSE') {
      this._saveState.set('UNKNOWN_OUTCOME_LOCKED');
      this._saveError.set('Contract violation: server returned an invalid or malformed response.');
      return;
    }
    const parsed = parseOrchardError(err);
    if (parsed.isSessionDiscarded) {
      this.resetState();
      return;
    }

    // Preserve diagnostic traceId across all mutation errors
    this._traceId.set(parsed.traceId || null);

    if (parsed.status === 0 || parsed.status >= 500) {
      this._saveState.set('UNKNOWN_OUTCOME_LOCKED');
      this._saveError.set(
        'Server connection interrupted or unavailable. Your draft is preserved, but saving is locked to prevent duplicate changes.',
      );
    } else if (parsed.status === 409) {
      if (parsed.errorCode === 'Common.ConcurrencyConflict') {
        this._saveState.set('CONFLICT_409');
        this._saveError.set(
          'The zone was updated by another session. Please reload to review the latest state.',
        );
      } else if (parsed.errorCode === 'Zone.NameAlreadyExists') {
        this._saveState.set('BUSINESS_ERROR_409');
        this._fieldErrors.set({ zoneName: ['This name is already in use.'] });
        this._saveError.set('This name is already in use.');
      } else {
        this._saveState.set('BUSINESS_ERROR_409');
        this._saveError.set(parsed.errorCode || 'Conflict while mutating zone.');
      }
    } else if (parsed.status === 400) {
      this._saveState.set('EDITING_DIRTY');
      if (!hasDraft) {
        this._fieldErrors.set(parsed.fieldErrors ?? {});
        this._unmappedErrors.set(parsed.unmappedErrors ?? []);
        this._saveError.set(
          resolveValidationErrorText(parsed.validationErrors?.[0] ?? { code: parsed.errorCode }),
        );
        return;
      }
      const failure = featureError(err);
      if (!failure) return;
      const fields: Record<string, string[]> = {};
      const unmapped = new Set<string>();
      const validation = parsed.validationErrors ?? [];
      for (const [path, fallback] of Object.entries(failure.fields)) {
        const entry = validation.find((item) => item.field === path);
        const key = entry?.code ? resolveValidationErrorText({ code: entry.code }) : fallback;
        switch (path) {
          case 'zoneName':
          case 'ZoneName':
            fields['zoneName'] = [...new Set([...(fields['zoneName'] ?? []), key])];
            break;
          case 'zonePolygon':
          case 'ZonePolygon':
          case 'coordinates':
          case 'Coordinates':
            fields['zonePolygon'] = [...new Set([...(fields['zonePolygon'] ?? []), key])];
            break;
          default:
            unmapped.add(key);
        }
      }
      if (failure.hasUnmapped) unmapped.add(failure.key);
      if (!Object.keys(failure.fields).length && !unmapped.size) {
        unmapped.add(resolveValidationErrorText({ code: parsed.errorCode }));
      }
      this._fieldErrors.set(fields);
      this._unmappedErrors.set([...unmapped]);
    } else {
      this._saveState.set('BUSINESS_ERROR_409');
      this._saveError.set(
        getBackendErrorMessageKey(parsed.errorCode) ?? 'Validation error while saving zone.',
      );
    }
  }

  private cancelPendingLoad(): void {
    if (this.activeLoadSub) {
      this.activeLoadSub.unsubscribe();
      this.activeLoadSub = null;
    }
  }

  private cancelPendingAllZonesLoad(): void {
    if (this.activeAllZonesSub) {
      this.activeAllZonesSub.unsubscribe();
      this.activeAllZonesSub = null;
    }
    if (this.pendingAllZonesReject) {
      const reject = this.pendingAllZonesReject;
      this.pendingAllZonesReject = null;
      reject(new Error('STALE_REQUEST'));
    }
  }
}
