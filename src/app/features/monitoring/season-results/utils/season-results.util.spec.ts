import { CropSeasonFinancialResultsResponse as CropSeasonFinancialResultsDto } from '@api/models/crop-season-financial-results-response';
import {
  costUnavailableReasons,
  formatMoney,
  formatPercent,
  isMarginNegative,
  sharePercent,
} from './season-results.util';

/**
 * Factory helper creating a complete CropSeasonFinancialResultsDto with default values.
 * @param overrides - Optional property overrides for testing.
 * @returns {CropSeasonFinancialResultsDto} Complete financial results DTO.
 */
function makeFinancials(
  overrides: Partial<CropSeasonFinancialResultsDto> = {},
): CropSeasonFinancialResultsDto {
  return {
    directExpenses: 1_000_000,
    estimatedMargin: 5_000_000,
    estimatedOperationalCost: 10_000_000,
    hasInconsistentCostAttribution: false,
    hasUnknownConsumableCost: false,
    hasUnrecordedLaborCost: false,
    recordedLaborCost: 4_000_000,
    recordedRevenue: 15_000_000,
    revenueTransactionCount: 3,
    unrecordedLaborTaskCount: 0,
    verifiedConsumableCost: 5_000_000,
    ...overrides,
  };
}

describe('season-results.util', () => {
  it('formats whole money amounts without decimals in vi and en', () => {
    expect(formatMoney(1234567, 'vi')).toBe('1.234.567');
    expect(formatMoney(1234567, 'en')).toBe('1,234,567');
    expect(formatMoney(0, 'vi')).toBe('0');
    expect(formatMoney(0, 'en')).toBe('0');
  });

  it('formats fractional money amounts with exactly two decimals', () => {
    expect(formatMoney(1234.5, 'vi')).toBe('1.234,50');
    expect(formatMoney(1234.5, 'en')).toBe('1,234.50');
    expect(formatMoney(24380250.75, 'vi')).toBe('24.380.250,75');
  });

  it('keeps the sign of negative money amounts', () => {
    expect(formatMoney(-7350000, 'vi')).toMatch(/^[-−]7\.350\.000$/);
  });

  it('formats percentages with two decimals and a percent sign', () => {
    expect(formatPercent(33.333, 'vi')).toBe('33,33 %');
    expect(formatPercent(50, 'vi')).toBe('50,00 %');
    expect(formatPercent(50, 'en')).toBe('50.00 %');
  });

  it('computes a share percentage rounded to two decimals', () => {
    expect(sharePercent(1, 3)).toBe(33.33);
    expect(sharePercent(700, 12450.5)).toBe(5.62);
  });

  it('returns a zero share when the total is zero or negative', () => {
    expect(sharePercent(5, 0)).toBe(0);
    expect(sharePercent(5, -1)).toBe(0);
  });

  it('returns no reason when the cost estimate is available', () => {
    const financials = makeFinancials({
      estimatedOperationalCost: 10_000_000,
      hasUnknownConsumableCost: true,
      hasInconsistentCostAttribution: true,
    });
    expect(costUnavailableReasons(financials)).toEqual([]);
  });

  it('returns the unknown material cost reason', () => {
    const financials = makeFinancials({
      estimatedOperationalCost: null,
      hasUnknownConsumableCost: true,
      hasInconsistentCostAttribution: false,
    });
    expect(costUnavailableReasons(financials)).toEqual(['unknownConsumableCost']);
  });

  it('returns the inconsistent attribution reason', () => {
    const financials = makeFinancials({
      estimatedOperationalCost: null,
      hasUnknownConsumableCost: false,
      hasInconsistentCostAttribution: true,
    });
    expect(costUnavailableReasons(financials)).toEqual(['inconsistentAttribution']);
  });

  it('returns both reasons in display order', () => {
    const financials = makeFinancials({
      estimatedOperationalCost: null,
      hasUnknownConsumableCost: true,
      hasInconsistentCostAttribution: true,
    });
    expect(costUnavailableReasons(financials)).toEqual([
      'unknownConsumableCost',
      'inconsistentAttribution',
    ]);
  });

  it('returns the generic reason when the estimate is null without flags', () => {
    const financials = makeFinancials({
      estimatedOperationalCost: null,
      hasUnknownConsumableCost: false,
      hasInconsistentCostAttribution: false,
    });
    expect(costUnavailableReasons(financials)).toEqual(['generic']);
  });

  it('detects a negative margin and ignores null or positive margins', () => {
    expect(isMarginNegative(makeFinancials({ estimatedMargin: -500 }))).toBe(true);
    expect(isMarginNegative(makeFinancials({ estimatedMargin: 0 }))).toBe(false);
    expect(isMarginNegative(makeFinancials({ estimatedMargin: 500 }))).toBe(false);
    expect(isMarginNegative(makeFinancials({ estimatedMargin: null }))).toBe(false);
  });
});
