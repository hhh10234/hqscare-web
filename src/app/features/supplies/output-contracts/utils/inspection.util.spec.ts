import { describe, expect, it } from 'vitest';
import { massBalanced } from './inspection.util';

describe('inspection.util', () => {
  it('accepts quantities that add up exactly at four decimals', () => {
    expect(massBalanced(10, 7.5, 2.5)).toBe(true);
    expect(massBalanced(0.3, 0.1, 0.2)).toBe(true);
    expect(massBalanced(1.0001, 1, 0.0001)).toBe(true);
  });

  it('rejects mismatched, missing or negative quantities', () => {
    expect(massBalanced(10, 7, 2)).toBe(false);
    expect(massBalanced(10, null, 10)).toBe(false);
    expect(massBalanced(10, 11, -1)).toBe(false);
  });
});
