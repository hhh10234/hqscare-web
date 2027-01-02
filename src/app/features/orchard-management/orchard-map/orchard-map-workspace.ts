import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  OnDestroy,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ActivatedRoute,
  Navigation,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  Router,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';

import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardContextService as LegacyOrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { PlantService } from '../plants/services/plant.service';
import { OrchardBoundaryService } from './services/orchard-boundary.service';
import { OrchardReferenceBoundariesService } from './services/orchard-reference-boundaries.service';
import {
  OrchardMapDeepLinkIntent,
  OrchardMapDeepLinkService,
} from './services/orchard-map-deep-link.service';
import { OrchardZoneService } from './services/orchard-zone.service';
import { OrchardRowService } from './services/orchard-row.service';
import { OrchardBulkCleanupService } from './services/orchard-bulk-cleanup.service';
import { OrchardBoundaryCoordinator } from './orchard-boundary.coordinator';
import { OrchardPositionCoordinator } from './orchard-position.coordinator';
import { OrchardZoneCoordinator } from './orchard-zone.coordinator';
import { OrchardRowCoordinator } from './orchard-row.coordinator';
import {
  BulkClearRowPositionsPreview,
  BulkDeleteZoneRowsPreview,
  BulkDeleteZonesPreview,
  BoundaryZoneListItem,
  RowPositionListItem,
  ZoneRowListItem,
} from './workspace-hierarchy.model';
import {
  WorkspaceTransitionGate,
  WorkspaceTransitionRequest,
  RowUnknownObservation,
  RowConflictObservation,
} from './workspace-transition.gate';

import { MapEditorComponent } from './components/map-editor';
import { PositionLonLat } from './components/plant-position-point.controller';
import { BoundaryPanelPresenter } from './presenters/boundary-panel.presenter';
import { ZonePanelPresenter } from './presenters/zone-panel.presenter';
import { RowPanelPresenter } from './presenters/row-panel.presenter';
import { PositionsPanelPresenter } from './presenters/positions-panel.presenter';
import { PlantOpenTasksDialog } from '../plants/components/plant-open-tasks-dialog';
import { OrchardRelocateDialog } from './components/orchard-relocate-dialog';
import { OrchardSpatialExplorer } from './components/orchard-spatial-explorer';
import { ZoneAutoLayoutDialog } from './components/zone-auto-layout-dialog';
import { OrchardLayoutVersionsComponent } from './components/orchard-layout-versions';

import { MapPositionResponse as MapPositionDto } from '@api/models/map-position-response';
import { MapRowResponse as MapRowDto } from '@api/models/map-row-response';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { PlantPositionListItemResponse as PlantPositionListItemDto } from '@api/models/plant-position-list-item-response';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { RelocateOrchardResponse as RelocateOrchardResponseDto } from '@api/models/relocate-orchard-response';
import { AutoGenerateZoneLayoutResponse } from '@api/models/auto-generate-zone-layout-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import {
  CanonicalVertex,
  GeometryValidationResult,
  isLineStringCoordinates,
  LineStringCoordinates,
  MapInteractionMode,
  PolygonCoordinates,
  Position2D,
  PositionHoverSummary,
  RowItemModel,
  RowMapInteractionMode,
} from './models/orchard-geo.model';
import { SpatialExplorerTab, SpatialMapTargetEvent } from './models/orchard-spatial-explorer.model';
import { CopyVersionZoneLayoutIntent } from './models/orchard-layout-version.model';
import { ZoneAutoLayoutTab } from './models/zone-auto-layout.model';
import {
  calculateLineStringLengthMeters,
  validatePolygonCoordinates,
} from './utils/orchard-geo.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { isRecord } from '@shared/utils/type-guards.util';
import { APP_TOAST_BREAKPOINTS, APP_TOAST_PT } from '@app/app';

export type WorkspaceTabMode = 'boundary' | 'zones' | 'rows' | 'positions';

/**
 * Type guard verifying whether an unknown value is a valid WorkspaceTabMode.
 *
 * @param {unknown} value - Value to test.
 * @returns {boolean} True if value is 'boundary' | 'zones' | 'rows' | 'positions'.
 */
export function isWorkspaceTabMode(value: unknown): value is WorkspaceTabMode {
  return value === 'boundary' || value === 'zones' || value === 'rows' || value === 'positions';
}

/**
 * Captured transition context used to detect synchronous identity or data drift
 * while the discard confirmation dialog is open.
 */
interface CapturedTransitionContext {
  readonly revision: number;
  readonly sessionEpoch: number;
  readonly orchardId: string | null;
  readonly role: string | null;
  readonly tab: WorkspaceTabMode;
  readonly selectedZoneId: string | null;
  readonly selectedRowId: string | null;
}

/**
 * Captured delete row context used to verify monotonic ownership and version identity
 * before executing delete mutation.
 */
export interface CapturedDeleteRowContext {
  readonly revision: number;
  readonly sessionEpoch: number;
  readonly role: string | null;
  readonly orchardId: string;
  readonly zoneId: string;
  readonly rowId: string;
  readonly rowName: string;
  readonly rowVersion: string;
}

/**
 * Route-owned target intent transaction bound to navigation with ephemeral marker identity.
 */
export interface PendingTargetIntent {
  readonly token: symbol;
  readonly targetMode: WorkspaceTabMode;
  readonly targetId?: string;
  readonly targetType: 'boundary' | 'zone' | 'row' | 'position';
  readonly parentZoneId?: string;
  readonly contextGen: number;
  readonly epoch: number;
  readonly orchardId: string;
  readonly role: string;
  readonly postAction?: (intent: PendingTargetIntent) => void | Promise<void>;
  readonly isMapOrigin?: boolean;
}

/**
 * Pure helper mapping a PlantingRowDto to a RowItemModel for map-editor consumption.
 * Validates non-null fields and geometry coordinates with strict LineString discriminator
 * and deep clones the coordinates array to guarantee an independent geometry snapshot.
 *
 * @param {PlantingRowDto} dto - The raw planting row DTO.
 * @returns {RowItemModel | null} Valid RowItemModel with independent coordinates or null if invalid or incomplete.
 */
export function mapPlantingRowDtoToRowItemModel(dto: PlantingRowDto): RowItemModel | null {
  const rowName = typeof dto.rowName === 'string' ? dto.rowName.trim() : '';
  if (
    !dto.id ||
    !dto.zoneId ||
    !rowName ||
    !dto.rowVersion ||
    dto.rowLineGeometry?.type !== 'LineString' ||
    !dto.rowLineGeometry?.coordinates ||
    !isLineStringCoordinates(dto.rowLineGeometry.coordinates) ||
    dto.rowLineGeometry.coordinates.length < 2
  ) {
    return null;
  }

  const coordinates: LineStringCoordinates = dto.rowLineGeometry.coordinates.map((pt) => [
    pt[0],
    pt[1],
  ]);

  return {
    id: dto.id,
    zoneId: dto.zoneId,
    rowName,
    coordinates,
    rowVersion: dto.rowVersion,
  };
}

/**
 * Pure helper mapping a summary MapRowDto from the orchard map summary endpoint
 * into a RowItemModel for map-editor rendering.
 *
 * @param {MapRowDto} dto - The summary planting row DTO.
 * @returns {RowItemModel | null} Valid RowItemModel or null if geometry is invalid.
 */
export function mapMapRowDtoToRowItemModel(dto: MapRowDto): RowItemModel | null {
  const rowName = typeof dto.rowName === 'string' ? dto.rowName.trim() : '';
  if (
    !dto.id ||
    !dto.zoneId ||
    !rowName ||
    dto.line?.type !== 'LineString' ||
    !dto.line?.coordinates ||
    !isLineStringCoordinates(dto.line.coordinates) ||
    dto.line.coordinates.length < 2
  ) {
    return null;
  }

  const coordinates: LineStringCoordinates = dto.line.coordinates.map((pt) => [pt[0], pt[1]]);

  return {
    id: dto.id,
    zoneId: dto.zoneId,
    rowName,
    coordinates,
  };
}

/**
 * Pure helper mapping a summary MapPositionDto from the orchard map summary endpoint
 * into a PlantPositionListItemDto for map-editor rendering.
 *
 * @param {MapPositionDto} dto - The summary plant position DTO.
 * @returns {PlantPositionListItemDto | null} Valid PlantPositionListItemDto or null if invalid.
 */
export function mapMapPositionDtoToPositionItem(
  dto: MapPositionDto,
): PlantPositionListItemDto | null {
  if (
    typeof dto.id !== 'string' ||
    dto.id.length === 0 ||
    typeof dto.rowId !== 'string' ||
    dto.rowId.length === 0 ||
    typeof dto.positionCode !== 'number' ||
    !Number.isFinite(dto.positionCode) ||
    dto.location?.type !== 'Point' ||
    !Array.isArray(dto.location.coordinates) ||
    dto.location.coordinates.length < 2
  ) {
    return null;
  }

  const lon = dto.location.coordinates[0];
  const lat = dto.location.coordinates[1];
  if (
    typeof lon !== 'number' ||
    !Number.isFinite(lon) ||
    typeof lat !== 'number' ||
    !Number.isFinite(lat)
  ) {
    return null;
  }

  return {
    id: dto.id,
    positionCode: dto.positionCode,
    coordinates: { longitude: lon, latitude: lat },
    hasPlant: dto.currentPlant !== null && dto.currentPlant !== undefined,
    rowVersion: '',
  };
}

/**
 * Unified Orchard Map Workspace Component Shell (UC-033/034/035).
 * Coordinates Boundary, Zone, and Planting Row map-first workflows with a single OpenLayers map,
 * hierarchical scoped Element Injector providers, and serialized transition guards.
 */
@Component({
  selector: 'app-orchard-map-workspace',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    ButtonModule,
    ToastModule,
    DialogModule,
    ModalFocus,
    MessageModule,
    TooltipModule,
    MapEditorComponent,
    BoundaryPanelPresenter,
    ZonePanelPresenter,
    RowPanelPresenter,
    PositionsPanelPresenter,
    PlantOpenTasksDialog,
    OrchardRelocateDialog,
    OrchardSpatialExplorer,
    ZoneAutoLayoutDialog,
    OrchardLayoutVersionsComponent,
  ],
  providers: [
    MessageService,
    { provide: LegacyOrchardContextService, useExisting: OrchardContextService },
    PlantService,
    OrchardReferenceBoundariesService,
    OrchardBoundaryService,
    OrchardZoneService,
    OrchardRowService,
    OrchardBoundaryCoordinator,
    OrchardZoneCoordinator,
    OrchardRowCoordinator,
    OrchardPositionCoordinator,
  ],
  templateUrl: './orchard-map-workspace.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardMapWorkspaceComponent implements OnInit, OnDestroy {
  public readonly authService = inject(AuthService);
  public readonly contextService = inject(OrchardContextService);
  protected readonly referenceBoundaries = inject(OrchardReferenceBoundariesService);
  public readonly route = inject(ActivatedRoute);
  public readonly router = inject(Router);
  public readonly destroyRef = inject(DestroyRef);
  public readonly messageService = inject(MessageService);
  public readonly translate = inject(TranslateService);
  public readonly deepLinkService = inject(OrchardMapDeepLinkService);

  public readonly boundaryCoordinator = inject(OrchardBoundaryCoordinator);
  public readonly zoneCoordinator = inject(OrchardZoneCoordinator);
  public readonly rowCoordinator = inject(OrchardRowCoordinator);
  public readonly positionCoordinator = inject(OrchardPositionCoordinator);
  public readonly rowService = inject(OrchardRowService);
  public readonly transitionGate = inject(WorkspaceTransitionGate);
  private readonly bulkCleanupService = inject(OrchardBulkCleanupService);
  private readonly modalToast = inject(ModalActionToastService);
  private bulkCleanupAttempt = 0;

  protected readonly toastBreakpoints = APP_TOAST_BREAKPOINTS;
  protected readonly toastPt = APP_TOAST_PT;

  // Mode & Navigation State
  public readonly activeTab = signal<WorkspaceTabMode>('boundary');
  public readonly modeOptions: { label: string; value: WorkspaceTabMode }[] = [
    { label: 'Boundary', value: 'boundary' },
    { label: 'Zones', value: 'zones' },
    { label: 'Planting Rows', value: 'rows' },
    { label: 'Plant Positions', value: 'positions' },
  ];

  // ViewChild reference to MapEditorComponent for finish active draw seam
  public readonly mapEditor = viewChild(MapEditorComponent);

  // ViewChild references for projected panel presenters
  public readonly boundaryPanel = viewChild(BoundaryPanelPresenter);
  public readonly zonePanel = viewChild(ZonePanelPresenter);
  public readonly rowPanel = viewChild(RowPanelPresenter);
  public readonly positionsPanel = viewChild(PositionsPanelPresenter);

  // Route Query & Direct Empty-Mode Redirect / Orchard-Wide Row Overlay State
  private readonly routeQueryMode = signal<WorkspaceTabMode | null>(null);
  private readonly allowEmptyZoneCreateMode = signal<boolean>(false);
  private readonly allowEmptyRowCreateMode = signal<boolean>(false);
  private isRedirectingToBoundary = false;
  private readonly rowMutationOverlayById = signal<ReadonlyMap<string, RowItemModel>>(new Map());
  private readonly deletedRowIds = signal<ReadonlySet<string>>(new Set());
  private rowOverlayRevision = 0;
  private readonly rowPositionsOverlayByRowId = signal<
    ReadonlyMap<string, readonly PlantPositionListItemDto[]>
  >(new Map());
  private positionOverlayRevision = 0;

  // Serialized Transition Guard State
  public contextGeneration = 1;
  private readonly _pendingTargetIntent = signal<PendingTargetIntent | null>(null);
  private readonly _activeTransitionToken = signal<symbol | null>(null);

  private get pendingTargetIntent(): PendingTargetIntent | null {
    return this._pendingTargetIntent();
  }
  private set pendingTargetIntent(value: PendingTargetIntent | null) {
    this._pendingTargetIntent.set(value);
  }

  private get activeTransitionToken(): symbol | null {
    return this._activeTransitionToken();
  }
  private set activeTransitionToken(value: symbol | null) {
    this._activeTransitionToken.set(value);
  }

  private activeDiscardToken: symbol | null = null;
  private activeNavigationId: number | null = null;
  private activeNavigation: Navigation | null = null;
  private activeNavigationContext: {
    readonly orchardId: string | null;
    readonly sessionEpoch: number;
    readonly role: string | null;
    readonly state: string;
  } | null = null;
  private pendingTransitionAction: (() => void | Promise<void>) | null = null;
  private pendingDiscardDraftCanceller: (() => boolean) | null = null;
  private pendingTransitionResolve: ((canNavigate: boolean) => void) | null = null;
  private monotonicTransitionRevision = 0;
  private capturedContext: CapturedTransitionContext | null = null;
  public readonly isDiscardDialogOpen = signal<boolean>(false);
  private gateToken: symbol | null = null;
  private readonly bootstrapRevision = signal<number>(1);
  private readonly contextIdentityRevision = linkedSignal<
    { orchardId: string | null; role: string | null; state: string },
    number
  >({
    source: () => ({
      orchardId: this.contextService.orchardId(),
      role: this.authService.currentRole(),
      state: this.authService.sessionState(),
    }),
    computation: (_source, prev) => (prev ? prev.value + 1 : 1),
  });
  private isDestroyed = false;

  // Lifetime tracking for reactive effect orchestration
  private lastTrackedEpoch = -1;
  private lastTrackedOrchardId: string | null = null;
  private lastTrackedRole: string | null = null;
  private lastTrackedState: string | null = null;
  private lastAutoExpandedOrchardId: string | null = null;

  // Row Delete Confirmation Dialog State
  public readonly isDeleteRowDialogOpen = signal<boolean>(false);
  public readonly pendingDeleteRow = signal<PlantingRowDto | null>(null);
  private capturedDeleteRowContext: CapturedDeleteRowContext | null = null;

  // Cascading Bulk Delete Confirmation Dialog States
  public readonly isDeleteAllZonesDialogOpen = signal<boolean>(false);
  public readonly pendingDeleteAllZonesPreview = signal<BulkDeleteZonesPreview | null>(null);
  public readonly deleteAllZonesError = signal<string | null>(null);
  public readonly isBulkDeletingZones = signal<boolean>(false);

  public readonly isDeleteAllZoneRowsDialogOpen = signal<boolean>(false);
  public readonly pendingDeleteAllZoneRowsPreview = signal<BulkDeleteZoneRowsPreview | null>(null);
  public readonly deleteAllZoneRowsError = signal<string | null>(null);
  public readonly isBulkDeletingZoneRows = signal<boolean>(false);

  public readonly isClearRowPositionsDialogOpen = signal<boolean>(false);
  public readonly pendingClearRowPositionsPreview = signal<BulkClearRowPositionsPreview | null>(
    null,
  );
  public readonly clearRowPositionsError = signal<string | null>(null);
  public readonly isBulkClearingRowPositions = signal<boolean>(false);

  // Local Interaction Modes for Drawing Holes vs Exterior & Rows
  public readonly localBoundaryMapMode = signal<MapInteractionMode | null>(null);
  public readonly localZoneMapMode = signal<MapInteractionMode | null>(null);
  public readonly localRowMapMode = signal<RowMapInteractionMode | null>(null);
  public readonly latestMapValidation = signal<GeometryValidationResult | null>(null);

  /**
   * Constructs the OrchardMapWorkspaceComponent and registers reactive effects
   * for true lifetime orchestration (sessionEpoch, orchardId, role, and auth state lifetime transitions).
   */
  constructor() {
    effect(() => {
      const epoch = this.authService.sessionEpoch();
      const orchardId = this.contextService.orchardId();
      const role = this.authService.currentRole();
      const state = this.authService.sessionState();

      untracked(() => {
        if (
          this.lastTrackedEpoch !== epoch ||
          this.lastTrackedOrchardId !== orchardId ||
          this.lastTrackedRole !== role ||
          this.lastTrackedState !== state
        ) {
          this.lastTrackedEpoch = epoch;
          this.lastTrackedOrchardId = orchardId;
          this.lastTrackedRole = role;
          this.lastTrackedState = state;
          this.lastAutoExpandedOrchardId = null;

          // Advance bootstrap revision so activeContextEpoch monotonically increments
          this.bootstrapRevision.update((r) => r + 1);
          this.contextGeneration++;

          // Invalidate active in-flight navigation, dialogs, and settle pending transitions
          if (this.activeNavigation !== null) {
            try {
              this.activeNavigation.abort();
            } catch {
              // no-op if navigation already completed or not abortable
            }
            this.activeNavigation = null;
          }
          this.activeNavigationContext = null;
          this.pendingTargetIntent = null;
          this.settleActiveIntent(this.activeTransitionToken, false);
          this.isDeleteRowDialogOpen.set(false);
          this.pendingDeleteRow.set(null);
          this.capturedDeleteRowContext = null;
          this.isDeleteAllZonesDialogOpen.set(false);
          this.pendingDeleteAllZonesPreview.set(null);
          this.deleteAllZonesError.set(null);
          this.isBulkDeletingZones.set(false);
          this.isDeleteAllZoneRowsDialogOpen.set(false);
          this.pendingDeleteAllZoneRowsPreview.set(null);
          this.deleteAllZoneRowsError.set(null);
          this.isBulkDeletingZoneRows.set(false);
          this.isClearRowPositionsDialogOpen.set(false);
          this.pendingClearRowPositionsPreview.set(null);
          this.clearRowPositionsError.set(null);
          this.isBulkClearingRowPositions.set(false);

          // Reset local map modes and validation buffers
          this.localBoundaryMapMode.set(null);
          this.localZoneMapMode.set(null);
          this.localRowMapMode.set(null);
          this.latestMapValidation.set(null);
          this.allowEmptyZoneCreateMode.set(false);
          this.allowEmptyRowCreateMode.set(false);
          if (role !== 'OrchardOwner' || state !== 'authenticated' || !orchardId) {
            this.isSpatialExplorerOpen.set(false);
            this.hasOpenedSpatialExplorer.set(false);
            this.isRelocateDialogOpen.set(false);
            this.hasOpenedRelocateDialog.set(false);
            this.isAutoLayoutDialogOpen.set(false);
            this.hasOpenedAutoLayoutDialog.set(false);
            this.autoLayoutCopyIntent.set(null);
            this.autoLayoutTargetZoneId.set(null);
            this.isLayoutVersionsOpen.set(false);
            this.hasOpenedLayoutVersions.set(false);
          }
          this.rowOverlayRevision++;
          this.positionOverlayRevision++;
          this.rowMutationOverlayById.set(new Map());
          this.rowPositionsOverlayByRowId.set(new Map());
          this.deletedRowIds.set(new Set());

          // If authenticated and has orchardId, trigger bootstrap
          if (role === 'OrchardOwner' && state === 'authenticated' && orchardId) {
            void this.bootstrapOrchard(orchardId);
          }
        }
      });
    });

    effect(() => {
      const snap = this.positionCoordinator.loadedRowPositionsSnapshot();
      untracked(() => {
        if (
          snap &&
          !this.isDestroyed &&
          snap.orchardId === this.contextService.orchardId() &&
          !this.deletedRowIds().has(snap.rowId)
        ) {
          this.positionOverlayRevision++;
          this.rowPositionsOverlayByRowId.update((prev) => {
            const next = new Map(prev);
            next.set(snap.rowId, [...snap.positions]);
            return next;
          });
        }
      });
    });

    effect(() => {
      const zoneId = this.rowCoordinator.selectedZoneId();
      const peers = zoneId ? this.rowItemModels().filter((r) => r.zoneId === zoneId) : null;
      untracked(() => {
        this.rowCoordinator.setZonePeerRows(peers);
      });
    });

    effect(() => {
      if (
        this.isDestroyed ||
        this.authService.sessionState() !== 'authenticated' ||
        this.authService.currentRole() !== 'OrchardOwner' ||
        !this.contextService.isReady() ||
        !this.currentOrchardId()
      ) {
        return;
      }

      if (
        this._pendingTargetIntent() !== null ||
        this._activeTransitionToken() !== null ||
        this.isDiscardDialogOpen()
      ) {
        return;
      }

      const routeMode = this.routeQueryMode();
      const tab = this.activeTab();
      if (routeMode !== tab || (tab !== 'zones' && tab !== 'rows' && tab !== 'positions')) {
        return;
      }

      if (tab === 'positions') {
        if (
          this.deepLinkService.hasPendingIntent() ||
          this.positionCoordinator.subView() === 'history' ||
          !this.isBoundarySettledCleanly() ||
          !this.isZonesSettledCleanly() ||
          this.boundaryCoordinator.isLoading() ||
          this.zoneCoordinator.isLoadingAllZones()
        ) {
          return;
        }
        if (!this.hasBoundaryData() || this.totalZonesCount() === 0) {
          untracked(() => this.redirectToBoundaryMode());
        }
        return;
      }

      if (tab === 'zones') {
        if (
          !this.isBoundarySettledCleanly() ||
          !this.isZonesSettledCleanly() ||
          this.boundaryCoordinator.isLoading() ||
          this.zoneCoordinator.isLoadingAllZones()
        ) {
          return;
        }
        if (
          this.allowEmptyZoneCreateMode() ||
          this.zoneCoordinator.mode() === 'CREATE' ||
          this.zoneCoordinator.isEditing()
        ) {
          return;
        }
        if (!this.hasBoundaryData() || this.totalZonesCount() === 0) {
          untracked(() => this.redirectToBoundaryMode());
        }
        return;
      }

      if (
        this.boundaryCoordinator.isLoading() ||
        this.zoneCoordinator.isLoadingAllZones() ||
        this.rowCoordinator.isLoadingRows() ||
        this.rowCoordinator.isLoadingDetail()
      ) {
        return;
      }
      if (
        this.allowEmptyRowCreateMode() ||
        this.rowCoordinator.mode() === 'CREATE' ||
        this.rowCoordinator.isEditing()
      ) {
        return;
      }
      const boundaryOrZonesMissing =
        (this.isBoundarySettledCleanly() && !this.hasBoundaryData()) ||
        (this.isZonesSettledCleanly() && this.totalZonesCount() === 0);
      if (boundaryOrZonesMissing) {
        untracked(() => this.redirectToBoundaryMode());
        return;
      }
      if (
        this.isBoundarySettledCleanly() &&
        this.isZonesSettledCleanly() &&
        this.isRowsSettledCleanly() &&
        this.totalOrchardRowsCount() === 0
      ) {
        untracked(() => this.redirectToBoundaryMode());
      }
    });

    this.router.events
      .pipe(
        filter(
          (e): e is NavigationEnd | NavigationCancel | NavigationError =>
            e instanceof NavigationEnd ||
            e instanceof NavigationCancel ||
            e instanceof NavigationError,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        if (event instanceof NavigationEnd) {
          const parsed = this.router.parseUrl(event.urlAfterRedirects || event.url);
          const primary = parsed.root.children['primary'];
          const segments = primary ? primary.segments.map((s) => s.path).join('/') : '';

          if ('/' + segments === ROUTE_LINKS.orchardMap.router) {
            const urlMode = parsed.queryParams['mode'];
            this.routeQueryMode.set(isWorkspaceTabMode(urlMode) ? urlMode : null);
          }

          const currentNavForAllowance =
            this.router.getCurrentNavigation() ?? this.activeNavigation;
          const rawAllowanceExtras = currentNavForAllowance?.extras?.info;
          const allowanceInfo = isRecord(rawAllowanceExtras) ? rawAllowanceExtras : null;
          const hasValidIntentToken =
            typeof allowanceInfo?.['targetIntentToken'] === 'symbol' &&
            allowanceInfo['targetIntentToken'] === this.activeTransitionToken;
          if ('/' + segments === ROUTE_LINKS.orchardMap.router && !hasValidIntentToken) {
            this.allowEmptyZoneCreateMode.set(false);
            this.allowEmptyRowCreateMode.set(false);
          }

          const isOwned = this.activeNavigationId !== null && this.activeNavigationId === event.id;
          const currentOrchard = this.contextService.orchardId();
          const currentEpoch = this.authService.sessionEpoch();
          const currentRole = this.authService.currentRole();
          const currentState = this.authService.sessionState();

          const contextMatches =
            this.activeNavigationContext !== null &&
            this.activeNavigationContext.orchardId === currentOrchard &&
            this.activeNavigationContext.sessionEpoch === currentEpoch &&
            this.activeNavigationContext.role === currentRole &&
            this.activeNavigationContext.state === currentState;

          if ('/' + segments === ROUTE_LINKS.orchardMap.router && isOwned && contextMatches) {
            const rawMode = parsed.queryParams['mode'];
            const targetMode: WorkspaceTabMode = isWorkspaceTabMode(rawMode) ? rawMode : 'boundary';
            this.applyCommittedMode(targetMode);

            const currentNav = this.router.getCurrentNavigation() ?? this.activeNavigation;
            const extrasInfo = currentNav?.extras?.info;
            const info = isRecord(extrasInfo) ? extrasInfo : null;
            const infoToken =
              typeof info?.['targetIntentToken'] === 'symbol' ? info['targetIntentToken'] : null;
            const infoMode = isWorkspaceTabMode(info?.['targetMode']) ? info['targetMode'] : null;

            if (
              infoToken !== null &&
              infoToken === this.activeTransitionToken &&
              this.pendingTargetIntent !== null &&
              this.pendingTargetIntent.token === this.activeTransitionToken &&
              infoMode === this.pendingTargetIntent.targetMode &&
              targetMode === this.pendingTargetIntent.targetMode
            ) {
              const intent = this.pendingTargetIntent;
              void (async () => {
                try {
                  await this.executeTargetBusinessAction(intent);
                } finally {
                  if (this.activeTransitionToken === intent.token) {
                    this.activeTransitionToken = null;
                    this.pendingTargetIntent = null;
                    this.activeNavigationId = null;
                    this.activeNavigation = null;
                    this.activeNavigationContext = null;
                    this.activeDiscardToken = null;
                    this.capturedContext = null;
                    this.pendingTransitionResolve = null;
                  }
                }
              })();
              return;
            }
          }
          // Mode committed: release active transition reservation ONLY IF this navigation owned it!
          if (isOwned) {
            this.activeTransitionToken = null;
            this.pendingTargetIntent = null;
            this.activeDiscardToken = null;
            this.activeNavigationId = null;
            this.activeNavigation = null;
            this.activeNavigationContext = null;
            this.capturedContext = null;
            this.pendingTransitionResolve = null;
          }
        } else {
          // Stale cancel guard: Only cancel if activeNavigationId strictly matches event.id!
          if (this.activeNavigationId !== null && this.activeNavigationId === event.id) {
            this.settleActiveIntent(this.activeTransitionToken, false);
            this.activeTransitionToken = null;
            this.pendingTargetIntent = null;
            this.activeDiscardToken = null;
            this.activeNavigationId = null;
            this.activeNavigation = null;
            this.activeNavigationContext = null;
          }
        }
      });
  }

  // Orchard Identity
  public readonly currentOrchardId = computed<string | null>(() => {
    return this.contextService.orchardId();
  });

  // Active Map Entity Type for MapEditor ('boundary' | 'zone' | 'row' | 'position')
  public readonly activeMapEntityType = computed<'boundary' | 'zone' | 'row' | 'position'>(() => {
    const tab = this.activeTab();
    if (tab === 'zones') {
      return 'zone';
    }
    if (tab === 'rows') {
      return 'row';
    }
    if (tab === 'positions') {
      return 'position';
    }
    return 'boundary';
  });

  // Mapped Row Item Models for Map Editor (Orchard-wide summary rows merged with coordinator updates)
  public readonly rowItemModels = computed<readonly RowItemModel[]>(() => {
    const byId = new Map<string, RowItemModel>();
    const deleted = this.deletedRowIds();

    if (this.isSummarySettledAuthoritative()) {
      const summaryRows = this.readMapSummary()?.rows ?? [];
      for (const summaryRow of summaryRows) {
        if (deleted.has(summaryRow.id)) {
          continue;
        }
        const item = mapMapRowDtoToRowItemModel(summaryRow);
        if (item) {
          byId.set(item.id, item);
        }
      }
    }

    const rawRows = this.rowCoordinator.rows();
    for (const r of rawRows) {
      if (r.id && deleted.has(r.id)) {
        continue;
      }
      const item = mapPlantingRowDtoToRowItemModel(r);
      if (item) {
        byId.set(item.id, item);
      }
    }

    const selectedDetail = this.rowCoordinator.selectedRowDetail();
    if (selectedDetail?.id && !deleted.has(selectedDetail.id)) {
      const detailItem = mapPlantingRowDtoToRowItemModel(selectedDetail);
      if (detailItem) {
        byId.set(detailItem.id, detailItem);
      }
    }

    for (const [id, overlayItem] of this.rowMutationOverlayById().entries()) {
      if (!deleted.has(id)) {
        byId.set(id, overlayItem);
      }
    }

    return Array.from(byId.values());
  });

  private readonly rowParentZoneIndex = computed<ReadonlyMap<string, string>>(() => {
    const index = new Map<string, string>();
    const deleted = this.deletedRowIds();
    const summaryRows = this.readMapSummary()?.rows ?? [];
    for (const summaryRow of summaryRows) {
      if (summaryRow.id && summaryRow.zoneId && !deleted.has(summaryRow.id)) {
        index.set(summaryRow.id, summaryRow.zoneId);
      }
    }
    for (const item of this.rowItemModels()) {
      if (item.id && item.zoneId && !deleted.has(item.id)) {
        index.set(item.id, item.zoneId);
      }
    }
    return index;
  });

  // Mapped Plant Positions for Map Editor (Orchard-wide summary positions merged with row overlays & active row)
  public readonly mapPositionItems = computed<readonly PlantPositionListItemDto[]>(() => {
    const byRowId = new Map<string, PlantPositionListItemDto[]>();
    const deleted = this.deletedRowIds();

    if (this.isSummarySettledAuthoritative()) {
      const summaryPositions = this.readMapSummary()?.positions ?? [];
      for (const summaryPos of summaryPositions) {
        if (!summaryPos.rowId || deleted.has(summaryPos.rowId)) {
          continue;
        }
        const item = mapMapPositionDtoToPositionItem(summaryPos);
        if (item) {
          const existing = byRowId.get(summaryPos.rowId) ?? [];
          existing.push(item);
          byRowId.set(summaryPos.rowId, existing);
        }
      }
    }

    for (const [rowId, list] of this.rowPositionsOverlayByRowId().entries()) {
      if (!deleted.has(rowId)) {
        byRowId.set(rowId, [...list]);
      }
    }

    const activeRowId = this.positionCoordinator.selectedRowId();
    if (
      activeRowId &&
      !deleted.has(activeRowId) &&
      !this.positionCoordinator.isLoading() &&
      this.positionCoordinator.loadError() === null
    ) {
      const activePositions = this.positionCoordinator.positions();
      if (activePositions.length > 0 || !byRowId.has(activeRowId)) {
        byRowId.set(activeRowId, [...activePositions]);
      }
    }

    const result: PlantPositionListItemDto[] = [];
    for (const list of byRowId.values()) {
      list.sort((a, b) => a.positionCode - b.positionCode || a.id.localeCompare(b.id));
      result.push(...list);
    }
    return result;
  });

  private readonly positionParentRowIndex = computed<ReadonlyMap<string, string>>(() => {
    const index = new Map<string, string>();
    const deleted = this.deletedRowIds();
    const summaryPositions = this.readMapSummary()?.positions ?? [];
    for (const p of summaryPositions) {
      if (p.id && p.rowId && !deleted.has(p.rowId)) {
        index.set(p.id, p.rowId);
      }
    }
    for (const [rowId, list] of this.rowPositionsOverlayByRowId().entries()) {
      if (deleted.has(rowId)) {
        continue;
      }
      for (const p of list) {
        if (p.id) {
          index.set(p.id, rowId);
        }
      }
    }
    const activeRowId = this.positionCoordinator.selectedRowId();
    if (activeRowId && !deleted.has(activeRowId)) {
      for (const p of this.positionCoordinator.positions()) {
        if (p.id) {
          index.set(p.id, activeRowId);
        }
      }
    }
    return index;
  });

  public readonly totalOrchardPositionsCount = computed<number>(
    () => this.mapPositionItems().length,
  );

  // Enriched hover summaries mapped by plant position ID for MapEditor hover popovers
  public readonly positionHoverSummaries = computed<ReadonlyMap<string, PositionHoverSummary>>(
    () => {
      const summaries = new Map<string, PositionHoverSummary>();
      const summaryById = new Map<string, MapPositionDto>();
      for (const raw of this.readMapSummary()?.positions ?? []) {
        if (raw.id) {
          summaryById.set(raw.id, raw);
        }
      }

      const rowById = new Map<string, RowItemModel>();
      for (const row of this.rowItemModels()) {
        if (row.id) {
          rowById.set(row.id, row);
        }
      }

      const zoneNameById = new Map<string, string>();
      for (const zone of this.zoneCoordinator.allZones()) {
        if (zone.id) {
          zoneNameById.set(zone.id, zone.zoneName ?? '');
        }
      }

      const parentRowByPosId = this.positionParentRowIndex();
      for (const pos of this.mapPositionItems()) {
        if (!pos.id) {
          continue;
        }
        const summaryDto = summaryById.get(pos.id);
        const rowId = summaryDto?.rowId ?? parentRowByPosId.get(pos.id) ?? '';
        const rowModel = rowId ? rowById.get(rowId) : undefined;
        const rowName = rowModel?.rowName ?? '';
        const zoneName = rowModel?.zoneId ? (zoneNameById.get(rowModel.zoneId) ?? '') : '';
        const plant = summaryDto?.currentPlant ?? null;

        summaries.set(pos.id, {
          positionId: pos.id,
          positionCode: pos.positionCode,
          hasPlant: Boolean(pos.hasPlant || plant),
          rowId,
          rowName,
          zoneName,
          varietyName: plant?.varietyName ?? undefined,
          lifecycleStatus: plant?.lifecycleStatus ?? undefined,
          plantingDate: plant?.plantingDate ?? undefined,
          careAttentionCount: summaryDto?.careAttentionCount ?? 0,
          unresolvedFindingCount: summaryDto?.unresolvedFindingCount ?? 0,
        });
      }

      return summaries;
    },
  );

  // Active Map Polygon Coordinates based on current tab mode
  public readonly activePolygonCoordinates = computed<PolygonCoordinates>(() => {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      return this.boundaryCoordinator.displayCoordinates();
    }
    if (tab === 'zones') {
      return this.zoneCoordinator.displayCoordinates();
    }
    return [];
  });

  // Active Map Interaction Mode (view, draw-exterior, draw-hole, modify)
  public readonly activeMapMode = computed<MapInteractionMode>(() => {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      if (!this.boundaryCoordinator.isEditing()) {
        return 'view';
      }
      if (
        !this.boundaryCoordinator.isConfigured() &&
        this.boundaryCoordinator.displayCoordinates().length === 0
      ) {
        return this.localBoundaryMapMode() ?? 'draw-exterior';
      }
      return this.localBoundaryMapMode() ?? 'modify';
    }
    if (tab === 'zones') {
      if (!this.zoneCoordinator.isEditing()) {
        return 'view';
      }
      if (
        this.zoneCoordinator.mode() === 'CREATE' &&
        this.zoneCoordinator.displayCoordinates().length === 0
      ) {
        return this.localZoneMapMode() ?? 'draw-exterior';
      }
      return this.localZoneMapMode() ?? 'modify';
    }
    return 'view';
  });

  // Active Row Map Interaction Mode
  public readonly activeRowMapMode = computed<RowMapInteractionMode>(() => {
    if (this.activeTab() !== 'rows') {
      return 'view';
    }
    const mode = this.rowCoordinator.mode();
    if (mode === 'CREATE') {
      if (this.activeRowLineCoordinates() && (this.activeRowLineCoordinates()?.length ?? 0) >= 2) {
        return this.localRowMapMode() ?? 'modify';
      }
      return this.localRowMapMode() ?? 'draw-line';
    }
    if (mode === 'EDIT') {
      return this.localRowMapMode() ?? 'modify';
    }
    return 'view';
  });

  // Whether currently active entity already exists on server (false during CREATE / unconfigured states)
  public readonly isActiveEntityConfigured = computed<boolean>(() => {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      return this.boundaryCoordinator.isConfigured();
    }
    if (tab === 'zones') {
      return (
        this.zoneCoordinator.mode() !== 'CREATE' && Boolean(this.zoneCoordinator.selectedZone())
      );
    }
    if (tab === 'rows') {
      return (
        this.rowCoordinator.mode() !== 'CREATE' && Boolean(this.rowCoordinator.selectedRowId())
      );
    }
    return false;
  });

  // Active Context Epoch combining sessionEpoch, context identity revision, and reactive bootstrap revision
  public readonly activeContextEpoch = computed<number>(() => {
    const sessionEpoch = this.authService.sessionEpoch();
    return sessionEpoch * 100000 + this.contextIdentityRevision() * 1000 + this.bootstrapRevision();
  });

  // Active Fit Coordinates for MapEditor initial viewport fitting
  public readonly activeFitCoordinates = computed<PolygonCoordinates>(() => {
    const tab = this.activeTab();
    if (tab === 'zones' || tab === 'rows' || tab === 'positions') {
      const zoneCoords = this.zoneCoordinator.canonicalCoordinates();
      if (zoneCoords && zoneCoords.length > 0) {
        return zoneCoords;
      }
    }
    return this.boundaryCoordinator.canonicalCoordinates();
  });

  // Active Draft indicator for MapEditor (true if user is actively editing a draft)
  public readonly isCurrentDraftActive = computed<boolean>(() => {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      return this.boundaryCoordinator.isEditing() || this.boundaryCoordinator.isDirty();
    }
    if (tab === 'zones') {
      return this.zoneCoordinator.isEditing() || this.zoneCoordinator.isDirty();
    }
    if (tab === 'rows') {
      return this.rowCoordinator.isEditing() || this.rowCoordinator.isDirty();
    }
    if (tab === 'positions') {
      return this.positionCoordinator.isDirty();
    }
    return false;
  });

  // Active editing indicators per entity type for layer control locks and visibility
  public readonly isBoundaryEditing = computed<boolean>(() => {
    return this.boundaryCoordinator.isEditing() || this.boundaryCoordinator.isDirty();
  });

  public readonly isZoneEditing = computed<boolean>(() => {
    return this.zoneCoordinator.isEditing() || this.zoneCoordinator.isDirty();
  });

  public readonly isRowEditing = computed<boolean>(() => {
    return this.rowCoordinator.isEditing() || this.rowCoordinator.isDirty();
  });

  public readonly isPositionEditing = computed<boolean>(() => {
    return (
      this.activeTab() === 'positions' &&
      this.positionCoordinator.subView() === 'correctCoordinates'
    );
  });

  // User visibility preferences (default true, legend default closed)
  public readonly userShowBoundary = signal<boolean>(true);
  public readonly userShowZones = signal<boolean>(true);
  public readonly userShowRows = signal<boolean>(true);
  public readonly userShowPositions = signal<boolean>(true);
  public readonly isLegendOpen = signal<boolean>(false);
  /**
   * Active open state for the contextual side panel (model binding with map-editor).
   */
  public readonly isPanelOpen = signal<boolean>(false);
  /**
   * Open state and active tab for the lazy Spatial Summary (`UC-044`) & Search (`UC-042`) drawer.
   */
  public readonly isSpatialExplorerOpen = signal<boolean>(false);
  public readonly spatialExplorerTab = signal<SpatialExplorerTab>('summary');
  public readonly hasOpenedSpatialExplorer = signal<boolean>(false);
  public readonly isRelocateDialogOpen = signal<boolean>(false);
  public readonly hasOpenedRelocateDialog = signal<boolean>(false);
  public readonly isAutoLayoutDialogOpen = signal<boolean>(false);
  public readonly hasOpenedAutoLayoutDialog = signal<boolean>(false);
  public readonly autoLayoutDialogMode = signal<ZoneAutoLayoutTab>('auto');
  public readonly autoLayoutCopyIntent = signal<CopyVersionZoneLayoutIntent | null>(null);
  public readonly autoLayoutTargetZoneId = signal<string | null>(null);
  public readonly isLayoutVersionsOpen = signal<boolean>(false);
  public readonly hasOpenedLayoutVersions = signal<boolean>(false);

  // Authoritative Orchard-Wide Presence & Empty-Layer State (Summary + Coordinators)
  public readonly hasBoundaryData = computed<boolean>(() => {
    if (
      this.boundaryCoordinator.isContextValid() &&
      !this.boundaryCoordinator.isLoading() &&
      !this.boundaryCoordinator.loadError()
    ) {
      return this.boundaryCoordinator.isConfigured();
    }
    if (this.isSummarySettledAuthoritative()) {
      return Boolean(this.readMapSummary()?.boundary);
    }
    return this.boundaryCoordinator.isConfigured();
  });

  private readonly isBoundarySettledCleanly = computed<boolean>(() => {
    if (this.hasSummaryCapability() && this.isMapSummaryLoading()) {
      return false;
    }
    return (
      (this.boundaryCoordinator.isContextValid() &&
        !this.boundaryCoordinator.isLoading() &&
        !this.boundaryCoordinator.loadError()) ||
      this.isSummarySettledAuthoritative()
    );
  });

  // Authoritative Loaded-Empty Child Creation & Navigation Computed Properties
  public readonly totalZonesCount = computed<number>(() => {
    if (this.zoneCoordinator.isAllZonesComplete() && !this.zoneCoordinator.allZonesError()) {
      return this.zoneCoordinator.allZones().length;
    }
    if (this.isSummarySettledAuthoritative()) {
      return this.readMapSummary()?.zones?.length ?? 0;
    }
    return this.zoneCoordinator.allZones().length;
  });

  private readonly isZonesSettledCleanly = computed<boolean>(() => {
    if (this.hasSummaryCapability() && this.isMapSummaryLoading()) {
      return false;
    }
    return (
      (this.zoneCoordinator.isAllZonesComplete() && !this.zoneCoordinator.allZonesError()) ||
      this.isSummarySettledAuthoritative()
    );
  });

  public readonly hasNoZones = computed<boolean>(
    () =>
      this.zoneCoordinator.isAllZonesComplete() &&
      this.zoneCoordinator.allZonesError() === null &&
      this.totalZonesCount() === 0,
  );

  public readonly totalOrchardRowsCount = computed<number>(() => {
    if (this.isSummarySettledAuthoritative()) {
      return this.rowItemModels().length;
    }
    return Math.max(this.rowItemModels().length, this.rowCoordinator.totalCount());
  });

  private readonly isRowsSettledCleanly = computed<boolean>(() => {
    if (this.hasSummaryCapability()) {
      if (this.isMapSummaryLoading()) {
        return false;
      }
      if (this.isSummarySettledAuthoritative()) {
        return true;
      }
      if (this.readMapSummaryError() === null && !this.isMapSummarySettled()) {
        return false;
      }
    }
    return (
      this.rowCoordinator.isContextValid() &&
      this.rowCoordinator.isPageAuthoritative() &&
      !this.rowCoordinator.isLoadingRows() &&
      this.rowCoordinator.rowsError() === null
    );
  });

  // Empty-data disable flags (distinct from active edit locks so empty layers stay OFF)
  public readonly isBoundaryEmptyDisabled = computed<boolean>(() => {
    return !this.isBoundaryEditing() && this.isBoundarySettledCleanly() && !this.hasBoundaryData();
  });

  public readonly isZoneEmptyDisabled = computed<boolean>(() => {
    if (this.isZoneEditing() || this.totalZonesCount() > 0) {
      return false;
    }
    return (
      (this.isBoundarySettledCleanly() && !this.hasBoundaryData()) ||
      (this.isZonesSettledCleanly() && this.totalZonesCount() === 0)
    );
  });

  public readonly isRowEmptyDisabled = computed<boolean>(() => {
    if (this.isRowEditing() || this.totalOrchardRowsCount() > 0) {
      return false;
    }
    return (
      (this.isBoundarySettledCleanly() && !this.hasBoundaryData()) ||
      (this.isZonesSettledCleanly() && this.totalZonesCount() === 0) ||
      (this.isRowsSettledCleanly() && this.totalOrchardRowsCount() === 0)
    );
  });

  private readonly isPositionsSettledCleanly = computed<boolean>(() => {
    if (!this.hasSummaryCapability()) {
      return false;
    }
    if (this.isMapSummaryLoading() || this.isMapPositionsLoading()) {
      return false;
    }
    return (
      this.isSummarySettledAuthoritative() &&
      this.isMapPositionsSettled() &&
      this.readMapPositionsError() === null
    );
  });

  public readonly isPositionEmptyDisabled = computed<boolean>(() => {
    if (
      this.isPositionEditing() ||
      this.activePreviewPositionsForMap().length > 0 ||
      this.totalOrchardPositionsCount() > 0
    ) {
      return false;
    }
    if (!this.hasSummaryCapability()) {
      return this.activeTab() !== 'positions';
    }
    return (
      (this.isBoundarySettledCleanly() && !this.hasBoundaryData()) ||
      (this.isZonesSettledCleanly() && this.totalZonesCount() === 0) ||
      (this.isRowsSettledCleanly() && this.totalOrchardRowsCount() === 0) ||
      (this.isPositionsSettledCleanly() && this.totalOrchardPositionsCount() === 0)
    );
  });

  public readonly selectedLayers = computed<string[]>(() => {
    const layers: string[] = [];
    if (!this.isBoundaryEmptyDisabled() && this.userShowBoundary()) {
      layers.push('boundary');
    }
    if (!this.isZoneEmptyDisabled() && this.userShowZones()) {
      layers.push('zones');
    }
    if (!this.isRowEmptyDisabled() && this.userShowRows()) {
      layers.push('rows');
    }
    if (!this.isPositionEmptyDisabled() && this.userShowPositions()) {
      layers.push('positions');
    }
    return layers;
  });

  /**
   * Synchronizes selected map layers from p-multiSelect layer controls dock while
   * preserving edit-locked and empty-disabled layer states against Toggle All changes.
   *
   * @param {string[]} layers - Selected layer keys.
   */
  public onSelectedLayersChange(layers: string[]): void {
    if (!this.isBoundaryToggleDisabled()) {
      this.userShowBoundary.set(layers.includes('boundary'));
    }
    if (!this.isZoneToggleDisabled()) {
      this.userShowZones.set(layers.includes('zones'));
    }
    if (!this.isRowToggleDisabled()) {
      this.userShowRows.set(layers.includes('rows'));
    }
    if (!this.isPositionToggleDisabled()) {
      this.userShowPositions.set(layers.includes('positions'));
    }
  }

  // Single Effective Visibility Pipeline: Active edit forces layer ON; missing data stays OFF
  public readonly effectiveShowBoundary = computed<boolean>(() => {
    return this.isBoundaryEditing() || (!this.isBoundaryEmptyDisabled() && this.userShowBoundary());
  });

  public readonly effectiveShowZones = computed<boolean>(() => {
    return this.isZoneEditing() || (!this.isZoneEmptyDisabled() && this.userShowZones());
  });

  public readonly effectiveShowRows = computed<boolean>(() => {
    return this.isRowEditing() || (!this.isRowEmptyDisabled() && this.userShowRows());
  });

  public readonly effectiveShowPositions = computed<boolean>(() => {
    return (
      this.isPositionEditing() || (!this.isPositionEmptyDisabled() && this.userShowPositions())
    );
  });

  // Lock status (cannot toggle active editing layer or missing-data layer)
  public readonly isBoundaryToggleDisabled = computed<boolean>(
    () => this.isBoundaryEditing() || this.isBoundaryEmptyDisabled(),
  );
  public readonly isZoneToggleDisabled = computed<boolean>(
    () => this.isZoneEditing() || this.isZoneEmptyDisabled(),
  );
  public readonly isRowToggleDisabled = computed<boolean>(
    () => this.isRowEditing() || this.isRowEmptyDisabled(),
  );
  public readonly isPositionToggleDisabled = computed<boolean>(
    () => this.isPositionEditing() || this.isPositionEmptyDisabled(),
  );

  // Disabled-option hover tooltips for missing orchard data (never shown for active edit locks)
  public readonly boundaryDisabledTooltip = computed<string>(() =>
    this.isBoundaryEmptyDisabled()
      ? this.translate.instant('Orchard has no boundary yet, please create a boundary first')
      : '',
  );
  public readonly zoneDisabledTooltip = computed<string>(() =>
    this.isZoneEmptyDisabled()
      ? this.translate.instant('Orchard has no zones yet, please create a zone first')
      : '',
  );
  public readonly rowDisabledTooltip = computed<string>(() =>
    this.isRowEmptyDisabled()
      ? this.translate.instant(
          'Orchard has no planting rows yet, please create a planting row first',
        )
      : '',
  );
  public readonly positionDisabledTooltip = computed<string>(() =>
    this.isPositionEmptyDisabled()
      ? this.translate.instant(
          'Orchard has no plant positions yet, please configure plant positions first',
        )
      : '',
  );

  // Scoped accessible description IDs for locks
  public readonly boundaryLockDescriptionId = signal<string>('workspace-boundary-lock-desc');
  public readonly zoneLockDescriptionId = signal<string>('workspace-zone-lock-desc');
  public readonly rowLockDescriptionId = signal<string>('workspace-row-lock-desc');
  public readonly positionLockDescriptionId = signal<string>('workspace-position-lock-desc');

  public readonly isRowsLoadingForSelectedZone = computed<boolean>(() => {
    const selectedZoneId = this.zoneCoordinator.selectedZoneId();
    if (!selectedZoneId) {
      return false;
    }
    if (this.rowCoordinator.selectedZoneId() !== selectedZoneId) {
      return true;
    }
    return this.rowCoordinator.isLoadingRows();
  });

  public readonly rowsErrorForSelectedZone = computed<string | null>(() => {
    const selectedZoneId = this.zoneCoordinator.selectedZoneId();
    if (!selectedZoneId || this.rowCoordinator.selectedZoneId() !== selectedZoneId) {
      return null;
    }
    return this.rowCoordinator.rowsError();
  });

  public readonly totalRowsCountForSelectedZone = computed<number>(() => {
    const selectedZoneId = this.zoneCoordinator.selectedZoneId();
    const currentOrchardId = this.contextService.orchardId();
    if (
      !selectedZoneId ||
      !currentOrchardId ||
      !this.zoneCoordinator.isContextValid() ||
      this.zoneCoordinator.currentOrchardId() !== currentOrchardId
    ) {
      return 0;
    }
    const summaryRowCount = this.isSummarySettledAuthoritative()
      ? this.rowItemModels().filter((r) => r.zoneId === selectedZoneId).length
      : 0;
    if (
      this.rowCoordinator.currentOrchardId() !== currentOrchardId ||
      this.rowCoordinator.selectedZoneId() !== selectedZoneId ||
      !this.rowCoordinator.isContextValid() ||
      !this.rowCoordinator.isPageAuthoritative()
    ) {
      return summaryRowCount;
    }
    return Math.max(this.rowCoordinator.totalCount(), summaryRowCount);
  });

  public readonly hasNoRows = computed<boolean>(() => {
    const selectedZoneId = this.zoneCoordinator.selectedZoneId();
    const currentOrchardId = this.contextService.orchardId();
    if (
      !selectedZoneId ||
      !currentOrchardId ||
      this.rowCoordinator.currentOrchardId() !== currentOrchardId ||
      this.rowCoordinator.selectedZoneId() !== selectedZoneId ||
      !this.rowCoordinator.isContextValid() ||
      !this.rowCoordinator.isPageAuthoritative()
    ) {
      return false;
    }
    if (this.rowItemModels().some((r) => r.zoneId === selectedZoneId)) {
      return false;
    }
    return (
      !this.rowCoordinator.isLoadingRows() &&
      this.rowCoordinator.rowsError() === null &&
      this.rowCoordinator.totalCount() === 0
    );
  });

  /**
   * Toggles boundary layer visibility preference if not locked by active editing.
   *
   * @returns {void}
   */
  public onBoundaryToggle(): void {
    if (this.isBoundaryToggleDisabled()) {
      return;
    }
    this.userShowBoundary.update((visible) => !visible);
  }

  /**
   * Toggles zones layer visibility preference if not locked by active editing.
   *
   * @returns {void}
   */
  public onZonesToggle(): void {
    if (this.isZoneToggleDisabled()) {
      return;
    }
    this.userShowZones.update((visible) => !visible);
  }

  /**
   * Toggles planting rows layer visibility preference if not locked by active editing.
   *
   * @returns {void}
   */
  public onRowsToggle(): void {
    if (this.isRowToggleDisabled()) {
      return;
    }
    this.userShowRows.update((visible) => !visible);
  }

  /**
   * Toggles plant positions layer visibility preference if not locked by active coordinate editing.
   *
   * @returns {void}
   */
  public onPositionsToggle(): void {
    if (this.isPositionToggleDisabled()) {
      return;
    }
    this.userShowPositions.update((visible) => !visible);
  }

  /**
   * Toggles map legend display.
   *
   * @returns {void}
   */
  public onLegendToggle(): void {
    this.isLegendOpen.update((v) => !v);
  }

  // Active Selected Zone ID for MapEditor
  public readonly activeSelectedZoneId = computed<string | null>(() => {
    const tab = this.activeTab();
    if (tab === 'zones') {
      return this.zoneCoordinator.selectedZoneId();
    }
    if (tab === 'rows') {
      return this.rowCoordinator.selectedZoneId();
    }
    if (tab === 'positions') {
      return this.positionCoordinator.selectedZoneId() ?? this.rowCoordinator.selectedZoneId();
    }
    return null;
  });

  // Active Selected Row ID for MapEditor
  public readonly activeSelectedRowIdForMap = computed<string | null>(() => {
    if (this.activeTab() === 'positions') {
      return this.positionCoordinator.selectedRowId() ?? this.rowCoordinator.selectedRowId();
    }
    return this.rowCoordinator.selectedRowId();
  });

  // Child Zones Drill-Down List & Orchard Plant Guard for Boundary Panel
  public readonly boundaryZoneListItems = computed<readonly BoundaryZoneListItem[]>(() => {
    const positionStatsByRow = new Map<string, { planted: number }>();
    const parentRowByPos = this.positionParentRowIndex();
    for (const pos of this.mapPositionItems()) {
      const rowId = parentRowByPos.get(pos.id);
      if (!rowId || !pos.hasPlant) {
        continue;
      }
      const prev = positionStatsByRow.get(rowId) ?? { planted: 0 };
      positionStatsByRow.set(rowId, { planted: prev.planted + 1 });
    }

    const statsByZoneId = new Map<string, { rowCount: number; plantedCount: number }>();
    for (const row of this.rowItemModels()) {
      const zoneId = row.zoneId;
      if (!zoneId) {
        continue;
      }
      const prev = statsByZoneId.get(zoneId) ?? { rowCount: 0, plantedCount: 0 };
      const rowPlanted = positionStatsByRow.get(row.id)?.planted ?? 0;
      statsByZoneId.set(zoneId, {
        rowCount: prev.rowCount + 1,
        plantedCount: prev.plantedCount + rowPlanted,
      });
    }

    return this.zoneCoordinator
      .allZones()
      .filter((z): z is ZoneDto & { id: string } => typeof z.id === 'string' && z.id.length > 0)
      .map((z) => {
        const stats = statsByZoneId.get(z.id);
        return {
          id: z.id,
          zoneName: z.zoneName ?? '',
          rowCount: stats?.rowCount ?? 0,
          plantedCount: stats?.plantedCount ?? 0,
        };
      });
  });

  public readonly hasActivePlantsInOrchard = computed<boolean>(() =>
    this.mapPositionItems().some((p) => p.hasPlant),
  );

  // Child Planting Rows Drill-Down List & Zone Plant Guard for Zone Panel
  public readonly selectedZoneRowListItems = computed<readonly ZoneRowListItem[]>(() => {
    const zoneId = this.zoneCoordinator.selectedZoneId();
    if (!zoneId) {
      return [];
    }
    const positionStatsByRow = new Map<string, { total: number; planted: number }>();
    const parentRowByPos = this.positionParentRowIndex();
    for (const pos of this.mapPositionItems()) {
      const rowId = parentRowByPos.get(pos.id);
      if (!rowId) {
        continue;
      }
      const prev = positionStatsByRow.get(rowId) ?? { total: 0, planted: 0 };
      positionStatsByRow.set(rowId, {
        total: prev.total + 1,
        planted: prev.planted + (pos.hasPlant ? 1 : 0),
      });
    }

    const byRowId = new Map<string, ZoneRowListItem>();
    const addRow = (id: string, rowName: string): void => {
      const stats = positionStatsByRow.get(id);
      byRowId.set(id, {
        id,
        rowName,
        positionCount: stats?.total ?? 0,
        plantedCount: stats?.planted ?? 0,
      });
    };

    for (const model of this.rowItemModels()) {
      if (model.zoneId === zoneId && model.id) {
        addRow(model.id, model.rowName);
      }
    }

    if (this.rowCoordinator.selectedZoneId() === zoneId && !this.rowCoordinator.rowsError()) {
      const deleted = this.deletedRowIds();
      for (const dto of this.rowCoordinator.rows()) {
        if (dto.id && !deleted.has(dto.id) && !byRowId.has(dto.id)) {
          addRow(dto.id, dto.rowName ?? '');
        }
      }
    }

    return Array.from(byRowId.values());
  });

  public readonly hasActivePlantsInSelectedZone = computed<boolean>(() =>
    this.selectedZoneRowListItems().some((r) => r.plantedCount > 0),
  );

  // Child Plant Positions Drill-Down List & Row Plant Guard for Row Panel
  public readonly selectedRowPositionListItems = computed<readonly RowPositionListItem[]>(() => {
    const rowId = this.rowCoordinator.selectedRowId();
    if (!rowId) {
      return [];
    }
    const parentRowByPos = this.positionParentRowIndex();
    const summaries = this.positionHoverSummaries();
    return this.mapPositionItems()
      .filter((pos) => parentRowByPos.get(pos.id) === rowId)
      .sort((a, b) => a.positionCode - b.positionCode || a.id.localeCompare(b.id))
      .map((pos) => ({
        id: pos.id,
        positionCode: pos.positionCode,
        hasPlant: pos.hasPlant,
        varietyName: summaries.get(pos.id)?.varietyName,
      }));
  });

  public readonly hasActivePlantsInSelectedRow = computed<boolean>(() =>
    this.selectedRowPositionListItems().some((p) => p.hasPlant),
  );

  public readonly isRowPositionsHintReady = computed<boolean>(
    () => this.isSummarySettledAuthoritative() && !this.rowCoordinator.isLoadingDetail(),
  );

  // Active Row Polygon / LineString coordinates & summary helpers for Positions mode
  public readonly positionZoneRows = computed<readonly PlantingRowDto[]>(() => {
    const targetZoneId =
      this.positionCoordinator.selectedZoneId() ?? this.rowCoordinator.selectedZoneId();
    if (!targetZoneId || this.rowCoordinator.selectedZoneId() !== targetZoneId) {
      return [];
    }
    const base = this.rowCoordinator.rows();
    const detail = this.rowCoordinator.selectedRowDetail();
    if (detail && detail.zoneId === targetZoneId && !base.some((r) => r.id === detail.id)) {
      return [...base, detail];
    }
    return base;
  });

  // Active preview markers projected during UC-036 Configure preview
  public readonly activePreviewPositionsForMap = computed(() => {
    if (this.activeTab() !== 'positions' || this.positionCoordinator.subView() !== 'configure') {
      return [];
    }
    return this.positionCoordinator.previewResponse()?.positions ?? [];
  });

  // Active coordinate-correction draft point for OpenLayers Modify / click-to-move
  public readonly activePositionCoordinateDraft = computed(() => {
    if (this.activeTab() !== 'positions') {
      return null;
    }
    return this.positionCoordinator.positionCoordinateDraft();
  });

  // Active row polyline coordinates used to snap plant position relocations along the row
  public readonly activePositionRowGeometry = computed<LineStringCoordinates | null>(() => {
    const rowId = this.positionCoordinator.selectedRowId();
    if (!rowId) {
      return null;
    }
    return this.rowItemModels().find((r) => r.id === rowId)?.coordinates ?? null;
  });

  // Optimistic concurrency rowVersion of the active planting row for bulk position clearing
  public readonly activePositionRowVersion = computed<string | null>(() => {
    const rowId = this.positionCoordinator.selectedRowId();
    if (!rowId) {
      return null;
    }
    const detail = this.rowCoordinator.selectedRowDetail();
    if (detail?.id === rowId && detail.rowVersion) {
      return detail.rowVersion;
    }
    const match = this.positionZoneRows().find((r) => r.id === rowId);
    if (match?.rowVersion) {
      return match.rowVersion;
    }
    const mapItem = this.rowItemModels().find((r) => r.id === rowId);
    return mapItem?.rowVersion ?? null;
  });

  // Whether the row mode's selected zone currently has zero rows (eligible for auto-layout / copy)
  public readonly isRowZoneEmpty = computed<boolean>(() => {
    const zid = this.rowCoordinator.selectedZoneId();
    if (!zid || this.rowCoordinator.isLoadingRows() || this.rowCoordinator.rowsError()) {
      return false;
    }
    if (this.rowItemModels().some((r) => r.zoneId === zid)) {
      return false;
    }
    return this.rowCoordinator.totalCount() === 0 && this.rowCoordinator.rows().length === 0;
  });

  // All live zones in the active orchard that currently have no planting rows on the map
  public readonly emptyLiveZones = computed<readonly ZoneDto[]>(() => {
    const rowZoneIds = new Set(this.rowItemModels().map((r) => r.zoneId));
    const selectedRowZoneId = this.rowCoordinator.selectedZoneId();
    if (
      selectedRowZoneId &&
      this.rowCoordinator.isContextValid() &&
      (this.rowCoordinator.totalCount() > 0 || this.rowCoordinator.rows().length > 0)
    ) {
      rowZoneIds.add(selectedRowZoneId);
    }
    return this.zoneCoordinator
      .allZones()
      .filter((z) => Boolean(z.id) && !rowZoneIds.has(z.id ?? ''));
  });

  // Resolved target ZoneDto when launching the Zone Auto-Layout / Copy dialog
  public readonly autoLayoutTargetZone = computed<ZoneDto | null>(() => {
    const id = this.autoLayoutTargetZoneId();
    if (!id) {
      return null;
    }
    return this.zoneCoordinator.allZones().find((z) => z.id === id) ?? null;
  });

  // Authoritative fit and data readiness indicator for MapEditor
  public readonly isMapDataReady = computed<boolean>(() => {
    if (!this.contextService.isReady() || !this.currentOrchardId()) {
      return false;
    }
    const tab = this.activeTab();
    if (tab === 'boundary') {
      return (
        this.boundaryCoordinator.isContextValid() &&
        !this.boundaryCoordinator.isLoading() &&
        !this.boundaryCoordinator.loadError()
      );
    }
    if (tab === 'zones') {
      return (
        !this.zoneCoordinator.isLoadingAllZones() &&
        this.zoneCoordinator.isAllZonesComplete() &&
        !this.zoneCoordinator.allZonesError()
      );
    }
    if (tab === 'rows') {
      return (
        !this.rowCoordinator.isLoadingRows() &&
        this.zoneCoordinator.isAllZonesComplete() &&
        !this.rowCoordinator.rowsError()
      );
    }
    if (tab === 'positions') {
      return (
        !this.positionCoordinator.isLoading() &&
        this.zoneCoordinator.isAllZonesComplete() &&
        !this.positionCoordinator.loadError()
      );
    }
    return false;
  });

  // Diagnostic RFC 9457 Trace ID for planting row mutations/errors (privacy facade: returns traceId only when context is valid)
  public readonly rowTraceId = computed<string | null>(() => {
    return this.rowCoordinator.isContextValid() ? this.rowService.traceId() : null;
  });

  // Active UNKNOWN_OUTCOME_LOCKED observation for planting rows
  public readonly rowUnknownObservation = computed<RowUnknownObservation | null>(() => {
    return this.rowCoordinator.unknownObservation();
  });

  // Active CONFLICT_409 observation for planting rows
  public readonly rowConflictObservation = computed<RowConflictObservation | null>(() => {
    return this.rowCoordinator.conflictObservation();
  });

  // Selected or draft row coordinates used for length display and read-only vertex inspection
  private readonly selectedOrDraftRowCoordinates = computed<LineStringCoordinates | null>(() => {
    if (this.activeTab() !== 'rows') {
      return null;
    }
    if (this.rowCoordinator.mode() === 'VIEW') {
      const detail = this.rowCoordinator.selectedRowDetail();
      if (
        detail?.rowLineGeometry?.type === 'LineString' &&
        isLineStringCoordinates(detail.rowLineGeometry.coordinates)
      ) {
        return detail.rowLineGeometry.coordinates.map((pt) => [pt[0], pt[1]]);
      }
      const selectedId = this.rowCoordinator.selectedRowId();
      if (selectedId) {
        const model = this.rowItemModels().find((r) => r.id === selectedId);
        if (model && isLineStringCoordinates(model.coordinates)) {
          return model.coordinates.map((pt) => [pt[0], pt[1]]);
        }
      }
      return null;
    }
    return this.rowCoordinator.draftCoords()?.map((pt) => [pt[0], pt[1]]) ?? null;
  });

  // Active draft row line coordinates (only non-null during CREATE/EDIT so VIEW mode renders orange Selected Row on pageRowsLayer)
  public readonly activeRowLineCoordinates = computed<LineStringCoordinates | null>(() => {
    if (this.activeTab() !== 'rows' || this.rowCoordinator.mode() === 'VIEW') {
      return null;
    }
    return this.rowCoordinator.draftCoords()?.map((pt) => [pt[0], pt[1]]) ?? null;
  });

  // Active row length in meters (uses live draft length during edit/create, or authoritative row geometry in VIEW)
  public readonly activeRowLengthMeters = computed<number>(() => {
    if (this.rowCoordinator.isEditing()) {
      return this.rowCoordinator.lengthMeters();
    }
    const coords = this.selectedOrDraftRowCoordinates();
    return coords && coords.length >= 2 ? calculateLineStringLengthMeters(coords) : 0;
  });

  // Active row canonical vertices (VIEW uses authoritative coordinates)
  public readonly activeRowCanonicalVertices = computed<readonly CanonicalVertex[]>(() => {
    if (this.activeTab() !== 'rows') {
      return [];
    }
    if (this.rowCoordinator.mode() === 'VIEW') {
      const coords = this.selectedOrDraftRowCoordinates();
      if (coords && coords.length > 0) {
        return coords.map((pt, idx) => ({
          id: `v-${idx}`,
          lon: pt[0],
          lat: pt[1],
        }));
      }
      return [];
    }
    return this.rowCoordinator.draftCanonical();
  });

  // Panel header translation key override during creation modes
  public readonly activePanelTitleKey = computed<string>(() => {
    const tab = this.activeTab();
    if (
      tab === 'boundary' &&
      !this.boundaryCoordinator.isConfigured() &&
      this.boundaryCoordinator.isEditing()
    ) {
      return 'Create Boundary';
    }
    if (tab === 'zones' && this.zoneCoordinator.mode() === 'CREATE') {
      return 'Create Zone';
    }
    if (tab === 'rows' && this.rowCoordinator.mode() === 'CREATE') {
      return 'Create Row';
    }
    if (tab === 'positions') {
      const subView = this.positionCoordinator.subView();
      if (subView === 'configure') {
        return 'Configure Positions';
      }
      if (subView === 'register') {
        return 'Register Plants';
      }
      if (subView === 'correctCoordinates') {
        return 'Relocate Position';
      }
      if (subView === 'history') {
        return 'Plant Position Details';
      }
    }
    return '';
  });

  // Row Service signals for error facade masked synchronously by ownership facts
  public readonly rowFieldErrors = computed<Record<string, string[]>>(() => {
    if (
      this.isDestroyed ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      !this.contextService.isReady() ||
      this.contextService.isLoading() ||
      this.contextService.isError() ||
      !this.contextService.orchardId() ||
      !this.zoneCoordinator.isAllZonesComplete() ||
      !this.rowCoordinator.isContextValid()
    ) {
      return {};
    }
    return this.rowService.fieldErrors();
  });

  public readonly rowSaveError = computed<string | null>(() => {
    if (
      this.isDestroyed ||
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner' ||
      !this.contextService.isReady() ||
      this.contextService.isLoading() ||
      this.contextService.isError() ||
      !this.contextService.orchardId() ||
      !this.zoneCoordinator.isAllZonesComplete() ||
      !this.rowCoordinator.isContextValid()
    ) {
      return null;
    }
    return this.rowService.saveError();
  });

  // Whether current mode is editing
  public readonly isCurrentModeEditing = computed<boolean>(() => {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      return this.boundaryCoordinator.isEditing();
    }
    if (tab === 'zones') {
      return this.zoneCoordinator.isEditing();
    }
    if (tab === 'rows') {
      return this.rowCoordinator.isEditing();
    }
    if (tab === 'positions') {
      return this.positionCoordinator.subView() === 'correctCoordinates';
    }
    return false;
  });

  // In-Flight Saving Computed Signals
  public readonly isBoundarySaving = computed<boolean>(() => {
    return this.boundaryCoordinator.saveState() === 'SAVING_LOCKED';
  });

  public readonly isZoneSaving = computed<boolean>(() => {
    return this.zoneCoordinator.saveState() === 'SAVING_LOCKED';
  });

  public readonly isRowSaving = computed<boolean>(() => {
    return this.rowCoordinator.saveState() === 'SAVING_LOCKED';
  });

  public readonly isZoneDeleting = computed<boolean>(() => {
    return (
      this.zoneCoordinator.isOperationPending() &&
      this.zoneCoordinator.saveState() === 'SAVING_LOCKED'
    );
  });

  public readonly isRowDeleting = computed<boolean>(() => {
    return (
      this.rowCoordinator.isOperationPending() &&
      this.rowCoordinator.activeOperationKind() === 'MUTATION_DELETE'
    );
  });

  // Boundary Metrics and Validation
  public readonly boundaryValidation = computed<GeometryValidationResult>(() => {
    return validatePolygonCoordinates(this.boundaryCoordinator.displayCoordinates());
  });

  public readonly boundaryVertexCount = computed<number>(() => {
    const coords = this.boundaryCoordinator.displayCoordinates();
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

  public readonly boundaryHoleCount = computed<number>(() => {
    const coords = this.boundaryCoordinator.displayCoordinates();
    return coords && coords.length > 1 ? coords.length - 1 : 0;
  });

  // Zone Metrics and Validation
  public readonly zoneValidation = computed<GeometryValidationResult>(() => {
    return validatePolygonCoordinates(this.zoneCoordinator.displayCoordinates());
  });

  public readonly zoneVertexCount = computed<number>(() => {
    const coords = this.zoneCoordinator.displayCoordinates();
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

  public readonly zoneHoleCount = computed<number>(() => {
    const coords = this.zoneCoordinator.displayCoordinates();
    return coords && coords.length > 1 ? coords.length - 1 : 0;
  });

  /**
   * Evaluates whether the workspace is currently locked for action admission.
   *
   * @returns {boolean} True if actions in presenters should render disabled; false otherwise.
   */
  public readonly isActionAdmissionLocked = computed<boolean>(() => {
    return !this.isWorkspaceSafeForAction();
  });

  /**
   * PassThrough configuration for the mode dock SelectButton to project accessibility attributes
   * and minimum touch target size (>= 49px AC-W07) onto child toggle buttons.
   */
  public readonly modeDockPt = computed(() => {
    const isLocked = !this.zoneCoordinator.isAllZonesComplete();
    return {
      pcToggleButton: {
        root: {
          'aria-disabled': isLocked ? 'true' : 'false',
          tabindex: isLocked ? -1 : 0,
          class: 'min-h-[49px] min-w-[49px] flex items-center justify-center px-4',
        },
      },
    };
  });

  public async ngOnInit(): Promise<void> {
    // Read route query params for initial mode
    const modeParam = this.route.snapshot.queryParamMap.get('mode');
    if (isWorkspaceTabMode(modeParam)) {
      this.activeTab.set(modeParam);
      this.routeQueryMode.set(modeParam);
      if (modeParam === 'positions') {
        this.isPanelOpen.set(true);
      }
    }

    const panelParam = this.route.snapshot.queryParamMap.get('panel');
    if (panelParam === 'summary' || panelParam === 'search') {
      this.openSpatialExplorer(panelParam);
    }

    // Register transition gate callbacks on the parent/route provided transition gate
    this.gateToken = this.transitionGate.registerTransitionCallbacks({
      hasUnsavedChanges: () => this.hasUnsavedChanges(),
      canTransition: (targetOrRequest, navId) => this.canTransition(targetOrRequest, navId),
    });

    // Initialize orchard data through cold bootstrap
    await this.initializeContextAndBootstrap();
  }

  public ngOnDestroy(): void {
    this.isDestroyed = true;
    if (this.gateToken) {
      this.transitionGate.unregisterTransitionCallbacks(this.gateToken);
      this.gateToken = null;
    }
    this.settleActiveIntent(this.activeTransitionToken, false);
    this.activeTransitionToken = null;
    this.activeDiscardToken = null;
    this.activeNavigationId = null;
    this.activeNavigation = null;
    this.activeNavigationContext = null;
    this.lastAutoExpandedOrchardId = null;
  }

  /**
   * Initializes the orchard context via single-flight bootstrap and orchestrates
   * coordinator data loading with owner stamp verification.
   *
   * @returns {Promise<void>}
   */
  public async initializeContextAndBootstrap(): Promise<void> {
    this.bootstrapRevision.update((r) => r + 1);
    const gen = this.bootstrapRevision();
    const epoch = this.authService.sessionEpoch();
    const role = this.authService.currentRole();
    const state = this.authService.sessionState();

    if (role !== 'OrchardOwner' || state !== 'authenticated') {
      return;
    }

    const contextData = await this.contextService.ensureInitialized();

    if (
      this.isDestroyed ||
      gen !== this.bootstrapRevision() ||
      this.authService.sessionEpoch() !== epoch ||
      this.authService.currentRole() !== role ||
      this.authService.sessionState() !== 'authenticated'
    ) {
      return;
    }

    if (contextData?.orchardId) {
      await this.bootstrapOrchard(contextData.orchardId, gen, epoch, role);
    }
  }

  /**
   * Initializes boundary, zones, and rows coordinators for the given orchard with owner validation.
   * Pre-checks current orchard against target orchard before invoking coordinator setContext.
   *
   * @param {string} orchardId - The orchard UUID.
   * @param {number} gen - The bootstrap generation token.
   * @param {number} epoch - The active session epoch.
   * @param {string | null} role - The active user role.
   * @returns {Promise<void>}
   */
  public async bootstrapOrchard(
    orchardId: string,
    gen = this.bootstrapRevision(),
    epoch = this.authService.sessionEpoch(),
    role = this.authService.currentRole(),
  ): Promise<void> {
    if (
      this.isDestroyed ||
      this.authService.sessionEpoch() !== epoch ||
      this.authService.currentRole() !== role ||
      this.authService.sessionState() !== 'authenticated' ||
      this.contextService.orchardId() !== orchardId
    ) {
      return;
    }

    const baseSummaryPromise = this.hasProgressiveSummaryCapability()
      ? this.refreshOrchardMapBaseSummarySafely()
      : this.refreshOrchardMapSummarySafely();
    await this.boundaryCoordinator.setContext(orchardId);

    if (
      this.isDestroyed ||
      gen !== this.bootstrapRevision() ||
      this.authService.sessionEpoch() !== epoch ||
      this.authService.currentRole() !== role ||
      this.authService.sessionState() !== 'authenticated' ||
      this.contextService.orchardId() !== orchardId
    ) {
      return;
    }

    const isBoundaryLoadSettledAndEmpty =
      this.contextService.isReady() &&
      !this.boundaryCoordinator.isLoading() &&
      !this.boundaryCoordinator.loadError() &&
      !this.boundaryCoordinator.isConfigured();

    if (this.lastAutoExpandedOrchardId !== orchardId && isBoundaryLoadSettledAndEmpty) {
      this.lastAutoExpandedOrchardId = orchardId;
      this.isPanelOpen.set(true);
    }

    await this.zoneCoordinator.setContext(orchardId);
    await baseSummaryPromise;

    if (
      this.isDestroyed ||
      gen !== this.bootstrapRevision() ||
      this.authService.sessionEpoch() !== epoch ||
      this.authService.currentRole() !== role ||
      this.authService.sessionState() !== 'authenticated' ||
      this.contextService.orchardId() !== orchardId
    ) {
      return;
    }

    const pendingDeepLink = this.deepLinkService.consumeIntent();
    if (pendingDeepLink) {
      await this.applyPositionsDeepLinkIntent(orchardId, pendingDeepLink, gen, epoch, role);
      if (this.shouldTriggerPositionsSummaryRefresh(orchardId, gen, epoch, role)) {
        void this.refreshOrchardMapPositionsSafely();
      }
      return;
    }

    const activeSelectedZoneId = this.zoneCoordinator.selectedZoneId();
    if (this.zoneCoordinator.isAllZonesComplete() && activeSelectedZoneId) {
      if (this.zoneCoordinator.allZones().some((z) => z.id === activeSelectedZoneId)) {
        await this.rowCoordinator.setContext(orchardId, activeSelectedZoneId);
      }
    }

    if (this.shouldTriggerPositionsSummaryRefresh(orchardId, gen, epoch, role)) {
      void this.refreshOrchardMapPositionsSafely();
    }
  }

  /**
   * Retries context bootstrap when in ERROR state.
   *
   * @returns {Promise<void>}
   */
  public async onRetryContext(): Promise<void> {
    this.contextService.reset();
    await this.initializeContextAndBootstrap();
  }

  /**
   * Monotonically increments the transition revision counter to invalidate stale dialogs.
   */
  private incrementRevision(): void {
    this.monotonicTransitionRevision++;
  }

  /**
   * Evaluates whether coordinator locks, saving states, or pending operations
   * are active across boundary, zone, and row coordinators.
   *
   * @returns {boolean} True if all coordinators are free of save locks and pending operations; false otherwise.
   */
  private areCoordinatorsFreeOfLocks(): boolean {
    if (
      this.boundaryCoordinator.isLoading() ||
      this.boundaryCoordinator.isSaveLocked() ||
      this.boundaryCoordinator.saveState() === 'SAVING_LOCKED'
    ) {
      return false;
    }
    if (
      this.zoneCoordinator.isLoadingAllZones() ||
      this.zoneCoordinator.detailLoading() ||
      this.zoneCoordinator.isOperationPending() ||
      this.zoneCoordinator.isSaveLocked() ||
      this.zoneCoordinator.saveState() === 'SAVING_LOCKED'
    ) {
      return false;
    }
    if (
      this.rowCoordinator.isLoadingRows() ||
      this.rowCoordinator.isOperationPending() ||
      this.rowCoordinator.isSaveLocked() ||
      this.rowCoordinator.saveState() === 'SAVING_LOCKED' ||
      this.rowCoordinator.saveState() === 'UNKNOWN_OUTCOME_LOCKED' ||
      this.rowCoordinator.saveState() === 'CONFLICT_409'
    ) {
      return false;
    }
    if (this.positionCoordinator.isSaving() || this.positionCoordinator.isPreviewLoading()) {
      return false;
    }
    if (
      this.isBulkDeletingZones() ||
      this.isBulkDeletingZoneRows() ||
      this.isBulkClearingRowPositions()
    ) {
      return false;
    }
    return true;
  }

  /**
   * Evaluates baseline coordinator locks, modal dialog states, active tokens,
   * authentication, and component lifetime.
   * Shared by action admission and external exit safety checks.
   *
   * @param {boolean} [checkActiveToken=true] - Whether to require no active transition token.
   * @returns {boolean} True if baseline locks, dialogs, and lifetime invariants are safe; false otherwise.
   */
  private areCoordinatorsAndModalsSafe(checkActiveToken = true): boolean {
    if (this.isDestroyed) {
      return false;
    }
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      return false;
    }
    if (
      checkActiveToken &&
      (this.activeTransitionToken !== null || this.pendingTargetIntent !== null)
    ) {
      return false;
    }
    if (
      this.isDiscardDialogOpen() ||
      this.isDeleteRowDialogOpen() ||
      this.isDeleteAllZonesDialogOpen() ||
      this.isDeleteAllZoneRowsDialogOpen() ||
      this.isClearRowPositionsDialogOpen()
    ) {
      return false;
    }
    return this.areCoordinatorsFreeOfLocks();
  }

  /**
   * Admission safety and ownership predicate governing new transitions, navigation,
   * and new-edit actions.
   *
   * Verifies true lifetime, authentication, role, orchard readiness, complete zone collections,
   * no open dialogs, and absence of loading/saving/operation/conflict locks across all coordinators.
   *
   * @param {boolean} [checkActiveToken=true] - Whether to require no active transition token.
   * @returns {boolean} True if workspace is safe for action admission; false otherwise.
   */
  public isWorkspaceSafeForAdmission(checkActiveToken = true): boolean {
    if (!this.areCoordinatorsAndModalsSafe(checkActiveToken)) {
      return false;
    }
    if (
      !this.contextService.isReady() ||
      this.contextService.isLoading() ||
      this.contextService.isError() ||
      !this.contextService.orchardId()
    ) {
      return false;
    }
    if (!this.zoneCoordinator.isAllZonesComplete()) {
      return false;
    }
    return true;
  }

  /**
   * External exit safety predicate governing route deactivation away from the workspace.
   * Enforces component lifetime, authentication/role, coordinator save/operation/conflict locks,
   * modal dialogs, and active token reservations, while allowing clean exit when context bootstrap
   * resolved to NO_ORCHARD or READY without requiring intra-workspace action admission prerequisites
   * (such as active orchardId or complete zone collection).
   *
   * @param {boolean} [checkActiveToken=true] - Whether to require no active transition token.
   * @returns {boolean} True if safe to exit the workspace route; false otherwise.
   */
  public isWorkspaceSafeForExit(checkActiveToken = true): boolean {
    if (!this.areCoordinatorsAndModalsSafe(checkActiveToken)) {
      return false;
    }
    if (this.contextService.isLoading()) {
      return false;
    }
    if (this.contextService.isNoOrchard()) {
      return true;
    }
    if (!this.contextService.isReady()) {
      return false;
    }
    if (!this.zoneCoordinator.isAllZonesComplete()) {
      return false;
    }
    return true;
  }

  /**
   * Continuation safety predicate for an in-flight registered intent.
   * Explicitly allows the modal dialog opened by the registered intent while enforcing
   * that the active transition token matches the captured intent and lifetime facts remain valid.
   *
   * @param {symbol | null} token - The registered transition token.
   * @param {boolean} [allowDiscardDialog=false] - Whether discard dialog is permitted.
   * @returns {boolean} True if the captured intent can safely continue; false otherwise.
   */
  public isWorkspaceSafeForIntentContinuation(
    token: symbol | null,
    allowDiscardDialog = false,
  ): boolean {
    if (this.isDestroyed) {
      return false;
    }
    if (
      this.authService.sessionState() !== 'authenticated' ||
      this.authService.currentRole() !== 'OrchardOwner'
    ) {
      return false;
    }
    if (
      !this.contextService.isReady() ||
      this.contextService.isLoading() ||
      this.contextService.isError() ||
      !this.contextService.orchardId()
    ) {
      return false;
    }
    if (!this.zoneCoordinator.isAllZonesComplete()) {
      return false;
    }
    if (this.isDeleteRowDialogOpen()) {
      return false;
    }
    if (!allowDiscardDialog && this.isDiscardDialogOpen()) {
      return false;
    }
    if (token !== null && this.activeTransitionToken !== token) {
      return false;
    }
    if (!this.areCoordinatorsFreeOfLocks()) {
      return false;
    }
    return true;
  }

  /**
   * Backward-compatible alias for isWorkspaceSafeForAdmission.
   *
   * @param {boolean} [checkActiveToken=true] - Whether to require no active transition token.
   * @returns {boolean} True if workspace is safe for action admission; false otherwise.
   */
  public isWorkspaceSafeForAction(checkActiveToken = true): boolean {
    return this.isWorkspaceSafeForAdmission(checkActiveToken);
  }

  /**
   * Checks whether any coordinator has unsaved modifications or locked intents.
   *
   * @returns {boolean} True if boundary, zone, or row coordinator has an unsaved dirty draft.
   */
  public hasUnsavedChanges(): boolean {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      return this.boundaryCoordinator.isDirty() || this.boundaryCoordinator.isEditing();
    }
    if (tab === 'zones') {
      return this.zoneCoordinator.isDirty() || this.zoneCoordinator.isEditing();
    }
    if (tab === 'rows') {
      return (
        this.rowCoordinator.isEditing() ||
        this.rowCoordinator.isDirty() ||
        this.rowCoordinator.isSaveLocked() ||
        this.rowCoordinator.isOperationPending()
      );
    }
    if (tab === 'positions') {
      return this.positionCoordinator.isDirty() || this.positionCoordinator.isSaving();
    }
    return false;
  }

  /**
   * Evaluates strictly whether the active side-panel currently contains user-modified unsaved input (`A2`).
   * Unlike `hasUnsavedChanges()`, pristine CREATE/EDIT forms return `false` so Cancel closes immediately.
   *
   * @returns {boolean} True when the active coordinator reports uncommitted user modifications.
   */
  public isCurrentPanelDirty(): boolean {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      return this.boundaryCoordinator.isDirty();
    }
    if (tab === 'zones') {
      return this.zoneCoordinator.isDirty();
    }
    if (tab === 'rows') {
      return this.rowCoordinator.isDirty();
    }
    if (tab === 'positions') {
      return this.positionCoordinator.isDirty();
    }
    return false;
  }

  /**
   * Cancels editing on the active coordinator and verifies that editing was accepted.
   *
   * @returns {boolean} True if cancel was accepted and coordinator is no longer editing; false otherwise.
   */
  private cancelCurrentDraft(): boolean {
    const tab = this.activeTab();
    if (tab === 'boundary') {
      if (this.boundaryCoordinator.isEditing()) {
        this.boundaryCoordinator.cancelEditing();
        if (this.boundaryCoordinator.isEditing()) {
          return false;
        }
      }
    } else if (tab === 'zones') {
      if (this.zoneCoordinator.isEditing()) {
        this.zoneCoordinator.cancelEditing();
        if (this.zoneCoordinator.isEditing()) {
          return false;
        }
      }
    } else if (tab === 'rows') {
      if (this.rowCoordinator.isEditing()) {
        const accepted = this.rowCoordinator.cancelEditing();
        if (!accepted || this.rowCoordinator.isEditing()) {
          return false;
        }
      }
    } else if (tab === 'positions') {
      return this.positionCoordinator.cancelActiveWorkflow();
    }
    return true;
  }

  /**
   * Transition gate callback resolving whether external navigation can proceed.
   * If targetMode matches activeTab (same-mode normalization), evaluates non-destructive full safety.
   * Rejects navigation when workspace is unsafe, dialog is already open, or token is held.
   * Guarantees resolver exclusivity: consecutive calls while dialog is open are immediately rejected
   * without overwriting the pending resolver of the original registered intent.
   *
   * @param {string | WorkspaceTransitionRequest} [targetOrRequest] - Optional target mode or request object.
   * @param {number} [navigationId] - Optional navigation identifier.
   * @returns {Promise<boolean>} Promise resolving to true if safe to navigate; false otherwise.
   */
  public async canTransition(
    targetOrRequest?: string | WorkspaceTransitionRequest,
    navigationId?: number,
  ): Promise<boolean> {
    const targetMode =
      typeof targetOrRequest === 'string' ? targetOrRequest : targetOrRequest?.targetMode;
    const currentNav =
      (typeof targetOrRequest === 'object' ? targetOrRequest?.navigation : undefined) ??
      this.router.getCurrentNavigation();
    const navId =
      typeof targetOrRequest === 'object' && targetOrRequest?.navigationId !== undefined
        ? targetOrRequest.navigationId
        : (navigationId ?? currentNav?.id);
    const navHandle = currentNav ?? null;

    const extrasInfo = currentNav?.extras?.info;
    const info = isRecord(extrasInfo) ? extrasInfo : null;
    const markerToken =
      typeof info?.['targetIntentToken'] === 'symbol' ? info['targetIntentToken'] : null;
    const markerMode = isWorkspaceTabMode(info?.['targetMode']) ? info['targetMode'] : null;
    const isPendingMatch =
      markerToken !== null &&
      this.pendingTargetIntent !== null &&
      this.pendingTargetIntent.token === markerToken &&
      this.pendingTargetIntent.targetMode === markerMode;

    if (targetMode && targetMode === this.activeTab()) {
      if (isPendingMatch) {
        if (!this.isWorkspaceSafeForAdmission(false)) {
          return false;
        }
        return true;
      }
      if (
        this.activeTransitionToken !== null ||
        this.pendingTargetIntent !== null ||
        this.isDiscardDialogOpen() ||
        !this.isWorkspaceSafeForAdmission(true)
      ) {
        return false;
      }
      return true;
    }

    const isExternalExit = targetMode === undefined;

    if (isPendingMatch) {
      if (this.isDiscardDialogOpen()) {
        return false;
      }
      const isSafe = isExternalExit
        ? this.isWorkspaceSafeForExit(false)
        : this.isWorkspaceSafeForAdmission(false);
      if (!isSafe) {
        return false;
      }
    } else {
      if (
        this.activeTransitionToken !== null ||
        this.pendingTargetIntent !== null ||
        this.isDiscardDialogOpen()
      ) {
        return false;
      }
      const isSafe = isExternalExit
        ? this.isWorkspaceSafeForExit(true)
        : this.isWorkspaceSafeForAdmission(true);
      if (!isSafe) {
        return false;
      }
    }

    if (!this.hasUnsavedChanges()) {
      if (!this.cancelCurrentDraft()) {
        return false;
      }
      // Clean fast-path holds reservation token until NavigationEnd or Cancel/Error
      const token = isPendingMatch ? markerToken : Symbol('CleanTransitionToken');
      this.activeTransitionToken = token;
      this.activeNavigationId = navId ?? null;
      this.activeNavigation = navHandle;
      this.activeNavigationContext = {
        orchardId: this.contextService.orchardId(),
        sessionEpoch: this.authService.sessionEpoch(),
        role: this.authService.currentRole(),
        state: this.authService.sessionState(),
      };
      return true;
    }

    const token = isPendingMatch ? markerToken : Symbol('WorkspaceTransitionToken');
    this.activeTransitionToken = token;
    this.activeDiscardToken = token;
    this.activeNavigationId = navId ?? null;
    this.activeNavigation = navHandle;
    this.activeNavigationContext = {
      orchardId: this.contextService.orchardId(),
      sessionEpoch: this.authService.sessionEpoch(),
      role: this.authService.currentRole(),
      state: this.authService.sessionState(),
    };
    this.capturedContext = {
      revision: ++this.monotonicTransitionRevision,
      sessionEpoch: this.authService.sessionEpoch(),
      orchardId: this.contextService.orchardId(),
      role: this.authService.currentRole(),
      tab: this.activeTab(),
      selectedZoneId: this.rowCoordinator.selectedZoneId(),
      selectedRowId: this.rowCoordinator.selectedRowId(),
    };
    this.isDiscardDialogOpen.set(true);

    return new Promise<boolean>((resolve) => {
      this.pendingTransitionResolve = resolve;
    });
  }

  /**
   * Request transition with safety guard protecting against unsaved drafts.
   * Holds a transition token across clean async targets to prevent concurrent executions.
   *
   * @param {() => void | Promise<void>} targetAction - Action to execute if transition is approved.
   * @param {() => void} [onReject] - Optional callback when transition is rejected.
   * @param {() => void} [onOpenDialog] - Optional callback executed when dialog is opened for registering intent.
   * @param {symbol} [existingToken] - Optional pending intent token to resume.
   * @param {() => boolean} [draftCanceller] - Optional scoped draft canceller overriding full tab cancellation.
   * @returns {boolean} True if transition was executed synchronously; false if pending dialog or blocked.
   */
  public requestTransitionWithSafety(
    targetAction: () => void | Promise<void>,
    onReject?: () => void,
    onOpenDialog?: () => void,
    existingToken?: symbol,
    draftCanceller?: () => boolean,
  ): boolean {
    const isPendingMatch =
      existingToken !== undefined &&
      this.pendingTargetIntent !== null &&
      this.pendingTargetIntent.token === existingToken;

    if (isPendingMatch) {
      if (
        (this.activeTransitionToken !== null && this.activeTransitionToken !== existingToken) ||
        this.isDiscardDialogOpen()
      ) {
        onReject?.();
        return false;
      }
      if (!this.isWorkspaceSafeForAdmission(false)) {
        onReject?.();
        return false;
      }
    } else {
      if (
        this.activeTransitionToken !== null ||
        this.pendingTargetIntent !== null ||
        this.isDiscardDialogOpen()
      ) {
        onReject?.();
        return false;
      }
      if (!this.isWorkspaceSafeForAdmission(true)) {
        onReject?.();
        return false;
      }
    }

    // Clean Fast-Path: if no unsaved changes, execute immediately holding token
    if (!this.hasUnsavedChanges()) {
      const cancelAccepted = draftCanceller ? draftCanceller() : this.cancelCurrentDraft();
      if (!cancelAccepted) {
        onReject?.();
        return false;
      }
      const token = existingToken ?? Symbol('CleanTransitionToken');
      this.activeTransitionToken = token;
      this.activeNavigationId = null;
      this.activeNavigation = null;
      this.activeNavigationContext = null;
      void (async () => {
        try {
          if (!this.isWorkspaceSafeForIntentContinuation(token, false)) {
            return;
          }
          await targetAction();
        } catch {
          // Prevent unhandled promise rejection
        } finally {
          if (this.activeTransitionToken === token) {
            this.activeTransitionToken = null;
            this.pendingTargetIntent = null;
            this.activeNavigationId = null;
            this.activeNavigation = null;
            this.activeNavigationContext = null;
          }
        }
      })();
      return true;
    }

    // Dirty Draft: open discard confirmation modal dialog
    const token = existingToken ?? Symbol('WorkspaceTransitionToken');
    this.activeTransitionToken = token;
    this.activeDiscardToken = token;
    this.activeNavigationId = null;
    this.activeNavigation = null;
    this.activeNavigationContext = null;
    this.capturedContext = {
      revision: ++this.monotonicTransitionRevision,
      sessionEpoch: this.authService.sessionEpoch(),
      orchardId: this.contextService.orchardId(),
      role: this.authService.currentRole(),
      tab: this.activeTab(),
      selectedZoneId: this.rowCoordinator.selectedZoneId(),
      selectedRowId: this.rowCoordinator.selectedRowId(),
    };
    this.pendingTransitionAction = targetAction;
    this.pendingDiscardDraftCanceller = draftCanceller ?? null;
    onOpenDialog?.();
    this.isDiscardDialogOpen.set(true);
    return false;
  }

  /**
   * Deterministically settles any active in-flight intent, closing the modal,
   * releasing the pending action and captured context, settling the resolver with outcome,
   * and releasing activeTransitionToken if it strictly matches token.
   *
   * @param {symbol | null} token - The active transition/discard token.
   * @param {boolean} outcome - The resolution outcome (true = proceed, false = cancel/unsafe).
   */
  private settleActiveIntent(token: symbol | null, outcome: boolean): void {
    if (!token || this.activeTransitionToken !== token) {
      return;
    }

    if (this.activeNavigation !== null) {
      try {
        this.activeNavigation.abort();
      } catch {
        // no-op if navigation already completed or not abortable
      }
      this.activeNavigation = null;
    }
    this.activeNavigationContext = null;

    if (this.activeDiscardToken === token) {
      this.activeDiscardToken = null;
      this.isDiscardDialogOpen.set(false);
    }

    const resolve = this.pendingTransitionResolve;
    this.pendingTransitionAction = null;
    this.pendingDiscardDraftCanceller = null;
    this.pendingTransitionResolve = null;
    this.capturedContext = null;
    this.pendingTargetIntent = null;
    this.activeTransitionToken = null;
    this.activeNavigationId = null;

    resolve?.(outcome);
  }

  /**
   * Confirms discard of dirty changes and executes the pending transition action
   * only after verifying that synchronous context identity has not drifted and safety predicate holds.
   *
   * @returns {Promise<void>}
   */
  public async onConfirmDiscard(): Promise<void> {
    const token = this.activeTransitionToken;
    const discardToken = this.activeDiscardToken;
    const ctx = this.capturedContext;

    if (!discardToken || !token || token !== discardToken || !ctx) {
      return;
    }

    if (
      ctx.revision !== this.monotonicTransitionRevision ||
      ctx.sessionEpoch !== this.authService.sessionEpoch() ||
      ctx.orchardId !== this.contextService.orchardId() ||
      ctx.role !== this.authService.currentRole() ||
      ctx.tab !== this.activeTab() ||
      ctx.selectedZoneId !== this.rowCoordinator.selectedZoneId() ||
      ctx.selectedRowId !== this.rowCoordinator.selectedRowId() ||
      !this.isWorkspaceSafeForIntentContinuation(token, true)
    ) {
      this.settleActiveIntent(token, false);
      return;
    }

    // Recheck navigation ownership before cancelling draft
    const currentNav = this.router.getCurrentNavigation();
    if (
      this.activeNavigationId !== null &&
      currentNav &&
      currentNav.id !== this.activeNavigationId
    ) {
      this.settleActiveIntent(token, false);
      return;
    }

    const draftCanceller = this.pendingDiscardDraftCanceller;
    const cancelAccepted = draftCanceller ? draftCanceller() : this.cancelCurrentDraft();
    if (!cancelAccepted || this.hasUnsavedChanges()) {
      this.settleActiveIntent(token, false);
      return;
    }

    // Modal is resolved, but we check safety before proceeding with continuation
    this.activeDiscardToken = null;
    this.isDiscardDialogOpen.set(false);

    if (!this.isWorkspaceSafeForIntentContinuation(token, false)) {
      this.settleActiveIntent(token, false);
      return;
    }

    const action = this.pendingTransitionAction;
    const resolve = this.pendingTransitionResolve;

    this.pendingTransitionAction = null;
    this.pendingDiscardDraftCanceller = null;
    this.pendingTransitionResolve = null;
    this.capturedContext = null;

    try {
      if (action) {
        await action();
      }
      resolve?.(true);
    } catch {
      resolve?.(false);
      if (this.activeTransitionToken === token) {
        this.activeTransitionToken = null;
        this.activeNavigationId = null;
        this.activeNavigation = null;
        this.activeNavigationContext = null;
      }
      return;
    }

    // Retain activeTransitionToken across routing navigation until NavigationEnd/Cancel/Error
    if (!resolve) {
      if (this.activeTransitionToken === token) {
        this.activeTransitionToken = null;
        this.activeNavigationId = null;
        this.activeNavigation = null;
        this.activeNavigationContext = null;
      }
    }
  }

  /**
   * Cancels the discard request, preserving the active draft and closing the modal.
   * Settles any pending navigation promise as false.
   */
  public onCancelDiscard(): void {
    const discardToken = this.activeDiscardToken;
    if (!discardToken || discardToken !== this.activeTransitionToken) {
      return;
    }
    this.settleActiveIntent(discardToken, false);
  }

  /**
   * Applies the committed tab mode upon successful navigation without triggering
   * redundant bootstrap re-fetch, view fit, or mutating activeContextEpoch.
   *
   * @param {WorkspaceTabMode} targetMode - The canonical mode to apply.
   */
  public applyCommittedMode(targetMode: WorkspaceTabMode): void {
    if (this.activeTab() === targetMode) {
      return;
    }
    this.incrementRevision();
    this.latestMapValidation.set(null);
    this.localBoundaryMapMode.set(null);
    this.localZoneMapMode.set(null);
    this.localRowMapMode.set(null);
    if (targetMode !== 'zones') {
      this.allowEmptyZoneCreateMode.set(false);
    }
    if (targetMode !== 'rows') {
      this.allowEmptyRowCreateMode.set(false);
    }
    const shouldExpandEmptyBoundary =
      targetMode === 'boundary' &&
      this.contextService.isReady() &&
      this.isBoundarySettledCleanly() &&
      !this.hasBoundaryData();
    this.isPanelOpen.set(shouldExpandEmptyBoundary || targetMode === 'positions');
    this.activeTab.set(targetMode);

    if (targetMode === 'positions') {
      const orchardId = this.contextService.orchardId();
      if (orchardId && this.contextService.isReady()) {
        const pendingDeepLink = this.deepLinkService.consumeIntent();
        if (pendingDeepLink) {
          void this.applyPositionsDeepLinkIntent(
            orchardId,
            pendingDeepLink,
            this.bootstrapRevision(),
            this.authService.sessionEpoch(),
            this.authService.currentRole(),
          );
          return;
        }
        const zId =
          this.positionCoordinator.selectedZoneId() ?? this.rowCoordinator.selectedZoneId();
        const rId = this.positionCoordinator.selectedRowId() ?? this.rowCoordinator.selectedRowId();
        if (
          zId &&
          rId &&
          (this.positionCoordinator.selectedZoneId() !== zId ||
            this.positionCoordinator.selectedRowId() !== rId)
        ) {
          void this.positionCoordinator.setContext(orchardId, zId, rId);
        }
      }
    }
  }

  /**
   * Handles user mode dock selection (Boundary | Zones | Rows) by requesting router navigation.
   * Mode apply happens only upon successful committed NavigationEnd.
   *
   * @param {WorkspaceTabMode} newTab - The target tab mode.
   */
  public onTabChangeRequest(newTab: WorkspaceTabMode): void {
    if (newTab === this.activeTab()) {
      return;
    }
    void this.router.navigate([ROUTE_LINKS.orchardMap.router], {
      queryParams: { mode: newTab },
    });
  }

  // --- Map Editor Event Forwarders ---

  /**
   * Synchronizes mode changes from map-editor component (model mode) to local mode signals.
   *
   * @param {MapInteractionMode} newMode - New interaction mode.
   */
  public onMapModeChange(newMode: MapInteractionMode): void {
    this.incrementRevision();
    this.latestMapValidation.set(null);
    const tab = this.activeTab();
    if (tab === 'boundary') {
      this.localBoundaryMapMode.set(newMode);
    } else if (tab === 'zones') {
      this.localZoneMapMode.set(newMode);
    }
  }

  /**
   * Forwards polygon coordinate changes from the map to active coordinator.
   *
   * @param {PolygonCoordinates} coords - The new polygon coordinates.
   */
  public onMapCoordinatesChange(coords: PolygonCoordinates): void {
    this.incrementRevision();
    const tab = this.activeTab();
    if (tab === 'boundary') {
      this.boundaryCoordinator.updateCoordinates(coords);
    } else if (tab === 'zones') {
      this.zoneCoordinator.updateCoordinates(coords);
    }
  }

  /**
   * Forwards map validation changes.
   *
   * @param {GeometryValidationResult} result - Geometry validation result.
   */
  public onMapValidationChange(result: GeometryValidationResult): void {
    this.latestMapValidation.set(result);
  }

  /**
   * Executes authoritative business action associated with an intent upon route commitment.
   *
   * @param {PendingTargetIntent} intent - The target intent to execute.
   * @returns {Promise<void>}
   */
  /**
   * Helper verifying that the intent's context stamp and active transition token
   * strictly match the workspace's authoritative session epoch, orchard, role, and safety.
   *
   * @param {PendingTargetIntent} intent - The intent to check.
   * @returns {boolean} True if intent owner is valid.
   */
  private isIntentOwnerValid(intent: PendingTargetIntent): boolean {
    if (this.isDestroyed) {
      return false;
    }
    if (this.activeTransitionToken !== intent.token) {
      return false;
    }
    if (!this.isWorkspaceSafeForIntentContinuation(intent.token, false)) {
      return false;
    }
    const currentOrchard = this.contextService.orchardId();
    const currentEpoch = this.authService.sessionEpoch();
    const currentRole = this.authService.currentRole();
    const currentState = this.authService.sessionState();
    if (
      intent.contextGen !== this.contextGeneration ||
      intent.epoch !== currentEpoch ||
      intent.orchardId !== currentOrchard ||
      intent.role !== currentRole ||
      currentState !== 'authenticated'
    ) {
      return false;
    }
    return true;
  }

  /**
   * Executes authoritative business action associated with an intent upon route commitment.
   *
   * @param {PendingTargetIntent} intent - The target intent to execute.
   * @returns {Promise<void>}
   */
  private async executeTargetBusinessAction(intent: PendingTargetIntent): Promise<void> {
    if (!this.isIntentOwnerValid(intent)) {
      return;
    }

    if (intent.targetType === 'boundary') {
      // Clear UI selections via public methods while retaining row parent context
      await this.zoneCoordinator.selectZone(null);
      if (!this.isIntentOwnerValid(intent)) {
        return;
      }
      if (this.rowCoordinator.isContextValid()) {
        const rowOk = await this.rowCoordinator.selectRow(null);
        if (!rowOk || !this.isIntentOwnerValid(intent)) {
          return;
        }
      }
    } else if (intent.targetType === 'zone' && intent.targetId) {
      await this.zoneCoordinator.selectZone(intent.targetId);
      if (!this.isIntentOwnerValid(intent)) {
        return;
      }
      if (
        this.zoneCoordinator.selectedZoneId() !== intent.targetId ||
        this.zoneCoordinator.selectedZone() === null ||
        this.zoneCoordinator.detailError() !== null ||
        this.zoneCoordinator.detailLoading()
      ) {
        return;
      }
      if (this.rowCoordinator.isContextValid()) {
        const rowOk = await this.rowCoordinator.selectRow(null);
        if (!rowOk || !this.isIntentOwnerValid(intent)) {
          return;
        }
      }
      const currentOrchard = this.contextService.orchardId();
      if (!currentOrchard) {
        return;
      }
      const contextOk = await this.rowCoordinator.setContext(currentOrchard, intent.targetId);
      if (!contextOk || !this.isIntentOwnerValid(intent)) {
        return;
      }
    } else if (intent.targetType === 'row' && intent.targetId) {
      const targetZoneId = intent.parentZoneId ?? this.rowCoordinator.selectedZoneId();
      if (!targetZoneId) {
        return;
      }
      if (this.zoneCoordinator.selectedZoneId() !== targetZoneId) {
        await this.zoneCoordinator.selectZone(targetZoneId);
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        if (
          this.zoneCoordinator.selectedZoneId() !== targetZoneId ||
          this.zoneCoordinator.selectedZone() === null ||
          this.zoneCoordinator.detailError() !== null ||
          this.zoneCoordinator.detailLoading()
        ) {
          return;
        }
      }
      const currentOrchard = this.contextService.orchardId();
      if (!currentOrchard) {
        return;
      }
      if (this.rowCoordinator.selectedZoneId() !== targetZoneId) {
        const contextOk = await this.rowCoordinator.setContext(currentOrchard, targetZoneId);
        if (!contextOk || !this.isIntentOwnerValid(intent)) {
          return;
        }
      }
      const selectOk =
        this.rowCoordinator.rows().some((r) => r.id === intent.targetId) ||
        !intent.isMapOrigin ||
        typeof this.rowCoordinator.selectRowByMapId !== 'function'
          ? await this.rowCoordinator.selectRow(intent.targetId)
          : await this.rowCoordinator.selectRowByMapId(intent.targetId);
      if (!selectOk || !this.isIntentOwnerValid(intent)) {
        return;
      }
      if (
        this.rowCoordinator.selectedRowId() !== intent.targetId ||
        this.rowCoordinator.selectedRowDetail() === null ||
        this.rowCoordinator.detailError() !== null ||
        this.rowCoordinator.isLoadingDetail() ||
        !this.rowCoordinator.isPageAuthoritative()
      ) {
        return;
      }
    } else if (intent.targetType === 'position' && intent.parentZoneId) {
      if (this.zoneCoordinator.selectedZoneId() !== intent.parentZoneId) {
        await this.zoneCoordinator.selectZone(intent.parentZoneId);
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
      }
      const currentOrchard = this.contextService.orchardId();
      if (!currentOrchard) {
        return;
      }
      if (this.rowCoordinator.selectedZoneId() !== intent.parentZoneId) {
        const contextOk = await this.rowCoordinator.setContext(currentOrchard, intent.parentZoneId);
        if (!contextOk || !this.isIntentOwnerValid(intent)) {
          return;
        }
      }
    }

    if (!this.isIntentOwnerValid(intent)) {
      return;
    }

    if (intent.postAction) {
      await intent.postAction(intent);
    }

    if (!this.isIntentOwnerValid(intent)) {
      return;
    }

    if (intent.isMapOrigin) {
      this.isPanelOpen.set(true);
    }
  }

  /**
   * Requests selection of an entity (boundary, zone, row, position) and coordinates cross-mode or intra-mode routing.
   *
   * @param {Object} options - Selection options.
   * @param {WorkspaceTabMode} options.targetMode - The destination workspace tab mode.
   * @param {string} [options.targetId] - Target entity identifier (zoneId, rowId, positionId).
   * @param {'boundary' | 'zone' | 'row' | 'position'} options.targetType - Target entity type.
   * @param {string} [options.parentZoneId] - Captured parent zone identifier for row/position selection.
   * @param {(intent: PendingTargetIntent) => void | Promise<void>} [options.postAction] - Optional post-selection action (e.g. create child).
   * @param {boolean} [options.isMapOrigin] - Whether selection originated from direct map interaction.
   * @returns {Promise<void>}
   */
  public async requestEntitySelection(options: {
    readonly targetMode: WorkspaceTabMode;
    readonly targetId?: string;
    readonly targetType: 'boundary' | 'zone' | 'row' | 'position';
    readonly parentZoneId?: string;
    readonly postAction?: (intent: PendingTargetIntent) => void | Promise<void>;
    readonly isMapOrigin?: boolean;
  }): Promise<void> {
    if (
      this.activeTransitionToken !== null ||
      this.isDiscardDialogOpen() ||
      this.pendingTargetIntent !== null ||
      !this.isWorkspaceSafeForAdmission(true)
    ) {
      return;
    }

    const currentOrchard = this.contextService.orchardId();
    const currentRole = this.authService.currentRole();
    if (!currentOrchard || !currentRole) {
      return;
    }

    const currentTab = this.activeTab();
    const token = Symbol('EntitySelectionToken');
    const intent: PendingTargetIntent = {
      token,
      targetMode: options.targetMode,
      targetId: options.targetId,
      targetType: options.targetType,
      parentZoneId: options.parentZoneId,
      contextGen: this.contextGeneration,
      epoch: this.authService.sessionEpoch(),
      orchardId: currentOrchard,
      role: currentRole,
      postAction: options.postAction,
      isMapOrigin: options.isMapOrigin,
    };

    if (currentTab === options.targetMode) {
      this.pendingTargetIntent = intent;
      const accepted = this.requestTransitionWithSafety(
        async () => {
          await this.executeTargetBusinessAction(intent);
        },
        () => {
          if (this.pendingTargetIntent === intent) {
            this.pendingTargetIntent = null;
          }
        },
        undefined,
        token,
      );
      if (!accepted && this.pendingTargetIntent === intent) {
        this.pendingTargetIntent = null;
      }
      return;
    }

    this.pendingTargetIntent = intent;
    try {
      const success = await this.router.navigate([ROUTE_LINKS.orchardMap.router], {
        queryParams: { mode: options.targetMode },
        info: {
          targetIntentToken: token,
          targetMode: options.targetMode,
        },
      });
      if (!success) {
        if (this.pendingTargetIntent?.token === token) {
          this.pendingTargetIntent = null;
        }
        if (this.activeTransitionToken === token) {
          this.activeTransitionToken = null;
        }
      }
    } catch {
      if (this.pendingTargetIntent?.token === token) {
        this.pendingTargetIntent = null;
      }
      if (this.activeTransitionToken === token) {
        this.activeTransitionToken = null;
      }
    }
  }

  /**
   * Handles selection of Garden Boundary from workspace entity navigation bar.
   *
   * @returns {void}
   */
  public onSelectBoundaryFromHeader(): void {
    void this.requestEntitySelection({
      targetMode: 'boundary',
      targetType: 'boundary',
    });
  }

  /**
   * Handles selection of a zone from the workspace entity navigation bar quick-selector dropdown.
   *
   * @param {string | null} zoneId - Selected zone identifier.
   * @returns {void}
   */
  public onSelectZoneFromHeader(zoneId: string | null): void {
    if (!zoneId) {
      return;
    }
    void this.requestEntitySelection({
      targetMode: 'zones',
      targetId: zoneId,
      targetType: 'zone',
    });
  }

  /**
   * Opens the Spatial Summary (`UC-044`) & Map Search (`UC-042`) explorer drawer on the requested tab.
   * Lazy-mounted on first invocation so cold map bootstrap emits zero extra HTTP requests.
   *
   * @param {SpatialExplorerTab} tab - Target tab (`'summary' | 'search'`).
   */
  public openSpatialExplorer(tab: SpatialExplorerTab): void {
    this.spatialExplorerTab.set(tab);
    this.hasOpenedSpatialExplorer.set(true);
    this.isSpatialExplorerOpen.set(true);
  }

  /**
   * Opens the Orchard Layout Versions modal on demand from `[map-viewport-tools]`.
   * Lazy-mounted on first invocation so cold bootstrap emits zero version requests.
   */
  public onOpenLayoutVersions(): void {
    this.hasOpenedLayoutVersions.set(true);
    this.isLayoutVersionsOpen.set(true);
  }

  /**
   * Hands off from Version Inspector `"Copy layout"` into the Zone Auto-Layout dialog on copy mode.
   *
   * @param {CopyVersionZoneLayoutIntent} intent - Selected historical version and source zone.
   */
  public onCopyZoneLayoutFromVersion(intent: CopyVersionZoneLayoutIntent): void {
    this.isLayoutVersionsOpen.set(false);
    this.autoLayoutTargetZoneId.set(this.emptyLiveZones()[0]?.id ?? null);
    this.autoLayoutDialogMode.set('copy');
    this.autoLayoutCopyIntent.set(intent);
    this.hasOpenedAutoLayoutDialog.set(true);
    this.isAutoLayoutDialogOpen.set(true);
  }

  /**
   * Navigates from a versioned position snapshot into the live Position History panel
   * (supporting both live positions and historical soft-deleted positions).
   *
   * @param {string} positionId - Historical position UUID (`originalPositionId`).
   */
  public onViewPositionHistoryFromVersion(positionId: string): void {
    this.isLayoutVersionsOpen.set(false);
    this.openSearchedPosition('', '', positionId);
  }

  /**
   * Opens the Zone Auto-Layout / Copy dialog from Zone Panel (`hasNoRows`).
   */
  public onOpenZoneAutoLayout(): void {
    const zoneId = this.zoneCoordinator.selectedZoneId();
    if (
      !this.isWorkspaceSafeForAction() ||
      !zoneId ||
      !this.hasNoRows() ||
      !this.emptyLiveZones().some((z) => z.id === zoneId)
    ) {
      return;
    }
    this.autoLayoutTargetZoneId.set(zoneId);
    this.autoLayoutDialogMode.set('auto');
    this.autoLayoutCopyIntent.set(null);
    this.hasOpenedAutoLayoutDialog.set(true);
    this.isAutoLayoutDialogOpen.set(true);
  }

  /**
   * Opens the Zone Auto-Layout / Copy dialog from Row Panel when the selected zone is empty.
   */
  public onOpenAutoLayoutFromRow(): void {
    const zoneId = this.rowCoordinator.selectedZoneId();
    if (
      !this.isWorkspaceSafeForAction() ||
      !zoneId ||
      !this.isRowZoneEmpty() ||
      !this.emptyLiveZones().some((z) => z.id === zoneId)
    ) {
      return;
    }
    this.autoLayoutTargetZoneId.set(zoneId);
    this.autoLayoutDialogMode.set('auto');
    this.autoLayoutCopyIntent.set(null);
    this.hasOpenedAutoLayoutDialog.set(true);
    this.isAutoLayoutDialogOpen.set(true);
  }

  /**
   * Refreshes workspace zone/row/position caches and map summary after auto-generating or copying rows.
   *
   * @param {{ zoneId: string; response: AutoGenerateZoneLayoutResponse }} event - Applied zone layout result.
   * @returns {Promise<void>}
   */
  public async onZoneAutoLayoutApplied(event: {
    zoneId: string;
    response: AutoGenerateZoneLayoutResponse;
  }): Promise<void> {
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    if (!startOrchardId || this.isDestroyed) {
      return;
    }

    this.rowOverlayRevision++;
    this.positionOverlayRevision++;
    this.rowMutationOverlayById.set(new Map());
    this.rowPositionsOverlayByRowId.set(new Map());

    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant(
        'Generated {{rows}} rows and {{positions}} plant positions successfully.',
        {
          rows: event.response.totalRowCount,
          positions: event.response.totalPositionCount,
        },
      ),
    });

    if (
      this.zoneCoordinator.currentOrchardId() === startOrchardId &&
      this.zoneCoordinator.isAllZonesComplete()
    ) {
      await this.zoneCoordinator.reloadAllZones();
    } else {
      await this.zoneCoordinator.setContext(startOrchardId);
    }
    if (
      this.isDestroyed ||
      this.authService.sessionEpoch() !== startEpoch ||
      this.authService.currentRole() !== startRole ||
      this.contextService.orchardId() !== startOrchardId
    ) {
      return;
    }
    if (
      this.rowCoordinator.currentOrchardId() === startOrchardId &&
      this.rowCoordinator.selectedZoneId() === event.zoneId
    ) {
      if (this.rowCoordinator.pageIndex() !== 0) {
        await this.rowCoordinator.changePage(0);
      } else {
        await this.rowCoordinator.retryLoadRows();
      }
    } else {
      await this.rowCoordinator.setContext(startOrchardId, event.zoneId);
    }
    await this.refreshOrchardMapSummarySafely();
    if (this.hasProgressiveSummaryCapability() && this.hasSummaryBoundaryAndRows()) {
      void this.refreshOrchardMapPositionsSafely();
    }
  }

  /**
   * Frames the map viewport onto geometry coordinates emitted by the spatial explorer.
   *
   * @param {readonly Position2D[]} points - Valid WGS84 `[lon, lat]` points.
   */
  public onSpatialExplorerFocusBounds(points: readonly Position2D[]): void {
    if (points.length > 0) {
      this.mapEditor()?.focusLonLatBounds(points);
    }
  }

  /**
   * Handles `"Locate on map"` / `"Configure boundary"` actions emitted by the spatial explorer.
   *
   * @param {SpatialMapTargetEvent} target - Selected object target and optional focus points.
   */
  public onSpatialExplorerTarget(target: SpatialMapTargetEvent): void {
    this.isSpatialExplorerOpen.set(false);
    if (target.kind === 'configureBoundary') {
      this.onMapBoundarySelect();
      return;
    }
    if (target.points.length > 0) {
      this.mapEditor()?.focusLonLatBounds(target.points);
    }
    if (target.kind === 'zone') {
      this.onMapZoneSelect(target.zoneId);
      return;
    }
    if (target.kind === 'row') {
      void this.requestEntitySelection({
        targetMode: 'rows',
        targetId: target.rowId,
        targetType: 'row',
        parentZoneId: target.zoneId,
        isMapOrigin: true,
      });
      return;
    }
    this.openSearchedPosition(target.zoneId, target.rowId, target.positionId);
  }

  /**
   * Selects a position discovered in Spatial Search (`UC-042`) and opens its history panel.
   *
   * @param {string} zoneId - Parent zone UUID.
   * @param {string} rowId - Parent planting row UUID.
   * @param {string} positionId - Plant position UUID.
   */
  private openSearchedPosition(zoneId: string, rowId: string, positionId: string): void {
    if (!positionId || !this.isWorkspaceSafeForAdmission(true)) {
      return;
    }
    const onLocationResolved = async (resolvedZoneId: string, resolvedRowId: string) => {
      const oid = this.contextService.orchardId();
      if (oid) {
        await this.syncWorkspaceScopeForHistoryLocation(oid, resolvedZoneId, resolvedRowId);
      }
    };

    if (this.activeTab() === 'positions') {
      const openInPositionsTab = async () => {
        this.incrementRevision();
        const oid = this.contextService.orchardId();
        if (
          oid &&
          zoneId &&
          rowId &&
          (this.positionCoordinator.selectedZoneId() !== zoneId ||
            this.positionCoordinator.selectedRowId() !== rowId)
        ) {
          await this.syncWorkspaceScopeForHistoryLocation(oid, zoneId, rowId);
        }
        this.positionCoordinator.selectPosition(positionId);
        await this.positionCoordinator.openHistory(positionId, { onLocationResolved });
        this.isPanelOpen.set(true);
      };
      if (this.positionCoordinator.isDirty()) {
        this.requestTransitionWithSafety(openInPositionsTab);
        return;
      }
      void openInPositionsTab();
      return;
    }

    void this.requestEntitySelection({
      targetMode: 'positions',
      targetId: positionId,
      targetType: 'position',
      parentZoneId: zoneId || undefined,
      isMapOrigin: true,
      postAction: async (intent) => {
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        if (
          zoneId &&
          rowId &&
          (this.positionCoordinator.selectedZoneId() !== zoneId ||
            this.positionCoordinator.selectedRowId() !== rowId)
        ) {
          await this.rowCoordinator.selectRow(rowId);
          if (!this.isIntentOwnerValid(intent)) {
            return;
          }
          await this.positionCoordinator.setContext(intent.orchardId, zoneId, rowId, {
            preserveHistoryContext: true,
          });
          if (!this.isIntentOwnerValid(intent)) {
            return;
          }
        }
        this.positionCoordinator.selectPosition(positionId);
        await this.positionCoordinator.openHistory(positionId, { onLocationResolved });
      },
    });
  }

  /**
   * Handles boundary selection click on the map.
   *
   * @returns {void}
   */
  public onMapBoundarySelect(): void {
    void this.requestEntitySelection({
      targetMode: 'boundary',
      targetType: 'boundary',
      isMapOrigin: true,
    });
  }

  /**
   * Handles zone selection click on the map.
   *
   * @param {string} zoneId - The clicked zone UUID.
   * @returns {void}
   */
  public onMapZoneSelect(zoneId: string): void {
    if (!zoneId) {
      return;
    }
    void this.requestEntitySelection({
      targetMode: 'zones',
      targetId: zoneId,
      targetType: 'zone',
      isMapOrigin: true,
    });
  }

  /**
   * Handles planting row selection click on the map.
   * Transitions to Planting Row Details (`?mode=rows`) guarded against dirty drafts.
   * During active coordinate relocation in `positions` mode, map canvas clicks move the draft
   * marker before row hit-testing emits `rowSelect`.
   *
   * @param {string} rowId - The clicked row UUID.
   * @returns {void}
   */
  public onMapRowSelect(rowId: string): void {
    if (!rowId) {
      return;
    }
    const parentZoneId =
      this.rowParentZoneIndex().get(rowId) ??
      this.rowCoordinator.rows().find((r) => r.id === rowId)?.zoneId ??
      this.rowCoordinator.selectedZoneId() ??
      undefined;
    if (parentZoneId && !this.zoneCoordinator.allZones().some((z) => z.id === parentZoneId)) {
      return;
    }
    void this.requestEntitySelection({
      targetMode: 'rows',
      targetId: rowId,
      targetType: 'row',
      parentZoneId,
      isMapOrigin: true,
    });
  }

  /**
   * Handles saved plant position marker selection click on the map.
   * - In `'positions'` `'register'` sub-view: toggles empty marker selection for `SelectedPositions`.
   * - Otherwise opens `'positions'` `'history'` for the clicked marker guarded against dirty drafts.
   *
   * @param {string} positionId - Clicked plant position UUID.
   * @returns {void}
   */
  public onMapPositionSelect(positionId: string): void {
    if (!positionId || !this.isWorkspaceSafeForAdmission(true)) {
      return;
    }
    const targetRowId =
      this.positionParentRowIndex().get(positionId) ??
      this.positionCoordinator.selectedRowId() ??
      this.rowCoordinator.selectedRowId() ??
      undefined;
    const parentZoneId =
      (targetRowId ? this.rowParentZoneIndex().get(targetRowId) : undefined) ??
      this.positionCoordinator.selectedZoneId() ??
      this.rowCoordinator.selectedZoneId() ??
      undefined;
    const onLocationResolved = async (resolvedZoneId: string, resolvedRowId: string) => {
      const oid = this.contextService.orchardId();
      if (oid) {
        await this.syncWorkspaceScopeForHistoryLocation(oid, resolvedZoneId, resolvedRowId);
      }
    };

    if (this.activeTab() === 'positions') {
      if (
        this.positionCoordinator.subView() === 'register' &&
        (!targetRowId || targetRowId === this.positionCoordinator.selectedRowId())
      ) {
        this.incrementRevision();
        this.positionCoordinator.toggleRegisterPositionFromMap(positionId);
        this.isPanelOpen.set(true);
        return;
      }
      const openFromPositionsTab = async () => {
        this.incrementRevision();
        const oid = this.contextService.orchardId();
        if (
          oid &&
          parentZoneId &&
          targetRowId &&
          (this.positionCoordinator.selectedZoneId() !== parentZoneId ||
            this.positionCoordinator.selectedRowId() !== targetRowId)
        ) {
          await this.syncWorkspaceScopeForHistoryLocation(oid, parentZoneId, targetRowId);
        }
        this.positionCoordinator.selectPosition(positionId);
        await this.positionCoordinator.openHistory(positionId, { onLocationResolved });
        this.isPanelOpen.set(true);
      };
      if (this.positionCoordinator.isDirty()) {
        this.requestTransitionWithSafety(openFromPositionsTab);
        return;
      }
      void openFromPositionsTab();
      return;
    }

    void this.requestEntitySelection({
      targetMode: 'positions',
      targetId: positionId,
      targetType: 'position',
      parentZoneId,
      isMapOrigin: true,
      postAction: async (intent) => {
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        if (
          parentZoneId &&
          targetRowId &&
          (this.positionCoordinator.selectedZoneId() !== parentZoneId ||
            this.positionCoordinator.selectedRowId() !== targetRowId)
        ) {
          await this.rowCoordinator.selectRow(targetRowId);
          if (!this.isIntentOwnerValid(intent)) {
            return;
          }
          await this.positionCoordinator.setContext(intent.orchardId, parentZoneId, targetRowId, {
            preserveHistoryContext: true,
          });
          if (!this.isIntentOwnerValid(intent)) {
            return;
          }
        }
        this.positionCoordinator.selectPosition(positionId);
        await this.positionCoordinator.openHistory(positionId, { onLocationResolved });
      },
    });
  }

  /**
   * Updates draft WGS84 coordinates in `OrchardPositionCoordinator` when dragging or clicking
   * the magenta coordinate-correction marker on the map (`UC-036`).
   *
   * @param {PositionLonLat} coords - Updated `[longitude, latitude]` coordinate pair.
   * @returns {void}
   */
  public onPositionCoordinateDraftChange(coords: PositionLonLat): void {
    if (this.activeTab() === 'positions') {
      this.incrementRevision();
      this.positionCoordinator.setDraftCoordinates(coords[0], coords[1]);
    }
  }

  /**
   * Navigates from Row Panel (`Configure Positions` CTA) into `/orchard-management/orchard-map?mode=positions`
   * targeting the selected planting row and opening `Configure Positions` directly.
   *
   * @returns {void}
   */
  public onConfigurePositionsFromRow(): void {
    const selectedZoneId =
      this.rowCoordinator.selectedZoneId() ?? this.zoneCoordinator.selectedZoneId();
    const selectedRowId =
      this.rowCoordinator.selectedRowId() ?? this.rowCoordinator.selectedRowDetail()?.id ?? null;
    if (!selectedZoneId || !selectedRowId) {
      return;
    }
    void this.requestEntitySelection({
      targetMode: 'positions',
      targetId: selectedRowId,
      targetType: 'position',
      parentZoneId: selectedZoneId,
      postAction: async (intent) => {
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        const orchardId = this.contextService.orchardId();
        if (!orchardId || orchardId !== intent.orchardId) {
          return;
        }
        await this.positionCoordinator.setContext(orchardId, selectedZoneId, selectedRowId);
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        this.positionCoordinator.openConfigure();
        this.isPanelOpen.set(true);
      },
    });
  }

  /**
   * Returns from Positions workflows (configure/register/delete) back to the active Planting Row panel.
   *
   * @returns {void}
   */
  public onReturnToRowFromPositions(): void {
    const targetRowId =
      this.positionCoordinator.selectedRowId() ?? this.rowCoordinator.selectedRowId();
    this.positionCoordinator.cancelActiveWorkflow();
    if (targetRowId) {
      this.onMapRowSelect(targetRowId);
      return;
    }
    this.onTabChangeRequest('rows');
  }

  /**
   * Navigates to zones mode and initiates creation of a zone from boundary panel.
   *
   * @returns {void}
   */
  public onCreateZoneFromBoundary(): void {
    this.allowEmptyZoneCreateMode.set(true);
    void this.requestEntitySelection({
      targetMode: 'zones',
      targetType: 'zone',
      postAction: (intent) => {
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        if (!this.zoneCoordinator.isEditing() && !this.zoneCoordinator.isSaveLocked()) {
          this.localZoneMapMode.set(null);
          this.latestMapValidation.set(null);
          if (this.zoneCoordinator.startCreate()) {
            this.isPanelOpen.set(true);
          }
        }
      },
    });
  }

  /**
   * Navigates to rows mode and initiates creation of a planting row from zone panel.
   *
   * @returns {void}
   */
  public onCreateRowFromZone(): void {
    const selectedZoneId = this.zoneCoordinator.selectedZoneId();
    if (!selectedZoneId) {
      return;
    }
    this.allowEmptyRowCreateMode.set(true);
    void this.requestEntitySelection({
      targetMode: 'rows',
      targetType: 'row',
      parentZoneId: selectedZoneId,
      postAction: async (intent) => {
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        const orchardId = this.contextService.orchardId();
        if (!orchardId || orchardId !== intent.orchardId) {
          return;
        }
        if (this.rowCoordinator.selectedZoneId() !== selectedZoneId) {
          const ok = await this.rowCoordinator.setContext(orchardId, selectedZoneId);
          if (!ok || !this.isIntentOwnerValid(intent)) {
            return;
          }
        }
        if (this.rowCoordinator.selectedZoneId() !== selectedZoneId) {
          return;
        }
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        if (!this.rowCoordinator.isEditing() && !this.rowCoordinator.isSaveLocked()) {
          this.localRowMapMode.set(null);
          this.latestMapValidation.set(null);
          if (this.rowCoordinator.startCreate()) {
            this.isPanelOpen.set(true);
          }
        }
      },
    });
  }

  /**
   * Navigates to rows mode to view rows for the selected zone from zone panel.
   *
   * @param {string} [zoneId] - Optional zone identifier to view rows for.
   * @returns {void}
   */
  public onViewRowsFromZone(zoneId?: string): void {
    const selectedZoneId = zoneId ?? this.zoneCoordinator.selectedZoneId();
    if (!selectedZoneId) {
      return;
    }
    void this.requestEntitySelection({
      targetMode: 'rows',
      targetType: 'row',
      parentZoneId: selectedZoneId,
      postAction: async (intent) => {
        if (!this.isIntentOwnerValid(intent)) {
          return;
        }
        const orchardId = this.contextService.orchardId();
        if (!orchardId || orchardId !== intent.orchardId) {
          return;
        }
        if (this.rowCoordinator.selectedZoneId() !== selectedZoneId) {
          const ok = await this.rowCoordinator.setContext(orchardId, selectedZoneId);
          if (!ok || !this.isIntentOwnerValid(intent)) {
            return;
          }
        }
        if (this.rowCoordinator.selectedZoneId() !== selectedZoneId) {
          return;
        }
      },
    });
  }

  /**
   * Retries loading rows for the selected zone from zone panel.
   *
   * @returns {Promise<void>}
   */
  public async onRetryRowsFromZone(): Promise<void> {
    if (!this.isWorkspaceSafeForAdmission(true)) {
      return;
    }
    const selectedZoneId = this.zoneCoordinator.selectedZoneId();
    const orchardId = this.contextService.orchardId();
    if (!selectedZoneId || !orchardId) {
      return;
    }
    if (this.rowCoordinator.selectedZoneId() !== selectedZoneId) {
      await this.rowCoordinator.setContext(orchardId, selectedZoneId);
    } else {
      await this.rowCoordinator.retryLoadRows();
    }
  }

  /**
   * Handles row draft coordinate modifications from map polyline drawing/editing.
   *
   * @param {LineStringCoordinates} coords - The modified line coordinates.
   */
  public onMapRowDraftChange(coords: LineStringCoordinates): void {
    if (this.activeTab() === 'rows') {
      this.incrementRevision();
      this.rowCoordinator.setDraftCoords(coords);
      if (coords.length >= 2) {
        this.localRowMapMode.set('modify');
      }
    }
  }

  /**
   * Handles canonical vertex updates from map-editor vertex manipulation.
   *
   * @param {CanonicalVertex[]} vertices - The updated canonical vertex list.
   */
  public onMapCanonicalUpdate(vertices: CanonicalVertex[]): void {
    if (this.activeTab() === 'rows') {
      this.incrementRevision();
      this.rowCoordinator.setCanonical(vertices);
    }
  }

  // --- Boundary Presenter Actions ---

  /**
   * Enters boundary editing mode if workspace is safe.
   */
  public onStartEditBoundary(): void {
    if (!this.isWorkspaceSafeForAction() || this.boundaryCoordinator.isEditing()) {
      return;
    }
    this.localBoundaryMapMode.set(null);
    this.latestMapValidation.set(null);
    this.incrementRevision();
    if (this.boundaryCoordinator.startEditing()) {
      this.isPanelOpen.set(true);
    }
  }

  /**
   * Opens the Orchard Relocation dialog for shifting the entire configured orchard layout.
   */
  public onOpenRelocateOrchard(): void {
    if (
      !this.isWorkspaceSafeForAction() ||
      !this.boundaryCoordinator.isConfigured() ||
      this.boundaryCoordinator.isEditing()
    ) {
      return;
    }
    this.hasOpenedRelocateDialog.set(true);
    this.isRelocateDialogOpen.set(true);
  }

  /**
   * Refreshes workspace layers, zone/row/position caches, and viewport after relocating the orchard.
   *
   * @param {RelocateOrchardResponseDto} response - Relocated orchard summary and captured version ID.
   * @returns {Promise<void>}
   */
  public async onOrchardRelocated(response: RelocateOrchardResponseDto): Promise<void> {
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    if (!startOrchardId || this.isDestroyed || response.orchardId !== startOrchardId) {
      return;
    }

    this.localBoundaryMapMode.set(null);
    this.latestMapValidation.set(null);
    this.rowOverlayRevision++;
    this.positionOverlayRevision++;
    this.rowMutationOverlayById.set(new Map());
    this.rowPositionsOverlayByRowId.set(new Map());
    this.deletedRowIds.set(new Set());

    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant(
        'Orchard relocated successfully ({{zones}} zones, {{rows}} rows, {{positions}} positions moved). A backup layout snapshot was created automatically.',
        {
          zones: response.relocatedZoneCount,
          rows: response.relocatedRowCount,
          positions: response.relocatedPositionCount,
        },
      ),
    });

    await this.zoneCoordinator.setContext(startOrchardId);
    if (
      this.isDestroyed ||
      this.authService.sessionEpoch() !== startEpoch ||
      this.authService.currentRole() !== startRole ||
      this.contextService.orchardId() !== startOrchardId
    ) {
      return;
    }

    const activeZoneId = this.rowCoordinator.selectedZoneId();
    if (activeZoneId) {
      await this.rowCoordinator.setContext(startOrchardId, activeZoneId);
    }
    if (this.positionCoordinator.selectedRowId()) {
      await this.positionCoordinator.reloadPositions();
    }

    await this.refreshOrchardMapSummarySafely();
    if (this.hasProgressiveSummaryCapability() && this.hasSummaryBoundaryAndRows()) {
      void this.refreshOrchardMapPositionsSafely();
    }

    const exterior = (response.boundary?.coordinates?.[0] ?? []).flatMap(
      (pt): [number, number][] =>
        Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
          ? [[pt[0], pt[1]]]
          : [],
    );
    if (exterior.length > 0) {
      this.mapEditor()?.focusLonLatBounds(exterior);
    }
  }

  /**
   * Saves boundary modifications.
   *
   * @returns {Promise<void>}
   */
  public async onSaveBoundary(): Promise<void> {
    const wasConfigured = this.boundaryCoordinator.isConfigured();
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    const saved = await this.boundaryCoordinator.save();
    if (
      saved &&
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === startOrchardId
    ) {
      this.localBoundaryMapMode.set(null);
      this.latestMapValidation.set(null);
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Success'),
        detail: this.translate.instant(
          wasConfigured
            ? 'Orchard boundary updated successfully.'
            : 'Orchard boundary configured successfully.',
        ),
      });
      await this.refreshOrchardMapSummarySafely();
    }
  }

  /**
   * Cancels boundary editing (`A2`): closes the side panel immediately when clean,
   * or prompts `workspace-discard-dialog` before discarding & closing when dirty.
   *
   * @returns {void}
   */
  public onCancelBoundary(): void {
    if (this.boundaryCoordinator.isSaveLocked() || this.isBoundarySaving()) {
      return;
    }
    if (!this.boundaryCoordinator.isDirty()) {
      this.incrementRevision();
      this.localBoundaryMapMode.set(null);
      this.latestMapValidation.set(null);
      this.boundaryCoordinator.cancelEditing();
      this.isPanelOpen.set(false);
      return;
    }
    this.requestTransitionWithSafety(() => {
      this.localBoundaryMapMode.set(null);
      this.latestMapValidation.set(null);
      this.isPanelOpen.set(false);
    });
  }

  /**
   * Reconciles boundary after conflicts.
   *
   * @returns {Promise<void>}
   */
  public async onReloadBoundary(): Promise<void> {
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    const ok = await this.boundaryCoordinator.reconcile();
    if (
      ok &&
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === startOrchardId
    ) {
      await this.refreshOrchardMapSummarySafely();
    }
  }

  // --- Zone Presenter Actions ---

  /**
   * Updates zone name draft in Zone Coordinator.
   *
   * @param {string} name - The new zone name.
   */
  public onZoneNameChange(name: string): void {
    this.incrementRevision();
    this.zoneCoordinator.updateZoneName(name);
  }

  /**
   * Begins creation of a new zone if workspace is safe.
   */
  public onStartCreateZone(): void {
    if (!this.isWorkspaceSafeForAction() || this.zoneCoordinator.isEditing()) {
      return;
    }
    this.localZoneMapMode.set(null);
    this.latestMapValidation.set(null);
    this.incrementRevision();
    if (this.zoneCoordinator.startCreate()) {
      this.isPanelOpen.set(true);
    }
  }

  /**
   * Enters zone editing mode for the selected zone if workspace is safe.
   */
  public onStartEditZone(): void {
    if (
      !this.isWorkspaceSafeForAction() ||
      this.zoneCoordinator.isEditing() ||
      !this.zoneCoordinator.selectedZoneId()
    ) {
      return;
    }
    this.localZoneMapMode.set(null);
    this.latestMapValidation.set(null);
    this.incrementRevision();
    if (this.zoneCoordinator.startEditing()) {
      this.isPanelOpen.set(true);
    }
  }

  /**
   * Saves the zone and establishes the row context for its confirmed identity.
   *
   * @returns {Promise<void>} Resolves after the save and any initial row load.
   */
  public async onSaveZone(): Promise<void> {
    const wasCreate = this.zoneCoordinator.mode() === 'CREATE';
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    const saved = await this.zoneCoordinator.save();
    if (
      saved &&
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      startOrchardId !== null &&
      this.contextService.orchardId() === startOrchardId
    ) {
      this.localZoneMapMode.set(null);
      this.latestMapValidation.set(null);
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Success'),
        detail: this.translate.instant(
          wasCreate ? 'Zone created successfully.' : 'Zone updated successfully.',
        ),
      });
      const zoneId = this.zoneCoordinator.selectedZoneId();
      if (zoneId && this.zoneCoordinator.selectedZone()?.id === zoneId) {
        await this.rowCoordinator.setContext(startOrchardId, zoneId);
      }
      await this.refreshOrchardMapSummarySafely();
    }
  }

  /**
   * Cancels zone editing (`A2`): closes the side panel immediately when clean,
   * or prompts `workspace-discard-dialog` before discarding & closing when dirty.
   *
   * @returns {void}
   */
  public onCancelZone(): void {
    if (
      this.zoneCoordinator.isSaveLocked() ||
      this.isZoneSaving() ||
      this.zoneCoordinator.isOperationPending()
    ) {
      return;
    }
    if (!this.zoneCoordinator.isDirty()) {
      this.incrementRevision();
      this.localZoneMapMode.set(null);
      this.latestMapValidation.set(null);
      this.zoneCoordinator.cancelEditing();
      this.isPanelOpen.set(false);
      return;
    }
    this.requestTransitionWithSafety(() => {
      this.localZoneMapMode.set(null);
      this.latestMapValidation.set(null);
      this.isPanelOpen.set(false);
    });
  }

  /**
   * Deletes the currently selected zone.
   *
   * @returns {Promise<void>}
   */
  public async onDeleteZone(): Promise<void> {
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    const deleted = await this.zoneCoordinator.deleteCurrentZone();
    if (
      deleted &&
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === startOrchardId
    ) {
      this.localZoneMapMode.set(null);
      this.latestMapValidation.set(null);
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Success'),
        detail: this.translate.instant('Zone deleted successfully.'),
      });
      await this.refreshOrchardMapSummarySafely();
    }
  }

  /**
   * Reconciles zones from server.
   *
   * @returns {Promise<void>}
   */
  public async onReloadZone(): Promise<void> {
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    await this.zoneCoordinator.reconcile();
    if (
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === startOrchardId &&
      !this.zoneCoordinator.allZonesError()
    ) {
      await this.refreshOrchardMapSummarySafely();
    }
  }

  /**
   * Retries loading zones after a failure.
   *
   * @returns {Promise<void>}
   */
  public async onRetryLoadZones(): Promise<void> {
    await this.zoneCoordinator.reloadAllZones();
  }

  // --- Row Presenter & Table Actions ---

  /**
   * Updates row name form input in Row Coordinator.
   *
   * @param {string} name - The new row name.
   */
  public onRowNameChange(name: string): void {
    this.incrementRevision();
    this.rowCoordinator.setFormRowName(name);
  }

  /**
   * Begins drawing a new planting row if workspace is safe.
   */
  public onStartCreateRow(): void {
    if (
      !this.isWorkspaceSafeForAction() ||
      this.rowCoordinator.isEditing() ||
      !this.rowCoordinator.selectedZoneId()
    ) {
      return;
    }
    this.localRowMapMode.set(null);
    this.latestMapValidation.set(null);
    this.incrementRevision();
    if (this.rowCoordinator.startCreate()) {
      this.isPanelOpen.set(true);
    }
  }

  /**
   * Enters planting row editing mode for the selected row if workspace is safe.
   */
  public onStartEditRow(): void {
    if (
      !this.isWorkspaceSafeForAction() ||
      this.rowCoordinator.isEditing() ||
      !this.rowCoordinator.selectedRowId()
    ) {
      return;
    }
    this.localRowMapMode.set(null);
    this.latestMapValidation.set(null);
    this.incrementRevision();
    if (this.rowCoordinator.startEditing()) {
      this.isPanelOpen.set(true);
    }
  }

  /**
   * Saves planting row modifications with owner verification.
   *
   * @returns {Promise<void>}
   */
  public async onSaveRow(): Promise<void> {
    const wasCreate = this.rowCoordinator.mode() === 'CREATE';
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();

    const success = await this.rowCoordinator.save();

    if (
      this.isDestroyed ||
      this.authService.sessionEpoch() !== startEpoch ||
      this.authService.currentRole() !== startRole ||
      this.contextService.orchardId() !== startOrchardId
    ) {
      return;
    }

    if (success) {
      this.localRowMapMode.set(null);
      this.latestMapValidation.set(null);
      this.recordSavedRowOverlay();
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Success'),
        detail: this.translate.instant(
          wasCreate ? 'Planting row created successfully.' : 'Planting row updated successfully.',
        ),
      });
      await this.refreshOrchardMapSummarySafely();
    }
  }

  /**
   * Cancels planting row editing (`A2`): closes the side panel immediately when clean,
   * or prompts `workspace-discard-dialog` before discarding & closing when dirty.
   *
   * @returns {void}
   */
  public onCancelRow(): void {
    if (
      this.rowCoordinator.isSaveLocked() ||
      this.isRowSaving() ||
      this.rowCoordinator.isOperationPending()
    ) {
      return;
    }
    if (!this.rowCoordinator.isDirty()) {
      this.localRowMapMode.set(null);
      this.latestMapValidation.set(null);
      this.incrementRevision();
      this.rowCoordinator.cancelEditing();
      this.isPanelOpen.set(false);
      return;
    }
    this.requestTransitionWithSafety(() => {
      this.localRowMapMode.set(null);
      this.latestMapValidation.set(null);
      this.isPanelOpen.set(false);
    });
  }

  /**
   * Cancels the active positions panel workflow (`A2`): closes the side panel immediately when clean,
   * or opens `workspace-discard-dialog` before discarding & closing when dirty.
   *
   * @returns {void}
   */
  public onCancelPositions(): void {
    if (this.positionCoordinator.isSaving()) {
      return;
    }
    if (!this.positionCoordinator.isDirty()) {
      this.incrementRevision();
      this.positionCoordinator.cancelActiveWorkflow();
      this.isPanelOpen.set(false);
      return;
    }
    this.requestTransitionWithSafety(() => {
      this.positionCoordinator.cancelActiveWorkflow();
      this.isPanelOpen.set(false);
    });
  }

  /**
   * Synchronizes row detail version and map summary overlays after deleting a position
   * or clearing all positions on the active planting row.
   *
   * @returns {Promise<void>}
   */
  public async onPositionsMutated(): Promise<void> {
    const rowId = this.positionCoordinator.selectedRowId();
    if (rowId && this.rowCoordinator.selectedRowId() === rowId) {
      await this.rowCoordinator.retryLoadDetail();
    }
    if (this.hasProgressiveSummaryCapability()) {
      void this.refreshOrchardMapPositionsSafely();
    } else {
      void this.refreshOrchardMapSummarySafely();
    }
  }

  /**
   * Opens coordinate correction (`UC-036`) for `positionId`, guarding dirty changes
   * when switching away from another unsaved position draft.
   *
   * @param {string} positionId - Plant position UUID to relocate.
   * @returns {void}
   */
  public onStartCorrectCoordinates(positionId: string): void {
    if (this.positionCoordinator.isSaving()) {
      return;
    }
    if (
      this.positionCoordinator.isDirty() &&
      this.positionCoordinator.selectedPositionId() !== positionId
    ) {
      this.requestTransitionWithSafety(() => {
        this.positionCoordinator.openCorrectCoordinates(positionId);
      });
      return;
    }
    this.positionCoordinator.openCorrectCoordinates(positionId);
  }

  /**
   * Returns from a sub-workflow inside the Positions panel back to the positions list without closing the panel.
   * Guards dirty edits via `workspace-discard-dialog`.
   *
   * @returns {void}
   */
  public onBackToPositionsList(): void {
    if (this.positionCoordinator.isSaving()) {
      return;
    }
    if (!this.positionCoordinator.isDirty()) {
      this.incrementRevision();
      this.positionCoordinator.cancelActiveWorkflow();
      return;
    }
    this.requestTransitionWithSafety(() => {
      this.positionCoordinator.cancelActiveWorkflow();
    });
  }

  /**
   * Closes the inline Replace Plant form while preserving the active position history sub-view
   * and keeping the side panel open. Guards dirty drafts via `workspace-discard-dialog`.
   *
   * @returns {void}
   */
  public onClosePositionReplaceForm(): void {
    if (this.positionCoordinator.isSaving()) {
      return;
    }
    if (!this.positionCoordinator.isDirty()) {
      this.incrementRevision();
      this.positionCoordinator.cancelReplaceForm();
      return;
    }
    this.requestTransitionWithSafety(
      () => {
        this.positionCoordinator.cancelReplaceForm();
      },
      undefined,
      undefined,
      undefined,
      () => {
        if (this.positionCoordinator.isSaving()) {
          return false;
        }
        this.positionCoordinator.cancelReplaceForm();
        return !this.positionCoordinator.replaceExpanded() && !this.positionCoordinator.isDirty();
      },
    );
  }

  /**
   * Applies an ephemeral deep-link intent staged in `OrchardMapDeepLinkService` (`A1`)
   * after workspace zone context finishes settling.
   *
   * @param {string} orchardId - Active orchard UUID.
   * @param {OrchardMapDeepLinkIntent} intent - Consumed ephemeral intent.
   * @param {number} gen - Captured bootstrap generation.
   * @param {number} epoch - Captured session epoch.
   * @param {string | null} role - Captured user role.
   * @returns {Promise<void>} Resolves once target context and sub-view are initialized.
   */
  private async applyPositionsDeepLinkIntent(
    orchardId: string,
    intent: OrchardMapDeepLinkIntent,
    gen: number,
    epoch: number,
    role: string | null,
  ): Promise<void> {
    if (
      this.isDestroyed ||
      gen !== this.bootstrapRevision() ||
      this.authService.sessionEpoch() !== epoch ||
      this.authService.currentRole() !== role ||
      this.contextService.orchardId() !== orchardId
    ) {
      return;
    }

    this.activeTab.set('positions');
    this.isPanelOpen.set(true);

    if (intent.invalidPositionId) {
      this.positionCoordinator.showInvalidDeepLinkPositionHistory();
      return;
    }

    if (intent.subView === 'history' && intent.positionId) {
      await this.positionCoordinator.openHistory(intent.positionId, {
        onLocationResolved: async (resolvedZoneId, resolvedRowId) => {
          await this.syncWorkspaceScopeForHistoryLocation(orchardId, resolvedZoneId, resolvedRowId);
        },
      });
      return;
    }

    if (intent.zoneId && this.zoneCoordinator.allZones().some((z) => z.id === intent.zoneId)) {
      await this.zoneCoordinator.selectZone(intent.zoneId);
      if (this.contextService.orchardId() !== orchardId || this.isDestroyed) {
        return;
      }
      await this.rowCoordinator.setContext(orchardId, intent.zoneId);
      if (this.contextService.orchardId() !== orchardId || this.isDestroyed) {
        return;
      }

      if (intent.rowId) {
        const selectedOk = await this.rowCoordinator.selectRow(intent.rowId);
        if (this.contextService.orchardId() !== orchardId || this.isDestroyed) {
          return;
        }
        if (selectedOk) {
          await this.positionCoordinator.setContext(orchardId, intent.zoneId, intent.rowId);
          if (intent.subView === 'configure') {
            this.positionCoordinator.openConfigure();
          } else if (intent.subView === 'register') {
            this.positionCoordinator.openRegister(
              intent.positionId ? [intent.positionId] : undefined,
            );
          } else if (intent.positionId) {
            this.positionCoordinator.selectPosition(intent.positionId);
          }
          return;
        }
      }

      await this.positionCoordinator.setContext(orchardId, intent.zoneId, null);
      return;
    }

    // Fallback when deep-linked cleanly without zone/row (e.g. "Register Plants" from PlantWorkspace)
    const fallbackZone = this.rowCoordinator.selectedZoneId();
    const fallbackRow = this.rowCoordinator.selectedRowId();
    if (fallbackZone && fallbackRow) {
      await this.positionCoordinator.setContext(orchardId, fallbackZone, fallbackRow);
      if (intent.subView === 'register') {
        this.positionCoordinator.openRegister(intent.positionId ? [intent.positionId] : undefined);
      } else if (intent.subView === 'configure') {
        this.positionCoordinator.openConfigure();
      }
    } else {
      await this.positionCoordinator.setContext(orchardId, fallbackZone ?? null, null);
    }
  }

  /**
   * Synchronizes zone, row, and position map layers after `PlantPositionHistoryDto.location` resolves
   * during a `positionId`-only deep-link into position history.
   *
   * @param {string} orchardId - Active orchard UUID.
   * @param {string} zoneId - Resolved parent zone UUID.
   * @param {string} rowId - Resolved parent planting row UUID.
   * @returns {Promise<void>} Resolves once map layers and coordinator scopes are synchronized.
   */
  private async syncWorkspaceScopeForHistoryLocation(
    orchardId: string,
    zoneId: string,
    rowId: string,
  ): Promise<void> {
    if (this.isDestroyed || this.contextService.orchardId() !== orchardId) {
      return;
    }
    if (
      this.zoneCoordinator.selectedZoneId() !== zoneId &&
      this.zoneCoordinator.allZones().some((z) => z.id === zoneId)
    ) {
      await this.zoneCoordinator.selectZone(zoneId);
    }
    if (this.isDestroyed || this.contextService.orchardId() !== orchardId) {
      return;
    }
    if (this.rowCoordinator.selectedZoneId() !== zoneId) {
      await this.rowCoordinator.setContext(orchardId, zoneId);
    }
    if (this.isDestroyed || this.contextService.orchardId() !== orchardId) {
      return;
    }
    await this.rowCoordinator.selectRow(rowId);
    await this.positionCoordinator.setContext(orchardId, zoneId, rowId, {
      preserveHistoryContext: true,
    });
  }

  /**
   * Initiates deletion of the current selected planting row from the panel with stamped context.
   */
  public onDeleteRow(): void {
    const row = this.rowCoordinator.selectedRowDetail();
    if (
      !row?.id ||
      !row.rowVersion ||
      !this.isWorkspaceSafeForAction() ||
      this.hasUnsavedChanges()
    ) {
      return;
    }
    const orchardId = this.contextService.orchardId();
    const zoneId = this.rowCoordinator.selectedZoneId();
    if (!orchardId || !zoneId) {
      return;
    }
    this.capturedDeleteRowContext = {
      revision: ++this.monotonicTransitionRevision,
      sessionEpoch: this.authService.sessionEpoch(),
      role: this.authService.currentRole(),
      orchardId,
      zoneId,
      rowId: row.id,
      rowName: row.rowName ?? '',
      rowVersion: row.rowVersion,
    };
    this.pendingDeleteRow.set({ ...row });
    this.isDeleteRowDialogOpen.set(true);
  }

  /**
   * Confirms deletion of the pending row, verifying stamped owner, identity, and version before mutation.
   *
   * @returns {Promise<void>}
   */
  public async onConfirmDeleteRow(): Promise<void> {
    const rowToDelete = this.pendingDeleteRow();
    const captured = this.capturedDeleteRowContext;
    this.pendingDeleteRow.set(null);
    this.capturedDeleteRowContext = null;
    this.isDeleteRowDialogOpen.set(false);

    if (
      !rowToDelete?.id ||
      !captured ||
      captured.revision !== this.monotonicTransitionRevision ||
      captured.sessionEpoch !== this.authService.sessionEpoch() ||
      captured.role !== this.authService.currentRole() ||
      captured.orchardId !== this.contextService.orchardId() ||
      captured.zoneId !== this.rowCoordinator.selectedZoneId() ||
      captured.rowId !== rowToDelete.id ||
      captured.rowId !== this.rowCoordinator.selectedRowId() ||
      captured.rowVersion !== this.rowCoordinator.selectedRowDetail()?.rowVersion ||
      !this.isWorkspaceSafeForAction(false)
    ) {
      return;
    }

    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();

    const success = await this.rowCoordinator.deleteCurrentRow();

    if (
      this.isDestroyed ||
      this.authService.sessionEpoch() !== startEpoch ||
      this.authService.currentRole() !== startRole ||
      this.contextService.orchardId() !== startOrchardId
    ) {
      return;
    }

    if (success) {
      this.recordDeletedRowOverlay(rowToDelete.id);
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Success'),
        detail: this.translate.instant('Planting row deleted successfully.'),
      });
      await this.refreshOrchardMapSummarySafely();
      if (this.hasProgressiveSummaryCapability() && this.hasSummaryBoundaryAndRows()) {
        void this.refreshOrchardMapPositionsSafely();
      }
    }
  }

  /**
   * Cancels row deletion confirmation.
   */
  public onCancelDeleteRow(): void {
    this.pendingDeleteRow.set(null);
    this.capturedDeleteRowContext = null;
    this.isDeleteRowDialogOpen.set(false);
  }

  /**
   * Opens cascading confirmation dialog to delete all zones in the orchard and their empty children.
   *
   * @returns {void}
   */
  public onRequestDeleteAllZones(): void {
    const zones = this.boundaryZoneListItems();
    if (
      zones.length === 0 ||
      this.hasActivePlantsInOrchard() ||
      !this.isWorkspaceSafeForAction() ||
      this.hasUnsavedChanges()
    ) {
      return;
    }
    const rowCount = zones.reduce((acc, z) => acc + z.rowCount, 0);
    const emptyPositionCount = this.mapPositionItems().filter((p) => !p.hasPlant).length;
    this.deleteAllZonesError.set(null);
    this.pendingDeleteAllZonesPreview.set({
      zoneCount: zones.length,
      rowCount,
      emptyPositionCount,
    });
    this.isDeleteAllZonesDialogOpen.set(true);
  }

  /**
   * Dismisses the Delete All Zones confirmation dialog when not actively deleting.
   *
   * @returns {void}
   */
  public onCancelDeleteAllZones(): void {
    if (this.isBulkDeletingZones()) {
      return;
    }
    this.isDeleteAllZonesDialogOpen.set(false);
    this.pendingDeleteAllZonesPreview.set(null);
    this.deleteAllZonesError.set(null);
  }

  /**
   * Executes cascading bulk deletion of all zones (rows and empty positions inside first),
   * then reconciles zone/row/position state and map overlays.
   *
   * @returns {Promise<void>}
   */
  public async onConfirmDeleteAllZones(): Promise<void> {
    const orchardId = this.contextService.orchardId();
    if (!orchardId || this.isBulkDeletingZones() || this.hasActivePlantsInOrchard()) {
      return;
    }
    const attempt = ++this.bulkCleanupAttempt;
    const dialog = this.pendingDeleteAllZonesPreview();
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const owns = (): boolean =>
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === orchardId;

    this.incrementRevision();
    this.isBulkDeletingZones.set(true);
    this.deleteAllZonesError.set(null);

    const res = await this.bulkCleanupService.deleteAllZonesInOrchard(orchardId, owns);
    if (!owns()) {
      this.isBulkDeletingZones.set(false);
      return;
    }
    this.isBulkDeletingZones.set(false);

    if (res.ok || res.partialDeleted) {
      this.localZoneMapMode.set(null);
      this.localRowMapMode.set(null);
      this.latestMapValidation.set(null);
      this.rowOverlayRevision++;
      this.positionOverlayRevision++;
      this.rowMutationOverlayById.set(new Map());
      this.rowPositionsOverlayByRowId.set(new Map());
      this.deletedRowIds.set(new Set());
      await this.zoneCoordinator.selectZone(null);
      await this.zoneCoordinator.reloadAllZones();
      await this.rowCoordinator.setContext(orchardId, null);
      await this.positionCoordinator.setContext(orchardId, null, null);
      await this.refreshOrchardMapSummarySafely();
      if (this.hasProgressiveSummaryCapability()) {
        void this.refreshOrchardMapPositionsSafely();
      }
    }

    if (!owns()) {
      return;
    }

    if (!res.ok) {
      if (res.discarded) {
        this.isDeleteAllZonesDialogOpen.set(false);
        this.pendingDeleteAllZonesPreview.set(null);
        return;
      }
      if (res.partialDeleted) {
        this.deleteAllZonesError.set(res.messageKey);
      } else if (!res.globallyHandled) {
        this.modalToast.show({
          key: res.toastKey ?? res.messageKey,
          traceId: res.traceId,
          messages: this.messageService,
          owns: () =>
            owns() &&
            this.pendingDeleteAllZonesPreview() === dialog &&
            attempt === this.bulkCleanupAttempt,
        });
      }
      return;
    }

    this.isDeleteAllZonesDialogOpen.set(false);
    this.pendingDeleteAllZonesPreview.set(null);
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant('All zones deleted successfully.'),
    });
  }

  /**
   * Opens cascading confirmation dialog to delete all planting rows in the currently selected zone.
   *
   * @returns {void}
   */
  public onRequestDeleteAllRowsInZone(): void {
    const zone = this.zoneCoordinator.selectedZone();
    const rows = this.selectedZoneRowListItems();
    const totalRows = Math.max(this.totalRowsCountForSelectedZone(), rows.length);
    if (
      !zone?.id ||
      totalRows === 0 ||
      this.hasActivePlantsInSelectedZone() ||
      !this.isWorkspaceSafeForAction() ||
      this.hasUnsavedChanges()
    ) {
      return;
    }
    const emptyPositionCount = rows.reduce((acc, r) => acc + (r.positionCount - r.plantedCount), 0);
    this.deleteAllZoneRowsError.set(null);
    this.pendingDeleteAllZoneRowsPreview.set({
      zoneId: zone.id,
      zoneName: zone.zoneName ?? '',
      rowCount: totalRows,
      emptyPositionCount,
    });
    this.isDeleteAllZoneRowsDialogOpen.set(true);
  }

  /**
   * Dismisses the Delete All Rows dialog when not actively deleting.
   *
   * @returns {void}
   */
  public onCancelDeleteAllRowsInZone(): void {
    if (this.isBulkDeletingZoneRows()) {
      return;
    }
    this.isDeleteAllZoneRowsDialogOpen.set(false);
    this.pendingDeleteAllZoneRowsPreview.set(null);
    this.deleteAllZoneRowsError.set(null);
  }

  /**
   * Executes cascading bulk deletion of all planting rows (clearing empty positions first) inside
   * the selected zone, then refreshes zone, row, position, and map summaries.
   *
   * @returns {Promise<void>}
   */
  public async onConfirmDeleteAllRowsInZone(): Promise<void> {
    const preview = this.pendingDeleteAllZoneRowsPreview();
    const orchardId = this.contextService.orchardId();
    if (!preview || !orchardId || this.isBulkDeletingZoneRows()) {
      return;
    }
    const attempt = ++this.bulkCleanupAttempt;
    const dialog = this.pendingDeleteAllZoneRowsPreview();
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const owns = (): boolean =>
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === orchardId;

    const deletedIdsCandidate = this.selectedZoneRowListItems().map((r) => r.id);
    this.incrementRevision();
    this.isBulkDeletingZoneRows.set(true);
    this.deleteAllZoneRowsError.set(null);

    const res = await this.bulkCleanupService.deleteAllRowsInZone(orchardId, preview.zoneId, owns);
    if (!owns()) {
      this.isBulkDeletingZoneRows.set(false);
      return;
    }
    this.isBulkDeletingZoneRows.set(false);

    if (res.ok || res.partialDeleted) {
      if (res.ok) {
        for (const rowId of deletedIdsCandidate) {
          this.recordDeletedRowOverlay(rowId);
        }
      }
      await this.zoneCoordinator.reloadAllZones();
      if (this.rowCoordinator.selectedZoneId() === preview.zoneId) {
        await this.rowCoordinator.setContext(orchardId, preview.zoneId);
      }
      if (this.positionCoordinator.selectedZoneId() === preview.zoneId) {
        await this.positionCoordinator.setContext(orchardId, preview.zoneId, null);
      }
      await this.refreshOrchardMapSummarySafely();
      if (this.hasProgressiveSummaryCapability()) {
        void this.refreshOrchardMapPositionsSafely();
      }
    }

    if (!owns()) {
      return;
    }

    if (!res.ok) {
      if (res.discarded) {
        this.isDeleteAllZoneRowsDialogOpen.set(false);
        this.pendingDeleteAllZoneRowsPreview.set(null);
        return;
      }
      if (res.partialDeleted) {
        this.deleteAllZoneRowsError.set(res.messageKey);
      } else if (!res.globallyHandled) {
        this.modalToast.show({
          key: res.toastKey ?? res.messageKey,
          traceId: res.traceId,
          messages: this.messageService,
          owns: () =>
            owns() &&
            this.pendingDeleteAllZoneRowsPreview() === dialog &&
            attempt === this.bulkCleanupAttempt,
        });
      }
      return;
    }

    this.isDeleteAllZoneRowsDialogOpen.set(false);
    this.pendingDeleteAllZoneRowsPreview.set(null);
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant('All planting rows in zone deleted successfully.'),
    });
  }

  /**
   * Opens confirmation dialog from the Planting Row panel to clear all empty/historical
   * plant positions belonging to the currently selected row.
   *
   * @returns {void}
   */
  public onRequestClearPositionsFromRow(): void {
    const row = this.rowCoordinator.selectedRowDetail();
    const zoneId = row?.zoneId ?? this.rowCoordinator.selectedZoneId();
    const positions = this.selectedRowPositionListItems();
    if (
      !row?.id ||
      !zoneId ||
      positions.length === 0 ||
      this.hasActivePlantsInSelectedRow() ||
      !this.isWorkspaceSafeForAction() ||
      this.hasUnsavedChanges()
    ) {
      return;
    }
    this.clearRowPositionsError.set(null);
    this.pendingClearRowPositionsPreview.set({
      zoneId,
      rowId: row.id,
      rowName: row.rowName ?? '',
      rowVersion: row.rowVersion ?? null,
      positionCount: positions.length,
    });
    this.isClearRowPositionsDialogOpen.set(true);
  }

  /**
   * Dismisses the Clear Row Positions dialog when not actively clearing.
   *
   * @returns {void}
   */
  public onCancelClearPositionsFromRow(): void {
    if (this.isBulkClearingRowPositions()) {
      return;
    }
    this.isClearRowPositionsDialogOpen.set(false);
    this.pendingClearRowPositionsPreview.set(null);
    this.clearRowPositionsError.set(null);
  }

  /**
   * Clears all empty/historical plant positions on the targeted row and refreshes row detail
   * concurrency tokens plus map summary overlays.
   *
   * @returns {Promise<void>}
   */
  public async onConfirmClearPositionsFromRow(): Promise<void> {
    const preview = this.pendingClearRowPositionsPreview();
    const orchardId = this.contextService.orchardId();
    if (!preview || !orchardId || this.isBulkClearingRowPositions()) {
      return;
    }
    const attempt = ++this.bulkCleanupAttempt;
    const dialog = this.pendingClearRowPositionsPreview();
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const owns = (): boolean =>
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === orchardId;

    this.incrementRevision();
    this.isBulkClearingRowPositions.set(true);
    this.clearRowPositionsError.set(null);

    const res = await this.bulkCleanupService.clearAllPositionsInRow(
      orchardId,
      preview.zoneId,
      preview.rowId,
      preview.rowVersion,
      owns,
    );
    if (!owns()) {
      this.isBulkClearingRowPositions.set(false);
      return;
    }
    this.isBulkClearingRowPositions.set(false);

    if (!res.ok) {
      if (res.discarded) {
        this.isClearRowPositionsDialogOpen.set(false);
        this.pendingClearRowPositionsPreview.set(null);
        return;
      }
      if (res.partialDeleted) {
        this.clearRowPositionsError.set(res.messageKey);
      } else if (!res.globallyHandled) {
        this.modalToast.show({
          key: res.toastKey ?? res.messageKey,
          traceId: res.traceId,
          messages: this.messageService,
          owns: () =>
            owns() &&
            this.pendingClearRowPositionsPreview() === dialog &&
            attempt === this.bulkCleanupAttempt,
        });
      }
      return;
    }

    this.positionOverlayRevision++;
    this.rowPositionsOverlayByRowId.update((prev) => {
      const next = new Map(prev);
      next.set(preview.rowId, []);
      return next;
    });

    if (this.rowCoordinator.selectedRowId() === preview.rowId) {
      await this.rowCoordinator.retryLoadDetail();
    }
    if (this.positionCoordinator.selectedRowId() === preview.rowId) {
      await this.positionCoordinator.reloadPositions();
    }
    if (this.hasProgressiveSummaryCapability()) {
      void this.refreshOrchardMapPositionsSafely();
    } else {
      void this.refreshOrchardMapSummarySafely();
    }

    this.isClearRowPositionsDialogOpen.set(false);
    this.pendingClearRowPositionsPreview.set(null);
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant('Cleared all plant positions on this planting row.'),
    });
  }

  /**
   * Undoes the last vertex modification.
   */
  public onUndoRow(): void {
    this.incrementRevision();
    this.rowCoordinator.undo();
    if (this.rowCoordinator.mode() === 'CREATE') {
      this.localRowMapMode.set(
        this.rowCoordinator.draftCanonical().length >= 2 ? 'modify' : 'draw-line',
      );
    }
  }

  /**
   * Selects a specific vertex in the canonical list, or null for deselect / new vertex.
   *
   * @param {number | null} index - Vertex index, or null.
   */
  public onSelectRowVertex(index: number | null): void {
    this.incrementRevision();
    this.rowCoordinator.selectVertex(index);
  }

  /**
   * Reconciles or reloads row state according to current failure state (UNKNOWN vs CONFLICT vs DETAIL ERROR vs normal).
   * Note: UNKNOWN outcome reload only reconciles observation; DOES NOT auto-accept observed state.
   *
   * @returns {Promise<void>}
   */
  public async onReloadRow(): Promise<void> {
    const startEpoch = this.authService.sessionEpoch();
    const startRole = this.authService.currentRole();
    const startOrchardId = this.contextService.orchardId();
    let refreshed = true;
    const state = this.rowCoordinator.saveState();
    if (state === 'UNKNOWN_OUTCOME_LOCKED') {
      refreshed = await this.rowCoordinator.reconcileUnknown();
    } else if (state === 'CONFLICT_409') {
      refreshed = await this.rowCoordinator.reloadLatestForConflict();
    } else if (this.rowCoordinator.detailError() && this.rowCoordinator.selectedRowId()) {
      refreshed = await this.rowCoordinator.retryLoadDetail();
    } else {
      await this.rowCoordinator.retryLoadRows();
    }
    if (
      refreshed &&
      !this.isDestroyed &&
      this.authService.sessionEpoch() === startEpoch &&
      this.authService.currentRole() === startRole &&
      this.contextService.orchardId() === startOrchardId &&
      !this.rowCoordinator.rowsError()
    ) {
      await this.refreshOrchardMapSummarySafely();
    }
  }

  /**
   * Accepts the observed state after explicit user review of an UNKNOWN_OUTCOME_LOCKED observation.
   *
   * @param {string} [observationId] - Optional observation ID being accepted.
   */
  public onAcceptObservedRowState(observationId?: string): void {
    if (this.rowCoordinator.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      this.incrementRevision();
      this.rowCoordinator.acceptObservedState(observationId);
    }
  }

  /**
   * Discards the local working draft in UNKNOWN state while preserving locked server state.
   */
  public onDiscardObservedRowState(): void {
    if (this.rowCoordinator.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      this.incrementRevision();
      this.rowCoordinator.discardUnknown();
    }
  }

  /**
   * Confirms conflict draft, adopting the server's version while keeping local polyline draft.
   *
   * @param {string} [observationId] - Optional observation ID being confirmed.
   */
  public onConfirmConflictDraftRow(observationId?: string): void {
    if (this.rowCoordinator.saveState() === 'CONFLICT_409' || this.rowConflictObservation()) {
      this.incrementRevision();
      this.rowCoordinator.confirmConflictDraft(observationId);
    }
  }

  /**
   * Accepts the observed server state from a 409 conflict, discarding local draft.
   *
   * @param {string} [observationId] - Optional observation ID being accepted.
   */
  public onAcceptConflictObservedStateRow(observationId?: string): void {
    if (this.rowCoordinator.saveState() === 'CONFLICT_409' || this.rowConflictObservation()) {
      this.incrementRevision();
      this.rowCoordinator.acceptConflictObservedState(observationId);
    }
  }

  /**
   * Programmatically finishes drawing the active row polyline on the map and switches to modify mode
   * only when geometry has >= 2 vertices.
   */
  public onFinishRowDraw(): void {
    this.mapEditor()?.finishActiveDraw();
    const vertices = this.rowCoordinator.draftCanonical();
    if (vertices.length >= 2) {
      this.localRowMapMode.set('modify');
    }
    this.incrementRevision();
  }

  /**
   * Deletes a vertex selected in the row panel.
   *
   * @param {number} index - Vertex index to delete.
   */
  public onDeleteRowVertex(index: number): void {
    this.incrementRevision();
    this.rowCoordinator.deleteVertex(index);
  }

  /**
   * Clears draft row geometry during creation so user can redraw the line on the map.
   */
  public onRedrawRow(): void {
    if (this.activeTab() !== 'rows' || this.rowCoordinator.mode() !== 'CREATE') {
      return;
    }
    this.incrementRevision();
    this.rowCoordinator.clearDraftForRedraw();
    this.localRowMapMode.set('draw-line');
  }

  /**
   * Changes active zone in planting row mode, syncing Zone Coordinator selection as well.
   *
   * @param {string} zoneId - The selected zone UUID.
   */
  public onSelectRowZone(zoneId: string): void {
    const currentZone = this.rowCoordinator.selectedZoneId();
    if (!zoneId || zoneId === currentZone) {
      return;
    }
    this.requestTransitionWithSafety(async () => {
      this.incrementRevision();
      const startEpoch = this.authService.sessionEpoch();
      const startRole = this.authService.currentRole();
      const startOrchardId = this.currentOrchardId();
      if (!startOrchardId) {
        return;
      }
      await this.zoneCoordinator.selectZone(zoneId);
      if (
        this.isDestroyed ||
        this.authService.sessionEpoch() !== startEpoch ||
        this.authService.currentRole() !== startRole ||
        this.currentOrchardId() !== startOrchardId ||
        !this.isWorkspaceSafeForAdmission(false) ||
        this.zoneCoordinator.selectedZoneId() !== zoneId ||
        this.zoneCoordinator.selectedZone() === null ||
        this.zoneCoordinator.detailError() !== null
      ) {
        return;
      }
      await this.rowCoordinator.setContext(startOrchardId, zoneId);
    });
  }

  /**
   * Retries loading planting rows after a rows loading error.
   *
   * @returns {Promise<void>}
   */
  public async onRetryLoadRows(): Promise<void> {
    await this.rowCoordinator.retryLoadRows();
  }

  /**
   * Retries loading planting row detail after a detail loading error.
   *
   * @returns {Promise<void>}
   */
  public async onRetryLoadDetail(): Promise<void> {
    await this.rowCoordinator.retryLoadDetail();
  }

  /**
   * Checks whether the injected context service exposes orchard map summary state and fetch.
   * Preserves graceful fallback when unit tests stub OrchardContextService minimally.
   *
   * @returns {boolean} True when summary capability is available.
   */
  private hasSummaryCapability(): boolean {
    return typeof this.contextService.refreshMapSummary === 'function';
  }

  /**
   * Checks whether the context service supports progressive summary loading
   * (`refreshMapBaseSummary` + background `refreshMapPositionsSummary`).
   *
   * @returns {boolean} True when progressive two-phase summary methods are available.
   */
  private hasProgressiveSummaryCapability(): boolean {
    return (
      typeof this.contextService.refreshMapBaseSummary === 'function' &&
      typeof this.contextService.refreshMapPositionsSummary === 'function'
    );
  }

  /**
   * Reads settled orchard map summary DTO when available.
   *
   * @returns {OrchardMapDto | null} Summary DTO or null.
   */
  private readMapSummary(): OrchardMapDto | null {
    return typeof this.contextService.mapSummary === 'function'
      ? this.contextService.mapSummary()
      : null;
  }

  /**
   * Reads whether orchard map summary fetch has settled for the active orchard.
   *
   * @returns {boolean} True if settled.
   */
  private isMapSummarySettled(): boolean {
    return typeof this.contextService.isMapSummarySettled === 'function'
      ? this.contextService.isMapSummarySettled()
      : false;
  }

  /**
   * Reads whether orchard map positions summary has settled for the active orchard.
   *
   * @returns {boolean} True if settled cleanly or when progressive capability is absent and summary settled.
   */
  private isMapPositionsSettled(): boolean {
    return typeof this.contextService.isMapPositionsSettled === 'function'
      ? this.contextService.isMapPositionsSettled()
      : this.isMapSummarySettled();
  }

  /**
   * Reads whether orchard map summary fetch is currently in flight.
   *
   * @returns {boolean} True when summary fetch is in flight.
   */
  private isMapSummaryLoading(): boolean {
    return typeof this.contextService.isMapSummaryLoading === 'function'
      ? this.contextService.isMapSummaryLoading()
      : false;
  }

  /**
   * Reads whether orchard map `Positions` summary fetch is currently in flight.
   *
   * @returns {boolean} True when positions summary fetch is in flight.
   */
  private isMapPositionsLoading(): boolean {
    return typeof this.contextService.isMapPositionsLoading === 'function'
      ? this.contextService.isMapPositionsLoading()
      : this.isMapSummaryLoading();
  }

  /**
   * Reads orchard map summary fetch error if present.
   *
   * @returns {string | null} Error message or null.
   */
  private readMapSummaryError(): string | null {
    return typeof this.contextService.mapSummaryError === 'function'
      ? this.contextService.mapSummaryError()
      : null;
  }

  /**
   * Reads orchard map `Positions` summary fetch error if present.
   *
   * @returns {string | null} Error message key or null.
   */
  private readMapPositionsError(): string | null {
    return typeof this.contextService.mapPositionsError === 'function'
      ? this.contextService.mapPositionsError()
      : this.readMapSummaryError();
  }

  /**
   * Determines whether orchard map summary reflects settled error-free backend truth.
   *
   * @returns {boolean} True when authoritative summary data is available.
   */
  private isSummarySettledAuthoritative(): boolean {
    return (
      this.hasSummaryCapability() &&
      this.contextService.orchardId() !== null &&
      this.isMapSummarySettled() &&
      this.readMapSummaryError() === null &&
      this.readMapSummary() !== null
    );
  }

  /**
   * Checks whether the active summary includes a configured boundary and at least one planting row.
   *
   * @returns {boolean} True when summary reports both boundary and rows.
   */
  private hasSummaryBoundaryAndRows(): boolean {
    const summary = this.readMapSummary();
    return Boolean(summary?.hasBoundary) && (summary?.rows?.length ?? 0) > 0;
  }

  /**
   * Checks whether background `Positions` summary refresh should be triggered after Phase 1 bootstrap.
   *
   * @param {string} orchardId - Expected orchard UUID.
   * @param {number} gen - Bootstrap revision token.
   * @param {number} epoch - Session epoch token.
   * @param {string | null} role - Session role.
   * @returns {boolean} True when background `Positions` fetch is safe and needed.
   */
  private shouldTriggerPositionsSummaryRefresh(
    orchardId: string,
    gen: number,
    epoch: number,
    role: string | null,
  ): boolean {
    return (
      !this.isDestroyed &&
      gen === this.bootstrapRevision() &&
      this.authService.sessionEpoch() === epoch &&
      this.authService.currentRole() === role &&
      this.authService.sessionState() === 'authenticated' &&
      this.contextService.orchardId() === orchardId &&
      this.hasProgressiveSummaryCapability() &&
      this.hasSummaryBoundaryAndRows()
    );
  }

  /**
   * Refreshes fast structural orchard summary (`Boundary`, `Zones`, `Rows`) without blocking on `Positions`
   * and clears superseded row overlays when no newer row mutation occurred in-flight.
   *
   * @returns {Promise<void>}
   */
  private async refreshOrchardMapBaseSummarySafely(): Promise<void> {
    if (!this.hasProgressiveSummaryCapability()) {
      await this.refreshOrchardMapSummarySafely();
      return;
    }
    const startRevision = this.rowOverlayRevision;
    const startOrchardId = this.contextService.orchardId();
    await this.contextService.refreshMapBaseSummary();
    if (
      !this.isDestroyed &&
      this.contextService.orchardId() === startOrchardId &&
      this.readMapSummaryError() === null &&
      this.rowOverlayRevision === startRevision
    ) {
      this.rowMutationOverlayById.set(new Map());
      this.deletedRowIds.set(new Set());
    }
  }

  /**
   * Refreshes background `Positions` summary layer and clears superseded local position overlays
   * when no newer position mutation occurred during the request.
   *
   * @returns {Promise<void>}
   */
  private async refreshOrchardMapPositionsSafely(): Promise<void> {
    if (!this.hasProgressiveSummaryCapability()) {
      return;
    }
    const startPositionRevision = this.positionOverlayRevision;
    const startOrchardId = this.contextService.orchardId();
    await this.contextService.refreshMapPositionsSummary();
    if (
      !this.isDestroyed &&
      this.contextService.orchardId() === startOrchardId &&
      this.readMapPositionsError() === null &&
      this.positionOverlayRevision === startPositionRevision
    ) {
      this.rowPositionsOverlayByRowId.set(new Map());
    }
  }

  /**
   * Refreshes orchard-wide map summary (delegating to fast base summary when progressive loading is available)
   * and clears superseded local overlays only if no newer mutation occurred during the request.
   *
   * @returns {Promise<void>}
   */
  private async refreshOrchardMapSummarySafely(): Promise<void> {
    if (this.hasProgressiveSummaryCapability()) {
      await this.refreshOrchardMapBaseSummarySafely();
      return;
    }
    if (!this.hasSummaryCapability()) {
      return;
    }
    const startRevision = this.rowOverlayRevision;
    const startPositionRevision = this.positionOverlayRevision;
    const startOrchardId = this.contextService.orchardId();
    await this.contextService.refreshMapSummary();
    if (
      !this.isDestroyed &&
      this.contextService.orchardId() === startOrchardId &&
      this.readMapSummaryError() === null
    ) {
      if (this.rowOverlayRevision === startRevision) {
        this.rowMutationOverlayById.set(new Map());
        this.deletedRowIds.set(new Set());
      }
      if (this.positionOverlayRevision === startPositionRevision) {
        this.rowPositionsOverlayByRowId.set(new Map());
      }
    }
  }

  /**
   * Records recently saved row geometries in a local overlay until the next clean summary refresh.
   */
  private recordSavedRowOverlay(): void {
    this.rowOverlayRevision++;
    const nextOverlay = new Map(this.rowMutationOverlayById());
    const nextDeleted = new Set(this.deletedRowIds());
    for (const rawRow of this.rowCoordinator.rows()) {
      const item = mapPlantingRowDtoToRowItemModel(rawRow);
      if (item) {
        nextOverlay.set(item.id, item);
        nextDeleted.delete(item.id);
      }
    }
    const detail = this.rowCoordinator.selectedRowDetail();
    if (detail) {
      const detailItem = mapPlantingRowDtoToRowItemModel(detail);
      if (detailItem) {
        nextOverlay.set(detailItem.id, detailItem);
        nextDeleted.delete(detailItem.id);
      }
    }
    this.rowMutationOverlayById.set(nextOverlay);
    this.deletedRowIds.set(nextDeleted);
  }

  /**
   * Immediately hides a deleted row on the map until the next clean summary refresh.
   *
   * @param {string} rowId - Deleted row identifier.
   */
  private recordDeletedRowOverlay(rowId: string): void {
    this.rowOverlayRevision++;
    this.positionOverlayRevision++;
    this.deletedRowIds.update((prev) => {
      const next = new Set(prev);
      next.add(rowId);
      return next;
    });
    this.rowMutationOverlayById.update((prev) => {
      if (!prev.has(rowId)) {
        return prev;
      }
      const next = new Map(prev);
      next.delete(rowId);
      return next;
    });
    this.rowPositionsOverlayByRowId.update((prev) => {
      if (!prev.has(rowId)) {
        return prev;
      }
      const next = new Map(prev);
      next.delete(rowId);
      return next;
    });
  }

  /**
   * Redirects direct empty ?mode=zones, ?mode=rows, or ?mode=positions navigation back to ?mode=boundary
   * with replaceUrl: true so browser Back skips invalid empty routes.
   */
  private redirectToBoundaryMode(): void {
    if (this.isRedirectingToBoundary || this.activeTab() === 'boundary') {
      return;
    }
    const fromTab = this.activeTab();
    this.isRedirectingToBoundary = true;
    this.applyCommittedMode('boundary');
    if (fromTab === 'positions') {
      this.messageService.add({
        severity: 'info',
        summary: this.translate.instant('Boundary required'),
        detail: this.translate.instant(
          'Configure the orchard boundary and zones first before managing plant positions.',
        ),
      });
    }
    if (
      this.contextService.isReady() &&
      this.isBoundarySettledCleanly() &&
      !this.hasBoundaryData()
    ) {
      this.isPanelOpen.set(true);
    }
    this.routeQueryMode.set('boundary');
    void this.router
      .navigate([ROUTE_LINKS.orchardMap.router], {
        queryParams: { mode: 'boundary' },
        replaceUrl: true,
      })
      .finally(() => {
        this.isRedirectingToBoundary = false;
      });
  }
}
