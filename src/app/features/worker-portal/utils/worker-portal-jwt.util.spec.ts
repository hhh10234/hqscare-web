import { describe, expect, it, vi } from 'vitest';
import {
  extractAndScrubWorkerPortalToken,
  parseJwtGenerationClaim,
  parseWorkerJoinJwtClaims,
  WorkerPortalWindowLike,
} from './worker-portal-jwt.util';

/**
 * Encodes a plain JSON object to an unpadded base64url JWT payload segment.
 *
 * @param {Record<string, unknown>} payload - JWT claims payload.
 * @returns {string} Signed-format dummy JWT string.
 */
function makeJwt(payload: Record<string, unknown>): string {
  const header = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9';
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  const body = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${header}.${body}.sig`;
}

describe('worker-portal-jwt.util', () => {
  const validToken = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdE';
  const validTaskId = '11111111-1111-4111-8111-111111111111';
  const validSid = '22222222-2222-4222-8222-222222222222';

  describe('extractAndScrubWorkerPortalToken', () => {
    it('extracts valid 43-char base64url token from #token= and immediately calls history.replaceState to scrub fragment and query tokens', () => {
      const replaceStateSpy = vi.fn();
      const fakeWindow: WorkerPortalWindowLike = {
        location: {
          pathname: '/worker-portal',
          search: '?foo=1&token=leak&invitationToken=leak2',
          hash: `#token=${validToken}`,
        },
        history: {
          replaceState: replaceStateSpy,
        },
      };

      const result = extractAndScrubWorkerPortalToken(fakeWindow);
      expect(result).toEqual({ status: 'present', rawToken: validToken });
      expect(replaceStateSpy).toHaveBeenCalledTimes(1);
      expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/worker-portal?foo=1');
    });

    it('returns malformed and still scrubs invalid tokens', () => {
      const replaceStateSpy = vi.fn();
      const fakeWindow: WorkerPortalWindowLike = {
        location: {
          pathname: '/worker-portal',
          search: '?token=bad',
          hash: '#token=short-bad-token',
        },
        history: {
          replaceState: replaceStateSpy,
        },
      };

      const result = extractAndScrubWorkerPortalToken(fakeWindow);
      expect(result).toEqual({ status: 'malformed', rawToken: null });
      expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/worker-portal');
    });

    it('returns missing when neither fragment nor valid token exists', () => {
      const replaceStateSpy = vi.fn();
      const fakeWindow: WorkerPortalWindowLike = {
        location: {
          pathname: '/worker-portal',
          search: '',
          hash: '',
        },
        history: {
          replaceState: replaceStateSpy,
        },
      };

      expect(extractAndScrubWorkerPortalToken(fakeWindow)).toEqual({
        status: 'missing',
        rawToken: null,
      });
      expect(replaceStateSpy).not.toHaveBeenCalled();
    });
  });

  describe('parseWorkerJoinJwtClaims', () => {
    it('parses valid WorkerJoin claims strictly', () => {
      const nowMs = 1_700_000_000_000;
      const exp = Math.floor(nowMs / 1000) + 300;
      const jwt = makeJwt({
        taskId: validTaskId,
        sid: validSid,
        generation: 2,
        purpose: 'WorkerJoin',
        exp,
      });

      expect(parseWorkerJoinJwtClaims(jwt, nowMs)).toEqual({
        taskId: validTaskId,
        sid: validSid,
        generation: 2,
        purpose: 'WorkerJoin',
        exp,
      });
    });

    it('fails closed when purpose !== WorkerJoin, taskId is invalid UUID, generation is negative, or JWT is expired', () => {
      const nowMs = 1_700_000_000_000;
      const validExp = Math.floor(nowMs / 1000) + 300;

      expect(
        parseWorkerJoinJwtClaims(
          makeJwt({
            taskId: validTaskId,
            sid: validSid,
            generation: 1,
            purpose: 'WorkerTask',
            exp: validExp,
          }),
          nowMs,
        ),
      ).toBeNull();
      expect(
        parseWorkerJoinJwtClaims(
          makeJwt({
            taskId: 'not-a-uuid',
            sid: validSid,
            generation: 1,
            purpose: 'WorkerJoin',
            exp: validExp,
          }),
          nowMs,
        ),
      ).toBeNull();
      expect(
        parseWorkerJoinJwtClaims(
          makeJwt({
            taskId: validTaskId,
            sid: validSid,
            generation: -1,
            purpose: 'WorkerJoin',
            exp: validExp,
          }),
          nowMs,
        ),
      ).toBeNull();
      expect(
        parseWorkerJoinJwtClaims(
          makeJwt({
            taskId: validTaskId,
            sid: validSid,
            generation: 1,
            purpose: 'WorkerJoin',
            exp: Math.floor(nowMs / 1000) - 5,
          }),
          nowMs,
        ),
      ).toBeNull();
      expect(parseWorkerJoinJwtClaims('not-even-jwt', nowMs)).toBeNull();
    });

    it('accepts .NET canonical decimal string generation claims ("1", "0") and rejects malformed or unsafe values fail-closed', () => {
      const nowMs = 1_700_000_000_000;
      const exp = Math.floor(nowMs / 1000) + 300;

      expect(parseJwtGenerationClaim('1')).toBe(1);
      expect(parseJwtGenerationClaim('0')).toBe(0);

      expect(
        parseWorkerJoinJwtClaims(
          makeJwt({
            taskId: validTaskId,
            sid: validSid,
            generation: '1',
            purpose: 'WorkerJoin',
            exp,
          }),
          nowMs,
        ),
      ).toEqual({
        taskId: validTaskId,
        sid: validSid,
        generation: 1,
        purpose: 'WorkerJoin',
        exp,
      });

      expect(
        parseWorkerJoinJwtClaims(
          makeJwt({
            taskId: validTaskId,
            sid: validSid,
            generation: '0',
            purpose: 'WorkerJoin',
            exp,
          }),
          nowMs,
        ),
      ).toEqual({
        taskId: validTaskId,
        sid: validSid,
        generation: 0,
        purpose: 'WorkerJoin',
        exp,
      });

      for (const invalidGen of ['-1', '1.5', ' 1 ', '', 'abc', '9007199254740992']) {
        expect(parseJwtGenerationClaim(invalidGen)).toBeNull();
        expect(
          parseWorkerJoinJwtClaims(
            makeJwt({
              taskId: validTaskId,
              sid: validSid,
              generation: invalidGen,
              purpose: 'WorkerJoin',
              exp,
            }),
            nowMs,
          ),
        ).toBeNull();
      }
    });
  });
});
