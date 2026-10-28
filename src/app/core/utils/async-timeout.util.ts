/**
 * Error class representing timeout expiration for asynchronous operations.
 */
export class HttpTimeoutError extends Error {
  constructor(message = 'Request timed out') {
    super(message);
    this.name = 'HttpTimeoutError';
  }
}

/**
 * Wraps a promise with a timeout deadline, rejecting with an HttpTimeoutError if the timeout expires first.
 * Does not abort or cancel the underlying asynchronous operation if the timeout expires.
 *
 * @param promise - The underlying promise to execute with a timeout deadline.
 * @param timeoutMs - The timeout threshold in milliseconds before rejecting (default 15000ms).
 * @returns {Promise<T>} A promise resolving with the underlying value, or rejecting on error or timeout.
 */
export function withTimeout<T>(promise: Promise<T>, timeoutMs = 15000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new HttpTimeoutError(`Operation timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err: unknown) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}
