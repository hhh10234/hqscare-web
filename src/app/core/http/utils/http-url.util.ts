import { AUTH_ENDPOINT_PATHS } from '../constants/http-endpoints.constants';

/**
 * Evaluates whether an API endpoint pathname is excluded from receiving Bearer authorization headers
 * or automatic refresh recovery.
 *
 * @param pathname - The resolved URL pathname string.
 * @returns True if the endpoint is an excluded auth route, otherwise false.
 */
export function isExcludedAuthEndpoint(pathname: string): boolean {
  return AUTH_ENDPOINT_PATHS.some((path) => path === pathname);
}

/**
 * Verifies whether a request URL targets the application's backend API origin and base path.
 * Ensures the scheme, host, and port strictly match, preventing sensitive token leakage to external origins.
 *
 * @param reqUrl - The request URL to inspect (relative or absolute).
 * @param apiBaseUrl - The configured API base URL string.
 * @param pageOrigin - The current window location origin for resolving relative URLs.
 * @returns True if the request URL matches the API origin and pathname prefix, otherwise false.
 */
export function isTargetApiUrl(reqUrl: string, apiBaseUrl: string, pageOrigin: string): boolean {
  try {
    const resolvedReq = new URL(reqUrl, pageOrigin);
    const resolvedApi = new URL(apiBaseUrl || '', pageOrigin);

    if (resolvedReq.origin !== resolvedApi.origin) {
      return false;
    }

    const apiPath = resolvedApi.pathname === '/' ? '/api' : resolvedApi.pathname;
    const isPrefix =
      resolvedReq.pathname === apiPath ||
      resolvedReq.pathname.startsWith(apiPath.endsWith('/') ? apiPath : apiPath + '/');

    return isPrefix;
  } catch {
    return false;
  }
}
