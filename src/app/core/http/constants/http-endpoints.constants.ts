/**
 * API endpoint pathnames excluded from ambient Bearer tokens and automatic refresh recovery.
 */
export const AUTH_ENDPOINT_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh-token',
  '/api/auth/password-reset/request',
  '/api/auth/password-reset/confirm',
  '/api/auth/access-reset/confirm',
] as const;

/**
 * URL pathname prefix isolating Worker Portal endpoints from User authentication pipelines.
 */
export const WORKER_PORTAL_API_PREFIX = '/api/worker-portal/';

/**
 * Exact namespace root pathname for Worker Portal endpoints.
 */
export const WORKER_PORTAL_API_ROOT = '/api/worker-portal';

/**
 * Public Worker Portal bootstrap endpoint pathname requiring zero Authorization headers.
 */
export const WORKER_PORTAL_BOOTSTRAP_PATH = '/api/worker-portal/bootstrap';
