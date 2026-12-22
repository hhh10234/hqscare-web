import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { CommonModule, DecimalPipe } from '@angular/common';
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
import { RelocateOrchardResponse as RelocateOrchardResponseDto } from '@api/models/relocate-orchard-response';
import { ThemeService } from '@core/theme/theme.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MapViewportChrome } from '@shared/components/app-map-viewport-chrome/map-viewport-chrome';
import {
  ZONE_MAP_SNAPSHOT_LOADER,
  ZoneMapAttributionSegment,
} from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import type { EventsKey } from 'ol/events';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable';
import { fromLonLat, toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import View from 'ol/View';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { Tooltip } from 'primeng/tooltip';
import { MapSurface, PolygonCoordinates, Position2D } from '../models/orchard-geo.model';
import { resolveValidationErrorText } from '@core/orchard-context/utils/orchard-error.util';
import { calculatePolygonExtent } from '../utils/orchard-geo.util';
import {
  attachPreviewSatelliteLayer,
  canRenderOpenLayersCanvas,
  createCanonicalBoundaryStyles,
  createCanonicalPositionStyles,
  createGhostBoundaryStyles,
  resolvePreviewMapSurface,
  SatelliteLayerHandle,
  zoomPreviewMap,
} from '../utils/orchard-ol-preview.util';
import {
  calculateApproximateShiftMeters,
  computePolygonCenterLonLat,
  isValidRelocateTargetCenter,
  translatePolygonToTargetCenter,
} from '../utils/orchard-relocate.util';
import { OrchardBoundaryCoordinator } from '../orchard-boundary.coordinator';

const FALLBACK_CENTER_LONLAT: Position2D = [106.68, 10.77];

function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Interactive modal allowing the orchard owner to relocate the entire orchard layout
 * (`Boundary`, `Zones`, `PlantingRows`, `PlantPositions`) to a new map center while
 * automatically capturing a system pre-relocate layout snapshot on the server.
 */
@Component({
  selector: 'app-orchard-relocate-dialog',
  standalone: true,
  imports: [
    CommonModule,
    DecimalPipe,
    FormsModule,
    TranslatePipe,
    ButtonModule,
    DialogModule,
    ModalFocus,
    InputNumberModule,
    MessageModule,
    Tooltip,
    MapViewportChrome,
  ],
  templateUrl: './orchard-relocate-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardRelocateDialog {
  private readonly boundaryCoordinator = inject(OrchardBoundaryCoordinator, { optional: true });
  private readonly tileLoader = inject(ZONE_MAP_SNAPSHOT_LOADER, { optional: true });
  private readonly themeService = inject(ThemeService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly localMessages = inject(MessageService, { optional: true });

  readonly visible = model<boolean>(false);
  readonly boundaryCoordinates = input<PolygonCoordinates>([]);

  readonly relocated = output<RelocateOrchardResponseDto>();

  readonly targetLon = signal<number | null>(null);
  readonly targetLat = signal<number | null>(null);
  private submitAttempt = 0;
  readonly submitting = signal<boolean>(false);
  readonly errorKey = signal<string | null>(null);
  readonly traceId = signal<string | null>(null);
  readonly fieldErrors = signal<Readonly<Record<string, string>>>({});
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
  private readonly mapViewport = viewChild<ElementRef<HTMLDivElement>>('relocateMapViewport');

  private destroyed = false;
  private initialFitApplied = false;
  private mapInstance: Map | null = null;
  private satelliteHandle: SatelliteLayerHandle | null = null;
  private currentSource: VectorSource<Feature<Polygon>> | null = null;
  private previewSource: VectorSource<Feature<Polygon | Point>> | null = null;
  private currentLayer: VectorLayer<VectorSource<Feature<Polygon>>> | null = null;
  private previewLayer: VectorLayer<VectorSource<Feature<Polygon | Point>>> | null = null;
  private clickEventKey: EventsKey | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private wasVisible = false;

  readonly sourceCenter = computed<Position2D | null>(() =>
    computePolygonCenterLonLat(this.boundaryCoordinates()),
  );

  readonly previewCoordinates = computed<PolygonCoordinates>(() => {
    const coords = this.boundaryCoordinates();
    const fromCenter = this.sourceCenter();
    const lon = this.targetLon();
    const lat = this.targetLat();
    if (!fromCenter || !isValidRelocateTargetCenter(lon, lat) || lon === null || lat === null) {
      return [];
    }
    return translatePolygonToTargetCenter(coords, fromCenter, [lon, lat]);
  });

  readonly shiftDistanceMeters = computed<number>(() => {
    const fromCenter = this.sourceCenter();
    const lon = this.targetLon();
    const lat = this.targetLat();
    if (!fromCenter || !isValidRelocateTargetCenter(lon, lat) || lon === null || lat === null) {
      return 0;
    }
    return calculateApproximateShiftMeters(fromCenter, [lon, lat]);
  });

  readonly isTargetValid = computed<boolean>(() => {
    const fromCenter = this.sourceCenter();
    return Boolean(fromCenter && isValidRelocateTargetCenter(this.targetLon(), this.targetLat()));
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.destroyMap();
    });

    effect(() => {
      const isVisible = this.visible();
      const boundary = this.boundaryCoordinates();
      untracked(() => {
        if (isVisible && !this.wasVisible) {
          this.wasVisible = true;
          this.initializeDraft(boundary);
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
      const sourceCoords = this.boundaryCoordinates();
      const previewCoords = this.previewCoordinates();
      const lon = this.targetLon();
      const lat = this.targetLat();
      if (!shown || !viewport || !canRenderOpenLayersCanvas()) {
        return;
      }
      void sourceCoords;
      void previewCoords;
      void lon;
      void lat;
      untracked(() => {
        if (!this.mapInstance) {
          this.initMap(viewport);
        }
        this.syncFeatures();
      });
    });

    effect(() => {
      this.mapSurface();
      this.currentLayer?.changed();
      this.previewLayer?.changed();
    });
  }

  onDialogShown(): void {
    this.dialogShown.set(true);
    if (this.mapInstance) {
      this.mapInstance.updateSize();
      this.fitExtent();
    }
  }

  onDialogHidden(): void {
    this.dialogShown.set(false);
    this.destroyMap();
  }

  onVisibleChange(nextVisible: boolean): void {
    if (!nextVisible && this.submitting()) {
      return;
    }
    this.visible.set(nextVisible);
  }

  onLongitudeChange(value: number | null): void {
    this.targetLon.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
    this.clearCoordinateError('longitude');
  }

  onLatitudeChange(value: number | null): void {
    this.targetLat.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
    this.clearCoordinateError('latitude');
  }

  resetToCurrentCenter(): void {
    const center = this.sourceCenter();
    if (!center) {
      return;
    }
    this.targetLon.set(roundCoord(center[0]));
    this.targetLat.set(roundCoord(center[1]));
    this.errorKey.set(null);
    this.traceId.set(null);
    this.fieldErrors.set({});
    this.fitExtent();
  }

  fitExtent(): void {
    const map = this.mapInstance;
    if (!map) {
      return;
    }
    const sourceExtent = calculatePolygonExtent(this.boundaryCoordinates());
    const previewExtent = calculatePolygonExtent(this.previewCoordinates());
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;

    for (const ext of [sourceExtent, previewExtent]) {
      if (!ext) continue;
      if (ext[0] < minLon) minLon = ext[0];
      if (ext[1] < minLat) minLat = ext[1];
      if (ext[2] > maxLon) maxLon = ext[2];
      if (ext[3] > maxLat) maxLat = ext[3];
    }

    if (!Number.isFinite(minLon)) {
      const fallback = fromLonLat(this.sourceCenter() ?? FALLBACK_CENTER_LONLAT);
      map.getView().setCenter(fallback);
      map.getView().setZoom(16);
      return;
    }

    const sw = fromLonLat([minLon, minLat]);
    const ne = fromLonLat([maxLon, maxLat]);
    const extent: [number, number, number, number] = [sw[0], sw[1], ne[0], ne[1]];
    const size = map.getSize();
    if (size && size[0] > 0 && size[1] > 0) {
      map.getView().fit(extent, { padding: [36, 36, 36, 36], maxZoom: 19, duration: 180 });
      this.initialFitApplied = true;
    }
  }

  zoomIn(): void {
    zoomPreviewMap(this.mapInstance, 1);
  }

  zoomOut(): void {
    zoomPreviewMap(this.mapInstance, -1);
  }

  toggleTiles(): void {
    const next = !this.isTilesEnabled();
    this.isTilesEnabled.set(next);
    this.satelliteHandle?.setVisible(next);
  }

  async submit(): Promise<void> {
    if (this.submitting() || !this.boundaryCoordinator) {
      return;
    }

    const lon = this.targetLon();
    const lat = this.targetLat();
    const nextFieldErrors: Record<string, string> = {};
    if (lon === null || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      nextFieldErrors['longitude'] = 'Target center longitude must be between -180 and 180.';
    }
    if (lat === null || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      nextFieldErrors['latitude'] = 'Target center latitude must be between -90 and 90.';
    }
    if (Object.keys(nextFieldErrors).length > 0 || lon === null || lat === null) {
      this.fieldErrors.set(nextFieldErrors);
      this.errorKey.set('Submitted data is invalid.');
      return;
    }

    const attempt = ++this.submitAttempt;
    const boundary = this.boundaryCoordinates();
    this.submitting.set(true);
    this.errorKey.set(null);
    this.traceId.set(null);
    this.fieldErrors.set({});

    const outcome = await this.boundaryCoordinator.relocate({
      longitude: lon,
      latitude: lat,
    });

    if (this.destroyed) {
      return;
    }

    this.submitting.set(false);
    if (!outcome.ok) {
      if (outcome.error.isSessionDiscarded) {
        this.visible.set(false);
        return;
      }
      /** @returns Whether this response still belongs to the submitted coordinates. */
      const owns = (): boolean =>
        !this.destroyed &&
        this.visible() &&
        this.boundaryCoordinates() === boundary &&
        attempt === this.submitAttempt &&
        this.targetLon() === lon &&
        this.targetLat() === lat;
      if (!owns()) return;
      const parsed = outcome.error;
      const mappedFields: Record<string, string> = {};
      let unmapped: string | undefined;
      for (const item of parsed.validationErrors ?? []) {
        const text = resolveValidationErrorText(item);
        if (item.field === 'targetCenter.longitude') {
          mappedFields['longitude'] = text;
        } else if (item.field === 'targetCenter.latitude') {
          mappedFields['latitude'] = text;
        } else {
          unmapped ??= text;
        }
      }
      this.fieldErrors.set(mappedFields);
      this.traceId.set(parsed.traceId ?? null);
      const codeKey = parsed.errorCode
        ? resolveValidationErrorText({ code: parsed.errorCode })
        : null;
      const messages = this.localMessages;
      if (
        !outcome.globallyHandled &&
        (parsed.status === 409 || unmapped || Object.keys(mappedFields).length === 0)
      ) {
        this.modalToast.show({
          key: unmapped ?? codeKey ?? 'Failed to relocate orchard.',
          messages,
          owns,
        });
      }
      return;
    }

    this.visible.set(false);
    this.relocated.emit(outcome.response);
  }

  private initializeDraft(boundary: PolygonCoordinates): void {
    const center = computePolygonCenterLonLat(boundary);
    this.targetLon.set(center ? roundCoord(center[0]) : null);
    this.targetLat.set(center ? roundCoord(center[1]) : null);
    this.errorKey.set(null);
    this.traceId.set(null);
    this.fieldErrors.set({});
    this.initialFitApplied = false;
  }

  private clearCoordinateError(field: 'longitude' | 'latitude'): void {
    const current = this.fieldErrors();
    if (Object.prototype.hasOwnProperty.call(current, field)) {
      const next = { ...current };
      delete next[field];
      this.fieldErrors.set(next);
    }
    this.errorKey.set(null);
    this.traceId.set(null);
  }

  private initMap(container: HTMLDivElement): void {
    this.destroyMap();

    this.currentSource = new VectorSource<Feature<Polygon>>();
    this.currentLayer = new VectorLayer({
      source: this.currentSource,
      style: () => createGhostBoundaryStyles(this.mapSurface()),
    });

    this.previewSource = new VectorSource<Feature<Polygon | Point>>();
    this.previewLayer = new VectorLayer({
      source: this.previewSource,
      style: (featureLike) => {
        const surface = this.mapSurface();
        const geom = featureLike instanceof Feature ? featureLike.getGeometry() : null;
        if (geom instanceof Point) {
          return createCanonicalPositionStyles(surface, { kind: 'relocateTarget' });
        }
        return createCanonicalBoundaryStyles(geom instanceof Polygon ? geom : null, surface);
      },
    });

    const center = fromLonLat(this.sourceCenter() ?? FALLBACK_CENTER_LONLAT);
    this.mapInstance = new Map({
      target: container,
      controls: [],
      layers: [this.currentLayer, this.previewLayer],
      view: new View({
        center,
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
      if (this.submitting()) {
        return;
      }
      const lonLat = toLonLat(evt.coordinate);
      if (lonLat.length >= 2 && Number.isFinite(lonLat[0]) && Number.isFinite(lonLat[1])) {
        this.targetLon.set(roundCoord(lonLat[0]));
        this.targetLat.set(roundCoord(lonLat[1]));
        this.errorKey.set(null);
        this.fieldErrors.set({});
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

  private syncFeatures(): void {
    if (!this.currentSource || !this.previewSource) {
      return;
    }

    this.currentSource.clear();
    const curRings = this.boundaryCoordinates().map((ring) => ring.map((pt) => fromLonLat(pt)));
    if (curRings.length > 0) {
      this.currentSource.addFeature(new Feature({ geometry: new Polygon(curRings) }));
    }

    this.previewSource.clear();
    const nextPoly = this.previewCoordinates();
    if (nextPoly.length > 0) {
      const nextRings = nextPoly.map((ring) => ring.map((pt) => fromLonLat(pt)));
      this.previewSource.addFeature(new Feature({ geometry: new Polygon(nextRings) }));
    }

    const lon = this.targetLon();
    const lat = this.targetLat();
    if (isValidRelocateTargetCenter(lon, lat) && lon !== null && lat !== null) {
      this.previewSource.addFeature(new Feature({ geometry: new Point(fromLonLat([lon, lat])) }));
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
    if (this.clickEventKey) {
      unByKey(this.clickEventKey);
      this.clickEventKey = null;
    }
    if (this.mapInstance) {
      this.mapInstance.setTarget(undefined);
      this.mapInstance = null;
    }
    this.currentLayer = null;
    this.previewLayer = null;
    this.currentSource = null;
    this.previewSource = null;
    this.initialFitApplied = false;
  }
}
