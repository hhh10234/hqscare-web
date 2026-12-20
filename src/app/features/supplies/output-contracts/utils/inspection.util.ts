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
    lot.status === 'Delivered' &&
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
