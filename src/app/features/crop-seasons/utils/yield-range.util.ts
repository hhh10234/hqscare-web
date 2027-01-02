import { YieldOutlook } from '@api/models/yield-outlook';

/** What a poor and what a good season would give, in kilograms. */
export interface YieldRange {
  readonly lowKg: number;
  readonly highKg: number;
}

/**
 * Previews the range the server will store for an estimate (GBR-153): "less" and "more" move the previous season by the
 * margin, the range is the same margin each way, and only round figures are shown.
 * @param previousKg - What earlier seasons gave.
 * @param outlook - How this season compares with them.
 * @param marginPercent - Margin the server uses.
 * @returns {YieldRange} Range in kilograms.
 */
export function previewYieldRange(
  previousKg: number,
  outlook: YieldOutlook,
  marginPercent: number,
): YieldRange {
  const margin = marginPercent / 100;
  const factor = outlook === 'Less' ? 1 - margin : outlook === 'More' ? 1 + margin : 1;
  const middle = previousKg * factor;
  const step = middle >= 1000 ? 100 : middle >= 100 ? 10 : 1;
  /**
   * Rounds to the step of the estimate.
   * @param kg - Exact quantity.
   * @returns {number} Round quantity.
   */
  const round = (kg: number): number => Math.round(Number((kg / step).toFixed(6))) * step;
  return { lowKg: round(middle * (1 - margin)), highKg: round(middle * (1 + margin)) };
}
