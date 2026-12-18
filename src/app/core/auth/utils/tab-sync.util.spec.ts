import { describe, expect, it } from 'vitest';
import { parseAuthBroadcastMessage } from './tab-sync.util';

describe('tab-sync.util', () => {
  it('parses valid LOGIN_SUCCESS broadcast message (kills M10 with return null mutant)', () => {
    const raw = { type: 'LOGIN_SUCCESS', epoch: 10 };
    const parsed = parseAuthBroadcastMessage(raw);
    expect(parsed).toEqual({ type: 'LOGIN_SUCCESS', epoch: 10 });
  });

  it('rejects LOGIN_SUCCESS when epoch is not a number', () => {
    expect(parseAuthBroadcastMessage({ type: 'LOGIN_SUCCESS', epoch: 'invalid' })).toBeNull();
  });

  it('parses valid REFRESH_SUCCESS broadcast message', () => {
    const raw = {
      type: 'REFRESH_SUCCESS',
      accessToken: 'token-123',
      expiresAt: 1700000000,
      role: 'Admin',
      epoch: 2,
      tokenVersion: 3,
    };
    expect(parseAuthBroadcastMessage(raw)).toEqual(raw);
  });

  it('parses valid TOKEN_QUERY and TOKEN_ANSWER messages', () => {
    const query = {
      type: 'TOKEN_QUERY',
      queryId: 'q-1',
      epoch: 1,
      tokenVersion: 1,
      timestamp: 1000,
    };
    expect(parseAuthBroadcastMessage(query)).toEqual(query);

    const answer = {
      type: 'TOKEN_ANSWER',
      queryId: 'q-1',
      epoch: 1,
      tokenVersion: 1,
      accessToken: 't',
      expiresAt: 2000,
      role: 'User',
    };
    expect(parseAuthBroadcastMessage(answer)).toEqual(answer);
  });

  it('parses valid LOGOUT_INTENT, LOGOUT_COMMITTED, and SESSION_TERMINATED messages', () => {
    expect(parseAuthBroadcastMessage({ type: 'LOGOUT_INTENT', targetEpoch: 3 })).toEqual({
      type: 'LOGOUT_INTENT',
      targetEpoch: 3,
    });
    expect(parseAuthBroadcastMessage({ type: 'LOGOUT_COMMITTED', newEpoch: 4 })).toEqual({
      type: 'LOGOUT_COMMITTED',
      newEpoch: 4,
    });
    expect(parseAuthBroadcastMessage({ type: 'SESSION_TERMINATED', reason: 'REVOKED' })).toEqual({
      type: 'SESSION_TERMINATED',
      reason: 'REVOKED',
      epoch: undefined,
    });
  });

  it('returns null for non-records or unrecognized message types', () => {
    expect(parseAuthBroadcastMessage(null)).toBeNull();
    expect(parseAuthBroadcastMessage(undefined)).toBeNull();
    expect(parseAuthBroadcastMessage('string')).toBeNull();
    expect(parseAuthBroadcastMessage({})).toBeNull();
    expect(parseAuthBroadcastMessage({ type: 'UNKNOWN_TYPE' })).toBeNull();
  });
});
