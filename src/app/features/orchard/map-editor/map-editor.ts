import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import type { EventsKey } from 'ol/events.js';
import Feature from 'ol/Feature';
import Polygon from 'ol/geom/Polygon';
import ImageTile from 'ol/ImageTile';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import Snap from 'ol/interaction/Snap';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable.js';
import { fromLonLat, toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Fill, Stroke, Style } from 'ol/style';
import TileState from 'ol/TileState';
import View from 'ol/View';
import {
  GeometryValidationResult,
  LinearRing,
  MapInteractionMode,
  PolygonCoordinates,
  Position2D,
  toPosition2D,
} from '../models/orchard-geo.model';
import {
  calculatePolygonExtent,
  deepCloneCoordinates,
  hasExtremeWebMercatorCoordinates,
  isStructurallyValidPolygon,
  validateLinearRing,
  validatePolygonCoordinates,
} from '../utils/orchard-geo.util';

/**
 * Interface representing a selectable ring in the polygon (exterior or hole).
 */
export interface RingOption {
  index: number;
  label: string;
  isHole: boolean;
  vertexCount: number;
}

/**
 * Dedicated keyboard editing buffer for exterior and hole rings.
 * Allows entering and adjusting coordinates with explicit commit/cancel,
 * eliminating fabricated dummy coordinates.
 */
export interface KeyboardRingBuffer {
  ringIndex: number;
  isHole: boolean;
  vertices: Position2D[];
  errors: string[];
}

/**
 * Tracks an active tile load lifecycle, coordinating network cancellation,
 * DOM image event listeners, Blob Object URL revocation, and OpenLayers tile settlement.
 */
interface ActiveTileLoad {
  readonly generation: number;
  readonly tile: ImageTile;
  readonly controller: AbortController;
  img: HTMLImageElement | null;
  objectUrl: string | null;
  imgLoadListener: (() => void) | null;
  imgErrorListener: (() => void) | null;
}

/**
 * Lazy-loaded OpenLayers desktop map component supporting RFC 7946 Polygon geometry,
 * exclusion holes drawing, vertex manipulation, and full keyboard-accessible coordinate table editing.
 */
@Component({
  selector: 'app-map-editor',
  standalone: true,
  imports: [
    TranslatePipe,
    ButtonDirective,
    InputText,
    Message,
    Select,
    Tag,
    FormsModule,
    Tooltip,
    Dialog,
  ],
  templateUrl: './map-editor.html',
  styleUrl: './map-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'w-full flex-1 min-h-0 flex flex-col',
  },
})
export class MapEditorComponent implements AfterViewInit, OnDestroy {
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapElement');
  private readonly translate = inject(TranslateService);

  // Inputs & Model
  readonly coordinates = input<PolygonCoordinates>([]);
  readonly backgroundCoordinates = input<PolygonCoordinates | null>(null);
  readonly showCoordinates = input<boolean>(true);
  readonly mode = model<MapInteractionMode>('view');
  readonly readOnly = input<boolean>(false);
  readonly isConfigured = input<boolean>(false);
  readonly entityType = input<'boundary' | 'zone'>('boundary');
  readonly enableTiles = input<boolean>(false);
  readonly title = input<string>('');
  readonly hasActiveDraft = input<boolean | undefined>(undefined);

  // Outputs
  readonly coordinatesChange = output<PolygonCoordinates>();
  readonly validationChange = output<GeometryValidationResult>();

  // State signals
  readonly selectedRingIndex = signal<number>(0);
  readonly isTilesEnabled = signal<boolean>(false);
  readonly showTilePrivacyNotice = signal<boolean>(false);
  readonly hasConsentedTilePrivacy = signal<boolean>(false);
  readonly tileError = signal<boolean>(false);
  readonly keyboardBuffer = signal<KeyboardRingBuffer | null>(null);

  readonly configureActionLabel = computed<string>(() => {
    return this.entityType() === 'zone' ? 'Draw Zone' : 'Configure Boundary';
  });

  readonly editActionLabel = computed<string>(() => {
    return this.entityType() === 'zone' ? 'Edit Zone' : 'Edit Boundary';
  });

  readonly drawActionLabel = computed<string>(() => {
    return this.entityType() === 'zone' ? 'Draw Zone' : 'Draw Boundary';
  });

  // Computed state
  readonly isDraftActive = computed<boolean>(() => {
    const explicit = this.hasActiveDraft();
    if (typeof explicit === 'boolean') {
      return explicit;
    }
    if (this.entityType() === 'zone') {
      return this.showCoordinates();
    }
    return (
      this.isConfigured() ||
      (Array.isArray(this.coordinates()) && this.coordinates().length > 0) ||
      !this.readOnly()
    );
  });

  readonly validationResult = computed<GeometryValidationResult>(() => {
    return validatePolygonCoordinates(this.coordinates());
  });

  readonly shouldShowValidation = computed<GeometryValidationResult | null>(() => {
    if (this.ringCount() === 0 && !this.isDraftActive()) {
      return null;
    }
    return this.validationResult();
  });

  readonly hasExtremeCoordinates = computed<boolean>(() => {
    return hasExtremeWebMercatorCoordinates(this.coordinates());
  });

  readonly ringCount = computed<number>(() => {
    const coords = this.coordinates();
    return Array.isArray(coords) ? coords.length : 0;
  });

  readonly ringOptions = computed<RingOption[]>(() => {
    const coords = this.coordinates();
    if (!Array.isArray(coords) || coords.length === 0) {
      return [];
    }
    return coords.map((ring, idx) => ({
      index: idx,
      label:
        idx === 0
          ? this.translate.instant('Exterior Ring') || 'Exterior Ring'
          : `${this.translate.instant('Hole') || 'Hole'} #${idx}`,
      isHole: idx > 0,
      vertexCount: Array.isArray(ring) ? ring.length : 0,
    }));
  });

  readonly currentRingVertices = computed<Position2D[]>(() => {
    const coords = this.coordinates();
    const ringIdx = this.selectedRingIndex();
    if (Array.isArray(coords) && coords.length > ringIdx && Array.isArray(coords[ringIdx])) {
      return coords[ringIdx];
    }
    return [];
  });

  /**
   * Safely formats numerical coordinate values without throwing TypeError on raw null/undefined.
   *
   * @param val - Coordinate value of unknown type.
   * @returns {string} Formatted coordinate string or empty string.
   */
  formatCoord(val: unknown): string {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val.toFixed(6);
    }
    return '';
  }

  // OpenLayers instance references
  private mapInstance: Map | null = null;
  private vectorSource: VectorSource | null = null;
  private vectorLayer: VectorLayer<VectorSource> | null = null;
  private backgroundSource: VectorSource | null = null;
  private backgroundLayer: VectorLayer<VectorSource> | null = null;
  private tileLayer: TileLayer<XYZ> | null = null;
  private tileGeneration = 0;
  private readonly activeTileLoads = new Set<ActiveTileLoad>();
  private tileSourceErrorKey: EventsKey | null = null;
  private activeDrawInteraction: Draw | null = null;
  private activeModifyInteraction: Modify | null = null;
  private activeSnapInteraction: Snap | null = null;
  private isInternalMapUpdate = false;
  private projectedBaseline: number[][][] = [];

  constructor() {
    // React to coordinates input changes and update map feature
    effect(() => {
      const coords = this.coordinates();
      const val = this.validationResult();
      this.validationChange.emit(val);

      if (!this.isInternalMapUpdate) {
        this.renderPolygonFeature(coords);
      }
    });

    // React to backgroundCoordinates input changes and update read-only reference feature
    effect(() => {
      const bgCoords = this.backgroundCoordinates();
      this.renderBackgroundFeature(bgCoords);
    });

    // React to mode and readOnly changes and update active OpenLayers interactions
    effect(() => {
      const currentMode = this.mode();
      const isReadOnly = this.readOnly();
      if (isReadOnly) {
        this.clearInteractions();
        if (this.keyboardBuffer() !== null) {
          this.keyboardBuffer.set(null);
        }
      } else {
        this.updateInteractions(currentMode);
      }
    });
  }

  ngAfterViewInit(): void {
    this.initMap();
  }

  ngOnDestroy(): void {
    this.disposeMap();
  }

  /**
   * Sets the active map interaction mode.
   *
   * @param {MapInteractionMode} newMode - Target interaction mode.
   */
  setMode(newMode: MapInteractionMode): void {
    if (this.readOnly()) {
      return;
    }
    this.mode.set(newMode);
  }

  /**
   * Handles selection changes in the ring dropdown.
   *
   * @param {number | Event} val - Selected ring index or selection change event.
   */
  onRingSelectChange(val: number | Event): void {
    if (typeof val === 'number') {
      this.selectedRingIndex.set(val);
      return;
    }
    if (val instanceof Event && val.target instanceof HTMLSelectElement) {
      this.selectedRingIndex.set(Number(val.target.value));
    }
  }

  /**
   * Toggles the OpenTopoMap raster base tile layer.
   * If the user has not yet consented to the privacy disclosure, opens the privacy notice dialog.
   *
   * @returns {void}
   */
  toggleTiles(): void {
    if (this.isTilesEnabled()) {
      this.isTilesEnabled.set(false);
      this.updateTileLayer(false);
    } else {
      if (this.hasConsentedTilePrivacy()) {
        this.isTilesEnabled.set(true);
        this.updateTileLayer(true);
      } else {
        this.showTilePrivacyNotice.set(true);
      }
    }
  }

  /**
   * Confirms the base map privacy notice, records session consent, and enables the tile layer.
   *
   * @returns {void}
   */
  confirmTilePrivacy(): void {
    this.hasConsentedTilePrivacy.set(true);
    this.showTilePrivacyNotice.set(false);
    this.isTilesEnabled.set(true);
    this.updateTileLayer(true);
  }

  /**
   * Cancels or dismisses the base map privacy notice without enabling tiles.
   *
   * @returns {void}
   */
  cancelTilePrivacy(): void {
    this.showTilePrivacyNotice.set(false);
    if (!this.hasConsentedTilePrivacy()) {
      this.isTilesEnabled.set(false);
      this.updateTileLayer(false);
    }
  }

  /**
   * Zooms in the map view by one resolution level.
   */
  zoomIn(): void {
    const view = this.mapInstance?.getView();
    if (view) {
      const currentZoom = view.getZoom() ?? 10;
      view.animate({ zoom: currentZoom + 1, duration: 200 });
    }
  }

  /**
   * Zooms out the map view by one resolution level.
   */
  zoomOut(): void {
    const view = this.mapInstance?.getView();
    if (view) {
      const currentZoom = view.getZoom() ?? 10;
      view.animate({ zoom: Math.max(1, currentZoom - 1), duration: 200 });
    }
  }

  /**
   * Fits the map viewport to the extent of the current polygon coordinates or background coordinates,
   * or resets to default extent if coordinates are empty.
   */
  fitExtent(): void {
    const view = this.mapInstance?.getView();
    if (!view || this.hasExtremeCoordinates()) {
      return;
    }

    const coords = this.coordinates();
    const bgCoords = this.backgroundCoordinates();
    const targetCoords =
      isStructurallyValidPolygon(coords) && coords.length > 0 && coords[0].length >= 3
        ? coords
        : bgCoords &&
            isStructurallyValidPolygon(bgCoords) &&
            bgCoords.length > 0 &&
            bgCoords[0].length >= 3
          ? bgCoords
          : null;

    if (targetCoords) {
      const extent = calculatePolygonExtent(targetCoords);
      if (extent) {
        const min3857 = fromLonLat([extent[0], extent[1]]);
        const max3857 = fromLonLat([extent[2], extent[3]]);
        const olExtent = [min3857[0], min3857[1], max3857[0], max3857[1]];
        view.fit(olExtent, { padding: [40, 40, 40, 40], maxZoom: 18, duration: 300 });
      }
    } else {
      // Default to Southern Vietnam coordinates
      view.animate({
        center: fromLonLat([106.68, 10.77]),
        zoom: 12,
        duration: 300,
      });
    }
  }

  /**
   * Updates a single coordinate value (longitude or latitude) of a vertex in the selected ring.
   * Maintains polygon closure if modifying first or last vertex.
   *
   * @param {number} vertexIndex - 0-based index of vertex.
   * @param {0 | 1} coordIndex - 0 for Longitude, 1 for Latitude.
   * @param {Event} event - HTML input change event.
   */
  updateVertexCoordinate(vertexIndex: number, coordIndex: 0 | 1, event: Event): void {
    if (this.readOnly()) {
      return;
    }
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }

    const newVal = parseFloat(event.target.value);
    if (isNaN(newVal)) {
      return;
    }

    const nextCoords = deepCloneCoordinates(this.coordinates());
    const ringIdx = this.selectedRingIndex();
    if (!nextCoords[ringIdx] || !nextCoords[ringIdx][vertexIndex]) {
      return;
    }

    nextCoords[ringIdx][vertexIndex][coordIndex] = newVal;

    // Preserve closure: if first vertex is changed, update last vertex too
    if (vertexIndex === 0 && nextCoords[ringIdx].length > 1) {
      nextCoords[ringIdx][nextCoords[ringIdx].length - 1][coordIndex] = newVal;
    } else if (vertexIndex === nextCoords[ringIdx].length - 1 && nextCoords[ringIdx].length > 1) {
      nextCoords[ringIdx][0][coordIndex] = newVal;
    }

    this.coordinatesChange.emit(nextCoords);
  }

  /**
   * Appends a vertex to the currently selected ring before the closing point.
   * If polygon is empty, activates the dedicated keyboard editing buffer without injecting dummy coordinates.
   */
  addVertexToSelectedRing(): void {
    if (this.readOnly()) {
      return;
    }
    const current = this.coordinates();
    if (current.length === 0 || !current[0] || current[0].length === 0) {
      // Empty polygon: start dedicated keyboard creation buffer without injecting fabricated coordinates
      this.startKeyboardRing(0, false);
      return;
    }

    const nextCoords = deepCloneCoordinates(current);
    const ringIdx = this.selectedRingIndex();
    if (!nextCoords[ringIdx] || nextCoords[ringIdx].length < 2) {
      return;
    }

    const ring = nextCoords[ringIdx];
    // Interpolate midpoint between penultimate and last point
    const p1 = ring[ring.length - 2];
    const p2 = ring[ring.length - 1];
    const newPoint: Position2D = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];

    ring.splice(ring.length - 1, 0, newPoint);
    this.coordinatesChange.emit(nextCoords);
  }

  /**
   * Starts a dedicated keyboard ring editing buffer for exterior or hole rings.
   *
   * @param {number} ringIndex - Index of ring to edit, or -1 to add a new hole ring.
   * @param {boolean} isHole - Whether the ring is an interior exclusion hole.
   */
  startKeyboardRing(ringIndex: number, isHole: boolean): void {
    if (this.readOnly()) {
      return;
    }
    const coords = this.coordinates();
    let initialVertices: Position2D[] = [];
    if (ringIndex >= 0 && coords.length > ringIndex && Array.isArray(coords[ringIndex])) {
      initialVertices = coords[ringIndex].map((p) => toPosition2D(p[0], p[1]));
    }
    this.keyboardBuffer.set({
      ringIndex,
      isHole,
      vertices: initialVertices,
      errors: [],
    });
  }

  /**
   * Adds a new vertex entry to the uncommitted keyboard buffer.
   */
  addBufferVertex(): void {
    if (this.readOnly()) {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf) {
      return;
    }
    const verts: Position2D[] = buf.vertices.map((v) => toPosition2D(v[0], v[1]));
    if (verts.length > 0) {
      const last = verts[verts.length - 1];
      verts.push([last[0], last[1]]);
    } else {
      verts.push([0, 0]);
    }
    this.keyboardBuffer.set({
      ...buf,
      vertices: verts,
      errors: [],
    });
  }

  /**
   * Updates a single coordinate value of a vertex in the keyboard buffer.
   *
   * @param {number} vertexIndex - 0-based index in buffer.
   * @param {0 | 1} coordIndex - 0 for Lng, 1 for Lat.
   * @param {Event} event - HTML input change event.
   */
  updateBufferVertexCoordinate(vertexIndex: number, coordIndex: 0 | 1, event: Event): void {
    if (this.readOnly()) {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf || !(event.target instanceof HTMLInputElement)) {
      return;
    }
    const newVal = parseFloat(event.target.value);
    if (isNaN(newVal)) {
      return;
    }
    const verts: Position2D[] = buf.vertices.map((v) => toPosition2D(v[0], v[1]));
    if (verts[vertexIndex]) {
      verts[vertexIndex][coordIndex] = newVal;
      // Auto-close if first or last modified and ring has at least 2 points
      if (vertexIndex === 0 && verts.length > 1) {
        verts[verts.length - 1][coordIndex] = newVal;
      } else if (vertexIndex === verts.length - 1 && verts.length > 1) {
        verts[0][coordIndex] = newVal;
      }
    }
    this.keyboardBuffer.set({
      ...buf,
      vertices: verts,
      errors: [],
    });
  }

  /**
   * Removes a vertex from the keyboard buffer.
   *
   * @param {number} vertexIndex - Index to remove.
   */
  removeBufferVertex(vertexIndex: number): void {
    if (this.readOnly()) {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf) {
      return;
    }
    const verts = buf.vertices.filter((_, idx) => idx !== vertexIndex);
    this.keyboardBuffer.set({
      ...buf,
      vertices: verts,
      errors: [],
    });
  }

  /**
   * Validates and commits the keyboard buffer to canonical polygon coordinates.
   */
  commitKeyboardBuffer(): void {
    if (this.readOnly()) {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf) {
      return;
    }

    const valResult = validateLinearRing(buf.vertices, buf.isHole);
    if (!valResult.isValid) {
      this.keyboardBuffer.set({
        ...buf,
        errors: valResult.errors,
      });
      return;
    }

    const nextCoords = deepCloneCoordinates(this.coordinates());
    if (buf.ringIndex === 0) {
      if (nextCoords.length === 0) {
        nextCoords.push(buf.vertices);
      } else {
        nextCoords[0] = buf.vertices;
      }
      this.selectedRingIndex.set(0);
    } else if (buf.ringIndex === -1) {
      nextCoords.push(buf.vertices);
      this.selectedRingIndex.set(nextCoords.length - 1);
    } else if (buf.ringIndex > 0 && nextCoords.length > buf.ringIndex) {
      nextCoords[buf.ringIndex] = buf.vertices;
    }

    this.coordinatesChange.emit(nextCoords);
    this.keyboardBuffer.set(null);
  }

  /**
   * Cancels and discards the keyboard buffer without making any modifications.
   */
  cancelKeyboardBuffer(): void {
    if (this.readOnly()) {
      return;
    }
    this.keyboardBuffer.set(null);
  }

  /**
   * Removes a vertex from the selected ring, ensuring minimum 4 points (3 vertices + closure) remain.
   *
   * @param {number} vertexIndex - Index of vertex to remove.
   */
  removeVertex(vertexIndex: number): void {
    if (this.readOnly()) {
      return;
    }
    const nextCoords = deepCloneCoordinates(this.coordinates());
    const ringIdx = this.selectedRingIndex();
    if (!nextCoords[ringIdx] || nextCoords[ringIdx].length <= 3) {
      return;
    }

    const ring = nextCoords[ringIdx];
    if (vertexIndex === 0) {
      ring.shift();
      // Update new closing point to match new first point
      ring[ring.length - 1] = [ring[0][0], ring[0][1]];
    } else if (vertexIndex === ring.length - 1) {
      ring.pop();
      ring[ring.length - 1] = [ring[0][0], ring[0][1]];
    } else {
      ring.splice(vertexIndex, 1);
    }

    this.coordinatesChange.emit(nextCoords);
  }

  /**
   * Deletes the currently selected interior hole ring.
   */
  deleteSelectedHole(): void {
    if (this.readOnly()) {
      return;
    }
    const ringIdx = this.selectedRingIndex();
    if (ringIdx <= 0) {
      return;
    }

    const nextCoords = deepCloneCoordinates(this.coordinates());
    if (nextCoords.length > ringIdx) {
      nextCoords.splice(ringIdx, 1);
      this.selectedRingIndex.set(0);
      this.coordinatesChange.emit(nextCoords);
    }
  }

  private initMap(): void {
    const container = this.mapContainer()?.nativeElement;
    if (!container) {
      return;
    }

    this.backgroundSource = new VectorSource();
    this.backgroundLayer = new VectorLayer({
      source: this.backgroundSource,
      style: new Style({
        fill: new Fill({
          color: 'rgba(100, 116, 139, 0.08)',
        }),
        stroke: new Stroke({
          color: '#64748b',
          width: 2,
          lineDash: [4, 4],
        }),
      }),
    });

    this.vectorSource = new VectorSource();
    this.vectorLayer = new VectorLayer({
      source: this.vectorSource,
      style: new Style({
        fill: new Fill({
          color: 'rgba(59, 130, 246, 0.25)', // Primary translucent fill
        }),
        stroke: new Stroke({
          color: '#2563eb', // Primary solid border
          width: 2.5,
        }),
        image: new CircleStyle({
          radius: 5,
          fill: new Fill({ color: '#2563eb' }),
          stroke: new Stroke({ color: '#ffffff', width: 2 }),
        }),
      }),
    });

    const layers = [];
    layers.push(this.backgroundLayer);
    layers.push(this.vectorLayer);

    this.mapInstance = new Map({
      target: container,
      layers,
      view: new View({
        center: fromLonLat([106.68, 10.77]),
        zoom: 12,
      }),
      controls: [], // We provide fully accessible custom controls
    });

    if (this.isTilesEnabled()) {
      this.updateTileLayer(true);
    }

    this.renderBackgroundFeature(this.backgroundCoordinates());
    this.renderPolygonFeature(this.coordinates());
    this.fitExtent();
    this.updateInteractions(this.mode());
  }

  private renderBackgroundFeature(coordinates: PolygonCoordinates | null): void {
    if (!this.backgroundSource) {
      return;
    }

    this.backgroundSource.clear();

    if (
      !coordinates ||
      !isStructurallyValidPolygon(coordinates) ||
      coordinates.length === 0 ||
      coordinates[0].length < 3 ||
      hasExtremeWebMercatorCoordinates(coordinates)
    ) {
      return;
    }

    const olCoords = coordinates.map((ring) => ring.map((pt) => fromLonLat(pt)));
    const polyGeom = new Polygon(olCoords);
    const feature = new Feature({
      geometry: polyGeom,
    });

    this.backgroundSource.addFeature(feature);
  }

  private renderPolygonFeature(coordinates: PolygonCoordinates): void {
    if (!this.vectorSource) {
      return;
    }

    this.vectorSource.clear();

    if (
      !isStructurallyValidPolygon(coordinates) ||
      coordinates.length === 0 ||
      coordinates[0].length < 3 ||
      this.hasExtremeCoordinates()
    ) {
      this.projectedBaseline = [];
      return;
    }

    // Convert coordinates from EPSG:4326 to EPSG:3857 for OpenLayers
    const olCoords = coordinates.map((ring) => ring.map((pt) => fromLonLat(pt)));
    this.projectedBaseline = olCoords;

    const polyGeom = new Polygon(olCoords);
    const feature = new Feature({
      geometry: polyGeom,
    });

    this.vectorSource.addFeature(feature);
  }

  private clearInteractions(): void {
    if (!this.mapInstance) {
      return;
    }
    if (this.activeDrawInteraction) {
      this.mapInstance.removeInteraction(this.activeDrawInteraction);
      this.activeDrawInteraction = null;
    }
    if (this.activeModifyInteraction) {
      this.mapInstance.removeInteraction(this.activeModifyInteraction);
      this.activeModifyInteraction = null;
    }
    if (this.activeSnapInteraction) {
      this.mapInstance.removeInteraction(this.activeSnapInteraction);
      this.activeSnapInteraction = null;
    }
  }

  private updateInteractions(currentMode: MapInteractionMode): void {
    if (!this.mapInstance || !this.vectorSource) {
      return;
    }

    // Clear existing interactions
    this.clearInteractions();

    if (this.readOnly() || currentMode === 'view') {
      return;
    }

    if (currentMode === 'draw-exterior') {
      this.activeDrawInteraction = new Draw({
        source: this.vectorSource,
        type: 'Polygon',
      });

      this.activeDrawInteraction.on('drawend', (evt: DrawEvent) => {
        if (this.readOnly()) {
          return;
        }
        const feature = evt.feature;
        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rawOlCoords = geom.getCoordinates();
          if (rawOlCoords.length > 0) {
            const exteriorRing4326: LinearRing = rawOlCoords[0].map((c) => {
              const lonLat = toLonLat(c);
              const p: Position2D = [lonLat[0], lonLat[1]];
              return p;
            });
            if (exteriorRing4326.length > 1) {
              exteriorRing4326[exteriorRing4326.length - 1] = [
                exteriorRing4326[0][0],
                exteriorRing4326[0][1],
              ];
            }

            this.isInternalMapUpdate = true;
            this.coordinatesChange.emit([exteriorRing4326]);
            this.setMode('view');
            this.isInternalMapUpdate = false;
          }
        }
      });

      this.mapInstance.addInteraction(this.activeDrawInteraction);
    } else if (currentMode === 'draw-hole') {
      // Drawing interior exclusion hole
      this.activeDrawInteraction = new Draw({
        type: 'Polygon',
      });

      this.activeDrawInteraction.on('drawend', (evt: DrawEvent) => {
        if (this.readOnly()) {
          return;
        }
        const feature = evt.feature;
        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rawOlCoords = geom.getCoordinates();
          if (rawOlCoords.length > 0) {
            const holeRing4326: LinearRing = rawOlCoords[0].map((c) => {
              const lonLat = toLonLat(c);
              const p: Position2D = [lonLat[0], lonLat[1]];
              return p;
            });
            if (holeRing4326.length > 1) {
              holeRing4326[holeRing4326.length - 1] = [holeRing4326[0][0], holeRing4326[0][1]];
            }

            const nextCoords = deepCloneCoordinates(this.coordinates());
            if (nextCoords.length > 0) {
              nextCoords.push(holeRing4326);
              this.isInternalMapUpdate = true;
              this.coordinatesChange.emit(nextCoords);
              this.selectedRingIndex.set(nextCoords.length - 1);
              this.setMode('view');
              this.isInternalMapUpdate = false;
            }
          }
        }
      });

      this.mapInstance.addInteraction(this.activeDrawInteraction);
    } else if (currentMode === 'modify') {
      this.activeModifyInteraction = new Modify({
        source: this.vectorSource,
      });

      this.activeModifyInteraction.on('modifyend', () => {
        if (this.readOnly()) {
          return;
        }
        const features = this.vectorSource?.getFeatures();
        if (features && features.length > 0) {
          const geom = features[0].getGeometry();
          if (geom instanceof Polygon) {
            const modifiedOlCoords = geom.getCoordinates();
            const canonicalCoords = this.coordinates();
            const result4326: PolygonCoordinates = [];

            for (let r = 0; r < modifiedOlCoords.length; r++) {
              const modRing = modifiedOlCoords[r];
              const baseRing = this.projectedBaseline[r];
              const canonRing = canonicalCoords[r];

              if (baseRing && canonRing && baseRing.length > 0 && canonRing.length > 0) {
                const ring4326: LinearRing = [];
                let nextSearchIdx = 0;
                const baseCount = Math.min(baseRing.length, canonRing.length);

                for (let i = 0; i < modRing.length; i++) {
                  // For the closing vertex, mirror the first vertex bit-exact
                  if (i === modRing.length - 1 && ring4326.length > 0) {
                    ring4326.push([ring4326[0][0], ring4326[0][1]]);
                    continue;
                  }

                  const modPt = modRing[i];
                  let matchedCanonPt: Position2D | null = null;

                  // 1. Search forward in baseRing from nextSearchIdx (preserving ring sequence)
                  for (let b = nextSearchIdx; b < baseCount - 1; b++) {
                    const bp = baseRing[b];
                    if (Math.abs(modPt[0] - bp[0]) < 1e-6 && Math.abs(modPt[1] - bp[1]) < 1e-6) {
                      matchedCanonPt = canonRing[b];
                      nextSearchIdx = b + 1;
                      break;
                    }
                  }

                  // 2. If not found forward, search from 0 up to nextSearchIdx (for wrapped/reordered vertices)
                  if (!matchedCanonPt) {
                    for (let b = 0; b < nextSearchIdx && b < baseCount - 1; b++) {
                      const bp = baseRing[b];
                      if (Math.abs(modPt[0] - bp[0]) < 1e-6 && Math.abs(modPt[1] - bp[1]) < 1e-6) {
                        matchedCanonPt = canonRing[b];
                        nextSearchIdx = b + 1;
                        break;
                      }
                    }
                  }

                  if (matchedCanonPt) {
                    // Untouched vertex: retain canonical WGS84 coordinate bit-exact
                    ring4326.push([matchedCanonPt[0], matchedCanonPt[1]]);
                  } else {
                    // Newly inserted or moved vertex: inverse-project from EPSG:3857 to WGS84
                    const lonLat = toLonLat(modPt);
                    ring4326.push([lonLat[0], lonLat[1]]);
                  }
                }

                // Ensure bit-exact closure
                if (ring4326.length > 1) {
                  ring4326[ring4326.length - 1] = [ring4326[0][0], ring4326[0][1]];
                }
                result4326.push(ring4326);
              } else {
                // No prior baseline for this ring: inverse-project all vertices
                const ring4326: LinearRing = modRing.map((c) => {
                  const lonLat = toLonLat(c);
                  return [lonLat[0], lonLat[1]];
                });
                if (ring4326.length > 1) {
                  ring4326[ring4326.length - 1] = [ring4326[0][0], ring4326[0][1]];
                }
                result4326.push(ring4326);
              }
            }

            this.isInternalMapUpdate = true;
            this.coordinatesChange.emit(result4326);
            this.isInternalMapUpdate = false;
          }
        }
      });

      this.activeSnapInteraction = new Snap({
        source: this.vectorSource,
      });

      this.mapInstance.addInteraction(this.activeModifyInteraction);
      this.mapInstance.addInteraction(this.activeSnapInteraction);
    }
  }

  /**
   * Settles an active tile load record by aborting its controller, disposing the tile
   * via OpenLayers public lifecycle to unregister internal listenImage handlers and transition
   * state to EMPTY (or ERROR for genuine errors), removing custom listeners, clearing image source,
   * and revoking object URLs.
   *
   * @param {ActiveTileLoad} load - The active tile load record to settle.
   * @param {boolean} markError - True to transition tile to ERROR state; false to transition to EMPTY state.
   * @returns {void}
   */
  private settleAndDisposeTileLoad(load: ActiveTileLoad, markError: boolean): void {
    try {
      load.controller.abort();
    } catch {
      // Ignore abort errors
    }

    if (markError) {
      if (load.tile.getState() !== TileState.LOADED && load.tile.getState() !== TileState.ERROR) {
        load.tile.setState(TileState.ERROR);
      }
    } else {
      // Dispose tile first via OpenLayers public lifecycle to unregister its internal listenImage handler
      // and transition state to TileState.EMPTY before clearing image source or revoking URLs.
      if (typeof load.tile.dispose === 'function') {
        try {
          load.tile.dispose();
        } catch {
          // Ignore dispose errors
        }
      }
      if (
        load.tile.getState() !== TileState.LOADED &&
        load.tile.getState() !== TileState.ERROR &&
        load.tile.getState() !== TileState.EMPTY
      ) {
        load.tile.setState(TileState.EMPTY);
      }
    }

    if (load.img) {
      if (load.imgLoadListener) {
        load.img.removeEventListener('load', load.imgLoadListener);
        load.imgLoadListener = null;
      }
      if (load.imgErrorListener) {
        load.img.removeEventListener('error', load.imgErrorListener);
        load.imgErrorListener = null;
      }
      load.img.src = '';
      load.img = null;
    }

    if (load.objectUrl) {
      try {
        URL.revokeObjectURL(load.objectUrl);
      } catch {
        // Ignore revocation errors
      }
      load.objectUrl = null;
    }
  }

  /**
   * Cleans up all tile loaders, settles pending tiles to EMPTY via OpenLayers public API,
   * revokes active object URLs, detaches image event listeners, unlistens source error events,
   * and detaches the tile layer by exact reference without disturbing vector layers.
   *
   * @returns {void}
   */
  private cleanupTileResources(): void {
    this.tileGeneration++;

    if (this.tileSourceErrorKey) {
      unByKey(this.tileSourceErrorKey);
      this.tileSourceErrorKey = null;
    }

    for (const load of this.activeTileLoads) {
      this.settleAndDisposeTileLoad(load, false);
    }
    this.activeTileLoads.clear();

    if (this.mapInstance && this.tileLayer) {
      const layers = this.mapInstance.getLayers().getArray();
      if (layers.includes(this.tileLayer)) {
        this.mapInstance.removeLayer(this.tileLayer);
      }
    }

    if (this.tileLayer) {
      const source = this.tileLayer.getSource();
      if (source) {
        source.clear();
        source.dispose();
      }
      this.tileLayer.dispose();
      this.tileLayer = null;
    }
  }

  /**
   * Validates that a tile request URL strictly matches the approved OpenTopoMap HTTPS endpoint.
   * Ensures protocol is https:, hostname is strictly a.tile.opentopomap.org, standard port (empty or 443),
   * no credentials/username/password, and pathname strictly follows the numeric /{z}/{x}/{y}.png pattern.
   *
   * @param {string} src - The URL string to validate.
   * @returns {boolean} True if the URL is valid and approved; false otherwise.
   */
  private isValidOpenTopoMapUrl(src: string): boolean {
    try {
      const parsed = new URL(src);
      if (parsed.protocol !== 'https:') {
        return false;
      }
      if (parsed.hostname !== 'a.tile.opentopomap.org') {
        return false;
      }
      if (parsed.port !== '' && parsed.port !== '443') {
        return false;
      }
      if (parsed.username !== '' || parsed.password !== '') {
        return false;
      }
      const pathPattern = /^\/\d+\/\d+\/\d+\.png$/;
      return pathPattern.test(parsed.pathname);
    } catch {
      return false;
    }
  }

  /**
   * Updates the tile layer state on the map instance.
   * When enabled, creates an OpenTopoMap XYZ raster layer with fetch-based AbortController support
   * and inserts it at index 0 (underneath vector layers).
   * When disabled, cleanly detaches and disposes the layer.
   *
   * @param {boolean} enabled - Whether base map tiles should be active.
   * @returns {void}
   */
  private updateTileLayer(enabled: boolean): void {
    if (!this.mapInstance) {
      return;
    }

    if (!enabled) {
      this.cleanupTileResources();
      return;
    }

    // Prevent duplicate layer attachments
    if (this.tileLayer && this.mapInstance.getLayers().getArray().includes(this.tileLayer)) {
      return;
    }

    // Clean up any existing resources before creating a new generation
    this.cleanupTileResources();

    const currentGeneration = this.tileGeneration;
    const opentopoSource = new XYZ({
      url: 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
      maxZoom: 17,
      crossOrigin: 'anonymous',
      referrerPolicy: 'origin',
      attributions: [
        'Map data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors, <a href="https://viewfinderpanoramas.org/" target="_blank" rel="noopener noreferrer">SRTM</a>',
        'Map style: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC-BY-SA</a>)',
      ],
    });

    this.tileSourceErrorKey = opentopoSource.on('tileloaderror', () => {
      if (this.tileGeneration === currentGeneration && this.isTilesEnabled()) {
        this.tileError.set(true);
      }
    });

    // Custom loader utilizing fetch with AbortController for cancelable network requests
    opentopoSource.setTileLoadFunction((tile, src) => {
      if (this.tileGeneration !== currentGeneration || !this.isTilesEnabled()) {
        if (
          tile instanceof ImageTile &&
          tile.getState() !== TileState.LOADED &&
          tile.getState() !== TileState.ERROR
        ) {
          if (typeof tile.dispose === 'function') {
            try {
              tile.dispose();
            } catch {
              // Ignore dispose errors
            }
          }
          if (tile.getState() !== TileState.EMPTY) {
            tile.setState(TileState.EMPTY);
          }
        }
        return;
      }

      if (!this.isValidOpenTopoMapUrl(src)) {
        if (
          tile instanceof ImageTile &&
          tile.getState() !== TileState.LOADED &&
          tile.getState() !== TileState.ERROR
        ) {
          if (typeof tile.dispose === 'function') {
            try {
              tile.dispose();
            } catch {
              // Ignore dispose errors
            }
          }
          if (tile.getState() !== TileState.EMPTY) {
            tile.setState(TileState.EMPTY);
          }
        }
        return;
      }

      if (!(tile instanceof ImageTile)) {
        return;
      }
      const img = tile.getImage();
      if (!(img instanceof HTMLImageElement)) {
        if (tile.getState() !== TileState.LOADED && tile.getState() !== TileState.ERROR) {
          if (typeof tile.dispose === 'function') {
            try {
              tile.dispose();
            } catch {
              // Ignore dispose errors
            }
          }
          if (tile.getState() !== TileState.EMPTY) {
            tile.setState(TileState.EMPTY);
          }
        }
        return;
      }

      const controller = new AbortController();
      const loadRecord: ActiveTileLoad = {
        generation: currentGeneration,
        tile,
        controller,
        img,
        objectUrl: null,
        imgLoadListener: null,
        imgErrorListener: null,
      };
      this.activeTileLoads.add(loadRecord);

      fetch(src, {
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'origin',
        mode: 'cors',
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Tile HTTP error ${response.status}`);
          }
          return response.blob();
        })
        .then((blob) => {
          if (this.tileGeneration !== currentGeneration || !this.isTilesEnabled()) {
            this.activeTileLoads.delete(loadRecord);
            this.settleAndDisposeTileLoad(loadRecord, false);
            return;
          }
          const objectUrl = URL.createObjectURL(blob);
          loadRecord.objectUrl = objectUrl;

          const onLoad = () => {
            this.activeTileLoads.delete(loadRecord);
            if (loadRecord.imgLoadListener && loadRecord.img) {
              loadRecord.img.removeEventListener('load', loadRecord.imgLoadListener);
            }
            if (loadRecord.imgErrorListener && loadRecord.img) {
              loadRecord.img.removeEventListener('error', loadRecord.imgErrorListener);
            }
            loadRecord.imgLoadListener = null;
            loadRecord.imgErrorListener = null;
            if (loadRecord.objectUrl) {
              URL.revokeObjectURL(loadRecord.objectUrl);
              loadRecord.objectUrl = null;
            }
          };

          const onError = () => {
            this.activeTileLoads.delete(loadRecord);
            const isCurrent = this.tileGeneration === currentGeneration && this.isTilesEnabled();
            this.settleAndDisposeTileLoad(loadRecord, isCurrent);
            if (isCurrent) {
              this.tileError.set(true);
            }
          };

          loadRecord.imgLoadListener = onLoad;
          loadRecord.imgErrorListener = onError;

          img.addEventListener('load', onLoad);
          img.addEventListener('error', onError);
          img.crossOrigin = 'anonymous';
          img.referrerPolicy = 'origin';
          img.src = objectUrl;
        })
        .catch((err: unknown) => {
          this.activeTileLoads.delete(loadRecord);
          const isAborted =
            controller.signal.aborted ||
            (err instanceof DOMException && err.name === 'AbortError') ||
            (err instanceof Error && err.name === 'AbortError');
          const isCurrent = this.tileGeneration === currentGeneration && this.isTilesEnabled();

          if (isAborted || !isCurrent) {
            this.settleAndDisposeTileLoad(loadRecord, false);
            return;
          }

          this.settleAndDisposeTileLoad(loadRecord, true);
          this.tileError.set(true);
        });
    });

    this.tileLayer = new TileLayer({
      source: opentopoSource,
    });

    // Insert tile layer beneath background and vector layers (at index 0)
    this.mapInstance.getLayers().insertAt(0, this.tileLayer);
  }

  /**
   * Disposes of map interactions, base tile resources, vector layers, and the OpenLayers map instance.
   *
   * @returns {void}
   */
  private disposeMap(): void {
    this.cleanupTileResources();

    if (this.mapInstance) {
      this.mapInstance.setTarget(undefined);
      this.mapInstance.dispose();
      this.mapInstance = null;
    }
    if (this.backgroundSource) {
      this.backgroundSource.clear();
      this.backgroundSource = null;
    }
    this.backgroundLayer = null;
    this.vectorSource = null;
    this.vectorLayer = null;
  }
}
