import type { SafeInventoryItemDetailResponse as SafeInventoryItemDetailDto } from '@api/models';

/**
 * Creates a valid SafeInventoryItemDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the InventoryItem payload.
 * @returns {SafeInventoryItemDetailDto} Fully formed InventoryItem detail DTO fixture.
 */
export function createInventoryItemBranch(
  id: string,
  overrides?: Partial<SafeInventoryItemDetailDto>,
): SafeInventoryItemDetailDto {
  return {
    availableQuantity: 50,
    id,
    itemName: 'NPK Fertilizer 20-20-15',
    itemType: 'Fertilizer',
    onHandQuantity: 60,
    reservedQuantity: 10,
    unitName: 'kg',
    ...overrides,
  };
}
