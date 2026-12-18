import { describe, expect, it } from 'vitest';
import { isDictionaryObject, isNonEmptyDictionary } from './dictionary.util';

describe('dictionary.util', () => {
  describe('isDictionaryObject', () => {
    it('returns true for non-empty objects', () => {
      expect(isDictionaryObject({ key: 'value' })).toBe(true);
      expect(isDictionaryObject({ a: 1, b: 2 })).toBe(true);
    });

    it('returns true for empty objects ({})', () => {
      expect(isDictionaryObject({})).toBe(true);
    });

    it('returns false for arrays', () => {
      expect(isDictionaryObject([])).toBe(false);
      expect(isDictionaryObject(['a', 'b'])).toBe(false);
    });

    it('returns false for non-object, null, or undefined primitives', () => {
      expect(isDictionaryObject(null)).toBe(false);
      expect(isDictionaryObject(undefined)).toBe(false);
      expect(isDictionaryObject('string')).toBe(false);
      expect(isDictionaryObject(123)).toBe(false);
      expect(isDictionaryObject(true)).toBe(false);
    });
  });

  describe('isNonEmptyDictionary', () => {
    it('returns true for non-empty objects', () => {
      expect(isNonEmptyDictionary({ key: 'value' })).toBe(true);
      expect(isNonEmptyDictionary({ a: 1, b: 2 })).toBe(true);
    });

    it('returns false for empty objects', () => {
      expect(isNonEmptyDictionary({})).toBe(false);
    });

    it('returns false for arrays', () => {
      expect(isNonEmptyDictionary([])).toBe(false);
      expect(isNonEmptyDictionary(['a'])).toBe(false);
    });

    it('returns false for non-object, null, or undefined primitives', () => {
      expect(isNonEmptyDictionary(null)).toBe(false);
      expect(isNonEmptyDictionary(undefined)).toBe(false);
      expect(isNonEmptyDictionary('string')).toBe(false);
      expect(isNonEmptyDictionary(123)).toBe(false);
      expect(isNonEmptyDictionary(true)).toBe(false);
    });
  });
});
