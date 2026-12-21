import { HttpContextToken } from '@angular/common/http';

/** Delegates business errors to a feature form after session safety checks. */
export const FEATURE_FORM_ERRORS = new HttpContextToken<boolean>(() => false);

/** Marks the optional inspection lookup that reports temporary failures inline. */
export const INSPECTION_OPTIONAL_CARE_SCHEDULE = new HttpContextToken<boolean>(() => false);

/** Checks feature request ownership before scheduling and displaying deferred notifications. */
export const FEATURE_REQUEST_OWNERSHIP = new HttpContextToken<(() => boolean) | null>(() => null);

/**
 * Context token indicating whether the request is a logout operation.
 * Used to coordinate between AuthService and HTTP interceptors.
 */
export const IS_LOGOUT_REQUEST = new HttpContextToken<boolean>(() => false);

/**
 * Context token carrying a snapshot of credentials (accessToken and refreshToken) for logout requests.
 */
export const LOGOUT_CREDENTIAL_SNAPSHOT = new HttpContextToken<{
  accessToken: string;
  refreshToken: string;
} | null>(() => null);

/**
 * Context token instructing HTTP interceptors to skip automatic token refresh attempts.
 */
export const SKIP_REFRESH = new HttpContextToken<boolean>(() => false);

/**
 * Context token holding the origin session epoch recorded when the request was initiated.
 */
export const ORIGIN_SESSION_EPOCH = new HttpContextToken<number | null>(() => null);

/**
 * Context token indicating whether this request has already been replayed after a token refresh.
 */
export const HAS_BEEN_REPLAYED = new HttpContextToken<boolean>(() => false);

/**
 * Context token holding the exact Bearer token string attached to the request header.
 */
export const ATTACHED_BEARER_TOKEN = new HttpContextToken<string | null>(() => null);

/**
 * Context token carrying an ownership validation callback for password reset HTTP requests.
 * Evaluated before displaying deferred toast errors to ensure caller context is still mounted and current.
 */
export const RESET_REQUEST_OWNERSHIP = new HttpContextToken<(() => boolean) | null>(() => null);

/**
 * Allowed authentication schemes for Worker Portal requests (`ADR-FE-009` `R1`).
 * `'bootstrap'` requires zero Authorization headers; each token scheme matches strictly its phase endpoints.
 */
export type WorkerPortalAuthScheme = 'bootstrap' | 'WorkerJoin' | 'WorkerRecovery' | 'WorkerTask';

/**
 * Context token declaring the mandatory Worker Portal authentication scheme for an outgoing HTTP request.
 * Any non-null value strictly isolates the request from User `AuthService` and `TokenStorageService`.
 */
export const WORKER_PORTAL_REQUIRED_SCHEME = new HttpContextToken<WorkerPortalAuthScheme | null>(
  () => null,
);

/**
 * Context token carrying the per-request Worker Portal Bearer token supplied by `WorkerPortalApiService`.
 * Never falls back to User `TokenStorageService.accessToken()`.
 */
export const WORKER_PORTAL_BEARER_TOKEN = new HttpContextToken<string | null>(() => null);
