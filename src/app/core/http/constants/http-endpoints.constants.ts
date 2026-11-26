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
