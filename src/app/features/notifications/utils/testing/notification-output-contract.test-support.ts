import type { SafeOutputContractDetailResponse as SafeOutputContractDetailDto } from '@api/models';

/**
 * Creates a valid SafeOutputContractDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the OutputContract payload.
 * @returns {SafeOutputContractDetailDto} Fully formed OutputContract detail DTO fixture.
 */
export function createOutputContractBranch(
  id: string,
  overrides?: Partial<SafeOutputContractDetailDto>,
): SafeOutputContractDetailDto {
  return {
    acceptedQuantity: 4500,
    contractCode: 'HQS-2026-CONT-01',
    deliveryDeadline: '2026-06-30T00:00:00Z',
    id,
    status: 'Active',
    totalQuantity: 10000,
    ...overrides,
  };
}
