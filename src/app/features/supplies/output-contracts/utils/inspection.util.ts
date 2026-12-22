import { DeliveryLotDetailResponse as DeliveryLotDetailDto } from '@api/models';

/**
 * Applies the current lot state and backend PHI decision to the draft quantity.
 * @param lot - Current lot detail.
 * @param accepted - Accepted quantity, or null while invalid.
 * @returns {boolean} Whether the accepted quantity can be submitted.
 */
export function permitsLotInspection(
  lot: DeliveryLotDetailDto | null,
  accepted: number | null,
): boolean {
  return (
    !!lot?.rowVersion &&
    lot.status === 'Received' &&
    (accepted === 0 ||
      (accepted !== null && accepted > 0 && lot.phiAssessment?.permitsAcceptance === true))
  );
}

/** Scale factor of backend decimal(18,4) quantities. */
const QUANTITY_SCALE = 10_000;

/**
 * Checks the QC mass conservation rule `accepted + rejected == delivered` at four decimals,
 * using integer arithmetic so floating point rounding cannot hide or invent a mismatch.
 * @param delivered - Delivered quantity of the lot.
 * @param accepted - Entered accepted quantity, or null when invalid.
 * @param rejected - Entered rejected quantity, or null when invalid.
 * @returns {boolean} Whether both values are present, nonnegative and add up exactly.
 */
export function massBalanced(
  delivered: number,
  accepted: number | null,
  rejected: number | null,
): boolean {
  if (accepted === null || rejected === null || accepted < 0 || rejected < 0) return false;
  const toUnits = (value: number): number => Math.round(value * QUANTITY_SCALE);
  return toUnits(accepted) + toUnits(rejected) === toUnits(delivered);
}

/**
 * Quantity an inspection splits: the weighed quantity, or the declared one for lots inspected before weighing existed.
 * @param lot - Lot being inspected or corrected.
 * @returns {number} Base quantity of the mass balance.
 */
export function inspectedBase(
  lot: Pick<DeliveryLotDetailDto, 'deliveredQuantity' | 'receivedQuantity'>,
): number {
  return lot.receivedQuantity ?? lot.deliveredQuantity;
}

/**
 * Checks that the downgraded, returned and destroyed parts add up to the rejected quantity (GBR-139).
 * @param rejected - Rejected quantity.
 * @param downgraded - Part bought at the substandard price, or null when invalid.
 * @param returned - Part returned to the orchard, or null when invalid.
 * @param destroyed - Part destroyed, or null when invalid.
 * @returns {boolean} Whether all parts are present, nonnegative and add up exactly.
 */
export function dispositionBalanced(
  rejected: number,
  downgraded: number | null,
  returned: number | null,
  destroyed: number | null,
): boolean {
  if (downgraded === null || returned === null || destroyed === null) return false;
  if (downgraded < 0 || returned < 0 || destroyed < 0) return false;
  const toUnits = (value: number): number => Math.round(value * QUANTITY_SCALE);
  return toUnits(downgraded) + toUnits(returned) + toUnits(destroyed) === toUnits(rejected);
}

/** A weighing note is required above 1/20 (5%) of the declared quantity (AMENDMENT-v0.7 §A2). */
const WEIGHING_NOTE_DIVISOR = 20;

/**
 * Whether the weighed quantity differs from the declared one by more than 5% of the declared quantity.
 * @param declared - Declared quantity of the lot.
 * @param received - Weighed quantity.
 * @returns {boolean} True when a weighing note is required; exactly 5% needs none.
 */
export function needsWeighingNote(declared: number, received: number): boolean {
  if (declared <= 0) return false;
  const declaredUnits = Math.round(declared * QUANTITY_SCALE);
  const difference = Math.abs(declaredUnits - Math.round(received * QUANTITY_SCALE));
  return difference * WEIGHING_NOTE_DIVISOR > declaredUnits;
}
