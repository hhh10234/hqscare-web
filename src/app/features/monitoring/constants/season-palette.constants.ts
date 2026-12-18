/**
 * Reference validated 8-color categorical palette (Light mode).
 * Clears all lightness, chroma, CVD, and normal-vision gates.
 */
export const SEASON_PALETTE_LIGHT: readonly string[] = [
  '#2a78d6', // Blue
  '#eb6834', // Orange
  '#1baf7a', // Aqua
  '#eda100', // Yellow
  '#e87ba4', // Magenta
  '#008300', // Green
  '#6250d6', // Violet
  '#e34948', // Red
];

/**
 * Reference validated 8-color categorical palette (Dark mode).
 * Clears all dark-band lightness, chroma, CVD, and contrast gates.
 */
export const SEASON_PALETTE_DARK: readonly string[] = [
  '#3987e5', // Blue
  '#d95926', // Orange
  '#199e70', // Aqua
  '#c98500', // Yellow
  '#d55181', // Magenta
  '#0ca30c', // Green
  '#9085e9', // Violet
  '#e66767', // Red
];

/**
 * Default alias for backward compatibility.
 */
export const SEASON_PALETTE: readonly string[] = SEASON_PALETTE_LIGHT;
