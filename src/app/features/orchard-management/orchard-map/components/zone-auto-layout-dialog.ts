import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { CommonModule, DecimalPipe, DOCUMENT } from '@angular/common';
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
import { AutoGenerateZoneLayoutPreviewResponse } from '@api/models/auto-generate-zone-layout-preview-response';
import { AutoGenerateZoneLayoutResponse } from '@api/models/auto-generate-zone-layout-response';
import { OrchardLayoutVersionDetailResponse as OrchardLayoutVersionDetailDto } from '@api/models/orchard-layout-version-detail-response';
import { OrchardLayoutVersionSummaryResponse as OrchardLayoutVersionSummaryDto } from '@api/models/orchard-layout-version-summary-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { ThemeService } from '@core/theme/theme.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MapViewportChrome } from '@shared/components/app-map-viewport-chrome/map-viewport-chrome';
import {
  ZONE_MAP_SNAPSHOT_LOADER,
  ZoneMapAttributionSegment,
} from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { fromLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import View from 'ol/View';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { Select, SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { MapSurface, PolygonCoordinates, Position2D } from '../models/orchard-geo.model';
import { CopyVersionZoneLayoutIntent } from '../models/orchard-layout-version.model';
import {
  AutoLayoutDirectionMode,
  AutoLayoutPositionSizingMode,
  AutoLayoutRowSizingMode,
  ZoneAutoLayoutFormDraft,
  ZoneAutoLayoutTab,
} from '../models/zone-auto-layout.model';
import { OrchardLayoutVersionService } from '../services/orchard-layout-version.service';
import { OrchardRowService } from '../services/orchard-row.service';
import {
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';
import {
  extractGeoJsonLineCoordinates,
  extractGeoJsonPointCoordinate,
  extractGeoJsonPolygonRings,
} from '../utils/orchard-layout-version.util';
import {
  attachPreviewSatelliteLayer,
  canRenderOpenLayersCanvas,
  computeLonLatBoundsExtent,
  createCanonicalPositionStyles,
  createCanonicalRowStyles,
  createCanonicalZoneStyles,
  fitExtentLonLatOnMap,
  resolvePreviewMapSurface,
  SatelliteLayerHandle,
  zoomPreviewMap,
} from '../utils/orchard-ol-preview.util';
import {
  extractZoneExteriorEdges,
  toAutoGenerateZoneLayoutRequest,
  validateZoneAutoLayoutDraft,
} from '../utils/zone-auto-layout.util';

const FALLBACK_CENTER: Position2D = [106.68, 10.77];

function createDefaultDraft(): ZoneAutoLayoutFormDraft {
  return {
    directionMode: 'LongestZoneEdge',
    referenceEdgeIndex: 0,
    bearingDegrees: 90,
    rowSizingMode: 'BySpacing',
    rowCount: 5,
    rowSpacingMeters: 6,
    positionSizingMode: 'BySpacing',
    positionsPerRow: 10,
    plantSpacingMeters: 5,
    boundaryMarginMeters: 1.5,
    rowNamePrefix: 'Hàng ',
  };
}

/**
 * Interactive modal for populating empty zones via either parametric auto-layout generation
 * (with non-mutating geometry preview) or copying a historical zone's layout from a saved version.
 */
@Component({
  selector: 'app-zone-auto-layout-dialog',
  standalone: true,
  imports: [
    CommonModule,
    DecimalPipe,
    FormsModule,
    TranslatePipe,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    ModalFocus,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    TagModule,
    MapViewportChrome,
  ],
  templateUrl: './zone-auto-layout-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneAutoLayoutDialog {
  private readonly rowService = inject(OrchardRowService);
  private readonly versionService = inject(OrchardLayoutVersionService);
  private readonly tileLoader = inject(ZONE_MAP_SNAPSHOT_LOADER, { optional: true });
  private readonly themeService = inject(ThemeService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly localMessages = inject(MessageService, { optional: true });

  readonly visible = model<boolean>(false);
  readonly orchardId = input<string | null>(null);
  readonly targetZone = input<ZoneDto | null>(null);
  readonly emptyZones = input<readonly ZoneDto[]>([]);
  readonly initialMode = input<ZoneAutoLayoutTab>('auto');
  readonly initialCopyIntent = input<CopyVersionZoneLayoutIntent | null>(null);

  readonly layoutApplied = output<{ zoneId: string; response: AutoGenerateZoneLayoutResponse }>();

  readonly activeMode = signal<ZoneAutoLayoutTab>('auto');
  readonly selectedTargetZoneId = signal<string | null>(null);
  readonly draft = signal<ZoneAutoLayoutFormDraft>(createDefaultDraft());
  readonly previewResult = signal<AutoGenerateZoneLayoutPreviewResponse | null>(null);
  readonly validationMessages = signal<readonly string[]>([]);
  readonly previewing = signal<boolean>(false);
  readonly submitting = signal<boolean>(false);
  readonly errorKey = signal<string | null>(null);
  readonly traceId = signal<string | null>(null);

  // Copy-from-version tab state
  readonly versionsLoading = signal<boolean>(false);
  readonly versions = signal<readonly OrchardLayoutVersionSummaryDto[]>([]);
  readonly selectedVersionId = signal<string | null>(null);
  readonly versionDetailLoading = signal<boolean>(false);
  readonly versionDetail = signal<OrchardLayoutVersionDetailDto | null>(null);
  readonly selectedSourceZoneId = signal<string | null>(null);
  readonly includePositions = signal<boolean>(true);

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
  private readonly mapViewport = viewChild<ElementRef<HTMLDivElement>>('autoLayoutMapViewport');

  private destroyed = false;
  private wasVisible = false;
  private copyVersionsLoaded = false;
  private versionsRequestToken = 0;
  private versionDetailToken = 0;
  private readonly sourceZoneSelect = viewChild<Select>('sourceZoneSelect');
  private readonly edgeSelect = viewChild<Select>('edgeSelect');
  private readonly directionSelect = viewChild<Select>('directionSelect');
  private readonly versionSelect = viewChild<Select>('versionSelect');
  private readonly document = inject(DOCUMENT);
  private mutationToken = 0;
  private initialFitApplied = false;
  private mapInstance: Map | null = null;
  private satelliteHandle: SatelliteLayerHandle | null = null;
  private zoneSource: VectorSource<Feature<Polygon>> | null = null;
  private previewRowsSource: VectorSource<Feature<LineString | Point>> | null = null;
  private zoneLayer: VectorLayer<VectorSource<Feature<Polygon>>> | null = null;
  private previewRowsLayer: VectorLayer<VectorSource<Feature<LineString | Point>>> | null = null;
  private resizeObserver: ResizeObserver | null = null;

  readonly availableTargetZones = computed<ZoneDto[]>(() => {
    const locked = this.targetZone();
    const extras = [...this.emptyZones()];
    if (locked?.id && extras.some((z) => z.id === locked.id)) {
      return [locked, ...extras.filter((z) => z.id !== locked.id)];
    }
    return extras;
  });

  readonly activeTargetZone = computed<ZoneDto | null>(() => {
    const id = this.selectedTargetZoneId();
    if (!id) {
      return null;
    }
    return this.availableTargetZones().find((z) => z.id === id) ?? null;
  });

  readonly targetZonePolygon = computed<PolygonCoordinates>(() => {
    return extractGeoJsonPolygonRings(this.activeTargetZone()?.zonePolygon);
  });

  readonly exteriorEdges = computed(() => extractZoneExteriorEdges(this.targetZonePolygon()));

  readonly directionOptions = computed(() => [
    {
      value: 'LongestZoneEdge' satisfies AutoLayoutDirectionMode,
      label: this.translate.instant('Longest zone edge (automatic)'),
    },
    {
      value: 'ZoneEdgeIndex' satisfies AutoLayoutDirectionMode,
      label: this.translate.instant('Specific zone edge'),
    },
    {
      value: 'CustomBearing' satisfies AutoLayoutDirectionMode,
      label: this.translate.instant('Custom compass bearing (°)'),
    },
  ]);

  readonly edgeDropdownOptions = computed(() =>
    this.exteriorEdges().map((edge) => ({
      value: edge.index,
      label: `${this.translate.instant('Edge')} #${edge.labelNumber} (${edge.lengthMeters.toFixed(1)} m · ${edge.bearingDegrees.toFixed(0)}°)`,
    })),
  );

  readonly rowSizingOptions = computed(() => [
    {
      value: 'BySpacing' satisfies AutoLayoutRowSizingMode,
      label: this.translate.instant('By spacing between rows (m)'),
    },
    {
      value: 'ByCount' satisfies AutoLayoutRowSizingMode,
      label: this.translate.instant('By target row count'),
    },
  ]);

  readonly positionSizingOptions = computed(() => [
    {
      value: 'BySpacing' satisfies AutoLayoutPositionSizingMode,
      label: this.translate.instant('By spacing along row (m)'),
    },
    {
      value: 'ByCountPerRow' satisfies AutoLayoutPositionSizingMode,
      label: this.translate.instant('By positions per row'),
    },
    {
      value: 'None' satisfies AutoLayoutPositionSizingMode,
      label: this.translate.instant('Rows only (skip positions)'),
    },
  ]);

  readonly versionDropdownOptions = computed(() =>
    this.versions().map((ver) => ({
      id: ver.id,
      label: `v${ver.versionNumber} — ${ver.versionName}${ver.cropSeasonName ? ` (${ver.cropSeasonName})` : ''}`,
    })),
  );

  readonly sourceZoneDropdownOptions = computed(() =>
    (this.versionDetail()?.zones ?? []).map((z) => ({
      originalZoneId: z.originalZoneId,
      label: `${z.zoneName} (${z.rowCount} / ${z.positionCount})`,
    })),
  );

  readonly selectedVersionSourceZone = computed(() => {
    const detail = this.versionDetail();
    const zoneId = this.selectedSourceZoneId();
    if (!detail || !zoneId) {
      return null;
    }
    return detail.zones.find((z) => z.originalZoneId === zoneId) ?? null;
  });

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
          this.versionsRequestToken++;
          this.versionDetailToken++;
          this.versionsLoading.set(false);
          this.versionDetailLoading.set(false);
          this.sourceZoneSelect()?.hide(false);
          this.edgeSelect()?.hide(false);
          this.dialogShown.set(false);
          this.destroyMap();
        }
      });
    });

    effect(() => {
      const shown = this.dialogShown();
      const viewport = this.mapViewport()?.nativeElement ?? null;
      const zonePoly = this.targetZonePolygon();
      const mode = this.activeMode();
      const preview = this.previewResult();
      const sourceZone = this.selectedVersionSourceZone();
      const includePos = this.includePositions();
      untracked(() => {
        if (!shown || !viewport || !canRenderOpenLayersCanvas()) {
          return;
        }
        if (!this.mapInstance) {
          this.initMap(viewport);
        }
        this.syncMapFeatures(zonePoly, mode, preview, sourceZone, includePos);
      });
    });

    effect(() => {
      this.mapSurface();
      this.zoneLayer?.changed();
      this.previewRowsLayer?.changed();
    });
  }

  onVisibleChange(nextVisible: boolean): void {
    if (!nextVisible && (this.submitting() || this.previewing())) {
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
    this.destroyMap();
  }

  switchMode(mode: ZoneAutoLayoutTab): void {
    if (this.submitting() || this.previewing() || this.activeMode() === mode) {
      return;
    }
    this.activeMode.set(mode);
    this.errorKey.set(null);
    this.traceId.set(null);
    this.validationMessages.set([]);
    if (mode === 'copy' && !this.copyVersionsLoaded) {
      void this.loadVersionList();
    }
  }

  onTargetZoneChange(zoneId: string | null): void {
    this.selectedTargetZoneId.set(zoneId);
    this.previewResult.set(null);
    this.validationMessages.set([]);
    this.errorKey.set(null);
    this.traceId.set(null);
    this.initialFitApplied = false;
  }

  /**
   * Updates active layout settings and invalidates the previous preview.
   * @param patch - Changes to the draft layout options.
   */
  updateDraft(patch: Partial<ZoneAutoLayoutFormDraft>): void {
    if (patch.directionMode && patch.directionMode !== this.draft().directionMode) {
      const edge = this.edgeSelect();
      const group = this.document.getElementById('auto-layout-direction-fields');
      const returnFocus = group?.contains(this.document.activeElement) || edge?.overlayVisible;
      edge?.hide(false);
      if (returnFocus) this.directionSelect()?.focus();
    }
    this.draft.update((prev) => ({ ...prev, ...patch }));
    this.previewResult.set(null);
    this.validationMessages.set([]);
    this.errorKey.set(null);
    this.traceId.set(null);
  }

  async runPreview(): Promise<void> {
    if (this.previewing() || this.submitting()) {
      return;
    }
    const orchardId = this.orchardId();
    const target = this.activeTargetZone();
    if (!orchardId || !target?.id) {
      this.errorKey.set('Select an empty target zone first.');
      return;
    }

    const errors = validateZoneAutoLayoutDraft(this.draft(), this.exteriorEdges().length);
    if (errors.length > 0) {
      this.validationMessages.set(errors);
      this.errorKey.set(null);
      return;
    }

    const token = ++this.mutationToken;
    this.previewing.set(true);
    this.validationMessages.set([]);
    this.errorKey.set(null);
    this.traceId.set(null);

    try {
      const request = toAutoGenerateZoneLayoutRequest(this.draft(), target.rowVersion ?? null);
      const response = await this.rowService.previewAutoGenerateLayout(
        orchardId,
        target.id,
        request,
      );
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.previewResult.set(response);
      this.initialFitApplied = false;
    } catch (err: unknown) {
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.handleActionError(err, 'Failed to preview zone auto-layout.');
    } finally {
      if (!this.destroyed && token === this.mutationToken) {
        this.previewing.set(false);
      }
    }
  }

  async applyAutoLayout(): Promise<void> {
    if (this.submitting() || this.previewing()) {
      return;
    }
    const orchardId = this.orchardId();
    const target = this.activeTargetZone();
    if (!orchardId || !target?.id) {
      this.errorKey.set('Select an empty target zone first.');
      return;
    }

    const errors = validateZoneAutoLayoutDraft(this.draft(), this.exteriorEdges().length);
    if (errors.length > 0) {
      this.validationMessages.set(errors);
      return;
    }

    const token = ++this.mutationToken;
    this.submitting.set(true);
    this.validationMessages.set([]);
    this.errorKey.set(null);
    this.traceId.set(null);

    try {
      const effectiveRowVersion = this.previewResult()?.zoneRowVersion || target.rowVersion || null;
      const request = toAutoGenerateZoneLayoutRequest(this.draft(), effectiveRowVersion);
      const response = await this.rowService.autoGenerateLayout(orchardId, target.id, request);
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.visible.set(false);
      this.layoutApplied.emit({ zoneId: target.id, response });
    } catch (err: unknown) {
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.notifyMutationFailure(
        err,
        'Failed to apply auto-generated zone layout.',
        () =>
          !this.destroyed &&
          this.visible() &&
          token === this.mutationToken &&
          orchardId === this.orchardId() &&
          target.id === this.activeTargetZone()?.id,
      );
    } finally {
      if (!this.destroyed && token === this.mutationToken) {
        this.submitting.set(false);
      }
    }
  }

  /**
   * Invalidates the previous version before requesting its replacement.
   * @param versionId - Version selected by the user, or null to clear.
   */
  onVersionSelectionChange(versionId: string | null): void {
    if (versionId === this.selectedVersionId()) return;
    const source = this.sourceZoneSelect();
    const group = this.document.getElementById('auto-layout-copy-zone-fields');
    const returnFocus = group?.contains(this.document.activeElement) || source?.overlayVisible;
    source?.hide(false);
    if (returnFocus) this.versionSelect()?.focus();
    this.versionDetailToken++;
    this.versionDetailLoading.set(false);
    this.selectedVersionId.set(versionId);
    this.selectedSourceZoneId.set(null);
    this.versionDetail.set(null);
    this.errorKey.set(null);
    this.traceId.set(null);
    if (versionId) {
      void this.loadSelectedVersionDetail(versionId);
    }
  }

  onSourceZoneChange(zoneId: string | null): void {
    this.selectedSourceZoneId.set(zoneId);
    this.errorKey.set(null);
    this.traceId.set(null);
    this.initialFitApplied = false;
  }

  async applyCopyLayout(): Promise<void> {
    if (this.submitting() || this.versionDetailLoading()) {
      return;
    }
    const orchardId = this.orchardId();
    const target = this.activeTargetZone();
    const versionId = this.selectedVersionId();
    const sourceZoneId = this.selectedSourceZoneId();
    if (!orchardId || !target?.id) {
      this.errorKey.set('Select an empty target zone first.');
      return;
    }
    if (!versionId || !sourceZoneId) {
      this.errorKey.set('Select a saved layout version and source zone first.');
      return;
    }

    const token = ++this.mutationToken;
    this.submitting.set(true);
    this.errorKey.set(null);
    this.traceId.set(null);

    try {
      const response = await this.rowService.copyLayoutFromVersion(orchardId, target.id, {
        versionId,
        sourceZoneId,
        includePositions: this.includePositions(),
        zoneRowVersion: target.rowVersion ?? '',
      });
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.visible.set(false);
      this.layoutApplied.emit({ zoneId: target.id, response });
    } catch (err: unknown) {
      if (this.destroyed || token !== this.mutationToken) {
        return;
      }
      this.notifyMutationFailure(
        err,
        'Failed to copy layout from saved version.',
        () =>
          !this.destroyed &&
          this.visible() &&
          token === this.mutationToken &&
          orchardId === this.orchardId() &&
          target.id === this.activeTargetZone()?.id,
      );
    } finally {
      if (!this.destroyed && token === this.mutationToken) {
        this.submitting.set(false);
      }
    }
  }

  zoomIn(): void {
    zoomPreviewMap(this.mapInstance, 1);
  }

  zoomOut(): void {
    zoomPreviewMap(this.mapInstance, -1);
  }

  fitExtent(): void {
    const pts: Position2D[] = [];
    for (const ring of this.targetZonePolygon()) {
      pts.push(...ring);
    }
    if (this.activeMode() === 'auto') {
      for (const row of this.previewResult()?.rows ?? []) {
        pts.push(...extractGeoJsonLineCoordinates(row.rowLineGeometry));
        for (const p of row.positions ?? []) {
          const coord = extractGeoJsonPointCoordinate(p);
          if (coord) pts.push(coord);
        }
      }
    } else {
      const src = this.selectedVersionSourceZone();
      if (src) {
        for (const ring of extractGeoJsonPolygonRings(src.zonePolygon)) {
          pts.push(...ring);
        }
        for (const row of src.rows ?? []) {
          pts.push(...extractGeoJsonLineCoordinates(row.rowLineGeometry));
        }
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
    this.mutationToken++;
    this.versionsRequestToken++;
    this.versionDetailToken++;
    this.activeMode.set(this.initialMode());
    const eligible = this.availableTargetZones();
    const preferredId = this.targetZone()?.id ?? null;
    this.selectedTargetZoneId.set(
      preferredId && eligible.some((z) => z.id === preferredId)
        ? preferredId
        : (eligible[0]?.id ?? null),
    );
    this.draft.set(createDefaultDraft());
    this.previewResult.set(null);
    this.validationMessages.set([]);
    this.errorKey.set(null);
    this.traceId.set(null);
    this.previewing.set(false);
    this.submitting.set(false);
    this.copyVersionsLoaded = false;
    this.versions.set([]);
    this.selectedVersionId.set(this.initialCopyIntent()?.versionId ?? null);
    this.versionDetail.set(null);
    this.versionDetailLoading.set(false);
    this.versionsLoading.set(false);
    this.selectedSourceZoneId.set(this.initialCopyIntent()?.sourceZoneId ?? null);
    this.includePositions.set(true);
    this.initialFitApplied = false;

    if (this.initialMode() === 'copy') {
      void this.loadVersionList();
    }
  }

  private async loadVersionList(): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId) {
      return;
    }
    const token = ++this.versionsRequestToken;
    this.versionsLoading.set(true);
    try {
      const page = await this.versionService.getVersions(orchardId, {
        pageNumber: 1,
        pageSize: 50,
      });
      if (this.destroyed || token !== this.versionsRequestToken) {
        return;
      }
      this.copyVersionsLoaded = true;
      const items = page.items ?? [];
      this.versions.set(items);
      const preferredId = this.selectedVersionId() ?? this.initialCopyIntent()?.versionId ?? null;
      const resolvedId =
        preferredId && items.some((v) => v.id === preferredId)
          ? preferredId
          : (items[0]?.id ?? null);
      this.selectedVersionId.set(resolvedId);
      if (resolvedId) {
        void this.loadSelectedVersionDetail(resolvedId);
      }
    } catch (err: unknown) {
      if (this.destroyed || token !== this.versionsRequestToken) {
        return;
      }
      this.handleActionError(err, 'Failed to load orchard layout versions.');
    } finally {
      if (!this.destroyed && token === this.versionsRequestToken) {
        this.versionsLoading.set(false);
      }
    }
  }

  private async loadSelectedVersionDetail(versionId: string): Promise<void> {
    const orchardId = this.orchardId();
    if (!orchardId) {
      return;
    }
    const token = ++this.versionDetailToken;
    this.versionDetailLoading.set(true);
    try {
      const detail = await this.versionService.getVersionById(orchardId, versionId);
      if (this.destroyed || token !== this.versionDetailToken) {
        return;
      }
      this.versionDetail.set(detail);
      const preferredSource =
        this.selectedSourceZoneId() ?? this.initialCopyIntent()?.sourceZoneId ?? null;
      const resolvedSource =
        preferredSource && detail.zones.some((z) => z.originalZoneId === preferredSource)
          ? preferredSource
          : (detail.zones[0]?.originalZoneId ?? null);
      this.selectedSourceZoneId.set(resolvedSource);
      this.initialFitApplied = false;
    } catch (err: unknown) {
      if (this.destroyed || token !== this.versionDetailToken) {
        return;
      }
      this.handleActionError(err, 'Failed to load version layout detail.');
    } finally {
      if (!this.destroyed && token === this.versionDetailToken) {
        this.versionDetailLoading.set(false);
      }
    }
  }

  /**
   * Presents a write failure through the workspace toast while preserving dialog state.
   * @param error - Rejected mutation.
   * @param fallbackKey - Safe fallback translation key.
   * @param owns - Current dialog ownership check.
   */
  private notifyMutationFailure(error: unknown, fallbackKey: string, owns: () => boolean): void {
    if (error instanceof HandledHttpError) return;
    const parsed = parseOrchardError(error);
    if (parsed.isSessionDiscarded) {
      this.visible.set(false);
      return;
    }
    const messages = this.localMessages;
    if (!messages) return;
    const first = parsed.validationErrors?.[0];
    this.modalToast.show({
      key: first
        ? resolveValidationErrorText(first)
        : ((parsed.errorCode ? resolveValidationErrorText({ code: parsed.errorCode }) : null) ??
          fallbackKey),
      traceId: parsed.traceId,
      messages,
      owns,
    });
  }

  private handleActionError(err: unknown, fallbackKey: string): void {
    const parsed = parseOrchardError(err);
    if (parsed.isSessionDiscarded) {
      this.visible.set(false);
      return;
    }
    const firstVal =
      parsed.validationErrors && parsed.validationErrors.length > 0
        ? resolveValidationErrorText(parsed.validationErrors[0])
        : null;
    const codeKey = parsed.errorCode
      ? resolveValidationErrorText({ code: parsed.errorCode })
      : null;
    const mappedKey = firstVal ?? codeKey;
    this.errorKey.set(mappedKey ?? fallbackKey);
    this.traceId.set(mappedKey ? null : (parsed.traceId ?? null));
  }

  private initMap(container: HTMLDivElement): void {
    this.destroyMap();

    this.zoneSource = new VectorSource<Feature<Polygon>>();
    this.zoneLayer = new VectorLayer({
      source: this.zoneSource,
      style: () => createCanonicalZoneStyles(this.mapSurface(), false),
    });

    this.previewRowsSource = new VectorSource<Feature<LineString | Point>>();
    this.previewRowsLayer = new VectorLayer({
      source: this.previewRowsSource,
      style: (featureLike) => {
        const surface = this.mapSurface();
        const mode = this.activeMode();
        if (featureLike instanceof Feature && featureLike.getGeometry() instanceof Point) {
          return createCanonicalPositionStyles(surface, {
            kind: mode === 'auto' ? 'preview' : 'empty',
          });
        }
        return createCanonicalRowStyles(surface, mode === 'auto' ? 'preview' : 'default');
      },
    });

    this.mapInstance = new Map({
      target: container,
      controls: [],
      layers: [this.zoneLayer, this.previewRowsLayer],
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

  private syncMapFeatures(
    zonePoly: PolygonCoordinates,
    mode: ZoneAutoLayoutTab,
    preview: AutoGenerateZoneLayoutPreviewResponse | null,
    sourceZone: OrchardLayoutVersionDetailDto['zones'][number] | null,
    includePos: boolean,
  ): void {
    if (!this.zoneSource || !this.previewRowsSource) {
      return;
    }

    this.zoneSource.clear();
    if (zonePoly.length > 0) {
      const rings = zonePoly.map((ring) => ring.map((pt) => fromLonLat(pt)));
      this.zoneSource.addFeature(new Feature({ geometry: new Polygon(rings) }));
    }

    this.previewRowsSource.clear();
    if (mode === 'auto' && preview) {
      for (const row of preview.rows ?? []) {
        const line = extractGeoJsonLineCoordinates(row.rowLineGeometry);
        if (line.length >= 2) {
          this.previewRowsSource.addFeature(
            new Feature({ geometry: new LineString(line.map((pt) => fromLonLat(pt))) }),
          );
        }
        for (const pos of row.positions ?? []) {
          const coord = extractGeoJsonPointCoordinate(pos);
          if (coord) {
            this.previewRowsSource.addFeature(
              new Feature({ geometry: new Point(fromLonLat(coord)) }),
            );
          }
        }
      }
    } else if (mode === 'copy' && sourceZone) {
      for (const row of sourceZone.rows ?? []) {
        const line = extractGeoJsonLineCoordinates(row.rowLineGeometry);
        if (line.length >= 2) {
          this.previewRowsSource.addFeature(
            new Feature({ geometry: new LineString(line.map((pt) => fromLonLat(pt))) }),
          );
        }
        if (includePos) {
          for (const pos of row.positions ?? []) {
            const coord = extractGeoJsonPointCoordinate(pos.coordinates);
            if (coord) {
              this.previewRowsSource.addFeature(
                new Feature({ geometry: new Point(fromLonLat(coord)) }),
              );
            }
          }
        }
      }
    }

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
    if (this.mapInstance) {
      this.mapInstance.setTarget(undefined);
      this.mapInstance = null;
    }
    this.zoneLayer = null;
    this.previewRowsLayer = null;
    this.zoneSource = null;
    this.previewRowsSource = null;
    this.initialFitApplied = false;
  }
}
