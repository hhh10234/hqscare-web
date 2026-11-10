/**
 * Regular expression validating a standard 36-character hexadecimal UUID string with hyphens (RFC 4122).
 * Case-insensitive, accepts standard 8-4-4-4-12 hex layout without imposing arbitrary version constraints.
 */
export const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Validates whether an unknown value is a well-formed RFC 4122 UUID string.
 *
 * @param value - Candidate value to evaluate.
 * @returns {boolean} True if value is a valid non-empty UUID string; otherwise false.
 */
export function isValidUuid(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  return UUID_REGEX.test(value.trim());
}

/**
 * Safely parses and validates an orchardId route parameter.
 * Rejects empty values, path traversal attempts, query/fragment characters, and malformed strings.
 *
 * @param param - Raw parameter value retrieved from ActivatedRoute paramMap.
 * @returns {string} Clean, validated UUID string.
 * @throws {Error} If param is missing, empty, or does not match the UUID format.
 */
export function parseOrchardId(param: string | null | undefined): string {
  if (!param || typeof param !== 'string' || param.trim().length === 0) {
    throw new Error('Missing or empty orchardId route parameter.');
  }

  const trimmed = param.trim();

  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    throw new Error('Path traversal sequence detected in orchardId.');
  }

  if (trimmed.includes('?') || trimmed.includes('#')) {
    throw new Error('Query string or fragment delimiter detected in orchardId.');
  }

  if (!UUID_REGEX.test(trimmed)) {
    throw new Error(`Invalid orchardId format: "${trimmed}" is not a valid UUID.`);
  }

  return trimmed;
}

/**
 * Constructs a fully qualified internal router URL by substituting the :orchardId placeholder
 * with a validated UUID string.
 *
 * @param routeTemplate - The declarative router path containing ":orchardId" (e.g. "/orchards/:orchardId/boundary").
 * @param orchardId - The UUID of the target orchard.
 * @returns {string} The resolved concrete URL.
 * @throws {Error} If orchardId is invalid or routeTemplate does not contain ":orchardId".
 */
export function buildOrchardUrl(routeTemplate: string, orchardId: string): string {
  if (!routeTemplate || typeof routeTemplate !== 'string') {
    throw new Error('routeTemplate must be a non-empty string.');
  }

  if (!routeTemplate.includes(':orchardId')) {
    throw new Error(
      `Route template "${routeTemplate}" does not contain the ":orchardId" placeholder.`,
    );
  }

  const validId = parseOrchardId(orchardId);
  return routeTemplate.replace(':orchardId', validId);
}
