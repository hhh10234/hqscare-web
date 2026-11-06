import {
  GeometryValidationResult,
  LinearRing,
  LineStringCoordinates,
  PolygonCoordinates,
  Position2D,
} from '../models/orchard-geo.model';

/**
 * Validates a single linear ring of coordinates according to RFC 7946 specifications.
 * Checks for closure, vertex count, valid numerical coordinates within WGS84 bounds,
 * and detects extreme antimeridian or polar proximity.
 *
 * @param ring - Sequence of [longitude, latitude] positions representing a closed ring.
 * @param isHole - Whether the ring is an interior exclusion hole ring.
 * @returns {GeometryValidationResult} Validation result report containing validity flag, errors, and warnings.
 */
export function validateLinearRing(
  ring: readonly unknown[],
  isHole = false,
): GeometryValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ringType = isHole ? 'Hole ring' : 'Exterior ring';

  if (!Array.isArray(ring) || ring.length === 0) {
    return {
      isValid: false,
      errors: [`${ringType} must not be empty.`],
      warnings: [],
    };
  }

  if (ring.length < 4) {
    errors.push(
      `${ringType} must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).`,
    );
  }

  // Verify all positions are valid numerical pairs within WGS84 ranges
  for (let i = 0; i < ring.length; i++) {
    const pos = ring[i];
    if (!Array.isArray(pos) || pos.length !== 2) {
      errors.push(`${ringType} position at index ${i} must be a 2D coordinate pair [lng, lat].`);
      continue;
    }

    const [lng, lat] = pos;

    if (
      typeof lng !== 'number' ||
      typeof lat !== 'number' ||
      !Number.isFinite(lng) ||
      !Number.isFinite(lat)
    ) {
      errors.push(`${ringType} position at index ${i} contains non-finite numerical coordinates.`);
      continue;
    }

    if (lng < -180 || lng > 180) {
      errors.push(
        `${ringType} position at index ${i} longitude ${lng} is outside valid WGS84 range [-180, 180].`,
      );
    }

    if (lat < -90 || lat > 90) {
      errors.push(
        `${ringType} position at index ${i} latitude ${lat} is outside valid WGS84 range [-90, 90].`,
      );
    }

    // Warnings for extreme polar or antimeridian proximity
    if (Math.abs(lng) > 179.9) {
      warnings.push(
        `${ringType} position at index ${i} is in close proximity to the 180° antimeridian (${lng}°).`,
      );
    }

    if (Math.abs(lat) > 85.0) {
      warnings.push(
        `${ringType} position at index ${i} is in high polar latitude (${lat}°), which may distort Web Mercator display.`,
      );
    }
  }

  // Check closure: first position equals last position
  if (ring.length >= 2) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (
      !Array.isArray(first) ||
      !Array.isArray(last) ||
      first.length !== 2 ||
      last.length !== 2 ||
      first[0] !== last[0] ||
      first[1] !== last[1]
    ) {
      errors.push(`${ringType} must be closed: the first and last positions must be identical.`);
    }
  }

  // Count distinct vertices (excluding closing position)
  if (ring.length >= 4) {
    const distinctVertices = new Set<string>();
    const countToCheck = ring.length - 1; // omit duplicate closing vertex
    for (let i = 0; i < countToCheck; i++) {
      const p = ring[i];
      if (
        Array.isArray(p) &&
        p.length === 2 &&
        typeof p[0] === 'number' &&
        typeof p[1] === 'number' &&
        Number.isFinite(p[0]) &&
        Number.isFinite(p[1])
      ) {
        distinctVertices.add(`${p[0]},${p[1]}`);
      }
    }

    if (distinctVertices.size < 3) {
      errors.push(`${ringType} must contain at least 3 distinct vertices before closing.`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validates full GeoJSON Polygon coordinates structure including exterior ring and all interior hole rings.
 *
 * @param coordinates - Array of LinearRings where index 0 is exterior and indices 1..n are holes.
 * @returns {GeometryValidationResult} Validation result report.
 */
export function validatePolygonCoordinates(
  coordinates: PolygonCoordinates,
): GeometryValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    return {
      isValid: false,
      errors: ['Polygon coordinates must contain at least one exterior linear ring.'],
      warnings: [],
    };
  }

  // Validate exterior ring
  const exteriorResult = validateLinearRing(coordinates[0], false);
  errors.push(...exteriorResult.errors);
  warnings.push(...exteriorResult.warnings);

  // Validate each interior exclusion hole ring
  for (let h = 1; h < coordinates.length; h++) {
    const holeResult = validateLinearRing(coordinates[h], true);
    for (const err of holeResult.errors) {
      errors.push(`Hole #${h}: ${err}`);
    }
    for (const warn of holeResult.warnings) {
      warnings.push(`Hole #${h}: ${warn}`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

function isPolygonCoordinates(val: unknown): val is PolygonCoordinates {
  return Array.isArray(val);
}

/**
 * Creates an exact deep clone of PolygonCoordinates, preserving floating-point precision bit-exact.
 * Preserves all elements verbatim without silently filtering invalid data, ensuring validator checks are not bypassed.
 *
 * @param coordinates - Polygon coordinates or nested coordinate array to clone.
 * @returns {PolygonCoordinates} New detached deep copy.
 */
export function deepCloneCoordinates(
  coordinates?:
    | PolygonCoordinates
    | readonly (readonly (readonly unknown[])[])[]
    | number[][][]
    | unknown
    | null,
): PolygonCoordinates {
  if (!Array.isArray(coordinates)) {
    return [];
  }
  try {
    const cloned = structuredClone(coordinates);
    if (isPolygonCoordinates(cloned)) {
      return cloned;
    }
  } catch {
    return [];
  }
  return [];
}

/**
 * Selectively updates a single vertex or modified vertices in a canonical LinearRing,
 * preserving all untouched vertices bit-exact from the canonical source.
 * When candidate coordinates are intentionally modified by any amount, the edit is preserved verbatim without lossy snapping.
 *
 * @param canonicalRing - The original canonical WGS84 linear ring.
 * @param updatedCandidate - Newly computed candidate coordinates from map interaction.
 * @returns {LinearRing} New ring with untouched canonical coordinates preserved bit-exact.
 */
export function mergePreservedRing(
  canonicalRing: LinearRing,
  updatedCandidate: LinearRing,
): LinearRing {
  if (updatedCandidate.length < 4) {
    return updatedCandidate;
  }

  // If vertex count matches, compare each vertex to find the moved one
  if (canonicalRing.length === updatedCandidate.length) {
    const merged: LinearRing = [];
    for (let i = 0; i < updatedCandidate.length; i++) {
      const orig = canonicalRing[i];
      const cand = updatedCandidate[i];
      if (orig && cand && orig[0] === cand[0] && orig[1] === cand[1]) {
        // Untouched: preserve bit-exact reference/values
        merged.push([orig[0], orig[1]]);
      } else if (cand) {
        // Moved: preserve edit without snapping
        merged.push([cand[0], cand[1]]);
      }
    }
    // Ensure closure bit-exact: last matches first
    if (merged.length > 1) {
      merged[merged.length - 1] = [merged[0][0], merged[0][1]];
    }
    return merged;
  }

  // If vertices were added/removed
  const merged: LinearRing = [];
  for (const cand of updatedCandidate) {
    const matchedOrig = canonicalRing.find((orig) => orig[0] === cand[0] && orig[1] === cand[1]);
    if (matchedOrig) {
      merged.push([matchedOrig[0], matchedOrig[1]]);
    } else {
      merged.push([cand[0], cand[1]]);
    }
  }
  if (merged.length > 1) {
    merged[merged.length - 1] = [merged[0][0], merged[0][1]];
  }
  return merged;
}

/**
 * Merges updated polygon rings with canonical WGS84 polygon coordinates,
 * preserving untouched rings and untouched vertices bit-exact.
 *
 * @param canonical - The original canonical WGS84 polygon coordinates.
 * @param updated - The updated polygon candidate coordinates.
 * @returns {PolygonCoordinates} Merged coordinates with bit-exact preservation of untouched coordinates.
 */
export function mergePreservedCoordinates(
  canonical: PolygonCoordinates,
  updated: PolygonCoordinates,
): PolygonCoordinates {
  if (!Array.isArray(updated) || updated.length === 0) {
    return [];
  }
  const result: PolygonCoordinates = [];
  for (let r = 0; r < updated.length; r++) {
    const canonicalRing = canonical[r];
    const updatedRing = updated[r];
    if (canonicalRing && canonicalRing.length >= 4) {
      result.push(mergePreservedRing(canonicalRing, updatedRing));
    } else {
      result.push(updatedRing);
    }
  }
  return result;
}

/**
 * Compares two PolygonCoordinates sets for bit-exact coordinate equality.
 * Ensures tiny intentional user modifications are not treated as no-ops.
 *
 * @param a - First coordinate structure.
 * @param b - Second coordinate structure.
 * @returns {boolean} True if structures are dimensionally and bit-exact equivalent.
 */
export function areCoordinatesEqual(
  a: PolygonCoordinates | null | undefined,
  b: PolygonCoordinates | null | undefined,
): boolean {
  if (!a && !b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  if (a.length !== b.length) {
    return false;
  }

  for (let r = 0; r < a.length; r++) {
    const ringA = a[r];
    const ringB = b[r];
    if (!ringA || !ringB || ringA.length !== ringB.length) {
      return false;
    }

    for (let p = 0; p < ringA.length; p++) {
      const posA = ringA[p];
      const posB = ringB[p];
      if (!posA || !posB || posA[0] !== posB[0] || posA[1] !== posB[1]) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Detects if any coordinates in a polygon exceed safe Web Mercator projection bounds (|lat| > 85.05112878).
 *
 * @param coordinates - Polygon coordinates to inspect.
 * @returns {boolean} True if coordinates contain extreme polar latitudes outside EPSG:3857.
 */
export function hasExtremeWebMercatorCoordinates(coordinates: PolygonCoordinates): boolean {
  if (!Array.isArray(coordinates)) {
    return false;
  }
  for (const ring of coordinates) {
    if (Array.isArray(ring)) {
      for (const pos of ring) {
        if (Array.isArray(pos) && typeof pos[1] === 'number') {
          if (Math.abs(pos[1]) > 85.05112878 || Math.abs(pos[0]) > 180) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

/**
 * Structural guard checking if raw coordinates form a valid 2D polygon structure
 * before invoking OpenLayers projections, geometry constructors, extents, or centroid consumers.
 * Rejects non-arrays, null/undefined positions, 3D tuples, and non-finite values.
 *
 * @param coordinates - Unknown input coordinate structure.
 * @returns {boolean} True if coordinates are strictly a valid 2D polygon array structure.
 */
export function isStructurallyValidPolygon(
  coordinates: unknown,
): coordinates is PolygonCoordinates {
  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    return false;
  }
  for (const ring of coordinates) {
    if (!Array.isArray(ring) || ring.length === 0) {
      return false;
    }
    for (const pos of ring) {
      if (
        !Array.isArray(pos) ||
        pos.length !== 2 ||
        typeof pos[0] !== 'number' ||
        typeof pos[1] !== 'number' ||
        !Number.isFinite(pos[0]) ||
        !Number.isFinite(pos[1])
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Calculates the bounding box extent [minLng, minLat, maxLng, maxLat] of polygon coordinates in WGS84.
 *
 * @param coordinates - Polygon coordinates.
 * @returns {[number, number, number, number] | null} Extent tuple or null if empty or invalid.
 */
export function calculatePolygonExtent(
  coordinates: PolygonCoordinates,
): [number, number, number, number] | null {
  if (!isStructurallyValidPolygon(coordinates)) {
    return null;
  }

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  const exterior = coordinates[0];
  for (const [lng, lat] of exterior) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  if (!Number.isFinite(minLng)) {
    return null;
  }

  return [minLng, minLat, maxLng, maxLat];
}

/**
 * Computes the approximate centroid center [lng, lat] of a linear ring.
 *
 * @param ring - Closed linear ring of coordinates.
 * @returns {Position2D} Approximate center coordinate.
 */
export function calculateRingCentroid(ring: LinearRing): Position2D {
  if (!Array.isArray(ring) || ring.length === 0) {
    return [0, 0];
  }

  let sumLng = 0;
  let sumLat = 0;
  let validCount = 0;
  const count = ring.length > 1 ? ring.length - 1 : ring.length;

  for (let i = 0; i < count; i++) {
    const pos = ring[i];
    if (
      Array.isArray(pos) &&
      typeof pos[0] === 'number' &&
      typeof pos[1] === 'number' &&
      Number.isFinite(pos[0]) &&
      Number.isFinite(pos[1])
    ) {
      sumLng += pos[0];
      sumLat += pos[1];
      validCount++;
    }
  }

  return validCount > 0 ? [sumLng / validCount, sumLat / validCount] : [0, 0];
}

/**
 * Validates a GeoJSON LineString coordinates structure according to RFC 7946 specifications.
 * LineStrings represent open polylines and must contain at least 2 distinct valid WGS84 positions.
 *
 * @param coordinates - Sequence of [longitude, latitude] positions.
 * @returns {GeometryValidationResult} Validation result report containing validity flag, errors, and warnings.
 */
export function validateLineStringCoordinates(
  coordinates?: readonly unknown[] | null,
): GeometryValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    return {
      isValid: false,
      errors: ['LineString must contain at least 2 positions.'],
      warnings: [],
    };
  }

  if (coordinates.length < 2) {
    errors.push('LineString must contain at least 2 positions.');
  }

  for (let i = 0; i < coordinates.length; i++) {
    const pos = coordinates[i];
    if (!Array.isArray(pos) || pos.length !== 2) {
      errors.push(`LineString position at index ${i} must be a 2D coordinate pair [lng, lat].`);
      continue;
    }

    const [lng, lat] = pos;

    if (
      typeof lng !== 'number' ||
      typeof lat !== 'number' ||
      !Number.isFinite(lng) ||
      !Number.isFinite(lat)
    ) {
      errors.push(`LineString position at index ${i} contains non-finite numerical coordinates.`);
      continue;
    }

    if (lng < -180 || lng > 180) {
      errors.push(
        `LineString position at index ${i} longitude ${lng} is outside valid WGS84 range [-180, 180].`,
      );
    }

    if (lat < -90 || lat > 90) {
      errors.push(
        `LineString position at index ${i} latitude ${lat} is outside valid WGS84 range [-90, 90].`,
      );
    }

    if (Math.abs(lng) > 179.9) {
      warnings.push(
        `LineString position at index ${i} is in close proximity to the 180° antimeridian (${lng}°).`,
      );
    }

    if (Math.abs(lat) > 85.0) {
      warnings.push(
        `LineString position at index ${i} is in high polar latitude (${lat}°), which may distort Web Mercator display.`,
      );
    }
  }

  if (errors.length === 0 && coordinates.length >= 2) {
    const first = coordinates[0];
    const hasDistinct =
      Array.isArray(first) &&
      coordinates.some(
        (pos, idx) => idx > 0 && Array.isArray(pos) && (pos[0] !== first[0] || pos[1] !== first[1]),
      );
    if (!hasDistinct) {
      errors.push('LineString must contain at least 2 distinct positions.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Structural guard checking if raw coordinates form a valid 2D LineString structure
 * before passing to OpenLayers geometry constructors or extent calculations.
 *
 * @param coordinates - Unknown input coordinate structure.
 * @returns {boolean} True if coordinates strictly form a 2D LineString array structure with >= 2 distinct points.
 */
export function isStructurallyValidLineString(
  coordinates: unknown,
): coordinates is LineStringCoordinates {
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return false;
  }
  for (const pos of coordinates) {
    if (
      !Array.isArray(pos) ||
      pos.length !== 2 ||
      typeof pos[0] !== 'number' ||
      typeof pos[1] !== 'number' ||
      !Number.isFinite(pos[0]) ||
      !Number.isFinite(pos[1])
    ) {
      return false;
    }
  }
  const [firstLng, firstLat] = coordinates[0];
  return coordinates.some((pos, idx) => idx > 0 && (pos[0] !== firstLng || pos[1] !== firstLat));
}

function isLineStringCoordinates(val: unknown): val is LineStringCoordinates {
  return Array.isArray(val);
}

/**
 * Calculates the bounding box extent [minLng, minLat, maxLng, maxLat] of a LineString in WGS84.
 *
 * @param coordinates - LineString coordinates.
 * @returns {[number, number, number, number] | null} Extent tuple or null if empty or invalid.
 */
export function calculateLineStringExtent(
  coordinates?: LineStringCoordinates | null,
): [number, number, number, number] | null {
  if (!isStructurallyValidLineString(coordinates)) {
    return null;
  }

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  for (const [lng, lat] of coordinates) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  if (!Number.isFinite(minLng)) {
    return null;
  }

  return [minLng, minLat, maxLng, maxLat];
}

/**
 * Creates an exact deep clone of LineStringCoordinates, preserving floating-point precision bit-exact.
 *
 * @param coordinates - LineString coordinates to clone.
 * @returns {LineStringCoordinates} New detached deep copy.
 */
export function deepCloneLineString(
  coordinates?: LineStringCoordinates | readonly (readonly unknown[])[] | unknown | null,
): LineStringCoordinates {
  if (!Array.isArray(coordinates)) {
    return [];
  }
  try {
    const cloned = structuredClone(coordinates);
    if (isLineStringCoordinates(cloned)) {
      return cloned;
    }
  } catch {
    return [];
  }
  return [];
}

/**
 * Compares two LineStringCoordinates sets for bit-exact coordinate equality.
 *
 * @param a - First coordinate sequence.
 * @param b - Second coordinate sequence.
 * @returns {boolean} True if structures are length and bit-exact coordinate equivalent.
 */
export function areLineStringsEqual(
  a: LineStringCoordinates | null | undefined,
  b: LineStringCoordinates | null | undefined,
): boolean {
  if (!a && !b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const posA = a[i];
    const posB = b[i];
    if (!posA || !posB || posA[0] !== posB[0] || posA[1] !== posB[1]) {
      return false;
    }
  }
  return true;
}

/**
 * Calculates the total length of a LineString in meters using the Haversine formula on WGS84 coordinates.
 *
 * @param coordinates - LineString coordinates.
 * @returns {number} Length in meters.
 */
export function calculateLineStringLengthMeters(
  coordinates?: LineStringCoordinates | null,
): number {
  if (!isStructurallyValidLineString(coordinates) || coordinates.length < 2) {
    return 0;
  }

  let totalMeters = 0;
  const R = 6371008.8;

  for (let i = 0; i < coordinates.length - 1; i++) {
    const p1 = coordinates[i];
    const p2 = coordinates[i + 1];
    const lat1 = (p1[1] * Math.PI) / 180;
    const lat2 = (p2[1] * Math.PI) / 180;
    const dLat = ((p2[1] - p1[1]) * Math.PI) / 180;
    const dLon = ((p2[0] - p1[0]) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    totalMeters += R * c;
  }

  return totalMeters;
}
