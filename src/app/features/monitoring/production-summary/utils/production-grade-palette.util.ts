import {
  SEASON_PALETTE_DARK,
  SEASON_PALETTE_LIGHT,
} from '@app/features/monitoring/constants/season-palette.constants';

/**
 * Retrieves a stable accessible color for a harvest grade by entity identity and theme.
 * Uses deterministic string hashing so that an entity's color remains stable
 * regardless of sorting, filtering, or preview/published changes.
 *
 * @param {string | number} idOrIndex - Harvest grade identifier or fallback index.
 * @param {boolean} [isDark=false] - Whether dark mode is currently active.
 * @returns {string} Hex color token.
 */
export function getProductionGradeColor(idOrIndex: string | number, isDark = false): string {
  const palette = isDark ? SEASON_PALETTE_DARK : SEASON_PALETTE_LIGHT;
  if (typeof idOrIndex === 'number') {
    return palette[Math.abs(idOrIndex) % palette.length];
  }
  if (!idOrIndex) {
    return palette[0];
  }
  let hash = 0;
  for (let i = 0; i < idOrIndex.length; i++) {
    hash = (hash << 5) - hash + idOrIndex.charCodeAt(i);
    hash |= 0;
  }
  return palette[Math.abs(hash) % palette.length];
}
