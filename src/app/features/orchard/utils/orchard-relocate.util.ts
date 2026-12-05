import { LinearRing, PolygonCoordinates, Position2D } from '../models/orchard-geo.model';

const EARTH_RADIUS_METERS = 6371000;
const MIN_COS_LAT = 0.01;

/**
 * Validates whether longitude and latitude numbers lie within finite WGS84 bounds.
 *
 * @param {number | null | undefined} lon - Longitude in degrees `[-180, 180]`.
 * @param {number | null | undefined} lat - Latitude in degrees `[-90, 90]`.
 * @returns {boolean} True when both values are finite and within WGS84 limits.
 */
export function isValidRelocateTargetCenter(
  lon: number | null | undefined,
  lat: number | null | undefined,
): boolean {
  return (
    typeof lon === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/**
 * Computes the bounding-box center `[longitude, latitude]` of a polygon's exterior ring.
 *
 * @param {PolygonCoordinates} coordinates - WGS84 GeoJSON polygon coordinate rings.
 * @returns {Position2D | null} Envelope center `[lon, lat]` or null if empty/invalid.
 */
export function computePolygonCenterLonLat(coordinates: PolygonCoordinates): Position2D | null {
  const exterior = coordinates[0];
  if (!Array.isArray(exterior) || exterior.length === 0) {
    return null;
  }

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const pt of exterior) {
    if (!Array.isArray(pt) || pt.length < 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
      continue;
    }
    if (pt[0] < minLon) minLon = pt[0];
    if (pt[0] > maxLon) maxLon = pt[0];
    if (pt[1] < minLat) minLat = pt[1];
    if (pt[1] > maxLat) maxLat = pt[1];
  }

  if (
    !Number.isFinite(minLon) ||
    !Number.isFinite(maxLon) ||
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLat)
  ) {
    return null;
  }

  return [(minLon + maxLon) / 2, (minLat + maxLat) / 2];
}

/**
 * Computes the rigid local-tangent-plane shifted preview polygon from `fromCenter` to `toCenter`,
 * scaling longitude offsets by `cos(fromLat) / cos(toLat)` to preserve approximate East-West width.
 *
 * @param {PolygonCoordinates} coordinates - Source WGS84 GeoJSON polygon rings.
 * @param {Position2D} fromCenter - Source center `[lon, lat]`.
 * @param {Position2D} toCenter - Target center `[lon, lat]`.
 * @returns {PolygonCoordinates} Shifted preview polygon coordinate rings.
 */
export function translatePolygonToTargetCenter(
  coordinates: PolygonCoordinates,
  fromCenter: Position2D,
  toCenter: Position2D,
): PolygonCoordinates {
  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    return [];
  }

  const cosFrom = Math.max(MIN_COS_LAT, Math.cos((fromCenter[1] * Math.PI) / 180));
  const cosTo = Math.max(MIN_COS_LAT, Math.cos((toCenter[1] * Math.PI) / 180));
  const lonScale = cosFrom / cosTo;

  return coordinates.map((ring): LinearRing => {
    const shifted = ring.map((pt): Position2D => {
      const nextLon = toCenter[0] + (pt[0] - fromCenter[0]) * lonScale;
      const nextLat = toCenter[1] + (pt[1] - fromCenter[1]);
      return [nextLon, nextLat];
    });
    if (shifted.length >= 2) {
      const first = shifted[0];
      shifted[shifted.length - 1] = [first[0], first[1]];
    }
    return shifted;
  });
}

/**
 * Computes approximate great-circle Haversine distance in meters between two WGS84 points.
 *
 * @param {Position2D} fromCenter - Origin `[lon, lat]`.
 * @param {Position2D} toCenter - Destination `[lon, lat]`.
 * @returns {number} Distance in meters (0 when either coordinate is invalid).
 */
export function calculateApproximateShiftMeters(
  fromCenter: Position2D,
  toCenter: Position2D,
): number {
  if (
    !isValidRelocateTargetCenter(fromCenter[0], fromCenter[1]) ||
    !isValidRelocateTargetCenter(toCenter[0], toCenter[1])
  ) {
    return 0;
  }

  const toRad = Math.PI / 180;
  const dLat = (toCenter[1] - fromCenter[1]) * toRad;
  const dLon = (toCenter[0] - fromCenter[0]) * toRad;
  const lat1 = fromCenter[1] * toRad;
  const lat2 = toCenter[1] * toRad;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const a = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_METERS * c;
}
