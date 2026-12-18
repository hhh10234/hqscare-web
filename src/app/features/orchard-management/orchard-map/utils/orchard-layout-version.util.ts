import { GeoJsonLineString as GeoJsonLineStringDto } from '@api/models/geo-json-line-string';
import { GeoJsonPolygon as GeoJsonPolygonDto } from '@api/models/geo-json-polygon';
import { PositionCoordinates as PositionCoordinatesDto } from '@api/models/position-coordinates';
import { VersionedPlantSnapshotResponse as VersionedPlantSnapshotDto } from '@api/models/versioned-plant-snapshot-response';
import { LineStringCoordinates, PolygonCoordinates, Position2D } from '../models/orchard-geo.model';

const MAX_VERSION_NAME_LENGTH = 150;
const MAX_VERSION_NOTES_LENGTH = 1000;

export interface LayoutVersionFormValidation {
  readonly isValid: boolean;
  readonly versionNameError: string | null;
  readonly notesError: string | null;
}

export interface VersionedPositionMarkerTheme {
  readonly fill: string;
  readonly stroke: string;
  readonly tagSeverity: 'success' | 'warn' | 'danger' | 'secondary' | 'info';
  readonly statusLabelKey: string;
}

function toValidPosition2D(lon: unknown, lat: unknown): Position2D | null {
  if (
    typeof lon !== 'number' ||
    typeof lat !== 'number' ||
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < -180 ||
    lon > 180 ||
    lat < -90 ||
    lat > 90
  ) {
    return null;
  }
  return [lon, lat];
}

function isPositionCoordinatesDto(val: unknown): val is PositionCoordinatesDto {
  return (
    typeof val === 'object' &&
    val !== null &&
    'longitude' in val &&
    'latitude' in val &&
    typeof val.longitude === 'number' &&
    typeof val.latitude === 'number'
  );
}

/**
 * Validates version name and optional notes before creating or updating an orchard layout version.
 *
 * @param {string} versionName - Raw version name input.
 * @param {string} notes - Raw optional notes input.
 * @returns {LayoutVersionFormValidation} Field-level validation keys and overall validity flag.
 */
export function validateLayoutVersionForm(
  versionName: string,
  notes: string,
): LayoutVersionFormValidation {
  const trimmedName = versionName.trim();
  const trimmedNotes = notes.trim();

  let versionNameError: string | null = null;
  if (trimmedName.length === 0) {
    versionNameError = 'Version name is required.';
  } else if (trimmedName.length > MAX_VERSION_NAME_LENGTH) {
    versionNameError = 'Version name must not exceed 150 characters.';
  }

  let notesError: string | null = null;
  if (trimmedNotes.length > MAX_VERSION_NOTES_LENGTH) {
    notesError = 'Notes must not exceed 1,000 characters.';
  }

  return {
    isValid: versionNameError === null && notesError === null,
    versionNameError,
    notesError,
  };
}

/**
 * Safely extracts valid WGS84 polygon rings from a versioned GeoJSON polygon payload.
 *
 * @param {GeoJsonPolygonDto | { type?: string; coordinates?: number[][][] } | null | undefined} polygon - Polygon DTO.
 * @returns {PolygonCoordinates} Valid linear rings (empty when missing or malformed).
 */
export function extractGeoJsonPolygonRings(
  polygon: GeoJsonPolygonDto | { type?: string; coordinates?: number[][][] } | null | undefined,
): PolygonCoordinates {
  if (!polygon || polygon.type !== 'Polygon' || !Array.isArray(polygon.coordinates)) {
    return [];
  }

  return polygon.coordinates.flatMap((ring): PolygonCoordinates => {
    if (!Array.isArray(ring)) {
      return [];
    }
    const pts = ring.flatMap((pt): Position2D[] => {
      if (!Array.isArray(pt) || pt.length < 2) {
        return [];
      }
      const valid = toValidPosition2D(pt[0], pt[1]);
      return valid ? [valid] : [];
    });
    return pts.length >= 4 ? [pts] : [];
  });
}

/**
 * Safely extracts valid WGS84 polyline coordinates from a versioned GeoJSON LineString payload.
 *
 * @param {GeoJsonLineStringDto | { type?: string; coordinates?: number[][] } | null | undefined} line - LineString DTO.
 * @returns {LineStringCoordinates} Valid coordinate pairs (empty when missing or malformed).
 */
export function extractGeoJsonLineCoordinates(
  line: GeoJsonLineStringDto | { type?: string; coordinates?: number[][] } | null | undefined,
): LineStringCoordinates {
  if (!line || line.type !== 'LineString' || !Array.isArray(line.coordinates)) {
    return [];
  }

  const pts = line.coordinates.flatMap((pt): Position2D[] => {
    if (!Array.isArray(pt) || pt.length < 2) {
      return [];
    }
    const valid = toValidPosition2D(pt[0], pt[1]);
    return valid ? [valid] : [];
  });

  return pts.length >= 2 ? pts : [];
}

/**
 * Safely extracts a `[longitude, latitude]` coordinate pair from either a `PositionCoordinatesDto`
 * or a GeoJSON `Point` object.
 *
 * @param {PositionCoordinatesDto | { type?: string; coordinates?: number[] } | null | undefined} point - Point payload.
 * @returns {Position2D | null} Valid `[lon, lat]` tuple or `null`.
 */
export function extractGeoJsonPointCoordinate(
  point: PositionCoordinatesDto | { type?: string; coordinates?: number[] } | null | undefined,
): Position2D | null {
  if (!point) {
    return null;
  }
  if (isPositionCoordinatesDto(point)) {
    return toValidPosition2D(point.longitude, point.latitude);
  }
  if (
    ('type' in point && point.type !== undefined && point.type !== 'Point') ||
    !Array.isArray(point.coordinates) ||
    point.coordinates.length < 2
  ) {
    return null;
  }
  return toValidPosition2D(point.coordinates[0], point.coordinates[1]);
}

const PLANT_THEME_BY_STATUS: Record<string, VersionedPositionMarkerTheme> = {
  Active: {
    fill: '#10b981',
    stroke: '#047857',
    tagSeverity: 'success',
    statusLabelKey: 'Active',
  },
  Removed: {
    fill: '#f59e0b',
    stroke: '#b45309',
    tagSeverity: 'warn',
    statusLabelKey: 'Removed',
  },
  Dead: {
    fill: '#ef4444',
    stroke: '#b91c1c',
    tagSeverity: 'danger',
    statusLabelKey: 'Dead',
  },
};

const SOURCE_LABEL_KEY_BY_TYPE: Record<string, string> = {
  Manual: 'Manual',
  AutoBeforeRelocate: 'Auto backup (before relocate)',
  CropSeasonClosed: 'Crop season closed',
};

/**
 * Returns true when an orchard layout version was automatically captured by the system
 * and therefore cannot be deleted manually.
 *
 * @param {string | null | undefined} sourceType - Backend `sourceType` wire string.
 * @returns {boolean} True for system-generated versions.
 */
export function isSystemLayoutVersion(sourceType: string | null | undefined): boolean {
  return Boolean(sourceType && sourceType !== 'Manual');
}

/**
 * Maps a backend `sourceType` string into its localized i18n label key.
 *
 * @param {string | null | undefined} sourceType - Backend `sourceType` wire string.
 * @returns {string} i18n translation key.
 */
export function resolveLayoutVersionSourceLabelKey(sourceType: string | null | undefined): string {
  if (!sourceType) {
    return 'System';
  }
  return SOURCE_LABEL_KEY_BY_TYPE[sourceType] ?? sourceType;
}

/**
 * Resolves map marker color styling and badge metadata for a versioned plant position snapshot.
 *
 * @param {VersionedPlantSnapshotDto | null | undefined} plant - Historical plant snapshot at capture time.
 * @param {number} [historicalPlantCount=0] - Number of ended historical plants recorded at this position.
 * @returns {VersionedPositionMarkerTheme} Marker palette, PrimeNG tag severity, and i18n label key.
 */
export function resolveVersionedPositionMarkerTheme(
  plant: VersionedPlantSnapshotDto | null | undefined,
  historicalPlantCount = 0,
): VersionedPositionMarkerTheme {
  if (!plant) {
    if (historicalPlantCount > 0) {
      return {
        fill: 'rgba(245, 158, 11, 0.18)',
        stroke: '#f59e0b',
        tagSeverity: 'warn',
        statusLabelKey: 'Empty (has history)',
      };
    }
    return {
      fill: 'rgba(14, 165, 233, 0.14)',
      stroke: '#0ea5e9',
      tagSeverity: 'secondary',
      statusLabelKey: 'Empty position',
    };
  }
  return (
    PLANT_THEME_BY_STATUS[plant.lifecycleStatus] ?? {
      fill: '#3b82f6',
      stroke: '#1d4ed8',
      tagSeverity: 'info',
      statusLabelKey: plant.lifecycleStatus || 'Occupied',
    }
  );
}
