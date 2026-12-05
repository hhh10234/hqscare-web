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
 * Type guard verifying if an unknown candidate is a valid Position2D tuple.
 *
 * @param {unknown} pos - Candidate position value.
 * @returns {boolean} True if position is a 2-element array of finite numbers.
 */
export function isPosition2D(pos: unknown): pos is Position2D {
  return (
    Array.isArray(pos) &&
    pos.length >= 2 &&
    typeof pos[0] === 'number' &&
    typeof pos[1] === 'number'
  );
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
 * Type guard verifying if an unknown candidate is a valid PolygonCoordinates structure.
 *
 * @param {unknown} coords - Candidate polygon coordinates.
 * @returns {boolean} True if candidate is an array of linear rings.
 */
export function isPolygonCoordinates(coords: unknown): coords is PolygonCoordinates {
  return (
    Array.isArray(coords) && coords.every((ring) => Array.isArray(ring) && ring.every(isPosition2D))
  );
}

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

/**
 * GeoJSON LineString coordinates structure (RFC 7946):
 * Array of 2 or more Position2D coordinates representing an open polyline.
 * Unlike Polygon LinearRing, does NOT require first and last positions to be identical.
 */
export type LineStringCoordinates = Position2D[];

/**
 * Type guard verifying if an unknown candidate is a valid LineStringCoordinates array.
 *
 * @param {unknown} coords - Candidate coordinates.
 * @returns {boolean} True if candidate is an array of Position2D.
 */
export function isLineStringCoordinates(coords: unknown): coords is LineStringCoordinates {
  return Array.isArray(coords) && coords.every(isPosition2D);
}

/**
 * Canonical vertex representation for planting row polyline editing.
 * Tracks local stable identity token (e.g. 'v-0', 'v-1') to preserve bit-exact
 * WGS84 floating point values for untouched vertices during OpenLayers interactions.
 */
export interface CanonicalVertex {
  id: string;
  lon: number;
  lat: number;
}

/**
 * OpenLayers map editor interaction modes specific to planting row polylines.
 */
export type RowMapInteractionMode = 'view' | 'draw-line' | 'modify';

/**
 * Keyboard input buffer state for direct polyline coordinate entry.
 */
export interface KeyboardLineBuffer {
  rawText: string;
  parsedVertices: CanonicalVertex[];
  isValid: boolean;
  errorMessage?: string;
}

/**
 * Client model for informational warning when a plant position is far from row center line.
 * Matches FarPlantPositionDto from server response.
 */
export interface FarPlantPosition {
  positionId: string;
  positionCode: number;
  distanceMeters: number;
  coordinates: Position2D;
}

/**
 * Canonical WGS84 draft model for Planting Row (UC-035).
 */
export interface PlantingRowDraft {
  id?: string;
  zoneId: string;
  rowName: string;
  coordinates: LineStringCoordinates;
  canonicalVertices: CanonicalVertex[];
  originalSavedBaseline?: LineStringCoordinates;
  rowVersion?: string;
}

/**
 * Visual rendering surface modes supported by OpenLayers vector styling and legend swatches.
 */
export type MapSurface = 'satellite' | 'light' | 'dark';

/**
 * UI representation of a planting row item in table or map list.
 */
export interface RowItemModel {
  id: string;
  zoneId: string;
  rowName: string;
  coordinates: LineStringCoordinates;
  rowVersion?: string;
}

/**
 * Enriched hover summary displayed inside the map hover popover for plant positions.
 */
export interface PositionHoverSummary {
  readonly positionId: string;
  readonly positionCode: number;
  readonly hasPlant: boolean;
  readonly rowId: string;
  readonly rowName: string;
  readonly zoneName: string;
  readonly varietyName?: string;
  readonly lifecycleStatus?: string;
  readonly plantingDate?: string;
  readonly careAttentionCount: number;
  readonly unresolvedFindingCount: number;
}
