import {
  STORAGE_INFLIGHT_MARKER,
  STORAGE_REVOKED_EPOCH,
  STORAGE_SESSION_EPOCH,
  STORAGE_TOKEN_VERSION,
  STORAGE_TOMBSTONE,
} from './auth-storage.constants';

/**
 * Name of the Web Lock coordinating in-flight token refresh across tabs.
 */
export const REFRESH_FLIGHT_LOCK_NAME = 'hqscare_refresh_flight_lock';

/**
 * Name of the Web Lock coordinating atomic shared state reads and writes across tabs.
 */
export const SHARED_STATE_LOCK_NAME = 'hqscare_shared_state_lock';

/**
 * Name of the BroadcastChannel used for real-time authentication events across tabs.
 */
export const AUTH_BROADCAST_CHANNEL_NAME = 'hqscare_auth';

/**
 * Maximum timeout in milliseconds to wait for a Web Lock acquisition before fallback.
 */
export const WAITER_TIMEOUT_MS = 5000;

/**
 * Maximum timeout in milliseconds to wait for a token query response from a peer tab.
 */
export const TOKEN_QUERY_TIMEOUT_MS = 300;

/**
 * Set of all auth storage keys monitored for cross-tab synchronization.
 */
export const AUTH_STORAGE_KEYS = new Set<string>([
  STORAGE_INFLIGHT_MARKER,
  STORAGE_TOKEN_VERSION,
  STORAGE_SESSION_EPOCH,
  STORAGE_TOMBSTONE,
  STORAGE_REVOKED_EPOCH,
]);
