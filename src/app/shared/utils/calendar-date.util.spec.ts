import { describe, expect, it } from 'vitest';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from './calendar-date.util';

describe('calendar-date.util', () => {
  it('records process timezone offset metadata without failing', () => {
    const offsetMinutes = new Date().getTimezoneOffset();
    // In UTC+7 (Vietnam), timezone offset is -420 minutes.
    expect(typeof offsetMinutes).toBe('number');
  });

  describe('isValidCalendarDateString', () => {
    it('returns true for valid YYYY-MM-DD strings', () => {
      expect(isValidCalendarDateString('2026-10-24')).toBe(true);
      expect(isValidCalendarDateString('2024-02-29')).toBe(true); // Leap year
      expect(isValidCalendarDateString('2000-01-01')).toBe(true);
    });

    it('returns false for invalid calendar dates and non-existent days', () => {
      expect(isValidCalendarDateString('2025-02-29')).toBe(false); // Non-leap year
      expect(isValidCalendarDateString('2026-02-31')).toBe(false); // Non-existent date
      expect(isValidCalendarDateString('2026-04-31')).toBe(false); // April has 30 days
      expect(isValidCalendarDateString('2026-13-01')).toBe(false); // Invalid month
      expect(isValidCalendarDateString('2026-00-10')).toBe(false); // Zero month
      expect(isValidCalendarDateString('2026-05-00')).toBe(false); // Zero day
    });

    it('returns false for malformed or non-string inputs', () => {
      expect(isValidCalendarDateString('')).toBe(false);
      expect(isValidCalendarDateString('abc')).toBe(false);
      expect(isValidCalendarDateString('2026/10/24')).toBe(false);
      expect(isValidCalendarDateString('24-10-2026')).toBe(false);
      expect(isValidCalendarDateString('2026-1-1')).toBe(false);
      expect(isValidCalendarDateString(null)).toBe(false);
      expect(isValidCalendarDateString(undefined)).toBe(false);
      expect(isValidCalendarDateString(12345)).toBe(false);
      expect(isValidCalendarDateString({})).toBe(false);
    });
  });

  describe('formatLocalDate', () => {
    it('formats Date to YYYY-MM-DD using local time', () => {
      const date = new Date(2026, 9, 24, 15, 30, 0); // Month index 9 = October
      expect(formatLocalDate(date)).toBe('2026-10-24');
    });

    it('formats local midnight Date without UTC timezone drift', () => {
      const midnight = new Date(2026, 9, 24, 0, 0, 0, 0);
      expect(formatLocalDate(midnight)).toBe('2026-10-24');
    });

    it('pads single-digit month and day with zero', () => {
      const date = new Date(2026, 0, 5, 8, 0, 0); // Month index 0 = January
      expect(formatLocalDate(date)).toBe('2026-01-05');
    });

    it('returns null for null, undefined, or invalid Date instances', () => {
      expect(formatLocalDate(null)).toBeNull();
      expect(formatLocalDate(undefined)).toBeNull();
      expect(formatLocalDate(new Date(NaN))).toBeNull();
    });
  });

  describe('parseLocalDate', () => {
    it('parses valid YYYY-MM-DD into a Date instance at local midnight', () => {
      const date = parseLocalDate('2026-10-24');
      expect(date).not.toBeNull();
      if (date !== null) {
        expect(date.getFullYear()).toBe(2026);
        expect(date.getMonth()).toBe(9); // October
        expect(date.getDate()).toBe(24);
        expect(date.getHours()).toBe(0);
        expect(date.getMinutes()).toBe(0);
        expect(date.getSeconds()).toBe(0);
        expect(date.getMilliseconds()).toBe(0);
      }
    });

    it('returns null for invalid or unparseable calendar dates', () => {
      expect(parseLocalDate('2026-02-31')).toBeNull();
      expect(parseLocalDate('invalid')).toBeNull();
      expect(parseLocalDate('')).toBeNull();
      expect(parseLocalDate(null)).toBeNull();
      expect(parseLocalDate(undefined)).toBeNull();
    });
  });

  describe('compareCalendarDates', () => {
    it('correctly compares two YYYY-MM-DD strings', () => {
      expect(compareCalendarDates('2026-10-20', '2026-10-24')).toBeLessThan(0);
      expect(compareCalendarDates('2026-10-24', '2026-10-24')).toBe(0);
      expect(compareCalendarDates('2026-10-25', '2026-10-24')).toBeGreaterThan(0);
    });
  });
});
