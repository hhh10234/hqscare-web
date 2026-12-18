/**
 * Name of the non-HttpOnly cookie storing the refresh token written by frontend.
 */
export const REFRESH_COOKIE_NAME = 'hqscare_rt';

/**
 * Storage key for tracking the current local token version.
 */
export const STORAGE_TOKEN_VERSION = 'hqscare_token_version';

/**
 * Storage key for tracking the current session epoch counter.
 */
export const STORAGE_SESSION_EPOCH = 'hqscare_session_epoch';

/**
 * Storage key for storing the session tombstone marker upon revocation.
 */
export const STORAGE_TOMBSTONE = 'hqscare_session_tombstone';

/**
 * Storage key for recording the epoch at which revocation was enacted.
 */
export const STORAGE_REVOKED_EPOCH = 'hqscare_revoked_epoch';

/**
 * Storage key for the active in-flight refresh coordination marker.
 */
export const STORAGE_INFLIGHT_MARKER = 'hqscare_refresh_inflight';
