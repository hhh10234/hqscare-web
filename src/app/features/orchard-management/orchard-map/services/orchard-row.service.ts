import { HttpClient, HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { firstValueFrom, Observable, Subscription } from 'rxjs';
import { Api } from '@api/api';
import { orchardsGetZones } from '@api/fn/orchards/orchards-get-zones';
import { plantingRowsAutoGenerateLayout } from '@api/fn/planting-rows/planting-rows-auto-generate-layout';
import { plantingRowsCopyLayoutFromVersion } from '@api/fn/planting-rows/planting-rows-copy-layout-from-version';
import { plantingRowsCreateRow } from '@api/fn/planting-rows/planting-rows-create-row';
import { plantingRowsDeleteRow } from '@api/fn/planting-rows/planting-rows-delete-row';
import { plantingRowsGetRow } from '@api/fn/planting-rows/planting-rows-get-row';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { plantingRowsPreviewAutoGenerateLayout } from '@api/fn/planting-rows/planting-rows-preview-auto-generate-layout';
import { plantingRowsUpdateRow } from '@api/fn/planting-rows/planting-rows-update-row';
import { AutoGenerateZoneLayoutPreviewResponse } from '@api/models/auto-generate-zone-layout-preview-response';
import { AutoGenerateZoneLayoutRequest } from '@api/models/auto-generate-zone-layout-request';
import { AutoGenerateZoneLayoutResponse } from '@api/models/auto-generate-zone-layout-response';
import { CopyZoneLayoutFromVersionRequest } from '@api/models/copy-zone-layout-from-version-request';
import { CreatePlantingRowRequest } from '@api/models/create-planting-row-request';
import { PaginatedListOfPlantingRowResponse as PaginatedListOfPlantingRowDto } from '@api/models/paginated-list-of-planting-row-response';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { UpdatePlantingRowRequest } from '@api/models/update-planting-row-request';
import { UpdatePlantingRowResponse as UpdatePlantingRowResponseDto } from '@api/models/update-planting-row-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import {
  FarPlantPosition,
  LineStringCoordinates,
  PlantingRowDraft,
  SafeSaveState,
} from '../models/orchard-geo.model';
import {
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';

export interface RowMutationOptions {
  /**
   * Refresh policy following a successful mutation:
   * - 'paged' (default): Automatically reloads the paged rows list via `loadRows` (preserves 100% legacy consumer semantics).
   * - 'none': Bypasses paged reload, delegating list refresh to the workspace coordinator.
   */
  refreshPolicy?: 'paged' | 'none';
}

/**
 * Service managing Planting Row CRUD operations, pagination, independent Zone options loader,
 * FarPositions runtime guards, and concurrency conflict resolution (UC-035).
 */
@Injectable({
  providedIn: 'root',
})
export class OrchardRowService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);

  private activeLoadSub: Subscription | null = null;
  private activeZoneOptionsSub: Subscription | null = null;
  private activeDetailSub: Subscription | null = null;
  private currentRequestToken = 0;
  private detailRequestToken = 0;
  private mutationRequestToken = 0;
  private zoneOptionsToken = 0;
  private contextGeneration = 0;
  private sessionInvalidated = false;
  private readonly activeEpoch = signal<number>(this.authService.sessionEpoch());

  // Context signals
  private readonly _currentOrchardId = signal<string | null>(null);
  private readonly _selectedZoneId = signal<string | null>(null);
  private readonly _selectedRowId = signal<string | null>(null);
  private readonly _selectedRow = signal<PlantingRowDto | null>(null);

  // Zone options state (independent loader)
  private readonly _zoneOptions = signal<ZoneDto[]>([]);
  private readonly _zoneOptionsPage = signal<number>(1);
  private readonly _zoneOptionsTotalPages = signal<number>(1);
  private readonly _zoneOptionsLoading = signal<boolean>(false);
  private readonly _zoneOptionsError = signal<string | null>(null);

  // Row list pagination signals
  private readonly _rows = signal<PlantingRowDto[]>([]);
  private readonly _totalCount = signal<number>(0);
  private readonly _pageIndex = signal<number>(0); // 0-based for AppPaginationComponent
  private readonly _pageSize = signal<number>(20);
  private readonly _isLoading = signal<boolean>(false);
  private readonly _loadError = signal<string | null>(null);
  private readonly _loadErrorTraceId = signal<string | null>(null);

  // Mutation and safe-save state machine
  private readonly _saveState = signal<SafeSaveState>('IDLE_PRISTINE');
  private readonly _saveError = signal<string | null>(null);
  private hasUnknownCreate = false;
  private readonly _fieldErrors = signal<Record<string, string[]>>({});
  private readonly _unmappedErrors = signal<string[]>([]);
  private readonly _traceId = signal<string | null>(null);

  // FarPositions warning panel state
  readonly _farPositions = signal<FarPlantPosition[]>([]);
  readonly _hasFarPositions = signal<boolean>(false);

  // Active polyline draft
  private readonly _activeDraft = signal<PlantingRowDraft | null>(null);

  /** Active orchard ID */
  readonly currentOrchardId = this._currentOrchardId.asReadonly();

  /** Currently selected zone ID */
  readonly selectedZoneId = this._selectedZoneId.asReadonly();

  /** Currently selected row ID */
  readonly selectedRowId = computed<string | null>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return null;
    }
    return this._selectedRowId();
  });

  /** Currently selected row DTO */
  readonly selectedRow = computed<PlantingRowDto | null>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return null;
    }
    return this._selectedRow();
  });

  /** Zone options for dropdown selector */
  readonly zoneOptions = computed<ZoneDto[]>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return [];
    }
    return this._zoneOptions();
  });

  /** Current page number for zone options pagination */
  readonly zoneOptionsPage = this._zoneOptionsPage.asReadonly();

  /** Total pages available for zone options pagination */
  readonly zoneOptionsTotalPages = this._zoneOptionsTotalPages.asReadonly();

  /** Loading indicator for zone options */
  readonly zoneOptionsLoading = this._zoneOptionsLoading.asReadonly();

  /** Error encountered when loading zone options */
  readonly zoneOptionsError = this._zoneOptionsError.asReadonly();

  /** Rows in current table page */
  readonly rows = computed<PlantingRowDto[]>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return [];
    }
    return this._rows();
  });

  /** Total count of planting rows in selected zone */
  readonly totalCount = computed<number>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return 0;
    }
    return this._totalCount();
  });

  /** 0-based table page index */
  readonly pageIndex = this._pageIndex.asReadonly();

  /** Table page size */
  readonly pageSize = this._pageSize.asReadonly();

  /** Row loading indicator */
  readonly isLoading = this._isLoading.asReadonly();

  /** Row loading error message if any */
  readonly loadError = this._loadError.asReadonly();

  /** Diagnostic RFC 9457 traceId for row/detail load errors */
  readonly loadErrorTraceId = this._loadErrorTraceId.asReadonly();

  /** Mutation safe-save state */
  readonly saveState = this._saveState.asReadonly();

  /** Mutation save error message if any */
  readonly saveError = this._saveError.asReadonly();

  /** Field-level errors mapped by control name */
  readonly fieldErrors = this._fieldErrors.asReadonly();

  /** Unmapped validation errors destined for top form banner */
  readonly unmappedErrors = this._unmappedErrors.asReadonly();

  /** Diagnostic RFC 9457 traceId */
  readonly traceId = this._traceId.asReadonly();

  /** Far plant positions returned from PUT update */
  readonly farPositions = computed<FarPlantPosition[]>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return [];
    }
    return this._farPositions();
  });

  /** Flag indicating far plant positions are present */
  readonly hasFarPositions = computed<boolean>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return false;
    }
    return this._hasFarPositions();
  });

  /** Active polyline draft being created or edited */
  readonly activeDraft = computed<PlantingRowDraft | null>(() => {
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      this.authService.sessionEpoch() !== this.activeEpoch()
    ) {
      return null;
    }
    return this._activeDraft();
  });

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();

      if (state !== 'authenticated' || role !== 'OrchardOwner' || epoch !== this.activeEpoch()) {
        this.sessionInvalidated = true;
        this.resetState(null);
      }
    });
  }

  ngOnDestroy(): void {
    this.cancelPendingLoad();
    this.cancelZoneOptionsLoad();
  }

  /**
   * Returns the current monotonic context generation counter for stale callback checks.
   *
   * @returns {number} Active context generation number.
   */
  getContextGeneration(): number {
    return this.contextGeneration;
  }

  /**
   * Resets local state when switching orchards, leaving feature, or invalidating session.
   *
   * @param {string | null} orchardId - New orchard ID or null to clear.
   */
  resetState(orchardId: string | null = null): void {
    this.cancelPendingLoad();
    this.cancelZoneOptionsLoad();
    this.contextGeneration++;
    this.currentRequestToken++;
    this.detailRequestToken++;
    this.mutationRequestToken++;
    this.zoneOptionsToken++;
    this.activeEpoch.set(this.authService.sessionEpoch());
    if (orchardId !== null) {
      this.sessionInvalidated = false;
    }

    this._currentOrchardId.set(orchardId);
    this._selectedZoneId.set(null);
    this._selectedRowId.set(null);
    this._selectedRow.set(null);

    this._zoneOptions.set([]);
    this._zoneOptionsPage.set(1);
    this._zoneOptionsTotalPages.set(1);
    this._zoneOptionsLoading.set(false);
    this._zoneOptionsError.set(null);

    this._rows.set([]);
    this._totalCount.set(0);
    this._pageIndex.set(0);
    this._isLoading.set(false);
    this._loadError.set(null);
    this._loadErrorTraceId.set(null);

    this.hasUnknownCreate = false;
    this._saveState.set('IDLE_PRISTINE');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    this._farPositions.set([]);
    this._hasFarPositions.set(false);
    this._activeDraft.set(null);
  }

  /**
   * Explicitly sets safe-save state.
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
   * Sets save error and validation details.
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
   * Sets the selected zone ID and resets zone-scoped row state.
   * Invalidates pending loads, active selection, and FarPositions warning before updating context.
   * Row list loading is owned by the caller (OrchardRowsComponent.executeZoneSelectChange) to prevent duplicate requests.
   *
   * @param {string | null} zoneId - Selected zone UUID.
   */
  setSelectedZoneId(zoneId: string | null): void {
    if (this._selectedZoneId() === zoneId) {
      return;
    }
    this.cancelPendingLoad();
    this.contextGeneration++;
    this.currentRequestToken++;
    this.detailRequestToken++;
    this.mutationRequestToken++;
    this._selectedRowId.set(null);
    this._selectedRow.set(null);
    this._activeDraft.set(null);
    this._farPositions.set([]);
    this._hasFarPositions.set(false);
    this._rows.set([]);
    this._totalCount.set(0);
    this._pageIndex.set(0);
    this._isLoading.set(false);
    this._loadError.set(null);
    this._loadErrorTraceId.set(null);
    this.hasUnknownCreate = false;
    this._saveState.set('IDLE_PRISTINE');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    this._selectedZoneId.set(zoneId);
  }

  /**
   * Sets the selected row in table or map.
   * Cancels any in-flight detail request so stale detail responses cannot overwrite the new selection or draft.
   * Optionally preserves FarPositions warning when transitioning from a successful PUT update.
   *
   * @param {PlantingRowDto | null} row - Target row DTO or null.
   * @param {boolean} [preserveFarPositions=false] - Whether to retain far plant positions warning.
   */
  setSelectedRow(row: PlantingRowDto | null, preserveFarPositions = false): void {
    this.cancelPendingDetailLoad();
    this._selectedRow.set(row);
    this._selectedRowId.set(row?.id || null);
    if (!preserveFarPositions) {
      this._farPositions.set([]);
      this._hasFarPositions.set(false);
    }
  }

  /**
   * Sets the selected row by ID.
   * Cancels any in-flight detail request and clears FarPositions warning.
   *
   * @param {string | null} rowId - Target row UUID or null.
   */
  setSelectedRowId(rowId: string | null): void {
    this.cancelPendingDetailLoad();
    this._selectedRowId.set(rowId);
    if (!rowId) {
      this._selectedRow.set(null);
    } else {
      const match = this._rows().find((r) => r.id === rowId);
      if (match) {
        this._selectedRow.set(match);
      }
    }
    this._farPositions.set([]);
    this._hasFarPositions.set(false);
  }

  /**
   * Cancels any in-flight row detail HTTP request and invalidates its token.
   *
   * @param {boolean} [abortTransport=false] - Whether to also unsubscribe the active HTTP transport immediately.
   */
  cancelPendingDetailLoad(abortTransport = false): void {
    this.detailRequestToken++;
    if (abortTransport && this.activeDetailSub) {
      this.activeDetailSub.unsubscribe();
      this.activeDetailSub = null;
    }
  }

  /**
   * Sets the active polyline draft for editing or creating.
   *
   * @param {PlantingRowDraft | null} draft - Target draft or null.
   */
  setActiveDraft(draft: PlantingRowDraft | null): void {
    this._activeDraft.set(draft);
  }

  /**
   * Clears the active polyline draft.
   */
  clearActiveDraft(): void {
    this._activeDraft.set(null);
  }

  /**
   * Dismisses the FarPositions informational warning panel.
   */
  dismissFarPositions(): void {
    this._farPositions.set([]);
    this._hasFarPositions.set(false);
  }

  /**
   * Loads initial page of zone options independently without modifying Zone editor state.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @returns {Promise<void>}
   */
  async loadInitialZoneOptions(orchardId: string): Promise<void> {
    const requestEpoch = this.syncEpochOrReset(orchardId);
    if (this._currentOrchardId() !== orchardId) {
      this.resetState(orchardId);
    }

    this.cancelZoneOptionsLoad();
    const token = ++this.zoneOptionsToken;
    const contextGen = this.contextGeneration;
    this.activeEpoch.set(requestEpoch);
    this._zoneOptionsLoading.set(true);
    this._zoneOptionsError.set(null);

    try {
      const response = await this.executeLoad(
        orchardsGetZones(this.http, this.api.rootUrl, {
          orchardId,
          pageNumber: 1,
          pageSize: 50,
        }),
        'zoneOptions',
      );

      if (
        contextGen !== this.contextGeneration ||
        token !== this.zoneOptionsToken ||
        this._currentOrchardId() !== orchardId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      const items = response.body.items || [];
      const totalPages = response.body.metadata?.totalPages || 1;

      this._zoneOptions.set(items);
      this._zoneOptionsPage.set(1);
      this._zoneOptionsTotalPages.set(totalPages);
      this._zoneOptionsLoading.set(false);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen === this.contextGeneration &&
        token === this.zoneOptionsToken &&
        this._currentOrchardId() === orchardId
      ) {
        this._zoneOptionsLoading.set(false);
        const parsed = parseOrchardError(err);
        this._zoneOptionsError.set(parsed.detail || 'Failed to load zones for row management.');
      }
      throw err;
    }
  }

  /**
   * Loads next page of zone options and appends distinct items, preserving selected zone.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @returns {Promise<void>}
   */
  async loadMoreZoneOptions(orchardId: string): Promise<void> {
    if (this.activeEpoch() !== this.authService.sessionEpoch()) {
      this.resetState(orchardId);
      return;
    }
    if (
      this._zoneOptionsLoading() ||
      this._zoneOptionsPage() >= this._zoneOptionsTotalPages() ||
      this._currentOrchardId() !== orchardId
    ) {
      return;
    }

    this.cancelZoneOptionsLoad();
    const nextPage = this._zoneOptionsPage() + 1;
    const token = ++this.zoneOptionsToken;
    const contextGen = this.contextGeneration;
    const requestEpoch = this.authService.sessionEpoch();
    this.activeEpoch.set(requestEpoch);
    this._zoneOptionsLoading.set(true);

    try {
      const response = await this.executeLoad(
        orchardsGetZones(this.http, this.api.rootUrl, {
          orchardId,
          pageNumber: nextPage,
          pageSize: 50,
        }),
        'zoneOptions',
      );

      if (
        contextGen !== this.contextGeneration ||
        token !== this.zoneOptionsToken ||
        this._currentOrchardId() !== orchardId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      const existingIds = new Set(this._zoneOptions().map((z) => z.id));
      const incoming = (response.body.items || []).filter((z) => z.id && !existingIds.has(z.id));
      const totalPages = response.body.metadata?.totalPages || this._zoneOptionsTotalPages();

      this._zoneOptions.set([...this._zoneOptions(), ...incoming]);
      this._zoneOptionsPage.set(nextPage);
      this._zoneOptionsTotalPages.set(totalPages);
      this._zoneOptionsLoading.set(false);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen === this.contextGeneration &&
        token === this.zoneOptionsToken &&
        this._currentOrchardId() === orchardId
      ) {
        this._zoneOptionsLoading.set(false);
      }
      throw err;
    }
  }

  /**
   * Loads paginated planting rows for the selected zone.
   * Clears FarPositions warning on page change.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target zone UUID.
   * @param {number} pageIndex - 0-based page index.
   * @param {number} pageSize - Number of items per page.
   * @param {number} [expectedEpoch] - Optional caller session epoch guard.
   * @param {boolean} [observeOnly] - Whether to read without updating the current page or draft state.
   * @returns {Promise<PaginatedListOfPlantingRowDto>} Paginated list of rows.
   */
  async loadRows(
    orchardId: string,
    zoneId: string,
    pageIndex = this._pageIndex(),
    pageSize = this._pageSize(),
    expectedEpoch?: number,
    observeOnly = false,
  ): Promise<PaginatedListOfPlantingRowDto> {
    if (
      observeOnly &&
      (this._currentOrchardId() !== orchardId || this._selectedZoneId() !== zoneId)
    ) {
      throw new Error('STALE_REQUEST');
    }
    const requestEpoch = this.syncEpochOrReset(orchardId, zoneId);
    if (
      (expectedEpoch !== undefined && expectedEpoch !== requestEpoch) ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      throw new Error('STALE_REQUEST');
    }
    if (this.activeLoadSub) {
      this.activeLoadSub.unsubscribe();
      this.activeLoadSub = null;
    }

    // Clear FarPositions when changing page index or changing context
    if (
      !observeOnly &&
      (this._pageIndex() !== pageIndex ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId)
    ) {
      this._farPositions.set([]);
      this._hasFarPositions.set(false);
    }

    if (this._currentOrchardId() !== orchardId || this._selectedZoneId() !== zoneId) {
      this.cancelPendingDetailLoad();
      this.contextGeneration++;
      this.currentRequestToken++;
      this.detailRequestToken++;
      this.mutationRequestToken++;
      this._rows.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._selectedRow.set(null);
      this._selectedRowId.set(null);
      this.hasUnknownCreate = false;
      this._saveState.set('IDLE_PRISTINE');
      this._saveError.set(null);
      this._loadError.set(null);
      this._loadErrorTraceId.set(null);
      this._fieldErrors.set({});
      this._unmappedErrors.set([]);
      this._traceId.set(null);
    }

    const token = ++this.currentRequestToken;
    const contextGen = this.contextGeneration;
    this.activeEpoch.set(requestEpoch);
    this._currentOrchardId.set(orchardId);
    this._selectedZoneId.set(zoneId);
    this._isLoading.set(true);
    this._loadError.set(null);
    this._loadErrorTraceId.set(null);

    const pageNumber = pageIndex + 1;

    try {
      const response = await this.executeLoad(
        plantingRowsGetRows(this.http, this.api.rootUrl, {
          orchardId,
          zoneId,
          pageNumber,
          pageSize,
        }),
        'rows',
      );

      if (
        contextGen !== this.contextGeneration ||
        token !== this.currentRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      const body = response.body;
      if (
        !body ||
        !Array.isArray(body.items) ||
        !this.isValidPaginationMetadata(body.metadata) ||
        !body.items.every((item) => this.isValidRowDto(item, zoneId))
      ) {
        throw new Error('MALFORMED_ROW_LIST_RESPONSE');
      }

      if (!observeOnly) {
        this._rows.set(body.items);
        this._totalCount.set(body.metadata?.totalCount ?? 0);
        this._pageIndex.set(pageIndex);
        this._pageSize.set(pageSize);
      }
      this._isLoading.set(false);

      return body;
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen === this.contextGeneration &&
        token === this.currentRequestToken &&
        this._currentOrchardId() === orchardId &&
        this._selectedZoneId() === zoneId
      ) {
        this._isLoading.set(false);
        const parsed = parseOrchardError(err);
        if (parsed.isSessionDiscarded) {
          this.resetState();
        } else if (err instanceof Error && err.message === 'MALFORMED_ROW_LIST_RESPONSE') {
          this._loadError.set(
            'Contract violation: invalid planting row list received from server.',
          );
          this._loadErrorTraceId.set(null);
        } else {
          this._loadError.set(parsed.errorCode || parsed.detail || 'Failed to load planting rows.');
          this._loadErrorTraceId.set(parsed.traceId || null);
        }
      }
      throw err;
    }
  }

  /**
   * Loads full detail for a planting row, verifying DTO integrity.
   * Throws contract error if response is malformed.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target zone UUID.
   * @param {string} rowId - Target row UUID.
   * @param {object} [options] - Optional execution flags (applySelection, expectedEpoch).
   * @returns {Promise<PlantingRowDto>} Validated PlantingRowDto.
   */
  async loadRowDetail(
    orchardId: string,
    zoneId: string,
    rowId: string,
    options?: { applySelection?: boolean; expectedEpoch?: number },
  ): Promise<PlantingRowDto> {
    const requestEpoch = this.syncEpochOrReset(orchardId, zoneId);
    if (
      (options?.expectedEpoch !== undefined && options.expectedEpoch !== requestEpoch) ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      throw new Error('STALE_REQUEST');
    }
    this.cancelPendingDetailLoad();
    const applySelection = options?.applySelection ?? true;
    const contextGen = this.contextGeneration;
    const token = ++this.detailRequestToken;
    this.activeEpoch.set(requestEpoch);
    this._currentOrchardId.set(orchardId);
    this._selectedZoneId.set(zoneId);

    try {
      const response = await this.executeLoad(
        plantingRowsGetRow(this.http, this.api.rootUrl, { orchardId, zoneId, rowId }),
        'detail',
      );

      if (
        contextGen !== this.contextGeneration ||
        token !== this.detailRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      const dto = response.body;
      if (!this.isValidRowDto(dto, zoneId, rowId)) {
        this._loadError.set(
          'Contract violation: invalid planting row detail received from server.',
        );
        this._loadErrorTraceId.set(null);
        throw new Error('MALFORMED_ROW_DETAIL_RESPONSE');
      }

      if (applySelection) {
        this._selectedRow.set(dto);
        this._selectedRowId.set(dto.id ?? null);
      }
      return dto;
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen === this.contextGeneration &&
        token === this.detailRequestToken &&
        this._currentOrchardId() === orchardId &&
        this._selectedZoneId() === zoneId
      ) {
        const parsed = parseOrchardError(err);
        if (parsed.isSessionDiscarded) {
          this.resetState();
        } else if (err instanceof Error && err.message === 'MALFORMED_ROW_DETAIL_RESPONSE') {
          this._loadError.set(
            'Contract violation: invalid planting row detail received from server.',
          );
          this._loadErrorTraceId.set(null);
        } else {
          this._loadError.set(
            parsed.errorCode || parsed.detail || 'Failed to load planting row detail.',
          );
          this._loadErrorTraceId.set(parsed.traceId || null);
        }
      }
      throw err;
    }
  }

  /**
   * Creates a new planting row in the selected zone.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target zone UUID.
   * @param {object} draft - New row data including code, name, and LineString coordinates.
   * @param {number} [expectedEpoch] - Optional caller session epoch guard.
   * @param {RowMutationOptions} [options] - Mutation refresh options.
   * @returns {Promise<PlantingRowDto>} Created PlantingRowDto.
   */
  async createRow(
    orchardId: string,
    zoneId: string,
    draft: { rowName: string; coordinates: LineStringCoordinates },
    expectedEpoch?: number,
    options?: RowMutationOptions,
  ): Promise<PlantingRowDto> {
    const requestEpoch = this.ensureMutationSessionValid(orchardId, expectedEpoch);
    if (this._saveState() === 'SAVING_LOCKED' || this._saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Planting row mutation operation is currently locked.');
    }

    const contextGen = this.contextGeneration;
    const mutationToken = ++this.mutationRequestToken;
    this.activeEpoch.set(requestEpoch);
    this._currentOrchardId.set(orchardId);
    this._selectedZoneId.set(zoneId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    const body: CreatePlantingRowRequest = {
      rowName: draft.rowName.trim(),
      rowLineGeometry: {
        type: 'LineString',
        coordinates: draft.coordinates,
      },
    };

    let created: PlantingRowDto;
    try {
      const response = await firstValueFrom(
        plantingRowsCreateRow(this.http, this.api.rootUrl, { orchardId, zoneId, body }),
      );

      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      created = response.body;
      if (!this.isValidRowDto(created, zoneId)) {
        throw new Error('MALFORMED_ROW_CREATE_RESPONSE');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }
      this.handleMutationError(err);
      this.hasUnknownCreate = this._saveState() === 'UNKNOWN_OUTCOME_LOCKED';
      throw err;
    }

    // Refresh row list to include newly created row on page 0
    const policy = options?.refreshPolicy ?? 'paged';
    if (
      policy === 'paged' &&
      contextGen === this.contextGeneration &&
      this._currentOrchardId() === orchardId &&
      this._selectedZoneId() === zoneId &&
      mutationToken === this.mutationRequestToken
    ) {
      try {
        await this.loadRows(orchardId, zoneId, 0, this._pageSize(), requestEpoch);
      } catch {
        // Background list refresh failure does not fail the mutation
      }
    }

    if (
      contextGen !== this.contextGeneration ||
      mutationToken !== this.mutationRequestToken ||
      this._currentOrchardId() !== orchardId ||
      this._selectedZoneId() !== zoneId ||
      requestEpoch !== this.authService.sessionEpoch() ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      throw new Error('STALE_REQUEST');
    }

    this._saveState.set('SAVE_SUCCESS');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    return created;
  }

  /**
   * Updates an existing planting row's name and LineString geometry.
   * Performs runtime validation on FarPositions to ensure response integrity.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target zone UUID.
   * @param {string} rowId - Target row UUID.
   * @param {object} draft - Updated row data with name, coordinates, and rowVersion.
   * @param {number} [expectedEpoch] - Optional caller session epoch guard.
   * @param {RowMutationOptions} [options] - Mutation refresh options.
   * @returns {Promise<UpdatePlantingRowResponseDto>} Updated response DTO.
   */
  async updateRow(
    orchardId: string,
    zoneId: string,
    rowId: string,
    draft: { rowName: string; coordinates: LineStringCoordinates; rowVersion: string },
    expectedEpoch?: number,
    options?: RowMutationOptions,
  ): Promise<UpdatePlantingRowResponseDto> {
    const requestEpoch = this.ensureMutationSessionValid(orchardId, expectedEpoch);
    if (
      this._saveState() === 'SAVING_LOCKED' ||
      this._saveState() === 'UNKNOWN_OUTCOME_LOCKED' ||
      this._saveState() === 'CONFLICT_409'
    ) {
      throw new Error('Planting row mutation operation is currently locked.');
    }

    const contextGen = this.contextGeneration;
    const mutationToken = ++this.mutationRequestToken;
    this.activeEpoch.set(requestEpoch);
    this._currentOrchardId.set(orchardId);
    this._selectedZoneId.set(zoneId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    const body: UpdatePlantingRowRequest = {
      rowName: draft.rowName.trim(),
      rowLineGeometry: {
        type: 'LineString',
        coordinates: draft.coordinates,
      },
      rowVersion: draft.rowVersion,
    };

    let updated: UpdatePlantingRowResponseDto;
    let hasFar: boolean;
    let mappedFarPositions: FarPlantPosition[];
    try {
      const response = await firstValueFrom(
        plantingRowsUpdateRow(this.http, this.api.rootUrl, { orchardId, zoneId, rowId, body }),
      );

      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      updated = response.body;

      if (
        !updated ||
        typeof updated.hasFarPositions !== 'boolean' ||
        !this.isValidRowDto(updated, zoneId, rowId)
      ) {
        throw new Error('MALFORMED_ROW_UPDATE_RESPONSE');
      }

      // Runtime FarPositions consistency check (Plan §3.3.E)
      hasFar = updated.hasFarPositions === true;
      const farList = updated.farPositions;

      if (hasFar) {
        if (!Array.isArray(farList) || farList.length === 0) {
          throw new Error('MALFORMED_FAR_POSITIONS_RESPONSE');
        }

        const seenIds = new Set<string>();
        for (const pos of farList) {
          const ptGeom = pos?.coordinates;
          const ptCoords = ptGeom?.coordinates;
          if (
            !pos ||
            typeof pos.positionId !== 'string' ||
            !pos.positionId ||
            seenIds.has(pos.positionId) ||
            typeof pos.positionCode !== 'number' ||
            !Number.isFinite(pos.positionCode) ||
            pos.positionCode <= 0 ||
            typeof pos.distanceMeters !== 'number' ||
            !Number.isFinite(pos.distanceMeters) ||
            pos.distanceMeters <= 0 ||
            ptGeom?.type !== 'Point' ||
            !Array.isArray(ptCoords) ||
            ptCoords.length !== 2 ||
            typeof ptCoords[0] !== 'number' ||
            !Number.isFinite(ptCoords[0]) ||
            ptCoords[0] < -180 ||
            ptCoords[0] > 180 ||
            typeof ptCoords[1] !== 'number' ||
            !Number.isFinite(ptCoords[1]) ||
            ptCoords[1] < -90 ||
            ptCoords[1] > 90
          ) {
            throw new Error('MALFORMED_FAR_POSITIONS_ITEM');
          }
          seenIds.add(pos.positionId);
        }
      } else {
        if (
          farList !== undefined &&
          farList !== null &&
          (!Array.isArray(farList) || farList.length > 0)
        ) {
          throw new Error('MALFORMED_FAR_POSITIONS_RESPONSE');
        }
      }

      // Map verified FarPositions into client state
      mappedFarPositions =
        hasFar && Array.isArray(farList)
          ? farList.map((f) => ({
              positionId: f.positionId,
              positionCode: f.positionCode,
              distanceMeters: f.distanceMeters,
              coordinates: [f.coordinates.coordinates[0], f.coordinates.coordinates[1]],
            }))
          : [];
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }
      this.handleMutationError(err);
      throw err;
    }

    // Refresh row list to update displayed table row
    const policy = options?.refreshPolicy ?? 'paged';
    if (
      policy === 'paged' &&
      contextGen === this.contextGeneration &&
      this._currentOrchardId() === orchardId &&
      this._selectedZoneId() === zoneId &&
      mutationToken === this.mutationRequestToken
    ) {
      try {
        await this.loadRows(orchardId, zoneId, this._pageIndex(), this._pageSize(), requestEpoch);
      } catch {
        // Background list refresh failure does not fail the mutation
      }
    }

    if (
      contextGen !== this.contextGeneration ||
      mutationToken !== this.mutationRequestToken ||
      this._currentOrchardId() !== orchardId ||
      this._selectedZoneId() !== zoneId ||
      requestEpoch !== this.authService.sessionEpoch() ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      throw new Error('STALE_REQUEST');
    }

    this._farPositions.set(mappedFarPositions);
    this._hasFarPositions.set(hasFar);
    this._saveState.set('SAVE_SUCCESS');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    if (this._selectedRowId() === rowId) {
      this._selectedRow.set({
        id: updated.id,
        zoneId: updated.zoneId,
        rowName: updated.rowName,
        rowLineGeometry: updated.rowLineGeometry,
        rowVersion: updated.rowVersion,
      });
    }

    return updated;
  }

  /**
   * Deletes a planting row after confirmation.
   * Reconciles table pagination when deleting the last row on the current page.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target zone UUID.
   * @param {string} rowId - Target row UUID.
   * @param {string} rowVersion - Concurrency rowVersion token.
   * @param {number} [expectedEpoch] - Optional caller session epoch guard.
   * @returns {Promise<void>}
   */
  async deleteRow(
    orchardId: string,
    zoneId: string,
    rowId: string,
    rowVersion?: string,
    expectedEpoch?: number,
    options?: RowMutationOptions,
  ): Promise<void> {
    const requestEpoch = this.ensureMutationSessionValid(orchardId, expectedEpoch);
    if (this._saveState() === 'SAVING_LOCKED' || this._saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      throw new Error('Planting row mutation operation is currently locked.');
    }

    const contextGen = this.contextGeneration;
    const mutationToken = ++this.mutationRequestToken;
    this.activeEpoch.set(requestEpoch);
    this._currentOrchardId.set(orchardId);
    this._selectedZoneId.set(zoneId);
    this._saveState.set('SAVING_LOCKED');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);

    try {
      await firstValueFrom(
        plantingRowsDeleteRow(this.http, this.api.rootUrl, {
          orchardId,
          zoneId,
          rowId,
          rowVersion,
        }),
      );

      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw new Error('STALE_REQUEST');
      }

      if (this._selectedRowId() === rowId) {
        this._selectedRowId.set(null);
        this._selectedRow.set(null);
        this._farPositions.set([]);
        this._hasFarPositions.set(false);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'STALE_REQUEST') {
        throw err;
      }
      if (
        contextGen !== this.contextGeneration ||
        mutationToken !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        throw err;
      }
      this.handleMutationError(err);
      throw err;
    }

    // Reconcile pagination if active orchard & zone match
    const policy = options?.refreshPolicy ?? 'paged';
    if (
      policy === 'paged' &&
      contextGen === this.contextGeneration &&
      this._currentOrchardId() === orchardId &&
      this._selectedZoneId() === zoneId &&
      mutationToken === this.mutationRequestToken
    ) {
      try {
        let targetPageIndex = this._pageIndex();
        if (this._rows().length <= 1 && targetPageIndex > 0) {
          targetPageIndex--;
        }
        await this.loadRows(orchardId, zoneId, targetPageIndex, this._pageSize(), requestEpoch);
      } catch {
        // Background list refresh failure does not fail the mutation
      }
    }

    if (
      contextGen !== this.contextGeneration ||
      mutationToken !== this.mutationRequestToken ||
      this._currentOrchardId() !== orchardId ||
      this._selectedZoneId() !== zoneId ||
      requestEpoch !== this.authService.sessionEpoch() ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      throw new Error('STALE_REQUEST');
    }

    this._saveState.set('SAVE_SUCCESS');
    this._saveError.set(null);
    this._fieldErrors.set({});
    this._unmappedErrors.set([]);
    this._traceId.set(null);
  }

  /**
   * Reconciles unknown outcome by re-fetching planting rows.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target zone UUID.
   * @param {number} [expectedEpoch] - Optional caller session epoch guard.
   * @returns {Promise<void>}
   */
  async reconcileUnknown(orchardId: string, zoneId: string, expectedEpoch?: number): Promise<void> {
    const requestEpoch = this.ensureMutationSessionValid(orchardId, expectedEpoch);
    if (this._currentOrchardId() !== orchardId || this._selectedZoneId() !== zoneId) {
      if (this.hasUnknownCreate) throw new Error('STALE_REQUEST');
      this.contextGeneration++;
      this.currentRequestToken++;
      this.detailRequestToken++;
      this.mutationRequestToken++;
      this._currentOrchardId.set(orchardId);
      this._selectedZoneId.set(zoneId);
    }
    const contextGen = this.contextGeneration;
    const token = ++this.mutationRequestToken;
    this.activeEpoch.set(requestEpoch);

    try {
      await this.loadRows(orchardId, zoneId, this._pageIndex(), this._pageSize(), requestEpoch);
      if (
        contextGen !== this.contextGeneration ||
        token !== this.mutationRequestToken ||
        this._currentOrchardId() !== orchardId ||
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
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
        this._selectedZoneId() !== zoneId ||
        requestEpoch !== this.authService.sessionEpoch() ||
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
   * Computes a non-mutating server preview of auto-generated planting rows and positions
   * for an empty zone without changing row-editor inline save state.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target empty zone UUID.
   * @param {AutoGenerateZoneLayoutRequest} body - Auto-layout generation parameters.
   * @returns {Promise<AutoGenerateZoneLayoutPreviewResponse>} Preview rows, positions, and zone row version.
   */
  async previewAutoGenerateLayout(
    orchardId: string,
    zoneId: string,
    body: AutoGenerateZoneLayoutRequest,
  ): Promise<AutoGenerateZoneLayoutPreviewResponse> {
    this.ensureMutationSessionValid(orchardId);
    const response = await firstValueFrom(
      plantingRowsPreviewAutoGenerateLayout(
        this.http,
        this.api.rootUrl,
        { orchardId, zoneId, body },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      ),
    );
    return response.body;
  }

  /**
   * Persists auto-generated planting rows and plant positions inside an empty zone.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target empty zone UUID.
   * @param {AutoGenerateZoneLayoutRequest} body - Auto-layout parameters including `zoneRowVersion`.
   * @returns {Promise<AutoGenerateZoneLayoutResponse>} Created rows summary and updated row version.
   */
  async autoGenerateLayout(
    orchardId: string,
    zoneId: string,
    body: AutoGenerateZoneLayoutRequest,
  ): Promise<AutoGenerateZoneLayoutResponse> {
    this.ensureMutationSessionValid(orchardId);
    const response = await firstValueFrom(
      plantingRowsAutoGenerateLayout(
        this.http,
        this.api.rootUrl,
        { orchardId, zoneId, body },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      ),
    );
    return response.body;
  }

  /**
   * Copies planting row and position geometry from a historical layout version's zone into an empty live zone.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @param {string} zoneId - Target empty live zone UUID.
   * @param {CopyZoneLayoutFromVersionRequest} body - Version, source zone, includePositions flag, and zoneRowVersion.
   * @returns {Promise<AutoGenerateZoneLayoutResponse>} Created rows summary and updated row version.
   */
  async copyLayoutFromVersion(
    orchardId: string,
    zoneId: string,
    body: CopyZoneLayoutFromVersionRequest,
  ): Promise<AutoGenerateZoneLayoutResponse> {
    this.ensureMutationSessionValid(orchardId);
    const response = await firstValueFrom(
      plantingRowsCopyLayoutFromVersion(
        this.http,
        this.api.rootUrl,
        { orchardId, zoneId, body },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      ),
    );
    return response.body;
  }

  /**
   * Maps mutation errors to safe-save states and validation messages.
   * Differentiates controlled business errors (status 500 with recognized code)
   * from unknown transport drops (status 0 or generic 500 without error code).
   *
   * @param {unknown} err - Error thrown by mutation request.
   */
  public handleMutationError(err: unknown): void {
    if (
      err instanceof Error &&
      (err.message === 'MALFORMED_FAR_POSITIONS_RESPONSE' ||
        err.message === 'MALFORMED_FAR_POSITIONS_ITEM' ||
        err.message === 'MALFORMED_ROW_UPDATE_RESPONSE' ||
        err.message === 'MALFORMED_ROW_CREATE_RESPONSE')
    ) {
      this._saveState.set('UNKNOWN_OUTCOME_LOCKED');
      this._saveError.set('Contract violation: server returned an invalid or malformed response.');
      return;
    }

    const parsed = parseOrchardError(err);
    if (parsed.isSessionDiscarded) {
      this.resetState();
      return;
    }

    this._traceId.set(parsed.traceId || null);

    // Controlled RFC 9457 business errors returned with status 500 trigger rollback, not transport lock
    if (parsed.status >= 500 && parsed.errorCode === 'PlantingRow.DistanceCalculationFailed') {
      this._saveState.set('EDITING_DIRTY');
      this._saveError.set(
        parsed.errorCode ||
          parsed.detail ||
          'Distance calculation failed while updating planting row.',
      );
      return;
    }

    if (parsed.status === 0 || parsed.status >= 500) {
      this._saveState.set('UNKNOWN_OUTCOME_LOCKED');
      this._saveError.set(
        'Server connection interrupted or unavailable. Your draft is preserved, but saving is locked to prevent duplicate changes.',
      );
    } else if (parsed.status === 409) {
      if (parsed.errorCode === 'Common.ConcurrencyConflict') {
        this._saveState.set('CONFLICT_409');
        this._saveError.set(
          'The planting row was updated by another session. Please reload to review the latest state.',
        );
      } else if (parsed.errorCode === 'PlantingRow.NameAlreadyExists') {
        this._saveState.set('BUSINESS_ERROR_409');
        this._fieldErrors.set({ rowName: ['This name is already in use.'] });
        this._saveError.set('This name is already in use.');
      } else {
        this._saveState.set('BUSINESS_ERROR_409');
        this._saveError.set(parsed.errorCode || 'Conflict while mutating planting row.');
      }
    } else if (parsed.status === 400) {
      this._saveState.set('EDITING_DIRTY');
      this._fieldErrors.set(parsed.fieldErrors || {});
      this._unmappedErrors.set(parsed.unmappedErrors || []);
      const firstMsg =
        parsed.validationErrors && parsed.validationErrors.length > 0
          ? resolveValidationErrorText(parsed.validationErrors[0])
          : null;
      const codeMsg = parsed.errorCode
        ? resolveValidationErrorText({ code: parsed.errorCode })
        : null;
      const fallbackMsg =
        parsed.detail &&
        (!parsed.validationErrors || parsed.validationErrors.length === 0) &&
        !parsed.errorCode
          ? parsed.detail
          : 'Submitted data is invalid.';
      this._saveError.set(firstMsg || codeMsg || fallbackMsg);
    } else {
      this._saveState.set('BUSINESS_ERROR_409');
      this._saveError.set(
        parsed.errorCode || parsed.detail || 'Validation error while saving planting row.',
      );
    }
  }

  private ensureMutationSessionValid(orchardId: string, expectedEpoch?: number): number {
    const currentEpoch = this.authService.sessionEpoch();
    const isAuthValid =
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner';

    if (!isAuthValid || this.activeEpoch() !== currentEpoch) {
      this.sessionInvalidated = true;
      this.resetState(null);
      throw new Error('STALE_REQUEST');
    }

    if (
      this.sessionInvalidated ||
      (expectedEpoch !== undefined && expectedEpoch !== currentEpoch) ||
      (this._currentOrchardId() !== null && this._currentOrchardId() !== orchardId)
    ) {
      throw new Error('STALE_REQUEST');
    }

    return currentEpoch;
  }

  private syncEpochOrReset(orchardId: string, zoneId?: string): number {
    const currentEpoch = this.authService.sessionEpoch();
    const isAuthValid =
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner';

    if (this.activeEpoch() !== currentEpoch) {
      this.resetState(isAuthValid ? orchardId : null);
      if (isAuthValid && zoneId !== undefined) {
        this._selectedZoneId.set(zoneId);
      }
    }
    if (isAuthValid) {
      this.sessionInvalidated = false;
    }
    return currentEpoch;
  }

  private isValidPaginationMetadata(
    meta:
      | {
          pageNumber?: number;
          pageSize?: number;
          totalCount?: number;
          totalPages?: number;
          hasPreviousPage?: boolean;
          hasNextPage?: boolean;
        }
      | null
      | undefined,
  ): boolean {
    if (!meta || typeof meta !== 'object') {
      return false;
    }
    return (
      typeof meta.pageNumber === 'number' &&
      Number.isInteger(meta.pageNumber) &&
      meta.pageNumber >= 1 &&
      typeof meta.pageSize === 'number' &&
      Number.isInteger(meta.pageSize) &&
      meta.pageSize >= 1 &&
      typeof meta.totalCount === 'number' &&
      Number.isInteger(meta.totalCount) &&
      meta.totalCount >= 0 &&
      typeof meta.totalPages === 'number' &&
      Number.isInteger(meta.totalPages) &&
      meta.totalPages >= 0 &&
      typeof meta.hasPreviousPage === 'boolean' &&
      typeof meta.hasNextPage === 'boolean'
    );
  }

  private isValidRowDto(
    dto: PlantingRowDto | UpdatePlantingRowResponseDto | null | undefined,
    expectedZoneId: string,
    expectedRowId?: string,
  ): dto is PlantingRowDto {
    if (!dto || typeof dto !== 'object') {
      return false;
    }
    const geom = dto.rowLineGeometry;
    const coords = geom?.coordinates;
    const isGeomValid =
      geom?.type === 'LineString' &&
      Array.isArray(coords) &&
      coords.length >= 2 &&
      coords.every(
        (pt) =>
          Array.isArray(pt) &&
          pt.length === 2 &&
          typeof pt[0] === 'number' &&
          Number.isFinite(pt[0]) &&
          pt[0] >= -180 &&
          pt[0] <= 180 &&
          typeof pt[1] === 'number' &&
          Number.isFinite(pt[1]) &&
          pt[1] >= -90 &&
          pt[1] <= 90,
      ) &&
      coords.some((pt, idx) => idx > 0 && (pt[0] !== coords[0][0] || pt[1] !== coords[0][1]));

    return Boolean(
      typeof dto.id === 'string' &&
      dto.id.length > 0 &&
      (!expectedRowId || dto.id === expectedRowId) &&
      dto.zoneId === expectedZoneId &&
      typeof dto.rowName === 'string' &&
      dto.rowName.length > 0 &&
      typeof dto.rowVersion === 'string' &&
      dto.rowVersion.length > 0 &&
      isGeomValid,
    );
  }

  private executeLoad<T>(
    source$: Observable<T>,
    slot: 'rows' | 'zoneOptions' | 'detail',
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const sub = source$.subscribe({
        next: (val) => {
          settled = true;
          this.clearLoadSlot(slot, sub);
          resolve(val);
        },
        error: (err: unknown) => {
          settled = true;
          this.clearLoadSlot(slot, sub);
          reject(err);
        },
      });
      sub.add(() => {
        if (!settled) {
          settled = true;
          reject(new Error('STALE_REQUEST'));
        }
      });
      this.assignLoadSlot(slot, sub);
    });
  }

  private assignLoadSlot(slot: 'rows' | 'zoneOptions' | 'detail', sub: Subscription): void {
    if (slot === 'rows') {
      this.activeLoadSub = sub;
    } else if (slot === 'zoneOptions') {
      this.activeZoneOptionsSub = sub;
    } else {
      this.activeDetailSub = sub;
    }
  }

  private clearLoadSlot(slot: 'rows' | 'zoneOptions' | 'detail', sub: Subscription): void {
    if (slot === 'rows' && this.activeLoadSub === sub) {
      this.activeLoadSub = null;
    } else if (slot === 'zoneOptions' && this.activeZoneOptionsSub === sub) {
      this.activeZoneOptionsSub = null;
    } else if (slot === 'detail' && this.activeDetailSub === sub) {
      this.activeDetailSub = null;
    }
  }

  private cancelPendingLoad(): void {
    if (this.activeLoadSub) {
      this.activeLoadSub.unsubscribe();
      this.activeLoadSub = null;
    }
    if (this.activeDetailSub) {
      this.activeDetailSub.unsubscribe();
      this.activeDetailSub = null;
    }
  }

  private cancelZoneOptionsLoad(): void {
    if (this.activeZoneOptionsSub) {
      this.activeZoneOptionsSub.unsubscribe();
      this.activeZoneOptionsSub = null;
    }
  }
}
