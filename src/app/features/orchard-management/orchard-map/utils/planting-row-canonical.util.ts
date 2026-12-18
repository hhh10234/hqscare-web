import { CanonicalVertex, LineStringCoordinates, Position2D } from '../models/orchard-geo.model';
import { areLineStringsEqual } from './orchard-geo.util';

/**
 * 2D projected coordinate representation in Web Mercator (EPSG:3857) or target map projection.
 */
export interface ProjectedVertex {
  id: string;
  x: number;
  y: number;
}

/**
 * Result structure returned after evaluating vertex move interactions.
 */
export interface MoveResult {
  updatedCanonical: CanonicalVertex[];
  touchedIds: string[];
}

/**
 * Utility functions for Canonical Vertex Identity and bit-exact coordinate preservation
 * during planting row polyline editing (UC-035).
 */
export class PlantingRowCanonicalUtil {
  /**
   * Threshold in projected units (Web Mercator meters) below which coordinate movement is ignored.
   * Prevents micro-jitter drift.
   */
  public static readonly MOVE_EPSILON = 1e-6;

  /**
   * Initializes canonical identified vertices from WGS84 LineString coordinates.
   * Assigns deterministic stable tokens 'v-0', 'v-1', ..., 'v-n'.
   *
   * @param {LineStringCoordinates} coordinates - Raw WGS84 line string coordinates.
   * @param {string} prefix - Optional token prefix, defaults to 'v'.
   * @returns {CanonicalVertex[]} Detached array of canonical vertices with stable tokens.
   */
  public static createCanonicalVertices(
    coordinates?: LineStringCoordinates | null,
    prefix = 'v',
  ): CanonicalVertex[] {
    if (!Array.isArray(coordinates)) {
      return [];
    }
    return coordinates.map(([lon, lat], index) => ({
      id: `${prefix}-${index}`,
      lon,
      lat,
    }));
  }

  /**
   * Converts canonical vertices back to standard GeoJSON LineString coordinates.
   * Preserves exact numerical values without transformation.
   *
   * @param {readonly CanonicalVertex[]} vertices - Canonical vertex list.
   * @returns {LineStringCoordinates} Array of [lon, lat] tuples.
   */
  public static toLineStringCoordinates(
    vertices: readonly CanonicalVertex[],
  ): LineStringCoordinates {
    return vertices.map((v) => [v.lon, v.lat]);
  }

  /**
   * Projects canonical vertices to projected coordinates (e.g. EPSG:3857) using the provided projection callback.
   *
   * @param {readonly CanonicalVertex[]} vertices - Canonical vertex list in WGS84.
   * @param {(coord: Position2D) => Position2D} projectFn - Projection function (e.g. OpenLayers fromLonLat).
   * @returns {ProjectedVertex[]} Array of projected vertices with matching IDs.
   */
  public static projectVertices(
    vertices: readonly CanonicalVertex[],
    projectFn: (coord: Position2D) => Position2D,
  ): ProjectedVertex[] {
    return vertices.map((v) => {
      const [x, y] = projectFn([v.lon, v.lat]);
      return { id: v.id, x, y };
    });
  }

  /**
   * Evaluates vertex move interaction after OpenLayers modifyend.
   * Identifies touched vertex IDs by index sequence comparison against the projected baseline.
   * ONLY applies the unproject function to touched vertices; all untouched vertices retain
   * their original WGS84 float values bit-exact.
   *
   * @param {readonly CanonicalVertex[]} currentCanonical - Baseline canonical vertices.
   * @param {readonly ProjectedVertex[]} projectedBaseline - Projected coordinates at interaction start.
   * @param {readonly Position2D[]} newProjectedPositions - New projected coordinates from OpenLayers geometry.
   * @param {(coord: Position2D) => Position2D} unprojectFn - Unprojection function (e.g. OpenLayers toLonLat).
   * @returns {MoveResult | null} Move result with touched IDs, or null if structural count mismatch occurred.
   */
  public static updateMovedVertices(
    currentCanonical: readonly CanonicalVertex[],
    projectedBaseline: readonly ProjectedVertex[],
    newProjectedPositions: readonly Position2D[],
    unprojectFn: (coord: Position2D) => Position2D,
  ): MoveResult | null {
    if (
      currentCanonical.length !== projectedBaseline.length ||
      currentCanonical.length !== newProjectedPositions.length
    ) {
      // Ambiguity rule: Reject structural count mismatch without fallback re-projection.
      return null;
    }

    const updatedCanonical: CanonicalVertex[] = [];
    const touchedIds: string[] = [];

    for (let i = 0; i < currentCanonical.length; i++) {
      const orig = currentCanonical[i];
      const baseProj = projectedBaseline[i];
      const newPos = newProjectedPositions[i];

      const dx = Math.abs(baseProj.x - newPos[0]);
      const dy = Math.abs(baseProj.y - newPos[1]);
      const isMoved = dx > this.MOVE_EPSILON || dy > this.MOVE_EPSILON;

      if (isMoved) {
        const [newLon, newLat] = unprojectFn([newPos[0], newPos[1]]);
        updatedCanonical.push({
          id: orig.id,
          lon: newLon,
          lat: newLat,
        });
        touchedIds.push(orig.id);
      } else {
        // Untouched: Retain bit-exact numbers from original canonical vertex
        updatedCanonical.push({
          id: orig.id,
          lon: orig.lon,
          lat: orig.lat,
        });
      }
    }

    return {
      updatedCanonical,
      touchedIds,
    };
  }

  /**
   * Explicitly inserts a new vertex at the specified index.
   * All surviving vertices retain their original IDs and numeric tuples bit-exact.
   *
   * @param {readonly CanonicalVertex[]} vertices - Current vertex sequence.
   * @param {number} index - Insertion index (0 <= index <= vertices.length).
   * @param {Position2D} coord - New [lon, lat] coordinate to insert.
   * @param {string} nextId - Unique monotonic token for the new vertex.
   * @returns {CanonicalVertex[]} Updated vertex sequence.
   */
  public static insertVertex(
    vertices: readonly CanonicalVertex[],
    index: number,
    coord: Position2D,
    nextId: string,
  ): CanonicalVertex[] {
    const clampedIndex = Math.max(0, Math.min(index, vertices.length));
    const result: CanonicalVertex[] = [];

    for (let i = 0; i < clampedIndex; i++) {
      const v = vertices[i];
      result.push({ id: v.id, lon: v.lon, lat: v.lat });
    }

    result.push({
      id: nextId,
      lon: coord[0],
      lat: coord[1],
    });

    for (let i = clampedIndex; i < vertices.length; i++) {
      const v = vertices[i];
      result.push({ id: v.id, lon: v.lon, lat: v.lat });
    }

    return result;
  }

  /**
   * Explicitly deletes the vertex at the specified index.
   * Enforces the LineString minimum vertex constraint (must retain >= 2 vertices).
   * All surviving vertices retain their original IDs and numeric tuples bit-exact.
   *
   * @param {readonly CanonicalVertex[]} vertices - Current vertex sequence.
   * @param {number} index - Index of vertex to delete.
   * @returns {CanonicalVertex[] | null} Updated vertex sequence or null if deletion violates >= 2 constraint.
   */
  public static deleteVertex(
    vertices: readonly CanonicalVertex[],
    index: number,
  ): CanonicalVertex[] | null {
    if (vertices.length <= 2 || index < 0 || index >= vertices.length) {
      return null;
    }

    const result: CanonicalVertex[] = [];
    for (let i = 0; i < vertices.length; i++) {
      if (i !== index) {
        const v = vertices[i];
        result.push({ id: v.id, lon: v.lon, lat: v.lat });
      }
    }
    return result;
  }

  /**
   * Explicitly updates coordinate values of an existing vertex by index.
   * Preserves the vertex's stable ID and leaves all other vertices untouched bit-exact.
   *
   * @param {readonly CanonicalVertex[]} vertices - Current vertex sequence.
   * @param {number} index - Index of vertex to update.
   * @param {Position2D} coord - New [lon, lat] coordinate.
   * @returns {CanonicalVertex[] | null} Updated vertex sequence or null if index is out of bounds.
   */
  public static editVertex(
    vertices: readonly CanonicalVertex[],
    index: number,
    coord: Position2D,
  ): CanonicalVertex[] | null {
    if (index < 0 || index >= vertices.length) {
      return null;
    }

    return vertices.map((v, i) => {
      if (i === index) {
        return { id: v.id, lon: coord[0], lat: coord[1] };
      }
      return { id: v.id, lon: v.lon, lat: v.lat };
    });
  }

  /**
   * Resolves the coordinate array to submit to backend API.
   * If geometry has not been modified compared to original saved baseline,
   * returns the originalSavedBaseline reference directly without re-projection or re-calculation,
   * ensuring 100% bit-exact no-op / name-only preservation.
   *
   * @param {readonly CanonicalVertex[]} canonical - Current canonical vertices.
   * @param {LineStringCoordinates | undefined} originalSavedBaseline - The pristine baseline saved on backend.
   * @returns {LineStringCoordinates} Final coordinates for submission.
   */
  public static resolveSubmissionCoordinates(
    canonical: readonly CanonicalVertex[],
    originalSavedBaseline?: LineStringCoordinates,
  ): LineStringCoordinates {
    const currentCoords = this.toLineStringCoordinates(canonical);
    if (originalSavedBaseline && areLineStringsEqual(currentCoords, originalSavedBaseline)) {
      return originalSavedBaseline;
    }
    return currentCoords;
  }
}
