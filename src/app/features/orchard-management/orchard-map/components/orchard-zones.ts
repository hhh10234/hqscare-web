import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Message } from 'primeng/message';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Tag } from 'primeng/tag';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import {
  getBackendErrorMessageKey,
  TRACE_ID_SUFFIX_TEMPLATE,
} from '@core/http/constants/http-error.constants';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { LanguageService } from '@core/i18n/language.service';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppInputTextComponent } from '@shared/components/app-input-text/app-input-text';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn, RowKeyFn } from '@shared/components/app-table/models/table.model';
import { MapEditorComponent } from './map-editor';
import {
  GeometryValidationResult,
  MapInteractionMode,
  PolygonCoordinates,
} from '../models/orchard-geo.model';
import { OrchardBoundaryService } from '../services/orchard-boundary.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { OrchardZoneService } from '../services/orchard-zone.service';
import {
  formatOrchardToastError,
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';
import { deepCloneCoordinates } from '../utils/orchard-geo.util';

/**
 * Orchard Zones management component (UC-034).
 * Provides desktop zone list with server-side pagination, dedicated detail inspection,
 * zone creation, immutable code updates, deletion, and concurrency control.
 */
@Component({
  selector: 'app-orchard-zones',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    ButtonDirective,
    ConfirmDialog,
    Message,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    AppFormLabelComponent,
    AppInputTextComponent,
    MapEditorComponent,
    Tag,
  ],
  providers: [ConfirmationService],
  templateUrl: './orchard-zones.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block h-full min-h-0 flex-1 flex flex-col w-full',
  },
})
export class OrchardZonesComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  readonly zoneService = inject(OrchardZoneService);
  readonly boundaryService = inject(OrchardBoundaryService);
  readonly contextService = inject(OrchardContextService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);
  private activeEpoch = this.authService.sessionEpoch();

  /** Row key extractor providing a unique identifier for each zone in the table. */
  readonly getZoneRowKey: RowKeyFn<ZoneDto> = (zone) => zone.id ?? '';

  /** Table columns definition dynamically translated on language change. */
  readonly columns = computed<readonly AppTableColumn<ZoneDto>[]>(() => {
    this.languageService.currentLang();
    return [
      { kind: 'data', field: 'zoneName', name: this.translate.instant('Zone Name') || 'Zone Name' },
      { kind: 'custom', key: 'geometry', name: this.translate.instant('Geometry') || 'Geometry' },
      {
        kind: 'custom',
        key: 'actions',
        name: this.translate.instant('Actions') || 'Actions',
        align: 'end',
      },
    ];
  });

  // State signals
  readonly orchardId = signal<string>('');
  readonly mapMode = signal<MapInteractionMode>('view');
  readonly boundaryCoordinates = signal<PolygonCoordinates | null>(null);
  readonly loadError = signal<boolean>(false);
  readonly isPanelOpen = signal<boolean>(false);
  readonly contextEpoch = signal<number>(0);

  // Panel state signals (list, detail, create, edit)
  readonly panelMode = signal<'list' | 'detail' | 'create' | 'edit'>('list');
  readonly dialogZoneName = signal<string>('');
  private readonly _createObservation = signal<{
    orchardId: string;
    epoch: number;
    generation: number;
    candidates: readonly ZoneDto[];
    detail?: ZoneDto;
  } | null>(null);
  readonly createObservation = computed(() => {
    const observation = this._createObservation();
    return observation &&
      observation.orchardId === this.orchardId() &&
      observation.epoch === this.authService.sessionEpoch() &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.panelMode() === 'create' &&
      this.saveState() === 'UNKNOWN_OUTCOME_LOCKED'
      ? observation
      : null;
  });
  readonly dialogCoordinates = signal<PolygonCoordinates>([]);
  readonly dialogIsGeometryValid = signal<boolean>(false);
  readonly editingZoneId = signal<string | null>(null);
  readonly editingRowVersion = signal<string | undefined>(undefined);
  readonly selectedZone = signal<ZoneDto | null>(null);
  readonly actionLoadingZoneId = signal<string | null>(null);

  readonly isZoneConfigured = computed<boolean>(() => {
    return this.dialogCoordinates().length > 0;
  });

  readonly selectedZoneCoordinates = computed<PolygonCoordinates | null>(() => {
    const raw = this.selectedZone()?.zonePolygon?.coordinates;
    return raw ? deepCloneCoordinates(raw) : null;
  });
  readonly isDataReady = computed(
    () => !this.isLoading() && !this.loadError() && this.contextService.isReady(),
  );

  // Confirmation dialogs state
  readonly isDeleteConfirmOpen = signal<boolean>(false);
  readonly targetZoneToDelete = signal<ZoneDto | null>(null);
  readonly deleteError = signal<string | null>(null);
  readonly isDeleting = signal<boolean>(false);
  readonly isReconcileConfirmOpen = signal<boolean>(false);
  readonly isReconciling = signal<boolean>(false);

  private pendingDiscardResolver: ((result: boolean) => void) | null = null;

  // Generation tokens to prevent out-of-order stale response application
  private loadGeneration = 0;
  private saveGeneration = 0;
  private deleteGeneration = 0;
  private dialogGeneration = 0;
  private unknownDelete: { orchardId: string; zoneId: string; epoch: number } | null = null;

  // Computed state
  readonly zones = this.zoneService.zones;
  readonly totalCount = this.zoneService.totalCount;
  readonly pageIndex = this.zoneService.pageIndex;
  readonly pageSize = this.zoneService.pageSize;
  readonly isLoading = this.zoneService.isLoading;
  readonly saveState = this.zoneService.saveState;
  readonly saveError = this.zoneService.saveError;
  readonly fieldErrors = this.zoneService.fieldErrors;
  readonly unmappedErrors = this.zoneService.unmappedErrors;
  readonly traceId = this.zoneService.traceId;

  readonly isDialogOpen = computed<boolean>(() => this.panelMode() !== 'list');

  readonly dialogMode = computed<'create' | 'edit' | 'detail'>(() => {
    const m = this.panelMode();
    return m === 'list' ? 'create' : m;
  });

  readonly isEditingOrCreate = computed<boolean>(() => {
    const m = this.panelMode();
    return m === 'create' || m === 'edit';
  });

  readonly detailVertexCount = computed<number>(() => {
    const coords = this.dialogCoordinates();
    if (!coords || coords.length === 0 || !coords[0]) {
      return 0;
    }
    let total = 0;
    for (const ring of coords) {
      if (ring) {
        total += ring.length > 1 ? ring.length - 1 : ring.length;
      }
    }
    return total;
  });

  readonly detailHoleCount = computed<number>(() => {
    const coords = this.dialogCoordinates();
    return coords && coords.length > 1 ? coords.length - 1 : 0;
  });

  readonly isSaveLocked = computed<boolean>(() => {
    const s = this.saveState();
    return s === 'SAVING_LOCKED' || s === 'UNKNOWN_OUTCOME_LOCKED';
  });

  readonly isDialogFormValid = computed<boolean>(() => {
    if (this.panelMode() === 'detail' || this.panelMode() === 'list') {
      return false;
    }
    const name = this.dialogZoneName().trim();
    const isGeomValid = this.dialogIsGeometryValid();
    return name.length > 0 && name.length <= 100 && isGeomValid;
  });

  readonly dialogHeader = computed<string>(() => {
    const mode = this.panelMode();
    if (mode === 'create') {
      return this.translate.instant('Create New Zone') || 'Tạo khu vực mới';
    }
    if (mode === 'edit') {
      return this.translate.instant('Edit Zone') || 'Chỉnh sửa khu vực';
    }
    return this.translate.instant('Zone Details') || 'Chi tiết khu vực';
  });

  private lastBootstrappedEpoch: number | null = null;
  private lastBootstrappedRole: string | null = null;
  private lastLoadedOrchardId: string | null = null;

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.currentRole();
      const epoch = this.authService.sessionEpoch();
      const orchardId = this.contextService.orchardId();

      if (state !== 'authenticated' || role !== 'OrchardOwner') {
        untracked(() => {
          this.activeEpoch = epoch;
          this.lastBootstrappedEpoch = null;
          this.lastBootstrappedRole = null;
          this.lastLoadedOrchardId = null;
          this.invalidateComponentContext();
        });
        return;
      }

      if (epoch !== this.activeEpoch) {
        untracked(() => {
          this.activeEpoch = epoch;
          this.lastBootstrappedEpoch = null;
          this.lastBootstrappedRole = null;
          this.lastLoadedOrchardId = null;
          this.invalidateComponentContext();
        });
      }

      if (this.lastBootstrappedEpoch !== epoch || this.lastBootstrappedRole !== role) {
        this.lastBootstrappedEpoch = epoch;
        this.lastBootstrappedRole = role;
        untracked(() => {
          void this.initializeContextAndZones();
        });
        return;
      }

      if (orchardId && this.lastLoadedOrchardId !== orchardId && this.contextService.isReady()) {
        this.lastLoadedOrchardId = orchardId;
        untracked(() => {
          this.orchardId.set(orchardId);
          this.forceCloseDialog();
          void this.loadZonesData(orchardId, 0, 12);
        });
      }
    });
  }

  /**
   * Immediately invalidates and masks component state, drafts, generations, and dialogs
   * upon session loss, role change, or session epoch transition.
   */
  invalidateComponentContext(): void {
    ++this.loadGeneration;
    ++this.saveGeneration;
    ++this.deleteGeneration;
    this.unknownDelete = null;
    this.contextEpoch.update((e) => e + 1);
    this.isDeleting.set(false);
    this.isDeleteConfirmOpen.set(false);
    this.targetZoneToDelete.set(null);
    this.deleteError.set(null);
    this.confirmationService.close();
    this.isReconciling.set(false);
    this.isReconcileConfirmOpen.set(false);
    this.cancelPendingDiscard();
    this.loadError.set(false);
    this.orchardId.set('');
    this.lastLoadedOrchardId = null;
    this.boundaryCoordinates.set([]);
    this.actionLoadingZoneId.set(null);
    this.forceCloseDialog();
  }

  ngOnInit(): void {
    if (
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.lastBootstrappedEpoch !== this.authService.sessionEpoch()
    ) {
      this.lastBootstrappedEpoch = this.authService.sessionEpoch();
      this.lastBootstrappedRole = this.authService.currentRole();
      void this.initializeContextAndZones();
    }
  }

  /**
   * Initializes owner orchard context and loads paginated zones data if an assigned orchard exists.
   */
  async initializeContextAndZones(): Promise<void> {
    const gen = ++this.loadGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.loadError.set(false);
    this.orchardId.set('');
    this.boundaryCoordinates.set([]);
    this.actionLoadingZoneId.set(null);
    this.forceCloseDialog();

    try {
      const context = await this.contextService.ensureInitialized();
      if (
        gen !== this.loadGeneration ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }

      if (context?.orchardId) {
        this.lastLoadedOrchardId = context.orchardId;
        this.orchardId.set(context.orchardId);
        void this.loadZonesData(context.orchardId, 0, 12);
      }
    } catch {
      // contextService captures ERROR state
    }
  }

  /**
   * Retries owner orchard context bootstrap and loads paginated zones data upon success.
   */
  async retryContextAndZones(): Promise<void> {
    const gen = ++this.loadGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.loadError.set(false);
    try {
      const context = await this.contextService.retry();
      if (
        gen !== this.loadGeneration ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }
      if (context?.orchardId) {
        this.lastLoadedOrchardId = context.orchardId;
        this.orchardId.set(context.orchardId);
        void this.loadZonesData(context.orchardId, 0, 12);
      }
    } catch {
      // contextService captures ERROR state
    }
  }

  ngOnDestroy(): void {
    this.invalidateComponentContext();
  }

  private cancelPendingDiscard(): void {
    if (this.pendingDiscardResolver) {
      this.pendingDiscardResolver(false);
      this.pendingDiscardResolver = null;
      this.confirmationService.close();
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * HasUnsavedChanges guard callback preventing accidental data loss if panel draft is in edit/create mode.
   *
   * @returns {boolean} True if draft has unsaved user entries.
   */
  hasUnsavedChanges(): boolean {
    return this.panelMode() === 'create' || this.panelMode() === 'edit';
  }

  /**
   * Prompts user before discarding changes when navigating away.
   * Replaces native window.confirm with PrimeNG ConfirmDialog via ConfirmationService.
   *
   * @returns {Promise<boolean>} True if navigation can proceed.
   */
  confirmDiscardChanges(): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (this.pendingDiscardResolver) {
        this.pendingDiscardResolver(false);
        this.pendingDiscardResolver = null;
      }
      this.pendingDiscardResolver = resolve;
      this.confirmationService.confirm({
        header: this.translate.instant('Confirm Discard Changes') || 'Xác nhận hủy thay đổi',
        message:
          this.translate.instant(
            'You have unsaved zone changes. Are you sure you want to discard them and leave?',
          ) ||
          'Bạn có thay đổi khu vực chưa lưu. Bạn có chắc muốn rời đi và hủy bỏ các thay đổi này?',
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: this.translate.instant('Agree') || 'Đồng ý',
        rejectLabel: this.translate.instant('Cancel') || 'Hủy',
        acceptButtonProps: {
          severity: 'danger',
          styleClass: 'min-h-14',
        },
        rejectButtonProps: {
          severity: 'secondary',
          outlined: true,
          styleClass: 'min-h-14',
        },
        accept: () => {
          if (this.pendingDiscardResolver === resolve) {
            this.pendingDiscardResolver = null;
            resolve(true);
          }
        },
        reject: () => {
          if (this.pendingDiscardResolver === resolve) {
            this.pendingDiscardResolver = null;
            resolve(false);
          }
        },
      });
    });
  }

  /**
   * Handles server-side pagination page navigation and page size change.
   *
   * @param {PageChangeEvent} event - Pagination change event containing 0-based page index.
   */
  async onPageChange(event: PageChangeEvent): Promise<void> {
    if (this.isSaveLocked()) {
      return;
    }
    const id = this.orchardId();
    if (id) {
      const size: PageSize = isValidPageSize(event.pageSize) ? event.pageSize : 12;
      await this.loadZonesData(id, event.pageIndex, size);
    }
  }

  /**
   * Reloads zones list for active orchard.
   * Prevents reloading during SAVING_LOCKED to protect in-flight mutations.
   * Requires explicit user confirmation to reconcile UNKNOWN_OUTCOME_LOCKED state.
   */
  async reloadZones(): Promise<void> {
    if (this.saveState() === 'SAVING_LOCKED' || this.isReconciling()) {
      return;
    }
    if (this.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      this.isReconcileConfirmOpen.set(true);
      this.confirmationService.confirm({
        key: 'reconcile',
        header: this.translate.instant('Confirm Reconcile') || 'Confirm Reconcile',
        message: this.translate.instant(
          this.panelMode() === 'create'
            ? 'Read server records without discarding the local draft?'
            : 'Saving outcome was unknown due to connection interruption. Discard local draft and fetch latest server state?',
        ),
      });
      return;
    }

    if (this.hasUnsavedChanges()) {
      const orchardId = this.orchardId();
      const epochAtStart = this.authService.sessionEpoch();
      const genAtStart = this.loadGeneration;
      const confirmed = await this.confirmDiscardChanges();
      if (
        !confirmed ||
        this.orchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.loadGeneration !== genAtStart
      ) {
        return;
      }
    }
    const id = this.orchardId();
    if (id) {
      await this.loadZonesData(id, this.pageIndex(), this.pageSize());
    }
  }

  /**
   * Executes reconciliation with backend when user explicitly accepts in reconcile dialog.
   */
  async executeReconcile(): Promise<void> {
    if (this.isReconciling()) {
      return;
    }
    const id = this.orchardId();
    if (!id) {
      return;
    }
    const epochAtStart = this.authService.sessionEpoch();
    this.isReconciling.set(true);
    const gen = ++this.loadGeneration;
    const deletion = this.unknownDelete;
    const deletedTargetId =
      deletion?.orchardId === id && deletion.epoch === epochAtStart ? deletion.zoneId : undefined;
    const observeOnly =
      !deletedTargetId &&
      this.panelMode() === 'create' &&
      this.saveState() === 'UNKNOWN_OUTCOME_LOCKED';
    const targetId = deletedTargetId ?? this.editingZoneId();

    if (observeOnly) this._createObservation.set(null);
    try {
      if (observeOnly) {
        const snapshot = await this.zoneService.reconcileUnknownAll(id);
        if (!this.isCurrentLoadContext(gen, id, epochAtStart)) return;
        if (!Array.isArray(snapshot?.items)) throw new Error('MALFORMED_ZONE_LIST_RESPONSE');
        this._createObservation.set({
          orchardId: id,
          epoch: epochAtStart,
          generation: gen,
          candidates: snapshot.items,
        });
      } else {
        if (!targetId) return;
        try {
          await this.zoneService.loadZoneDetail(id, targetId, false);
        } catch (err: unknown) {
          const parsed = parseOrchardError(err);
          if (parsed.status !== 404 || parsed.errorCode !== 'Zone.NotFound') throw err;
        }
        if (!this.isCurrentLoadContext(gen, id, epochAtStart)) return;
        await this.zoneService.reconcileUnknown(id);
        if (!this.isCurrentLoadContext(gen, id, epochAtStart)) return;
        if (deletedTargetId) {
          this.unknownDelete = null;
          this.closeDeleteConfirm(true);
        } else if (this.isDialogOpen()) {
          this.forceCloseDialog();
        }
      }
      this.isReconcileConfirmOpen.set(false);
      this.confirmationService.close();
    } catch (err) {
      if (this.isCurrentLoadContext(gen, id, epochAtStart)) {
        const parsed = parseOrchardError(err);
        if (parsed.isSessionDiscarded) return;
        if (!(err instanceof HandledHttpError)) {
          const traceId = parsed.traceId;
          const baseMsg =
            this.translate.instant('Cannot reconcile zones with server state.') ||
            'Cannot reconcile zones with server state.';
          const traceSuffix = traceId
            ? this.translate.instant(TRACE_ID_SUFFIX_TEMPLATE, { traceId })
            : '';
          const detail = `${baseMsg}${traceSuffix}`;
          this.messageService?.add({
            severity: 'error',
            summary: this.translate.instant('Failed to reconcile') || 'Failed to reconcile',
            detail,
          });
        }
      }
    } finally {
      if (
        gen === this.loadGeneration &&
        this.orchardId() === id &&
        this.authService.sessionEpoch() === epochAtStart
      ) {
        this.isReconciling.set(false);
      }
    }
  }

  /**
   * Reads a zone selected from the CREATE observation without replacing the draft.
   * @param zoneId - Observed record identifier.
   * @returns Resolves after the read settles.
   */
  async observeCandidate(zoneId: string): Promise<void> {
    const observation = this.createObservation();
    if (
      !observation ||
      this.isReconciling() ||
      this.loadGeneration !== observation.generation ||
      !observation.candidates.some((zone) => zone.id === zoneId)
    )
      return;
    this.isReconciling.set(true);
    this._createObservation.set({ ...observation, detail: undefined });
    try {
      const detail = await this.zoneService.loadZoneDetail(observation.orchardId, zoneId, false);
      if (
        detail.id === zoneId &&
        this.createObservation() &&
        this.loadGeneration === observation.generation
      ) {
        this._createObservation.set({ ...observation, detail });
      }
    } catch (err: unknown) {
      if (
        this.createObservation() &&
        this.loadGeneration === observation.generation &&
        !(err instanceof HandledHttpError)
      ) {
        const parsed = parseOrchardError(err);
        this.messageService?.add({
          severity: 'error',
          summary: this.translate.instant('Failed to load zone detail'),
          detail: parsed.traceId
            ? this.translate.instant(TRACE_ID_SUFFIX_TEMPLATE, { traceId: parsed.traceId })
            : undefined,
        });
      }
    } finally {
      if (this.loadGeneration === observation.generation) this.isReconciling.set(false);
    }
  }

  /**
   * Closes reconcile confirmation dialog.
   */
  closeReconcileConfirm(): void {
    if (this.isReconciling() || !this.isReconcileConfirmOpen()) {
      return;
    }
    this.isReconcileConfirmOpen.set(false);
    this.confirmationService.close();
  }

  /**
   * Opens panel in 'create' mode.
   */
  openCreateDialog(): void {
    ++this.dialogGeneration;
    this.panelMode.set('create');
    this.dialogZoneName.set('');
    this.dialogCoordinates.set([]);
    this.dialogIsGeometryValid.set(false);
    this.editingZoneId.set(null);
    this.editingRowVersion.set(undefined);
    this.selectedZone.set(null);
    this.mapMode.set('draw-exterior');
    this.isPanelOpen.set(true);
  }

  /**
   * Opens panel in 'edit' mode with immutable zone code.
   * Requires authoritative fresh detail from loadZoneDetail before populating edit form or rowVersion.
   *
   * @param {ZoneDto} zone - The target zone to edit.
   */
  async openEditDialog(zone: ZoneDto): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId || !zone.id || this.isSaveLocked()) {
      return;
    }
    const currentDialogGen = ++this.dialogGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.actionLoadingZoneId.set(zone.id);
    try {
      const detail = await this.zoneService.loadZoneDetail(orchardId, zone.id);
      if (
        currentDialogGen !== this.dialogGeneration ||
        this.orchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }
      this.panelMode.set('edit');
      this.dialogZoneName.set(detail.zoneName ?? '');
      const coords = deepCloneCoordinates(detail.zonePolygon?.coordinates);
      this.dialogCoordinates.set(coords);
      this.dialogIsGeometryValid.set(coords.length > 0);
      this.editingZoneId.set(detail.id ?? null);
      this.editingRowVersion.set(detail.rowVersion);
      this.selectedZone.set(detail);
      this.mapMode.set(coords.length > 0 ? 'modify' : 'draw-exterior');
      this.isPanelOpen.set(true);
    } catch {
      // Do not enter edit mode on failure; preserve list view
    } finally {
      if (
        currentDialogGen === this.dialogGeneration &&
        this.actionLoadingZoneId() === zone.id &&
        this.orchardId() === orchardId &&
        this.authService.sessionEpoch() === epochAtStart
      ) {
        this.actionLoadingZoneId.set(null);
      }
    }
  }

  /**
   * Opens panel in 'detail' mode, fetching fresh server state via loadZoneDetail.
   * Prevents stale footer edit/delete operations while resolution is pending or failed.
   *
   * @param {ZoneDto} zone - The target zone to view.
   */
  async openDetailDialog(zone: ZoneDto): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId || !zone.id || this.isSaveLocked()) {
      return;
    }
    const currentDialogGen = ++this.dialogGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.actionLoadingZoneId.set(zone.id);
    this.selectedZone.set(null);
    this.panelMode.set('detail');
    this.dialogZoneName.set(zone.zoneName ?? '');
    const initialCoords = deepCloneCoordinates(zone.zonePolygon?.coordinates);
    this.dialogCoordinates.set(initialCoords);
    this.dialogIsGeometryValid.set(initialCoords.length > 0);
    this.editingZoneId.set(zone.id ?? null);
    this.editingRowVersion.set(undefined);
    this.isPanelOpen.set(true);

    try {
      const detail = await this.zoneService.loadZoneDetail(orchardId, zone.id);
      if (
        currentDialogGen !== this.dialogGeneration ||
        this.panelMode() !== 'detail' ||
        this.editingZoneId() !== zone.id ||
        this.orchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }
      this.dialogZoneName.set(detail.zoneName ?? '');
      const detailCoords = deepCloneCoordinates(detail.zonePolygon?.coordinates);
      this.dialogCoordinates.set(detailCoords);
      this.editingRowVersion.set(detail.rowVersion);
      this.selectedZone.set(detail);
    } catch {
      // Handled by service; selectedZone remains null
    } finally {
      if (
        currentDialogGen === this.dialogGeneration &&
        this.actionLoadingZoneId() === zone.id &&
        this.orchardId() === orchardId &&
        this.authService.sessionEpoch() === epochAtStart
      ) {
        this.actionLoadingZoneId.set(null);
      }
    }
  }

  /**
   * Closes the create/edit/detail panel view and returns to the list view.
   * Guarded against closing during locked transit (SAVING_LOCKED or UNKNOWN_OUTCOME_LOCKED).
   * In create or edit mode, prompts user before discarding unsaved changes.
   */
  async closeDialog(): Promise<void> {
    if (this.isSaveLocked()) {
      return;
    }
    const orchardId = this.orchardId();
    const epochAtStart = this.authService.sessionEpoch();
    const genAtStart = this.loadGeneration;
    if (this.panelMode() === 'create' || this.panelMode() === 'edit') {
      if (this.hasUnsavedChanges()) {
        const confirmed = await this.confirmDiscardChanges();
        if (
          !confirmed ||
          this.orchardId() !== orchardId ||
          this.authService.sessionEpoch() !== epochAtStart ||
          this.loadGeneration !== genAtStart
        ) {
          return;
        }
      }
    }
    this.forceCloseDialog();
  }

  /**
   * Unconditionally masks and closes any open edit/detail panel view and resets draft state to list view.
   * Used for mandatory lifecycle and context transitions (route change, session loss, destruction)
   * where user-action save-lock must NOT prevent context invalidation.
   */
  forceCloseDialog(): void {
    ++this.dialogGeneration;
    this.actionLoadingZoneId.set(null);
    this.panelMode.set('list');
    this.dialogZoneName.set('');
    this.dialogCoordinates.set([]);
    this.dialogIsGeometryValid.set(false);
    this.editingZoneId.set(null);
    this.editingRowVersion.set(undefined);
    this.selectedZone.set(null);
    this.mapMode.set('view');
    this.isPanelOpen.set(false);
  }

  /**
   * Handles user input into zone name field.
   *
   * @param {Event} event - HTML input event.
   */
  onZoneNameInput(event: Event): void {
    if (this.isSaveLocked()) {
      return;
    }
    if (event.target instanceof HTMLInputElement) {
      this.dialogZoneName.set(event.target.value);
      this.zoneService.setSaveState('EDITING_DIRTY');
    }
  }

  /**
   * Callback when coordinates change from panel map editor.
   *
   * @param {PolygonCoordinates} coords - Updated WGS84 polygon coordinates.
   */
  onDialogCoordinatesChange(coords: PolygonCoordinates): void {
    if (this.isSaveLocked()) {
      return;
    }
    this.dialogCoordinates.set(coords);
    this.zoneService.setSaveState('EDITING_DIRTY');
  }

  /**
   * Callback when panel map geometry validation updates.
   *
   * @param {GeometryValidationResult} res - Validation report.
   */
  onDialogValidationChange(res: GeometryValidationResult): void {
    this.dialogIsGeometryValid.set(res.isValid);
  }

  /**
   * Saves the zone from panel form (creates new zone or updates existing zone).
   */
  async saveZoneFromDialog(): Promise<void> {
    if (!this.isDialogFormValid() || this.isSaveLocked()) {
      return;
    }

    const orchardId = this.orchardId();
    const mode = this.panelMode();
    const gen = ++this.saveGeneration;
    const dialogGen = this.dialogGeneration;
    const epochAtStart = this.authService.sessionEpoch();

    if (mode === 'create') {
      try {
        await this.zoneService.createZone(orchardId, {
          zoneName: this.dialogZoneName(),
          coordinates: this.dialogCoordinates(),
        });
        if (
          gen === this.saveGeneration &&
          dialogGen === this.dialogGeneration &&
          this.orchardId() === orchardId &&
          this.authService.sessionEpoch() === epochAtStart &&
          this.authService.sessionState() === 'authenticated' &&
          this.authService.currentRole() === 'OrchardOwner'
        ) {
          this.forceCloseDialog();
        }
      } catch (err: unknown) {
        if (
          gen !== this.saveGeneration ||
          dialogGen !== this.dialogGeneration ||
          this.orchardId() !== orchardId ||
          this.authService.sessionEpoch() !== epochAtStart ||
          this.authService.sessionState() !== 'authenticated' ||
          this.authService.currentRole() !== 'OrchardOwner'
        ) {
          return;
        }
        if (err instanceof HandledHttpError) {
          return;
        }
        const formatted = formatOrchardToastError(err, this.translate, 'Validation Error');
        if (!formatted) {
          return;
        }
        this.messageService?.add({
          severity: 'error',
          summary: formatted.summary,
          detail: formatted.detail,
        });
      }
    } else if (mode === 'edit') {
      const zoneId = this.editingZoneId();
      const rowVersion = this.editingRowVersion() || '';
      if (!zoneId) {
        return;
      }

      try {
        await this.zoneService.updateZone(orchardId, zoneId, {
          zoneName: this.dialogZoneName(),
          coordinates: this.dialogCoordinates(),
          rowVersion,
        });
        if (
          gen === this.saveGeneration &&
          dialogGen === this.dialogGeneration &&
          this.orchardId() === orchardId &&
          this.authService.sessionEpoch() === epochAtStart &&
          this.authService.sessionState() === 'authenticated' &&
          this.authService.currentRole() === 'OrchardOwner'
        ) {
          this.forceCloseDialog();
        }
      } catch (err: unknown) {
        if (
          gen !== this.saveGeneration ||
          dialogGen !== this.dialogGeneration ||
          zoneId !== this.editingZoneId() ||
          this.orchardId() !== orchardId ||
          this.authService.sessionEpoch() !== epochAtStart ||
          this.authService.sessionState() !== 'authenticated' ||
          this.authService.currentRole() !== 'OrchardOwner'
        ) {
          return;
        }
        if (err instanceof HandledHttpError) {
          return;
        }
        const formatted = formatOrchardToastError(err, this.translate, 'Validation Error');
        if (!formatted) {
          return;
        }
        this.messageService?.add({
          severity: 'error',
          summary: formatted.summary,
          detail: formatted.detail,
        });
      }
    }
  }

  /**
   * Opens delete confirmation dialog for a zone after retrieving fresh detail.
   * Prevents deleting with stale rowVersion if zone state modified concurrently.
   *
   * @param {ZoneDto} zone - Zone to delete.
   */
  async confirmDeleteZone(zone: ZoneDto): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId || !zone.id || this.isSaveLocked()) {
      return;
    }
    const deleteGen = ++this.deleteGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.actionLoadingZoneId.set(zone.id);
    try {
      const detail = await this.zoneService.loadZoneDetail(orchardId, zone.id);
      if (
        deleteGen !== this.deleteGeneration ||
        this.orchardId() !== orchardId ||
        this.authService.sessionEpoch() !== epochAtStart ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner'
      ) {
        return;
      }
      this.deleteError.set(null);
      this.targetZoneToDelete.set(detail);
      this.isDeleteConfirmOpen.set(true);
      this.confirmationService.confirm({
        key: 'delete',
        header: this.translate.instant('Confirm Zone Deletion') || 'Confirm Zone Deletion',
        message: `${this.translate.instant('Are you sure you want to delete zone') || 'Are you sure you want to delete zone'}: ${detail.zoneName || this.translate.instant('Not available')}?`,
      });
    } catch {
      // Do not open delete confirmation dialog on failure
    } finally {
      if (
        deleteGen === this.deleteGeneration &&
        this.actionLoadingZoneId() === zone.id &&
        this.orchardId() === orchardId &&
        this.authService.sessionEpoch() === epochAtStart
      ) {
        this.actionLoadingZoneId.set(null);
      }
    }
  }

  /**
   * Closes delete confirmation dialog and invalidates pending delete continuations.
   *
   * @param {boolean} [force=false] - Whether to force close regardless of in-flight delete state.
   */
  closeDeleteConfirm(force = false): void {
    if (this.isDeleting() && !force) {
      return;
    }
    if (!this.isDeleteConfirmOpen() && !this.targetZoneToDelete() && !this.deleteError()) {
      return;
    }
    ++this.deleteGeneration;
    this.isDeleting.set(false);
    this.actionLoadingZoneId.set(null);
    this.deleteError.set(null);
    this.isDeleteConfirmOpen.set(false);
    this.targetZoneToDelete.set(null);
    this.confirmationService.close();
  }

  /**
   * Executes deletion of the target zone.
   * Disables actions and displays loading indicator while request is in-flight.
   * Reports error toast on failure and retains error/lock context.
   */
  async executeDeleteZone(): Promise<void> {
    if (this.isSaveLocked() || this.isDeleting() || this.deleteError()) {
      return;
    }
    const zone = this.targetZoneToDelete();
    const orchardId = this.orchardId();
    if (!zone || !zone.id) {
      return;
    }

    const deleteGen = ++this.deleteGeneration;
    const targetZoneId = zone.id;
    const epochAtStart = this.authService.sessionEpoch();
    this.isDeleting.set(true);
    this.deleteError.set(null);

    try {
      await this.zoneService.deleteZone(orchardId, targetZoneId, zone.rowVersion);
      if (
        deleteGen === this.deleteGeneration &&
        this.orchardId() === orchardId &&
        this.targetZoneToDelete()?.id === targetZoneId &&
        this.authService.sessionEpoch() === epochAtStart &&
        this.authService.sessionState() === 'authenticated' &&
        this.authService.currentRole() === 'OrchardOwner'
      ) {
        this.isDeleteConfirmOpen.set(false);
        this.targetZoneToDelete.set(null);
        this.deleteError.set(null);
        this.confirmationService.close();
      }
    } catch (err) {
      if (
        deleteGen === this.deleteGeneration &&
        this.orchardId() === orchardId &&
        this.authService.sessionEpoch() === epochAtStart &&
        this.authService.sessionState() === 'authenticated' &&
        this.authService.currentRole() === 'OrchardOwner'
      ) {
        if (this.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
          this.unknownDelete = { orchardId, zoneId: targetZoneId, epoch: epochAtStart };
        }
        // Retain targetZoneToDelete and keep isDeleteConfirmOpen true.
        // Record error detail in deleteError to display in dialog and prevent stale replay.
        const parsed = parseOrchardError(err);
        const traceId =
          parsed.traceId ||
          (err && typeof err === 'object' && 'traceId' in err && typeof err.traceId === 'string'
            ? err.traceId
            : (this.zoneService.traceId() ?? undefined));
        const baseMsg = this.resolveDeleteErrorMessage(err);
        const traceSuffix = traceId
          ? this.translate.instant(TRACE_ID_SUFFIX_TEMPLATE, { traceId })
          : '';
        const detail = `${baseMsg}${traceSuffix}`;
        this.deleteError.set(detail);

        this.confirmationService.confirm({
          key: 'delete',
          header: this.translate.instant('Confirm Zone Deletion') || 'Confirm Zone Deletion',
          message: `${this.translate.instant('Are you sure you want to delete zone') || 'Are you sure you want to delete zone'}: ${zone.zoneName || this.translate.instant('Not available')}?`,
        });

        if (!(err instanceof HandledHttpError)) {
          this.messageService?.add({
            severity: 'error',
            summary: this.translate.instant('Failed to delete zone') || 'Failed to delete zone',
            detail,
          });
        }
      }
    } finally {
      if (deleteGen === this.deleteGeneration) {
        this.isDeleting.set(false);
      }
    }
  }

  /**
   * Resolves a safe, user-friendly, localized error message for a delete failure.
   * Prioritizes code-first resolution against the translation catalog (e.g. Zone.CannotDeleteWithRows),
   * falls back safely by HTTP status for network/server/conflict errors,
   * and never leaks raw error codes or backend sentinels to the UI.
   *
   * @param {unknown} err - The error object thrown by the HTTP pipeline or zone service.
   * @returns {string} Fully localized error message ready for presentation.
   */
  resolveDeleteErrorMessage(err: unknown): string {
    const parsed = parseOrchardError(err);
    const code = parsed.errorCode;

    // 1. Code-first catalog resolution for known domain codes
    if (code) {
      if (code === 'Zone.CannotDeleteWithRows') {
        const fullKey =
          'Cannot delete this zone because it contains planting rows. Please move or delete the rows first.';
        const translatedFull = this.translate.instant(fullKey);
        if (translatedFull && translatedFull !== fullKey) {
          return translatedFull;
        }
        const shortKey = 'Cannot delete this zone because it contains planting rows.';
        const translatedShort = this.translate.instant(shortKey);
        return translatedShort || fullKey;
      }

      if (code === 'Common.ConcurrencyConflict') {
        const conflictKey =
          'The zone was updated by another session. Please reload to review the latest state.';
        const translatedConflict = this.translate.instant(conflictKey);
        return translatedConflict || conflictKey;
      }

      if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, code)) {
        const catalogKey = ORCHARD_VALIDATION_ERROR_MESSAGES[code];
        if (catalogKey) {
          const translated = this.translate.instant(catalogKey);
          if (translated) {
            return translated;
          }
        }
      }

      const backendKey = getBackendErrorMessageKey(code);
      if (backendKey) {
        const translated = this.translate.instant(backendKey);
        if (translated) {
          return translated;
        }
      }
    }

    // 2. Safe status-based fallbacks using standard catalog messages
    if (
      parsed.status === 0 ||
      parsed.status >= 500 ||
      this.zoneService.saveState() === 'UNKNOWN_OUTCOME_LOCKED'
    ) {
      const serverErrKey =
        'Server connection interrupted or unavailable. Your draft is preserved, but saving is locked to prevent duplicate changes.';
      const translatedServerErr = this.translate.instant(serverErrKey);
      return translatedServerErr || serverErrKey;
    }

    if (parsed.status === 409 || this.zoneService.saveState() === 'CONFLICT_409') {
      const conflictKey =
        'The zone was updated by another session. Please reload to review the latest state.';
      const translatedConflict = this.translate.instant(conflictKey);
      return translatedConflict || conflictKey;
    }

    if (parsed.status === 403) {
      const forbiddenKey = 'You do not have permission to perform this action.';
      const translatedForbidden = this.translate.instant(forbiddenKey);
      return translatedForbidden || forbiddenKey;
    }

    if (parsed.status === 404) {
      const notFoundKey = 'Zone not found.';
      const translatedNotFound = this.translate.instant(notFoundKey);
      return translatedNotFound || notFoundKey;
    }

    // 3. Fallback for unmapped errors
    const fallbackKey = 'Cannot delete zone due to server error.';
    const translatedFallback = this.translate.instant(fallbackKey);
    return translatedFallback || fallbackKey;
  }

  /**
   * Formats unmapped or indexed validation errors destined for the form banner.
   *
   * @param {string} error - Error string possibly prefixed with field name.
   * @returns {string} Localized error string.
   */
  formatUnmappedError(error: string): string {
    if (!error) {
      return (
        this.translate.instant('Validation failed. Please review your input.') ||
        'Validation failed. Please review your input.'
      );
    }
    const colonIndex = error.indexOf(': ');
    if (colonIndex > 0) {
      const field = error.substring(0, colonIndex);
      const text = error.substring(colonIndex + 2);
      const translatedText = this.translate.instant(text);
      return `${field}: ${translatedText || text}`;
    }
    const translated = this.translate.instant(error);
    if (translated && translated !== error) {
      return translated;
    }
    return error;
  }

  /**
   * Formats domain error messages for user-friendly display.
   * Maps known codes (including historical data, planting rows, overlapping geometry, and duplicate codes)
   * using the validation error resolver and translation dictionary.
   * Never leaks raw wire error codes for unknown or unmapped errors; falls back to a safe translated message.
   *
   * @param {string | null} error - Error code or message.
   * @returns {string} Human-readable localized error message.
   */
  formatBusinessError(error: string | null): string {
    if (!error) {
      return (
        this.translate.instant('An error occurred while processing the zone.') ||
        'An error occurred while processing the zone.'
      );
    }

    if (error === 'Zone.CannotDeleteWithRows') {
      return (
        this.translate.instant(
          'Cannot delete this zone because it contains planting rows. Please move or delete the rows first.',
        ) ||
        'Cannot delete this zone because it contains planting rows. Please move or delete the rows first.'
      );
    }

    if (error === 'Zone.OverlapsWithExistingZone') {
      return (
        this.translate.instant(
          'Zone geometry overlaps with another zone in the orchard. Please adjust the boundary.',
        ) || 'Zone geometry overlaps with another zone in the orchard. Please adjust the boundary.'
      );
    }

    const resolvedKey = resolveValidationErrorText({ code: error });
    const translated = this.translate.instant(resolvedKey);
    return translated || resolvedKey;
  }

  /**
   * Evaluates if the current asynchronous load continuation matches the active context.
   *
   * @param {number} gen - Load generation captured at the beginning of the operation.
   * @param {string} orchardId - Orchard identifier targeted by the load operation.
   * @param {number} epoch - Session epoch captured when the load operation started.
   * @returns {boolean} True if the continuation is still authoritative and matches current context.
   */
  private isCurrentLoadContext(gen: number, orchardId: string, epoch: number): boolean {
    return (
      gen === this.loadGeneration &&
      this.orchardId() === orchardId &&
      this.authService.sessionEpoch() === epoch &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner'
    );
  }

  private async loadZonesData(
    orchardId: string,
    pageIndex = 0,
    pageSize: PageSize = 12,
  ): Promise<void> {
    const gen = ++this.loadGeneration;
    const epochAtStart = this.authService.sessionEpoch();
    this.boundaryCoordinates.set([]);
    this.loadError.set(false);
    try {
      await this.zoneService.loadZones(orchardId, pageIndex, pageSize);
      if (!this.isCurrentLoadContext(gen, orchardId, epochAtStart)) {
        return;
      }
    } catch {
      if (this.isCurrentLoadContext(gen, orchardId, epochAtStart)) {
        this.boundaryCoordinates.set([]);
        this.loadError.set(true);
      }
      return;
    }

    if (!this.isCurrentLoadContext(gen, orchardId, epochAtStart)) {
      return;
    }

    try {
      const boundaryDraft = await this.boundaryService.loadBoundary(orchardId);
      if (this.isCurrentLoadContext(gen, orchardId, epochAtStart)) {
        this.boundaryCoordinates.set(
          boundaryDraft.coordinates.length > 0 ? boundaryDraft.coordinates : null,
        );
      }
    } catch {
      if (this.isCurrentLoadContext(gen, orchardId, epochAtStart)) {
        this.boundaryCoordinates.set([]);
      }
    }
  }
}
