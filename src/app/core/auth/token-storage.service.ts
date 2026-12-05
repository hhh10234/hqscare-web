import { Injectable, signal } from '@angular/core';
import {
  REFRESH_COOKIE_NAME,
  STORAGE_INFLIGHT_MARKER,
  STORAGE_REVOKED_EPOCH,
  STORAGE_SESSION_EPOCH,
  STORAGE_TOKEN_VERSION,
  STORAGE_TOMBSTONE,
} from './constants/auth-storage.constants';
import {
  LoginRecoveryContext,
  RefreshInflightMarker,
  SharedStateSnapshot,
} from './models/token-storage.model';
import { AttemptCancelledError } from './utils/auth-errors.util';
import { isRefreshInflightMarker } from './utils/token-storage.util';

@Injectable({
  providedIn: 'root',
})
export class TokenStorageService {
  private readonly _accessToken = signal<string | null>(null);
  readonly accessToken = this._accessToken.asReadonly();

  private readonly _isRevoked = signal<boolean>(false);
  readonly isRevoked = this._isRevoked.asReadonly();
  private _revokedAtEpoch: number | null = null;

  private readonly _mustChangePassword = signal<boolean>(false);
  readonly mustChangePassword = this._mustChangePassword.asReadonly();

  /**
   * Updates whether the active authenticated session requires changing a temporary password.
   *
   * @param required - True when the user must change password before accessing other features.
   */
  setMustChangePassword(required: boolean): void {
    this._mustChangePassword.set(Boolean(required));
  }

  /**
   * Sets the short-lived access token in reactive memory state.
   *
   * @param token - The new Bearer access token string, or null to clear.
   */
  setAccessToken(token: string | null): void {
    this._accessToken.set(token);
  }

  /**
   * Clears the current access token from reactive memory state.
   */
  clearAccessToken(): void {
    this._accessToken.set(null);
    this._mustChangePassword.set(false);
  }

  /**
   * Sets or clears the local in-memory session revocation flag and records the revocation epoch.
   *
   * @param revoked - Whether the session is considered revoked.
   * @param epoch - The session epoch at which revocation was triggered, or null/undefined.
   */
  setRevoked(revoked: boolean, epoch?: number | null): void {
    this._isRevoked.set(revoked);
    if (!revoked) {
      this._revokedAtEpoch = null;
      return;
    }
    this._mustChangePassword.set(false);
    if (typeof epoch === 'number' && Number.isFinite(epoch)) {
      this._revokedAtEpoch = epoch;
    } else {
      this._revokedAtEpoch = null;
    }
  }

  /**
   * Retrieves the recorded epoch at which the session was revoked locally.
   *
   * @returns {number | null} The revocation epoch number, or null if not revoked or unrecorded.
   */
  getRevokedAtEpoch(): number | null {
    return this._revokedAtEpoch;
  }

  /**
   * Checks whether the raw refresh token cookie is present in document.cookie.
   *
   * @returns {boolean} True if the refresh cookie exists and has non-empty content, otherwise false.
   */
  hasRawRefreshCookie(): boolean {
    return this.readCookie(REFRESH_COOKIE_NAME) !== null;
  }

  /**
   * Reads and decodes a specific cookie value by name from document.cookie.
   *
   * @param name - The name of the cookie to read (defaults to REFRESH_COOKIE_NAME).
   * @returns {string | null} The decoded cookie string, or null if not found or empty.
   */
  readCookie(name = REFRESH_COOKIE_NAME): string | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const cookieString = document.cookie;
    if (!cookieString) {
      return null;
    }

    const cookies = cookieString.split(';');
    for (const cookie of cookies) {
      const trimmed = cookie.trim();
      const prefix = `${name}=`;
      if (trimmed.startsWith(prefix)) {
        const rawValue = trimmed.substring(prefix.length);
        if (rawValue.length === 0) {
          return null;
        }
        try {
          return decodeURIComponent(rawValue);
        } catch {
          return rawValue;
        }
      }
    }
    return null;
  }

  /**
   * Writes a cookie with SameSite=Lax, Path=/, and Secure flag if on HTTPS.
   *
   * @param name - The name of the cookie to set.
   * @param value - The raw string value to encode and store.
   * @param maxAgeSeconds - The cookie lifespan in seconds (default 604800s / 7 days).
   */
  writeCookie(name: string, value: string, maxAgeSeconds = 604800): void {
    if (typeof document === 'undefined') {
      return;
    }
    const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const secureFlag = isSecure ? '; Secure' : '';
    const cookieString = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secureFlag}`;
    document.cookie = cookieString;
  }

  /**
   * Deletes a cookie by expiring it immediately with Max-Age=0 and an epoch timestamp.
   * Performs an immediate read-back verification and overwrites with tombstone if still present.
   *
   * @param name - The name of the cookie to delete (defaults to REFRESH_COOKIE_NAME).
   */
  deleteCookie(name = REFRESH_COOKIE_NAME): void {
    if (typeof document === 'undefined') {
      return;
    }
    const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const secureFlag = isSecure ? '; Secure' : '';
    const deleteString = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${secureFlag}`;
    document.cookie = deleteString;

    // Secondary deletion check & overwrite if still readable
    if (this.readCookie(name) !== null) {
      document.cookie = `${name}=DELETED; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${secureFlag}`;
    }
  }

  /**
   * Retrieves the current refresh token from cookie storage, guarding against revoked or tombstoned state.
   *
   * @returns {string | null} The active refresh token string, or null if revoked, tombstoned, or missing.
   */
  getRefreshToken(): string | null {
    if (this._isRevoked()) {
      return null;
    }
    if (this.hasTombstone()) {
      return null;
    }
    return this.readCookie(REFRESH_COOKIE_NAME);
  }

  /**
   * Reads the current numeric token rotation version from local storage.
   *
   * @returns {number | null} The positive token version number, or null if missing or malformed.
   */
  getTokenVersion(): number | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_TOKEN_VERSION);
    if (raw === null) {
      return null;
    }
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      return null;
    }
    return parsed;
  }

  /**
   * Persists the numeric token rotation version into local storage.
   *
   * @param version - The positive token version integer to store.
   */
  setTokenVersion(version: number): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_TOKEN_VERSION, String(version));
    }
  }

  /**
   * Increments the token rotation version in local storage and returns the new version number.
   *
   * @returns {number} The newly incremented token version integer.
   */
  incrementTokenVersion(): number {
    const current = this.getTokenVersion() ?? 0;
    const next = current + 1;
    this.setTokenVersion(next);
    return next;
  }

  /**
   * Removes the token rotation version entry from local storage.
   */
  clearTokenVersion(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_TOKEN_VERSION);
    }
  }

  /**
   * Reads the multi-tab shared session epoch counter from local storage.
   *
   * @returns {number} The positive shared epoch number, or 1 if missing or invalid.
   */
  getSharedEpoch(): number {
    if (typeof localStorage === 'undefined') {
      return 1;
    }
    const raw = localStorage.getItem(STORAGE_SESSION_EPOCH);
    if (raw === null) {
      return 1;
    }
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      return 1;
    }
    return parsed;
  }

  /**
   * Persists the multi-tab shared session epoch counter into local storage.
   *
   * @param epoch - The session epoch integer to store.
   */
  setSharedEpoch(epoch: number): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_SESSION_EPOCH, String(epoch));
    }
  }

  /**
   * Increments the multi-tab shared session epoch counter in local storage and returns the new value.
   *
   * @returns {number} The newly incremented shared session epoch integer.
   */
  incrementSharedEpoch(): number {
    const current = this.getSharedEpoch();
    const next = current + 1;
    this.setSharedEpoch(next);
    return next;
  }

  /**
   * Checks whether a session tombstone is active in local storage.
   *
   * @returns {boolean} True if a tombstone entry exists in storage, otherwise false.
   */
  hasTombstone(): boolean {
    if (typeof localStorage === 'undefined') {
      return false;
    }
    return localStorage.getItem(STORAGE_TOMBSTONE) !== null;
  }

  /**
   * Retrieves the active session tombstone reason string from local storage.
   *
   * @returns {string | null} The tombstone reason string, or null if no tombstone is active.
   */
  getTombstone(): string | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    return localStorage.getItem(STORAGE_TOMBSTONE);
  }

  /**
   * Writes a session tombstone marker with an explanatory reason into local storage.
   *
   * @param reason - The reason code for invalidating the session (defaults to 'REVOKED').
   */
  setTombstone(reason = 'REVOKED'): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_TOMBSTONE, reason);
    }
  }

  /**
   * Removes the session tombstone marker from local storage.
   */
  clearTombstone(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_TOMBSTONE);
    }
  }

  /**
   * Reads the highest epoch number at which the session was explicitly revoked from local storage.
   *
   * @returns {number | null} The revoked epoch integer, or null if missing or invalid.
   */
  getRevokedEpoch(): number | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_REVOKED_EPOCH);
    if (raw === null) {
      return null;
    }
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      return null;
    }
    return parsed;
  }

  /**
   * Persists the highest revoked epoch number into local storage to invalidate previous sessions.
   *
   * @param epoch - The epoch number that has been revoked.
   */
  setRevokedEpoch(epoch: number): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_REVOKED_EPOCH, String(epoch));
    }
  }

  /**
   * Clears the revoked epoch record from local storage.
   */
  clearRevokedEpoch(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_REVOKED_EPOCH);
    }
  }

  /**
   * Reads and parses the active refresh-in-flight coordination marker from local storage.
   *
   * @returns {RefreshInflightMarker | null} The parsed marker object, or null if missing or invalid.
   */
  getInflightMarker(): RefreshInflightMarker | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_INFLIGHT_MARKER);
    if (raw === null) {
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isRefreshInflightMarker(parsed)) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Serializes and writes a refresh-in-flight coordination marker into local storage.
   *
   * @param marker - The RefreshInflightMarker object indicating lock ownership.
   */
  setInflightMarker(marker: RefreshInflightMarker): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_INFLIGHT_MARKER, JSON.stringify(marker));
    }
  }

  /**
   * Removes the refresh-in-flight coordination marker from local storage.
   */
  clearInflightMarker(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_INFLIGHT_MARKER);
    }
  }

  /**
   * Atomically commits a rotated refresh token to cookie storage with verification.
   * If cookie verification fails, triggers the poison pill revocation; otherwise increments token version and clears in-flight marker.
   *
   * @param newRefreshToken - The newly issued refresh token string to commit.
   * @returns {boolean} True if cookie write-verification succeeded, or false if verification failed.
   */
  commitRefreshTokenRotation(newRefreshToken: string): boolean {
    this.writeCookie(REFRESH_COOKIE_NAME, newRefreshToken);
    const readBack = this.readCookie(REFRESH_COOKIE_NAME);

    if (readBack !== newRefreshToken) {
      // Cookie setter verification failure: do NOT commit version, activate poison pill
      this.setRevoked(true);
      this.setTombstone('COOKIE_VERIFY_FAILED');
      return false;
    }

    this.incrementTokenVersion();
    this.clearInflightMarker();
    return true;
  }

  /**
   * Reads a consistent point-in-time snapshot of all cross-tab shared session storage keys.
   *
   * @returns {SharedStateSnapshot} A structured snapshot object detailing epoch, versions, tombstone, and commit state.
   */
  readSharedStateSnapshot(): SharedStateSnapshot {
    try {
      const epoch = this.getSharedEpoch();
      const tokenVersion = this.getTokenVersion();
      const tombstone = this.getTombstone();
      const revokedEpoch = this.getRevokedEpoch();
      const hasRawRtCookie = this.hasRawRefreshCookie();
      const isPartiallyCommitted =
        tombstone === 'LOGIN_IN_PROGRESS' ||
        (hasRawRtCookie && tokenVersion === null && tombstone !== null);

      return {
        epoch,
        tokenVersion,
        tombstone,
        revokedEpoch,
        hasRawRtCookie,
        ioError: false,
        isPartiallyCommitted,
      };
    } catch {
      return {
        epoch: 1,
        tokenVersion: null,
        tombstone: 'IO_ERROR',
        revokedEpoch: null,
        hasRawRtCookie: false,
        ioError: true,
        isPartiallyCommitted: false,
      };
    }
  }

  /**
   * Safely reads the shared session epoch without throwing on storage exceptions.
   *
   * @returns {number | null} The shared epoch integer, or null if storage access threw an error.
   */
  safeGetSharedEpoch(): number | null {
    try {
      return this.getSharedEpoch();
    } catch {
      return null;
    }
  }

  /**
   * Safely captures a shared state snapshot, falling back gracefully to safe defaults on I/O failure.
   *
   * @param fallbackEpoch - The fallback epoch number to assign if storage reading encounters an I/O error (default 1).
   * @returns {SharedStateSnapshot} The captured snapshot or fallback I/O error representation.
   */
  safeReadSnapshot(fallbackEpoch = 1): SharedStateSnapshot {
    try {
      const snapshot = this.readSharedStateSnapshot();
      if (snapshot.ioError) {
        snapshot.epoch = fallbackEpoch;
      }
      return snapshot;
    } catch {
      return {
        epoch: fallbackEpoch,
        tokenVersion: null,
        tombstone: 'IO_ERROR',
        revokedEpoch: null,
        hasRawRtCookie: false,
        ioError: true,
        isPartiallyCommitted: false,
      };
    }
  }

  /**
   * Executes the multi-step atomic session initialization and recovery protocol upon login.
   * Validates pre-write epoch guards, sets LOGIN_IN_PROGRESS marker, writes and verifies the refresh cookie,
   * advances the epoch, and clears the tombstone at Step 6a (the atomic commit point).
   *
   * @param contextOrRefreshToken - The structured LoginRecoveryContext or raw refresh token string.
   * @param newAccessToken - The optional companion access token string if a raw refresh token was provided.
   * @returns {boolean} True if session initialization and cookie verification completed successfully, otherwise false.
   */
  recoverSessionOnLogin(
    contextOrRefreshToken: LoginRecoveryContext | string,
    newAccessToken?: string,
  ): boolean {
    let context: LoginRecoveryContext;
    if (typeof contextOrRefreshToken === 'string') {
      context = {
        attemptEpoch: this.getSharedEpoch(),
        refreshToken: contextOrRefreshToken,
        newAccessToken: newAccessToken ?? '',
      };
    } else {
      context = contextOrRefreshToken;
    }

    // Pre-Write Shared Epoch & Attempt Guard TRƯỚC BƯỚC 0 / TRƯỚC BẤT KỲ GHI NÀO
    const latestSharedEpoch = this.getSharedEpoch();
    if (context.attemptEpoch !== latestSharedEpoch) {
      throw new AttemptCancelledError(
        `Shared epoch changed on disk before write (attemptEpoch=${context.attemptEpoch}, latestSharedEpoch=${latestSharedEpoch})`,
      );
    }
    if (context.validateAttempt && !context.validateAttempt()) {
      throw new AttemptCancelledError(
        `Login attempt invalidated while awaiting state lock (attemptId=${context.attemptId ?? 'unknown'})`,
      );
    }

    const preWriteEpoch = latestSharedEpoch;
    const nextEpoch = preWriteEpoch + 1;

    // Step 0: Pre-commit marker
    this.setTombstone('LOGIN_IN_PROGRESS');

    // Step 1: Write cookie
    this.writeCookie(REFRESH_COOKIE_NAME, context.refreshToken);

    // Step 2: Verify cookie setter
    const readBack = this.readCookie(REFRESH_COOKIE_NAME);
    if (readBack !== context.refreshToken) {
      this.setRevoked(true, nextEpoch);
      return false;
    }

    // Step 3: Increment shared epoch
    this.setSharedEpoch(nextEpoch);

    // Step 4: Set token version = 1
    this.setTokenVersion(1);

    // Step 5: Clear old revoked intent if smaller than nextEpoch
    const revokedEpoch = this.getRevokedEpoch();
    if (revokedEpoch !== null && revokedEpoch < nextEpoch) {
      this.clearRevokedEpoch();
    }

    // Step 6a: SINGLE OFFICIAL COMMIT POINT - Atomic commit boundary on disk
    this.clearTombstone();

    // Step 6b: Clean up orphan marker (failure does not revoke committed session)
    try {
      this.clearInflightMarker();
    } catch {
      // Cleanup failure after commit does not revoke session
    }

    // Step 7: Reset local poison pill and load memory token
    this.setRevoked(false);
    this.setAccessToken(context.newAccessToken);

    return true;
  }
}
