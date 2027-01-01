/** Answer to "can the cooperative take this order?" (GBR-164). */
export type OrderAnswer = 'enough' | 'risky' | 'short';

/** What can still be promised by a day, between a poor and a good season. */
export interface AvailableRange {
  readonly availableLowKg: number;
  readonly availableHighKg: number;
}

/** The answer with what would be missing: in a poor season when risky, even in a good one when short. */
export interface OrderAdvice {
  readonly answer: OrderAnswer;
  readonly missingKg: number;
  /** Whether the missing quantity includes goods already promised to other buyers. */
  readonly overbooked: boolean;
}

/**
 * Compares an order with what can still be promised.
 * @param neededKg - Ordered quantity in kilograms.
 * @param available - Range that can still be promised by the delivery day.
 * @returns {OrderAdvice} Answer and missing quantity.
 */
export function adviseOrder(neededKg: number, available: AvailableRange): OrderAdvice {
  const { availableLowKg, availableHighKg } = available;
  if (neededKg <= availableLowKg) return { answer: 'enough', missingKg: 0, overbooked: false };
  const answer = neededKg <= availableHighKg ? 'risky' : 'short';
  const limit = answer === 'risky' ? availableLowKg : availableHighKg;
  return { answer, missingKg: neededKg - limit, overbooked: limit < 0 };
}

/**
 * Turns kilograms into tonnes for display; a shortage is shown as nothing left.
 * @param kg - Quantity in kilograms.
 * @returns {number} Tonnes, never negative.
 */
export function toTonnes(kg: number): number {
  return Math.max(0, kg) / 1000;
}
