import type { SafeSupplementaryRequestDetailResponse as SafeSupplementaryRequestDetailDto } from '@api/models';

/**
 * Creates a valid SafeSupplementaryRequestDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the SupplementaryRequest payload.
 * @returns {SafeSupplementaryRequestDetailDto} Fully formed SupplementaryRequest detail DTO fixture.
 */
export function createSupplementaryRequestBranch(
  id: string,
  overrides?: Partial<SafeSupplementaryRequestDetailDto>,
): SafeSupplementaryRequestDetailDto {
  return {
    additionalQuantity: 500,
    id,
    memberOrchardId: 'orchard-member-01',
    reason: 'Supplementary fertilizer for rainy season care',
    requestCode: 'REQ-SUPP-2026-001',
    status: 'PendingApproval',
    ...overrides,
  };
}
