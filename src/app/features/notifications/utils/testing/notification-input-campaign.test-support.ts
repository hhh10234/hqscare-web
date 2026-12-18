import type {
  SafeCampaignItemDetailResponse as SafeCampaignItemDetailDto,
  SafeInputCampaignDetailResponse as SafeInputCampaignDetailDto,
} from '@api/models';

/**
 * Creates a valid SafeCampaignItemDetailDto fixture with exact generated fields.
 *
 * @param campaignItemId - Unique identifier for the campaign item.
 * @param overrides - Optional property overrides for the item payload.
 * @returns {SafeCampaignItemDetailDto} Fully formed campaign item DTO fixture.
 */
export function createCampaignItem(
  campaignItemId: string,
  overrides?: Partial<SafeCampaignItemDetailDto>,
): SafeCampaignItemDetailDto {
  return {
    allocatedQuantity: 10,
    campaignItemId,
    confirmedReceivedQuantity: 10,
    handedOverQuantity: 10,
    productName: 'Organic Compost Fertilizer',
    purchasedQuantity: 10,
    requestedQuantity: 10,
    supplierReceivedQuantity: 10,
    unitName: 'bag',
    ...overrides,
  };
}

/**
 * Creates a valid SafeInputCampaignDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the InputCampaign payload.
 * @returns {SafeInputCampaignDetailDto} Fully formed InputCampaign detail DTO fixture.
 */
export function createInputCampaignBranch(
  id: string,
  overrides?: Partial<SafeInputCampaignDetailDto>,
): SafeInputCampaignDetailDto {
  return {
    campaignName: 'Spring 2026 Cooperative Input Procurement',
    endDate: '2026-03-31T23:59:59Z',
    id,
    items: [createCampaignItem('item-01')],
    itemsCount: 1,
    startDate: '2026-01-01T00:00:00Z',
    status: 'Active',
    ...overrides,
  };
}
