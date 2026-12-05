import { fromLonLat } from 'ol/proj';
import {
  ZoneMapPickerItem,
  ZoneMapPickerOption,
  ZoneMapPolygonGeometry,
  ZoneMapSnapshotZone,
} from '../models/zone-map-picker.model';

/**
 * Projects a WGS84 (`SRID 4326`) `ZoneMapPolygonGeometry` into closed OpenLayers Web Mercator (`EPSG:3857`) rings.
 * Returns `null` when the payload lacks a valid exterior ring with at least 4 coordinates.
 *
 * @param dto - Optional GeoJSON polygon geometry from `ZoneMapSnapshot.boundary` or zone polygon.
 * @returns {number[][][] | null} Closed Web Mercator ring coordinate arrays or null when invalid.
 */
export function toWebMercatorPolygonRings(
  dto: ZoneMapPolygonGeometry | null | undefined,
): number[][][] | null {
  if (!dto || !Array.isArray(dto.coordinates) || dto.coordinates.length === 0) {
    return null;
  }

  const projectedRings: number[][][] = [];
  for (const ring of dto.coordinates) {
    if (!Array.isArray(ring) || ring.length === 0) {
      continue;
    }

    const projectedRing: number[][] = [];
    for (const point of ring) {
      if (!Array.isArray(point) || point.length < 2) {
        continue;
      }
      const lon = Number(point[0]);
      const lat = Number(point[1]);
      if (
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        Math.abs(lon) > 180 ||
        Math.abs(lat) > 85
      ) {
        continue;
      }
      const projected = fromLonLat([lon, lat]);
      if (
        Array.isArray(projected) &&
        projected.length >= 2 &&
        Number.isFinite(projected[0]) &&
        Number.isFinite(projected[1])
      ) {
        projectedRing.push([projected[0], projected[1]]);
      }
    }

    if (projectedRing.length < 3) {
      if (projectedRings.length === 0) {
        return null;
      }
      continue;
    }

    const first = projectedRing[0];
    const last = projectedRing[projectedRing.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      projectedRing.push([first[0], first[1]]);
    }

    if (projectedRing.length < 4) {
      if (projectedRings.length === 0) {
        return null;
      }
      continue;
    }

    projectedRings.push(projectedRing);
  }

  return projectedRings.length > 0 ? projectedRings : null;
}

/**
 * Merges caller `ZoneMapPickerOption` items (preserving order and filtering) with map polygon
 * metadata from `ZoneMapSnapshotZone[]`. Falls back to `mapZones` when `options` is empty.
 *
 * @param options - Authoritative zone lookup options provided by the parent form/filter.
 * @param mapZones - Orchard map zone geometries loaded from the backend snapshot.
 * @returns {ZoneMapPickerItem[]} Combined list ready for OpenLayers map rendering and chip selection.
 */
export function buildZoneMapPickerItems(
  options: readonly ZoneMapPickerOption[],
  mapZones: readonly ZoneMapSnapshotZone[],
): ZoneMapPickerItem[] {
  const byId = new globalThis.Map<string, ZoneMapSnapshotZone>();
  for (const mz of mapZones) {
    if (typeof mz.id === 'string' && mz.id.trim().length > 0) {
      byId.set(mz.id, mz);
    }
  }

  if (options.length > 0) {
    return options.map((opt) => {
      const mz = byId.get(opt.id);
      const polygon = mz?.polygon ?? null;
      return {
        id: opt.id,
        name: opt.name,
        label: opt.label || mz?.zoneName?.trim() || opt.name || '—',
        polygon,
        hasValidPolygon: toWebMercatorPolygonRings(polygon) !== null,
        careAttentionCount: mz?.careAttentionCount ?? 0,
        unresolvedFindingCount: mz?.unresolvedFindingCount ?? 0,
      };
    });
  }

  const fallback: ZoneMapPickerItem[] = [];
  for (const mz of mapZones) {
    if (typeof mz.id !== 'string' || mz.id.trim().length === 0) {
      continue;
    }
    const name = mz.zoneName?.trim() ?? '';
    fallback.push({
      id: mz.id,
      name,
      label: name || '—',
      polygon: mz.polygon ?? null,
      hasValidPolygon: toWebMercatorPolygonRings(mz.polygon) !== null,
      careAttentionCount: mz.careAttentionCount ?? 0,
      unresolvedFindingCount: mz.unresolvedFindingCount ?? 0,
    });
  }
  return fallback;
}

/**
 * Computes a padded Web Mercator `[minX, minY, maxX, maxY]` bounding box enclosing the orchard
 * boundary (when valid) and all valid zone polygons.
 *
 * @param boundaryRings - Projected orchard boundary rings or null.
 * @param items - Zone items whose polygons should also be enclosed.
 * @returns {[number, number, number, number] | null} Non-degenerate extent or null when empty.
 */
export function computeCombinedWebMercatorExtent(
  boundaryRings: number[][][] | null,
  items: readonly ZoneMapPickerItem[],
): [number, number, number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includeRings = (rings: number[][][] | null): void => {
    if (!rings) {
      return;
    }
    for (const ring of rings) {
      for (const coord of ring) {
        const x = coord[0];
        const y = coord[1];
        if (Number.isFinite(x) && Number.isFinite(y)) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
  };

  includeRings(boundaryRings);
  for (const item of items) {
    includeRings(toWebMercatorPolygonRings(item.polygon));
  }

  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(maxY)
  ) {
    return null;
  }

  if (minX === maxX) {
    minX -= 50;
    maxX += 50;
  }
  if (minY === maxY) {
    minY -= 50;
    maxY += 50;
  }

  return [minX, minY, maxX, maxY];
}
