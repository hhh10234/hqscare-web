import {
  GeometryValidationResult,
  LinearRing,
  LineStringCoordinates,
  PolygonCoordinates,
  Position2D,
} from '../models/orchard-geo.model';

const GEOMETRY_EPSILON = 1e-12;
const LOCAL_METRIC_COS_LAT_MIN = 0.01;
const MAX_UNTANGLE_PASSES = 500;

/**
 * Result of 2-Opt linear ring uncrossing containing the reordered closed ring,
 * the open-vertex permutation order, and whether any edge swap occurred.
 */
export interface UntangledLinearRingResult {
  readonly ring: LinearRing;
  readonly order: number[];
  readonly changed: boolean;
}

/**
 * Checks whether two 2D coordinate tuples match bit-exact.
 *
 * @param {Position2D} a - First coordinate tuple.
 * @param {Position2D} b - Second coordinate tuple.
 * @returns {boolean} True when both longitude and latitude match strictly.
 */
function arePositionsBitExactEqual(a: Position2D, b: Position2D): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

/**
 * Computes the 2D signed cross product (b - a) x (c - a) for three points.
 *
 * @param {Position2D} a - Origin vertex.
 * @param {Position2D} b - Second vertex defining vector (b - a).
 * @param {Position2D} c - Third vertex defining vector (c - a).
 * @returns {number} Signed cross product value.
 */
function orientation2D(a: Position2D, b: Position2D, c: Position2D): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/**
 * Checks whether point p lies on closed line segment [a, b] within numerical tolerance.
 *
 * @param {Position2D} p - Query point.
 * @param {Position2D} a - Segment start vertex.
 * @param {Position2D} b - Segment end vertex.
 * @returns {boolean} True if p is collinear with and bounded by segment [a, b].
 */
function isPointOnSegment2D(p: Position2D, a: Position2D, b: Position2D): boolean {
  return (
    Math.abs(orientation2D(a, b, p)) <= GEOMETRY_EPSILON &&
    p[0] >= Math.min(a[0], b[0]) - GEOMETRY_EPSILON &&
    p[0] <= Math.max(a[0], b[0]) + GEOMETRY_EPSILON &&
    p[1] >= Math.min(a[1], b[1]) - GEOMETRY_EPSILON &&
    p[1] <= Math.max(a[1], b[1]) + GEOMETRY_EPSILON
  );
}

/**
 * Determines whether two closed 2D line segments [p1, p2] and [p3, p4] intersect,
 * covering proper crossings, endpoint touches, and collinear overlaps.
 *
 * @param {Position2D} p1 - Start of first segment.
 * @param {Position2D} p2 - End of first segment.
 * @param {Position2D} p3 - Start of second segment.
 * @param {Position2D} p4 - End of second segment.
 * @returns {boolean} True if the segments intersect or touch.
 */
function doSegmentsIntersect2D(
  p1: Position2D,
  p2: Position2D,
  p3: Position2D,
  p4: Position2D,
): boolean {
  if (
    Math.max(p1[0], p2[0]) + GEOMETRY_EPSILON < Math.min(p3[0], p4[0]) ||
    Math.max(p3[0], p4[0]) + GEOMETRY_EPSILON < Math.min(p1[0], p2[0]) ||
    Math.max(p1[1], p2[1]) + GEOMETRY_EPSILON < Math.min(p3[1], p4[1]) ||
    Math.max(p3[1], p4[1]) + GEOMETRY_EPSILON < Math.min(p1[1], p2[1])
  ) {
    return false;
  }

  const o1 = orientation2D(p1, p2, p3);
  const o2 = orientation2D(p1, p2, p4);
  const o3 = orientation2D(p3, p4, p1);
  const o4 = orientation2D(p3, p4, p2);

  const straddlesFirst =
    (o1 > GEOMETRY_EPSILON && o2 < -GEOMETRY_EPSILON) ||
    (o1 < -GEOMETRY_EPSILON && o2 > GEOMETRY_EPSILON);
  const straddlesSecond =
    (o3 > GEOMETRY_EPSILON && o4 < -GEOMETRY_EPSILON) ||
    (o3 < -GEOMETRY_EPSILON && o4 > GEOMETRY_EPSILON);

  if (straddlesFirst && straddlesSecond) {
    return true;
  }

  if (Math.abs(o1) <= GEOMETRY_EPSILON && isPointOnSegment2D(p3, p1, p2)) {
    return true;
  }
  if (Math.abs(o2) <= GEOMETRY_EPSILON && isPointOnSegment2D(p4, p1, p2)) {
    return true;
  }
  if (Math.abs(o3) <= GEOMETRY_EPSILON && isPointOnSegment2D(p1, p3, p4)) {
    return true;
  }
  if (Math.abs(o4) <= GEOMETRY_EPSILON && isPointOnSegment2D(p2, p3, p4)) {
    return true;
  }

  return false;
}

/**
 * Computes planar Euclidean distance between two WGS84 positions scaled locally by cos(meanLat).
 *
 * @param {Position2D} p - First position.
 * @param {Position2D} q - Second position.
 * @param {number} cosLat - Clamped cosine of mean ring latitude in radians.
 * @returns {number} Local-metric planar distance.
 */
function localProjectedDistance(p: Position2D, q: Position2D, cosLat: number): number {
  return Math.hypot((q[0] - p[0]) * cosLat, q[1] - p[1]);
}

/**
 * Checks whether a closed linear ring contains any self-intersection, including
 * crossing edges, non-adjacent coincident vertices (figure-8), non-adjacent edge touches,
 * and collinear fold-backs. Consecutive adjacent duplicate pairs (such as [p0, p1, p1, p2, p3, p0])
 * are collapsed prior to edge inspection to preserve compatibility with valid adjacent coincident edits.
 *
 * @param {readonly Position2D[]} ring - Closed linear ring of 2D coordinates.
 * @returns {boolean} True if the linear ring self-intersects; false otherwise.
 */
export function hasLinearRingSelfIntersection(ring: readonly Position2D[]): boolean {
  if (!Array.isArray(ring) || ring.length < 4) {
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

  const rawOpen = ring.slice(0, ring.length - 1);
  const vertices: Position2D[] = [];
  for (const pos of rawOpen) {
    const prev = vertices[vertices.length - 1];
    if (!prev || !arePositionsBitExactEqual(prev, pos)) {
      vertices.push(pos);
    }
  }
  if (
    vertices.length > 1 &&
    arePositionsBitExactEqual(vertices[0], vertices[vertices.length - 1])
  ) {
    vertices.pop();
  }

  const m = vertices.length;
  if (m < 3) {
    return false;
  }

  // Detect collinear fold-backs (180-degree spikes) at each vertex
  for (let k = 0; k < m; k++) {
    const prev = vertices[(k - 1 + m) % m];
    const curr = vertices[k];
    const next = vertices[(k + 1) % m];
    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const cross = v1x * v2y - v1y * v2x;
    const dot = v1x * v2x + v1y * v2y;
    if (Math.abs(cross) <= GEOMETRY_EPSILON && dot > 0) {
      return true;
    }
  }

  // Check every non-adjacent edge pair for crossing, touching, or collinear overlap
  for (let i = 0; i < m; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % m];
    for (let j = i + 2; j < m; j++) {
      if (i === 0 && j === m - 1) {
        continue;
      }
      const c = vertices[j];
      const d = vertices[(j + 1) % m];
      if (doSegmentsIntersect2D(a, b, c, d)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Uncrosses self-intersecting edges in a closed linear ring using 2-Opt in a local
 * cos(meanLat) planar metric while preserving original [lng, lat] values bit-exact
 * and leaving valid non-intersecting concave rings (L/U shapes) unchanged.
 *
 * @param {readonly Position2D[]} ring - Candidate closed linear ring.
 * @returns {UntangledLinearRingResult} Untangled ring, open-vertex index order, and change flag.
 */
export function untangleLinearRingOrder(ring: readonly Position2D[]): UntangledLinearRingResult {
  if (!Array.isArray(ring)) {
    return { ring: [], order: [], changed: false };
  }

  const copiedRing: LinearRing = [];
  let allFinite2D = true;
  for (const pos of ring) {
    if (
      Array.isArray(pos) &&
      pos.length === 2 &&
      typeof pos[0] === 'number' &&
      typeof pos[1] === 'number' &&
      Number.isFinite(pos[0]) &&
      Number.isFinite(pos[1])
    ) {
      copiedRing.push([pos[0], pos[1]]);
    } else {
      allFinite2D = false;
      const lng = Array.isArray(pos) && typeof pos[0] === 'number' ? pos[0] : NaN;
      const lat = Array.isArray(pos) && typeof pos[1] === 'number' ? pos[1] : NaN;
      copiedRing.push([lng, lat]);
    }
  }

  const defaultOrder =
    ring.length >= 2 ? Array.from({ length: ring.length - 1 }, (_, idx) => idx) : [];

  if (
    !allFinite2D ||
    copiedRing.length < 5 ||
    !arePositionsBitExactEqual(copiedRing[0], copiedRing[copiedRing.length - 1])
  ) {
    return {
      ring: copiedRing,
      order: defaultOrder,
      changed: false,
    };
  }

  const n = copiedRing.length - 1;
  const openVertices: Position2D[] = copiedRing.slice(0, n).map((pos) => [pos[0], pos[1]]);

  let latSum = 0;
  for (const pos of openVertices) {
    latSum += pos[1];
  }
  const meanLatRad = ((latSum / n) * Math.PI) / 180;
  const cosLat = Math.max(LOCAL_METRIC_COS_LAT_MIN, Math.cos(meanLatRad));

  const order: number[] = Array.from({ length: n }, (_, idx) => idx);
  const maxPasses = Math.min(MAX_UNTANGLE_PASSES, n * n * 2);
  let changed = false;

  for (let pass = 0; pass < maxPasses; pass++) {
    let swappedInPass = false;
    for (let i = 0; i < n; i++) {
      const a = openVertices[order[i]];
      const b = openVertices[order[(i + 1) % n]];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) {
          continue;
        }
        const c = openVertices[order[j]];
        const d = openVertices[order[(j + 1) % n]];

        // Preserve non-adjacent shared vertices (figure-8) for validation rejection
        if (
          arePositionsBitExactEqual(a, c) ||
          arePositionsBitExactEqual(a, d) ||
          arePositionsBitExactEqual(b, c) ||
          arePositionsBitExactEqual(b, d)
        ) {
          continue;
        }

        if (!doSegmentsIntersect2D(a, b, c, d)) {
          continue;
        }

        const currentDist =
          localProjectedDistance(a, b, cosLat) + localProjectedDistance(c, d, cosLat);
        const swappedDist =
          localProjectedDistance(a, c, cosLat) + localProjectedDistance(b, d, cosLat);
        const delta = swappedDist - currentDist;

        if (delta < -GEOMETRY_EPSILON) {
          let left = i + 1;
          let right = j;
          while (left < right) {
            const tmp = order[left];
            order[left] = order[right];
            order[right] = tmp;
            left++;
            right--;
          }
          changed = true;
          swappedInPass = true;
          break;
        }
      }
    }
    if (!swappedInPass) {
      break;
    }
  }

  if (!changed) {
    return {
      ring: copiedRing,
      order: defaultOrder,
      changed: false,
    };
  }

  const untangledRing: LinearRing = order.map((idx) => [
    openVertices[idx][0],
    openVertices[idx][1],
  ]);
  if (untangledRing.length > 0) {
    untangledRing.push([untangledRing[0][0], untangledRing[0][1]]);
  }

  return {
    ring: untangledRing,
    order,
    changed: true,
  };
}

/**
 * Uncrosses self-intersecting edges in a closed linear ring using 2-Opt while preserving
 * vertex coordinates bit-exact. Convenience wrapper returning only the resulting ring.
 *
 * @param {readonly Position2D[]} ring - Candidate closed linear ring.
 * @returns {LinearRing} Untangled closed linear ring (or bit-exact copy if unchanged).
 */
export function untangleLinearRing(ring: readonly Position2D[]): LinearRing {
  return untangleLinearRingOrder(ring).ring;
}

/**
 * Validates a single linear ring of coordinates according to RFC 7946 specifications.
 * Checks for closure, vertex count, valid numerical coordinates within WGS84 bounds,
 * self-intersection, and detects extreme antimeridian or polar proximity.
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
  const validPositions: Position2D[] = [];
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

    validPositions.push([lng, lat]);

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

  if (errors.length === 0 && validPositions.length === ring.length) {
    if (hasLinearRingSelfIntersection(validPositions)) {
      errors.push(`${ringType} must not self-intersect.`);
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

  // If vertex count matches, compare each vertex to find the moved or reordered ones
  if (canonicalRing.length === updatedCandidate.length) {
    const merged: LinearRing = [];
    for (let i = 0; i < updatedCandidate.length; i++) {
      const orig = canonicalRing[i];
      const cand = updatedCandidate[i];
      if (orig && cand && orig[0] === cand[0] && orig[1] === cand[1]) {
        // Untouched at same index: preserve bit-exact reference/values
        merged.push([orig[0], orig[1]]);
      } else if (cand) {
        // Check if vertex was reordered (e.g. by 2-Opt uncrossing) to preserve untouched precision bit-exact
        const matchedOrig = canonicalRing.find(
          (entry) => entry[0] === cand[0] && entry[1] === cand[1],
        );
        if (matchedOrig) {
          merged.push([matchedOrig[0], matchedOrig[1]]);
        } else {
          // Moved: preserve edit without snapping
          merged.push([cand[0], cand[1]]);
        }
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
    } else if (
      isStructurallyValidLineString(coordinates) &&
      hasLineStringSelfIntersection(coordinates)
    ) {
      errors.push('Planting row line must not self-intersect or fold back on itself.');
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
 * Lightweight descriptor of an existing peer planting row used for non-overlap checks.
 */
export interface PeerPlantingRowLine {
  readonly id: string;
  readonly rowName?: string;
  readonly coordinates: LineStringCoordinates;
}

/**
 * Checks whether an open LineString contains collinear fold-backs onto the preceding segment
 * or non-adjacent self-intersections. Consecutive adjacent bit-exact duplicate vertices
 * (such as [A, A, B]) are collapsed prior to inspection while still catching reversals like [A, B, B, A].
 *
 * @param {readonly Position2D[]} coords - Open LineString coordinate sequence.
 * @returns {boolean} True when the LineString self-intersects or folds back on itself.
 */
export function hasLineStringSelfIntersection(coords: readonly Position2D[]): boolean {
  if (!Array.isArray(coords) || coords.length < 3) {
    return false;
  }

  const vertices: Position2D[] = [];
  for (const pos of coords) {
    const prev = vertices[vertices.length - 1];
    if (!prev || !arePositionsBitExactEqual(prev, pos)) {
      vertices.push(pos);
    }
  }
  if (vertices.length < 3) {
    return false;
  }

  for (let i = 0; i < vertices.length - 2; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    const c = vertices[i + 2];
    const v1x = a[0] - b[0];
    const v1y = a[1] - b[1];
    const v2x = c[0] - b[0];
    const v2y = c[1] - b[1];
    const cross = v1x * v2y - v1y * v2x;
    const dot = v1x * v2x + v1y * v2y;
    if (Math.abs(cross) <= GEOMETRY_EPSILON && dot > GEOMETRY_EPSILON) {
      return true;
    }
  }

  for (let i = 0; i < vertices.length - 1; i++) {
    const p1 = vertices[i];
    const p2 = vertices[i + 1];
    for (let j = i + 2; j < vertices.length - 1; j++) {
      if (doSegmentsIntersect2D(p1, p2, vertices[j], vertices[j + 1])) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Validates a planting row LineString against RFC 7946 bounds, self-intersection,
 * and crossings/overlaps against peer planting rows in the same zone.
 *
 * @param {unknown} coordinates - Candidate planting row coordinates.
 * @param {readonly PeerPlantingRowLine[]} [peerRows=[]] - Existing peer rows in the zone.
 * @param {string | null} [excludeRowId] - Active edited row ID excluded from peer comparisons.
 * @returns {GeometryValidationResult} Combined geometry validation report.
 */
export function validatePlantingRowGeometry(
  coordinates?: unknown,
  peerRows: readonly PeerPlantingRowLine[] = [],
  excludeRowId?: string | null,
): GeometryValidationResult {
  const base = validateLineStringCoordinates(Array.isArray(coordinates) ? coordinates : null);
  const errors = [...base.errors];
  const warnings = [...base.warnings];

  if (!isStructurallyValidLineString(coordinates) || peerRows.length === 0) {
    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  const draftExtent = calculateLineStringExtent(coordinates);
  if (!draftExtent) {
    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  for (const peer of peerRows) {
    if (excludeRowId && peer.id === excludeRowId) {
      continue;
    }
    if (!isStructurallyValidLineString(peer.coordinates)) {
      continue;
    }
    const peerExtent = calculateLineStringExtent(peer.coordinates);
    if (!peerExtent) {
      continue;
    }
    if (
      draftExtent[2] + GEOMETRY_EPSILON < peerExtent[0] ||
      peerExtent[2] + GEOMETRY_EPSILON < draftExtent[0] ||
      draftExtent[3] + GEOMETRY_EPSILON < peerExtent[1] ||
      peerExtent[3] + GEOMETRY_EPSILON < draftExtent[1]
    ) {
      continue;
    }

    let intersects = false;
    for (let i = 0; i < coordinates.length - 1 && !intersects; i++) {
      const a1 = coordinates[i];
      const a2 = coordinates[i + 1];
      if (arePositionsBitExactEqual(a1, a2)) {
        continue;
      }
      for (let j = 0; j < peer.coordinates.length - 1; j++) {
        const b1 = peer.coordinates[j];
        const b2 = peer.coordinates[j + 1];
        if (arePositionsBitExactEqual(b1, b2)) {
          continue;
        }
        if (doSegmentsIntersect2D(a1, a2, b1, b2)) {
          intersects = true;
          break;
        }
      }
    }

    if (intersects) {
      const peerName = typeof peer.rowName === 'string' ? peer.rowName.trim() : '';
      errors.push(
        peerName.length > 0
          ? `Planting row intersects or overlaps existing row "${peerName}".`
          : 'Planting row intersects or overlaps another row in this zone.',
      );
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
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
