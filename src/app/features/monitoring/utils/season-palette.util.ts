import { SEASON_PALETTE_DARK, SEASON_PALETTE_LIGHT } from '../constants/season-palette.constants';

/**
 * Maps an index or season ID to a stable color from the validated palette.
 * Uses deterministic string hashing so that an entity's color remains stable
 * regardless of sorting, filtering, or reordering.
 *
 * @param {number | string} indexOrId - Season index or unique identifier.
 * @param {boolean} [isDark=false] - Whether dark mode is currently active.
 * @returns {string} Hex color string.
 */
export function getSeasonColor(indexOrId: number | string, isDark = false): string {
  const palette = isDark ? SEASON_PALETTE_DARK : SEASON_PALETTE_LIGHT;
  if (typeof indexOrId === 'number') {
    return palette[Math.abs(indexOrId) % palette.length];
  }
  let hash = 0;
  for (let i = 0; i < indexOrId.length; i++) {
    hash = (hash << 5) - hash + indexOrId.charCodeAt(i);
    hash |= 0;
  }
  return palette[Math.abs(hash) % palette.length];
}
