import { describe, expect, it } from 'vitest';
import { isRecord } from './type-guards.util';

describe('type-guards.util', () => {
  describe('isRecord', () => {
    it('returns true for objects, arrays, and prototype instances', () => {
      expect(isRecord({})).toBe(true);
      expect(isRecord({ key: 'value' })).toBe(true);
      expect(isRecord([])).toBe(true);
      expect(isRecord([1, 2, 3])).toBe(true);
      expect(isRecord(new Date())).toBe(true);
      expect(isRecord(Object.create(null))).toBe(true);
    });

    it('returns false for null and undefined', () => {
      expect(isRecord(null)).toBe(false);
      expect(isRecord(undefined)).toBe(false);
    });

    it('returns false for primitives and functions', () => {
      expect(isRecord(42)).toBe(false);
      expect(isRecord('string')).toBe(false);
      expect(isRecord(true)).toBe(false);
      expect(isRecord(Symbol('sym'))).toBe(false);
      expect(isRecord(() => undefined)).toBe(false);
    });
  });
});
