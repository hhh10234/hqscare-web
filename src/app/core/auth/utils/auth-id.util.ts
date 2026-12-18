/**
 * Generates a unique tracking identifier for an in-flight login or query attempt.
 *
 * @returns The unique attempt identifier string.
 */
export function generateAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `attempt-${Math.random().toString(36).substring(2, 15)}-${Date.now()}`;
}

/**
 * Generates a unique tab/holder identifier string using crypto.randomUUID or fallback pseudo-random entropy.
 *
 * @returns The unique holder identifier string for Web Lock and marker tracking.
 */
export function generateHolderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const randomPart = Math.random().toString(36).substring(2, 15);
  const timePart = Date.now().toString(36);
  return `tab-${randomPart}-${timePart}`;
}
