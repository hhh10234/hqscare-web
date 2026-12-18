import { describe, expect, it } from 'vitest';
import { PRODUCTION_GRADE_PALETTE } from '../constants/production-summary.constants';
import {
  SEASON_PALETTE_DARK,
  SEASON_PALETTE_LIGHT,
} from '@app/features/monitoring/constants/season-palette.constants';
import { getProductionGradeColor } from './production-grade-palette.util';

describe('production-grade-palette', () => {
  describe('palette constants', () => {
    it('aliases PRODUCTION_GRADE_PALETTE to SEASON_PALETTE_LIGHT', () => {
      expect(PRODUCTION_GRADE_PALETTE).toBe(SEASON_PALETTE_LIGHT);
      expect(PRODUCTION_GRADE_PALETTE).toHaveLength(8);
    });
  });

  describe('getProductionGradeColor', () => {
    it('produces deterministic color identity for string identifiers across multiple invocations', () => {
      const colorA = getProductionGradeColor('grade-premium-01');
      const colorB = getProductionGradeColor('grade-standard-02');
      const colorAAgain = getProductionGradeColor('grade-premium-01');

      expect(colorA).toBe(colorAAgain);
      expect(typeof colorA).toBe('string');
      expect(typeof colorB).toBe('string');
    });

    it('returns first palette color when given empty or falsy identifier', () => {
      expect(getProductionGradeColor('', false)).toBe(SEASON_PALETTE_LIGHT[0]);
      expect(getProductionGradeColor('', true)).toBe(SEASON_PALETTE_DARK[0]);
    });

    it('handles numeric indices safely with absolute modulo', () => {
      expect(getProductionGradeColor(0)).toBe(SEASON_PALETTE_LIGHT[0]);
      expect(getProductionGradeColor(1)).toBe(SEASON_PALETTE_LIGHT[1]);
      expect(getProductionGradeColor(-1)).toBe(SEASON_PALETTE_LIGHT[1]);
      expect(getProductionGradeColor(8)).toBe(SEASON_PALETTE_LIGHT[0]);
      expect(getProductionGradeColor(-2, true)).toBe(SEASON_PALETTE_DARK[2]);
    });

    it('returns colors that belong to SEASON_PALETTE_LIGHT when isDark is false or omitted', () => {
      const sampleGrades = ['GradeA', 'GradeB', 'GradeC', 'OrganicGrade', 0, 3];
      for (const grade of sampleGrades) {
        const color = getProductionGradeColor(grade);
        expect(SEASON_PALETTE_LIGHT).toContain(color);
      }
    });

    it('returns colors that belong to SEASON_PALETTE_DARK when isDark is true', () => {
      const sampleGrades = ['GradeA', 'GradeB', 'GradeC', 'OrganicGrade', 0, 3];
      for (const grade of sampleGrades) {
        const color = getProductionGradeColor(grade, true);
        expect(SEASON_PALETTE_DARK).toContain(color);
      }
    });
  });
});
