import { ParamMap } from '@angular/router';
import { ProtocolDeviationSummaryItemResponse } from '@api/models/protocol-deviation-summary-item-response';
import { isValidUuid } from '@core/routing/utils/route-param.util';

const EMPTY_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * Rejects padded and empty UUIDs before constructing an exact resource route.
 * @param value - Candidate route or payload identifier.
 * @returns Whether the unmodified value identifies a nonempty UUID.
 */
export function isDeviationId(value: unknown): value is string {
  return isValidUuid(value) && value === value.trim() && value !== EMPTY_UUID;
}

/**
 * Requires the report's supported classification and complete technical identity.
 * @param item - Generated report row or exact-read response.
 * @returns Whether this row can identify a supported technical adjustment.
 */
export function isReadableDeviation(item: ProtocolDeviationSummaryItemResponse): boolean {
  return (
    isDeviationId(item.adjustmentId) &&
    isDeviationId(item.cropSeasonId) &&
    isDeviationId(item.memberOrchardId) &&
    (item.deviationClassification === 'MinorDeviation' ||
      item.deviationClassification === 'MajorExceptionRequired')
  );
}

/**
 * Compares UUID values without making their hexadecimal letter case significant.
 * @param left - First validated identifier.
 * @param right - Second validated identifier.
 * @returns Whether both identifiers name the same record.
 */
export function sameDeviationId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

/**
 * Checks optional report-row context without using report filters to authorize the GET.
 * @param query - Detail query parameters supplied by navigation or reload.
 * @returns Whether supplied expected identities form a complete valid pair.
 */
export function validDeviationContext(query: ParamMap): boolean {
  const season = query.get('expectedSeasonId');
  const orchard = query.get('expectedOrchardId');
  const source = query.get('sourceOrchardId');
  return (
    ((!query.has('expectedSeasonId') && !query.has('expectedOrchardId')) ||
      (isDeviationId(season) && isDeviationId(orchard))) &&
    (!query.has('sourceOrchardId') ||
      (isDeviationId(source) && (!orchard || sameDeviationId(source, orchard))))
  );
}

/**
 * Whitelists report filter names and strips detail-only or arbitrary return destinations.
 * @param query - Current detail query map.
 * @returns Original report filter values for registry-derived back navigation.
 */
export function deviationBackQuery(query: ParamMap): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of [
    'varietyId',
    'varietyLifecycleId',
    'memberOrchardId',
    'seasonStatus',
    'lookaheadDays',
    'periodStart',
    'periodEnd',
  ]) {
    const value = query.get(key);
    if (value !== null) result[key] = value;
  }
  return result;
}
