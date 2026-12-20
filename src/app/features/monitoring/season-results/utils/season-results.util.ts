import { CropSeasonFinancialResultsResponse as CropSeasonFinancialResultsDto } from '@api/models/crop-season-financial-results-response';
import {
  SEASON_RESULTS_MONEY_FRACTION_DIGITS,
  SEASON_RESULTS_PERCENT_FRACTION_DIGITS,
} from '../constants/season-results.constants';
import { CostUnavailableReason } from '../models/season-results.model';

/**
 * Resolves the locale identifier for formatting from the application language.
 * @param lang - Current language code ('vi' or other).
 * @returns {string} Locale identifier ('vi-VN' or 'en-US').
 */
function localeOf(lang: string): string {
  return lang === 'vi' ? 'vi-VN' : 'en-US';
}

/**
 * Formats a numeric monetary amount without a currency symbol.
 * Whole integers are formatted without fraction digits, while fractional amounts use two fraction digits.
 * @param value - Numeric monetary amount.
 * @param lang - Current language code ('vi' or other).
 * @returns {string} Formatted number string.
 */
export function formatMoney(value: number, lang: string): string {
  const fractionDigits = Number.isInteger(value) ? 0 : SEASON_RESULTS_MONEY_FRACTION_DIGITS;
  return new Intl.NumberFormat(localeOf(lang), {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/**
 * Formats a percentage value with exactly two fraction digits and appends a percent sign.
 * @param value - Percentage number.
 * @param lang - Current language code ('vi' or other).
 * @returns {string} Formatted percentage string with percent symbol.
 */
export function formatPercent(value: number, lang: string): string {
  const formattedNumber = new Intl.NumberFormat(localeOf(lang), {
    minimumFractionDigits: SEASON_RESULTS_PERCENT_FRACTION_DIGITS,
    maximumFractionDigits: SEASON_RESULTS_PERCENT_FRACTION_DIGITS,
  }).format(value);
  return `${formattedNumber} %`;
}

/**
 * Computes the percentage share of a mass quantity against the total yield, rounded to two decimal places.
 * @param kg - Mass quantity in kilograms.
 * @param totalKg - Total yield mass in kilograms.
 * @returns {number} Share percentage rounded to two decimals, or 0 if totalKg is non-positive.
 */
export function sharePercent(kg: number, totalKg: number): number {
  if (totalKg <= 0) {
    return 0;
  }
  return Math.round((kg / totalKg) * 10_000) / 100;
}

/**
 * Evaluates reasons why estimated operational costs and margins are unavailable.
 * @param f - Financial results data transfer object.
 * @returns {CostUnavailableReason[]} Ordered list of reasons, or an empty array if cost is available.
 */
export function costUnavailableReasons(f: CropSeasonFinancialResultsDto): CostUnavailableReason[] {
  if (f.estimatedOperationalCost !== null) {
    return [];
  }
  const reasons: CostUnavailableReason[] = [];
  if (f.hasUnknownConsumableCost) {
    reasons.push('unknownConsumableCost');
  }
  if (f.hasInconsistentCostAttribution) {
    reasons.push('inconsistentAttribution');
  }
  if (reasons.length === 0) {
    reasons.push('generic');
  }
  return reasons;
}

/**
 * Determines whether the estimated financial margin is strictly negative.
 * @param f - Financial results data transfer object.
 * @returns {boolean} True if estimated margin is present and negative, otherwise false.
 */
export function isMarginNegative(f: CropSeasonFinancialResultsDto): boolean {
  return f.estimatedMargin !== null && f.estimatedMargin < 0;
}
