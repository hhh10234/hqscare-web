import { OrchardMapSearch$Params } from '@api/fn/orchard-map/orchard-map-search';
import { OrchardsGetSpatialSummary$Params } from '@api/fn/orchards/orchards-get-spatial-summary';
import { GeoJsonLineString as GeoJsonLineStringDto } from '@api/models/geo-json-line-string';
import { GeoJsonPoint as GeoJsonPointDto } from '@api/models/geo-json-point';
import { GeoJsonPolygon as GeoJsonPolygonDto } from '@api/models/geo-json-polygon';
import { MapSearchResultResponse as MapSearchResultDto } from '@api/models/map-search-result-response';
import { SpatialLocateCriteriaResponse as SpatialLocateCriteriaDto } from '@api/models/spatial-locate-criteria-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { Position2D } from '../models/orchard-geo.model';
import {
  OrchardMapObjectSearchFilter,
  SpatialExplorerFailure,
  SpatialSummaryFilter,
} from '../models/orchard-spatial-explorer.model';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
} from '@core/orchard-context/utils/orchard-error.util';

/**
 * Normalizes an optional identifier or string filter by trimming whitespace and returning `null` when empty.
 *
 * @param value - Candidate identifier string.
 * @returns {string | null} Trimmed non-empty string or `null`.
 */
export function normalizeOptionalId(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Maps orchard zones (`ZoneDto[]`) into selectable lookup options showing only display names (no zone codes).
 *
 * @param zones - Orchard zones currently loaded in the map workspace.
 * @returns {ZoneLookupOption[]} Selectable zone lookup options.
 */
export function toZoneLookupOptionsFromZones(zones: readonly ZoneDto[]): ZoneLookupOption[] {
  const options: ZoneLookupOption[] = [];
  for (const zone of zones) {
    const id = normalizeOptionalId(zone.id);
    if (!id) {
      continue;
    }
    const name = zone.zoneName?.trim() || '—';
    options.push({
      id,
      name,
      label: name,
    });
  }
  return options;
}

/**
 * Builds query parameters for `GET /api/orchards/{orchardId}/spatial-summary` (`UC-044`).
 * Requests row-level breakdowns and never sends obsolete `fruitType` string filter.
 *
 * @param orchardId - Active orchard UUID.
 * @param filter - Selected summary scope filters.
 * @returns {OrchardsGetSpatialSummary$Params} Typed API query parameters.
 */
export function buildSpatialSummaryParams(
  orchardId: string,
  filter: SpatialSummaryFilter,
): OrchardsGetSpatialSummary$Params {
  const zoneId = normalizeOptionalId(filter.zoneId);
  const fruitTypeId = normalizeOptionalId(filter.fruitTypeId);
  const varietyId = normalizeOptionalId(filter.varietyId);

  return {
    orchardId,
    includeRowBreakdown: true,
    ...(zoneId ? { zoneId } : {}),
    ...(fruitTypeId ? { fruitTypeId } : {}),
    ...(varietyId ? { varietyId } : {}),
  };
}

/**
 * Checks whether at least one API-accepted search criterion is present for `orchardMapSearch`.
 * Backend requires at least one criterion beyond `ObjectTypes` (`OrchardMap.SearchTerm.Required`).
 *
 * @param filter - Normalized object search criteria.
 * @returns {boolean} True when `orchardMapSearch` can be invoked.
 */
export function hasAnyMapSearchCriterion(filter: OrchardMapObjectSearchFilter): boolean {
  return Boolean(
    filter.searchTerm.trim() ||
    normalizeOptionalId(filter.zoneId) ||
    normalizeOptionalId(filter.rowId) ||
    normalizeOptionalId(filter.fruitTypeId) ||
    normalizeOptionalId(filter.varietyId) ||
    filter.lifecycleStatuses.length > 0 ||
    filter.isEmptyPosition !== null,
  );
}

/**
 * Builds `OrchardMapSearch$Params` for general map search (`UC-042`) and `Locate` handoff (`UC-044`).
 * Never emits legacy `fruitType` string query parameter.
 *
 * @param filter - Map object search criteria.
 * @returns {OrchardMapSearch$Params} Query parameters for `orchardMapSearch`.
 */
export function buildOrchardMapObjectSearchParams(
  filter: OrchardMapObjectSearchFilter,
): OrchardMapSearch$Params {
  const params: OrchardMapSearch$Params = {};
  const trimmedSearch = filter.searchTerm.trim();
  const zoneId = normalizeOptionalId(filter.zoneId);
  const rowId = normalizeOptionalId(filter.rowId);
  const fruitTypeId = normalizeOptionalId(filter.fruitTypeId);
  const varietyId = normalizeOptionalId(filter.varietyId);

  if (trimmedSearch.length > 0) {
    params.SearchTerm = trimmedSearch;
  }
  if (zoneId) {
    params.ZoneId = zoneId;
  }
  if (rowId) {
    params.RowId = rowId;
  }
  if (fruitTypeId) {
    params.FruitTypeId = fruitTypeId;
  }
  if (varietyId) {
    params.VarietyId = varietyId;
  }
  if (typeof filter.isEmptyPosition === 'boolean') {
    params.IsEmptyPosition = filter.isEmptyPosition;
  }
  if (filter.lifecycleStatuses.length > 0) {
    params.LifecycleStatuses = [...filter.lifecycleStatuses];
  }
  if (filter.objectTypes.length > 0) {
    params.ObjectTypes = [...filter.objectTypes];
  }
  return params;
}

/**
 * Maps backend-provided `SpatialLocateCriteriaDto` directly to map object search criteria (`AC44-05`).
 * Uses `criteria` verbatim and resets `searchTerm` without re-attaching summary filters onto physical items.
 *
 * @param criteria - Locate criteria attached to a `UC-044` metric or breakdown row.
 * @returns {OrchardMapObjectSearchFilter} Exact search filter state for `UC-042` Search execution.
 */
export function mapLocateCriteriaToSearchFilter(
  criteria: SpatialLocateCriteriaDto,
): OrchardMapObjectSearchFilter {
  return {
    searchTerm: '',
    zoneId: normalizeOptionalId(criteria.zoneId),
    rowId: normalizeOptionalId(criteria.rowId),
    fruitTypeId: normalizeOptionalId(criteria.fruitTypeId),
    varietyId: normalizeOptionalId(criteria.varietyId),
    isEmptyPosition:
      typeof criteria.isEmptyPosition === 'boolean' ? criteria.isEmptyPosition : null,
    lifecycleStatuses: [...(criteria.lifecycleStatuses ?? [])],
    objectTypes: [...(criteria.objectTypes ?? [])],
  };
}

/**
 * Validates and converts a raw coordinate pair into a finite WGS84 `Position2D` tuple.
 *
 * @param pair - Raw `[lon, lat]` array candidate.
 * @returns {Position2D | null} Valid `[longitude, latitude]` pair or `null`.
 */
export function toValidLonLatPair(pair: unknown): Position2D | null {
  if (!Array.isArray(pair) || pair.length < 2) {
    return null;
  }
  const lon = pair[0];
  const lat = pair[1];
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

/**
 * Extracts valid WGS84 `[lon, lat]` coordinates from a GeoJSON Point DTO.
 *
 * @param point - GeoJSON point DTO.
 * @returns {Position2D[]} Array containing zero or one valid `Position2D` point.
 */
export function extractPointLonLat(point: GeoJsonPointDto | null | undefined): Position2D[] {
  const valid = toValidLonLatPair(point?.coordinates);
  return valid ? [valid] : [];
}

/**
 * Extracts valid WGS84 `[lon, lat]` points from a GeoJSON LineString DTO.
 *
 * @param line - GeoJSON linestring DTO.
 * @returns {Position2D[]} Valid polyline vertices.
 */
export function extractLineStringPoints(
  line: GeoJsonLineStringDto | null | undefined,
): Position2D[] {
  const points: Position2D[] = [];
  for (const coord of line?.coordinates ?? []) {
    const valid = toValidLonLatPair(coord);
    if (valid) {
      points.push(valid);
    }
  }
  return points;
}

/**
 * Extracts valid WGS84 `[lon, lat]` points from all rings of a GeoJSON Polygon DTO.
 *
 * @param polygon - GeoJSON polygon DTO.
 * @returns {Position2D[]} Valid polygon ring vertices.
 */
export function extractPolygonPoints(polygon: GeoJsonPolygonDto | null | undefined): Position2D[] {
  const points: Position2D[] = [];
  for (const ring of polygon?.coordinates ?? []) {
    if (!Array.isArray(ring)) {
      continue;
    }
    for (const coord of ring) {
      const valid = toValidLonLatPair(coord);
      if (valid) {
        points.push(valid);
      }
    }
  }
  return points;
}

/**
 * Collects all valid geometry points across zones, rows, positions, and plants returned by `orchardMapSearch`.
 *
 * @param result - Search response payload.
 * @returns {Position2D[]} Flattened array of matched object points for viewport focusing.
 */
export function extractSearchResultPoints(result: MapSearchResultDto): Position2D[] {
  const points: Position2D[] = [];
  for (const zone of result.zones ?? []) {
    points.push(...extractPolygonPoints(zone.polygon));
  }
  for (const row of result.rows ?? []) {
    points.push(...extractLineStringPoints(row.line));
  }
  for (const pos of result.positions ?? []) {
    points.push(...extractPointLonLat(pos.location));
  }
  for (const plant of result.plants ?? []) {
    points.push(...extractPointLonLat(plant.location));
  }
  return points;
}

/**
 * Resolves a safe English translation key for spatial summary/search backend errors.
 *
 * @param errorCode - Optional backend wire error code.
 * @param status - HTTP status code.
 * @returns {string} Localized English translation key.
 */
function resolveSpatialErrorMessageKey(errorCode: string | undefined, status: number): string {
  if (errorCode && errorCode.trim().length > 0) {
    const cleanCode = errorCode.startsWith('error.') ? errorCode.substring(6) : errorCode.trim();
    if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, cleanCode)) {
      return ORCHARD_VALIDATION_ERROR_MESSAGES[cleanCode];
    }
    const coreKey = getBackendErrorMessageKey(cleanCode);
    if (coreKey) {
      return coreKey;
    }
  }
  if (status === 0) {
    return NETWORK_ERROR_MESSAGE;
  }
  return getHttpStatusMessageKey(status) ?? UNKNOWN_ERROR_MESSAGE;
}

/**
 * Parses API/network errors thrown during spatial summary or map object search operations.
 *
 * @param err - Caught unknown error value.
 * @returns {SpatialExplorerFailure} Normalized discriminated failure payload.
 */
export function parseSpatialExplorerError(err: unknown): SpatialExplorerFailure {
  const parsed = parseOrchardError(err);
  if (parsed.isSessionDiscarded) {
    return {
      kind: 'discarded',
      messageKey: 'Action was cancelled due to session change.',
    };
  }

  const errorCode = parsed.errorCode;
  if (
    errorCode === API_ERROR_CODES.MemberOrchard_NotFoundForOwner ||
    errorCode === API_ERROR_CODES.MemberOrchard_NotFound ||
    parsed.status === 404
  ) {
    return {
      kind: 'orchardNotFound',
      messageKey: 'The orchard does not exist or you do not manage it.',
      errorCode,
      traceId: parsed.traceId,
    };
  }

  if (parsed.status === 403 || errorCode === API_ERROR_CODES.Auth_Forbidden) {
    return {
      kind: 'forbidden',
      messageKey: resolveSpatialErrorMessageKey(errorCode, 403),
      errorCode,
      traceId: parsed.traceId,
    };
  }

  if (parsed.status === 400 || parsed.status === 422) {
    return {
      kind: 'validation',
      messageKey: resolveSpatialErrorMessageKey(errorCode, parsed.status),
      errorCode,
      traceId: parsed.traceId,
    };
  }

  return {
    kind: 'error',
    messageKey: resolveSpatialErrorMessageKey(errorCode, parsed.status),
    errorCode,
    traceId: parsed.traceId,
  };
}
