import { describe, expect, it } from 'vitest';
import { isRefreshInflightMarker } from './token-storage.util';

describe('token-storage.util', () => {
  it('returns true for a valid RefreshInflightMarker without timestamp', () => {
    const valid = {
      holderId: 'tab-123',
      refreshingTokenVersion: 1,
      epoch: 5,
    };
    expect(isRefreshInflightMarker(valid)).toBe(true);
  });

  it('returns true for a valid RefreshInflightMarker with numeric timestamp', () => {
    const valid = {
      holderId: 'tab-123',
      refreshingTokenVersion: 1,
      epoch: 5,
      timestamp: 1700000000,
    };
    expect(isRefreshInflightMarker(valid)).toBe(true);
  });

  it('returns false when epoch is not a number (kills M9 with input having epoch: "invalid")', () => {
    const invalidEpoch = {
      holderId: 'tab-123',
      refreshingTokenVersion: 1,
      epoch: 'invalid',
    };
    expect(isRefreshInflightMarker(invalidEpoch)).toBe(false);
  });

  it('returns false when required fields are missing or of incorrect type', () => {
    expect(isRefreshInflightMarker(null)).toBe(false);
    expect(isRefreshInflightMarker(undefined)).toBe(false);
    expect(isRefreshInflightMarker({})).toBe(false);
    expect(isRefreshInflightMarker({ holderId: 'h', refreshingTokenVersion: 1 })).toBe(false);
    expect(isRefreshInflightMarker({ holderId: 123, refreshingTokenVersion: 1, epoch: 1 })).toBe(
      false,
    );
    expect(isRefreshInflightMarker({ holderId: 'h', refreshingTokenVersion: '1', epoch: 1 })).toBe(
      false,
    );
    expect(
      isRefreshInflightMarker({
        holderId: 'h',
        refreshingTokenVersion: 1,
        epoch: 1,
        timestamp: '123',
      }),
    ).toBe(false);
  });
});
