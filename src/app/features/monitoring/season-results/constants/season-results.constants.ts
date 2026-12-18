import { CostUnavailableReason } from '../models/season-results.model';

/** Fraction digits shown for percentages (BE rounds to 2). */
export const SEASON_RESULTS_PERCENT_FRACTION_DIGITS = 2;

/** Fraction digits shown for money amounts that are not whole numbers. */
export const SEASON_RESULTS_MONEY_FRACTION_DIGITS = 2;

/** English i18n keys explaining why the cost estimate is unavailable (D7). */
export const COST_UNAVAILABLE_REASON_LABELS: Readonly<Record<CostUnavailableReason, string>> = {
  unknownConsumableCost: 'some materials have no cost basis',
  inconsistentAttribution: 'some costs are linked to conflicting crop seasons',
  generic: 'cost data is incomplete',
};
