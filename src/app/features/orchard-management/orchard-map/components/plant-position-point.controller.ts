import type { EventsKey } from 'ol/events.js';
import Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Modify from 'ol/interaction/Modify';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable.js';
import { fromLonLat, toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import { PlantPositionListItemResponse as PlantPositionListItemDto } from '@api/models/plant-position-list-item-response';
import { PositionPreviewResponse as PositionPreviewDto } from '@api/models/position-preview-response';
import { LineStringCoordinates, MapSurface } from '../models/orchard-geo.model';

/**
 * Coordinates tuple `[longitude, latitude]` in WGS84 (`EPSG:4326`).
 */
export type PositionLonLat = readonly [number, number];

/**
 * Draft coordinate state for relocating a single physical plant position (`UC-036`).
 */
export interface PositionCoordinateDraft {
  readonly positionId: string;
  readonly positionCode: number;
  readonly coordinates: PositionLonLat;
}

/**
 * Rounds a WGS84 coordinate component to 7 decimal places (~1 cm ground resolution)
 * for clean numeric presentation and payload transmission.
 *
 * @param {number} value - Raw degree value from OpenLayers `toLonLat`.
 * @returns {number} Rounded coordinate value.
 */
function roundCoord(value: number): number {
  return Math.round(value * 1e7) / 1e7;
}

/**
 * OpenLayers controller managing physical plant position markers (`UC-036`),
 * layout preview candidates, and draggable/click-to-move coordinate correction markers.
 */
export class PlantPositionPointController {
  public static readonly POSITION_HIT_TOLERANCE_PX = 10;

  private mapInstance: Map | null = null;
  private isEditingCoordinates = false;
  private interactionGeneration = 0;
  private surface: MapSurface = 'light';
  private positionsVisible = true;

  private selectedPositionId: string | null = null;
  private multiSelectedPositionIds = new Set<string>();
  private hoveredPositionId: string | null = null;
  private editingPositionId: string | null = null;

  private readonly savedPositionsSource = new VectorSource();
  private readonly previewPositionsSource = new VectorSource();
  private readonly activeDraftSource = new VectorSource();

  private readonly savedPositionsLayer: VectorLayer<VectorSource>;
  private readonly previewPositionsLayer: VectorLayer<VectorSource>;
  private readonly activeDraftLayer: VectorLayer<VectorSource>;

  private activeModifyInteraction: Modify | null = null;
  private activeDraftChangeKey: EventsKey | null = null;
  private activeRowLine: LineString | null = null;
  private snapToRow = true;
  private isSnappingDraft = false;
  private onDraftCoordinateChangeCallback?: (coords: PositionLonLat) => void;
  private onDraftInteractionEndCallback?: () => void;

  /**
   * Initializes OpenLayers point layers and style callbacks for saved, preview,
   * and actively edited plant positions.
   */
  public constructor() {
    this.savedPositionsLayer = new VectorLayer({
      source: this.savedPositionsSource,
      zIndex: 110,
      style: (feature) => this.styleSavedPositionFeature(feature),
    });

    this.previewPositionsLayer = new VectorLayer({
      source: this.previewPositionsSource,
      zIndex: 115,
      style: (feature) => this.stylePreviewPositionFeature(feature),
    });

    this.activeDraftLayer = new VectorLayer({
      source: this.activeDraftSource,
      zIndex: 120,
      style: (feature) => this.styleActiveDraftFeature(feature),
    });
  }

  /**
   * Registers callback invoked whenever the coordinate-correction draft point is dragged
   * or repositioned on the map.
   *
   * @param {(coords: PositionLonLat) => void} callback - Coordinate change listener (`[lng, lat]`).
   * @returns {void}
   */
  public setOnDraftCoordinateChange(callback: (coords: PositionLonLat) => void): void {
    this.onDraftCoordinateChangeCallback = callback;
  }

  /**
   * Registers callback invoked once a drag-to-relocate gesture (`modifyend`) completes.
   *
   * @param {() => void} callback - Drag completion listener.
   * @returns {void}
   */
  public setOnDraftInteractionEnd(callback: () => void): void {
    this.onDraftInteractionEndCallback = callback;
  }

  /**
   * Attaches position vector layers to the OpenLayers map instance.
   *
   * @param {Map} map - Target OpenLayers map instance.
   * @returns {void}
   */
  public attach(map: Map): void {
    if (this.mapInstance === map) {
      return;
    }
    this.dispose();
    this.mapInstance = map;
    map.addLayer(this.savedPositionsLayer);
    map.addLayer(this.previewPositionsLayer);
    map.addLayer(this.activeDraftLayer);
    this.applyVisibility();
    this.syncModifyInteraction();
  }

  /**
   * Controls visibility of saved, preview, and active draft position layers.
   *
   * @param {boolean} visible - True to display position layers; false to hide them.
   * @returns {void}
   */
  public setPositionsVisibility(visible: boolean): void {
    if (this.positionsVisible === visible) {
      return;
    }
    this.positionsVisible = visible;
    this.applyVisibility();
  }

  /**
   * Updates the active visual map surface (`'satellite' | 'light' | 'dark'`) and refreshes point styles.
   *
   * @param {MapSurface} surface - Active base layer visual surface.
   * @returns {void}
   */
  public setSurface(surface: MapSurface): void {
    if (this.surface === surface) {
      return;
    }
    this.surface = surface;
    this.savedPositionsLayer.changed();
    this.previewPositionsLayer.changed();
    this.activeDraftLayer.changed();
  }

  /**
   * Renders saved physical plant positions along with single-selection and multi-selection states.
   *
   * @param {readonly PlantPositionListItemDto[]} positions - Saved row positions in `EPSG:4326`.
   * @param {string | null} selectedPositionId - Currently highlighted single position ID.
   * @param {readonly string[]} [multiSelectedIds=[]] - Multi-selected empty position IDs (`UC-037`).
   * @returns {void}
   */
  public updatePositions(
    positions: readonly PlantPositionListItemDto[],
    selectedPositionId: string | null,
    multiSelectedIds: readonly string[] = [],
  ): void {
    this.selectedPositionId = selectedPositionId;
    this.multiSelectedPositionIds = new Set(multiSelectedIds);
    this.savedPositionsSource.clear();

    for (const pos of positions) {
      const lon = pos.coordinates?.longitude;
      const lat = pos.coordinates?.latitude;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
        continue;
      }
      const feature = new Feature({
        geometry: new Point(fromLonLat([lon, lat])),
        id: pos.id,
        positionCode: pos.positionCode,
        hasPlant: pos.hasPlant,
        rowVersion: pos.rowVersion,
      });
      feature.setId(pos.id);
      this.savedPositionsSource.addFeature(feature);
    }
  }

  /**
   * Renders transient layout preview positions returned by `PlantPositions_PreviewPositions`.
   *
   * @param {readonly PositionPreviewDto[]} previewPositions - Preview candidates in `EPSG:4326`.
   * @returns {void}
   */
  public updatePreviewPositions(previewPositions: readonly PositionPreviewDto[]): void {
    this.previewPositionsSource.clear();

    for (const item of previewPositions) {
      const lon = item.coordinates?.longitude;
      const lat = item.coordinates?.latitude;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
        continue;
      }
      const feature = new Feature({
        geometry: new Point(fromLonLat([lon, lat])),
        positionCode: item.positionCode,
        expectedAction: item.expectedAction,
        existingPositionId: item.existingPositionId,
      });
      this.previewPositionsSource.addFeature(feature);
    }
  }

  /**
   * Configures the active planting row line constraint used to snap position drag and
   * click-to-move gestures smoothly onto the row geometry when `snapToRow` is enabled.
   *
   * @param {LineStringCoordinates | null} rowCoordinates - Row LineString vertices in `EPSG:4326`, or `null`.
   * @param {boolean} snapToRow - True to constrain drags and clicks onto the row polyline; false for free move.
   * @returns {void}
   */
  public setActiveRowConstraint(
    rowCoordinates: LineStringCoordinates | null,
    snapToRow: boolean,
  ): void {
    this.snapToRow = snapToRow;
    if (!Array.isArray(rowCoordinates) || rowCoordinates.length < 2) {
      this.activeRowLine = null;
      return;
    }
    const projected: number[][] = [];
    for (const pt of rowCoordinates) {
      if (
        !Array.isArray(pt) ||
        pt.length < 2 ||
        !Number.isFinite(pt[0]) ||
        !Number.isFinite(pt[1])
      ) {
        this.activeRowLine = null;
        return;
      }
      projected.push(fromLonLat([pt[0], pt[1]]));
    }
    this.activeRowLine = projected.length >= 2 ? new LineString(projected) : null;
  }

  /**
   * Updates the active coordinate-correction draft point and toggles OpenLayers `Modify` drag interaction.
   * Preserves the existing `Feature` instance when updating coordinates on the same target mid-drag.
   *
   * @param {PositionCoordinateDraft | null} draft - Draft position being relocated, or `null` when inactive.
   * @param {boolean} editing - True when interactive drag/click relocation is enabled.
   * @returns {void}
   */
  public setCoordinateDraft(draft: PositionCoordinateDraft | null, editing: boolean): void {
    const nextEditing = Boolean(editing && draft !== null);
    const nextEditingPositionId = draft?.positionId ?? null;
    const editingTargetChanged =
      this.isEditingCoordinates !== nextEditing || this.editingPositionId !== nextEditingPositionId;

    this.isEditingCoordinates = nextEditing;
    this.editingPositionId = nextEditingPositionId;

    if (
      !editingTargetChanged &&
      nextEditing &&
      draft &&
      Number.isFinite(draft.coordinates[0]) &&
      Number.isFinite(draft.coordinates[1]) &&
      this.activeDraftSource.getFeatures().length === 1
    ) {
      const existingFeature = this.activeDraftSource.getFeatures()[0];
      const existingGeom = existingFeature.getGeometry();
      if (existingGeom instanceof Point) {
        const currentLonLat = toLonLat(existingGeom.getCoordinates());
        const sameCoords =
          roundCoord(currentLonLat[0]) === roundCoord(draft.coordinates[0]) &&
          roundCoord(currentLonLat[1]) === roundCoord(draft.coordinates[1]);
        if (!sameCoords) {
          this.isSnappingDraft = true;
          try {
            existingGeom.setCoordinates(fromLonLat([draft.coordinates[0], draft.coordinates[1]]));
          } finally {
            this.isSnappingDraft = false;
          }
        }
        return;
      }
    }

    this.activeDraftSource.clear();

    if (draft && Number.isFinite(draft.coordinates[0]) && Number.isFinite(draft.coordinates[1])) {
      const feature = new Feature({
        geometry: new Point(fromLonLat([draft.coordinates[0], draft.coordinates[1]])),
        id: draft.positionId,
        positionCode: draft.positionCode,
      });
      feature.setId(`draft:${draft.positionId}`);
      this.activeDraftSource.addFeature(feature);
    }

    if (editingTargetChanged) {
      this.savedPositionsLayer.changed();
      this.applyVisibility();
      this.syncModifyInteraction();
    }
  }

  /**
   * Moves the active coordinate-correction draft point in response to a map click (`click-to-move`),
   * optionally snapping onto the active row polyline, and emits `[lng, lat]` in `EPSG:4326`.
   *
   * @param {number[]} mapCoord - Projected OpenLayers map coordinate (`EPSG:3857`).
   * @returns {boolean} True when an active draft marker was updated; false otherwise.
   */
  public handleMapClickMoveDraft(mapCoord: number[]): boolean {
    if (!this.isEditingCoordinates || !this.mapInstance || mapCoord.length < 2) {
      return false;
    }
    const features = this.activeDraftSource.getFeatures();
    if (features.length === 0) {
      return false;
    }
    const geom = features[0].getGeometry();
    if (!(geom instanceof Point)) {
      return false;
    }
    const targetCoord =
      this.snapToRow && this.activeRowLine
        ? this.activeRowLine.getClosestPoint(mapCoord)
        : mapCoord;
    this.isSnappingDraft = true;
    try {
      geom.setCoordinates([targetCoord[0], targetCoord[1]]);
    } finally {
      this.isSnappingDraft = false;
    }
    const lonLat = toLonLat([targetCoord[0], targetCoord[1]]);
    this.onDraftCoordinateChangeCallback?.([roundCoord(lonLat[0]), roundCoord(lonLat[1])]);
    return true;
  }

  /**
   * Evaluates whether a CSS pixel lies within hit-test tolerance of the active draft marker.
   *
   * @param {number[]} pixel - Pointer CSS `[x, y]` coordinate pair.
   * @returns {boolean} True when hovering the active coordinate draft marker.
   */
  public isPointNearActiveDraft(pixel: number[]): boolean {
    if (
      !this.isEditingCoordinates ||
      !this.mapInstance ||
      !Array.isArray(pixel) ||
      pixel.length < 2
    ) {
      return false;
    }
    const features = this.activeDraftSource.getFeatures();
    if (features.length === 0) {
      return false;
    }
    const geom = features[0].getGeometry();
    if (!(geom instanceof Point)) {
      return false;
    }
    const draftPixel = this.mapInstance.getPixelFromCoordinate(geom.getCoordinates());
    if (!draftPixel || draftPixel.length < 2) {
      return false;
    }
    return (
      Math.hypot(pixel[0] - draftPixel[0], pixel[1] - draftPixel[1]) <=
      PlantPositionPointController.POSITION_HIT_TOLERANCE_PX
    );
  }

  /**
   * Sets the currently hovered saved position ID and triggers marker restyling.
   *
   * @param {string | null} id - Hovered saved position ID, or `null` when hover clears.
   * @returns {void}
   */
  public setHoveredPositionId(id: string | null): void {
    if (this.hoveredPositionId === id) {
      return;
    }
    this.hoveredPositionId = id;
    this.savedPositionsLayer.changed();
  }

  /**
   * Evaluates pixel hit-testing across rendered saved position markers within
   * `POSITION_HIT_TOLERANCE_PX` (~10 CSS pixels).
   *
   * @param {{ pixel: number[] }} evt - Pointer or click event payload carrying CSS `[x, y]` pixels.
   * @returns {Feature | null} Closest winning saved position feature or `null`.
   */
  public findHitPositionFeature(evt: { pixel: number[] }): Feature | null {
    if (!this.mapInstance || !this.savedPositionsLayer.getVisible()) {
      return null;
    }
    const clickPixel = evt.pixel;
    if (!Array.isArray(clickPixel) || clickPixel.length < 2) {
      return null;
    }

    const candidates: { feature: Feature; distancePx: number; code: number; id: string }[] = [];

    for (const feature of this.savedPositionsSource.getFeatures()) {
      const geom = feature.getGeometry();
      if (!(geom instanceof Point)) {
        continue;
      }
      const featurePixel = this.mapInstance.getPixelFromCoordinate(geom.getCoordinates());
      if (!featurePixel || featurePixel.length < 2) {
        continue;
      }
      const distPx = Math.hypot(clickPixel[0] - featurePixel[0], clickPixel[1] - featurePixel[1]);
      if (distPx <= PlantPositionPointController.POSITION_HIT_TOLERANCE_PX) {
        const rawCode = feature.get('positionCode');
        const code = typeof rawCode === 'number' && Number.isFinite(rawCode) ? rawCode : 0;
        const rawId = feature.get('id') ?? feature.getId() ?? '';
        candidates.push({
          feature,
          distancePx: distPx,
          code,
          id: String(rawId),
        });
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    candidates.sort((a, b) => {
      const diff = a.distancePx - b.distancePx;
      if (Math.abs(diff) >= 0.5) {
        return diff;
      }
      if (a.code !== b.code) {
        return a.code - b.code;
      }
      return a.id.localeCompare(b.id);
    });

    return candidates[0].feature;
  }

  /**
   * Returns the OpenLayers vector layer holding saved row positions.
   *
   * @returns {VectorLayer<VectorSource>} Saved positions layer.
   */
  public getSavedPositionsLayer(): VectorLayer<VectorSource> {
    return this.savedPositionsLayer;
  }

  /**
   * Returns the OpenLayers vector layer holding layout preview candidate markers.
   *
   * @returns {VectorLayer<VectorSource>} Preview positions layer.
   */
  public getPreviewPositionsLayer(): VectorLayer<VectorSource> {
    return this.previewPositionsLayer;
  }

  /**
   * Returns the OpenLayers vector layer holding the active coordinate-correction draft point.
   *
   * @returns {VectorLayer<VectorSource>} Active coordinate draft layer.
   */
  public getActiveDraftLayer(): VectorLayer<VectorSource> {
    return this.activeDraftLayer;
  }

  /**
   * Detaches layers/interactions and clears transient feature sources.
   *
   * @returns {void}
   */
  public dispose(): void {
    this.interactionGeneration++;
    this.removeModifyInteraction();
    if (this.mapInstance) {
      this.mapInstance.removeLayer(this.savedPositionsLayer);
      this.mapInstance.removeLayer(this.previewPositionsLayer);
      this.mapInstance.removeLayer(this.activeDraftLayer);
      this.mapInstance = null;
    }
    this.savedPositionsSource.clear();
    this.previewPositionsSource.clear();
    this.activeDraftSource.clear();
    this.selectedPositionId = null;
    this.multiSelectedPositionIds.clear();
    this.hoveredPositionId = null;
    this.editingPositionId = null;
    this.isEditingCoordinates = false;
  }

  /**
   * Synchronizes layer visibility with `positionsVisible`.
   *
   * @returns {void}
   */
  private applyVisibility(): void {
    this.savedPositionsLayer.setVisible(this.positionsVisible);
    this.previewPositionsLayer.setVisible(this.positionsVisible);
    this.activeDraftLayer.setVisible(this.positionsVisible || this.isEditingCoordinates);
  }

  /**
   * Attaches or removes OpenLayers `Modify` drag interaction on the coordinate-correction marker.
   *
   * @returns {void}
   */
  private syncModifyInteraction(): void {
    this.interactionGeneration++;
    this.removeModifyInteraction();

    if (!this.mapInstance || !this.isEditingCoordinates) {
      return;
    }

    const generation = this.interactionGeneration;
    const modify = new Modify({
      source: this.activeDraftSource,
      style: new Style({
        image: new CircleStyle({
          radius: 9,
          fill: new Fill({ color: 'rgba(217, 70, 239, 0.28)' }),
          stroke: new Stroke({ color: '#d946ef', width: 2.5 }),
        }),
      }),
    });

    this.activeDraftChangeKey = this.activeDraftSource.on('changefeature', (evt) => {
      if (
        !this.isEditingCoordinates ||
        this.interactionGeneration !== generation ||
        this.activeModifyInteraction !== modify ||
        this.isSnappingDraft
      ) {
        return;
      }
      const changedFeature = evt.feature;
      if (!changedFeature) {
        return;
      }
      const geom = changedFeature.getGeometry();
      if (!(geom instanceof Point)) {
        return;
      }
      const currentCoords = geom.getCoordinates();
      if (this.snapToRow && this.activeRowLine && currentCoords.length >= 2) {
        const closest = this.activeRowLine.getClosestPoint(currentCoords);
        if (
          Math.abs(closest[0] - currentCoords[0]) > 1e-6 ||
          Math.abs(closest[1] - currentCoords[1]) > 1e-6
        ) {
          this.isSnappingDraft = true;
          try {
            geom.setCoordinates(closest);
          } finally {
            this.isSnappingDraft = false;
          }
        }
      }
      const lonLat = toLonLat(geom.getCoordinates());
      this.onDraftCoordinateChangeCallback?.([roundCoord(lonLat[0]), roundCoord(lonLat[1])]);
    });

    modify.on('modifyend', () => {
      if (
        !this.isEditingCoordinates ||
        this.interactionGeneration !== generation ||
        this.activeModifyInteraction !== modify
      ) {
        return;
      }
      const features = this.activeDraftSource.getFeatures();
      if (features.length === 0) {
        return;
      }
      const geom = features[0].getGeometry();
      if (geom instanceof Point) {
        const currentCoords = geom.getCoordinates();
        if (this.snapToRow && this.activeRowLine && currentCoords.length >= 2) {
          const closest = this.activeRowLine.getClosestPoint(currentCoords);
          if (
            Math.abs(closest[0] - currentCoords[0]) > 1e-6 ||
            Math.abs(closest[1] - currentCoords[1]) > 1e-6
          ) {
            this.isSnappingDraft = true;
            try {
              geom.setCoordinates(closest);
            } finally {
              this.isSnappingDraft = false;
            }
          }
        }
        const lonLat = toLonLat(geom.getCoordinates());
        this.onDraftCoordinateChangeCallback?.([roundCoord(lonLat[0]), roundCoord(lonLat[1])]);
        this.onDraftInteractionEndCallback?.();
      }
    });

    this.activeModifyInteraction = modify;
    this.mapInstance.addInteraction(modify);
  }

  /**
   * Removes any active `Modify` interaction and geometry change listeners from the map instance.
   *
   * @returns {void}
   */
  private removeModifyInteraction(): void {
    if (this.activeDraftChangeKey) {
      unByKey(this.activeDraftChangeKey);
      this.activeDraftChangeKey = null;
    }
    if (this.mapInstance && this.activeModifyInteraction) {
      this.mapInstance.removeInteraction(this.activeModifyInteraction);
    }
    this.activeModifyInteraction = null;
  }

  /**
   * Resolves a high-contrast halo casing color based on current map visual surface.
   *
   * @returns {string} CSS hex color used for marker strokes and text halos.
   */
  private getCasingColor(): string {
    return this.surface === 'light' ? '#ffffff' : '#0f172a';
  }

  /**
   * Resolves a readable text color based on current map visual surface.
   *
   * @returns {string} CSS hex color used for position code labels.
   */
  private getTextColor(): string {
    return this.surface === 'light' ? '#0f172a' : '#f8fafc';
  }

  /**
   * Computes OpenLayers `Style` for a saved plant position marker.
   *
   * @param {FeatureLike} feature - OpenLayers saved position feature.
   * @returns {Style | Style[]} Marker style reflecting occupancy, selection, and hover states.
   */
  private styleSavedPositionFeature(feature: FeatureLike): Style | Style[] {
    const id = String(feature.get('id') ?? feature.getId() ?? '');
    const positionCode = Number(feature.get('positionCode') ?? 0);
    const hasPlant = Boolean(feature.get('hasPlant'));
    const isSingleSelected = this.selectedPositionId === id;
    const isMultiSelected = this.multiSelectedPositionIds.has(id);
    const isHovered = this.hoveredPositionId === id;
    const isBeingEdited = this.isEditingCoordinates && this.editingPositionId === id;
    const casing = this.getCasingColor();
    const labelColor = this.getTextColor();

    if (isBeingEdited) {
      return new Style({
        image: new CircleStyle({
          radius: 6,
          fill: new Fill({ color: 'rgba(148, 163, 184, 0.25)' }),
          stroke: new Stroke({ color: '#94a3b8', width: 2, lineDash: [3, 3] }),
        }),
      });
    }

    const styles: Style[] = [];

    if (isHovered || isSingleSelected || isMultiSelected) {
      styles.push(
        new Style({
          image: new CircleStyle({
            radius: isSingleSelected || isMultiSelected ? 10.5 : 9.5,
            fill: new Fill({ color: 'transparent' }),
            stroke: new Stroke({
              color: isHovered ? '#38bdf8' : '#f59e0b',
              width: 3,
            }),
          }),
        }),
      );
    }

    const fillColor =
      isSingleSelected || isMultiSelected
        ? hasPlant
          ? '#f59e0b'
          : 'rgba(245, 158, 11, 0.22)'
        : hasPlant
          ? '#10b981'
          : 'rgba(14, 165, 233, 0.14)';

    const strokeColor = isHovered
      ? '#38bdf8'
      : isSingleSelected || isMultiSelected
        ? '#f59e0b'
        : hasPlant
          ? casing
          : '#0ea5e9';

    styles.push(
      new Style({
        image: new CircleStyle({
          radius: isSingleSelected || isMultiSelected ? 7 : 6,
          fill: new Fill({ color: fillColor }),
          stroke: new Stroke({
            color: strokeColor,
            width: hasPlant && !isSingleSelected && !isMultiSelected && !isHovered ? 2 : 2.5,
          }),
        }),
        text:
          positionCode > 0 && (isSingleSelected || isMultiSelected)
            ? new Text({
                text: `#${positionCode}`,
                offsetY: -15,
                font: '600 11px sans-serif',
                fill: new Fill({ color: labelColor }),
                stroke: new Stroke({ color: casing, width: 3 }),
              })
            : undefined,
      }),
    );

    return styles;
  }

  /**
   * Computes OpenLayers `Style` for layout preview candidate positions (`#a855f7` dashed ring).
   *
   * @param {FeatureLike} feature - OpenLayers preview position feature.
   * @returns {Style} Dashed purple preview marker style.
   */
  private stylePreviewPositionFeature(feature: FeatureLike): Style {
    const positionCode = Number(feature.get('positionCode') ?? 0);
    return new Style({
      image: new CircleStyle({
        radius: 6.5,
        fill: new Fill({ color: 'rgba(168, 85, 247, 0.18)' }),
        stroke: new Stroke({
          color: '#a855f7',
          width: 2.5,
          lineDash: [4, 3],
        }),
      }),
      text:
        positionCode > 0
          ? new Text({
              text: `#${positionCode}`,
              offsetY: -14,
              font: '600 11px sans-serif',
              fill: new Fill({ color: this.getTextColor() }),
              stroke: new Stroke({ color: this.getCasingColor(), width: 3 }),
            })
          : undefined,
    });
  }

  /**
   * Computes OpenLayers `Style` for the active coordinate-correction draft point (`#d946ef`).
   *
   * @param {FeatureLike} feature - OpenLayers draft point feature.
   * @returns {Style[]} High-contrast magenta marker style.
   */
  private styleActiveDraftFeature(feature: FeatureLike): Style[] {
    const positionCode = Number(feature.get('positionCode') ?? 0);
    const casing = this.getCasingColor();
    return [
      new Style({
        image: new CircleStyle({
          radius: 11,
          fill: new Fill({ color: 'rgba(217, 70, 239, 0.20)' }),
          stroke: new Stroke({ color: casing, width: 2.5 }),
        }),
      }),
      new Style({
        image: new CircleStyle({
          radius: 7.5,
          fill: new Fill({ color: '#d946ef' }),
          stroke: new Stroke({ color: casing, width: 2 }),
        }),
        text:
          positionCode > 0
            ? new Text({
                text: `#${positionCode}`,
                offsetY: -16,
                font: '700 11px sans-serif',
                fill: new Fill({ color: this.getTextColor() }),
                stroke: new Stroke({ color: casing, width: 3 }),
              })
            : undefined,
      }),
    ];
  }
}
