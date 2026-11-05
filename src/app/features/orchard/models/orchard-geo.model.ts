/**
 * Coordinate position in WGS84 (EPSG:4326) canonical representation: [longitude, latitude].
 * Longitude: [-180, 180], Latitude: [-90, 90].
 */
export type Position2D = [number, number];

/**
 * Creates a strongly typed Position2D tuple without type assertion.
 * Preserves numerical and non-finite values (NaN, Infinity), and normalizes invalid non-numeric
 * entries to NaN so structural geometry validators can inspect and reject them.
 *
 * @param {unknown} lng - Longitude coordinate in WGS84.
 * @param {unknown} lat - Latitude coordinate in WGS84.
 * @returns {Position2D} Strongly typed 2D position tuple.
 */
export function toPosition2D(lng: unknown, lat: unknown): Position2D {
  const pLng = typeof lng === 'number' ? lng : NaN;
  const pLat = typeof lat === 'number' ? lat : NaN;
  return [pLng, pLat];
}

/**
 * A closed linear ring of coordinates.
 * In accordance with RFC 7946:
 * - Must contain at least 4 positions (>= 3 distinct vertices plus closing vertex).
 * - First and last positions must be identical (closed ring).
 */
export type LinearRing = Position2D[];

/**
 * GeoJSON Polygon coordinates structure:
 * - Index 0: Exterior boundary ring.
 * - Indices 1..n: Interior exclusion rings (holes).
 */
export type PolygonCoordinates = LinearRing[];

/**
 * Supported OpenLayers map editor interaction modes.
 */
export type MapInteractionMode = 'view' | 'draw-exterior' | 'draw-hole' | 'modify';

/**
 * Structural geometry validation result report.
 */
export interface GeometryValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Canonical WGS84 draft model for Orchard Boundary (UC-033).
 */
export interface BoundaryDraft {
  coordinates: PolygonCoordinates;
  isConfigured: boolean;
  rowVersion?: string;
}

/**
 * Canonical WGS84 draft model for Zone (UC-034).
 */
export interface ZoneDraft {
  id?: string;
  zoneCode: string;
  zoneName: string;
  coordinates: PolygonCoordinates;
  rowVersion?: string;
}

/**
 * State machine status for boundary and zone mutations.
 */
export type SafeSaveState =
  | 'IDLE_PRISTINE'
  | 'EDITING_DIRTY'
  | 'SAVING_LOCKED'
  | 'SAVE_SUCCESS'
  | 'UNKNOWN_OUTCOME_LOCKED'
  | 'CONFLICT_409'
  | 'BUSINESS_ERROR_409';
