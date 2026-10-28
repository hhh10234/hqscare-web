/**
 * Broadcast event emitted by a winning tab when token refresh succeeds.
 */
export interface RefreshSuccessMessage {
  type: 'REFRESH_SUCCESS';
  accessToken: string;
  expiresAt: number;
  role: string;
  epoch: number;
  tokenVersion: number;
}

/**
 * Broadcast query emitted by a tab asking if another tab already holds an active access token.
 */
export interface TokenQueryMessage {
  type: 'TOKEN_QUERY';
  queryId: string;
  epoch: number;
  tokenVersion: number;
  timestamp: number;
}

/**
 * Broadcast answer sent in response to a TokenQueryMessage.
 */
export interface TokenAnswerMessage {
  type: 'TOKEN_ANSWER';
  queryId: string;
  epoch: number;
  tokenVersion: number;
  accessToken: string;
  expiresAt: number;
  role: string;
}

/**
 * Broadcast event notifying all tabs that a logout intent has been initiated.
 */
export interface LogoutIntentMessage {
  type: 'LOGOUT_INTENT';
  targetEpoch: number;
}

/**
 * Broadcast event notifying all tabs that logout has been committed to storage.
 */
export interface LogoutCommittedMessage {
  type: 'LOGOUT_COMMITTED';
  newEpoch: number;
}

/**
 * Broadcast event notifying all tabs that the session has been terminated or revoked.
 */
export interface SessionTerminatedMessage {
  type: 'SESSION_TERMINATED';
  reason: string;
  epoch?: number;
}

/**
 * Broadcast event notifying peer tabs of a successful login.
 */
export interface LoginSuccessMessage {
  type: 'LOGIN_SUCCESS';
  epoch: number;
}

/**
 * Union type representing all possible cross-tab broadcast message payloads.
 */
export type AuthBroadcastMessage =
  | RefreshSuccessMessage
  | TokenQueryMessage
  | TokenAnswerMessage
  | LogoutIntentMessage
  | LogoutCommittedMessage
  | SessionTerminatedMessage
  | LoginSuccessMessage;

/**
 * Internal tracking structure for an in-flight token query awaiting peer response.
 */
export interface PendingQuery {
  queryId: string;
  epoch: number;
  tokenVersion: number;
  originSessionEpoch: number;
  timerId?: ReturnType<typeof setTimeout>;
  resolve: (answer: TokenAnswerMessage | null) => void;
}
