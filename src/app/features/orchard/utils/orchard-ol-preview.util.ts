import { ZoneMapAttributionSegment } from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import type { EventsKey } from 'ol/events';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import TileLayer from 'ol/layer/Tile';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable';
import { fromLonLat } from 'ol/proj';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Fill, Stroke, Style, Text as TextStyle } from 'ol/style';
import TileState from 'ol/TileState';
import { MapSurface, Position2D } from '../models/orchard-geo.model';

export interface PreviewSatelliteTileConfig {
  readonly tileUrlTemplate: string;
  readonly minzoom: number;
  readonly maxzoom: number;
  readonly tileSize: number;
  readonly attributionSegments: readonly ZoneMapAttributionSegment[];
  readonly validateTileUrl?: (url: string) => boolean;
}

export interface PreviewSatelliteTileLoader {
  readonly loadSatelliteTiles?: (signal: AbortSignal) => Promise<PreviewSatelliteTileConfig | null>;
}

export interface SatelliteLayerHandle {
  setVisible(visible: boolean): void;
  dispose(): void;
}

export type CanonicalPreviewPositionKind =
  'occupied' | 'empty' | 'historyEmpty' | 'dead' | 'removed' | 'preview' | 'relocateTarget';

/**
 * Resolves the active GIS visual surface palette (`'satellite' | 'dark' | 'light'`)
 * matching `MapEditorComponent` contrast rules across all preview and picker maps.
 *
 * @param {boolean} isSatelliteAvailable - Whether satellite tile config loaded cleanly.
 * @param {boolean} isTilesEnabled - Whether base map tiles are currently toggled on.
 * @param {boolean} isDarkTheme - Whether application dark mode is active.
 * @returns {MapSurface} Resolved GIS visual surface token.
 */
export function resolvePreviewMapSurface(
  isSatelliteAvailable: boolean,
  isTilesEnabled: boolean,
  isDarkTheme: boolean,
): MapSurface {
  if (isSatelliteAvailable && isTilesEnabled) {
    return 'satellite';
  }
  return isDarkTheme ? 'dark' : 'light';
}

function getPreviewSurfaceCasingColor(surface: MapSurface): string {
  return surface === 'light' ? 'rgba(255, 255, 255, 0.9)' : 'rgba(15, 23, 42, 0.85)';
}

function getPreviewHoleCutoutFillColor(surface: MapSurface): string {
  return surface === 'light' ? 'rgba(255, 255, 255, 0.65)' : 'rgba(15, 23, 42, 0.65)';
}

function getPreviewPointCasingColor(surface: MapSurface): string {
  return surface === 'light' ? '#ffffff' : '#0f172a';
}

function getPreviewPointTextColor(surface: MapSurface): string {
  return surface === 'light' ? '#0f172a' : '#f8fafc';
}

/**
 * Builds canonical orchard boundary polygon styles (`#10b981` emerald border, subtle fill,
 * dashed `#f43f5e` exclusion holes, and surface-aware casing) matching `MapEditorComponent`.
 *
 * @param {Polygon | null} polygon - Optional projected boundary geometry for hole ring extraction.
 * @param {MapSurface} surface - Active GIS visual surface.
 * @returns {Style[]} Ordered OpenLayers styles.
 */
export function createCanonicalBoundaryStyles(
  polygon: Polygon | null,
  surface: MapSurface,
): Style[] {
  const casingColor = getPreviewSurfaceCasingColor(surface);
  const holeFillColor = getPreviewHoleCutoutFillColor(surface);
  const rings = polygon?.getLinearRings() ?? [];

  if (rings.length > 1) {
    const styles: Style[] = [
      new Style({
        fill: new Fill({ color: 'rgba(16, 185, 129, 0.05)' }),
      }),
      new Style({
        geometry: new LineString(rings[0].getCoordinates()),
        stroke: new Stroke({ color: casingColor, width: 4.5 }),
      }),
      new Style({
        geometry: new LineString(rings[0].getCoordinates()),
        stroke: new Stroke({ color: '#10b981', width: 2 }),
      }),
    ];

    for (let i = 1; i < rings.length; i++) {
      styles.push(
        new Style({
          geometry: new Polygon([rings[i].getCoordinates()]),
          fill: new Fill({ color: holeFillColor }),
          stroke: new Stroke({
            color: '#f43f5e',
            width: 2,
            lineDash: [6, 4],
          }),
        }),
      );
    }

    return styles;
  }

  return [
    new Style({
      stroke: new Stroke({ color: casingColor, width: 4.5 }),
    }),
    new Style({
      fill: new Fill({ color: 'rgba(16, 185, 129, 0.05)' }),
      stroke: new Stroke({ color: '#10b981', width: 2 }),
    }),
  ];
}

/**
 * Builds muted dashed ghost boundary styles used to contrast an original orchard boundary
 * against a shifted live preview during relocation.
 *
 * @param {MapSurface} surface - Active GIS visual surface.
 * @returns {Style[]} Ghost boundary styles.
 */
export function createGhostBoundaryStyles(surface: MapSurface): Style[] {
  return [
    new Style({
      stroke: new Stroke({ color: getPreviewSurfaceCasingColor(surface), width: 4 }),
    }),
    new Style({
      fill: new Fill({ color: 'rgba(148, 163, 184, 0.08)' }),
      stroke: new Stroke({ color: '#94a3b8', width: 2, lineDash: [6, 4] }),
    }),
  ];
}

/**
 * Builds canonical zone polygon styles (`#0ea5e9` unselected, `#f59e0b` selected)
 * with surface-aware casing matching `MapEditorComponent`.
 *
 * @param {MapSurface} surface - Active GIS visual surface.
 * @param {boolean} selected - Whether the zone is currently selected.
 * @returns {Style[]} Ordered OpenLayers styles.
 */
export function createCanonicalZoneStyles(surface: MapSurface, selected: boolean): Style[] {
  const casingColor = getPreviewSurfaceCasingColor(surface);
  const strokeColor = selected ? '#f59e0b' : '#0ea5e9';
  const fillColor = selected ? 'rgba(245, 158, 11, 0.22)' : 'rgba(14, 165, 233, 0.12)';
  const strokeWidth = selected ? 3.5 : 2.5;
  const casingWidth = selected ? 6 : 4.5;
  const zIndex = selected ? 3 : 1;

  return [
    new Style({
      zIndex,
      stroke: new Stroke({ color: casingColor, width: casingWidth }),
    }),
    new Style({
      zIndex,
      fill: new Fill({ color: fillColor }),
      stroke: new Stroke({ color: strokeColor, width: strokeWidth }),
    }),
  ];
}

/**
 * Builds canonical dual-stroke planting row styles matching `PlantingRowLineController`
 * (`#0284c7` / `#fde047` default, `#f59e0b` selected, `#d946ef` preview).
 *
 * @param {MapSurface} surface - Active GIS visual surface.
 * @param {'default' | 'selected' | 'preview'} mode - Visual emphasis mode.
 * @returns {Style[]} Dual-stroke cased line styles.
 */
export function createCanonicalRowStyles(
  surface: MapSurface,
  mode: 'default' | 'selected' | 'preview',
): Style[] {
  const casingColor = getPreviewSurfaceCasingColor(surface);
  if (mode === 'preview') {
    return [
      new Style({
        stroke: new Stroke({ color: casingColor, width: 6 }),
        zIndex: 12,
      }),
      new Style({
        stroke: new Stroke({ color: '#d946ef', width: 3.25 }),
        zIndex: 13,
      }),
    ];
  }
  if (mode === 'selected') {
    return [
      new Style({
        stroke: new Stroke({ color: casingColor, width: 7 }),
        zIndex: 10,
      }),
      new Style({
        stroke: new Stroke({ color: '#f59e0b', width: 4 }),
        zIndex: 11,
      }),
    ];
  }
  const strokeColor = surface === 'light' ? '#0284c7' : '#fde047';
  return [
    new Style({
      stroke: new Stroke({ color: casingColor, width: 5.5 }),
      zIndex: 4,
    }),
    new Style({
      stroke: new Stroke({ color: strokeColor, width: 2.5 }),
      zIndex: 5,
    }),
  ];
}

/**
 * Builds canonical plant position marker styles matching `PlantPositionPointController`
 * across live/historical snapshots, auto-layout previews, and relocation target pins.
 *
 * @param {MapSurface} surface - Active GIS visual surface.
 * @param {object} opts - Marker classification, selection highlight, and optional `#code` label.
 * @returns {Style[]} Ordered OpenLayers point styles.
 */
export function createCanonicalPositionStyles(
  surface: MapSurface,
  opts: {
    readonly kind: CanonicalPreviewPositionKind;
    readonly selected?: boolean;
    readonly positionCode?: number;
  },
): Style[] {
  const pointCasing = getPreviewPointCasingColor(surface);
  const textColor = getPreviewPointTextColor(surface);

  if (opts.kind === 'preview') {
    return [
      new Style({
        image: new CircleStyle({
          radius: 5.5,
          fill: new Fill({ color: 'rgba(168, 85, 247, 0.18)' }),
          stroke: new Stroke({
            color: '#a855f7',
            width: 2.25,
            lineDash: [4, 3],
          }),
        }),
      }),
    ];
  }

  if (opts.kind === 'relocateTarget') {
    return [
      new Style({
        image: new CircleStyle({
          radius: 11,
          fill: new Fill({ color: 'rgba(217, 70, 239, 0.20)' }),
          stroke: new Stroke({ color: pointCasing, width: 2.5 }),
        }),
      }),
      new Style({
        image: new CircleStyle({
          radius: 7.5,
          fill: new Fill({ color: '#d946ef' }),
          stroke: new Stroke({ color: pointCasing, width: 2 }),
        }),
      }),
    ];
  }

  const styles: Style[] = [];
  const isSelected = Boolean(opts.selected);

  if (isSelected) {
    styles.push(
      new Style({
        image: new CircleStyle({
          radius: 10.5,
          fill: new Fill({ color: 'transparent' }),
          stroke: new Stroke({ color: '#f59e0b', width: 3 }),
        }),
      }),
    );
  }

  let fillColor = 'rgba(14, 165, 233, 0.14)';
  let strokeColor = '#0ea5e9';
  let strokeWidth = isSelected ? 2.5 : 2.25;
  let lineDash: number[] | undefined;

  if (opts.kind === 'occupied') {
    fillColor = isSelected ? '#f59e0b' : '#10b981';
    strokeColor = isSelected ? '#f59e0b' : pointCasing;
    strokeWidth = isSelected ? 2.5 : 2;
  } else if (opts.kind === 'historyEmpty') {
    fillColor = 'rgba(245, 158, 11, 0.18)';
    strokeColor = '#f59e0b';
    strokeWidth = 2.5;
    lineDash = [3, 2];
  } else if (opts.kind === 'dead') {
    fillColor = '#ef4444';
    strokeColor = isSelected ? '#f59e0b' : pointCasing;
    strokeWidth = isSelected ? 2.5 : 2;
  } else if (opts.kind === 'removed') {
    fillColor = '#f59e0b';
    strokeColor = pointCasing;
    strokeWidth = 2;
  } else if (isSelected) {
    fillColor = 'rgba(245, 158, 11, 0.22)';
    strokeColor = '#f59e0b';
    strokeWidth = 2.5;
  }

  const label =
    isSelected && typeof opts.positionCode === 'number' && opts.positionCode > 0
      ? new TextStyle({
          text: `#${opts.positionCode}`,
          offsetY: -15,
          font: '600 11px sans-serif',
          fill: new Fill({ color: textColor }),
          stroke: new Stroke({ color: pointCasing, width: 3 }),
        })
      : undefined;

  styles.push(
    new Style({
      image: new CircleStyle({
        radius: isSelected ? 7 : 6,
        fill: new Fill({ color: fillColor }),
        stroke: new Stroke({
          color: strokeColor,
          width: strokeWidth,
          lineDash,
        }),
      }),
      text: label,
    }),
  );

  return styles;
}

/**
 * Returns true when running in a real browser environment capable of rendering OpenLayers canvas layers.
 *
 * @returns {boolean} True outside JSDOM/headless Node unit runners.
 */
export function canRenderOpenLayersCanvas(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const userAgent = window.navigator?.userAgent ?? '';
  return !/jsdom/i.test(userAgent);
}

/**
 * Computes the bounding extent `[minLon, minLat, maxLon, maxLat]` covering finite WGS84 coordinates.
 *
 * @param {readonly Position2D[]} points - Valid `[lon, lat]` points.
 * @returns {[number, number, number, number] | null} Bounding box or null when empty.
 */
export function computeLonLatBoundsExtent(
  points: readonly Position2D[],
): [number, number, number, number] | null {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  for (const pt of points) {
    if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
      continue;
    }
    if (pt[0] < minLon) minLon = pt[0];
    if (pt[0] > maxLon) maxLon = pt[0];
    if (pt[1] < minLat) minLat = pt[1];
    if (pt[1] > maxLat) maxLat = pt[1];
  }

  if (
    !Number.isFinite(minLon) ||
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLon) ||
    !Number.isFinite(maxLat)
  ) {
    return null;
  }

  return [minLon, minLat, maxLon, maxLat];
}

/**
 * Fits an OpenLayers map view to a WGS84 extent (or centers on `fallbackCenter` when missing).
 *
 * @param {Map | null} map - Target OpenLayers map instance.
 * @param {readonly [number, number, number, number] | null} extentLonLat - WGS84 extent `[minLon, minLat, maxLon, maxLat]`.
 * @param {Position2D} fallbackCenter - Fallback `[lon, lat]` when extent is null.
 * @returns {boolean} True when a geometric extent fit was applied.
 */
export function fitExtentLonLatOnMap(
  map: Map | null,
  extentLonLat: readonly [number, number, number, number] | null,
  fallbackCenter: Position2D,
): boolean {
  if (!map) {
    return false;
  }
  if (!extentLonLat) {
    map.getView().setCenter(fromLonLat(fallbackCenter));
    map.getView().setZoom(16);
    return false;
  }

  const sw = fromLonLat([extentLonLat[0], extentLonLat[1]]);
  const ne = fromLonLat([extentLonLat[2], extentLonLat[3]]);
  const size = map.getSize();
  if (!size || size[0] <= 0 || size[1] <= 0) {
    return false;
  }

  const minSpan = 5;
  const extent: [number, number, number, number] = [
    sw[0] === ne[0] ? sw[0] - minSpan : sw[0],
    sw[1] === ne[1] ? sw[1] - minSpan : sw[1],
    sw[0] === ne[0] ? ne[0] + minSpan : ne[0],
    sw[1] === ne[1] ? ne[1] + minSpan : ne[1],
  ];
  map.getView().fit(extent, { padding: [32, 32, 32, 32], maxZoom: 19, duration: 160 });
  return true;
}

/**
 * Adjusts zoom level on a preview OpenLayers map cleanly within `[2, 21]`.
 *
 * @param {Map | null} map - Target map instance.
 * @param {number} delta - Zoom step (`+1` or `-1`).
 */
export function zoomPreviewMap(map: Map | null, delta: number): void {
  const view = map?.getView();
  const currentZoom = view?.getZoom();
  if (view && typeof currentZoom === 'number') {
    const nextZoom = Math.min(21, Math.max(2, currentZoom + delta));
    view.animate({ zoom: nextZoom, duration: 160 });
  }
}

/**
 * Loads optional MapTiler satellite tiles onto index 0 of an OpenLayers preview map,
 * returning a deterministic disposable handle that aborts and cleans up listeners/layers.
 *
 * @param {Map} map - Target OpenLayers map instance.
 * @param {PreviewSatelliteTileLoader | null} loader - Optional injected tile loader.
 * @param {object} callbacks - State listeners for satellite availability & attribution.
 * @returns {SatelliteLayerHandle} Disposable cleanup handle.
 */
export function attachPreviewSatelliteLayer(
  map: Map,
  loader: PreviewSatelliteTileLoader | null,
  callbacks: {
    readonly initialVisible?: boolean;
    readonly onActiveChange: (active: boolean) => void;
    readonly onAttributionChange: (segments: readonly ZoneMapAttributionSegment[]) => void;
  },
): SatelliteLayerHandle {
  let disposed = false;
  let visible = callbacks.initialVisible ?? true;
  const abortController = new AbortController();
  let errorKey: EventsKey | null = null;
  let tileLayer: TileLayer<XYZ> | null = null;
  let satelliteSource: XYZ | null = null;

  const cleanup = (): void => {
    disposed = true;
    try {
      abortController.abort();
    } catch {
      // Ignore abort errors on cleanup
    }
    if (errorKey) {
      unByKey(errorKey);
      errorKey = null;
    }
    if (tileLayer) {
      map.removeLayer(tileLayer);
      tileLayer.dispose();
      tileLayer = null;
    }
    if (satelliteSource) {
      satelliteSource.dispose();
      satelliteSource = null;
    }
    callbacks.onActiveChange(false);
    callbacks.onAttributionChange([]);
  };

  if (loader?.loadSatelliteTiles) {
    void loader.loadSatelliteTiles(abortController.signal).then((tiles) => {
      if (disposed || !tiles) {
        return;
      }
      const source = new XYZ({
        url: tiles.tileUrlTemplate,
        minZoom: tiles.minzoom,
        maxZoom: tiles.maxzoom,
        tileSize: tiles.tileSize,
        crossOrigin: 'anonymous',
        referrerPolicy: 'origin',
      });

      if (tiles.validateTileUrl) {
        const validate = tiles.validateTileUrl;
        const defaultLoad = source.getTileLoadFunction();
        source.setTileLoadFunction((tile, src) => {
          if (!validate(src)) {
            tile.setState(TileState.EMPTY);
            return;
          }
          defaultLoad(tile, src);
        });
      }

      errorKey = source.on('tileloaderror', () => {
        if (!disposed) {
          cleanup();
        }
      });

      satelliteSource = source;
      tileLayer = new TileLayer({ source, visible });
      map.getLayers().insertAt(0, tileLayer);
      callbacks.onAttributionChange(tiles.attributionSegments);
      callbacks.onActiveChange(true);
    });
  }

  return {
    setVisible: (nextVisible: boolean): void => {
      visible = nextVisible;
      tileLayer?.setVisible(nextVisible);
    },
    dispose: cleanup,
  };
}
