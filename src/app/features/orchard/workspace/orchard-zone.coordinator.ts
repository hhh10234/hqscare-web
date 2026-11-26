import { computed, effect, inject, Injectable, OnDestroy, signal, untracked } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { ZoneDto } from '@api/models/zone-dto';
import { AuthService } from '@core/auth/auth.service';
import { TRACE_ID_SUFFIX_TEMPLATE } from '@core/http/constants/http-error.constants';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import {
  GeometryValidationResult,
  PolygonCoordinates,
  SafeSaveState,
} from '../models/orchard-geo.model';
import { OrchardContextService } from '../services/orchard-context.service';
import { OrchardZoneService } from '../services/orchard-zone.service';
import { formatOrchardToastError } from '../utils/orchard-error.util';
import {
  areCoordinatesEqual,
  deepCloneCoordinates,
  validatePolygonCoordinates,
} from '../utils/orchard-geo.util';

export type ZoneCoordinatorMode = 'VIEW' | 'CREATE' | 'EDIT';

export type ActiveOperationKind =
  'MUTATION_CREATE' | 'MUTATION_EDIT' | 'MUTATION_DELETE' | 'RECONCILE' | 'RECOVERY_DETAIL';

interface ActiveOperationToken {
  readonly id: number;
  readonly orchardId: string;
  readonly epoch: number;
  readonly loadGen: number;
  readonly kind: ActiveOperationKind;
}

interface UnknownOperationRecord {
  readonly kind: 'CREATE' | 'UPDATE' | 'DELETE';
  readonly orchardId: string;
  readonly epoch: number;
  readonly generation: number;
  readonly targetZoneId: string | null;
  readonly draftName: string;
  readonly draftCoordinates: PolygonCoordinates;
  readonly initialRowVersion?: string;
}

interface RecoveryRecord {
  readonly orchardId: string;
  readonly epoch: number;
  readonly kind: 'CREATE' | 'UPDATE' | 'DELETE';
  readonly targetZoneId: string | null;
  readonly draftName: string;
  readonly draftCoordinates: PolygonCoordinates;
  readonly initialRowVersion?: string;
}

/**
 * Coordinator managing Zone spatial collection, detail loading, local editing drafts,
 * and authoritative mutation/reconciliation state machines for the unified orchard map workspace (UC-034).
 */
@Injectable()
export class OrchardZoneCoordinator implements OnDestroy {
  private readonly zoneService = inject(OrchardZoneService);
  private readonly authService = inject(AuthService);
  private readonly contextService = inject(OrchardContextService);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });

  private readonly _isDestroyed = signal<boolean>(false);
  private loadGeneration = 0;
  private detailGeneration = 0;
  private readonly _activeEpoch = signal<number>(this.authService.sessionEpoch());

  private readonly _currentOrchardId = signal<string | null>(null);

  // Complete collection state
  private readonly _allZones = signal<ZoneDto[]>([]);
  private readonly _isLoadingAllZones = signal<boolean>(false);
  private readonly _allZonesError = signal<string | null>(null);
  private readonly _isAllZonesComplete = signal<boolean>(false);

  // Selection & Detail state
  private readonly _selectedZoneId = signal<string | null>(null);
  private readonly _selectedZoneDetail = signal<ZoneDto | null>(null);
  private readonly _detailLoading = signal<boolean>(false);
  private readonly _detailError = signal<string | null>(null);

  // Draft / Mode state
  private readonly _mode = signal<ZoneCoordinatorMode>('VIEW');
  private readonly _zoneCode = signal<string>('');
  private readonly _rowVersion = signal<string | undefined>(undefined);
  private readonly _draftZoneName = signal<string>('');
  private readonly _canonicalCoordinates = signal<PolygonCoordinates>([]);
  private readonly _draftCoordinates = signal<PolygonCoordinates>([]);
  private readonly _isGeometryValid = signal<boolean>(false);

  // Operation Token & In-Flight State
  private operationTokenCounter = 0;
  private readonly _activeOperation = signal<ActiveOperationToken | null>(null);
  private _unknownOperation: UnknownOperationRecord | null = null;
  private readonly _recoveryRecord = signal<RecoveryRecord | null>(null);
  private readonly _reconcileAmbiguous = signal<boolean>(false);

  /** Whether active orchard, session, and role ownership are valid */
  readonly isContextValid = computed<boolean>(() => {
    if (this._isDestroyed()) {
      return false;
    }
    const state = this.authService.sessionState();
    const role = this.authService.currentRole();
    const epoch = this.authService.sessionEpoch();
    const contextOrchardId = this.contextService.orchardId();
    const localOrchardId = this._currentOrchardId();

    return (
      state === 'authenticated' &&
      role === 'OrchardOwner' &&
      epoch === this._activeEpoch() &&
      contextOrchardId !== null &&
      localOrchardId !== null &&
      contextOrchardId === localOrchardId
    );
  });

  /** Current active orchard ID */
  readonly currentOrchardId = computed<string | null>(() =>
    this.isContextValid() ? this._currentOrchardId() : null,
  );

  /** Complete list of zones for the orchard map */
  readonly allZones = computed<ZoneDto[]>(() => (this.isContextValid() ? this._allZones() : []));

  /** Loading indicator for the complete zones collection */
  readonly isLoadingAllZones = computed<boolean>(() =>
    this.isContextValid() ? this._isLoadingAllZones() : false,
  );

  /** Error message from loading all zones */
  readonly allZonesError = computed<string | null>(() =>
    this.isContextValid() ? this._allZonesError() : null,
  );

  /** Whether the collection of all zones is authoritative and complete */
  readonly isAllZonesComplete = computed<boolean>(() =>
    this.isContextValid() ? this._isAllZonesComplete() : false,
  );

  /** UUID of the currently selected zone */
  readonly selectedZoneId = computed<string | null>(() =>
    this.isContextValid() ? this._selectedZoneId() : null,
  );

  /** Authoritative detail of the currently selected zone */
  readonly selectedZone = computed<ZoneDto | null>(() =>
    this.isContextValid() ? this._selectedZoneDetail() : null,
  );

  /** Loading indicator for single zone detail */
  readonly detailLoading = computed<boolean>(() =>
    this.isContextValid() ? this._detailLoading() : false,
  );

  /** Error message from loading zone detail */
  readonly detailError = computed<string | null>(() =>
    this.isContextValid() ? this._detailError() : null,
  );

  /** Current interaction mode */
  readonly mode = computed<ZoneCoordinatorMode>(() =>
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

  /** Read-only zone code */
  readonly zoneCode = computed<string>(() => (this.isContextValid() ? this._zoneCode() : ''));

  /** Concurrency row version token of the selected zone */
  readonly rowVersion = computed<string | undefined>(() =>
    this.isContextValid() ? this._rowVersion() : undefined,
  );

  /** Authoritative canonical polygon coordinates */
  readonly canonicalCoordinates = computed<PolygonCoordinates>(() =>
    this.isContextValid() ? this._canonicalCoordinates() : [],
  );

  /** Active working draft polygon coordinates */
  readonly draftCoordinates = computed<PolygonCoordinates>(() =>
    this.isContextValid() ? this._draftCoordinates() : [],
  );

  /** Coordinates destined for active map display */
  readonly displayCoordinates = computed<PolygonCoordinates>(() => {
    if (!this.isContextValid()) {
      return [];
    }
    return this.isEditing() ? this._draftCoordinates() : this._canonicalCoordinates();
  });

  /** Current zone name draft */
  readonly draftZoneName = computed<string>(() =>
    this.isContextValid() ? this._draftZoneName() : '',
  );

  /** Whether draft geometry is valid */
  readonly isGeometryValid = computed<boolean>(() =>
    this.isContextValid() ? this._isGeometryValid() : false,
  );

  /** Whether draft name is valid (non-empty after trim, length <= 100) */
  readonly isNameValid = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    const name = this._draftZoneName().trim();
    return name.length >= 1 && name.length <= 100;
  });

  /** Whether both geometry and name drafts are valid */
  readonly isValid = computed<boolean>(() => this.isGeometryValid() && this.isNameValid());

  /** Whether the user has modified the draft name or coordinates */
  readonly isDirty = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    const currentMode = this._mode();
    if (currentMode === 'VIEW') {
      return false;
    }
    if (currentMode === 'CREATE') {
      return this._draftZoneName().trim().length > 0 || this._draftCoordinates().length > 0;
    }
    if (currentMode === 'EDIT') {
      const originalName = (this._selectedZoneDetail()?.zoneName ?? '').trim();
      const isNameChanged = this._draftZoneName().trim() !== originalName;
      const isCoordsChanged = !areCoordinatesEqual(
        this._draftCoordinates(),
        this._canonicalCoordinates(),
      );
      return isNameChanged || isCoordsChanged;
    }
    return false;
  });

  /** Mutation safe-save state machine status forwarded from OrchardZoneService */
  readonly saveState = computed<SafeSaveState>(() =>
    this.isContextValid() ? this.zoneService.saveState() : 'IDLE_PRISTINE',
  );

  /** Whether mutation operations are locked */
  readonly isSaveLocked = computed<boolean>(() => {
    const s = this.saveState();
    return s === 'SAVING_LOCKED' || s === 'UNKNOWN_OUTCOME_LOCKED';
  });

  /** Mutation error message forwarded from OrchardZoneService */
  readonly saveError = computed<string | null>(() =>
    this.isContextValid() ? this.zoneService.saveError() : null,
  );

  /** Field-level errors forwarded from OrchardZoneService */
  readonly fieldErrors = computed<Record<string, string[]>>(() =>
    this.isContextValid() ? this.zoneService.fieldErrors() : {},
  );

  /** Unmapped validation errors forwarded from OrchardZoneService */
  readonly unmappedErrors = computed<string[]>(() =>
    this.isContextValid() ? this.zoneService.unmappedErrors() : [],
  );

  /** RFC 9457 Trace ID forwarded from OrchardZoneService */
  readonly traceId = computed<string | null>(() =>
    this.isContextValid() ? this.zoneService.traceId() : null,
  );

  /** Whether an unknown outcome is currently locked and requires reconciliation */
  readonly needsReconcileConfirm = computed<boolean>(() => {
    return this.isContextValid() && this.saveState() === 'UNKNOWN_OUTCOME_LOCKED';
  });

  /** Whether a mutation or reconcile operation is currently in-flight */
  readonly isOperationPending = computed<boolean>(() => this._activeOperation() !== null);

  /** Kind of the active in-flight operation */
  readonly activeOperationKind = computed<ActiveOperationKind | null>(
    () => this._activeOperation()?.kind ?? null,
  );

  /** Whether a recovery detail operation is pending */
  readonly hasPendingRecovery = computed<boolean>(
    () => this.isContextValid() && this._recoveryRecord() !== null,
  );

  /** Whether a reconcile operation yielded ambiguous candidate matches */
  readonly isReconcileAmbiguous = computed<boolean>(
    () => this.isContextValid() && this._reconcileAmbiguous(),
  );

  /** Whether the current draft can be authoritatively saved */
  readonly canSave = computed<boolean>(() => {
    if (!this.isContextValid()) {
      return false;
    }
    if (this.isSaveLocked()) {
      return false;
    }
    if (this.isLoadingAllZones() || this.detailLoading()) {
      return false;
    }
    if (this.isOperationPending()) {
      return false;
    }
    if (this._recoveryRecord() !== null) {
      return false;
    }
    const currentMode = this._mode();
    if (currentMode !== 'CREATE' && currentMode !== 'EDIT') {
      return false;
    }
    if (currentMode === 'EDIT') {
      const detail = this._selectedZoneDetail();
      const selectedId = this._selectedZoneId();
      const rowVer = this._rowVersion();
      if (
        !detail ||
        !selectedId ||
        !rowVer ||
        detail.id !== selectedId ||
        detail.rowVersion !== rowVer
      ) {
        return false;
      }
    }
    if (!this.isValid()) {
      return false;
    }
    return this.isDirty();
  });

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();
      const contextOrchardId = this.contextService.orchardId();

      if (state !== 'authenticated' || role !== 'OrchardOwner') {
        if (this._currentOrchardId() !== null) {
          untracked(() => this.resetContext());
        }
      } else if (epoch !== this._activeEpoch()) {
        this._activeEpoch.set(epoch);
        if (this._currentOrchardId() !== null) {
          untracked(() => this.resetContext());
        }
      } else if (contextOrchardId !== this._currentOrchardId()) {
        if (this._currentOrchardId() !== null) {
          untracked(() => this.resetContext());
        }
      }
    });
  }

  ngOnDestroy(): void {
    this._isDestroyed.set(true);
    ++this.loadGeneration;
    ++this.detailGeneration;
    this.resetStateInternal();
  }

  /**
   * Authoritatively sets active orchard context and loads the full zone collection.
   * True owner changes invalidate previous operations and reset state immediately.
   *
   * @param {string} orchardId - Target orchard UUID.
   * @returns {Promise<void>} Resolves when initial collection load completes.
   */
  async setContext(orchardId: string): Promise<void> {
    if (this._isDestroyed()) {
      return;
    }
    if (!orchardId) {
      this.resetContext();
      return;
    }

    const currentEpoch = this.authService.sessionEpoch();
    const currentState = this.authService.sessionState();
    const currentRole = this.authService.currentRole();
    const currentContextOrchardId = this.contextService.orchardId();

    if (
      currentState !== 'authenticated' ||
      currentRole !== 'OrchardOwner' ||
      currentContextOrchardId !== orchardId
    ) {
      this.resetContext();
      return;
    }

    const isSameOwnerContext =
      this._currentOrchardId() === orchardId && this._activeEpoch() === currentEpoch;

    if (isSameOwnerContext) {
      if (
        this.isSaveLocked() ||
        this.isDirty() ||
        this._isLoadingAllZones() ||
        this._detailLoading() ||
        this._isAllZonesComplete() ||
        this.isOperationPending()
      ) {
        return;
      }
    }

    // True owner change: invalidate before pending guard
    this._activeEpoch.set(currentEpoch);
    const gen = ++this.loadGeneration;
    ++this.detailGeneration;
    this.resetStateInternal();
    this._currentOrchardId.set(orchardId);
    this._isLoadingAllZones.set(true);

    this.zoneService.resetState(orchardId);

    try {
      const list = await this.zoneService.loadAllZones(orchardId);

      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }

      this._allZones.set(list.items ?? []);
      this._isAllZonesComplete.set(true);
      this._isLoadingAllZones.set(false);
      this._allZonesError.set(null);
    } catch {
      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }

      this._isLoadingAllZones.set(false);
      this._isAllZonesComplete.set(false);
      this._allZonesError.set(
        this.translate.instant('Failed to load zones') || 'Failed to load zones',
      );
      this._allZones.set([]);
    }
  }

  /**
   * Resets coordinator state and invalidates any pending background operations.
   *
   * @returns {void}
   */
  resetContext(): void {
    if (this._isDestroyed()) {
      return;
    }
    ++this.loadGeneration;
    ++this.detailGeneration;
    this.resetStateInternal();
    this.zoneService.resetState(null);
  }

  /**
   * Refreshes the complete collection of zones for the current active orchard.
   *
   * @returns {Promise<void>} Resolves when collection reload settles.
   */
  async reloadAllZones(): Promise<void> {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.isSaveLocked() ||
      this.isDirty() ||
      this._isLoadingAllZones()
    ) {
      return;
    }

    const orchardId = this._currentOrchardId();
    if (!orchardId) {
      return;
    }

    const gen = ++this.loadGeneration;
    const currentEpoch = this.authService.sessionEpoch();
    this._isLoadingAllZones.set(true);
    this._allZonesError.set(null);

    try {
      const list = await this.zoneService.loadAllZones(orchardId);

      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }

      const items = list.items ?? [];
      this.applyCollectionItemsInternal(items);
    } catch {
      if (
        this._isDestroyed() ||
        gen !== this.loadGeneration ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }

      this._isLoadingAllZones.set(false);
      this._isAllZonesComplete.set(false);
      this._allZonesError.set(
        this.translate.instant('Failed to load zones') || 'Failed to load zones',
      );
    }
  }

  /**
   * Selects a zone by ID, fetches authoritative detail, and establishes read-only view state.
   *
   * @param {string | null} zoneId - Target zone UUID, or null to clear selection.
   * @returns {Promise<void>} Resolves when selection and detail loading settle.
   */
  async selectZone(zoneId: string | null): Promise<void> {
    if (this._isDestroyed() || !this.isContextValid()) {
      return;
    }

    if (
      this.isOperationPending() ||
      this.isSaveLocked() ||
      this.isDirty() ||
      this._recoveryRecord() !== null
    ) {
      return;
    }

    if (!zoneId) {
      ++this.detailGeneration;
      this._selectedZoneId.set(null);
      this._selectedZoneDetail.set(null);
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._mode.set('VIEW');
      this._zoneCode.set('');
      this._rowVersion.set(undefined);
      this._draftZoneName.set('');
      this._canonicalCoordinates.set([]);
      this._draftCoordinates.set([]);
      this._isGeometryValid.set(false);
      return;
    }

    if (!this.isAllZonesComplete()) {
      return;
    }

    const summaryZone = this._allZones().find((z) => z.id === zoneId);
    if (!summaryZone) {
      return;
    }

    if (this._selectedZoneId() === zoneId) {
      if (this._detailLoading() || this._selectedZoneDetail() !== null) {
        return;
      }
    }

    const gen = ++this.detailGeneration;
    const orchardId = this._currentOrchardId();
    if (!orchardId) {
      return;
    }
    const currentEpoch = this.authService.sessionEpoch();

    this._selectedZoneId.set(zoneId);
    this._selectedZoneDetail.set(null);
    this._detailLoading.set(true);
    this._detailError.set(null);
    this._mode.set('VIEW');
    this._zoneCode.set(summaryZone.zoneCode ?? '');
    this._rowVersion.set(undefined);
    this._draftZoneName.set(summaryZone.zoneName ?? '');
    const summaryCoords = deepCloneCoordinates(summaryZone.zonePolygon?.coordinates);
    this._canonicalCoordinates.set(summaryCoords);
    this._draftCoordinates.set(deepCloneCoordinates(summaryCoords));
    this._isGeometryValid.set(validatePolygonCoordinates(summaryCoords).isValid);

    try {
      const detail = await this.zoneService.loadZoneDetail(orchardId, zoneId);

      if (
        this._isDestroyed() ||
        gen !== this.detailGeneration ||
        this._selectedZoneId() !== zoneId ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }

      this._selectedZoneDetail.set(detail);
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._zoneCode.set(detail.zoneCode ?? '');
      this._rowVersion.set(detail.rowVersion);
      this._draftZoneName.set(detail.zoneName ?? '');
      const detailCoords = deepCloneCoordinates(detail.zonePolygon?.coordinates);
      this._canonicalCoordinates.set(detailCoords);
      this._draftCoordinates.set(deepCloneCoordinates(detailCoords));
      this._isGeometryValid.set(validatePolygonCoordinates(detailCoords).isValid);
    } catch {
      if (
        this._isDestroyed() ||
        gen !== this.detailGeneration ||
        this._selectedZoneId() !== zoneId ||
        this._currentOrchardId() !== orchardId ||
        this.authService.sessionEpoch() !== currentEpoch ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        this.contextService.orchardId() !== orchardId
      ) {
        return;
      }

      this._selectedZoneDetail.set(null);
      this._rowVersion.set(undefined);
      this._detailLoading.set(false);
      this._detailError.set(
        this.translate.instant('Failed to load zone detail') || 'Failed to load zone detail',
      );
    }
  }

  /**
   * Initiates creation of a new zone with an empty draft.
   *
   * @returns {boolean} True if creation draft mode was successfully entered.
   */
  startCreate(): boolean {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.isSaveLocked() ||
      this.isLoadingAllZones() ||
      this._detailLoading() ||
      this._recoveryRecord() !== null
    ) {
      return false;
    }

    if (this._mode() === 'CREATE') {
      return true;
    }

    if (this.isDirty()) {
      return false;
    }

    ++this.detailGeneration;
    this._mode.set('CREATE');
    this._selectedZoneId.set(null);
    this._selectedZoneDetail.set(null);
    this._detailLoading.set(false);
    this._detailError.set(null);

    this._zoneCode.set('');
    this._rowVersion.set(undefined);
    this._draftZoneName.set('');
    this._canonicalCoordinates.set([]);
    this._draftCoordinates.set([]);
    this._isGeometryValid.set(false);

    if (this.saveState() === 'IDLE_PRISTINE' || this.saveState() === 'SAVE_SUCCESS') {
      this.zoneService.setSaveState('IDLE_PRISTINE');
    }
    return true;
  }

  /**
   * Enters editing mode for the currently selected zone using authoritative server detail.
   *
   * @returns {boolean} True if edit mode was successfully entered.
   */
  startEditing(): boolean {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      !this._isAllZonesComplete() ||
      this.isSaveLocked() ||
      this.isLoadingAllZones() ||
      this._detailLoading() ||
      this._detailError() !== null ||
      this._recoveryRecord() !== null
    ) {
      return false;
    }

    const detail = this._selectedZoneDetail();
    const selectedId = this._selectedZoneId();
    const rowVer = this._rowVersion();
    if (
      !detail ||
      !selectedId ||
      !rowVer ||
      detail.id !== selectedId ||
      detail.rowVersion !== rowVer
    ) {
      return false;
    }

    if (this._mode() === 'EDIT') {
      return true;
    }

    this._mode.set('EDIT');
    this._zoneCode.set(detail.zoneCode ?? '');
    this._rowVersion.set(detail.rowVersion);
    this._draftZoneName.set(detail.zoneName ?? '');
    const coords = deepCloneCoordinates(detail.zonePolygon?.coordinates);
    this._canonicalCoordinates.set(coords);
    this._draftCoordinates.set(deepCloneCoordinates(coords));
    this._isGeometryValid.set(validatePolygonCoordinates(coords).isValid);

    if (this.saveState() === 'IDLE_PRISTINE' || this.saveState() === 'SAVE_SUCCESS') {
      this.zoneService.setSaveState('IDLE_PRISTINE');
    }
    return true;
  }

  /**
   * Cancels active creation or editing, discarding draft modifications.
   * Exits recovery mode atomically when not pending.
   *
   * @returns {void}
   */
  cancelEditing(): void {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.isSaveLocked()
    ) {
      return;
    }

    if (this._recoveryRecord() !== null) {
      this._recoveryRecord.set(null);
      this._mode.set('VIEW');
      this._selectedZoneId.set(null);
      this._selectedZoneDetail.set(null);
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._draftZoneName.set('');
      this._canonicalCoordinates.set([]);
      this._draftCoordinates.set([]);
      this._isGeometryValid.set(false);
      this._rowVersion.set(undefined);
      this._zoneCode.set('');
      if (this.saveState() === 'EDITING_DIRTY') {
        this.zoneService.setSaveState('IDLE_PRISTINE');
      }
      return;
    }

    if (this._reconcileAmbiguous()) {
      this._reconcileAmbiguous.set(false);
      this._mode.set('VIEW');
      this._selectedZoneId.set(null);
      this._selectedZoneDetail.set(null);
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._draftZoneName.set('');
      this._canonicalCoordinates.set([]);
      this._draftCoordinates.set([]);
      this._isGeometryValid.set(false);
      if (this.saveState() === 'EDITING_DIRTY') {
        this.zoneService.setSaveState('IDLE_PRISTINE');
      }
      return;
    }

    if (this._mode() === 'VIEW') {
      return;
    }

    if (this._mode() === 'CREATE') {
      this._mode.set('VIEW');
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._draftZoneName.set('');
      this._canonicalCoordinates.set([]);
      this._draftCoordinates.set([]);
      this._isGeometryValid.set(false);
    } else if (this._mode() === 'EDIT') {
      this._mode.set('VIEW');
      this._detailLoading.set(false);
      this._detailError.set(null);
      const detail = this._selectedZoneDetail();
      if (detail) {
        this._draftZoneName.set(detail.zoneName ?? '');
        const coords = deepCloneCoordinates(detail.zonePolygon?.coordinates);
        this._canonicalCoordinates.set(coords);
        this._draftCoordinates.set(deepCloneCoordinates(coords));
        this._isGeometryValid.set(validatePolygonCoordinates(coords).isValid);
      } else {
        this._draftZoneName.set('');
        this._canonicalCoordinates.set([]);
        this._draftCoordinates.set([]);
        this._isGeometryValid.set(false);
      }
    }

    if (this.saveState() === 'EDITING_DIRTY') {
      this.zoneService.setSaveState('IDLE_PRISTINE');
    }
  }

  /**
   * Reverts current draft modifications to the original canonical values.
   *
   * @returns {void}
   */
  revertDraft(): void {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.isSaveLocked() ||
      this._recoveryRecord() !== null ||
      this._mode() === 'VIEW'
    ) {
      return;
    }

    if (this._mode() === 'CREATE') {
      this._draftZoneName.set('');
      this._draftCoordinates.set([]);
      this._isGeometryValid.set(false);
    } else {
      const detail = this._selectedZoneDetail();
      this._draftZoneName.set(detail?.zoneName ?? '');
      this._draftCoordinates.set(deepCloneCoordinates(this._canonicalCoordinates()));
      this._isGeometryValid.set(validatePolygonCoordinates(this._canonicalCoordinates()).isValid);
    }

    if (this.saveState() === 'EDITING_DIRTY') {
      this.zoneService.setSaveState('IDLE_PRISTINE');
    }
  }

  /**
   * Updates the working draft zone name.
   *
   * @param {string} name - New draft zone name.
   * @returns {void}
   */
  updateZoneName(name: string): void {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.isSaveLocked() ||
      this._recoveryRecord() !== null ||
      this._mode() === 'VIEW'
    ) {
      return;
    }

    this._draftZoneName.set(name);
    if (this.saveState() === 'IDLE_PRISTINE' || this.saveState() === 'SAVE_SUCCESS') {
      this.zoneService.setSaveState('EDITING_DIRTY');
    }
  }

  /**
   * Updates the working draft polygon coordinates.
   *
   * @param {PolygonCoordinates} coords - New polygon coordinates.
   * @returns {void}
   */
  updateCoordinates(coords: PolygonCoordinates): void {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.isSaveLocked() ||
      this._recoveryRecord() !== null ||
      this._mode() === 'VIEW'
    ) {
      return;
    }

    this._draftCoordinates.set(coords);
    const validation = validatePolygonCoordinates(coords);
    this._isGeometryValid.set(validation.isValid);

    if (this.saveState() === 'IDLE_PRISTINE' || this.saveState() === 'SAVE_SUCCESS') {
      this.zoneService.setSaveState('EDITING_DIRTY');
    }
  }

  /**
   * Updates the validation status of the working draft geometry.
   *
   * @param {GeometryValidationResult} result - Geometry validation assessment.
   * @returns {void}
   */
  updateValidation(result: GeometryValidationResult): void {
    if (
      !this._isDestroyed() &&
      this.isContextValid() &&
      !this.isOperationPending() &&
      !this.isSaveLocked() &&
      this._recoveryRecord() === null &&
      this._mode() !== 'VIEW'
    ) {
      this._isGeometryValid.set(result.isValid);
    }
  }

  /**
   * Saves the current creation or edit draft to the backend.
   *
   * @returns {Promise<boolean>} True if mutation succeeded and was committed.
   */
  async save(): Promise<boolean> {
    if (!this.canSave()) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    if (!orchardId) {
      return false;
    }

    const currentEpoch = this.authService.sessionEpoch();
    const mode = this._mode();
    const draftName = this._draftZoneName().trim();
    const draftCoords = deepCloneCoordinates(this._draftCoordinates());
    const rowVersion = this._rowVersion();
    const targetZoneId = this._selectedZoneId();

    const token: ActiveOperationToken = {
      id: ++this.operationTokenCounter,
      orchardId,
      epoch: currentEpoch,
      loadGen: this.loadGeneration,
      kind: mode === 'CREATE' ? 'MUTATION_CREATE' : 'MUTATION_EDIT',
    };
    this._activeOperation.set(token);

    try {
      let savedZone: ZoneDto;
      if (mode === 'CREATE') {
        savedZone = await this.zoneService.createZone(
          orchardId,
          { zoneName: draftName, coordinates: draftCoords },
          { refreshPolicy: 'none' },
        );
      } else {
        if (!targetZoneId || !rowVersion) {
          return false;
        }
        savedZone = await this.zoneService.updateZone(
          orchardId,
          targetZoneId,
          { zoneName: draftName, coordinates: draftCoords, rowVersion },
          { refreshPolicy: 'none' },
        );
      }

      if (!this.isOperationCurrent(token)) {
        return false;
      }

      // Mutation committed authoritatively
      this._mode.set('VIEW');
      this._selectedZoneId.set(savedZone.id ?? null);
      this._selectedZoneDetail.set(savedZone);
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._zoneCode.set(savedZone.zoneCode ?? '');
      this._rowVersion.set(savedZone.rowVersion);
      this._draftZoneName.set(savedZone.zoneName ?? '');
      const canonicalCoords = deepCloneCoordinates(savedZone.zonePolygon?.coordinates);
      this._canonicalCoordinates.set(canonicalCoords);
      this._draftCoordinates.set(deepCloneCoordinates(canonicalCoords));
      this._isGeometryValid.set(validatePolygonCoordinates(canonicalCoords).isValid);
      this._unknownOperation = null;
      this._recoveryRecord.set(null);
      this._reconcileAmbiguous.set(false);

      // Background complete collection refresh
      const refreshResult = await this.refreshCompleteZonesInternal(token);
      if (!this.isOperationCurrent(token)) {
        return false;
      }

      if (refreshResult.success) {
        this.applyCollectionItemsInternal(refreshResult.items);
      } else {
        // Confirmed mutation success, but list refresh failed
        this._isAllZonesComplete.set(false);
        this._isLoadingAllZones.set(false);
        this._allZonesError.set(refreshResult.error ?? 'Failed to load zones');
      }

      return true;
    } catch (err: unknown) {
      if (!this.isOperationCurrent(token)) {
        return false;
      }
      if (this.zoneService.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
        this._unknownOperation = {
          kind: mode === 'CREATE' ? 'CREATE' : 'UPDATE',
          orchardId,
          epoch: currentEpoch,
          generation: this.loadGeneration,
          targetZoneId,
          draftName,
          draftCoordinates: draftCoords,
          initialRowVersion: rowVersion,
        };
      }
      if (!(err instanceof HandledHttpError)) {
        const formatted = formatOrchardToastError(err, this.translate, 'Validation Error');
        if (formatted && this.messageService) {
          this.messageService.add({
            severity: 'error',
            summary: formatted.summary,
            detail: formatted.detail,
          });
        }
      }
      return false;
    } finally {
      if (this.isOperationCurrent(token)) {
        this._activeOperation.set(null);
      }
    }
  }

  /**
   * Deletes the currently selected zone after verification.
   *
   * @returns {Promise<boolean>} True if deletion succeeded.
   */
  async deleteCurrentZone(): Promise<boolean> {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isSaveLocked() ||
      this.isOperationPending() ||
      this.isLoadingAllZones() ||
      this.detailLoading() ||
      this._allZonesError() !== null ||
      this._detailError() !== null ||
      !this.isAllZonesComplete() ||
      this.isDirty() ||
      this._recoveryRecord() !== null
    ) {
      return false;
    }

    const selectedId = this._selectedZoneId();
    const detail = this._selectedZoneDetail();
    const rowVer = this._rowVersion();
    if (
      !selectedId ||
      !detail ||
      !rowVer ||
      detail.id !== selectedId ||
      detail.rowVersion !== rowVer
    ) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    if (!orchardId) {
      return false;
    }

    const currentEpoch = this.authService.sessionEpoch();
    const token: ActiveOperationToken = {
      id: ++this.operationTokenCounter,
      orchardId,
      epoch: currentEpoch,
      loadGen: this.loadGeneration,
      kind: 'MUTATION_DELETE',
    };
    this._activeOperation.set(token);
    const draftName = (detail.zoneName ?? '').trim();
    const draftCoords = deepCloneCoordinates(detail.zonePolygon?.coordinates);

    try {
      await this.zoneService.deleteZone(orchardId, selectedId, rowVer, { refreshPolicy: 'none' });

      if (!this.isOperationCurrent(token)) {
        return false;
      }

      this._selectedZoneId.set(null);
      this._selectedZoneDetail.set(null);
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._mode.set('VIEW');
      this._zoneCode.set('');
      this._rowVersion.set(undefined);
      this._draftZoneName.set('');
      this._canonicalCoordinates.set([]);
      this._draftCoordinates.set([]);
      this._isGeometryValid.set(false);
      this._unknownOperation = null;
      this._recoveryRecord.set(null);
      this._reconcileAmbiguous.set(false);

      // Background complete collection refresh
      const refreshResult = await this.refreshCompleteZonesInternal(token);
      if (!this.isOperationCurrent(token)) {
        return false;
      }

      if (refreshResult.success) {
        this.applyCollectionItemsInternal(refreshResult.items);
      } else {
        this._isAllZonesComplete.set(false);
        this._isLoadingAllZones.set(false);
        this._allZonesError.set(refreshResult.error ?? 'Failed to load zones');
      }

      return true;
    } catch (err: unknown) {
      if (!this.isOperationCurrent(token)) {
        return false;
      }
      if (this.zoneService.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
        this._unknownOperation = {
          kind: 'DELETE',
          orchardId,
          epoch: currentEpoch,
          generation: this.loadGeneration,
          targetZoneId: selectedId,
          draftName,
          draftCoordinates: draftCoords,
          initialRowVersion: rowVer,
        };
      }
      if (!(err instanceof HandledHttpError)) {
        const formatted = formatOrchardToastError(err, this.translate, 'Delete Zone Error');
        if (formatted && this.messageService) {
          this.messageService.add({
            severity: 'error',
            summary: formatted.summary,
            detail: formatted.detail,
          });
        }
      }
      return false;
    } finally {
      if (this.isOperationCurrent(token)) {
        this._activeOperation.set(null);
      }
    }
  }

  /**
   * Reconciles an unknown mutation outcome against the authoritative server collection.
   *
   * @returns {Promise<void>} Resolves when reconciliation settles.
   */
  async reconcile(): Promise<void> {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.zoneService.saveState() !== 'UNKNOWN_OUTCOME_LOCKED'
    ) {
      return;
    }

    const unknownOp = this._unknownOperation;
    if (!unknownOp) {
      return;
    }

    const orchardId = this._currentOrchardId();
    if (
      !orchardId ||
      unknownOp.orchardId !== orchardId ||
      unknownOp.epoch !== this.authService.sessionEpoch()
    ) {
      return;
    }

    const token: ActiveOperationToken = {
      id: ++this.operationTokenCounter,
      orchardId,
      epoch: unknownOp.epoch,
      loadGen: this.loadGeneration,
      kind: 'RECONCILE',
    };
    this._activeOperation.set(token);
    this._isLoadingAllZones.set(true);
    this._allZonesError.set(null);

    try {
      const snapshot = await this.zoneService.reconcileUnknownAll(orchardId);
      if (!this.isOperationCurrent(token)) {
        return;
      }

      const items = snapshot.items ?? [];
      this.applyCollectionItemsInternal(items);

      if (unknownOp.kind === 'CREATE') {
        const candidates = items.filter(
          (z) =>
            (z.zoneName ?? '').trim() === unknownOp.draftName.trim() &&
            areCoordinatesEqual(
              deepCloneCoordinates(z.zonePolygon?.coordinates),
              unknownOp.draftCoordinates,
            ),
        );

        if (candidates.length >= 2) {
          this._mode.set('CREATE');
          this._reconcileAmbiguous.set(true);
          this._unknownOperation = null;
        } else if (candidates.length === 0) {
          this._mode.set('CREATE');
          this._reconcileAmbiguous.set(false);
          this._unknownOperation = null;
        } else {
          const candidate = candidates[0];
          if (!candidate.id) {
            this._mode.set('CREATE');
            this._unknownOperation = null;
            return;
          }
          const detailRes = await this.fetchZoneDetailAuthoritative(orchardId, candidate.id, token);
          if (!this.isOperationCurrent(token)) {
            return;
          }
          if (detailRes.success && detailRes.detail) {
            const det = detailRes.detail;
            const isNameMatch = (det.zoneName ?? '').trim() === unknownOp.draftName.trim();
            const isCoordsMatch = areCoordinatesEqual(
              deepCloneCoordinates(det.zonePolygon?.coordinates),
              unknownOp.draftCoordinates,
            );
            if (isNameMatch && isCoordsMatch) {
              this._selectedZoneId.set(det.id ?? null);
              this._selectedZoneDetail.set(det);
              this._detailLoading.set(false);
              this._detailError.set(null);
              this._zoneCode.set(det.zoneCode ?? '');
              this._rowVersion.set(det.rowVersion);
              this._draftZoneName.set(det.zoneName ?? '');
              const coords = deepCloneCoordinates(det.zonePolygon?.coordinates);
              this._canonicalCoordinates.set(coords);
              this._draftCoordinates.set(deepCloneCoordinates(coords));
              this._isGeometryValid.set(validatePolygonCoordinates(coords).isValid);
              this._mode.set('VIEW');
              this._reconcileAmbiguous.set(false);
              this._unknownOperation = null;
              this._recoveryRecord.set(null);
            } else {
              this._mode.set('CREATE');
              this._reconcileAmbiguous.set(false);
              this._recoveryRecord.set({
                orchardId,
                epoch: unknownOp.epoch,
                kind: 'CREATE',
                targetZoneId: candidate.id,
                draftName: unknownOp.draftName,
                draftCoordinates: unknownOp.draftCoordinates,
              });
              this._unknownOperation = null;
            }
          } else {
            this._mode.set('CREATE');
            this._reconcileAmbiguous.set(false);
            this._rowVersion.set(undefined);
            this._detailError.set(detailRes.error ?? 'Failed to load detail');
            this._recoveryRecord.set({
              orchardId,
              epoch: unknownOp.epoch,
              kind: 'CREATE',
              targetZoneId: candidate.id,
              draftName: unknownOp.draftName,
              draftCoordinates: unknownOp.draftCoordinates,
            });
            this._unknownOperation = null;
          }
        }
      } else if (unknownOp.kind === 'UPDATE') {
        const targetId = unknownOp.targetZoneId;
        const foundInList = targetId ? items.find((z) => z.id === targetId) : undefined;
        if (!foundInList || !targetId) {
          this._selectedZoneId.set(null);
          this._selectedZoneDetail.set(null);
          this._detailLoading.set(false);
          this._detailError.set(null);
          this._mode.set('VIEW');
          this._zoneCode.set('');
          this._rowVersion.set(undefined);
          this._draftZoneName.set('');
          this._canonicalCoordinates.set([]);
          this._draftCoordinates.set([]);
          this._isGeometryValid.set(false);
          this._unknownOperation = null;
          this._recoveryRecord.set(null);
        } else {
          const detailRes = await this.fetchZoneDetailAuthoritative(orchardId, targetId, token);
          if (!this.isOperationCurrent(token)) {
            return;
          }
          if (detailRes.success && detailRes.detail) {
            const det = detailRes.detail;
            this._selectedZoneDetail.set(det);
            this._detailLoading.set(false);
            this._detailError.set(null);
            this._zoneCode.set(det.zoneCode ?? '');
            this._rowVersion.set(det.rowVersion);
            const serverCoords = deepCloneCoordinates(det.zonePolygon?.coordinates);
            this._canonicalCoordinates.set(serverCoords);

            const isNameMatch = (det.zoneName ?? '').trim() === unknownOp.draftName.trim();
            const isCoordsMatch = areCoordinatesEqual(serverCoords, unknownOp.draftCoordinates);
            if (isNameMatch && isCoordsMatch) {
              this._draftZoneName.set(det.zoneName ?? '');
              this._draftCoordinates.set(deepCloneCoordinates(serverCoords));
              this._isGeometryValid.set(validatePolygonCoordinates(serverCoords).isValid);
              this._mode.set('VIEW');
            } else {
              this._draftZoneName.set(unknownOp.draftName);
              this._draftCoordinates.set(deepCloneCoordinates(unknownOp.draftCoordinates));
              this._isGeometryValid.set(
                validatePolygonCoordinates(unknownOp.draftCoordinates).isValid,
              );
              this._mode.set('EDIT');
            }
            this._unknownOperation = null;
            this._recoveryRecord.set(null);
          } else {
            this._rowVersion.set(undefined);
            this._detailError.set(detailRes.error ?? 'Failed to load detail');
            this._recoveryRecord.set({
              orchardId,
              epoch: unknownOp.epoch,
              kind: 'UPDATE',
              targetZoneId: targetId,
              draftName: unknownOp.draftName,
              draftCoordinates: unknownOp.draftCoordinates,
              initialRowVersion: unknownOp.initialRowVersion,
            });
            this._unknownOperation = null;
          }
        }
      } else if (unknownOp.kind === 'DELETE') {
        const targetId = unknownOp.targetZoneId;
        const foundInList = targetId ? items.find((z) => z.id === targetId) : undefined;
        if (!foundInList || !targetId) {
          this._selectedZoneId.set(null);
          this._selectedZoneDetail.set(null);
          this._detailLoading.set(false);
          this._detailError.set(null);
          this._mode.set('VIEW');
          this._zoneCode.set('');
          this._rowVersion.set(undefined);
          this._draftZoneName.set('');
          this._canonicalCoordinates.set([]);
          this._draftCoordinates.set([]);
          this._isGeometryValid.set(false);
          this._unknownOperation = null;
          this._recoveryRecord.set(null);
        } else {
          const detailRes = await this.fetchZoneDetailAuthoritative(orchardId, targetId, token);
          if (!this.isOperationCurrent(token)) {
            return;
          }
          if (detailRes.success && detailRes.detail) {
            const det = detailRes.detail;
            this._selectedZoneDetail.set(det);
            this._detailLoading.set(false);
            this._detailError.set(null);
            this._zoneCode.set(det.zoneCode ?? '');
            this._rowVersion.set(det.rowVersion);
            this._draftZoneName.set(det.zoneName ?? '');
            const coords = deepCloneCoordinates(det.zonePolygon?.coordinates);
            this._canonicalCoordinates.set(coords);
            this._draftCoordinates.set(deepCloneCoordinates(coords));
            this._isGeometryValid.set(validatePolygonCoordinates(coords).isValid);
            this._mode.set('VIEW');
            this._unknownOperation = null;
            this._recoveryRecord.set(null);
          } else {
            this._rowVersion.set(undefined);
            this._detailError.set(detailRes.error ?? 'Failed to load detail');
            this._recoveryRecord.set({
              orchardId,
              epoch: unknownOp.epoch,
              kind: 'DELETE',
              targetZoneId: targetId,
              draftName: unknownOp.draftName,
              draftCoordinates: unknownOp.draftCoordinates,
              initialRowVersion: unknownOp.initialRowVersion,
            });
            this._unknownOperation = null;
          }
        }
      }
    } catch (err: unknown) {
      if (!this.isOperationCurrent(token)) {
        return;
      }
      this._isLoadingAllZones.set(false);
      this._allZonesError.set(
        this.translate.instant('Failed to load zones') || 'Failed to load zones',
      );
      if (!(err instanceof HandledHttpError)) {
        const traceId = this.zoneService.traceId();
        const baseMsg =
          this.translate.instant('Failed to reconcile zones') || 'Failed to reconcile zones';
        const traceSuffix = traceId
          ? this.translate.instant(TRACE_ID_SUFFIX_TEMPLATE, { traceId })
          : '';
        const detail = `${baseMsg}${traceSuffix}`;

        this.messageService?.add({
          severity: 'error',
          summary: this.translate.instant('Reconcile Error') || 'Reconcile Error',
          detail,
        });
      }
    } finally {
      if (this.isOperationCurrent(token)) {
        this._activeOperation.set(null);
      }
    }
  }

  /**
   * Retries fetching authoritative zone detail for an active recovery record.
   *
   * @returns {Promise<boolean>} True if detail recovery succeeded.
   */
  async retryReconcileDetail(): Promise<boolean> {
    if (
      this._isDestroyed() ||
      !this.isContextValid() ||
      this.isOperationPending() ||
      this.isSaveLocked()
    ) {
      return false;
    }

    const rec = this._recoveryRecord();
    if (!rec) {
      return false;
    }

    const orchardId = this._currentOrchardId();
    if (
      !orchardId ||
      rec.orchardId !== orchardId ||
      rec.epoch !== this.authService.sessionEpoch() ||
      !rec.targetZoneId
    ) {
      return false;
    }

    const token: ActiveOperationToken = {
      id: ++this.operationTokenCounter,
      orchardId,
      epoch: rec.epoch,
      loadGen: this.loadGeneration,
      kind: 'RECOVERY_DETAIL',
    };
    this._activeOperation.set(token);
    this._detailLoading.set(true);
    this._detailError.set(null);

    try {
      const res = await this.fetchZoneDetailAuthoritative(orchardId, rec.targetZoneId, token);
      if (!this.isOperationCurrent(token)) {
        return false;
      }

      this._detailLoading.set(false);
      if (res.success && res.detail) {
        const det = res.detail;
        this._detailError.set(null);

        if (rec.kind === 'CREATE') {
          const isNameMatch = (det.zoneName ?? '').trim() === rec.draftName.trim();
          const isCoordsMatch = areCoordinatesEqual(
            deepCloneCoordinates(det.zonePolygon?.coordinates),
            rec.draftCoordinates,
          );
          if (isNameMatch && isCoordsMatch) {
            this._selectedZoneId.set(det.id ?? null);
            this._selectedZoneDetail.set(det);
            this._detailLoading.set(false);
            this._detailError.set(null);
            this._zoneCode.set(det.zoneCode ?? '');
            this._rowVersion.set(det.rowVersion);
            this._draftZoneName.set(det.zoneName ?? '');
            const coords = deepCloneCoordinates(det.zonePolygon?.coordinates);
            this._canonicalCoordinates.set(coords);
            this._draftCoordinates.set(deepCloneCoordinates(coords));
            this._isGeometryValid.set(validatePolygonCoordinates(coords).isValid);
            this._mode.set('VIEW');
            this._recoveryRecord.set(null);
            return true;
          }
          return false;
        } else if (rec.kind === 'UPDATE') {
          this._selectedZoneDetail.set(det);
          this._detailLoading.set(false);
          this._detailError.set(null);
          this._zoneCode.set(det.zoneCode ?? '');
          this._rowVersion.set(det.rowVersion);
          const serverCoords = deepCloneCoordinates(det.zonePolygon?.coordinates);
          this._canonicalCoordinates.set(serverCoords);

          const isNameMatch = (det.zoneName ?? '').trim() === rec.draftName.trim();
          const isCoordsMatch = areCoordinatesEqual(serverCoords, rec.draftCoordinates);
          if (isNameMatch && isCoordsMatch) {
            this._draftZoneName.set(det.zoneName ?? '');
            this._draftCoordinates.set(deepCloneCoordinates(serverCoords));
            this._isGeometryValid.set(validatePolygonCoordinates(serverCoords).isValid);
            this._mode.set('VIEW');
          } else {
            this._draftZoneName.set(rec.draftName);
            this._draftCoordinates.set(deepCloneCoordinates(rec.draftCoordinates));
            this._isGeometryValid.set(validatePolygonCoordinates(rec.draftCoordinates).isValid);
            this._mode.set('EDIT');
          }
          this._recoveryRecord.set(null);
          return true;
        } else if (rec.kind === 'DELETE') {
          this._selectedZoneDetail.set(det);
          this._detailLoading.set(false);
          this._detailError.set(null);
          this._zoneCode.set(det.zoneCode ?? '');
          this._rowVersion.set(det.rowVersion);
          this._draftZoneName.set(det.zoneName ?? '');
          const coords = deepCloneCoordinates(det.zonePolygon?.coordinates);
          this._canonicalCoordinates.set(coords);
          this._draftCoordinates.set(deepCloneCoordinates(coords));
          this._isGeometryValid.set(validatePolygonCoordinates(coords).isValid);
          this._mode.set('VIEW');
          this._recoveryRecord.set(null);
          return true;
        }
        return false;
      } else {
        this._rowVersion.set(undefined);
        this._detailError.set(res.error ?? 'Failed to load detail');
        return false;
      }
    } finally {
      if (this.isOperationCurrent(token)) {
        this._activeOperation.set(null);
      }
    }
  }

  /**
   * Validates whether an operation token remains authoritative for the active context.
   *
   * @param {ActiveOperationToken} token - Operation token to validate.
   * @returns {boolean} True if the token matches the active operation and context is unchanged.
   */
  private isOperationCurrent(token: ActiveOperationToken): boolean {
    if (this._isDestroyed()) {
      return false;
    }
    const active = this._activeOperation();
    if (
      !active ||
      active.id !== token.id ||
      active.epoch !== token.epoch ||
      active.orchardId !== token.orchardId ||
      active.kind !== token.kind
    ) {
      return false;
    }
    if (this.loadGeneration !== token.loadGen) {
      return false;
    }
    const currentEpoch = this.authService.sessionEpoch();
    const currentState = this.authService.sessionState();
    const currentRole = this.authService.currentRole();
    const currentContextOrchardId = this.contextService.orchardId();
    const localOrchardId = this._currentOrchardId();

    return (
      currentState === 'authenticated' &&
      currentRole === 'OrchardOwner' &&
      currentEpoch === token.epoch &&
      localOrchardId === token.orchardId &&
      currentContextOrchardId === token.orchardId
    );
  }

  /**
   * Authoritatively refreshes complete zone collection under operation token guard.
   *
   * @param {ActiveOperationToken} token - Active operation token.
   * @returns {Promise<{ success: boolean; items: ZoneDto[]; error?: string }>} Refresh outcome.
   */
  private async refreshCompleteZonesInternal(
    token: ActiveOperationToken,
  ): Promise<{ success: boolean; items: ZoneDto[]; error?: string }> {
    const orchardId = token.orchardId;
    this._isLoadingAllZones.set(true);
    try {
      const list = await this.zoneService.loadAllZones(orchardId);
      if (!this.isOperationCurrent(token)) {
        return { success: false, items: [], error: 'STALE' };
      }
      return { success: true, items: list.items ?? [] };
    } catch {
      if (!this.isOperationCurrent(token)) {
        return { success: false, items: [], error: 'STALE' };
      }
      const msg = this.translate.instant('Failed to load zones') || 'Failed to load zones';
      return { success: false, items: [], error: msg };
    }
  }

  /**
   * Fetches single zone authoritative detail under operation token guard.
   *
   * @param {string} orchardId - Orchard UUID.
   * @param {string} zoneId - Zone UUID.
   * @param {ActiveOperationToken} token - Active operation token.
   * @returns {Promise<{ success: boolean; detail?: ZoneDto; error?: string }>} Detail fetch outcome.
   */
  private async fetchZoneDetailAuthoritative(
    orchardId: string,
    zoneId: string,
    token: ActiveOperationToken,
  ): Promise<{ success: boolean; detail?: ZoneDto; error?: string }> {
    try {
      const detail = await this.zoneService.loadZoneDetail(orchardId, zoneId);
      if (!this.isOperationCurrent(token)) {
        return { success: false, error: 'STALE' };
      }
      return { success: true, detail };
    } catch {
      if (!this.isOperationCurrent(token)) {
        return { success: false, error: 'STALE' };
      }
      const msg =
        this.translate.instant('Failed to load zone detail') || 'Failed to load zone detail';
      return { success: false, error: msg };
    }
  }

  /**
   * Commits refreshed collection items and enforces atomic invariant if selected zone was removed.
   *
   * @param {ZoneDto[]} items - Fresh list of zones from authoritative server response.
   */
  private applyCollectionItemsInternal(items: ZoneDto[]): void {
    this._allZones.set(items);
    this._isAllZonesComplete.set(true);
    this._isLoadingAllZones.set(false);
    this._allZonesError.set(null);

    const currentSelectedId = this._selectedZoneId();
    if (currentSelectedId !== null && !items.some((z) => z.id === currentSelectedId)) {
      ++this.detailGeneration;
      this._selectedZoneId.set(null);
      this._selectedZoneDetail.set(null);
      this._detailLoading.set(false);
      this._detailError.set(null);
      this._mode.set('VIEW');
      this._zoneCode.set('');
      this._rowVersion.set(undefined);
      this._draftZoneName.set('');
      this._canonicalCoordinates.set([]);
      this._draftCoordinates.set([]);
      this._isGeometryValid.set(false);
    }
  }

  private resetStateInternal(): void {
    this._currentOrchardId.set(null);
    this._allZones.set([]);
    this._isLoadingAllZones.set(false);
    this._allZonesError.set(null);
    this._isAllZonesComplete.set(false);

    this._selectedZoneId.set(null);
    this._selectedZoneDetail.set(null);
    this._detailLoading.set(false);
    this._detailError.set(null);

    this._mode.set('VIEW');
    this._zoneCode.set('');
    this._rowVersion.set(undefined);
    this._draftZoneName.set('');
    this._canonicalCoordinates.set([]);
    this._draftCoordinates.set([]);
    this._isGeometryValid.set(false);

    this._activeOperation.set(null);
    this._unknownOperation = null;
    this._recoveryRecord.set(null);
    this._reconcileAmbiguous.set(false);
  }
}
