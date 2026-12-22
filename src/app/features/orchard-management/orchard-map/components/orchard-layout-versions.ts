import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterChangePayload,
  FilterField,
} from '@shared/components/app-filter/models/filter.model';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { OrchardLayoutVersionDetailResponse as OrchardLayoutVersionDetailDto } from '@api/models/orchard-layout-version-detail-response';
import { OrchardLayoutVersionSummaryResponse as OrchardLayoutVersionSummaryDto } from '@api/models/orchard-layout-version-summary-response';
import { VersionedPositionDetailResponse as VersionedPositionDetailDto } from '@api/models/versioned-position-detail-response';
import { VersionedRowDetailResponse as VersionedRowDetailDto } from '@api/models/versioned-row-detail-response';
import { VersionedZoneDetailResponse as VersionedZoneDetailDto } from '@api/models/versioned-zone-detail-response';
import { ThemeService } from '@core/theme/theme.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { MapViewportChrome } from '@shared/components/app-map-viewport-chrome/map-viewport-chrome';
import {
  ZONE_MAP_SNAPSHOT_LOADER,
  ZoneMapAttributionSegment,
} from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import type { EventsKey } from 'ol/events';
import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable';
import { fromLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import View from 'ol/View';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import { MapSurface, Position2D } from '../models/orchard-geo.model';
import {
  CopyVersionZoneLayoutIntent,
  LayoutVersionSourceFilter,
} from '../models/orchard-layout-version.model';
import { OrchardLayoutVersionService } from '../services/orchard-layout-version.service';
import {
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';
import {
  extractGeoJsonLineCoordinates,
  extractGeoJsonPointCoordinate,
  extractGeoJsonPolygonRings,
  isSystemLayoutVersion,
  resolveLayoutVersionSourceLabelKey,
  resolveVersionedPositionMarkerTheme,
  validateLayoutVersionForm,
} from '../utils/orchard-layout-version.util';
import {
  attachPreviewSatelliteLayer,
  CanonicalPreviewPositionKind,
  canRenderOpenLayersCanvas,
  computeLonLatBoundsExtent,
  createCanonicalBoundaryStyles,
  createCanonicalPositionStyles,
  createCanonicalRowStyles,
  createCanonicalZoneStyles,
  fitExtentLonLatOnMap,
  resolvePreviewMapSurface,
  SatelliteLayerHandle,
  zoomPreviewMap,
} from '../utils/orchard-ol-preview.util';

const FALLBACK_CENTER: Position2D = [106.68, 10.77];
const DEFAULT_PAGE_SIZE = 8;

function resolveVersionedPositionKind(
  plant: VersionedPositionDetailDto['plantAtCapture'],
  historicalPlantCount: number,
): CanonicalPreviewPositionKind {
  if (!plant) {
    return historicalPlantCount > 0 ? 'historyEmpty' : 'empty';
  }
  if (plant.lifecycleStatus === 'Dead') {
    return 'dead';
  }
  if (plant.lifecycleStatus === 'Removed') {
    return 'removed';
  }
  return 'occupied';
}

function isCanonicalPositionKind(val: unknown): val is CanonicalPreviewPositionKind {
  return (
    val === 'occupied' ||
    val === 'empty' ||
    val === 'historyEmpty' ||
    val === 'dead' ||
    val === 'removed' ||
    val === 'preview' ||
    val === 'relocateTarget'
  );
}

type VersionFeatureMeta =
  | { readonly kind: 'zone'; readonly zoneId: string }
  | { readonly kind: 'row'; readonly zoneId: string; readonly rowId: string }
  | {
      readonly kind: 'position';
      readonly zoneId: string;
      readonly rowId: string;
      readonly positionId: string;
    };

function isVersionFeatureMeta(val: unknown): val is VersionFeatureMeta {
  if (typeof val !== 'object' || val === null || !('kind' in val)) {
    return false;
  }
  const kind = val.kind;
  if (kind === 'zone') {
    return 'zoneId' in val && typeof val.zoneId === 'string';
  }
  if (kind === 'row') {
    return (
      'zoneId' in val &&
      typeof val.zoneId === 'string' &&
      'rowId' in val &&
      typeof val.rowId === 'string'
    );
  }
  if (kind === 'position') {
    return (
      'zoneId' in val &&
      typeof val.zoneId === 'string' &&
      'rowId' in val &&
      typeof val.rowId === 'string' &&
      'positionId' in val &&
      typeof val.positionId === 'string'
    );
  }
  return false;
}

/**
 * Full-featured interactive manager and inspector for Orchard Layout Versions:
 * capture manual snapshots (optionally tagged to a crop season), filter & paginate history,
 * edit/delete manual snapshots, inspect historical maps & plant captures, deep-link to
 * deleted/live position history, and copy saved zone layouts into live empty zones.
 */
@Component({
  selector: 'app-orchard-layout-versions',
  standalone: true,
  imports: [
    AppFilterComponent,
    CommonModule,
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DialogModule,
    ModalFocus,
    InputTextModule,
    MessageModule,
    SelectModule,
    TagModule,
    TextareaModule,
    Tooltip,
    AppFormLabelComponent,
    MapViewportChrome,
  ],
  templateUrl: './orchard-layout-versions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardLayoutVersionsComponent {
  protected readonly orchardPlantsUrl = ROUTE_LINKS.orchardPlants.router;
  private readonly versionService = inject(OrchardLayoutVersionService);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly localMessages = inject(MessageService, { optional: true });
  private readonly tileLoader = inject(ZONE_MAP_SNAPSHOT_LOADER, { optional: true });
  private readonly themeService = inject(ThemeService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = model<boolean>(false);
  readonly orchardId = input<string | null>(null);
  readonly isOwner = input<boolean>(false);
  readonly hasEmptyLiveZones = input<boolean>(false);

  readonly copyZoneLayout = output<CopyVersionZoneLayoutIntent>();
  readonly viewLivePositionHistory = output<string>();

  // List, filter & pagination state
  readonly pageNumber = signal<number>(1);
  readonly pageSize = signal<number>(DEFAULT_PAGE_SIZE);
  readonly totalCount = signal<number>(0);
  readonly totalPages = signal<number>(0);
  readonly sourceFilter = signal<LayoutVersionSourceFilter>('All');
  readonly cropSeasonFilterId = signal<string | null>(null);
  readonly cropSeasons = signal<readonly CropSeasonSummaryDto[]>([]);
  readonly versions = signal<readonly OrchardLayoutVersionSummaryDto[]>([]);
  readonly listLoading = signal<boolean>(false);
  readonly listError = signal<string | null>(null);
  protected readonly failedPage = signal<number>(1);
  readonly listTraceId = signal<string | null>(null);

  // Selected version detail & hierarchical inspector state
  readonly selectedVersionId = signal<string | null>(null);
  readonly versionDetail = signal<OrchardLayoutVersionDetailDto | null>(null);
  readonly detailLoading = signal<boolean>(false);
  readonly detailError = signal<string | null>(null);
  readonly detailTraceId = signal<string | null>(null);
  readonly selectedZoneId = signal<string | null>(null);
  readonly selectedRowId = signal<string | null>(null);
  readonly selectedPositionId = signal<string | null>(null);

  // Manual snapshot creation state
  readonly isCreateFormOpen = signal<boolean>(false);
  readonly createVersionName = signal<string>('');
  readonly createCropSeasonId = signal<string | null>(null);
  readonly createNotes = signal<string>('');
  readonly createNameError = signal<string | null>(null);
  readonly createNotesError = signal<string | null>(null);
  readonly creating = signal<boolean>(false);

  // Metadata edit state
  readonly editingVersionId = signal<string | null>(null);
  readonly editVersionName = signal<string>('');
  readonly editNotes = signal<string>('');
  readonly editNameError = signal<string | null>(null);
  readonly editNotesError = signal<string | null>(null);
  readonly updating = signal<boolean>(false);

  // Delete confirmation state
  readonly pendingDeleteVersion = signal<OrchardLayoutVersionSummaryDto | null>(null);
  readonly deleting = signal<boolean>(false);

  // OpenLayers satellite preview state
  readonly isSatelliteActive = signal<boolean>(false);
  readonly isTilesEnabled = signal<boolean>(true);
  readonly satelliteAttribution = signal<readonly ZoneMapAttributionSegment[]>([]);
  readonly mapSurface = computed<MapSurface>(() =>
    resolvePreviewMapSurface(
      this.isSatelliteActive(),
      this.isTilesEnabled(),
      this.themeService.isDark(),
    ),
  );

  private readonly dialogShown = signal<boolean>(false);
  private readonly mapViewport = viewChild<ElementRef<HTMLDivElement>>('versionMapViewport');

  private destroyed = false;
  private wasVisible = false;
  private listToken = 0;
  private detailToken = 0;
  private seasonsToken = 0;
  private mutationToken = 0;
  private initialFitApplied = false;
  private mapInstance: Map | null = null;
  private clickEventKey: EventsKey | null = null;
  private satelliteHandle: SatelliteLayerHandle | null = null;
  private boundarySource: VectorSource<Feature<Polygon>> | null = null;
  private zonesSource: VectorSource<Feature<Polygon>> | null = null;
  private rowsSource: VectorSource<Feature<LineString>> | null = null;
  private positionsSource: VectorSource<Feature<Point>> | null = null;
  private boundaryLayer: VectorLayer<VectorSource<Feature<Polygon>>> | null = null;
  private zonesLayer: VectorLayer<VectorSource<Feature<Polygon>>> | null = null;
  private rowsLayer: VectorLayer<VectorSource<Feature<LineString>>> | null = null;
  private positionsLayer: VectorLayer<VectorSource<Feature<Point>>> | null = null;
  private resizeObserver: ResizeObserver | null = null;

  readonly filterValues = computed(() => ({
    source: this.sourceFilter() === 'All' ? null : this.sourceFilter(),
    season: this.cropSeasonFilterId(),
  }));
  readonly filterFields = computed<readonly FilterField[]>(() => [
    {
      key: 'source',
      inputId: 'version-source-filter',
      type: 'select',
      labelKey: 'Snapshot Type',
      allLabelKey: 'All version types',
      options: [
        { value: 'Manual', labelKey: 'Manual' },
        { value: 'AutoBeforeRelocate', labelKey: 'Auto backup (before relocate)' },
        { value: 'CropSeasonClosed', labelKey: 'Crop season closed' },
      ],
    },
    {
      key: 'season',
      inputId: 'version-season-filter',
      type: 'select',
      labelKey: 'Crop Season',
      allLabelKey: 'All crop seasons',
      options: this.cropSeasons()
        .filter((season): season is CropSeasonSummaryDto & { id: string } => Boolean(season.id))
        .map((season) => ({
          value: season.id,
          labelKey: '',
          label: season.zoneName
            ? (season.seasonName ?? season.id) + ' (' + season.zoneName + ')'
            : (season.seasonName ?? season.id),
        })),
    },
  ]);

  readonly createCropSeasonOptions = computed<
    { readonly id: string | null; readonly label: string }[]
  >(() => [
    { id: null, label: this.translate.instant('None (standalone snapshot)') },
    ...this.cropSeasons()
      .filter((s): s is CropSeasonSummaryDto & { id: string } => Boolean(s.id))
      .map((s) => ({
        id: s.id,
        label: s.zoneName ? `${s.seasonName ?? s.id} (${s.zoneName})` : (s.seasonName ?? s.id),
      })),
  ]);

  readonly selectedZone = computed<VersionedZoneDetailDto | null>(() => {
    const detail = this.versionDetail();
    const zoneId = this.selectedZoneId();
    if (!detail || !zoneId) {
      return null;
    }
    return detail.zones.find((z) => z.originalZoneId === zoneId) ?? null;
  });

  readonly selectedRow = computed<VersionedRowDetailDto | null>(() => {
    const zone = this.selectedZone();
    const rowId = this.selectedRowId();
    if (!zone || !rowId) {
      return null;
    }
    return zone.rows.find((r) => r.originalRowId === rowId) ?? null;
  });

  readonly selectedPosition = computed<VersionedPositionDetailDto | null>(() => {
    const row = this.selectedRow();
    const positionId = this.selectedPositionId();
    if (!row || !positionId) {
      return null;
    }
    return row.positions.find((p) => p.originalPositionId === positionId) ?? null;
  });

  readonly selectedPositionTheme = computed(() => {
    const pos = this.selectedPosition();
    return resolveVersionedPositionMarkerTheme(pos?.plantAtCapture, pos?.historicalPlantCount ?? 0);
  });

  isSystemVersion(sourceType: string | null | undefined): boolean {
    return isSystemLayoutVersion(sourceType);
  }

  sourceLabelKey(sourceType: string | null | undefined): string {
    return resolveLayoutVersionSourceLabelKey(sourceType);
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.destroyMap();
    });

    effect(() => {
      const isVisible = this.visible();
      untracked(() => {
        if (isVisible && !this.wasVisible) {
          this.wasVisible = true;
          this.initializeOnOpen();
        } else if (!isVisible && this.wasVisible) {
          this.wasVisible = false;
          this.dialogShown.set(false);
          this.destroyMap();
        }
      });
    });

    effect(() => {
      const shown = this.dialogShown();
      const viewport = this.mapViewport()?.nativeElement ?? null;
      const detail = this.versionDetail();
      this.selectedZoneId();
      this.selectedRowId();
      this.selectedPositionId();
      untracked(() => {
        if (!shown || !viewport || !canRenderOpenLayersCanvas()) {
          return;
        }
        if (!this.mapInstance) {
          this.initMap(viewport);
        }
        this.syncMapFeatures(detail);
      });
    });

    effect(() => {
      this.mapSurface();
      this.boundaryLayer?.changed();
      this.zonesLayer?.changed();
      this.rowsLayer?.changed();
      this.positionsLayer?.changed();
    });
  }

  onVisibleChange(nextVisible: boolean): void {
    if (!nextVisible && (this.creating() || this.updating() || this.deleting())) {
      return;
    }
    this.visible.set(nextVisible);
  }

  onDialogShown(): void {
    this.dialogShown.set(true);
    this.mapInstance?.updateSize();
    this.fitExtent();
  }

  onDialogHidden(): void {
    this.dialogShown.set(false);
    if (!this.creating()) {
      this.isCreateFormOpen.set(false);
    }
    if (!this.deleting()) {
      this.pendingDeleteVersion.set(null);
    }
    this.destroyMap();
  }

  /**
   * Loads the requested page, keeping its number for retries when earlier rows remain visible.
   * @param targetPage - One-based page matching the selected filters.
   * @returns {Promise<void>} Completion of the current list request.
   */
  async loadVersions(targetPage = this.pageNumber()): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId) {
      return;
    }
    const token = ++this.listToken;
    this.listLoading.set(true);
    this.listError.set(null);
    this.listTraceId.set(null);

    try {
      const filter = this.sourceFilter();
      const response = await this.versionService.getVersions(orchardId, {
        pageNumber: targetPage,
        pageSize: this.pageSize(),
        sourceType: filter === 'All' ? null : filter,
        cropSeasonId: this.cropSeasonFilterId(),
      });
      if (this.destroyed || token !== this.listToken) {
        return;
      }
      const items = response.items ?? [];
      this.versions.set(items);
      this.pageNumber.set(response.metadata?.pageNumber ?? targetPage);
      this.totalCount.set(response.metadata?.totalCount ?? items.length);
      this.totalPages.set(response.metadata?.totalPages ?? (items.length > 0 ? 1 : 0));

      const currentSelected = this.selectedVersionId();
      if (currentSelected && items.some((v) => v.id === currentSelected)) {
        if (!this.versionDetail() || this.versionDetail()?.id !== currentSelected) {
          void this.loadVersionDetail(currentSelected);
        }
      } else if (items.length > 0 && items[0]?.id) {
        void this.selectVersion(items[0].id);
      } else {
        this.selectedVersionId.set(null);
        this.versionDetail.set(null);
        this.selectedZoneId.set(null);
        this.selectedRowId.set(null);
        this.selectedPositionId.set(null);
      }
    } catch (err: unknown) {
      if (this.destroyed || token !== this.listToken) {
        return;
      }
      const parsed = this.extractError(err, 'Failed to load orchard layout versions.');
      if (parsed.discarded) return;
      this.failedPage.set(targetPage);
      this.listError.set(parsed.message);
      this.listTraceId.set(parsed.traceId);
    } finally {
      if (!this.destroyed && token === this.listToken) {
        this.listLoading.set(false);
      }
    }
  }

  /**
   * Updates the layout-version criteria and reloads the first page.
   * @param change - Current draft values, applied immediately on selection.
   */
  onFiltersChange({ values }: FilterChangePayload): void {
    const source = values['source'];
    const season = values['season'];
    this.sourceFilter.set(
      source === 'Manual' || source === 'AutoBeforeRelocate' || source === 'CropSeasonClosed'
        ? source
        : 'All',
    );
    this.cropSeasonFilterId.set(typeof season === 'string' ? season : null);
    void this.loadVersions(1);
  }

  goToPreviousPage(): void {
    const cur = this.pageNumber();
    if (cur > 1 && !this.listLoading()) {
      void this.loadVersions(cur - 1);
    }
  }

  goToNextPage(): void {
    const cur = this.pageNumber();
    if (cur < this.totalPages() && !this.listLoading()) {
      void this.loadVersions(cur + 1);
    }
  }

  async selectVersion(versionId: string): Promise<void> {
    this.selectedVersionId.set(versionId);
    this.selectedZoneId.set(null);
    this.selectedRowId.set(null);
    this.selectedPositionId.set(null);
    this.initialFitApplied = false;
    await this.loadVersionDetail(versionId);
  }

  selectVersionIfNotEditing(versionId: string): void {
    if (this.editingVersionId() !== versionId) {
      void this.selectVersion(versionId);
    }
  }

  async loadVersionDetail(versionId: string): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId) {
      return;
    }
    const token = ++this.detailToken;
    this.detailLoading.set(true);
    this.detailError.set(null);
    this.detailTraceId.set(null);

    try {
      const detail = await this.versionService.getVersionById(orchardId, versionId);
      if (this.destroyed || token !== this.detailToken) {
        return;
      }
      this.versionDetail.set(detail);
      const firstZone = detail.zones[0] ?? null;
      this.selectedZoneId.set(firstZone?.originalZoneId ?? null);
      this.selectedRowId.set(firstZone?.rows[0]?.originalRowId ?? null);
      this.selectedPositionId.set(null);
      this.initialFitApplied = false;
    } catch (err: unknown) {
      if (this.destroyed || token !== this.detailToken) {
        return;
      }
      const parsed = this.extractError(err, 'Failed to load version layout detail.');
      if (parsed.discarded) return;
      this.detailError.set(parsed.message);
      this.detailTraceId.set(parsed.traceId);
    } finally {
      if (!this.destroyed && token === this.detailToken) {
        this.detailLoading.set(false);
      }
    }
  }

  selectZone(zoneId: string): void {
    const zone = this.versionDetail()?.zones.find((z) => z.originalZoneId === zoneId) ?? null;
    this.selectedZoneId.set(zoneId);
    this.selectedRowId.set(zone?.rows[0]?.originalRowId ?? null);
    this.selectedPositionId.set(null);
    if (zone) {
      this.focusPointsOnMap(extractGeoJsonPolygonRings(zone.zonePolygon).flatMap((ring) => ring));
    }
  }

  selectRow(zoneId: string, rowId: string): void {
    this.selectedZoneId.set(zoneId);
    this.selectedRowId.set(rowId);
    this.selectedPositionId.set(null);
    const zone = this.versionDetail()?.zones.find((z) => z.originalZoneId === zoneId);
    const row = zone?.rows.find((r) => r.originalRowId === rowId);
    if (row) {
      this.focusPointsOnMap(extractGeoJsonLineCoordinates(row.rowLineGeometry));
    }
  }

  selectPosition(zoneId: string, rowId: string, positionId: string): void {
    this.selectedZoneId.set(zoneId);
    this.selectedRowId.set(rowId);
    this.selectedPositionId.set(positionId);
    const zone = this.versionDetail()?.zones.find((z) => z.originalZoneId === zoneId);
    const row = zone?.rows.find((r) => r.originalRowId === rowId);
    const pos = row?.positions.find((p) => p.originalPositionId === positionId);
    const coord = pos ? extractGeoJsonPointCoordinate(pos.coordinates) : null;
    if (coord) {
      this.focusPointsOnMap([coord]);
    }
  }

  openCreateForm(): void {
    if (!this.isOwner() || this.creating()) {
      return;
    }
    this.isCreateFormOpen.set(true);
    this.createVersionName.set('');
    this.createCropSeasonId.set(this.cropSeasonFilterId());
    this.createNotes.set('');
    this.createNameError.set(null);
    this.createNotesError.set(null);
  }

  onCreateDialogVisibleChange(nextVisible: boolean): void {
    if (!nextVisible && !this.creating()) {
      this.cancelCreateForm();
    }
  }

  onCreateNameBlur(): void {
    const validation = validateLayoutVersionForm(this.createVersionName(), this.createNotes());
    this.createNameError.set(validation.versionNameError);
  }

  onCreateNotesBlur(): void {
    const validation = validateLayoutVersionForm(this.createVersionName(), this.createNotes());
    this.createNotesError.set(validation.notesError);
  }

  onEditNameBlur(): void {
    const validation = validateLayoutVersionForm(this.editVersionName(), this.editNotes());
    this.editNameError.set(validation.versionNameError);
  }

  onEditNotesBlur(): void {
    const validation = validateLayoutVersionForm(this.editVersionName(), this.editNotes());
    this.editNotesError.set(validation.notesError);
  }

  cancelCreateForm(): void {
    if (!this.creating()) {
      this.isCreateFormOpen.set(false);
    }
  }

  async submitCreateVersion(): Promise<void> {
    if (this.creating() || !this.isOwner()) {
      return;
    }
    const orchardId = this.orchardId();
    if (!orchardId) {
      return;
    }
    const validation = validateLayoutVersionForm(this.createVersionName(), this.createNotes());
    this.createNameError.set(validation.versionNameError);
    this.createNotesError.set(validation.notesError);
    if (!validation.isValid) {
      return;
    }

    const token = ++this.mutationToken;
    this.creating.set(true);

    try {
      const created = await this.versionService.createVersion(orchardId, {
        versionName: this.createVersionName().trim(),
        cropSeasonId: this.createCropSeasonId() || null,
        notes: this.createNotes().trim() || null,
      });
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.isCreateFormOpen.set(false);
      this.selectedVersionId.set(created.id);
      await this.loadVersions(1);
    } catch (err: unknown) {
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.notifyMutationFailure(
        err,
        'Failed to save layout version.',
        () =>
          !this.destroyed &&
          token === this.mutationToken &&
          this.visible() &&
          this.orchardId() === orchardId &&
          this.isOwner() &&
          this.isCreateFormOpen(),
      );
    } finally {
      if (!this.destroyed && token === this.mutationToken) {
        this.creating.set(false);
      }
    }
  }

  startEditVersion(version: OrchardLayoutVersionSummaryDto): void {
    if (!this.isOwner() || this.updating()) {
      return;
    }
    this.editingVersionId.set(version.id);
    this.editVersionName.set(version.versionName);
    this.editNotes.set(version.notes ?? '');
    this.editNameError.set(null);
    this.editNotesError.set(null);
  }

  cancelEditVersion(): void {
    if (!this.updating()) {
      this.editingVersionId.set(null);
    }
  }

  async submitEditVersion(): Promise<void> {
    const versionId = this.editingVersionId();
    const orchardId = this.orchardId();
    if (!versionId || !orchardId || this.updating() || !this.isOwner()) {
      return;
    }
    const validation = validateLayoutVersionForm(this.editVersionName(), this.editNotes());
    this.editNameError.set(validation.versionNameError);
    this.editNotesError.set(validation.notesError);
    if (!validation.isValid) {
      return;
    }

    const token = ++this.mutationToken;
    this.updating.set(true);

    try {
      const updated = await this.versionService.updateVersion(orchardId, versionId, {
        versionName: this.editVersionName().trim(),
        notes: this.editNotes().trim() || null,
      });
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.editingVersionId.set(null);
      this.versions.update((list) => list.map((v) => (v.id === updated.id ? updated : v)));
      if (this.versionDetail()?.id === updated.id) {
        this.versionDetail.update((d) =>
          d ? { ...d, versionName: updated.versionName, notes: updated.notes } : null,
        );
      }
    } catch (err: unknown) {
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.notifyMutationFailure(
        err,
        'Failed to update layout version.',
        () =>
          !this.destroyed &&
          token === this.mutationToken &&
          this.visible() &&
          this.orchardId() === orchardId &&
          this.isOwner() &&
          this.editingVersionId() === versionId,
      );
    } finally {
      if (!this.destroyed && token === this.mutationToken) {
        this.updating.set(false);
      }
    }
  }

  requestDeleteVersion(version: OrchardLayoutVersionSummaryDto): void {
    if (!this.isOwner() || isSystemLayoutVersion(version.sourceType) || this.deleting()) {
      return;
    }
    this.pendingDeleteVersion.set(version);
  }

  onDeleteDialogVisibleChange(nextVisible: boolean): void {
    if (!nextVisible && !this.deleting()) {
      this.cancelDeleteVersion();
    }
  }

  cancelDeleteVersion(): void {
    if (!this.deleting()) {
      this.pendingDeleteVersion.set(null);
    }
  }

  async confirmDeleteVersion(): Promise<void> {
    const target = this.pendingDeleteVersion();
    const orchardId = this.orchardId();
    if (!target || !orchardId || this.deleting() || !this.isOwner()) {
      return;
    }
    const token = ++this.mutationToken;
    this.deleting.set(true);

    try {
      await this.versionService.deleteVersion(orchardId, target.id);
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.pendingDeleteVersion.set(null);
      if (this.selectedVersionId() === target.id) {
        this.selectedVersionId.set(null);
        this.versionDetail.set(null);
      }
      const nextPage =
        this.versions().length <= 1 && this.pageNumber() > 1
          ? this.pageNumber() - 1
          : this.pageNumber();
      await this.loadVersions(nextPage);
    } catch (err: unknown) {
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.notifyMutationFailure(
        err,
        'Failed to delete layout version.',
        () =>
          !this.destroyed &&
          token === this.mutationToken &&
          this.visible() &&
          this.orchardId() === orchardId &&
          this.isOwner() &&
          this.pendingDeleteVersion() === target,
      );
    } finally {
      if (!this.destroyed && token === this.mutationToken) {
        this.deleting.set(false);
      }
    }
  }

  onCopyZoneLayoutClick(zone: VersionedZoneDetailDto): void {
    const detail = this.versionDetail();
    if (!detail || !this.isOwner() || !this.hasEmptyLiveZones() || zone.rowCount === 0) {
      return;
    }
    this.copyZoneLayout.emit({
      versionId: detail.id,
      versionName: detail.versionName,
      sourceZoneId: zone.originalZoneId,
      sourceZoneName: zone.zoneName,
    });
  }

  onViewPositionHistoryClick(pos: VersionedPositionDetailDto): void {
    this.viewLivePositionHistory.emit(pos.originalPositionId);
  }

  resolvePlantBadgeTheme(plant: VersionedPositionDetailDto['plantAtCapture']) {
    return resolveVersionedPositionMarkerTheme(plant);
  }

  zoomIn(): void {
    zoomPreviewMap(this.mapInstance, 1);
  }

  zoomOut(): void {
    zoomPreviewMap(this.mapInstance, -1);
  }

  fitExtent(): void {
    const detail = this.versionDetail();
    if (!detail) {
      return;
    }
    const pts: Position2D[] = [];
    for (const ring of extractGeoJsonPolygonRings(detail.boundary)) {
      pts.push(...ring);
    }
    for (const z of detail.zones) {
      for (const ring of extractGeoJsonPolygonRings(z.zonePolygon)) {
        pts.push(...ring);
      }
    }
    const extent = computeLonLatBoundsExtent(pts);
    if (fitExtentLonLatOnMap(this.mapInstance, extent, FALLBACK_CENTER)) {
      this.initialFitApplied = true;
    }
  }

  toggleTiles(): void {
    const next = !this.isTilesEnabled();
    this.isTilesEnabled.set(next);
    this.satelliteHandle?.setVisible(next);
  }

  private initializeOnOpen(): void {
    this.listToken++;
    this.detailToken++;
    this.seasonsToken++;
    this.mutationToken++;
    this.pageNumber.set(1);
    this.sourceFilter.set('All');
    this.cropSeasonFilterId.set(null);
    this.selectedVersionId.set(null);
    this.versionDetail.set(null);
    this.selectedZoneId.set(null);
    this.selectedRowId.set(null);
    this.selectedPositionId.set(null);
    this.isCreateFormOpen.set(false);
    this.editingVersionId.set(null);
    this.pendingDeleteVersion.set(null);
    this.initialFitApplied = false;

    void this.loadCropSeasons();
    void this.loadVersions(1);
  }

  private async loadCropSeasons(): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId) {
      return;
    }
    const token = ++this.seasonsToken;
    const seasons = await this.versionService.loadCropSeasons(orchardId);
    if (!this.destroyed && token === this.seasonsToken) {
      this.cropSeasons.set(seasons);
    }
  }

  /**
   * Publishes an owned layout mutation error through the workspace toast.
   * @param error - Error from the layout mutation.
   * @param fallbackKey - Safe fallback message key.
   * @param owns - Whether the operation still belongs to the active dialog.
   */
  private notifyMutationFailure(error: unknown, fallbackKey: string, owns: () => boolean): void {
    if (error instanceof HandledHttpError) return;
    const parsed = this.extractError(error, fallbackKey);
    const messages = this.localMessages;
    if (messages && !parsed.discarded) {
      this.modalToast.show({ key: parsed.message, traceId: parsed.traceId, messages, owns });
    }
  }

  private extractError(
    err: unknown,
    fallbackKey: string,
  ): { discarded: boolean; message: string; traceId: string | null } {
    const parsed = parseOrchardError(err);
    if (parsed.isSessionDiscarded) {
      this.visible.set(false);
      return { discarded: true, message: '', traceId: null };
    }
    const firstVal =
      parsed.validationErrors && parsed.validationErrors.length > 0
        ? resolveValidationErrorText(parsed.validationErrors[0])
        : null;
    const codeKey = parsed.errorCode
      ? resolveValidationErrorText({ code: parsed.errorCode })
      : null;
    return {
      discarded: false,
      message: firstVal ?? codeKey ?? fallbackKey,
      traceId: parsed.traceId ?? null,
    };
  }

  private focusPointsOnMap(pts: readonly Position2D[]): void {
    if (!this.mapInstance || pts.length === 0) {
      return;
    }
    const extent = computeLonLatBoundsExtent(pts);
    fitExtentLonLatOnMap(this.mapInstance, extent, FALLBACK_CENTER);
  }

  private initMap(container: HTMLDivElement): void {
    this.destroyMap();

    this.boundarySource = new VectorSource<Feature<Polygon>>();
    this.boundaryLayer = new VectorLayer({
      source: this.boundarySource,
      style: (featureLike) => {
        const geom = featureLike instanceof Feature ? featureLike.getGeometry() : null;
        return createCanonicalBoundaryStyles(
          geom instanceof Polygon ? geom : null,
          this.mapSurface(),
        );
      },
    });

    this.zonesSource = new VectorSource<Feature<Polygon>>();
    this.zonesLayer = new VectorLayer({
      source: this.zonesSource,
      style: (featureLike) => {
        const meta = featureLike instanceof Feature ? featureLike.get('meta') : null;
        const isSel = isVersionFeatureMeta(meta) && meta.zoneId === this.selectedZoneId();
        return createCanonicalZoneStyles(this.mapSurface(), isSel);
      },
    });

    this.rowsSource = new VectorSource<Feature<LineString>>();
    this.rowsLayer = new VectorLayer({
      source: this.rowsSource,
      style: (featureLike) => {
        const meta = featureLike instanceof Feature ? featureLike.get('meta') : null;
        const isSel =
          isVersionFeatureMeta(meta) && meta.kind === 'row' && meta.rowId === this.selectedRowId();
        return createCanonicalRowStyles(this.mapSurface(), isSel ? 'selected' : 'default');
      },
    });

    this.positionsSource = new VectorSource<Feature<Point>>();
    this.positionsLayer = new VectorLayer({
      source: this.positionsSource,
      style: (featureLike) => {
        if (!(featureLike instanceof Feature)) {
          return undefined;
        }
        const meta = featureLike.get('meta');
        const rawKind = featureLike.get('positionKind');
        const kind: CanonicalPreviewPositionKind = isCanonicalPositionKind(rawKind)
          ? rawKind
          : 'empty';
        const positionCode = Number(featureLike.get('positionCode') ?? 0);
        const isSel =
          isVersionFeatureMeta(meta) &&
          meta.kind === 'position' &&
          meta.positionId === this.selectedPositionId();
        return createCanonicalPositionStyles(this.mapSurface(), {
          kind,
          selected: isSel,
          positionCode,
        });
      },
    });

    this.mapInstance = new Map({
      target: container,
      controls: [],
      layers: [this.boundaryLayer, this.zonesLayer, this.rowsLayer, this.positionsLayer],
      view: new View({
        center: fromLonLat(FALLBACK_CENTER),
        zoom: 16,
        minZoom: 2,
        maxZoom: 21,
      }),
    });

    this.satelliteHandle = attachPreviewSatelliteLayer(this.mapInstance, this.tileLoader ?? null, {
      initialVisible: this.isTilesEnabled(),
      onActiveChange: (active) => this.isSatelliteActive.set(active),
      onAttributionChange: (segments) => this.satelliteAttribution.set(segments),
    });

    this.clickEventKey = this.mapInstance.on('singleclick', (evt) => {
      if (!this.mapInstance) return;
      const matches: VersionFeatureMeta[] = [];
      this.mapInstance.forEachFeatureAtPixel(evt.pixel, (featureLike) => {
        if (featureLike instanceof Feature) {
          const meta = featureLike.get('meta');
          if (isVersionFeatureMeta(meta)) {
            matches.push(meta);
          }
        }
      });
      const posHit = matches.find(
        (m): m is Extract<VersionFeatureMeta, { kind: 'position' }> => m.kind === 'position',
      );
      if (posHit) {
        this.selectPosition(posHit.zoneId, posHit.rowId, posHit.positionId);
        return;
      }
      const rowHit = matches.find(
        (m): m is Extract<VersionFeatureMeta, { kind: 'row' }> => m.kind === 'row',
      );
      if (rowHit) {
        this.selectRow(rowHit.zoneId, rowHit.rowId);
        return;
      }
      const zoneHit = matches.find(
        (m): m is Extract<VersionFeatureMeta, { kind: 'zone' }> => m.kind === 'zone',
      );
      if (zoneHit) {
        this.selectZone(zoneHit.zoneId);
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width > 0 && entry.contentRect.height > 0 && this.mapInstance) {
            this.mapInstance.updateSize();
            if (!this.initialFitApplied) {
              this.fitExtent();
            }
          }
        }
      });
      this.resizeObserver.observe(container);
    }
  }

  private syncMapFeatures(detail: OrchardLayoutVersionDetailDto | null): void {
    if (!this.boundarySource || !this.zonesSource || !this.rowsSource || !this.positionsSource) {
      return;
    }

    this.boundarySource.clear();
    this.zonesSource.clear();
    this.rowsSource.clear();
    this.positionsSource.clear();

    if (!detail) {
      return;
    }

    const boundaryRings = extractGeoJsonPolygonRings(detail.boundary);
    if (boundaryRings.length > 0) {
      this.boundarySource.addFeature(
        new Feature({
          geometry: new Polygon(boundaryRings.map((r) => r.map((p) => fromLonLat(p)))),
        }),
      );
    }

    for (const z of detail.zones) {
      const zRings = extractGeoJsonPolygonRings(z.zonePolygon);
      if (zRings.length > 0) {
        const zoneFeat = new Feature({
          geometry: new Polygon(zRings.map((r) => r.map((p) => fromLonLat(p)))),
        });
        zoneFeat.set('label', z.zoneName);
        zoneFeat.set('meta', {
          kind: 'zone',
          zoneId: z.originalZoneId,
        } satisfies VersionFeatureMeta);
        this.zonesSource.addFeature(zoneFeat);
      }

      for (const r of z.rows) {
        const line = extractGeoJsonLineCoordinates(r.rowLineGeometry);
        if (line.length >= 2) {
          const rowFeat = new Feature({
            geometry: new LineString(line.map((pt) => fromLonLat(pt))),
          });
          rowFeat.set('meta', {
            kind: 'row',
            zoneId: z.originalZoneId,
            rowId: r.originalRowId,
          } satisfies VersionFeatureMeta);
          this.rowsSource.addFeature(rowFeat);
        }

        for (const p of r.positions) {
          const pt = extractGeoJsonPointCoordinate(p.coordinates);
          if (pt) {
            const posFeat = new Feature({ geometry: new Point(fromLonLat(pt)) });
            posFeat.set(
              'positionKind',
              resolveVersionedPositionKind(p.plantAtCapture, p.historicalPlantCount),
            );
            posFeat.set('positionCode', p.positionCode);
            posFeat.set('meta', {
              kind: 'position',
              zoneId: z.originalZoneId,
              rowId: r.originalRowId,
              positionId: p.originalPositionId,
            } satisfies VersionFeatureMeta);
            this.positionsSource.addFeature(posFeat);
          }
        }
      }
    }

    this.zonesSource.changed();
    this.rowsSource.changed();
    this.positionsSource.changed();

    if (!this.initialFitApplied) {
      this.fitExtent();
    }
  }

  private destroyMap(): void {
    this.satelliteHandle?.dispose();
    this.satelliteHandle = null;
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.clickEventKey) {
      unByKey(this.clickEventKey);
      this.clickEventKey = null;
    }
    if (this.mapInstance) {
      this.mapInstance.setTarget(undefined);
      this.mapInstance = null;
    }
    this.boundaryLayer = null;
    this.zonesLayer = null;
    this.rowsLayer = null;
    this.positionsLayer = null;
    this.boundarySource = null;
    this.zonesSource = null;
    this.rowsSource = null;
    this.positionsSource = null;
    this.initialFitApplied = false;
  }
}
