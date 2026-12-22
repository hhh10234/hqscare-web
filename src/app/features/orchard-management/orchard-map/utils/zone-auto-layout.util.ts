import { AutoGenerateZoneLayoutRequest } from '@api/models/auto-generate-zone-layout-request';
import { PolygonCoordinates, Position2D } from '../models/orchard-geo.model';
import { ZoneAutoLayoutFormDraft, ZoneExteriorEdgeOption } from '../models/zone-auto-layout.model';
import {
  calculateApproximateShiftMeters,
  isValidRelocateTargetCenter,
} from './orchard-relocate.util';

const DEFAULT_ROW_NAME_PREFIX = 'Hàng ';
const DEFAULT_BOUNDARY_MARGIN_METERS = 1.5;

function calculateBearingDegrees(start: Position2D, end: Position2D): number {
  const toRad = Math.PI / 180;
  const lat1 = start[1] * toRad;
  const lat2 = end[1] * toRad;
  const dLon = (end[0] - start[0]) * toRad;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Extracts navigable exterior edges from a zone's primary ring with length and compass bearing
 * so users can pick a reference edge when orienting generated planting rows.
 *
 * @param {PolygonCoordinates} coordinates - Zone GeoJSON polygon rings.
 * @returns {ZoneExteriorEdgeOption[]} Ordered exterior edge options.
 */
export function extractZoneExteriorEdges(
  coordinates: PolygonCoordinates,
): ZoneExteriorEdgeOption[] {
  const exterior = coordinates[0];
  if (!Array.isArray(exterior) || exterior.length < 4) {
    return [];
  }

  const edges: ZoneExteriorEdgeOption[] = [];
  for (let i = 0; i < exterior.length - 1; i++) {
    const start = exterior[i];
    const end = exterior[i + 1];
    if (
      !Array.isArray(start) ||
      !Array.isArray(end) ||
      start.length < 2 ||
      end.length < 2 ||
      !isValidRelocateTargetCenter(start[0], start[1]) ||
      !isValidRelocateTargetCenter(end[0], end[1])
    ) {
      continue;
    }
    const lengthMeters = calculateApproximateShiftMeters([start[0], start[1]], [end[0], end[1]]);
    if (lengthMeters <= 0.01) {
      continue;
    }
    const nextIndex = edges.length;
    edges.push({
      index: nextIndex,
      labelNumber: nextIndex + 1,
      start: [start[0], start[1]],
      end: [end[0], end[1]],
      lengthMeters,
      bearingDegrees: calculateBearingDegrees([start[0], start[1]], [end[0], end[1]]),
    });
  }
  return edges;
}

/**
 * Validates auto-layout parameters before invoking preview or apply requests.
 *
 * @param {ZoneAutoLayoutFormDraft} draft - Current form parameter values.
 * @param {number} edgeCount - Number of valid exterior edges in the target zone polygon.
 * @returns {string[]} Non-empty array of i18n error message keys when invalid; empty array when valid.
 */
export function validateZoneAutoLayoutDraft(
  draft: ZoneAutoLayoutFormDraft,
  edgeCount: number,
): string[] {
  const errors: string[] = [];

  if (draft.directionMode === 'ZoneEdgeIndex') {
    if (edgeCount <= 0) {
      errors.push('Zone polygon has no valid boundary edges.');
    } else if (
      !Number.isInteger(draft.referenceEdgeIndex) ||
      draft.referenceEdgeIndex < 0 ||
      draft.referenceEdgeIndex >= edgeCount
    ) {
      errors.push('Select a valid reference zone edge.');
    }
  } else if (draft.directionMode === 'CustomBearing') {
    const deg = draft.bearingDegrees;
    if (typeof deg !== 'number' || !Number.isFinite(deg) || deg < 0 || deg >= 360) {
      errors.push('Enter a bearing angle from 0 to under 360 degrees.');
    }
  }

  if (draft.rowSizingMode === 'ByCount') {
    const count = draft.rowCount;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 500) {
      errors.push('Enter a whole number of rows between 1 and 500.');
    }
  } else if (draft.rowSizingMode === 'BySpacing') {
    const spacing = draft.rowSpacingMeters;
    if (
      typeof spacing !== 'number' ||
      !Number.isFinite(spacing) ||
      spacing <= 0 ||
      spacing > 1000
    ) {
      errors.push('Enter row spacing greater than 0 and up to 1,000 meters.');
    }
  }

  if (draft.positionSizingMode === 'ByCountPerRow') {
    const perRow = draft.positionsPerRow;
    if (typeof perRow !== 'number' || !Number.isInteger(perRow) || perRow < 1 || perRow > 500) {
      errors.push('Enter whole positions per row between 1 and 500.');
    }
  } else if (draft.positionSizingMode === 'BySpacing') {
    const plantSpacing = draft.plantSpacingMeters;
    if (
      typeof plantSpacing !== 'number' ||
      !Number.isFinite(plantSpacing) ||
      plantSpacing <= 0 ||
      plantSpacing > 1000
    ) {
      errors.push('Enter plant spacing greater than 0 and up to 1,000 meters.');
    }
  }

  const margin = draft.boundaryMarginMeters;
  if (typeof margin !== 'number' || !Number.isFinite(margin) || margin < 0 || margin > 100) {
    errors.push('Enter boundary margin between 0 and 100 meters.');
  }

  if (draft.rowNamePrefix.trim().length > 50) {
    errors.push('Row name prefix must not exceed 50 characters.');
  }

  return errors;
}

/**
 * Converts a validated form draft into the backend `AutoGenerateZoneLayoutRequest` payload,
 * clearing conditional fields that do not apply to the chosen modes.
 *
 * @param {ZoneAutoLayoutFormDraft} draft - Form values.
 * @param {string | null} zoneRowVersion - Zone optimistic concurrency row version token.
 * @returns {AutoGenerateZoneLayoutRequest} Normalized OpenAPI request payload.
 */
export function toAutoGenerateZoneLayoutRequest(
  draft: ZoneAutoLayoutFormDraft,
  zoneRowVersion: string | null,
): AutoGenerateZoneLayoutRequest {
  return {
    directionMode: draft.directionMode,
    referenceEdgeIndex: draft.directionMode === 'ZoneEdgeIndex' ? draft.referenceEdgeIndex : null,
    bearingDegrees: draft.directionMode === 'CustomBearing' ? draft.bearingDegrees : null,
    rowSizingMode: draft.rowSizingMode,
    rowCount: draft.rowSizingMode === 'ByCount' ? draft.rowCount : null,
    rowSpacingMeters: draft.rowSizingMode === 'BySpacing' ? draft.rowSpacingMeters : null,
    positionSizingMode: draft.positionSizingMode,
    positionsPerRow: draft.positionSizingMode === 'ByCountPerRow' ? draft.positionsPerRow : null,
    plantSpacingMeters: draft.positionSizingMode === 'BySpacing' ? draft.plantSpacingMeters : null,
    boundaryMarginMeters: draft.boundaryMarginMeters ?? DEFAULT_BOUNDARY_MARGIN_METERS,
    rowNamePrefix: draft.rowNamePrefix.trim() || DEFAULT_ROW_NAME_PREFIX,
    zoneRowVersion,
  };
}
