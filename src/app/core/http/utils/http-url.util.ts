import { WorkerPortalAuthScheme } from '@core/constants/http-context.constants';
import {
  AUTH_ENDPOINT_PATHS,
  WORKER_PORTAL_API_PREFIX,
  WORKER_PORTAL_API_ROOT,
  WORKER_PORTAL_BOOTSTRAP_PATH,
} from '../constants/http-endpoints.constants';

const SAFE_SEGMENT = '(?![.]{1,2}(?:/|$))[^/]+';
const WORKER_JOIN_ENDPOINT_PATTERNS: readonly { method: string; pattern: RegExp }[] = [
  {
    method: 'POST',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/join$`),
  },
  {
    method: 'POST',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/rejoin-requests$`),
  },
];

const WORKER_RECOVERY_ENDPOINT_PATTERNS: readonly { method: string; pattern: RegExp }[] = [
  {
    method: 'GET',
    pattern: new RegExp(
      `^/api/worker-portal/tasks/${SAFE_SEGMENT}/rejoin-requests/${SAFE_SEGMENT}$`,
    ),
  },
  {
    method: 'POST',
    pattern: new RegExp(
      `^/api/worker-portal/tasks/${SAFE_SEGMENT}/rejoin-requests/${SAFE_SEGMENT}/redeem$`,
    ),
  },
];

const WORKER_TASK_ENDPOINT_PATTERNS: readonly { method: string; pattern: RegExp }[] = [
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/resources$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/target-plants$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/progress-updates$`),
  },
  {
    method: 'POST',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/progress-updates$`),
  },
  {
    method: 'POST',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/photos$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/photos/${SAFE_SEGMENT}$`),
  },
  {
    method: 'POST',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/complete$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/current-completion$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/current-completion/photos$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(
      `^/api/worker-portal/tasks/${SAFE_SEGMENT}/current-completion/text-chunks$`,
    ),
  },
  {
    method: 'GET',
    pattern: new RegExp(`^/api/worker-portal/tasks/${SAFE_SEGMENT}/completion-history$`),
  },
  {
    method: 'GET',
    pattern: new RegExp(
      `^/api/worker-portal/tasks/${SAFE_SEGMENT}/completion-history/${SAFE_SEGMENT}/photos$`,
    ),
  },
  {
    method: 'GET',
    pattern: new RegExp(
      `^/api/worker-portal/tasks/${SAFE_SEGMENT}/completion-history/${SAFE_SEGMENT}/text-chunks$`,
    ),
  },
];

/**
 * Error thrown fail-closed by core HTTP isolation checks when a Worker Portal request violates
 * origin, scheme, or Bearer isolation boundaries (`ADR-FE-009` `R1`–`R2`).
 */
export class WorkerPortalAuthIsolationError extends Error {
  /**
   * Initializes a fail-closed Worker Portal authentication isolation error.
   *
   * @param {string} message - Diagnostic message describing the boundary violation.
   */
  constructor(message: string) {
    super(message);
    this.name = 'WorkerPortalAuthIsolationError';
  }
}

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
 * Evaluates whether a resolved URL pathname targets the public Worker Portal bootstrap endpoint.
 *
 * @param {string} pathname - Resolved URL pathname string.
 * @returns {boolean} True when pathname strictly equals `/api/worker-portal/bootstrap`.
 */
export function isWorkerPortalBootstrapEndpoint(pathname: string): boolean {
  return pathname === WORKER_PORTAL_BOOTSTRAP_PATH;
}

/**
 * Evaluates whether a resolved URL pathname belongs to the isolated `/api/worker-portal/` namespace.
 *
 * @param {string} pathname - Resolved URL pathname string.
 * @returns {boolean} True when pathname is inside the Worker Portal API boundary.
 */
export function isWorkerPortalEndpoint(pathname: string): boolean {
  return pathname === WORKER_PORTAL_API_ROOT || pathname.startsWith(WORKER_PORTAL_API_PREFIX);
}

/**
 * Safely parses a request URL and checks whether its resolved pathname targets Worker Portal endpoints.
 *
 * @param {string} reqUrl - Outgoing request URL string.
 * @param {string} pageOrigin - Page origin used for resolving relative URLs.
 * @returns {boolean} True when URL resolves cleanly into the Worker Portal endpoint namespace.
 */
export function isWorkerPortalRequestUrl(reqUrl: string, pageOrigin: string): boolean {
  try {
    const resolved = new URL(reqUrl, pageOrigin);
    return isWorkerPortalEndpoint(resolved.pathname);
  } catch {
    return false;
  }
}

/**
 * Enforces strict scheme-to-endpoint purpose separation across all 19 Worker Portal endpoints (`ADR-FE-009` `R1`).
 *
 * @param {string} pathname - Resolved URL pathname string.
 * @param {string} method - HTTP verb of the request.
 * @param {WorkerPortalAuthScheme} scheme - Declared Worker Portal scheme from `HttpContext`.
 * @returns {boolean} True when endpoint and HTTP method are authorized for the scheme.
 */
export function isWorkerPortalEndpointAllowedForScheme(
  pathname: string,
  method: string,
  scheme: WorkerPortalAuthScheme,
): boolean {
  if (/%(?:2f|5c)/i.test(pathname)) {
    return false;
  }

  const normalizedMethod = method.toUpperCase();

  if (scheme === 'bootstrap') {
    return normalizedMethod === 'POST' && isWorkerPortalBootstrapEndpoint(pathname);
  }

  if (scheme === 'WorkerJoin') {
    return WORKER_JOIN_ENDPOINT_PATTERNS.some(
      (entry) => entry.method === normalizedMethod && entry.pattern.test(pathname),
    );
  }

  if (scheme === 'WorkerRecovery') {
    return WORKER_RECOVERY_ENDPOINT_PATTERNS.some(
      (entry) => entry.method === normalizedMethod && entry.pattern.test(pathname),
    );
  }

  return WORKER_TASK_ENDPOINT_PATTERNS.some(
    (entry) => entry.method === normalizedMethod && entry.pattern.test(pathname),
  );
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
