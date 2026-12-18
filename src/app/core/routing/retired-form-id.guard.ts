import { CanMatchFn } from '@angular/router';

/**
 * Leaves retired form URLs unmatched instead of treating their last segment as a detail ID.
 * @param retiredIds - Former static segments reserved by the detail route.
 * @returns {CanMatchFn} A guard for the route's `:id` segment.
 */
export function excludeRetiredFormId(...retiredIds: string[]): CanMatchFn {
  return (_route, segments) => segments.length !== 1 || !retiredIds.includes(segments[0].path);
}
