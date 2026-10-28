import { describe, expect, it } from 'vitest';
import { isValidThemeMode } from './theme.util';

describe('theme.util', () => {
  describe('isValidThemeMode', () => {
    it('returns true for light, dark, and system', () => {
      expect(isValidThemeMode('light')).toBe(true);
      expect(isValidThemeMode('dark')).toBe(true);
      expect(isValidThemeMode('system')).toBe(true);
    });

    it('returns false for unknown strings and primitives', () => {
      expect(isValidThemeMode('auto')).toBe(false);
      expect(isValidThemeMode('')).toBe(false);
      expect(isValidThemeMode(null)).toBe(false);
      expect(isValidThemeMode(undefined)).toBe(false);
      expect(isValidThemeMode(123)).toBe(false);
      expect(isValidThemeMode(true)).toBe(false);
      expect(isValidThemeMode({})).toBe(false);
    });
  });
});
