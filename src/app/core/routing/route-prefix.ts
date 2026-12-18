import { CanMatchFn, Route, Routes } from '@angular/router';

/**
 * Rejects an incomplete URL at a componentless prefix with no index page.
 * @param _route - Route configuration of the prefix.
 * @param segments - Unconsumed segments, including the prefix itself.
 * @returns {boolean} Whether a child segment is present.
 */
export const requiresChildSegment: CanMatchFn = (_route, segments) => segments.length > 1;

/**
 * Groups relative child routes under a registry node that has no index page.
 * @param item - The path segment supplied by the registry.
 * @param children - Routes matched after the prefix.
 * @returns {Route} A componentless route that requires a child segment.
 */
export function routePrefix(item: { path: string }, children: Routes): Route {
  return { path: item.path, canMatch: [requiresChildSegment], children };
}
