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
    progress: {
      totalItemsCount: 2,
      fulfilledItemsCount: 1,
      items: [
        {
          contractItemId: 'contract-item-kg',
          fruitTypeId: 'fruit-1',
          varietyId: null,
          qualityCriteria: 'VietGAP',
          unitId: 'unit-kg',
          unitName: 'kg',
          requiredQuantity: 10000,
          acceptedQuantity: 4500,
          shortfallQuantity: 5500,
          deliveryDeadline: '2026-06-30',
        },
        {
          contractItemId: 'contract-item-box',
          fruitTypeId: 'fruit-1',
          varietyId: null,
          qualityCriteria: 'Sealed boxes',
          unitId: 'unit-box',
          unitName: 'thùng',
          requiredQuantity: 20,
          acceptedQuantity: 30,
          shortfallQuantity: 0,
          deliveryDeadline: '2026-06-30',
        },
      ],
    },
    contractCode: 'HQS-2026-CONT-01',
    deliveryDeadline: '2026-06-30T00:00:00Z',
    id,
    status: 'Active',
    ...overrides,
  };
}
