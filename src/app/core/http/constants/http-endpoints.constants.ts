/**
 * API endpoint pathnames excluded from ambient Bearer tokens and automatic refresh recovery.
 */
export const AUTH_ENDPOINT_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh-token',
] as const;
