import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import type { EventsKey } from 'ol/events';
import Feature from 'ol/Feature';
import Polygon from 'ol/geom/Polygon';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import MapBrowserEvent from 'ol/MapBrowserEvent';
import { unByKey } from 'ol/Observable';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Fill, Stroke, Style } from 'ol/style';
import TileState from 'ol/TileState';
import View from 'ol/View';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { MapViewportChrome } from '@shared/components/app-map-viewport-chrome/map-viewport-chrome';
import {
  ZONE_MAP_SNAPSHOT_LOADER,
  ZoneMapAttributionSegment,
  ZoneMapPickerItem,
  ZoneMapPickerOption,
  ZoneMapSnapshot,
} from './models/zone-map-picker.model';
import {
  buildZoneMapPickerItems,
  computeCombinedWebMercatorExtent,
  toWebMercatorPolygonRings,
} from './utils/zone-map-picker.util';

const FALLBACK_CENTER: [number, number] = [11873245, 1185000];
const FIT_PADDING: [number, number, number, number] = [36, 36, 36, 36];

/**
 * Resolves the normalized feature ID string stored on an OpenLayers zone feature.
 *
 * @param feature - Candidate OpenLayers feature hit at pointer location.
 * @returns {string | null} Non-empty zone ID or null.
 */
function extractZoneFeatureId(feature: Feature): string | null {
  const rawId = feature.getId() ?? feature.get('id');
  return typeof rawId === 'string' && rawId.trim().length > 0 ? rawId : null;
}

/**
 * Checks whether the current DOM root activates dark theme styling (`.app-dark`).
 *
 * @returns {boolean} True when dark mode class is active.
 */
function canRenderOpenLayersCanvas(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const userAgent = window.navigator?.userAgent ?? '';
  return !/jsdom/i.test(userAgent);
}

/**
 * Shared companion button + lazy OpenLayers vector map modal allowing users to pick an orchard zone
 * visually beside standard `<p-select>` zone dropdowns across all orchard and monitoring features.
 */
@Component({
  selector: 'app-zone-map-picker',
  imports: [
    TranslatePipe,
    Button,
    ButtonDirective,
    Dialog,
    ModalFocus,
    Message,
    Tag,
    Tooltip,
    MapViewportChrome,
  ],
  templateUrl: './zone-map-picker.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex shrink-0',
  },
})
export class ZoneMapPicker {
  private readonly loader = inject(ZONE_MAP_SNAPSHOT_LOADER, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  /** Parent zone lookup options keeping selection constrained to active form/filter rules. */
  readonly options = input<readonly ZoneMapPickerOption[]>([]);
  /** Currently selected zone UUID, or null when cleared. */
  readonly selectedZoneId = input<string | null>(null);
  /** Enables `"All zones"` (or `clearLabelKey`) reset actions inside the picker modal. */
  readonly allowClear = input<boolean>(false);
  /** Translation key shown on the clear action inside the picker modal. */
  readonly clearLabelKey = input<string>('All zones');
  /** Disables opening the picker while zone lookup options are still loading or form is locked. */
  readonly disabled = input<boolean>(false);
  /** Deterministic `data-testid` applied to the map trigger button. */
  readonly triggerTestId = input<string>('zone-map-picker-trigger');
  /** Target route navigated to when user clicks `Orchard Map Workspace` from empty state. */
  readonly orchardMapRoute = input.required<string>();

  /** Emits chosen zone UUID (or `null` when cleared) and closes the modal. */
  readonly zoneSelected = output<string | null>();

  readonly dialogVisible = signal(false);
  readonly loading = signal(false);
  readonly errorKey = signal<string | null>(null);
  readonly snapshot = signal<ZoneMapSnapshot | null>(null);
  readonly hoveredZoneId = signal<string | null>(null);
  readonly hoveredZoneTooltipText = signal<string>('');
  readonly hoveredZonePixel = signal<readonly [number, number] | null>(null);
  readonly isSatelliteActive = signal(false);
  readonly isTilesEnabled = signal(true);
  readonly satelliteAttribution = signal<readonly ZoneMapAttributionSegment[]>([]);
  private readonly dialogShown = signal(false);

  private readonly mapViewport = viewChild<ElementRef<HTMLDivElement>>('mapViewport');
  private readonly zoneTooltipAnchor = viewChild<ElementRef<HTMLDivElement>>('zoneTooltipAnchor');
  private readonly zoneHoverTooltip = viewChild('zoneTooltipAnchor', { read: Tooltip });

  private destroyed = false;
  private loadRequestToken = 0;
  private mapGeneration = 0;
  private initialFitApplied = false;
  private mapInstance: Map | null = null;
  private satelliteAbortController: AbortController | null = null;
  private satelliteSource: XYZ | null = null;
  private tileSourceErrorKey: EventsKey | null = null;
  private tileLayer: TileLayer<XYZ> | null = null;
  private boundarySource: VectorSource<Feature<Polygon>> | null = null;
  private zonesSource: VectorSource<Feature<Polygon>> | null = null;
  private boundaryLayer: VectorLayer<VectorSource<Feature<Polygon>>> | null = null;
  private zonesLayer: VectorLayer<VectorSource<Feature<Polygon>>> | null = null;
  private mapEventKeys: EventsKey[] = [];
  private resizeObserver: ResizeObserver | null = null;

  /** Combined list of selectable zones enriched with GeoJSON map geometry when available. */
  readonly items = computed<readonly ZoneMapPickerItem[]>(() =>
    buildZoneMapPickerItems(this.options(), this.snapshot()?.zones ?? []),
  );

  /** Projected Web Mercator orchard boundary rings, or null when missing/invalid. */
  readonly boundaryRings = computed<number[][][] | null>(() =>
    toWebMercatorPolygonRings(this.snapshot()?.boundary ?? null),
  );

  /** True when at least one valid zone polygon is available for vector rendering. */
  readonly hasAnyPolygon = computed<boolean>(() =>
    this.items().some((item) => item.hasValidPolygon),
  );

  /** Display label of the zone currently hovered on the map or bottom chip strip. */
  readonly hoveredZoneLabel = computed<string | null>(() => {
    const hoveredId = this.hoveredZoneId();
    if (!hoveredId) {
      return null;
    }
    return this.items().find((item) => item.id === hoveredId)?.label ?? null;
  });

  /** Display label of the currently selected zone when present in `items`. */
  readonly selectedZoneLabel = computed<string | null>(() => {
    const selectedId = this.selectedZoneId();
    if (!selectedId) {
      return null;
    }
    return this.items().find((item) => item.id === selectedId)?.label ?? null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.loadRequestToken++;
      this.destroyMap();
    });

    effect(() => {
      const shown = this.dialogShown();
      const isLoading = this.loading();
      const err = this.errorKey();
      const hasPolygons = this.hasAnyPolygon();
      const viewportEl = this.mapViewport()?.nativeElement ?? null;

      if (!shown || isLoading || err !== null || !hasPolygons || !viewportEl) {
        return;
      }

      if (!canRenderOpenLayersCanvas()) {
        return;
      }

      untracked(() => {
        if (!this.mapInstance) {
          this.initMap(viewportEl);
        }
        this.syncVectorFeatures();
      });
    });

    effect(() => {
      const boundary = this.boundaryRings();
      const currentItems = this.items();
      if (!this.mapInstance) {
        return;
      }
      void boundary;
      void currentItems;
      untracked(() => {
        this.syncVectorFeatures();
      });
    });

    effect(() => {
      this.hoveredZoneId();
      this.selectedZoneId();
      this.zonesLayer?.changed();
    });
  }

  /**
   * Opens the visual zone selection modal and loads orchard boundary & zone polygons.
   */
  openDialog(): void {
    if (this.disabled()) {
      return;
    }
    this.dialogVisible.set(true);
    void this.loadSnapshotData(false);
  }

  /**
   * Forces reloading the orchard map snapshot after a transient fetch failure.
   */
  reloadMap(): void {
    void this.loadSnapshotData(true);
  }

  /**
   * Marks the modal body visible so OpenLayers can bind safely after dialog open animation.
   */
  onDialogShown(): void {
    this.dialogShown.set(true);
    if (this.mapInstance) {
      this.mapInstance.updateSize();
      this.fitToExtent();
    }
  }

  /**
   * Disposes OpenLayers canvas state and transient hover markers when the dialog hides.
   */
  onDialogHidden(): void {
    this.dialogShown.set(false);
    this.hoveredZoneId.set(null);
    this.hideZoneHoverTooltip();
    this.destroyMap();
  }

  /**
   * Updates dialog visibility binding cleanly from PrimeNG `onHide` / two-way state.
   *
   * @param visible - Updated modal visibility flag.
   */
  onVisibleChange(visible: boolean): void {
    this.dialogVisible.set(visible);
  }

  /**
   * Clears active map hover highlight and floating PrimeNG tooltip when pointer leaves the canvas.
   */
  onMapPointerLeave(): void {
    this.hoveredZoneId.set(null);
    this.hideZoneHoverTooltip();
    const targetEl = this.mapInstance?.getTargetElement();
    if (targetEl) {
      targetEl.style.cursor = '';
    }
  }

  /**
   * Updates hovered zone highlight state and positions the floating PrimeNG tooltip at pointer pixel.
   *
   * @param zoneId - Hovered zone UUID, or null when pointer is outside any zone polygon.
   * @param pixel - Viewport pixel coordinates `[x, y]`, or null when unavailable.
   */
  applyCanvasZoneHover(zoneId: string | null, pixel: readonly [number, number] | null): void {
    if (!zoneId || !pixel) {
      this.hoveredZoneId.set(null);
      this.hideZoneHoverTooltip();
      return;
    }

    const rawLabel = this.items().find((item) => item.id === zoneId)?.label;
    const label = typeof rawLabel === 'string' ? rawLabel.trim() : '';
    if (!label) {
      this.hoveredZoneId.set(zoneId);
      this.hideZoneHoverTooltip();
      return;
    }

    const coords: readonly [number, number] = [pixel[0], pixel[1]];
    if (this.hoveredZoneId() === zoneId && this.hoveredZoneTooltipText() === label) {
      this.hoveredZonePixel.set(coords);
      this.syncHoverAnchorCoordinates(this.zoneTooltipAnchor()?.nativeElement, coords);
      const tip = this.zoneHoverTooltip();
      if (tip?.active && tip.container) {
        tip.align();
      }
      return;
    }

    this.hoveredZoneId.set(zoneId);
    this.hoveredZoneTooltipText.set(label);
    this.hoveredZonePixel.set(coords);
    this.syncHoverAnchorCoordinates(this.zoneTooltipAnchor()?.nativeElement, coords);

    const tip = this.zoneHoverTooltip();
    if (tip) {
      tip.setOption({ tooltipLabel: label });
      if (tip.active && tip.container) {
        tip.updateText();
        tip.align();
      } else {
        tip.activate();
      }
    }
  }

  /**
   * Computes OpenLayers fill and stroke styling for the orchard boundary polygon,
   * adding a dark outer casing when the MapTiler satellite basemap is active.
   *
   * @returns {Style | Style[]} Boundary style or cased style array.
   */
  createBoundaryStyle(): Style | Style[] {
    if (this.isSatelliteActive() && this.isTilesEnabled()) {
      return [
        new Style({
          fill: new Fill({ color: 'rgba(16, 185, 129, 0.05)' }),
          stroke: new Stroke({ color: 'rgba(15, 23, 42, 0.85)', width: 4.5 }),
        }),
        new Style({
          stroke: new Stroke({ color: '#10b981', width: 2 }),
        }),
      ];
    }
    return new Style({
      fill: new Fill({ color: 'rgba(16, 185, 129, 0.05)' }),
      stroke: new Stroke({ color: '#10b981', width: 2 }),
    });
  }

  /**
   * Computes OpenLayers fill and stroke styling for a zone polygon without permanent canvas text labels.
   * Adds dark outer casing over satellite imagery for crisp legibility.
   *
   * @param featureLike - Candidate OpenLayers feature hit during layer render.
   * @returns {Style | Style[]} Polygon style reflecting selection, hover, and basemap mode.
   */
  createZoneFeatureStyle(featureLike: unknown): Style | Style[] {
    const id = featureLike instanceof Feature ? extractZoneFeatureId(featureLike) : null;
    const isSelected = Boolean(id && id === this.selectedZoneId());
    const isHovered = Boolean(id && id === this.hoveredZoneId());
    const satelliteActive = this.isSatelliteActive() && this.isTilesEnabled();

    const fillColor = isSelected
      ? 'rgba(245, 158, 11, 0.22)'
      : isHovered
        ? 'rgba(14, 165, 233, 0.24)'
        : 'rgba(14, 165, 233, 0.12)';
    const strokeColor = isSelected ? '#f59e0b' : isHovered ? '#38bdf8' : '#0ea5e9';
    const strokeWidth = isSelected ? 3.5 : isHovered ? 3 : 2.5;
    const zIndex = isSelected ? 3 : isHovered ? 2 : 1;

    if (satelliteActive) {
      return [
        new Style({
          zIndex,
          fill: new Fill({ color: fillColor }),
          stroke: new Stroke({ color: 'rgba(15, 23, 42, 0.85)', width: strokeWidth + 2 }),
        }),
        new Style({
          zIndex,
          stroke: new Stroke({ color: strokeColor, width: strokeWidth }),
        }),
      ];
    }

    return new Style({
      zIndex,
      fill: new Fill({ color: fillColor }),
      stroke: new Stroke({ color: strokeColor, width: strokeWidth }),
    });
  }

  /**
   * Toggles visibility of the MapTiler satellite base layer and refreshes vector casings.
   */
  toggleTiles(): void {
    const next = !this.isTilesEnabled();
    this.isTilesEnabled.set(next);
    this.tileLayer?.setVisible(next);
    this.boundaryLayer?.changed();
    this.zonesLayer?.changed();
  }

  /**
   * Emits the chosen zone UUID (or `null` when cleared) and closes the picker dialog.
   *
   * @param zoneId - Chosen zone UUID or null.
   */
  selectZone(zoneId: string | null): void {
    this.hideZoneHoverTooltip();
    this.zoneSelected.emit(zoneId);
    this.dialogVisible.set(false);
  }

  /**
   * Closes the picker dialog and navigates to the Orchard Map Workspace (`mode=zones`).
   */
  openOrchardMapWorkspace(): void {
    this.dialogVisible.set(false);
    void this.router?.navigate([this.orchardMapRoute()], {
      queryParams: { mode: 'zones' },
    });
  }

  /**
   * Zooms the vector map camera inward smoothly around its center.
   */
  zoomIn(): void {
    const view = this.mapInstance?.getView();
    const zoom = view?.getZoom();
    if (view && typeof zoom === 'number') {
      view.animate({ zoom: Math.min(zoom + 1, 21), duration: 180 });
    }
  }

  /**
   * Zooms the vector map camera outward smoothly around its center.
   */
  zoomOut(): void {
    const view = this.mapInstance?.getView();
    const zoom = view?.getZoom();
    if (view && typeof zoom === 'number') {
      view.animate({ zoom: Math.max(zoom - 1, 2), duration: 180 });
    }
  }

  /**
   * Re-centers and fits all orchard boundary and zone polygons cleanly inside the viewport.
   */
  fitToExtent(): void {
    const map = this.mapInstance;
    if (!map) {
      return;
    }
    const extent = computeCombinedWebMercatorExtent(this.boundaryRings(), this.items());
    if (!extent) {
      return;
    }
    const size = map.getSize();
    if (!size || size[0] <= 0 || size[1] <= 0) {
      return;
    }
    map.getView().fit(extent, {
      padding: FIT_PADDING,
      maxZoom: 20,
      duration: 180,
    });
    this.initialFitApplied = true;
  }

  private async loadSnapshotData(forceRefresh: boolean): Promise<void> {
    if (!this.loader) {
      this.loading.set(false);
      this.errorKey.set('Could not load orchard map zones.');
      return;
    }

    const token = ++this.loadRequestToken;
    this.loading.set(true);
    this.errorKey.set(null);

    const result = await this.loader.loadSnapshot(forceRefresh);
    if (this.destroyed || token !== this.loadRequestToken || !this.dialogVisible()) {
      return;
    }

    this.loading.set(false);
    if (result.ok) {
      this.initialFitApplied = false;
      this.snapshot.set(result.value);
      return;
    }

    if (result.discarded) {
      this.dialogVisible.set(false);
      return;
    }

    this.errorKey.set(result.errorKey);
  }

  private initMap(container: HTMLDivElement): void {
    this.destroyMap();
    const gen = ++this.mapGeneration;

    this.boundarySource = new VectorSource<Feature<Polygon>>();
    this.boundaryLayer = new VectorLayer({
      source: this.boundarySource,
      style: () => this.createBoundaryStyle(),
    });

    this.zonesSource = new VectorSource<Feature<Polygon>>();
    this.zonesLayer = new VectorLayer({
      source: this.zonesSource,
      style: (featureLike) => this.createZoneFeatureStyle(featureLike),
    });

    this.mapInstance = new Map({
      target: container,
      controls: [],
      layers: [this.boundaryLayer, this.zonesLayer],
      view: new View({
        center: FALLBACK_CENTER,
        zoom: 16,
        minZoom: 2,
        maxZoom: 21,
      }),
    });

    void this.attachSatelliteBasemap(gen);

    const moveKey = this.mapInstance.on('pointermove', (evt) => {
      if (evt instanceof MapBrowserEvent && evt.dragging) {
        this.hideZoneHoverTooltip();
        return;
      }
      const pixel: readonly [number, number] | null =
        Array.isArray(evt.pixel) && evt.pixel.length >= 2 ? [evt.pixel[0], evt.pixel[1]] : null;
      const zoneId = pixel ? this.findZoneIdAtPixel(evt.pixel) : null;
      this.applyCanvasZoneHover(zoneId, pixel);
      const targetEl = this.mapInstance?.getTargetElement();
      if (targetEl) {
        targetEl.style.cursor = zoneId ? 'pointer' : '';
      }
    });

    const clickKey = this.mapInstance.on('singleclick', (evt) => {
      const zoneId = this.findZoneIdAtPixel(evt.pixel);
      if (zoneId) {
        this.selectZone(zoneId);
      }
    });

    this.mapEventKeys = [moveKey, clickKey];

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0 && this.mapInstance) {
            this.mapInstance.updateSize();
            if (!this.initialFitApplied) {
              this.fitToExtent();
            }
          }
        }
      });
      this.resizeObserver.observe(container);
    }
  }

  private hideZoneHoverTooltip(): void {
    this.hoveredZoneTooltipText.set('');
    this.hoveredZonePixel.set(null);
    const tip = this.zoneHoverTooltip();
    tip?.setOption({ tooltipLabel: '' });
    tip?.deactivate();
  }

  private syncHoverAnchorCoordinates(
    anchorEl: HTMLElement | undefined,
    pixel: readonly [number, number],
  ): void {
    if (anchorEl) {
      anchorEl.style.left = `${pixel[0]}px`;
      anchorEl.style.top = `${pixel[1]}px`;
    }
  }

  private findZoneIdAtPixel(pixel: number[]): string | null {
    const map = this.mapInstance;
    const zonesLayer = this.zonesLayer;
    if (!map || !zonesLayer) {
      return null;
    }

    let foundId: string | null = null;
    map.forEachFeatureAtPixel(
      pixel,
      (featureLike) => {
        if (featureLike instanceof Feature) {
          const id = extractZoneFeatureId(featureLike);
          if (id) {
            foundId = id;
            return true;
          }
        }
        return false;
      },
      {
        layerFilter: (layer) => layer === zonesLayer,
        hitTolerance: 4,
      },
    );
    return foundId;
  }

  private syncVectorFeatures(): void {
    if (!this.boundarySource || !this.zonesSource) {
      return;
    }

    this.boundarySource.clear();
    const boundary = this.boundaryRings();
    if (boundary) {
      this.boundarySource.addFeature(new Feature({ geometry: new Polygon(boundary) }));
    }

    this.zonesSource.clear();
    for (const item of this.items()) {
      const rings = toWebMercatorPolygonRings(item.polygon);
      if (!rings) {
        continue;
      }
      const feature = new Feature({
        geometry: new Polygon(rings),
        id: item.id,
        label: item.label,
      });
      feature.setId(item.id);
      this.zonesSource.addFeature(feature);
    }

    if (!this.initialFitApplied) {
      this.fitToExtent();
    }
  }

  private async attachSatelliteBasemap(gen: number): Promise<void> {
    if (!this.loader?.loadSatelliteTiles || this.destroyed || gen !== this.mapGeneration) {
      return;
    }

    const controller = new AbortController();
    this.satelliteAbortController = controller;
    const tiles = await this.loader.loadSatelliteTiles(controller.signal);

    if (this.satelliteAbortController === controller) {
      this.satelliteAbortController = null;
    }
    if (this.destroyed || gen !== this.mapGeneration || !this.mapInstance || !tiles) {
      return;
    }

    const satelliteSource = new XYZ({
      url: tiles.tileUrlTemplate,
      minZoom: tiles.minzoom,
      maxZoom: tiles.maxzoom,
      tileSize: tiles.tileSize,
      crossOrigin: 'anonymous',
      referrerPolicy: 'origin',
    });

    if (tiles.validateTileUrl) {
      const validateTileUrl = tiles.validateTileUrl;
      const defaultLoad = satelliteSource.getTileLoadFunction();
      satelliteSource.setTileLoadFunction((tile, src) => {
        if (!validateTileUrl(src)) {
          tile.setState(TileState.EMPTY);
          return;
        }
        defaultLoad(tile, src);
      });
    }

    this.tileSourceErrorKey = satelliteSource.on('tileloaderror', () => {
      if (this.destroyed || gen !== this.mapGeneration) {
        return;
      }
      this.detachSatelliteLayer();
      this.boundaryLayer?.changed();
      this.zonesLayer?.changed();
    });

    this.satelliteSource = satelliteSource;
    this.tileLayer = new TileLayer({
      source: satelliteSource,
      visible: this.isTilesEnabled(),
    });
    this.mapInstance.getLayers().insertAt(0, this.tileLayer);
    this.satelliteAttribution.set(tiles.attributionSegments);
    this.isSatelliteActive.set(true);
    this.boundaryLayer?.changed();
    this.zonesLayer?.changed();
  }

  private detachSatelliteLayer(): void {
    if (this.tileSourceErrorKey) {
      unByKey(this.tileSourceErrorKey);
      this.tileSourceErrorKey = null;
    }
    if (this.tileLayer && this.mapInstance) {
      this.mapInstance.removeLayer(this.tileLayer);
    }
    this.tileLayer?.dispose();
    this.tileLayer = null;
    this.satelliteSource?.dispose();
    this.satelliteSource = null;
    this.isSatelliteActive.set(false);
    this.satelliteAttribution.set([]);
  }

  private destroyMap(): void {
    this.mapGeneration++;
    if (this.satelliteAbortController) {
      try {
        this.satelliteAbortController.abort();
      } catch {
        // Ignore abort errors
      }
      this.satelliteAbortController = null;
    }
    this.hideZoneHoverTooltip();
    this.detachSatelliteLayer();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.mapEventKeys.length > 0) {
      unByKey(this.mapEventKeys);
      this.mapEventKeys = [];
    }
    if (this.mapInstance) {
      this.mapInstance.setTarget(undefined);
      this.mapInstance = null;
    }
    this.boundaryLayer = null;
    this.zonesLayer = null;
    this.boundarySource = null;
    this.zonesSource = null;
    this.initialFitApplied = false;
  }
}
