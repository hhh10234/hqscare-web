import { describe, expect, it } from 'vitest';
import {
  SEASON_PALETTE,
  SEASON_PALETTE_DARK,
  SEASON_PALETTE_LIGHT,
} from '../constants/season-palette.constants';
import { getSeasonColor } from './season-palette.util';

describe('season-palette', () => {
  describe('palette constants', () => {
    it('defines exactly 8 distinct colors in light palette', () => {
      expect(SEASON_PALETTE_LIGHT).toHaveLength(8);
      const uniqueColors = new Set(SEASON_PALETTE_LIGHT);
      expect(uniqueColors.size).toBe(8);
      for (const color of SEASON_PALETTE_LIGHT) {
        expect(color).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    });

    it('defines exactly 8 distinct colors in dark palette', () => {
      expect(SEASON_PALETTE_DARK).toHaveLength(8);
      const uniqueColors = new Set(SEASON_PALETTE_DARK);
      expect(uniqueColors.size).toBe(8);
      for (const color of SEASON_PALETTE_DARK) {
        expect(color).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    });

    it('aliases SEASON_PALETTE to SEASON_PALETTE_LIGHT', () => {
      expect(SEASON_PALETTE).toBe(SEASON_PALETTE_LIGHT);
    });
  });

  describe('getSeasonColor', () => {
    it('produces deterministic color identity for string identifiers under reorder and multiple invocations', () => {
      const color1 = getSeasonColor('season-orchard-01');
      const color2 = getSeasonColor('season-orchard-02');
      const color1Again = getSeasonColor('season-orchard-01');

      expect(color1).toBe(color1Again);
      expect(typeof color1).toBe('string');
      expect(typeof color2).toBe('string');
    });

    it('handles negative numeric indices safely via absolute modulo', () => {
      expect(getSeasonColor(-1)).toBe(getSeasonColor(1));
      expect(getSeasonColor(-8)).toBe(getSeasonColor(0));
      expect(getSeasonColor(-3, true)).toBe(getSeasonColor(3, true));
    });

    it('returns colors that belong to SEASON_PALETTE_LIGHT when isDark is false or omitted', () => {
      const sampleIds = ['season-1', 'season-2', 'orchard-alpha', 'test-uuid', 0, 1, 5, 12];
      for (const id of sampleIds) {
        const color = getSeasonColor(id, false);
        expect(SEASON_PALETTE_LIGHT).toContain(color);
      }

      // Default parameter test
      expect(SEASON_PALETTE_LIGHT).toContain(getSeasonColor('default-check'));
    });

    it('returns colors that belong to SEASON_PALETTE_DARK when isDark is true', () => {
      const sampleIds = ['season-1', 'season-2', 'orchard-alpha', 'test-uuid', 0, 1, 5, 12];
      for (const id of sampleIds) {
        const color = getSeasonColor(id, true);
        expect(SEASON_PALETTE_DARK).toContain(color);
      }
    });
  });
});
