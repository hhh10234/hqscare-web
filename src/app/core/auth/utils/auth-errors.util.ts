/**
 * Error thrown when an in-flight login or token acquisition attempt was superseded or cancelled.
 */
export class AttemptCancelledError extends Error {
  constructor(message = 'Authentication attempt was superseded or cancelled') {
    super(message);
    this.name = 'AttemptCancelledError';
  }
}

/**
 * Error thrown when the browser environment does not support navigator.locks (Web Locks API).
 */
export class WebLocksUnsupportedError extends Error {
  constructor(message = 'Web Locks API is not supported in this environment') {
    super(message);
    this.name = 'WebLocksUnsupportedError';
  }
}

/**
 * Error thrown when waiting for a Web Lock acquisition times out.
 */
export class WaiterTimeoutError extends Error {
  constructor(message = 'Timed out waiting for Web Lock') {
    super(message);
    this.name = 'WaiterTimeoutError';
  }
}

/**
 * Error thrown when session state is discarded due to epoch mismatch, revocation, or logout.
 */
export class SessionDiscardedError extends Error {
  constructor(message = 'Session state discarded due to epoch mismatch or revocation') {
    super(message);
    this.name = 'SessionDiscardedError';
  }
}
