import type { EventsKey } from 'ol/events.js';
import Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable.js';
import { fromLonLat, toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import {
  CanonicalVertex,
  FarPlantPosition,
  LineStringCoordinates,
  MapSurface,
  Position2D,
  RowItemModel,
  RowMapInteractionMode,
} from '../models/orchard-geo.model';
import { PlantingRowCanonicalUtil, ProjectedVertex } from '../utils/planting-row-canonical.util';

/**
 * Controller managing vector layers, LineString styling, and map interactions
 * for Planting Rows (UC-035) within MapEditorComponent.
 */
export class PlantingRowLineController {
  private mapInstance: Map | null = null;
  private isActive = true;
  private interactionGeneration = 0;

  // Vector Sources
  private readonly pageRowsSource = new VectorSource();
  private readonly activeDraftSource = new VectorSource();
  private readonly farPositionsOverlaySource = new VectorSource();

  // Vector Layers
  private readonly pageRowsLayer: VectorLayer<VectorSource>;
  private readonly activeDraftLayer: VectorLayer<VectorSource>;
  private readonly farPositionsOverlayLayer: VectorLayer<VectorSource>;

  // Interactions
  private activeDrawInteraction: Draw | null = null;
  private activeModifyInteraction: Modify | null = null;
  private activeDrawGeomKey: EventsKey | null = null;
  private activeDrawPointCount = 0;

  // Active Draft State for move-only Modify tracking
  private activeCanonicalBaseline: CanonicalVertex[] = [];
  private activeProjectedBaseline: ProjectedVertex[] = [];
  private currentMode: RowMapInteractionMode = 'view';
  private selectedRowId: string | null = null;
  private selectedVertexIndex: number | null = null;

  // Callbacks
  private onRowSelectCallback?: (rowId: string) => void;
  private onDraftChangeCallback?: (coords: LineStringCoordinates) => void;
  private onCanonicalUpdateCallback?: (vertices: CanonicalVertex[]) => void;
  private onDrawPointCountChangeCallback?: (count: number) => void;

  public static readonly LINE_HIT_TOLERANCE_PX = 8;

  /** Currently hovered row identifier for single-outline hover coordination */
  private hoveredRowId: string | null = null;
  /** Active visual surface for GIS palette contrast */
  private surface: MapSurface = 'light';

  /**
   * Initializes layers and default styles for rows, active draft, and far positions.
   */
  public constructor() {
    this.pageRowsLayer = new VectorLayer({
      source: this.pageRowsSource,
      declutter: true,
      style: (feature) => this.stylePageRowFeature(feature),
    });

    this.activeDraftLayer = new VectorLayer({
      source: this.activeDraftSource,
      style: (feature) => this.styleActiveDraftFeature(feature),
    });

    this.farPositionsOverlayLayer = new VectorLayer({
      source: this.farPositionsOverlaySource,
      style: (feature) => this.styleFarPositionFeature(feature),
    });
  }

  /**
   * Sets callback invoked when a row polyline is clicked on the map.
   *
   * @param {(rowId: string) => void} callback - Row selection handler.
   */
  public setOnRowSelect(callback: (rowId: string) => void): void {
    this.onRowSelectCallback = callback;
  }

  /**
   * Sets callback invoked when a new draft is drawn via Draw interaction.
   *
   * @param {(coords: LineStringCoordinates) => void} callback - Draft change handler.
   */
  public setOnDraftChange(callback: (coords: LineStringCoordinates) => void): void {
    this.onDraftChangeCallback = callback;
  }

  /**
   * Sets callback invoked when canonical vertices are modified via move interaction.
   *
   * @param {(vertices: CanonicalVertex[]) => void} callback - Canonical vertices handler.
   */
  public setOnCanonicalUpdate(callback: (vertices: CanonicalVertex[]) => void): void {
    this.onCanonicalUpdateCallback = callback;
  }

  /**
   * Sets callback invoked when the placed point count of an active draw sketch changes.
   *
   * @param {(count: number) => void} callback - Draw point count handler.
   */
  public setOnDrawPointCountChange(callback: (count: number) => void): void {
    this.onDrawPointCountChangeCallback = callback;
  }

  /**
   * Synchronizes the active draw sketch point count and notifies listeners on change.
   *
   * @param {number} count - Number of placed sketch vertices in current draw interaction.
   */
  private updateDrawPointCount(count: number): void {
    const normalized = Math.max(0, count);
    if (this.activeDrawPointCount === normalized) {
      return;
    }
    this.activeDrawPointCount = normalized;
    this.onDrawPointCountChangeCallback?.(normalized);
  }

  /**
   * Detaches the active draw sketch geometry listener when present.
   */
  private detachDrawGeomListener(): void {
    if (this.activeDrawGeomKey) {
      unByKey(this.activeDrawGeomKey);
      this.activeDrawGeomKey = null;
    }
  }

  /**
   * Sets visibility of all planting row layers (page rows, active draft, far positions).
   *
   * @param {boolean} visible - Whether row layers should be visible.
   */
  public setRowsVisibility(visible: boolean): void {
    this.pageRowsLayer.setVisible(visible);
    this.activeDraftLayer.setVisible(visible);
    this.farPositionsOverlayLayer.setVisible(visible);
  }

  /**
   * Attaches controller layers to the target OpenLayers map instance.
   *
   * @param {Map} map - OpenLayers Map instance.
   */
  public attach(map: Map): void {
    if (this.mapInstance === map) {
      return;
    }
    this.dispose();
    this.mapInstance = map;
    map.addLayer(this.pageRowsLayer);
    map.addLayer(this.activeDraftLayer);
    map.addLayer(this.farPositionsOverlayLayer);
  }

  /**
   * Updates rows displayed on the current table page.
   * Clears existing page rows and re-populates with new LineString features.
   *
   * @param {readonly RowItemModel[]} rows - Planting row items on current page.
   * @param {string | null} selectedId - ID of currently selected row, or null.
   */
  public updatePageRows(rows: readonly RowItemModel[], selectedId: string | null): void {
    this.selectedRowId = selectedId;
    this.pageRowsSource.clear();

    for (const row of rows) {
      if (!Array.isArray(row.coordinates) || row.coordinates.length < 2) {
        continue;
      }
      const projectedCoords = row.coordinates.map((c) => fromLonLat(c));
      const geom = new LineString(projectedCoords);
      const feature = new Feature({
        geometry: geom,
        id: row.id,
        rowName: row.rowName,
      });
      feature.setId(row.id);
      this.pageRowsSource.addFeature(feature);
    }
  }

  /**
   * Updates the active draft geometry being created or edited.
   *
   * @param {LineStringCoordinates | null} coordinates - Draft WGS84 coordinates.
   * @param {readonly CanonicalVertex[]} canonicalVertices - Associated canonical vertices.
   */
  public updateActiveDraft(
    coordinates: LineStringCoordinates | null,
    canonicalVertices: readonly CanonicalVertex[] = [],
  ): void {
    this.activeDraftSource.clear();

    if (!coordinates || coordinates.length < 2) {
      this.activeCanonicalBaseline = [];
      this.activeProjectedBaseline = [];
      return;
    }

    this.activeCanonicalBaseline =
      canonicalVertices.length > 0
        ? canonicalVertices.map((v) => ({ ...v }))
        : PlantingRowCanonicalUtil.createCanonicalVertices(coordinates);

    const projectedCoords = coordinates.map((c) => fromLonLat(c));
    const geom = new LineString(projectedCoords);
    const feature = new Feature({ geometry: geom });
    this.activeDraftSource.addFeature(feature);

    this.activeProjectedBaseline = PlantingRowCanonicalUtil.projectVertices(
      this.activeCanonicalBaseline,
      (coord) => {
        const p = fromLonLat(coord);
        return [p[0], p[1]];
      },
    );
  }

  /**
   * Updates the overlay layer showing plant positions far from the row center line.
   *
   * @param {readonly FarPlantPosition[]} positions - List of far plant positions.
   */
  public updateFarPositions(positions: readonly FarPlantPosition[]): void {
    this.farPositionsOverlaySource.clear();

    for (const pos of positions) {
      if (!Array.isArray(pos.coordinates) || pos.coordinates.length !== 2) {
        continue;
      }
      const projected = fromLonLat(pos.coordinates);
      const feature = new Feature({
        geometry: new Point(projected),
        positionId: pos.positionId,
        positionCode: pos.positionCode,
        distanceMeters: pos.distanceMeters,
      });
      this.farPositionsOverlaySource.addFeature(feature);
    }
  }

  /**
   * Sets whether planting row line interactions and handlers are active on the map.
   * When inactive, interactions are removed, cursor is reset, and selection/callbacks are suppressed.
   *
   * @param {boolean} active - True to activate controller; false to deactivate.
   * @returns {void}
   */
  public setActive(active: boolean): void {
    if (this.isActive === active) {
      return;
    }
    this.isActive = active;
    this.interactionGeneration++;
    if (!active) {
      this.removeInteractions();
      this.resetCursor();
      this.clearDraftSources();
    } else {
      if (this.mapInstance) {
        this.setInteractionMode(this.currentMode);
      }
    }
  }

  /**
   * Resets controller lifecycle when orchard context epoch changes.
   * Increments interaction generation to invalidate pending callbacks,
   * removes active interactions, resets cursor, and clears all transient sources.
   *
   * @returns {void}
   */
  public resetContext(): void {
    this.interactionGeneration++;
    this.removeInteractions();
    this.resetCursor();
    this.clearTransientSources();
  }

  /**
   * Clears active draft geometry, far positions overlay, and transient baseline state in the controller,
   * retaining passive page rows source for reference rendering across workspace modes.
   *
   * @returns {void}
   */
  public clearDraftSources(): void {
    this.activeDraftSource.clear();
    this.farPositionsOverlaySource.clear();
    this.activeCanonicalBaseline = [];
    this.activeProjectedBaseline = [];
    this.selectedVertexIndex = null;
  }

  /**
   * Updates the highlighted vertex index on the active draft row layer.
   *
   * @param {number | null} index - 0-based vertex index or null.
   * @returns {void}
   */
  public setSelectedVertexIndex(index: number | null): void {
    if (this.selectedVertexIndex === index) {
      return;
    }
    this.selectedVertexIndex = index;
    this.activeDraftLayer.changed();
  }

  /**
   * Clears all vector sources and transient baseline state in the controller.
   *
   * @returns {void}
   */
  public clearTransientSources(): void {
    this.pageRowsSource.clear();
    this.clearDraftSources();
    this.selectedRowId = null;
    this.hoveredRowId = null;
  }

  /**
   * Updates the active map visual surface ('satellite' | 'light' | 'dark') and refreshes vector styles.
   *
   * @param {MapSurface} surface - Target visual surface.
   */
  public setSurface(surface: MapSurface): void {
    if (this.surface === surface) {
      return;
    }
    this.surface = surface;
    this.pageRowsLayer.changed();
    this.activeDraftLayer.changed();
    this.farPositionsOverlayLayer.changed();
  }

  /**
   * Sets the currently hovered row identifier to suppress its base outline while the single
   * hover highlight is rendered on hoverHighlightLayer.
   *
   * @param {string | null} id - Hovered row identifier, or null when hover ends.
   */
  public setHoveredRowId(id: string | null): void {
    if (this.hoveredRowId === id) {
      return;
    }
    this.hoveredRowId = id;
    this.pageRowsLayer.changed();
  }

  /**
   * Gets current activation status of the planting row controller.
   *
   * @returns {boolean} True if active; false if inactive.
   */
  public getActive(): boolean {
    return this.isActive;
  }

  /**
   * Sets current interaction mode (view, draw-line, modify) and updates map interactions.
   *
   * @param {RowMapInteractionMode} mode - Target interaction mode.
   * @returns {void}
   */
  public setInteractionMode(mode: RowMapInteractionMode): void {
    this.currentMode = mode;
    this.interactionGeneration++;
    this.removeInteractions();
    this.resetCursor();

    if (!this.mapInstance || !this.isActive) {
      return;
    }

    const currentGeneration = this.interactionGeneration;

    if (mode === 'draw-line') {
      const draw = new Draw({
        source: this.activeDraftSource,
        type: 'LineString',
      });
      this.activeDrawInteraction = draw;

      const syncLinePointCount = (geom: LineString): void => {
        const placedCount = Math.max(1, geom.getCoordinates().length - 1);
        this.updateDrawPointCount(placedCount);
      };

      draw.on('drawstart', (evt: DrawEvent) => {
        if (
          !this.isActive ||
          this.interactionGeneration !== currentGeneration ||
          this.activeDrawInteraction !== draw
        ) {
          return;
        }
        this.detachDrawGeomListener();
        const geom = evt.feature.getGeometry();
        if (geom instanceof LineString) {
          syncLinePointCount(geom);
          this.activeDrawGeomKey = geom.on('change', () => {
            if (
              !this.isActive ||
              this.interactionGeneration !== currentGeneration ||
              this.activeDrawInteraction !== draw
            ) {
              return;
            }
            syncLinePointCount(geom);
          });
        }
      });

      draw.on('drawabort', () => {
        if (
          !this.isActive ||
          this.interactionGeneration !== currentGeneration ||
          this.activeDrawInteraction !== draw
        ) {
          return;
        }
        this.detachDrawGeomListener();
        this.updateDrawPointCount(0);
      });

      draw.on('drawend', (evt: DrawEvent) => {
        if (
          !this.isActive ||
          this.interactionGeneration !== currentGeneration ||
          this.activeDrawInteraction !== draw
        ) {
          return;
        }
        this.detachDrawGeomListener();
        this.updateDrawPointCount(0);
        const feature = evt.feature;
        const geom = feature.getGeometry();
        if (geom instanceof LineString) {
          const rawCoords = geom.getCoordinates();
          const wgs84Coords: LineStringCoordinates = rawCoords.map((c) => {
            const lonLat = toLonLat(c);
            return [lonLat[0], lonLat[1]];
          });
          if (this.onDraftChangeCallback) {
            this.onDraftChangeCallback(wgs84Coords);
          }
        }
      });

      this.mapInstance.addInteraction(draw);
    } else if (mode === 'modify') {
      // Navigator decision: OpenLayers Modify is MOVE-ONLY; insert/delete are handled via explicit UI buffer
      const modify = new Modify({
        source: this.activeDraftSource,
        insertVertexCondition: () => false,
        deleteCondition: () => false,
        style: new Style({
          image: new CircleStyle({
            radius: 7,
            fill: new Fill({ color: '#f59e0b' }),
            stroke: new Stroke({ color: '#ffffff', width: 2.5 }),
          }),
        }),
      });
      this.activeModifyInteraction = modify;

      let modifyStartCanonical: CanonicalVertex[] = [];
      let modifyStartProjected: ProjectedVertex[] = [];

      modify.on('modifystart', () => {
        if (
          !this.isActive ||
          this.interactionGeneration !== currentGeneration ||
          this.activeModifyInteraction !== modify
        ) {
          return;
        }
        modifyStartCanonical = this.activeCanonicalBaseline.map((v) => ({ ...v }));
        modifyStartProjected = this.activeProjectedBaseline.map((p) => ({ ...p }));
      });

      modify.on('modifyend', () => {
        if (
          !this.isActive ||
          this.interactionGeneration !== currentGeneration ||
          this.activeModifyInteraction !== modify
        ) {
          return;
        }
        const features = this.activeDraftSource.getFeatures();
        if (features.length === 0) {
          return;
        }
        const geom = features[0].getGeometry();
        if (!(geom instanceof LineString)) {
          return;
        }

        const newProjectedCoords = geom.getCoordinates().map((c) => {
          const pos: Position2D = [c[0], c[1]];
          return pos;
        });

        const unproject = (coord: Position2D): Position2D => {
          const lonLat = toLonLat(coord);
          return [lonLat[0], lonLat[1]];
        };

        const baselineCanonical =
          modifyStartCanonical.length > 0 ? modifyStartCanonical : this.activeCanonicalBaseline;
        const baselineProjected =
          modifyStartProjected.length > 0 ? modifyStartProjected : this.activeProjectedBaseline;

        const moveResult = PlantingRowCanonicalUtil.updateMovedVertices(
          baselineCanonical,
          baselineProjected,
          newProjectedCoords,
          unproject,
        );

        if (moveResult && this.onCanonicalUpdateCallback) {
          this.activeCanonicalBaseline = moveResult.updatedCanonical;
          this.activeProjectedBaseline = PlantingRowCanonicalUtil.projectVertices(
            this.activeCanonicalBaseline,
            (c) => {
              const p = fromLonLat(c);
              return [p[0], p[1]];
            },
          );
          this.onCanonicalUpdateCallback(moveResult.updatedCanonical);
        } else {
          // Count mismatch or error: restore projected geometry rollback or clear corrupted draft
          if (baselineProjected.length >= 2) {
            geom.setCoordinates(baselineProjected.map((p) => [p.x, p.y]));
          } else {
            this.activeDraftSource.clear();
          }
        }
      });

      this.mapInstance.addInteraction(modify);
    }
  }

  /**
   * Calculates pixel distance between a click pixel and a LineString geometry.
   *
   * @param {LineString} lineGeom - OpenLayers LineString geometry.
   * @param {number[]} clickPixel - CSS pixel coordinates [x, y].
   * @returns {number | null} Euclidean distance in CSS pixels, or null if map unavailable.
   */
  public computePixelDistanceToLine(lineGeom: LineString, clickPixel: number[]): number | null {
    if (!this.mapInstance) {
      return null;
    }
    const mapCoord = this.mapInstance.getCoordinateFromPixel(clickPixel);
    if (!mapCoord) {
      return null;
    }
    const closestCoord = lineGeom.getClosestPoint(mapCoord);
    const closestPixel = this.mapInstance.getPixelFromCoordinate(closestCoord);
    if (!closestPixel) {
      return null;
    }
    return Math.hypot(clickPixel[0] - closestPixel[0], clickPixel[1] - closestPixel[1]);
  }

  /**
   * Finds the best hit planting row feature under the click/pointer pixel using
   * LINE_HIT_TOLERANCE_PX (8px) and tie-breaking (smaller pixel distance, then alphanumeric ID).
   *
   * @param {{ pixel: number[] }} evt - Map event containing pixel coordinates.
   * @returns {Feature | null} Winning feature or null.
   */
  public findHitRowFeature(evt: { pixel: number[] }): Feature | null {
    if (!this.mapInstance || !this.pageRowsLayer.getVisible()) {
      return null;
    }

    const clickPixel = evt.pixel;
    const features = this.pageRowsSource.getFeatures();
    const candidates: { feature: Feature; distancePx: number; id: string }[] = [];

    for (const feat of features) {
      const geom = feat.getGeometry();
      if (geom instanceof LineString) {
        const distPx = this.computePixelDistanceToLine(geom, clickPixel);
        if (distPx !== null && distPx <= PlantingRowLineController.LINE_HIT_TOLERANCE_PX) {
          const rawId = feat.get('id') ?? feat.getId() ?? '';
          candidates.push({ feature: feat, distancePx: distPx, id: String(rawId) });
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const diff = a.distancePx - b.distancePx;
        if (Math.abs(diff) >= 0.5) {
          return diff;
        }
        return a.id.localeCompare(b.id);
      });
      return candidates[0].feature;
    }

    return null;
  }

  /**
   * Handles map singleclick events to select row features on the pageRowsLayer.
   *
   * @param {{ pixel: number[] }} evt - Map event object containing pixel coordinates.
   * @returns {boolean} True if a row feature was hit and selected, false otherwise.
   */
  public handleMapClick(evt: { pixel: number[] }): boolean {
    if (
      !this.isActive ||
      !this.mapInstance ||
      this.currentMode !== 'view' ||
      !this.pageRowsLayer.getVisible()
    ) {
      return false;
    }

    const hitFeature = this.findHitRowFeature(evt);
    if (hitFeature) {
      const id = hitFeature.get('id') ?? hitFeature.getId();
      if (typeof id === 'string' && id.length > 0) {
        if (this.onRowSelectCallback) {
          this.onRowSelectCallback(id);
        }
        return true;
      }
    }

    return false;
  }

  /**
   * Checks whether a click pixel hits the active draft LineString within tolerance (8px).
   *
   * @param {{ pixel: number[] }} evt - Map event object containing pixel coordinates.
   * @returns {boolean} True when the click falls within hit tolerance of the active draft row.
   */
  public isHitActiveDraft(evt: { pixel: number[] }): boolean {
    if (!this.isActive || !this.mapInstance || !this.activeDraftLayer.getVisible()) {
      return false;
    }
    for (const feat of this.activeDraftSource.getFeatures()) {
      const geom = feat.getGeometry();
      if (geom instanceof LineString) {
        const distPx = this.computePixelDistanceToLine(geom, evt.pixel);
        if (distPx !== null && distPx <= PlantingRowLineController.LINE_HIT_TOLERANCE_PX) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Finds the closest vertex index on the active draft LineString within 10 CSS pixels.
   *
   * @param {{ pixel: number[] }} evt - Map event object containing pixel coordinates.
   * @returns {number | null} Matching 0-based vertex index or null.
   */
  public findHitActiveDraftVertexIndex(evt: { pixel: number[] }): number | null {
    if (!this.isActive || !this.mapInstance || !this.activeDraftLayer.getVisible()) {
      return null;
    }
    let bestIdx: number | null = null;
    let bestDist = Infinity;
    for (const feat of this.activeDraftSource.getFeatures()) {
      const geom = feat.getGeometry();
      if (geom instanceof LineString) {
        const coords = geom.getCoordinates();
        for (let i = 0; i < coords.length; i++) {
          const vPixel = this.mapInstance.getPixelFromCoordinate(coords[i]);
          if (!vPixel) {
            continue;
          }
          const distPx = Math.hypot(evt.pixel[0] - vPixel[0], evt.pixel[1] - vPixel[1]);
          if (distPx <= 10 && distPx < bestDist) {
            bestDist = distPx;
            bestIdx = i;
          }
        }
      }
    }
    return bestIdx;
  }

  /**
   * Finishes in-progress OpenLayers draw interaction if currently drawing.
   */
  public finishActiveDraw(): void {
    if (!this.isActive) {
      return;
    }
    if (this.activeDrawInteraction) {
      try {
        this.activeDrawInteraction.finishDrawing();
      } catch {
        // Safe no-op if no sketch feature is in progress
      }
    }
  }

  /**
   * Removes the most recently placed point from an active row draw sketch,
   * aborting the sketch when only the initial point remains.
   *
   * @returns {boolean} True if an in-progress draw sketch point was undone.
   */
  public undoLastDrawPoint(): boolean {
    if (
      !this.isActive ||
      this.currentMode !== 'draw-line' ||
      !this.activeDrawInteraction ||
      this.activeDrawPointCount <= 0
    ) {
      return false;
    }
    if (this.activeDrawPointCount <= 1) {
      this.activeDrawInteraction.abortDrawing();
      this.detachDrawGeomListener();
      this.updateDrawPointCount(0);
      return true;
    }
    const prev = this.activeDrawPointCount;
    this.activeDrawInteraction.removeLastPoint();
    if (this.activeDrawPointCount === prev) {
      this.updateDrawPointCount(prev - 1);
    }
    return true;
  }

  /**
   * Cleans up interactions, removes layers from the map, and clears vector sources.
   */
  public dispose(): void {
    this.interactionGeneration++;
    this.removeInteractions();
    this.resetCursor();

    if (this.mapInstance) {
      this.mapInstance.removeLayer(this.pageRowsLayer);
      this.mapInstance.removeLayer(this.activeDraftLayer);
      this.mapInstance.removeLayer(this.farPositionsOverlayLayer);
      this.mapInstance = null;
    }

    this.pageRowsSource.clear();
    this.activeDraftSource.clear();
    this.farPositionsOverlaySource.clear();
    this.activeCanonicalBaseline = [];
    this.activeProjectedBaseline = [];
    this.selectedRowId = null;
  }

  /**
   * Returns the vector layer displaying page rows.
   *
   * @returns {VectorLayer<VectorSource>} Page rows vector layer.
   */
  public getPageRowsLayer(): VectorLayer<VectorSource> {
    return this.pageRowsLayer;
  }

  /**
   * Returns the vector layer displaying the active draft row line.
   *
   * @returns {VectorLayer<VectorSource>} Active draft vector layer.
   */
  public getActiveDraftLayer(): VectorLayer<VectorSource> {
    return this.activeDraftLayer;
  }

  /**
   * Returns the vector layer displaying far plant positions overlay.
   *
   * @returns {VectorLayer<VectorSource>} Far positions overlay vector layer.
   */
  public getFarPositionsOverlayLayer(): VectorLayer<VectorSource> {
    return this.farPositionsOverlayLayer;
  }

  /**
   * Removes active draw and modify interactions from the map instance.
   *
   * @returns {void}
   */
  private removeInteractions(): void {
    this.detachDrawGeomListener();
    this.updateDrawPointCount(0);
    if (this.mapInstance) {
      if (this.activeDrawInteraction) {
        this.mapInstance.removeInteraction(this.activeDrawInteraction);
        this.activeDrawInteraction = null;
      }
      if (this.activeModifyInteraction) {
        this.mapInstance.removeInteraction(this.activeModifyInteraction);
        this.activeModifyInteraction = null;
      }
    }
  }

  /**
   * Resets viewport cursor to default.
   *
   * @returns {void}
   */
  private resetCursor(): void {
    if (this.mapInstance) {
      const viewport = this.mapInstance.getViewport();
      if (viewport) {
        viewport.style.cursor = '';
      }
    }
  }

  /**
   * Resolves the dual-stroke casing halo color for the active visual surface.
   *
   * @returns {string} Surface-appropriate casing stroke color.
   */
  private getCasingColor(): string {
    return this.surface === 'light' ? 'rgba(255, 255, 255, 0.9)' : 'rgba(15, 23, 42, 0.85)';
  }

  /**
   * Styles a page row LineString feature with multi-surface casing, line-placed label, and decluttering.
   *
   * @param {FeatureLike} feature - OpenLayers feature representing a planting row.
   * @returns {Style[]} Array of OpenLayers styles for the row feature.
   */
  private stylePageRowFeature(feature: FeatureLike): Style[] {
    const rowId = feature.get('id');
    const isSelected = rowId === this.selectedRowId;
    const isHovered = rowId === this.hoveredRowId;
    const isDarkOrSat = this.surface === 'satellite' || this.surface === 'dark';

    if (isHovered) {
      // Suppress line stroke on pageRowsLayer because hoverHighlightLayer renders single sky highlight
      return [];
    }

    const unselectedColor = isDarkOrSat ? '#fde047' : '#0284c7';
    const strokeColor = isSelected ? '#f59e0b' : unselectedColor;
    const strokeWidth = isSelected ? 4 : 2.5;
    const casingWidth = isSelected ? 7 : 5.5;

    return [
      new Style({
        stroke: new Stroke({
          color: this.getCasingColor(),
          width: casingWidth,
        }),
        zIndex: isSelected ? 10 : 1,
      }),
      new Style({
        stroke: new Stroke({
          color: strokeColor,
          width: strokeWidth,
        }),
        zIndex: isSelected ? 11 : 2,
      }),
    ];
  }

  /**
   * Styles the active draft LineString feature with fuchsia draft stroke, dual-stroke casing, and vertex handles.
   *
   * @param {FeatureLike} feature - OpenLayers feature representing the active draft row.
   * @returns {Style[]} Array of OpenLayers styles for the active draft.
   */
  private styleActiveDraftFeature(feature: FeatureLike): Style[] {
    const geom = feature.getGeometry();
    const styles: Style[] = [
      new Style({
        stroke: new Stroke({
          color: this.getCasingColor(),
          width: 6,
        }),
      }),
      new Style({
        stroke: new Stroke({
          color: '#d946ef',
          width: 3.5,
        }),
      }),
    ];

    if (geom instanceof LineString) {
      const coords = geom.getCoordinates();
      for (let i = 0; i < coords.length; i++) {
        const isSelectedVertex = i === this.selectedVertexIndex;
        styles.push(
          new Style({
            geometry: new Point(coords[i]),
            image: new CircleStyle({
              radius: isSelectedVertex ? 7 : 5,
              fill: new Fill({ color: isSelectedVertex ? '#f59e0b' : '#d946ef' }),
              stroke: new Stroke({ color: '#ffffff', width: isSelectedVertex ? 2.5 : 2 }),
            }),
            zIndex: isSelectedVertex ? 20 : undefined,
          }),
        );
      }
    }

    return styles;
  }

  /**
   * Styles a far plant position point overlay feature with distance formatted to two decimal places.
   *
   * @param {FeatureLike} feature - OpenLayers feature representing a far plant position.
   * @returns {Style[]} Array of OpenLayers styles for the far position point.
   */
  private styleFarPositionFeature(feature: FeatureLike): Style[] {
    const distanceMeters = feature.get('distanceMeters');
    const distanceText = typeof distanceMeters === 'number' ? `${distanceMeters.toFixed(2)} m` : '';
    const isDarkOrSat = this.surface === 'satellite' || this.surface === 'dark';

    return [
      new Style({
        image: new CircleStyle({
          radius: 6,
          fill: new Fill({ color: '#ef4444' }),
          stroke: new Stroke({ color: '#ffffff', width: 2 }),
        }),
        text: new Text({
          text: distanceText,
          font: 'bold 11px Inter, sans-serif',
          fill: new Fill({ color: isDarkOrSat ? '#fecaca' : '#b91c1c' }),
          stroke: new Stroke({
            color: isDarkOrSat ? 'rgba(15, 23, 42, 0.9)' : '#ffffff',
            width: 3,
          }),
          offsetY: -12,
        }),
      }),
    ];
  }
}
