import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { computed, effect, inject, Injectable, OnDestroy, signal, untracked } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { AuthService } from '@core/auth/auth.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  LineStringCoordinates,
  Position2D,
  SafeSaveState,
  isLineStringCoordinates,
  toPosition2D,
} from './models/orchard-geo.model';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardRowService } from './services/orchard-row.service';
import {
  formatOrchardToastError,
  parseOrchardError,
} from '@core/orchard-context/utils/orchard-error.util';
import {
  PeerPlantingRowLine,
  areLineStringsEqual,
  calculateLineStringLengthMeters,
  deepCloneLineString,
  isStructurallyValidLineString,
  validatePlantingRowGeometry,
} from './utils/orchard-geo.util';
import { PlantingRowCanonicalUtil } from './utils/planting-row-canonical.util';
import { OrchardZoneCoordinator } from './orchard-zone.coordinator';

export type RowCoordinatorMode = 'VIEW' | 'CREATE' | 'EDIT';
export type ActiveRowOperationKind =
  'MUTATION_CREATE' | 'MUTATION_EDIT' | 'MUTATION_DELETE' | 'RECONCILE';

interface UndoSnapshot {
  readonly vertices: CanonicalVertex[];
  readonly selectedVertexIndex: number | null;
}

interface RowsRequestToken {
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly rowsRequestGen: number;
}

interface DetailRequestToken {
  readonly orchardId: string;
  readonly zoneId: string;
  readonly rowId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly detailRequestGen: number;
}

interface ActiveRowOperationToken {
  readonly id: number;
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly localRequestGen: number;
  serviceGen: number;
  readonly serviceOrchardId: string;
  readonly serviceZoneId: string;
  readonly kind: ActiveRowOperationKind;
  readonly targetRowId?: string;
  readonly initialRowVersion?: string;
  readonly submittedSnapshot: {
    readonly rowName?: string;
    readonly coordinates: LineStringCoordinates;
    readonly rowVersion?: string;
  };
}

interface UnknownRowOperation {
  readonly operationId: number;
  readonly kind: 'CREATE' | 'UPDATE' | 'DELETE';
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly localRequestGen: number;
  readonly serviceGen: number;
  readonly targetRowId?: string;
  readonly initialRowVersion?: string;
  readonly submittedSnapshot: {
    readonly rowName?: string;
    readonly coordinates: LineStringCoordinates;
    readonly rowVersion?: string;
  };
}

interface ConflictRowOperation {
  readonly operationId: number;
  readonly kind: 'UPDATE' | 'DELETE';
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly serviceGen: number;
  readonly targetRowId: string;
  readonly initialRowVersion?: string;
  readonly submittedSnapshot: {
    readonly rowName?: string;
    readonly coordinates: LineStringCoordinates;
    readonly rowVersion?: string;
  };
}

export interface RowUnknownObservation {
  readonly candidates?: readonly { id: string; name: string }[];
  readonly error?: string;
  readonly traceId?: string;
  readonly observationId: string;
  readonly rowId?: string;
  readonly candidateRow: PlantingRowDto | null;
  readonly isAbsent: boolean;
  readonly isTruncated?: boolean;
}

export interface RowConflictObservation {
  readonly observationId: string;
  readonly rowId: string;
  readonly latestDetail: PlantingRowDto | null;
  readonly isAbsent: boolean;
}

interface RowUnknownObservationInternal {
  readonly candidates?: readonly { id: string; name: string }[];
  readonly error?: string;
  readonly traceId?: string;
  readonly observationId: string;
  readonly operationId: number;
  readonly kind: 'CREATE' | 'UPDATE' | 'DELETE';
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly serviceGen: number;
  readonly serviceOrchardId: string | null;
  readonly serviceZoneId: string | null;
  readonly readGen: number;
  readonly rowId?: string;
  readonly candidateRow: PlantingRowDto | null;
  readonly isAbsent: boolean;
  readonly isTruncated?: boolean;
}

interface RowConflictObservationInternal {
  readonly observationId: string;
  readonly operationId: number;
  readonly kind: 'UPDATE' | 'DELETE';
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly serviceGen: number;
  readonly serviceOrchardId: string | null;
  readonly serviceZoneId: string | null;
  readonly readGen: number;
  readonly targetRowId: string;
  readonly latestDetail: PlantingRowDto | null;
  readonly isAbsent: boolean;
}

type InternalObservation = RowUnknownObservationInternal | RowConflictObservationInternal;
type InternalOperation = UnknownRowOperation | ConflictRowOperation;

interface PageLoadResult {
  readonly success: boolean;
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly serviceGen: number;
  readonly rowsRequestGen: number;
  readonly pageIndex: number;
  readonly totalPages: number;
  readonly totalCount: number;
  readonly items: PlantingRowDto[];
  readonly isAuthoritative: boolean;
}

interface PostSaveRecoveryRecord {
  readonly id: number;
  readonly orchardId: string;
  readonly zoneId: string;
  readonly epoch: number;
  readonly contextGen: number;
  readonly readGen: number;
  readonly targetRowId: string | null;
  readonly rowVersion: string | undefined;
}

function deepCloneCanonical(vertices: readonly CanonicalVertex[]): CanonicalVertex[] {
  return vertices.map((v) => ({ id: v.id, lon: v.lon, lat: v.lat }));
}

function deepCloneFarPositions(positions: readonly FarPlantPosition[]): FarPlantPosition[] {
  return positions.map((p) => {
    const coords: Position2D = [p.coordinates[0], p.coordinates[1]];
    return {
      positionId: p.positionId,
      positionCode: p.positionCode,
      distanceMeters: p.distanceMeters,
      coordinates: coords,
    };
  });
}

function deepClonePlantingRow(dto: PlantingRowDto | null): PlantingRowDto | null {
  if (!dto) {
    return null;
  }
  return {
    ...dto,
    rowLineGeometry: dto.rowLineGeometry
      ? {
          type: dto.rowLineGeometry.type,
          coordinates: deepCloneLineString(dto.rowLineGeometry.coordinates ?? []),
        }
      : undefined,
  };
}

function deepClonePlantingRows(items: readonly PlantingRowDto[]): PlantingRowDto[] {
  const result: PlantingRowDto[] = [];
  for (const item of items) {
    const cloned = deepClonePlantingRow(item);
    if (cloned) {
      result.push(cloned);
    }
  }
  return result;
}

function isPageIndexValid(pageIndex: number, totalPages: number): boolean {
  if (totalPages === 0) {
    return pageIndex === 0;
  }
  return pageIndex >= 0 && pageIndex < totalPages;
}

/**
 * Coordinator managing Planting Row spatial pagination, selection, authoritative detail loading,
 * local draft editing, canonical vertex preservation, and undo history for the unified orchard map workspace (UC-035).
 */
@Injectable()
export class OrchardRowCoordinator implements OnDestroy {
  private readonly rowService = inject(OrchardRowService);
  private readonly zoneCoordinator = inject(OrchardZoneCoordinator);
  private readonly authService = inject(AuthService);
  private readonly contextService = inject(OrchardContextService);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });

  private readonly _isDestroyed = signal<boolean>(false);
  private _contextGeneration = 0;
  private _rowsRequestGen = 0;
  private _detailRequestGen = 0;
  private _vertexIdCounter = 0;
  private readonly _activeEpoch = signal<number>(this.authService.sessionEpoch());

  private readonly _currentOrchardId = signal<string | null>(null);
  private readonly _selectedZoneId = signal<string | null>(null);
  private _requestedOrchardId: string | null = null;
  private _requestedZoneId: string | null = null;
  private readonly _requestedPageIndex = signal<number>(0);

  private _lastCapturedRowsServiceGen: number | null = null;
  private _lastCapturedDetailServiceGen: number | null = null;
  private _lastCapturedOrchardId: string | null = null;
  private _lastCapturedZoneId: string | null = null;

  // Pagination & List state
  private readonly _rows = signal<PlantingRowDto[]>([]);
  private readonly _totalCount = signal<number>(0);
  private readonly _pageIndex = signal<number>(0);
  private readonly _pageSize = signal<number>(20);
  private readonly _isLoadingRows = signal<boolean>(false);
  private readonly _rowsError = signal<string | null>(null);
  private readonly _isPageAuthoritative = signal<boolean>(false);

  // Selection & Authoritative Detail state
  private readonly _selectedRowId = signal<string | null>(null);
  private _selectedMapRowId: string | null = null;
  private readonly _selectedRowDetail = signal<PlantingRowDto | null>(null);
  private readonly _rowVersion = signal<string | undefined>(undefined);
  private readonly _isLoadingDetail = signal<boolean>(false);
  private readonly _detailError = signal<string | null>(null);

  // Draft / Mode state
  private readonly _mode = signal<RowCoordinatorMode>('VIEW');
  private readonly _formRowName = signal<string>('');
  private readonly _draftCoords = signal<LineStringCoordinates>([]);
  private readonly _draftCanonical = signal<CanonicalVertex[]>([]);
  private readonly _selectedVertexIndex = signal<number | null>(null);
  private readonly _undoStack = signal<UndoSnapshot[]>([]);
  private readonly _originalSavedBaseline = signal<LineStringCoordinates | null>(null);
  private readonly _externalZonePeerRows = signal<readonly PeerPlantingRowLine[] | null>(null);

  // Far Positions
  private readonly _farPositions = signal<FarPlantPosition[]>([]);
  private readonly _hasFarPositions = signal<boolean>(false);

  // Mutation, Operation & Observation state
  private readonly _activeOperation = signal<ActiveRowOperationToken | null>(null);
  private readonly _unknownOperation = signal<UnknownRowOperation | null>(null);
  private readonly _conflictOperation = signal<ConflictRowOperation | null>(null);
  private readonly _unknownObservation = signal<RowUnknownObservationInternal | null>(null);
  private readonly _conflictObservation = signal<RowConflictObservationInternal | null>(null);
  private _postSaveRecovery: PostSaveRecoveryRecord | null = null;
  private _postSaveRecoveryCounter = 0;
  private _farPositionsRowId: string | null = null;
  private _farPositionsRowVersion: string | null = null;
  private _operationIdCounter = 0;
  private _observationIdCounter = 0;

  /**
   * Whether active orchard, session, role ownership, and complete-zone membership are valid.
   */
  readonly isContextValid = computed<boolean>(() => {
    if (this._isDestroyed()) {
      return false;
    }
    const state = this.authService.sessionState();
    const role = this.authService.currentRole();
    const epoch = this.authService.sessionEpoch();
    const contextOrchardId = this.contextService.orchardId();
    const localOrchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();

    if (
      state !== 'authenticated' ||
      role !== 'OrchardOwner' ||
      epoch !== this._activeEpoch() ||
      contextOrchardId === null ||
      localOrchardId === null ||
      contextOrchardId !== localOrchardId ||
      zoneId === null
    ) {
      return false;
    }

    const zoneOrchardId = this.zoneCoordinator.currentOrchardId();
    if (zoneOrchardId !== localOrchardId || !this.zoneCoordinator.isAllZonesComplete()) {
      return false;
    }

    return this.zoneCoordinator.allZones().some((z) => z.id === zoneId);
  });

  /** Current active orchard ID */
  readonly currentOrchardId = computed<string | null>(() =>
    this.isContextValid() ? this._currentOrchardId() : null,
  );

  /** Currently selected zone ID */
  readonly selectedZoneId = computed<string | null>(() =>
    this.isContextValid() ? this._selectedZoneId() : null,
  );

  /** Total count of rows across all pages in the selected zone */
  readonly totalCount = computed<number>(() => (this.isContextValid() ? this._totalCount() : 0));

  /** Current 0-based page index */
  readonly pageIndex = computed<number>(() => (this.isContextValid() ? this._pageIndex() : 0));

  /** Items per page */
  readonly pageSize = computed<number>(() => (this.isContextValid() ? this._pageSize() : 20));

  /** Loading indicator for planting rows list */
  readonly isLoadingRows = computed<boolean>(() =>
    this.isContextValid() ? this._isLoadingRows() : false,
  );

  /** Error message from loading planting rows list */
  readonly rowsError = computed<string | null>(() =>
    this.isContextValid() ? this._rowsError() : null,
  );

  /** UUID of currently selected row */
  readonly selectedRowId = computed<string | null>(() =>
    this.isContextValid() ? this._selectedRowId() : null,
  );

  /** Authoritative row version concurrency token */
  readonly rowVersion = computed<string | undefined>(() =>
    this.isContextValid() ? this._rowVersion() : undefined,
  );

  /** Loading indicator for single row detail */
  readonly isLoadingDetail = computed<boolean>(() =>
    this.isContextValid() ? this._isLoadingDetail() : false,
  );

  /** Error message from loading single row detail */
  readonly detailError = computed<string | null>(() =>
    this.isContextValid() ? this._detailError() : null,
  );

  /** Current coordinator interaction mode */
  readonly mode = computed<RowCoordinatorMode>(() =>
    this.isContextValid() ? this._mode() : 'VIEW',
  );

  /** Whether coordinator is in an active edit or create state */
  readonly isEditing = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    const m = this._mode();
    return m === 'CREATE' || m === 'EDIT';
  });

  /** Row name input in create or edit */
  readonly formRowName = computed<string>(() => (this.isContextValid() ? this._formRowName() : ''));

  /** Index of the currently selected vertex for coordinate inspection */
  readonly selectedVertexIndex = computed<number | null>(() =>
    this.isContextValid() ? this._selectedVertexIndex() : null,
  );

  /** Whether undo operation is currently available */
  readonly canUndo = computed<boolean>(() => {
    return (
      this.isContextValid() &&
      this.isEditing() &&
      this._undoStack().length > 0 &&
      !this.isSaveLocked() &&
      !this.isOperationPending()
    );
  });

  /** Length in meters of the saved geometry in VIEW or the working draft when editing. */
  readonly lengthMeters = computed<number>(() => {
    if (!this.isContextValid()) {
      return 0;
    }
    const coords =
      this._mode() === 'VIEW'
        ? this._selectedRowDetail()?.rowLineGeometry?.coordinates
        : this._draftCoords();
    return isLineStringCoordinates(coords) ? calculateLineStringLengthMeters(coords) : 0;
  });

  /** Whether there are far plant positions warnings */
  readonly hasFarPositions = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    const detail = this._selectedRowDetail();
    if (
      !detail ||
      !detail.id ||
      detail.id !== this._farPositionsRowId ||
      detail.rowVersion !== this._farPositionsRowVersion
    ) {
      return false;
    }
    return this._hasFarPositions();
  });

  /** Save state from row service, masked by context validity */
  readonly saveState = computed<SafeSaveState>(() =>
    this.isContextValid() ? this.rowService.saveState() : 'IDLE_PRISTINE',
  );

  /** Whether safe-save state machine is currently locked */
  readonly isSaveLocked = computed<boolean>(() => {
    const s = this.saveState();
    return s === 'SAVING_LOCKED' || s === 'UNKNOWN_OUTCOME_LOCKED' || s === 'CONFLICT_409';
  });

  /** Whether an asynchronous mutation operation is pending */
  readonly isOperationPending = computed<boolean>(() =>
    this.isContextValid() ? this._activeOperation() !== null : false,
  );

  /** Active operation kind currently in flight, or null */
  readonly activeOperationKind = computed<ActiveRowOperationKind | null>(() => {
    if (!this.isContextValid()) {
      return null;
    }
    const op = this._activeOperation();
    return op ? op.kind : null;
  });

  /** Whether current state represents an unknown outcome locking write mutations */
  readonly hasUnknownOutcome = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    return this.saveState() === 'UNKNOWN_OUTCOME_LOCKED' || this._unknownOperation() !== null;
  });

  /** Whether current state represents a 409 concurrency conflict */
  readonly hasConflict = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    return this.saveState() === 'CONFLICT_409' || this._conflictObservation() !== null;
  });

  /**
   * Additive read-only masked public fact indicating whether the current page is authoritative.
   * Returns false synchronously when context, auth, role, or complete-zone membership is invalid.
   */
  readonly isPageAuthoritative = computed<boolean>(() =>
    this.isContextValid() ? this._isPageAuthoritative() : false,
  );

  /**
   * Evaluates raw unmasked service state and active operations/observations to determine
   * if there is an unresolved locked mutation intent (saving, unknown outcome, or 409 conflict).
   * Used by user-initiated transitions to prevent bypassing locks during temporary Zone incompleteness.
   *
   * @returns {boolean} True if there is an active lock or pending intent.
   */
  private hasLockedIntent(): boolean {
    const s = this.rowService.saveState();
    return (
      s === 'SAVING_LOCKED' ||
      s === 'UNKNOWN_OUTCOME_LOCKED' ||
      s === 'CONFLICT_409' ||
      this._unknownOperation() !== null ||
      this._conflictOperation() !== null ||
      this._activeOperation() !== null
    );
  }

  private readonly effectiveZonePeerRows = computed<readonly PeerPlantingRowLine[]>(() => {
    const byId = new Map<string, PeerPlantingRowLine>();
    for (const peer of this._externalZonePeerRows() ?? []) {
      if (peer.id && isLineStringCoordinates(peer.coordinates)) {
        byId.set(peer.id, peer);
      }
    }
    const zoneId = this._selectedZoneId();
    for (const row of this._rows()) {
      const coords = row.rowLineGeometry?.coordinates;
      if (!row.id || (zoneId && row.zoneId && row.zoneId !== zoneId)) {
        continue;
      }
      if (isLineStringCoordinates(coords)) {
        byId.set(row.id, {
          id: row.id,
          rowName: row.rowName ?? '',
          coordinates: coords,
        });
      }
    }
    return Array.from(byId.values());
  });

  /**
   * Real-time geometry validation of the current planting row draft, including
   * self-intersection and peer-row crossing/overlap checks within the active zone.
   */
  readonly draftValidation = computed<GeometryValidationResult | null>(() => {
    if (!this.isContextValid() || !this.isEditing() || this._draftCoords().length === 0) {
      return null;
    }
    const excludeId = this._mode() === 'EDIT' ? this._selectedRowId() : null;
    return validatePlantingRowGeometry(
      this._draftCoords(),
      this.effectiveZonePeerRows(),
      excludeId,
    );
  });

  /**
   * Dual-layer geometry validation checking structural finite 2D representation,
   * WGS84 range bounds, non-self-intersection, and non-overlap against zone peer rows.
   */
  readonly isGeometryValid = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    const coords = this._draftCoords();
    const excludeId = this._mode() === 'EDIT' ? this._selectedRowId() : null;
    return (
      isStructurallyValidLineString(coords) &&
      validatePlantingRowGeometry(coords, this.effectiveZonePeerRows(), excludeId).isValid
    );
  });

  /** Whether the current form inputs satisfy mode-specific validation */
  readonly isFormValid = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    const m = this._mode();
    if (m === 'CREATE') {
      return this._formRowName().trim().length > 0;
    }
    if (m === 'EDIT') {
      const detail = this._selectedRowDetail();
      const token = this._rowVersion();
      return (
        this._formRowName().trim().length > 0 &&
        detail !== null &&
        token !== undefined &&
        detail.rowVersion === token &&
        detail.id === this._selectedRowId() &&
        detail.zoneId === this._selectedZoneId()
      );
    }
    return false;
  });

  /**
   * Internal content predicate evaluating whether working draft differs from baseline.
   * Does not depend on public privacy masking.
   *
   * @returns {boolean} True if draft has modified content.
   */
  private hasDirtyContent(): boolean {
    const m = this._mode();
    if (m === 'VIEW') {
      return false;
    }
    if (m === 'CREATE') {
      return this._formRowName().trim().length > 0 || this._draftCoords().length > 0;
    }
    if (m === 'EDIT') {
      const originalName = (this._selectedRowDetail()?.rowName ?? '').trim();
      const isNameChanged = this._formRowName().trim() !== originalName;
      const isCoordsChanged = !areLineStringsEqual(
        this._draftCoords(),
        this._originalSavedBaseline() ?? [],
      );
      return isNameChanged || isCoordsChanged;
    }
    return false;
  }

  /**
   * Content fact determining whether the working draft differs from original baseline.
   * Functions independently from save locks, but masked when context is invalid.
   */
  readonly isDirty = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    return this.hasDirtyContent();
  });

  /** Local eligibility checking whether the current draft can be submitted */
  readonly canSave = computed<boolean>(() => {
    return (
      this.isContextValid() &&
      !this.isSaveLocked() &&
      !this.isOperationPending() &&
      !this._isLoadingRows() &&
      !this._isLoadingDetail() &&
      this.isEditing() &&
      this.isDirty() &&
      this.isFormValid() &&
      this.isGeometryValid() &&
      this._isPageAuthoritative()
    );
  });

  constructor() {
    // Lifecycle driver 1: Auth session, role, and context orchard switch
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();
      const contextOrchardId = this.contextService.orchardId();

      if (state !== 'authenticated' || role !== 'OrchardOwner') {
        if (this._currentOrchardId() !== null) {
          untracked(() => this.invalidateAndClearState());
        }
      } else if (epoch !== this._activeEpoch()) {
        this._activeEpoch.set(epoch);
        if (this._currentOrchardId() !== null) {
          untracked(() => this.invalidateAndClearState());
        }
      } else if (contextOrchardId !== this._currentOrchardId()) {
        if (this._currentOrchardId() !== null) {
          untracked(() => this.invalidateAndClearState());
        }
      }
    });

    // Lifecycle driver 2: Zone completeness & membership
    effect(() => {
      if (this._isDestroyed()) {
        return;
      }
      const isComplete = this.zoneCoordinator.isAllZonesComplete();
      const allZones = this.zoneCoordinator.allZones();
      const zoneOrchardId = this.zoneCoordinator.currentOrchardId();
      const selectedZoneId = this._selectedZoneId();
      const reqOrchardId = this._requestedOrchardId;
      const reqZoneId = this._requestedZoneId;

      const activeOrchard = reqOrchardId ?? this._currentOrchardId();
      const activeZone = reqZoneId ?? selectedZoneId;

      if (!activeOrchard || !activeZone) {
        return;
      }

      if (!isComplete || zoneOrchardId !== activeOrchard) {
        // Prerequisite lost while loading or active:
        // Invalidate in-flight read generations and reset loading flags.
        // Public signals are masked reactively via isContextValid().
        // Retain dirty draft if dirty; do not wipe draft on temporary incomplete.
        untracked(() => {
          if (this._isLoadingRows()) {
            this._rowsRequestGen++;
            this._isLoadingRows.set(false);
          }
          if (this._isLoadingDetail()) {
            this.abortAndClearInFlightDetail();
          }
        });
        return;
      }

      // Here isComplete is true AND zoneOrchardId === activeOrchard!
      const exists = allZones.some((z) => z.id === activeZone);
      if (exists) {
        untracked(() => {
          this._currentOrchardId.set(activeOrchard);
          this._selectedZoneId.set(activeZone);

          if (
            !this._isPageAuthoritative() &&
            !this._isLoadingRows() &&
            !this.hasDirtyContent() &&
            !this.isSaveLocked() &&
            !this.isOperationPending()
          ) {
            const targetPage = this._requestedPageIndex();
            void this.executeLoadRows(activeOrchard, activeZone, targetPage);
          }
        });
      } else {
        // Complete-absent: Zone genuinely removed from complete collection!
        untracked(() => {
          this._requestedOrchardId = null;
          this._requestedZoneId = null;
          this.invalidateAndClearState();
        });
      }
    });
  }

  ngOnDestroy(): void {
    this._isDestroyed.set(true);
    this.cancelInFlightDetailIfOwned();
    this.resetOwnedServiceState();
    this.invalidateAndClearState();
  }

  /**
   * Supplies all loaded planting rows for the active zone so cross-page
   * intersection/overlap checks run against every peer row on the map.
   *
   * @param {readonly PeerPlantingRowLine[] | null} rows - Peer rows in the active zone, or null to clear.
   */
  setZonePeerRows(rows: readonly PeerPlantingRowLine[] | null): void {
    this._externalZonePeerRows.set(rows ? [...rows] : null);
  }

  /**
   * Authoritative planting rows snapshot for current page.
   * Returns a fresh detached deep clone on every invocation.
   *
   * @returns {PlantingRowDto[]} Detached array of planting row DTOs.
   */
  rows(): PlantingRowDto[] {
    if (!this.isContextValid()) {
      return [];
    }
    return deepClonePlantingRows(this._rows());
  }

  /**
   * Currently selected row representation.
   * Alias of authoritative selectedRowDetail. Returns a fresh detached deep clone.
   *
   * @returns {PlantingRowDto | null} Detached planting row DTO or null.
   */
  selectedRow(): PlantingRowDto | null {
    if (!this.isContextValid()) {
      return null;
    }
    return deepClonePlantingRow(this._selectedRowDetail());
  }

  /**
   * Authoritative detail of the currently selected row.
   * Returns a fresh detached deep clone.
   *
   * @returns {PlantingRowDto | null} Detached planting row DTO or null.
   */
  selectedRowDetail(): PlantingRowDto | null {
    if (!this.isContextValid()) {
      return null;
    }
    return deepClonePlantingRow(this._selectedRowDetail());
  }

  /**
   * Active working line coordinates in WGS84.
   * Returns a fresh detached deep clone on every invocation.
   *
   * @returns {LineStringCoordinates} Detached polyline coordinates.
   */
  draftCoords(): LineStringCoordinates {
    if (!this.isContextValid()) {
      return [];
    }
    return deepCloneLineString(this._draftCoords());
  }

  /**
   * Canonical identified vertices tracking bit-exact coordinates.
   * Returns a fresh detached deep clone on every invocation.
   *
   * @returns {CanonicalVertex[]} Detached array of canonical vertices.
   */
  draftCanonical(): CanonicalVertex[] {
    if (!this.isContextValid()) {
      return [];
    }
    return deepCloneCanonical(this._draftCanonical());
  }

  /**
   * Public representation of undo stack coordinates.
   * Returns a fresh detached deep clone on every invocation.
   *
   * @returns {LineStringCoordinates[]} Detached array of line string coordinate snapshots.
   */
  undoStack(): LineStringCoordinates[] {
    if (!this.isContextValid()) {
      return [];
    }
    return this._undoStack().map((s) =>
      deepCloneLineString(PlantingRowCanonicalUtil.toLineStringCoordinates(s.vertices)),
    );
  }

  /**
   * Far plant positions warning list.
   * Returns a fresh detached deep clone on every invocation.
   *
   * @returns {FarPlantPosition[]} Detached array of far plant position warnings.
   */
  farPositions(): FarPlantPosition[] {
    if (!this.isContextValid()) {
      return [];
    }
    const detail = this._selectedRowDetail();
    if (
      !detail ||
      !detail.id ||
      detail.id !== this._farPositionsRowId ||
      detail.rowVersion !== this._farPositionsRowVersion
    ) {
      return [];
    }
    return deepCloneFarPositions(this._farPositions());
  }

  /**
   * Explicitly dismisses FarPlantPositions warning banner.
   */
  dismissFarPositions(): void {
    this._farPositions.set([]);
    this._hasFarPositions.set(false);
    this._farPositionsRowId = null;
    this._farPositionsRowVersion = null;
  }

  /**
   * Returns a detached deep clone of the current unknown outcome observation, or null.
   * Masked synchronously when context is invalid.
   *
   * @returns {RowUnknownObservation | null} Detached unknown observation or null.
   */
  unknownObservation(): RowUnknownObservation | null {
    if (!this.isContextValid()) {
      return null;
    }
    const obs = this._unknownObservation();
    if (!obs) {
      return null;
    }
    return {
      observationId: obs.observationId,
      rowId: obs.rowId,
      candidateRow: deepClonePlantingRow(obs.candidateRow),
      candidates: obs.candidates?.map((candidate) => ({ ...candidate })),
      error: obs.error,
      traceId: obs.traceId,
      isAbsent: obs.isAbsent,
      isTruncated: obs.isTruncated,
    };
  }

  /**
   * Returns a detached deep clone of the current conflict observation, or null.
   * Masked synchronously when context is invalid.
   *
   * @returns {RowConflictObservation | null} Detached conflict observation or null.
   */
  conflictObservation(): RowConflictObservation | null {
    if (!this.isContextValid()) {
      return null;
    }
    const obs = this._conflictObservation();
    if (!obs) {
      return null;
    }
    return {
      observationId: obs.observationId,
      rowId: obs.targetRowId,
      latestDetail: deepClonePlantingRow(obs.latestDetail),
      isAbsent: obs.isAbsent,
    };
  }

  /**
   * Sets the active orchard and zone context for row coordination.
   * Synchronizes with ZoneCoordinator complete-zone collection.
   *
   * @param {string | null} orchardId - Target orchard UUID or null.
   * @param {string | null} zoneId - Target zone UUID or null.
   * @returns {Promise<boolean>} True if context was accepted or queued, false if rejected.
   */
  async setContext(orchardId: string | null, zoneId: string | null): Promise<boolean> {
    if (this._isDestroyed()) {
      return false;
    }

    const sessionState = this.authService.sessionState();
    const currentRole = this.authService.currentRole();
    const currentEpoch = this.authService.sessionEpoch();
    const contextOrchardId = this.contextService.orchardId();
    const isOwnerValid = sessionState === 'authenticated' && currentRole === 'OrchardOwner';

    // 1. Synchronize true external invalidations BEFORE same-context or user guards
    if (!isOwnerValid) {
      if (this._currentOrchardId() !== null || this._selectedZoneId() !== null) {
        this.invalidateAndClearState();
      }
      this._activeEpoch.set(currentEpoch);
      return false;
    }

    if (this._activeEpoch() !== currentEpoch) {
      this._activeEpoch.set(currentEpoch);
      if (this._currentOrchardId() !== null || this._selectedZoneId() !== null) {
        this.invalidateAndClearState();
      }
    }

    if (
      contextOrchardId !== null &&
      this._currentOrchardId() !== null &&
      contextOrchardId !== this._currentOrchardId()
    ) {
      this.invalidateAndClearState();
    }

    // 2. Same-context guard: only true if owner is valid, IDs match, and context is non-null
    if (
      orchardId !== null &&
      zoneId !== null &&
      this._currentOrchardId() === orchardId &&
      this._selectedZoneId() === zoneId &&
      this._activeEpoch() === currentEpoch
    ) {
      return true;
    }

    // 3. User transitions (null context or context switch) are rejected if dirty or has locked intent
    if (this.hasDirtyContent() || this.hasLockedIntent()) {
      return false;
    }

    this.dismissFarPositions();
    this.clearPostSaveRecovery();

    if (!orchardId || !zoneId) {
      this.abortAndClearInFlightDetail();
      this.resetOwnedServiceState();
      this._contextGeneration++;
      this._rowsRequestGen++;
      this._currentOrchardId.set(null);
      this._selectedZoneId.set(null);
      this._requestedOrchardId = null;
      this._requestedZoneId = null;
      this.clearLocalData();
      return true;
    }

    this.abortAndClearInFlightDetail();
    this._contextGeneration++;
    this._rowsRequestGen++;

    this._requestedOrchardId = orchardId;
    this._requestedZoneId = zoneId;
    this._requestedPageIndex.set(0);

    const isComplete = this.zoneCoordinator.isAllZonesComplete();
    const zoneOrchardId = this.zoneCoordinator.currentOrchardId();

    if (!isComplete || zoneOrchardId !== orchardId) {
      this._currentOrchardId.set(orchardId);
      this._selectedZoneId.set(zoneId);
      this.clearLocalData();
      return true;
    }

    const zoneExists = this.zoneCoordinator.allZones().some((z) => z.id === zoneId);
    if (!zoneExists) {
      this.resetOwnedServiceState();
      this._currentOrchardId.set(null);
      this._selectedZoneId.set(null);
      this._requestedOrchardId = null;
      this._requestedZoneId = null;
      this.clearLocalData();
      return false;
    }

    this._currentOrchardId.set(orchardId);
    this._selectedZoneId.set(zoneId);
    this.clearLocalData();

    return this.executeLoadRows(orchardId, zoneId, 0);
  }

  /**
   * Changes current pagination page within the selected zone.
   * Atomically clears existing selection, detail, token, and drafts before issuing HTTP request.
   *
   * @param {number} pageIndex - Target 0-based page index.
   * @returns {Promise<boolean>} True if page was accepted/loaded, false if rejected or failed.
   */
  async changePage(pageIndex: number): Promise<boolean> {
    if (!this.isContextValid() || this.isDirty() || this.hasLockedIntent() || pageIndex < 0) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    if (!orchardId || !zoneId) {
      return false;
    }

    if (this._pageIndex() === pageIndex && this._isPageAuthoritative() && !this._isLoadingRows()) {
      return true;
    }

    this.dismissFarPositions();
    this.clearPostSaveRecovery();

    this._requestedPageIndex.set(pageIndex);
    this.abortAndClearInFlightDetail();
    this._rows.set([]);
    this._isPageAuthoritative.set(false);

    return this.executeLoadRows(orchardId, zoneId, pageIndex);
  }

  /**
   * Selects a row from the current authoritative page and loads its authoritative detail.
   *
   * @param {string | null} rowId - Target row ID or null to unselect.
   * @returns {Promise<boolean>} True if selection was accepted/loaded, false if rejected or failed.
   */
  async selectRow(rowId: string | null): Promise<boolean> {
    if (!this.isContextValid() || this.isDirty() || this.hasLockedIntent()) {
      return false;
    }

    this._selectedMapRowId = null;
    this.dismissFarPositions();
    this.clearPostSaveRecovery();

    if (rowId === null) {
      this.abortAndClearInFlightDetail();
      return true;
    }

    if (!this._isPageAuthoritative() || !this._rows().some((r) => r.id === rowId)) {
      return false;
    }

    if (
      this._selectedRowId() === rowId &&
      this._selectedRowDetail()?.id === rowId &&
      this._rowVersion() !== undefined &&
      !this._isLoadingDetail()
    ) {
      return true;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    if (!orchardId || !zoneId) {
      return false;
    }

    this.abortAndClearInFlightDetail();
    this._selectedRowId.set(rowId);

    return this.executeLoadDetail(orchardId, zoneId, rowId);
  }

  /**
   * Selects a planting row clicked on the map by ID (supporting orchard-wide rows beyond page 0)
   * and loads its authoritative detail (including rowVersion).
   *
   * @param {string} rowId - Target row UUID clicked on the map.
   * @returns {Promise<boolean>} True if selection was accepted/loaded, false otherwise.
   */
  async selectRowByMapId(rowId: string): Promise<boolean> {
    if (!this.isContextValid() || this.isDirty() || this.hasLockedIntent() || !rowId) {
      return false;
    }

    if (this._rows().some((r) => r.id === rowId)) {
      return this.selectRow(rowId);
    }

    if (!this._isPageAuthoritative()) {
      return false;
    }

    this.dismissFarPositions();
    this.clearPostSaveRecovery();

    if (
      this._selectedRowId() === rowId &&
      this._selectedRowDetail()?.id === rowId &&
      this._rowVersion() !== undefined &&
      !this._isLoadingDetail()
    ) {
      return true;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    if (!orchardId || !zoneId) {
      return false;
    }

    this.abortAndClearInFlightDetail();
    this._selectedMapRowId = rowId;
    this._selectedRowId.set(rowId);

    return this.executeLoadDetail(orchardId, zoneId, rowId);
  }

  /**
   * Checks whether a row ID is verified in the active page or via an explicit map-row selection.
   *
   * @param {string} rowId - Row identifier to check.
   * @returns {boolean} True if row membership is established.
   */
  private isRowMembershipValid(rowId: string): boolean {
    return this._rows().some((r) => r.id === rowId) || this._selectedMapRowId === rowId;
  }

  /**
   * Starts creating a new planting row within the selected zone.
   *
   * @returns {boolean} True if CREATE mode was successfully activated, false if rejected.
   */
  startCreate(): boolean {
    if (
      !this.isContextValid() ||
      !this._isPageAuthoritative() ||
      this.isDirty() ||
      this.hasLockedIntent() ||
      this._isLoadingRows() ||
      this._isLoadingDetail()
    ) {
      return false;
    }

    this.clearSelectionAndDraft();
    this._mode.set('CREATE');
    return true;
  }

  /**
   * Starts editing the currently selected planting row.
   * Requires authoritative detail and token.
   *
   * @returns {boolean} True if EDIT mode was successfully activated, false if rejected or missing authoritative token.
   */
  startEditing(): boolean {
    if (
      !this.isContextValid() ||
      !this._isPageAuthoritative() ||
      this.isDirty() ||
      this.hasLockedIntent() ||
      this._isLoadingRows() ||
      this._isLoadingDetail() ||
      this._selectedRowId() === null ||
      this._selectedRowDetail() === null
    ) {
      return false;
    }

    const detail = this._selectedRowDetail();
    const token = this._rowVersion();

    if (
      !detail ||
      !detail.id ||
      !token ||
      detail.rowVersion !== token ||
      !this.isRowMembershipValid(detail.id) ||
      !detail.rowLineGeometry?.coordinates ||
      !Array.isArray(detail.rowLineGeometry.coordinates) ||
      detail.rowLineGeometry.coordinates.length < 2
    ) {
      return false;
    }

    this._formRowName.set(detail.rowName ?? '');

    const coords = deepCloneLineString(detail.rowLineGeometry.coordinates);
    this._draftCoords.set(coords);
    this._draftCanonical.set(PlantingRowCanonicalUtil.createCanonicalVertices(coords));
    this._originalSavedBaseline.set(deepCloneLineString(coords));
    this._selectedVertexIndex.set(null);
    this._undoStack.set([]);
    this.dismissFarPositions();

    this._mode.set('EDIT');
    return true;
  }

  /**
   * Cancels editing or creating and reverts the local working draft.
   *
   * @returns {boolean} True if cancel was accepted, false if blocked by save locks or pending operations.
   */
  cancelEditing(): boolean {
    if (this.hasLockedIntent()) {
      return false;
    }

    this._mode.set('VIEW');
    this._undoStack.set([]);
    this._selectedVertexIndex.set(null);
    this._originalSavedBaseline.set(null);
    this._draftCoords.set([]);
    this._draftCanonical.set([]);
    this._formRowName.set('');

    return true;
  }

  /**
   * Sets the row name in CREATE or EDIT mode.
   *
   * @param {string} name - Target row name.
   */
  setFormRowName(name: string): void {
    if (
      !this.isContextValid() ||
      !this.isEditing() ||
      this.isSaveLocked() ||
      this.isOperationPending()
    ) {
      return;
    }
    this._formRowName.set(name);
  }

  /**
   * Clears draft polyline geometry during CREATE mode while pushing an undo snapshot so
   * users can redraw or undo back cleanly.
   */
  clearDraftForRedraw(): void {
    if (
      !this.isContextValid() ||
      this._mode() !== 'CREATE' ||
      this.isSaveLocked() ||
      this.isOperationPending()
    ) {
      return;
    }
    if (this._draftCanonical().length > 0) {
      this.pushUndoSnapshot();
    }
    this._draftCanonical.set([]);
    this._draftCoords.set([]);
    this._selectedVertexIndex.set(null);
  }

  /**
   * Sets new polyline coordinates, generating fresh canonical vertices with 'v-i' tokens.
   *
   * @param {LineStringCoordinates} coords - New line coordinates in WGS84.
   */
  setDraftCoords(coords: LineStringCoordinates): void {
    if (
      !this.isContextValid() ||
      !this.isEditing() ||
      this.isSaveLocked() ||
      this.isOperationPending()
    ) {
      return;
    }

    this.pushUndoSnapshot();
    const cloned = deepCloneLineString(coords);
    this._draftCoords.set(cloned);
    this._draftCanonical.set(PlantingRowCanonicalUtil.createCanonicalVertices(cloned));
  }

  /**
   * Synchronizes canonical vertices emitted from map modify interaction.
   * Preserves untouched vertex IDs and bit-exact float coordinates while updating line string coordinates.
   * Rejects duplicate IDs, empty string IDs, and non-finite coordinates.
   *
   * @param {readonly CanonicalVertex[]} vertices - Updated canonical vertices.
   */
  setCanonical(vertices: readonly CanonicalVertex[]): void {
    if (
      !this.isContextValid() ||
      !this.isEditing() ||
      this.isSaveLocked() ||
      this.isOperationPending() ||
      !Array.isArray(vertices) ||
      vertices.length < 2
    ) {
      return;
    }

    const seenIds = new Set<string>();
    for (const v of vertices) {
      if (
        !v ||
        typeof v.id !== 'string' ||
        v.id.trim().length === 0 ||
        seenIds.has(v.id) ||
        typeof v.lon !== 'number' ||
        typeof v.lat !== 'number' ||
        !Number.isFinite(v.lon) ||
        !Number.isFinite(v.lat)
      ) {
        return;
      }
      seenIds.add(v.id);
    }

    this.pushUndoSnapshot();
    const cloned = deepCloneCanonical(vertices);
    this._draftCanonical.set(cloned);
    this._draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(cloned));
  }

  /**
   * Updates coordinates of an existing vertex by index, preserving its stable canonical ID.
   *
   * @param {number} index - Index of vertex to edit.
   * @param {Position2D} coordinate - New WGS84 coordinate pair [lon, lat].
   */
  editVertex(index: number, coordinate: Position2D): void {
    if (
      !this.isContextValid() ||
      !this.isEditing() ||
      this.isSaveLocked() ||
      this.isOperationPending() ||
      !Array.isArray(coordinate) ||
      coordinate.length !== 2 ||
      !Number.isFinite(coordinate[0]) ||
      !Number.isFinite(coordinate[1])
    ) {
      return;
    }

    const canon = this._draftCanonical();
    if (index < 0 || index >= canon.length) {
      return;
    }

    this.pushUndoSnapshot();
    const updated = PlantingRowCanonicalUtil.editVertex(canon, index, coordinate);
    if (updated) {
      this._draftCanonical.set(updated);
      this._draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(updated));
    }
  }

  /**
   * Inserts a new vertex with a monotonic non-colliding token at the given index.
   *
   * @param {number} index - Insertion index.
   * @param {Position2D} coordinate - New WGS84 coordinate pair [lon, lat].
   */
  insertVertex(index: number, coordinate: Position2D): void {
    if (
      !this.isContextValid() ||
      !this.isEditing() ||
      this.isSaveLocked() ||
      this.isOperationPending() ||
      !Array.isArray(coordinate) ||
      coordinate.length !== 2 ||
      !Number.isFinite(coordinate[0]) ||
      !Number.isFinite(coordinate[1])
    ) {
      return;
    }

    const canon = this._draftCanonical();
    if (index < 0 || index > canon.length) {
      return;
    }

    this.pushUndoSnapshot();

    const existingIds = new Set<string>();
    for (const v of canon) {
      existingIds.add(v.id);
    }
    for (const snap of this._undoStack()) {
      for (const v of snap.vertices) {
        existingIds.add(v.id);
      }
    }

    let nextId: string;
    do {
      nextId = `v-custom-${++this._vertexIdCounter}`;
    } while (existingIds.has(nextId));

    const newVertex: CanonicalVertex = {
      id: nextId,
      lon: coordinate[0],
      lat: coordinate[1],
    };
    const next = [...canon];
    next.splice(index, 0, newVertex);
    this._draftCanonical.set(next);
    this._draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(next));
  }

  /**
   * Deletes a vertex by index. Rejects deletion if line string would drop below 2 vertices.
   *
   * @param {number} index - Index of vertex to remove.
   */
  deleteVertex(index: number): void {
    if (
      !this.isContextValid() ||
      !this.isEditing() ||
      this.isSaveLocked() ||
      this.isOperationPending()
    ) {
      return;
    }

    const canon = this._draftCanonical();
    if (canon.length <= 2 || index < 0 || index >= canon.length) {
      return;
    }

    this.pushUndoSnapshot();
    const updated = PlantingRowCanonicalUtil.deleteVertex(canon, index);
    if (updated) {
      this._draftCanonical.set(updated);
      this._draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(updated));
      const selected = this._selectedVertexIndex();
      if (selected === index) {
        this._selectedVertexIndex.set(null);
      } else if (selected !== null && selected > index) {
        this._selectedVertexIndex.set(selected - 1);
      }
    }
  }

  /**
   * Selects or unselects a vertex by index for coordinate inspection.
   *
   * @param {number | null} index - Vertex index or null to clear.
   */
  selectVertex(index: number | null): void {
    if (!this.isContextValid() || !this.isEditing()) {
      return;
    }
    if (index === null) {
      this._selectedVertexIndex.set(null);
      return;
    }
    const canon = this._draftCanonical();
    if (index >= 0 && index < canon.length) {
      this._selectedVertexIndex.set(index);
    }
  }

  /**
   * Restores the most recent canonical vertex snapshot from the undo stack.
   */
  undo(): void {
    if (!this.canUndo()) {
      return;
    }

    const stack = this._undoStack();
    if (stack.length === 0) {
      return;
    }

    const nextStack = [...stack];
    const snapshot = nextStack.pop();
    if (!snapshot) {
      return;
    }

    this._undoStack.set(nextStack);
    const restoredCanonical = deepCloneCanonical(snapshot.vertices);
    this._draftCanonical.set(restoredCanonical);
    this._draftCoords.set(PlantingRowCanonicalUtil.toLineStringCoordinates(restoredCanonical));
    this._selectedVertexIndex.set(snapshot.selectedVertexIndex);
  }

  /**
   * Retries loading planting rows for the currently requested or failed page.
   *
   * @returns {Promise<boolean>} True if retry was accepted and loaded, false if rejected.
   */
  async retryLoadRows(): Promise<boolean> {
    if (!this.isContextValid() || this.isDirty() || this.hasLockedIntent()) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    if (!orchardId || !zoneId) {
      return false;
    }

    const activeRecovery = this.isPostSaveRecoveryActive() ? this._postSaveRecovery : null;
    if (!activeRecovery) {
      this.clearSelectionAndDraft();
      this.dismissFarPositions();
      this.abortAndClearInFlightDetail();
    }

    const targetPageIndex = this._requestedPageIndex();
    const capturedContextGen = this._contextGeneration;
    const capturedEpoch = this._activeEpoch();
    const result = await this.executeLoadRowsDetailed(orchardId, zoneId, targetPageIndex);

    const isCurrent =
      this.isContextValid() &&
      this._contextGeneration === capturedContextGen &&
      this._activeEpoch() === capturedEpoch &&
      this._currentOrchardId() === orchardId &&
      this._selectedZoneId() === zoneId &&
      this.rowService.currentOrchardId() === orchardId &&
      this.rowService.selectedZoneId() === zoneId &&
      this.rowService.getContextGeneration() === result.serviceGen &&
      result.rowsRequestGen === this._rowsRequestGen;

    if (
      result.success &&
      result.isAuthoritative &&
      isCurrent &&
      activeRecovery &&
      this._postSaveRecovery?.id === activeRecovery.id
    ) {
      this.clearPostSaveRecovery();
    }
    return result.success && result.isAuthoritative && isCurrent;
  }

  /**
   * Retries loading authoritative detail for the currently selected planting row.
   * Blocked if dirty, mode is not VIEW, or rows list is loading.
   *
   * @returns {Promise<boolean>} True if retry was accepted and loaded, false if rejected.
   */
  async retryLoadDetail(): Promise<boolean> {
    const rowId = this._selectedRowId();
    if (
      !this.isContextValid() ||
      this.isDirty() ||
      this.hasLockedIntent() ||
      this._mode() !== 'VIEW' ||
      this._isLoadingRows() ||
      !this._isPageAuthoritative() ||
      !rowId ||
      !this.isRowMembershipValid(rowId)
    ) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    if (!orchardId || !zoneId) {
      return false;
    }

    return this.executeLoadDetail(orchardId, zoneId, rowId);
  }

  /**
   * Saves the current working draft (CREATE or EDIT).
   *
   * @returns {Promise<boolean>} True if mutation succeeded, false if rejected or failed.
   */
  async save(): Promise<boolean> {
    if (!this.canSave()) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    const epoch = this._activeEpoch();
    const mode = this._mode();
    if (!orchardId || !zoneId) {
      return false;
    }

    if (mode === 'CREATE') {
      const rowName = this._formRowName().trim();
      const coordinates = deepCloneLineString(this._draftCoords());
      const body = {
        rowName,
        coordinates,
      };

      const token: ActiveRowOperationToken = {
        id: ++this._operationIdCounter,
        orchardId,
        zoneId,
        epoch,
        contextGen: this._contextGeneration,
        localRequestGen: ++this._rowsRequestGen,
        serviceGen: this.rowService.getContextGeneration(),
        serviceOrchardId: orchardId,
        serviceZoneId: zoneId,
        kind: 'MUTATION_CREATE',
        submittedSnapshot: {
          rowName,
          coordinates,
        },
      };
      this._activeOperation.set(token);

      const promise = this.rowService.createRow(orchardId, zoneId, body, epoch, {
        refreshPolicy: 'none',
      });
      token.serviceGen = this.rowService.getContextGeneration();

      try {
        const res = await promise;
        if (!this.canPublishOperation(token)) {
          if (this.isTemporaryZoneIncomplete(token)) {
            this.transitionToUnknown(token, 'CREATE');
          }
          return false;
        }

        if (!res || !res.id || !res.rowVersion || !res.rowLineGeometry?.coordinates) {
          this.transitionToUnknown(token, 'CREATE');
          return false;
        }

        this._mode.set('VIEW');
        this._originalSavedBaseline.set(null);
        this._draftCoords.set([]);
        this._draftCanonical.set([]);
        this._formRowName.set('');
        this._undoStack.set([]);
        this._selectedVertexIndex.set(null);

        const createdRow = deepClonePlantingRow(res);
        this._selectedRowDetail.set(createdRow);
        this._selectedRowId.set(res.id);
        this._rowVersion.set(res.rowVersion);

        this._requestedPageIndex.set(0);
        this.clearPostSaveRecovery();
        const refreshResult = await this.executeLoadRowsDetailed(orchardId, zoneId, 0);
        if (!this.isPageLoadResultCurrent(refreshResult, token)) {
          return false;
        }
        if (!refreshResult.success || !refreshResult.isAuthoritative) {
          this._isPageAuthoritative.set(false);
          this.setPostSaveRecovery(
            orchardId,
            zoneId,
            epoch,
            token.contextGen,
            res.id,
            res.rowVersion,
          );
        } else {
          this._isPageAuthoritative.set(true);
          this._rowsError.set(null);
          this.clearPostSaveRecovery();
        }
        return true;
      } catch (err: unknown) {
        if (this.ownsOperation(token)) {
          if (this.canPublishOperation(token) || this.isTemporaryZoneIncomplete(token)) {
            this.handleMutationError(err, token, 'CREATE');
          }
        }
        return false;
      } finally {
        if (this._activeOperation()?.id === token.id) {
          this._activeOperation.set(null);
        }
      }
    }

    if (mode === 'EDIT') {
      const detail = this._selectedRowDetail();
      const rowId = this._selectedRowId();
      const rowVersion = this._rowVersion();
      if (!detail || !rowId || !rowVersion || detail.rowVersion !== rowVersion) {
        return false;
      }

      const rowName = this._formRowName().trim();
      const coordinates = deepCloneLineString(this._draftCoords());
      const body = {
        rowName,
        coordinates,
        rowVersion,
      };

      const token: ActiveRowOperationToken = {
        id: ++this._operationIdCounter,
        orchardId,
        zoneId,
        epoch,
        contextGen: this._contextGeneration,
        localRequestGen: ++this._rowsRequestGen,
        serviceGen: this.rowService.getContextGeneration(),
        serviceOrchardId: orchardId,
        serviceZoneId: zoneId,
        kind: 'MUTATION_EDIT',
        targetRowId: rowId,
        initialRowVersion: rowVersion,
        submittedSnapshot: {
          rowName,
          coordinates,
          rowVersion,
        },
      };
      this._activeOperation.set(token);

      const promise = this.rowService.updateRow(orchardId, zoneId, rowId, body, epoch, {
        refreshPolicy: 'none',
      });
      token.serviceGen = this.rowService.getContextGeneration();

      try {
        const res = await promise;
        if (!this.canPublishOperation(token)) {
          if (this.isTemporaryZoneIncomplete(token)) {
            this.transitionToUnknown(token, 'UPDATE');
          }
          return false;
        }

        if (!res || !res.id || !res.rowVersion || !res.rowLineGeometry?.coordinates) {
          this.transitionToUnknown(token, 'UPDATE');
          return false;
        }

        const farList: FarPlantPosition[] =
          res.hasFarPositions && Array.isArray(res.farPositions)
            ? res.farPositions.map((f) => ({
                positionId: f.positionId,
                positionCode: f.positionCode,
                distanceMeters: f.distanceMeters,
                coordinates: toPosition2D(
                  f.coordinates.coordinates[0],
                  f.coordinates.coordinates[1],
                ),
              }))
            : [];
        this._farPositions.set(deepCloneFarPositions(farList));
        this._hasFarPositions.set(farList.length > 0);
        this._farPositionsRowId = res.id;
        this._farPositionsRowVersion = res.rowVersion;

        this._mode.set('VIEW');
        this._originalSavedBaseline.set(null);
        this._draftCoords.set([]);
        this._draftCanonical.set([]);
        this._formRowName.set('');
        this._undoStack.set([]);
        this._selectedVertexIndex.set(null);

        const updatedRow: PlantingRowDto = {
          id: res.id,
          zoneId: res.zoneId,
          rowName: res.rowName,
          rowLineGeometry: res.rowLineGeometry,
          rowVersion: res.rowVersion,
        };
        this._selectedRowDetail.set(deepClonePlantingRow(updatedRow));
        this._selectedRowId.set(res.id);
        this._rowVersion.set(res.rowVersion);

        this.clearPostSaveRecovery();
        const refreshResult = await this.executeLoadRowsDetailed(
          orchardId,
          zoneId,
          this._pageIndex(),
        );
        if (!this.isPageLoadResultCurrent(refreshResult, token)) {
          return false;
        }
        if (!refreshResult.success || !refreshResult.isAuthoritative) {
          this._isPageAuthoritative.set(false);
          this.setPostSaveRecovery(
            orchardId,
            zoneId,
            epoch,
            token.contextGen,
            res.id,
            res.rowVersion,
          );
        } else {
          this._isPageAuthoritative.set(true);
          this._rowsError.set(null);
          this.clearPostSaveRecovery();
        }
        return true;
      } catch (err: unknown) {
        if (this.ownsOperation(token)) {
          if (this.canPublishOperation(token) || this.isTemporaryZoneIncomplete(token)) {
            this.handleMutationError(err, token, 'UPDATE');
          }
        }
        return false;
      } finally {
        if (this._activeOperation()?.id === token.id) {
          this._activeOperation.set(null);
        }
      }
    }

    return false;
  }

  /**
   * Deletes the currently selected planting row.
   *
   * @returns {Promise<boolean>} True if delete succeeded, false if rejected or failed.
   */
  async deleteCurrentRow(): Promise<boolean> {
    const rowId = this._selectedRowId();
    const rowVersion = this._rowVersion();
    const detail = this._selectedRowDetail();
    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();

    if (
      !rowId ||
      !rowVersion ||
      !detail ||
      !orchardId ||
      !zoneId ||
      !this.isContextValid() ||
      this.isDirty() ||
      this.isSaveLocked() ||
      this.isOperationPending() ||
      this._mode() !== 'VIEW' ||
      !this._isPageAuthoritative() ||
      detail.rowVersion !== rowVersion ||
      !this.isRowMembershipValid(rowId)
    ) {
      return false;
    }

    const epoch = this._activeEpoch();

    const token: ActiveRowOperationToken = {
      id: ++this._operationIdCounter,
      orchardId,
      zoneId,
      epoch,
      contextGen: this._contextGeneration,
      localRequestGen: ++this._rowsRequestGen,
      serviceGen: this.rowService.getContextGeneration(),
      serviceOrchardId: orchardId,
      serviceZoneId: zoneId,
      kind: 'MUTATION_DELETE',
      targetRowId: rowId,
      initialRowVersion: rowVersion,
      submittedSnapshot: {
        rowName: detail.rowName,
        coordinates: deepCloneLineString(detail.rowLineGeometry?.coordinates ?? []),
        rowVersion,
      },
    };
    this._activeOperation.set(token);

    const promise = this.rowService.deleteRow(orchardId, zoneId, rowId, rowVersion, epoch, {
      refreshPolicy: 'none',
    });
    token.serviceGen = this.rowService.getContextGeneration();

    try {
      await promise;
      if (!this.canPublishOperation(token)) {
        if (this.isTemporaryZoneIncomplete(token)) {
          this.transitionToUnknown(token, 'DELETE');
        }
        return false;
      }

      this.clearSelectionAndDraft();

      let targetPageIndex = this._pageIndex();
      if (this._rows().length <= 1 && targetPageIndex > 0) {
        targetPageIndex--;
      }
      this._requestedPageIndex.set(targetPageIndex);

      this.clearPostSaveRecovery();
      const firstResult = await this.executeLoadRowsDetailed(orchardId, zoneId, targetPageIndex);
      if (!this.isPageLoadResultCurrent(firstResult, token)) {
        return false;
      }

      if (!firstResult.success) {
        this._isPageAuthoritative.set(false);
        this._rowsError.set(this._rowsError() ?? 'Failed to load planting rows.');
        this.setPostSaveRecovery(orchardId, zoneId, epoch, token.contextGen, null, undefined);
      } else {
        const isFirstValid =
          firstResult.isAuthoritative && isPageIndexValid(targetPageIndex, firstResult.totalPages);
        if (!isFirstValid) {
          if (firstResult.totalPages > 0) {
            targetPageIndex = firstResult.totalPages - 1;
          } else {
            targetPageIndex = 0;
          }
          this._requestedPageIndex.set(targetPageIndex);
          const secondResult = await this.executeLoadRowsDetailed(
            orchardId,
            zoneId,
            targetPageIndex,
          );
          if (!this.isPageLoadResultCurrent(secondResult, token)) {
            return false;
          }
          if (
            !secondResult.success ||
            !secondResult.isAuthoritative ||
            !isPageIndexValid(targetPageIndex, secondResult.totalPages)
          ) {
            this._isPageAuthoritative.set(false);
            this._rowsError.set(this._rowsError() ?? 'Failed to load planting rows.');
            this.setPostSaveRecovery(orchardId, zoneId, epoch, token.contextGen, null, undefined);
          } else {
            this._isPageAuthoritative.set(true);
            this._rowsError.set(null);
            this.clearPostSaveRecovery();
          }
        } else {
          this._isPageAuthoritative.set(true);
          this._rowsError.set(null);
          this.clearPostSaveRecovery();
        }
      }
      return true;
    } catch (err: unknown) {
      if (this.ownsOperation(token)) {
        if (this.canPublishOperation(token) || this.isTemporaryZoneIncomplete(token)) {
          this.handleMutationError(err, token, 'DELETE');
        }
      }
      return false;
    } finally {
      if (this._activeOperation()?.id === token.id) {
        this._activeOperation.set(null);
      }
    }
  }

  /**
   * Diagnostic survey for an UNKNOWN_OUTCOME_LOCKED state.
   * Does NOT unlock safe-save state or claim provenance.
   *
   * @returns {Promise<boolean>} True if a valid diagnostic observation was recorded, false otherwise.
   */
  async reconcileUnknown(): Promise<boolean> {
    const op = this._unknownOperation();
    if (
      !this.isContextValid() ||
      this.isOperationPending() ||
      !op ||
      this.saveState() !== 'UNKNOWN_OUTCOME_LOCKED'
    ) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    if (
      !orchardId ||
      !zoneId ||
      orchardId !== op.orchardId ||
      zoneId !== op.zoneId ||
      this.rowService.currentOrchardId() !== op.orchardId ||
      this.rowService.selectedZoneId() !== op.zoneId
    ) {
      return false;
    }

    const token: ActiveRowOperationToken = {
      id: ++this._operationIdCounter,
      orchardId: op.orchardId,
      zoneId: op.zoneId,
      epoch: op.epoch,
      contextGen: op.contextGen,
      localRequestGen: ++this._rowsRequestGen,
      serviceGen: this.rowService.getContextGeneration(),
      serviceOrchardId: this.rowService.currentOrchardId() ?? op.orchardId,
      serviceZoneId: this.rowService.selectedZoneId() ?? op.zoneId,
      kind: 'RECONCILE',
      targetRowId: op.targetRowId,
      initialRowVersion: op.initialRowVersion,
      submittedSnapshot: {
        rowName: op.submittedSnapshot.rowName,
        coordinates: deepCloneLineString(op.submittedSnapshot.coordinates),
        rowVersion: op.submittedSnapshot.rowVersion,
      },
    };
    this._activeOperation.set(token);
    this._unknownObservation.set(null);

    try {
      if (op.kind === 'CREATE') {
        const candidates = new Map<string, { id: string; name: string }>();
        let isTruncated = false;
        for (let page = 0; page < 5; page++) {
          const result = await this.rowService.loadRows(
            op.orchardId,
            op.zoneId,
            page,
            50,
            op.epoch,
            true,
          );
          if (!this.canPublishOperation(token)) return false;
          const items = result.items ?? [];
          const totalPages = result.metadata?.totalPages ?? 0;
          isTruncated = totalPages > 5 || (items.length === 0 && page + 1 < totalPages);
          for (const item of items) {
            if (item.id && item.zoneId === op.zoneId) {
              candidates.set(item.id, { id: item.id, name: item.rowName?.trim() ?? '' });
            }
          }
          if (page + 1 >= totalPages || items.length === 0) break;
        }
        this._unknownObservation.set({
          observationId: `obs-unknown-${++this._observationIdCounter}`,
          operationId: op.operationId,
          kind: 'CREATE',
          orchardId: op.orchardId,
          zoneId: op.zoneId,
          epoch: op.epoch,
          contextGen: op.contextGen,
          serviceGen: token.serviceGen,
          serviceOrchardId: token.serviceOrchardId,
          serviceZoneId: token.serviceZoneId,
          readGen: token.localRequestGen,
          candidates: [...candidates.values()],
          candidateRow: null,
          isAbsent: false,
          isTruncated,
        });
        return true;
      }

      if (op.kind === 'UPDATE' || op.kind === 'DELETE') {
        if (!op.targetRowId) {
          return false;
        }

        const detailPromise = this.rowService.loadRowDetail(
          op.orchardId,
          op.zoneId,
          op.targetRowId,
          { applySelection: false, expectedEpoch: op.epoch },
        );
        const capturedDetailServiceGen = this.rowService.getContextGeneration();
        const capturedDetailServiceOrchardId = this.rowService.currentOrchardId();
        const capturedDetailServiceZoneId = this.rowService.selectedZoneId();

        try {
          const detail = await detailPromise;

          if (
            !this.canPublishOperation(token) ||
            this.rowService.getContextGeneration() !== capturedDetailServiceGen ||
            this.rowService.currentOrchardId() !== capturedDetailServiceOrchardId ||
            this.rowService.selectedZoneId() !== capturedDetailServiceZoneId
          ) {
            return false;
          }

          if (!detail || !detail.id || !detail.rowVersion || !detail.rowLineGeometry?.coordinates) {
            return false;
          }

          this._unknownObservation.set({
            observationId: `obs-unknown-${++this._observationIdCounter}`,
            operationId: op.operationId,
            kind: op.kind,
            orchardId: op.orchardId,
            zoneId: op.zoneId,
            epoch: op.epoch,
            contextGen: op.contextGen,
            serviceGen: capturedDetailServiceGen,
            serviceOrchardId: capturedDetailServiceOrchardId ?? op.orchardId,
            serviceZoneId: capturedDetailServiceZoneId ?? op.zoneId,
            readGen: token.localRequestGen,
            rowId: op.targetRowId,
            candidateRow: deepClonePlantingRow(detail),
            isAbsent: false,
          });
          return true;
        } catch (err: unknown) {
          if (
            !this.canPublishOperation(token) ||
            this.rowService.getContextGeneration() !== capturedDetailServiceGen ||
            this.rowService.currentOrchardId() !== capturedDetailServiceOrchardId ||
            this.rowService.selectedZoneId() !== capturedDetailServiceZoneId
          ) {
            return false;
          }
          const parsed = parseOrchardError(err);
          if (parsed.status === 404 && parsed.errorCode === 'PlantingRow.NotFound') {
            this._unknownObservation.set({
              observationId: `obs-unknown-${++this._observationIdCounter}`,
              operationId: op.operationId,
              kind: op.kind,
              orchardId: op.orchardId,
              zoneId: op.zoneId,
              epoch: op.epoch,
              contextGen: op.contextGen,
              serviceGen: capturedDetailServiceGen,
              serviceOrchardId: capturedDetailServiceOrchardId ?? op.orchardId,
              serviceZoneId: capturedDetailServiceZoneId ?? op.zoneId,
              readGen: token.localRequestGen,
              rowId: op.targetRowId,
              candidateRow: null,
              isAbsent: true,
            });
            return true;
          }
          return false;
        }
      }

      return false;
    } catch (err: unknown) {
      if (op.kind === 'CREATE' && this.canPublishOperation(token)) {
        this._unknownObservation.set({
          observationId: `obs-unknown-${++this._observationIdCounter}`,
          operationId: op.operationId,
          kind: 'CREATE',
          orchardId: op.orchardId,
          zoneId: op.zoneId,
          epoch: op.epoch,
          contextGen: op.contextGen,
          serviceGen: token.serviceGen,
          serviceOrchardId: token.serviceOrchardId,
          serviceZoneId: token.serviceZoneId,
          readGen: token.localRequestGen,
          candidates: [],
          candidateRow: null,
          isAbsent: false,
          error: 'Failed to load rows',
          traceId: parseOrchardError(err).traceId,
        });
      }
      return false;
    } finally {
      if (this._activeOperation()?.id === token.id) {
        this._activeOperation.set(null);
      }
    }
  }

  /**
   * Reads a row explicitly chosen from the CREATE observations without changing the draft.
   * @param rowId - Row identifier from the current observed collection.
   * @returns Whether the detail was published to the observation panel.
   */
  async observeCreateCandidate(rowId: string): Promise<boolean> {
    const op = this._unknownOperation();
    const obs = this._unknownObservation();
    if (
      op?.kind !== 'CREATE' ||
      obs?.kind !== 'CREATE' ||
      obs.operationId !== op.operationId ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.saveState() !== 'UNKNOWN_OUTCOME_LOCKED' ||
      !obs.candidates?.some((candidate) => candidate.id === rowId)
    )
      return false;

    const token: ActiveRowOperationToken = {
      id: ++this._operationIdCounter,
      orchardId: op.orchardId,
      zoneId: op.zoneId,
      epoch: op.epoch,
      contextGen: op.contextGen,
      localRequestGen: obs.readGen,
      serviceGen: obs.serviceGen,
      serviceOrchardId: obs.serviceOrchardId ?? op.orchardId,
      serviceZoneId: obs.serviceZoneId ?? op.zoneId,
      kind: 'RECONCILE',
      submittedSnapshot: op.submittedSnapshot,
    };
    this._activeOperation.set(token);
    try {
      if (!this.canPublishOperation(token)) return false;
      this._unknownObservation.set({
        ...obs,
        candidateRow: null,
        error: undefined,
        traceId: undefined,
      });
      const detail = await this.rowService.loadRowDetail(op.orchardId, op.zoneId, rowId, {
        applySelection: false,
        expectedEpoch: op.epoch,
      });
      if (!this.canPublishOperation(token) || detail.id !== rowId || detail.zoneId !== op.zoneId) {
        return false;
      }
      this._unknownObservation.set({
        ...obs,
        candidateRow: deepClonePlantingRow(detail),
        error: undefined,
        traceId: undefined,
      });
      return true;
    } catch (err: unknown) {
      if (this.canPublishOperation(token)) {
        this._unknownObservation.set({
          ...obs,
          candidateRow: null,
          error: 'Failed to load row detail',
          traceId: parseOrchardError(err).traceId,
        });
      }
      return false;
    } finally {
      if (this._activeOperation()?.id === token.id) this._activeOperation.set(null);
    }
  }

  /**
   * Reviews the submitted draft snapshot for an unknown operation.
   * Keeps UNKNOWN_OUTCOME_LOCKED state intact. Does not unlock or clear unknown intent.
   *
   * @returns {boolean} True if draft was populated for review, false if rejected.
   */
  reviewDraft(): boolean {
    const op = this._unknownOperation();
    if (!this.isContextValid() || !op || this.isOperationPending()) {
      return false;
    }

    if (op.kind === 'DELETE') {
      return false;
    }

    const snap = op.submittedSnapshot;
    this._formRowName.set(snap.rowName ?? '');
    const coords = deepCloneLineString(snap.coordinates);
    this._draftCoords.set(coords);
    this._draftCanonical.set(PlantingRowCanonicalUtil.createCanonicalVertices(coords));
    this._selectedVertexIndex.set(null);
    this._undoStack.set([]);

    return true;
  }

  /**
   * Explicitly accepts observed state from a valid diagnostic observation.
   * Transitions to read-only VIEW/IDLE_PRISTINE.
   *
   * @param {string} [observationId] - Optional observation ID check.
   * @returns {boolean} True if accepted, false if rejected or mismatched.
   */
  acceptObservedState(observationId?: string): boolean {
    const op = this._unknownOperation();
    const obs = this._unknownObservation();
    if (this._isLoadingRows() || this._isLoadingDetail()) {
      return false;
    }

    if (
      !obs ||
      !op ||
      op.kind === 'CREATE' ||
      !this.isObservationFreshAndOwned(obs, op, 'UNKNOWN_OUTCOME_LOCKED', observationId)
    ) {
      return false;
    }

    if (obs.candidateRow !== null) {
      const detail = deepClonePlantingRow(obs.candidateRow);
      if (detail) {
        this._selectedRowDetail.set(detail);
        this._selectedRowId.set(detail.id ?? null);
        this._rowVersion.set(detail.rowVersion);
      }
    } else {
      this._selectedRowDetail.set(null);
      this._selectedRowId.set(null);
      this._rowVersion.set(undefined);
    }

    this._mode.set('VIEW');
    this._originalSavedBaseline.set(null);
    this._draftCoords.set([]);
    this._draftCanonical.set([]);
    this._formRowName.set('');
    this._undoStack.set([]);
    this._selectedVertexIndex.set(null);

    this._unknownOperation.set(null);
    this._unknownObservation.set(null);
    this.rowService.setSaveState('IDLE_PRISTINE');
    return true;
  }

  /**
   * Discards the local working draft in unknown state.
   * Does NOT unlock safe-save state or clear unknown intent.
   *
   * @returns {boolean} True if draft was discarded, false if rejected.
   */
  discardUnknown(): boolean {
    const op = this._unknownOperation();
    if (!this.isContextValid() || !op || this.isOperationPending()) {
      return false;
    }

    this._draftCoords.set([]);
    this._draftCanonical.set([]);
    this._formRowName.set('');
    this._undoStack.set([]);
    this._selectedVertexIndex.set(null);
    this._mode.set('VIEW');
    return true;
  }

  /**
   * Diagnostic reload of the latest server state following a 409 Concurrency Conflict.
   * Does NOT adopt token or unlock save state automatically.
   *
   * @returns {Promise<boolean>} True if latest detail was fetched and recorded, false otherwise.
   */
  async reloadLatestForConflict(): Promise<boolean> {
    const op = this._conflictOperation();
    if (
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.saveState() !== 'CONFLICT_409' ||
      !op
    ) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    const zoneId = this._selectedZoneId();
    const epoch = this._activeEpoch();
    if (
      !orchardId ||
      !zoneId ||
      orchardId !== op.orchardId ||
      zoneId !== op.zoneId ||
      epoch !== op.epoch ||
      this.rowService.currentOrchardId() !== op.orchardId ||
      this.rowService.selectedZoneId() !== op.zoneId
    ) {
      return false;
    }

    const token: ActiveRowOperationToken = {
      id: ++this._operationIdCounter,
      orchardId: op.orchardId,
      zoneId: op.zoneId,
      epoch: op.epoch,
      contextGen: op.contextGen,
      localRequestGen: ++this._rowsRequestGen,
      serviceGen: this.rowService.getContextGeneration(),
      serviceOrchardId: this.rowService.currentOrchardId() ?? op.orchardId,
      serviceZoneId: this.rowService.selectedZoneId() ?? op.zoneId,
      kind: 'RECONCILE',
      targetRowId: op.targetRowId,
      initialRowVersion: op.initialRowVersion,
      submittedSnapshot: {
        rowName: op.submittedSnapshot.rowName,
        coordinates: deepCloneLineString(op.submittedSnapshot.coordinates),
        rowVersion: op.submittedSnapshot.rowVersion,
      },
    };
    this._activeOperation.set(token);
    this._conflictObservation.set(null);

    let capturedServiceGen = this.rowService.getContextGeneration();
    let capturedServiceOrchardId = this.rowService.currentOrchardId();
    let capturedServiceZoneId = this.rowService.selectedZoneId();

    try {
      const detailPromise = this.rowService.loadRowDetail(orchardId, zoneId, op.targetRowId, {
        applySelection: false,
        expectedEpoch: epoch,
      });
      capturedServiceGen = this.rowService.getContextGeneration();
      capturedServiceOrchardId = this.rowService.currentOrchardId();
      capturedServiceZoneId = this.rowService.selectedZoneId();

      const detail = await detailPromise;

      if (
        !this.canPublishOperation(token) ||
        this.rowService.getContextGeneration() !== capturedServiceGen ||
        this.rowService.currentOrchardId() !== capturedServiceOrchardId ||
        this.rowService.selectedZoneId() !== capturedServiceZoneId
      ) {
        return false;
      }

      if (!detail || !detail.id || !detail.rowVersion || !detail.rowLineGeometry?.coordinates) {
        return false;
      }

      this._conflictObservation.set({
        observationId: `obs-conflict-${++this._observationIdCounter}`,
        operationId: op.operationId,
        kind: op.kind,
        orchardId: op.orchardId,
        zoneId: op.zoneId,
        epoch: op.epoch,
        contextGen: op.contextGen,
        serviceGen: capturedServiceGen,
        serviceOrchardId: capturedServiceOrchardId ?? op.orchardId,
        serviceZoneId: capturedServiceZoneId ?? op.zoneId,
        readGen: token.localRequestGen,
        targetRowId: op.targetRowId,
        latestDetail: deepClonePlantingRow(detail),
        isAbsent: false,
      });
      return true;
    } catch (err: unknown) {
      if (
        !this.canPublishOperation(token) ||
        this.rowService.getContextGeneration() !== capturedServiceGen ||
        this.rowService.currentOrchardId() !== capturedServiceOrchardId ||
        this.rowService.selectedZoneId() !== capturedServiceZoneId
      ) {
        return false;
      }
      const parsed = parseOrchardError(err);
      if (parsed.status === 404 && parsed.errorCode === 'PlantingRow.NotFound') {
        this._conflictObservation.set({
          observationId: `obs-conflict-${++this._observationIdCounter}`,
          operationId: op.operationId,
          kind: op.kind,
          orchardId: op.orchardId,
          zoneId: op.zoneId,
          epoch: op.epoch,
          contextGen: op.contextGen,
          serviceGen: capturedServiceGen,
          serviceOrchardId: capturedServiceOrchardId ?? op.orchardId,
          serviceZoneId: capturedServiceZoneId ?? op.zoneId,
          readGen: token.localRequestGen,
          targetRowId: op.targetRowId,
          latestDetail: null,
          isAbsent: true,
        });
        return true;
      }
      return false;
    } finally {
      if (this._activeOperation()?.id === token.id) {
        this._activeOperation.set(null);
      }
    }
  }

  /**
   * Adopts latest token and baseline from a conflict observation, keeping the working draft.
   * Transitions to EDITING_DIRTY so the draft can be submitted in a subsequent save.
   *
   * @param {string} [observationId] - Optional observation ID check.
   * @returns {boolean} True if confirmed, false if rejected or missing latest detail.
   */
  confirmConflictDraft(observationId?: string): boolean {
    const obs = this._conflictObservation();
    const op = this._conflictOperation();
    if (!obs || !op || !this.isObservationFreshAndOwned(obs, op, 'CONFLICT_409', observationId)) {
      return false;
    }

    if (obs.isAbsent || !obs.latestDetail || op.kind !== 'UPDATE' || obs.kind !== 'UPDATE') {
      return false;
    }

    const latest = deepClonePlantingRow(obs.latestDetail);
    if (!latest || !latest.rowLineGeometry?.coordinates || !latest.rowVersion) {
      return false;
    }
    this._selectedRowDetail.set(latest);
    this._selectedRowId.set(latest.id ?? null);
    this._rowVersion.set(latest.rowVersion);
    this._originalSavedBaseline.set(deepCloneLineString(latest.rowLineGeometry.coordinates));

    this._conflictObservation.set(null);
    this._conflictOperation.set(null);
    this.rowService.setSaveState('EDITING_DIRTY');
    return true;
  }

  /**
   * Discards the conflicting draft and accepts the latest observed state.
   * Transitions to VIEW/IDLE_PRISTINE.
   *
   * @param {string} [observationId] - Optional observation ID check.
   * @returns {boolean} True if accepted, false if rejected.
   */
  acceptConflictObservedState(observationId?: string): boolean {
    const obs = this._conflictObservation();
    const op = this._conflictOperation();
    if (!obs || !op || !this.isObservationFreshAndOwned(obs, op, 'CONFLICT_409', observationId)) {
      return false;
    }

    if (!obs.isAbsent && obs.latestDetail) {
      const latest = deepClonePlantingRow(obs.latestDetail);
      if (latest) {
        this._selectedRowDetail.set(latest);
        this._selectedRowId.set(latest.id ?? null);
        this._rowVersion.set(latest.rowVersion);
      }
    } else {
      this._selectedRowDetail.set(null);
      this._selectedRowId.set(null);
      this._rowVersion.set(undefined);
    }

    this._mode.set('VIEW');
    this._originalSavedBaseline.set(null);
    this._draftCoords.set([]);
    this._draftCanonical.set([]);
    this._formRowName.set('');
    this._undoStack.set([]);
    this._selectedVertexIndex.set(null);

    this._conflictObservation.set(null);
    this._conflictOperation.set(null);
    this.rowService.setSaveState('IDLE_PRISTINE');
    return true;
  }

  private ownsOperation(token: ActiveRowOperationToken | null): boolean {
    if (!token) {
      return false;
    }
    const active = this._activeOperation();
    return (
      active !== null &&
      active.id === token.id &&
      token.orchardId === this._currentOrchardId() &&
      token.zoneId === this._selectedZoneId() &&
      token.epoch === this._activeEpoch() &&
      token.contextGen === this._contextGeneration &&
      token.serviceGen === this.rowService.getContextGeneration() &&
      token.serviceOrchardId === this.rowService.currentOrchardId() &&
      token.serviceZoneId === this.rowService.selectedZoneId()
    );
  }

  private canPublishOperation(token: ActiveRowOperationToken | null): boolean {
    if (!token || !this.ownsOperation(token)) {
      return false;
    }
    return (
      !this._isDestroyed() &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.authService.sessionEpoch() === token.epoch &&
      this.contextService.orchardId() === token.orchardId &&
      this.zoneCoordinator.currentOrchardId() === token.orchardId &&
      this.zoneCoordinator.isAllZonesComplete() &&
      this.zoneCoordinator.allZones().some((z) => z.id === token.zoneId)
    );
  }

  private isTemporaryZoneIncomplete(token: ActiveRowOperationToken | null): boolean {
    if (!token || !this.ownsOperation(token)) {
      return false;
    }
    const zoneOrchard = this.zoneCoordinator.currentOrchardId();
    return (
      !this._isDestroyed() &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.authService.sessionEpoch() === token.epoch &&
      this.contextService.orchardId() === token.orchardId &&
      (zoneOrchard === null || zoneOrchard === token.orchardId) &&
      !this.zoneCoordinator.isAllZonesComplete()
    );
  }

  private isObservationFreshAndOwned(
    obs: InternalObservation | null,
    op: InternalOperation | null,
    expectedSaveState: SafeSaveState,
    observationId?: string,
  ): boolean {
    if (
      !this.isContextValid() ||
      this.isOperationPending() ||
      this._isLoadingRows() ||
      this._isLoadingDetail() ||
      this.saveState() !== expectedSaveState ||
      this.rowService.saveState() !== expectedSaveState ||
      !obs ||
      !op
    ) {
      return false;
    }
    if ('isTruncated' in obs && obs.isTruncated) {
      return false;
    }
    if (observationId !== undefined && observationId !== obs.observationId) {
      return false;
    }
    const obsTargetId = 'targetRowId' in obs ? obs.targetRowId : obs.rowId;
    const opTargetId = op.targetRowId;
    if (op.kind !== 'CREATE' && obsTargetId !== opTargetId) {
      return false;
    }
    const activeOrchard = this._currentOrchardId();
    const activeZone = this._selectedZoneId();
    const serviceOrchard = this.rowService.currentOrchardId();
    const serviceZone = this.rowService.selectedZoneId();

    if (
      !activeOrchard ||
      !activeZone ||
      activeOrchard !== serviceOrchard ||
      activeZone !== serviceZone
    ) {
      return false;
    }

    return (
      obs.operationId === op.operationId &&
      obs.kind === op.kind &&
      obs.orchardId === activeOrchard &&
      obs.zoneId === activeZone &&
      obs.serviceOrchardId === activeOrchard &&
      obs.serviceZoneId === activeZone &&
      obs.epoch === this._activeEpoch() &&
      obs.contextGen === this._contextGeneration &&
      obs.serviceGen === this.rowService.getContextGeneration() &&
      obs.readGen === this._rowsRequestGen
    );
  }

  private isPageLoadResultCurrent(result: PageLoadResult, token: ActiveRowOperationToken): boolean {
    if (!this.canPublishOperation(token)) {
      return false;
    }
    const activeOrchard = this._currentOrchardId();
    const activeZone = this._selectedZoneId();
    const serviceOrchard = this.rowService.currentOrchardId();
    const serviceZone = this.rowService.selectedZoneId();

    return (
      result.rowsRequestGen === this._rowsRequestGen &&
      result.orchardId === activeOrchard &&
      result.zoneId === activeZone &&
      result.orchardId === serviceOrchard &&
      result.zoneId === serviceZone &&
      result.epoch === this._activeEpoch() &&
      result.contextGen === this._contextGeneration &&
      result.serviceGen === this.rowService.getContextGeneration() &&
      token.serviceGen === this.rowService.getContextGeneration()
    );
  }

  private isPostSaveRecoveryActive(): boolean {
    const rec = this._postSaveRecovery;
    if (!rec) {
      return false;
    }
    const contextMatches =
      rec.orchardId === this._currentOrchardId() &&
      rec.zoneId === this._selectedZoneId() &&
      rec.orchardId === this.rowService.currentOrchardId() &&
      rec.zoneId === this.rowService.selectedZoneId() &&
      rec.epoch === this._activeEpoch() &&
      rec.contextGen === this._contextGeneration;

    if (!contextMatches) {
      return false;
    }

    if (rec.targetRowId !== null) {
      const detail = this._selectedRowDetail();
      if (
        this._selectedRowId() !== rec.targetRowId ||
        !detail ||
        detail.id !== rec.targetRowId ||
        (rec.rowVersion !== undefined && detail.rowVersion !== rec.rowVersion)
      ) {
        return false;
      }
    }

    return true;
  }

  private setPostSaveRecovery(
    orchardId: string,
    zoneId: string,
    epoch: number,
    contextGen: number,
    targetRowId: string | null,
    rowVersion: string | undefined,
  ): void {
    this._postSaveRecovery = {
      id: ++this._postSaveRecoveryCounter,
      orchardId,
      zoneId,
      epoch,
      contextGen,
      readGen: this._rowsRequestGen,
      targetRowId,
      rowVersion,
    };
  }

  private clearPostSaveRecovery(): void {
    this._postSaveRecovery = null;
  }

  private transitionToUnknown(
    token: ActiveRowOperationToken,
    kind: 'CREATE' | 'UPDATE' | 'DELETE',
  ): void {
    this._unknownOperation.set({
      operationId: token.id,
      kind,
      orchardId: token.orchardId,
      zoneId: token.zoneId,
      epoch: token.epoch,
      contextGen: token.contextGen,
      localRequestGen: token.localRequestGen,
      serviceGen: token.serviceGen,
      targetRowId: token.targetRowId,
      initialRowVersion: token.initialRowVersion,
      submittedSnapshot: {
        rowName: token.submittedSnapshot.rowName,
        coordinates: deepCloneLineString(token.submittedSnapshot.coordinates),
        rowVersion: token.submittedSnapshot.rowVersion,
      },
    });
    this._unknownObservation.set(null);
    this.rowService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
  }

  private handleMutationError(
    err: unknown,
    token: ActiveRowOperationToken,
    kind: 'CREATE' | 'UPDATE' | 'DELETE',
  ): void {
    const s = this.rowService.saveState();
    if (s === 'UNKNOWN_OUTCOME_LOCKED') {
      this.transitionToUnknown(token, kind);
    } else if (s === 'CONFLICT_409') {
      if (kind === 'UPDATE' || kind === 'DELETE') {
        this._conflictOperation.set({
          operationId: token.id,
          kind,
          orchardId: token.orchardId,
          zoneId: token.zoneId,
          epoch: token.epoch,
          contextGen: token.contextGen,
          serviceGen: token.serviceGen,
          targetRowId: token.targetRowId ?? '',
          initialRowVersion: token.initialRowVersion,
          submittedSnapshot: {
            rowName: token.submittedSnapshot.rowName,
            coordinates: deepCloneLineString(token.submittedSnapshot.coordinates),
            rowVersion: token.submittedSnapshot.rowVersion,
          },
        });
      }
      this._conflictObservation.set(null);
    }
    if (this.canPublishOperation(token) && !(err instanceof HandledHttpError)) {
      const summaryKey = kind === 'DELETE' ? 'Delete Planting Row Error' : 'Validation Error';
      const formatted = formatOrchardToastError(err, this.translate, summaryKey);
      if (formatted && this.messageService) {
        this.messageService.add({
          severity: 'error',
          summary: formatted.summary,
          detail: formatted.detail,
        });
      }
    }
  }

  private abortAndClearInFlightDetail(): void {
    this.cancelInFlightDetailIfOwned();
    if (this._isLoadingDetail()) {
      this._detailRequestGen++;
      this._isLoadingDetail.set(false);
      this._detailError.set(null);
    }
    this.clearSelectionAndDraft();
  }

  private pushUndoSnapshot(): void {
    const currentCanon = this._draftCanonical();
    if (currentCanon.length === 0) {
      return;
    }
    const snapshot: UndoSnapshot = {
      vertices: deepCloneCanonical(currentCanon),
      selectedVertexIndex: this._selectedVertexIndex(),
    };
    this._undoStack.set([...this._undoStack(), snapshot]);
  }

  private cancelInFlightDetailIfOwned(): void {
    if (
      this._isLoadingDetail() &&
      this._lastCapturedDetailServiceGen !== null &&
      this.rowService.getContextGeneration() === this._lastCapturedDetailServiceGen &&
      this.rowService.currentOrchardId() === this._lastCapturedOrchardId &&
      this.rowService.selectedZoneId() === this._lastCapturedZoneId
    ) {
      this.rowService.cancelPendingDetailLoad(true);
    }
  }

  private resetOwnedServiceState(): void {
    if (
      this._lastCapturedOrchardId !== null &&
      this._lastCapturedZoneId !== null &&
      this._lastCapturedRowsServiceGen !== null &&
      this.rowService.getContextGeneration() === this._lastCapturedRowsServiceGen &&
      this.rowService.currentOrchardId() === this._lastCapturedOrchardId &&
      this.rowService.selectedZoneId() === this._lastCapturedZoneId
    ) {
      this.rowService.resetState(null);
    }
  }

  private isRowsRequestCurrent(token: RowsRequestToken): boolean {
    return (
      !this._isDestroyed() &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.authService.sessionEpoch() === token.epoch &&
      this._activeEpoch() === token.epoch &&
      this._currentOrchardId() === token.orchardId &&
      this._selectedZoneId() === token.zoneId &&
      this._contextGeneration === token.contextGen &&
      this._rowsRequestGen === token.rowsRequestGen &&
      this.zoneCoordinator.currentOrchardId() === token.orchardId &&
      this.zoneCoordinator.isAllZonesComplete() &&
      this.zoneCoordinator.allZones().some((z) => z.id === token.zoneId)
    );
  }

  private isDetailRequestCurrent(token: DetailRequestToken): boolean {
    return (
      !this._isDestroyed() &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.authService.sessionEpoch() === token.epoch &&
      this._activeEpoch() === token.epoch &&
      this._currentOrchardId() === token.orchardId &&
      this._selectedZoneId() === token.zoneId &&
      this._contextGeneration === token.contextGen &&
      this._detailRequestGen === token.detailRequestGen &&
      this.zoneCoordinator.currentOrchardId() === token.orchardId &&
      this.zoneCoordinator.isAllZonesComplete() &&
      this.zoneCoordinator.allZones().some((z) => z.id === token.zoneId)
    );
  }

  private async executeLoadRowsDetailed(
    orchardId: string,
    zoneId: string,
    pageIndex: number,
  ): Promise<PageLoadResult> {
    const token: RowsRequestToken = {
      orchardId,
      zoneId,
      epoch: this.authService.sessionEpoch(),
      contextGen: this._contextGeneration,
      rowsRequestGen: ++this._rowsRequestGen,
    };

    this._isLoadingRows.set(true);
    this._rowsError.set(null);
    this._isPageAuthoritative.set(false);

    const servicePromise = this.rowService.loadRows(
      orchardId,
      zoneId,
      pageIndex,
      this._pageSize(),
      token.epoch,
    );

    // Synchronously capture service ownership BEFORE await
    const capturedServiceGen = this.rowService.getContextGeneration();
    this._lastCapturedRowsServiceGen = capturedServiceGen;
    this._lastCapturedOrchardId = orchardId;
    this._lastCapturedZoneId = zoneId;

    try {
      const res = await servicePromise;

      if (!this.isRowsRequestCurrent(token)) {
        if (token.rowsRequestGen === this._rowsRequestGen) {
          this._isLoadingRows.set(false);
        }
        return {
          success: false,
          orchardId: token.orchardId,
          zoneId: token.zoneId,
          epoch: token.epoch,
          contextGen: token.contextGen,
          serviceGen: capturedServiceGen,
          rowsRequestGen: token.rowsRequestGen,
          pageIndex,
          totalPages: 0,
          totalCount: 0,
          items: [],
          isAuthoritative: false,
        };
      }

      const items = deepClonePlantingRows(res.items ?? []);
      const totalPages = res.metadata?.totalPages ?? 0;
      const totalCount = res.metadata?.totalCount ?? 0;
      const requestedPageNumber = pageIndex + 1;
      const requestedPageSize = this._pageSize();
      const actualPageNumber = res.metadata?.pageNumber;
      const actualPageSize = res.metadata?.pageSize;
      const isPageIdentityValid =
        actualPageNumber === requestedPageNumber && actualPageSize === requestedPageSize;
      const isRangeValid = isPageIndexValid(pageIndex, totalPages);
      const isValid = isPageIdentityValid && isRangeValid;

      this._rows.set(items);
      this._totalCount.set(totalCount);
      this._pageIndex.set(pageIndex);
      this._isPageAuthoritative.set(isValid);
      this._isLoadingRows.set(false);
      if (!isValid) {
        this._rowsError.set(
          !isPageIdentityValid
            ? 'Page metadata does not match requested target.'
            : 'Requested page is out of range.',
        );
      } else {
        this._rowsError.set(null);
      }
      return {
        success: true,
        orchardId: token.orchardId,
        zoneId: token.zoneId,
        epoch: token.epoch,
        contextGen: token.contextGen,
        serviceGen: capturedServiceGen,
        rowsRequestGen: token.rowsRequestGen,
        pageIndex,
        totalPages,
        totalCount,
        items,
        isAuthoritative: isValid,
      };
    } catch (err: unknown) {
      if (!this.isRowsRequestCurrent(token)) {
        if (token.rowsRequestGen === this._rowsRequestGen) {
          this._isLoadingRows.set(false);
        }
        return {
          success: false,
          orchardId: token.orchardId,
          zoneId: token.zoneId,
          epoch: token.epoch,
          contextGen: token.contextGen,
          serviceGen: capturedServiceGen,
          rowsRequestGen: token.rowsRequestGen,
          pageIndex,
          totalPages: 0,
          totalCount: 0,
          items: [],
          isAuthoritative: false,
        };
      }

      this._rows.set([]);
      this._totalCount.set(0);
      this._isPageAuthoritative.set(false);
      this._isLoadingRows.set(false);
      this._rowsError.set(this.parseErrorMessage(err, 'Failed to load planting rows.'));
      return {
        success: false,
        orchardId: token.orchardId,
        zoneId: token.zoneId,
        epoch: token.epoch,
        contextGen: token.contextGen,
        serviceGen: capturedServiceGen,
        rowsRequestGen: token.rowsRequestGen,
        pageIndex,
        totalPages: 0,
        totalCount: 0,
        items: [],
        isAuthoritative: false,
      };
    }
  }

  private async executeLoadRows(
    orchardId: string,
    zoneId: string,
    pageIndex: number,
  ): Promise<boolean> {
    const result = await this.executeLoadRowsDetailed(orchardId, zoneId, pageIndex);
    return result.success && result.isAuthoritative;
  }

  private async executeLoadDetail(
    orchardId: string,
    zoneId: string,
    rowId: string,
  ): Promise<boolean> {
    const token: DetailRequestToken = {
      orchardId,
      zoneId,
      rowId,
      epoch: this.authService.sessionEpoch(),
      contextGen: this._contextGeneration,
      detailRequestGen: ++this._detailRequestGen,
    };

    this._isLoadingDetail.set(true);
    this._detailError.set(null);

    const detailPromise = this.rowService.loadRowDetail(orchardId, zoneId, rowId, {
      applySelection: false,
      expectedEpoch: token.epoch,
    });

    // Synchronously capture service ownership BEFORE await
    this._lastCapturedDetailServiceGen = this.rowService.getContextGeneration();
    this._lastCapturedOrchardId = orchardId;
    this._lastCapturedZoneId = zoneId;

    try {
      const detail = await detailPromise;

      if (!this.isDetailRequestCurrent(token)) {
        if (token.detailRequestGen === this._detailRequestGen) {
          this._isLoadingDetail.set(false);
        }
        return false;
      }

      const cloned = deepClonePlantingRow(detail);
      if (!cloned || !cloned.rowVersion || !cloned.rowLineGeometry?.coordinates) {
        this._selectedRowDetail.set(null);
        this._rowVersion.set(undefined);
        this._isLoadingDetail.set(false);
        this._detailError.set(
          'Contract violation: Missing row version or coordinates in row detail.',
        );
        return false;
      }

      this._selectedRowDetail.set(cloned);
      this._rowVersion.set(cloned.rowVersion);
      this._isLoadingDetail.set(false);
      return true;
    } catch (err: unknown) {
      if (!this.isDetailRequestCurrent(token)) {
        if (token.detailRequestGen === this._detailRequestGen) {
          this._isLoadingDetail.set(false);
        }
        return false;
      }

      this._selectedRowDetail.set(null);
      this._rowVersion.set(undefined);
      this._isLoadingDetail.set(false);
      this._detailError.set(this.parseErrorMessage(err, 'Failed to load planting row detail.'));
      return false;
    }
  }

  private clearSelectionAndDraft(): void {
    this._selectedMapRowId = null;
    this._selectedRowId.set(null);
    this._selectedRowDetail.set(null);
    this._rowVersion.set(undefined);
    this._detailError.set(null);

    this._mode.set('VIEW');
    this._formRowName.set('');
    this._draftCoords.set([]);
    this._draftCanonical.set([]);
    this._selectedVertexIndex.set(null);
    this._undoStack.set([]);
    this._originalSavedBaseline.set(null);

    this.dismissFarPositions();
  }

  private invalidateAndClearState(): void {
    this._contextGeneration++;
    this._rowsRequestGen++;
    this._detailRequestGen++;

    this.cancelInFlightDetailIfOwned();
    this.resetOwnedServiceState();

    this._activeOperation.set(null);
    this._unknownOperation.set(null);
    this._unknownObservation.set(null);
    this._conflictOperation.set(null);
    this._conflictObservation.set(null);
    this.clearPostSaveRecovery();

    this._currentOrchardId.set(null);
    this._selectedZoneId.set(null);
    this._requestedOrchardId = null;
    this._requestedZoneId = null;
    this._lastCapturedRowsServiceGen = null;
    this._lastCapturedDetailServiceGen = null;
    this._lastCapturedOrchardId = null;
    this._lastCapturedZoneId = null;

    this.clearLocalData();
  }

  private clearLocalData(): void {
    this._rows.set([]);
    this._externalZonePeerRows.set(null);
    this._totalCount.set(0);
    this._pageIndex.set(0);
    this._pageSize.set(20);
    this._isLoadingRows.set(false);
    this._rowsError.set(null);
    this._isPageAuthoritative.set(false);

    this.clearSelectionAndDraft();
  }

  /**
   * Resolves a read failure without exposing backend prose.
   * @param err - Rejected read.
   * @param defaultMessage - Safe fallback translation key.
   * @returns Localized read failure message.
   */
  private parseErrorMessage(err: unknown, defaultMessage: string): string {
    const key = getBackendErrorMessageKey(parseOrchardError(err).errorCode) ?? defaultMessage;
    return this.translate.instant(key) || key;
  }
}
