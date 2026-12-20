import { LineStringCoordinates } from '../models/orchard-geo.model';

const EARTH_RADIUS_METERS = 6371008.8;
const COORD_PRECISION_SCALE = 1e7;

/**
 * Projection result of a WGS84 point onto a planting row polyline (`EPSG:4326`).
 */
export interface RowLineProjection {
  readonly snappedLonLat: readonly [number, number];
  readonly distanceAlongMeters: number;
  readonly totalLengthMeters: number;
  readonly offsetMeters: number;
}

/**
 * Converts decimal degrees into radians.
 *
 * @param {number} degrees - Angle in decimal degrees.
 * @returns {number} Angle in radians.
 */
function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Rounds a WGS84 degree component to 7 decimal places (~1 cm ground resolution).
 *
 * @param {number} value - Degree value to round.
 * @returns {number} Rounded coordinate value.
 */
function roundCoord7(value: number): number {
  return Math.round(value * COORD_PRECISION_SCALE) / COORD_PRECISION_SCALE;
}

/**
 * Validates whether a coordinate array starts with finite WGS84 `[longitude, latitude]`.
 *
 * @param {readonly number[]} point - Candidate `[longitude, latitude]` pair.
 * @returns {boolean} True when both coordinates are finite WGS84 degrees within Earth bounds.
 */
function isValidLonLat(point: readonly number[]): point is readonly [number, number] {
  return (
    Array.isArray(point) &&
    point.length >= 2 &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    point[0] >= -180 &&
    point[0] <= 180 &&
    point[1] >= -90 &&
    point[1] <= 90
  );
}

/**
 * Computes geodesic Haversine surface distance in meters between two WGS84 points.
 *
 * @param {readonly [number, number]} a - Start `[longitude, latitude]` tuple.
 * @param {readonly [number, number]} b - End `[longitude, latitude]` tuple.
 * @returns {number} Great-circle distance in meters.
 */
function haversineMeters(a: readonly [number, number], b: readonly [number, number]): number {
  const lat1 = toRadians(a[1]);
  const lat2 = toRadians(b[1]);
  const dLat = lat2 - lat1;
  const dLon = toRadians(b[0] - a[0]);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLon = Math.sin(dLon / 2);
  const h = sinHalfLat * sinHalfLat + Math.cos(lat1) * Math.cos(lat2) * sinHalfLon * sinHalfLon;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(Math.max(0, h))));
}

/**
 * Validates a planting row polyline and computes segment lengths in meters.
 *
 * @param {LineStringCoordinates} rowCoords - Polyline vertices `[longitude, latitude][]`.
 * @returns {{ vertices: readonly [number, number][]; segmentLengths: number[]; totalLengthMeters: number } | null}
 * Normalized polyline data or `null` when fewer than 2 valid vertices exist.
 */
function buildValidatedPolyline(rowCoords: LineStringCoordinates): {
  vertices: readonly (readonly [number, number])[];
  segmentLengths: number[];
  totalLengthMeters: number;
} | null {
  if (!Array.isArray(rowCoords) || rowCoords.length < 2) {
    return null;
  }

  const vertices: (readonly [number, number])[] = [];
  for (const vertex of rowCoords) {
    if (!isValidLonLat(vertex)) {
      return null;
    }
    vertices.push([vertex[0], vertex[1]]);
  }

  const segmentLengths: number[] = [];
  let totalLengthMeters = 0;
  for (let i = 0; i < vertices.length - 1; i++) {
    const segLen = haversineMeters(vertices[i], vertices[i + 1]);
    segmentLengths.push(segLen);
    totalLengthMeters += segLen;
  }

  return { vertices, segmentLengths, totalLengthMeters };
}

/**
 * Projects an arbitrary WGS84 coordinate onto the closest point of a planting row polyline
 * using local cosine-latitude scaled equirectangular projection and geodesic Haversine distances.
 *
 * @param {LineStringCoordinates} rowCoords - Planting row LineString coordinates in `EPSG:4326`.
 * @param {readonly [number, number]} pointLonLat - Target `[longitude, latitude]` tuple.
 * @returns {RowLineProjection | null} Closest point projection metadata or `null` on invalid inputs.
 */
export function projectLonLatOntoRowLine(
  rowCoords: LineStringCoordinates,
  pointLonLat: readonly [number, number],
): RowLineProjection | null {
  if (!isValidLonLat(pointLonLat)) {
    return null;
  }
  const polyline = buildValidatedPolyline(rowCoords);
  if (!polyline) {
    return null;
  }

  const { vertices, segmentLengths, totalLengthMeters } = polyline;
  const radPerDeg = Math.PI / 180;

  let bestOffset = Number.POSITIVE_INFINITY;
  let bestCandidate: readonly [number, number] = vertices[0];
  let bestDistanceAlong = 0;
  let cumulativeStart = 0;

  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    const segLen = segmentLengths[i];

    const latRefRad = toRadians((a[1] + b[1]) * 0.5);
    const cosLat = Math.cos(latRefRad);
    const abX = (b[0] - a[0]) * cosLat * radPerDeg * EARTH_RADIUS_METERS;
    const abY = (b[1] - a[1]) * radPerDeg * EARTH_RADIUS_METERS;
    const apX = (pointLonLat[0] - a[0]) * cosLat * radPerDeg * EARTH_RADIUS_METERS;
    const apY = (pointLonLat[1] - a[1]) * radPerDeg * EARTH_RADIUS_METERS;
    const abLenSq = abX * abX + abY * abY;

    const rawT = abLenSq > 0 ? (apX * abX + apY * abY) / abLenSq : 0;
    const t = Math.max(0, Math.min(1, rawT));
    const candidate: readonly [number, number] = [
      a[0] + t * (b[0] - a[0]),
      a[1] + t * (b[1] - a[1]),
    ];
    const offset = haversineMeters(pointLonLat, candidate);

    if (offset < bestOffset) {
      bestOffset = offset;
      bestCandidate = candidate;
      bestDistanceAlong = cumulativeStart + t * segLen;
    }

    cumulativeStart += segLen;
  }

  return {
    snappedLonLat: [roundCoord7(bestCandidate[0]), roundCoord7(bestCandidate[1])],
    distanceAlongMeters: bestDistanceAlong,
    totalLengthMeters,
    offsetMeters: bestOffset,
  };
}

/**
 * Interpolates a WGS84 coordinate at a target distance in meters along a planting row polyline.
 * Clamps distances cleanly to `[0, totalLengthMeters]`.
 *
 * @param {LineStringCoordinates} rowCoords - Planting row LineString coordinates in `EPSG:4326`.
 * @param {number} distanceMeters - Target distance from the start of the row in meters.
 * @returns {readonly [number, number] | null} Interpolated `[longitude, latitude]` rounded to 7 decimals or `null`.
 */
export function interpolateLonLatAlongRowLine(
  rowCoords: LineStringCoordinates,
  distanceMeters: number,
): readonly [number, number] | null {
  if (typeof distanceMeters !== 'number' || !Number.isFinite(distanceMeters)) {
    return null;
  }
  const polyline = buildValidatedPolyline(rowCoords);
  if (!polyline) {
    return null;
  }

  const { vertices, segmentLengths, totalLengthMeters } = polyline;
  if (totalLengthMeters === 0 || distanceMeters <= 0) {
    return [roundCoord7(vertices[0][0]), roundCoord7(vertices[0][1])];
  }
  if (distanceMeters >= totalLengthMeters) {
    const last = vertices[vertices.length - 1];
    return [roundCoord7(last[0]), roundCoord7(last[1])];
  }

  let accumulated = 0;
  for (let i = 0; i < segmentLengths.length; i++) {
    const segLen = segmentLengths[i];
    if (accumulated + segLen >= distanceMeters) {
      const t = segLen > 0 ? (distanceMeters - accumulated) / segLen : 0;
      const a = vertices[i];
      const b = vertices[i + 1];
      return [roundCoord7(a[0] + t * (b[0] - a[0])), roundCoord7(a[1] + t * (b[1] - a[1]))];
    }
    accumulated += segLen;
  }

  const last = vertices[vertices.length - 1];
  return [roundCoord7(last[0]), roundCoord7(last[1])];
}
