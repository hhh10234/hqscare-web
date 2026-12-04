import { WORKER_PORTAL_INVITATION_TOKEN_REGEX } from '../constants/worker-portal.constants';
import {
  isRecord,
  isValidUuid,
  WorkerJoinClaims,
  WorkerLocationTokenResult,
} from '../models/worker-portal.model';

/**
 * Decodes a base64url segment into a UTF-8 string without relying on Node-only `Buffer`.
 *
 * @param {string} segment - Base64url-encoded JWT payload segment.
 * @returns {string | null} Decoded UTF-8 JSON string, or null when input is malformed.
 */
export function decodeBase64UrlUtf8(segment: string): string | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    return null;
  }
  const paddedLength = segment.length + ((4 - (segment.length % 4)) % 4);
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(paddedLength, '=');

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Validates the `generation` JWT claim accepting non-negative safe integer numbers or
 * canonical base-10 digit strings serialized by `.NET JwtSecurityTokenHandler` (e.g., `"1"`).
 *
 * @param {unknown} value - Raw `generation` claim value from decoded JWT JSON payload.
 * @returns {number | null} Validated non-negative safe integer generation, or `null` fail-closed.
 */
export function parseJwtGenerationClaim(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

/**
 * Decodes and fail-closed validates `WorkerJoin` JWT routing metadata from bootstrap accessToken (`FE-WP-003`).
 * Used strictly for client UI routing/expiry feedback; never bypasses backend authorization.
 *
 * @param {string} accessToken - Raw JWT string returned by `WorkerPortal_Bootstrap`.
 * @param {number} [nowMs=Date.now()] - Current epoch timestamp in milliseconds for clock checks.
 * @returns {WorkerJoinClaims | null} Validated routing claims, or null when malformed, wrong purpose, or expired.
 */
export function parseWorkerJoinJwtClaims(
  accessToken: string,
  nowMs: number = Date.now(),
): WorkerJoinClaims | null {
  if (!accessToken || typeof accessToken !== 'string') {
    return null;
  }

  const parts = accessToken.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }

  const decodedPayload = decodeBase64UrlUtf8(parts[1]);
  if (decodedPayload === null) {
    return null;
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(decodedPayload);
  } catch {
    return null;
  }

  if (!isRecord(parsedPayload)) {
    return null;
  }

  const taskId = parsedPayload['taskId'];
  const sid = parsedPayload['sid'];
  const generation = parseJwtGenerationClaim(parsedPayload['generation']);
  const purpose = parsedPayload['purpose'];
  const exp = parsedPayload['exp'];

  if (
    !isValidUuid(taskId) ||
    !isValidUuid(sid) ||
    generation === null ||
    purpose !== 'WorkerJoin' ||
    typeof exp !== 'number' ||
    !Number.isFinite(exp) ||
    exp <= 0 ||
    exp * 1000 <= nowMs
  ) {
    return null;
  }

  return {
    taskId: taskId.trim(),
    sid: sid.trim(),
    generation,
    purpose: 'WorkerJoin',
    exp,
  };
}

export interface WorkerPortalWindowLike {
  readonly location: Pick<Location, 'pathname' | 'search' | 'hash'>;
  readonly history: Pick<History, 'replaceState'>;
}

/**
 * Extracts raw invitation token from `#token=<rawToken>` and scrubs any fragment or stray token query
 * parameters from the browser address bar and history immediately via `history.replaceState` (`FE-WP-002`).
 *
 * @param {WorkerPortalWindowLike | undefined} [windowRef] - Window instance (defaults to global `window` when present).
 * @returns {WorkerLocationTokenResult} Token status (`present | missing | malformed`) and validated token string.
 */
export function extractAndScrubWorkerPortalToken(
  windowRef: WorkerPortalWindowLike | undefined = typeof window !== 'undefined'
    ? window
    : undefined,
): WorkerLocationTokenResult {
  if (!windowRef) {
    return { status: 'missing', rawToken: null };
  }

  const rawHash = windowRef.location.hash || '';
  const rawSearch = windowRef.location.search || '';
  let candidateToken: string | null = null;

  if (rawHash.startsWith('#')) {
    const hashBody = rawHash.slice(1);
    const hashParams = new URLSearchParams(hashBody);
    candidateToken = hashParams.get('token');
  }

  const searchParams = new URLSearchParams(rawSearch);
  const hadTokenQueryParam = searchParams.has('token') || searchParams.has('invitationToken');
  if (hadTokenQueryParam) {
    searchParams.delete('token');
    searchParams.delete('invitationToken');
  }

  const cleanedSearch = searchParams.toString();
  const cleanUrl = `${windowRef.location.pathname}${cleanedSearch ? `?${cleanedSearch}` : ''}`;

  if (rawHash.length > 0 || hadTokenQueryParam) {
    try {
      windowRef.history.replaceState(null, '', cleanUrl);
    } catch {
      // Ignore History API errors on restricted sandboxes while continuing fail-closed token validation.
    }
  }

  if (candidateToken === null || candidateToken.trim().length === 0) {
    return { status: 'missing', rawToken: null };
  }

  const trimmed = candidateToken.trim();
  if (!WORKER_PORTAL_INVITATION_TOKEN_REGEX.test(trimmed)) {
    return { status: 'malformed', rawToken: null };
  }

  return { status: 'present', rawToken: trimmed };
}
