/**
 * Snapshot representation of shared auth state synchronized across tabs via storage and Web Locks.
 */
export interface SharedStateSnapshot {
  epoch: number;
  tokenVersion: number | null;
  tombstone: string | null;
  revokedEpoch: number | null;
  hasRawRtCookie: boolean;
  ioError?: boolean;
  isPartiallyCommitted?: boolean;
}

/**
 * Context carried during login recovery and credential transition.
 */
export interface LoginRecoveryContext {
  attemptId?: string;
  attemptEpoch: number;
  validateAttempt?: () => boolean;
  refreshToken: string;
  newAccessToken: string;
  role?: string;
}

/**
 * Inter-tab coordination marker recorded in localStorage when a tab initiates refresh token rotation.
 */
export interface RefreshInflightMarker {
  holderId: string;
  refreshingTokenVersion: number;
  epoch: number;
  timestamp?: number;
}
