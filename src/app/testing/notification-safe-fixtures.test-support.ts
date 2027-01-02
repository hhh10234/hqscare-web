import type {
  SafeCampaignItemDetailResponse as SafeCampaignItemDetailDto,
  SafeCareTaskDetailResponse as SafeCareTaskDetailDto,
  SafeCropSeasonDetailResponse as SafeCropSeasonDetailDto,
  SafeExpectedCareDetailResponse as SafeExpectedCareDetailDto,
  SafeFindingDetailResponse as SafeFindingDetailDto,
  SafeInputCampaignDetailResponse as SafeInputCampaignDetailDto,
  SafeInventoryItemDetailResponse as SafeInventoryItemDetailDto,
  SafeOutputContractDetailResponse as SafeOutputContractDetailDto,
  SafeSeasonProductionSummaryDetailResponse as SafeSeasonProductionSummaryDetailDto,
  SafeSupplementaryRequestDetailResponse as SafeSupplementaryRequestDetailDto,
} from '@api/models';

/**
 * Creates a valid SafeCareTaskDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the CareTask payload.
 * @returns {SafeCareTaskDetailDto} Fully formed CareTask detail DTO fixture.
 */
export function createCareTaskBranch(
  id: string,
  overrides?: Partial<SafeCareTaskDetailDto>,
): SafeCareTaskDetailDto {
  return {
    detailCollectionLimit: 100,
    executionDate: '2026-11-10T08:00:00Z',
    id,
    materials: [],
    materialsCount: 3,
    priority: 'High',
    status: 'Scheduled',
    targetPlantId: null,
    targetPlantIds: [],
    targetPlantsCount: 0,
    targetRowId: null,
    targetScope: 'WholeOrchard',
    targetZoneId: null,
    taskName: 'Pruning Apple Trees',
    totalLaborCost: 150000,
    workInstructions: null,
    ...overrides,
  };
}

/**
 * Creates a valid SafeCropSeasonDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the CropSeason payload.
 * @returns {SafeCropSeasonDetailDto} Fully formed CropSeason detail DTO fixture.
 */
export function createCropSeasonBranch(
  id: string,
  overrides?: Partial<SafeCropSeasonDetailDto>,
): SafeCropSeasonDetailDto {
  return {
    endDate: null,
    id,
    seasonName: 'Spring 2026',
    startDate: '2026-03-01T00:00:00Z',
    status: 'InHarvest',
    zoneId: 'zone-101',
    zoneName: 'North Zone',
    ...overrides,
  };
}

/**
 * Creates a valid SafeExpectedCareDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the ExpectedCare payload.
 * @returns {SafeExpectedCareDetailDto} Fully formed ExpectedCare detail DTO fixture.
 */
export function createExpectedCareBranch(
  id: string,
  overrides?: Partial<SafeExpectedCareDetailDto>,
): SafeExpectedCareDetailDto {
  return {
    careType: 'PestControl',
    complianceStatus: 'Planned',
    dueWindowStart: '2026-11-14',
    dueWindowEnd: '2026-11-16',
    enforcementLevel: 'Mandatory',
    occurrenceNumber: 1,
    linkedCareTaskId: null,
    linkedCareTaskStatus: null,
    cropSeasonId: 'season-101',
    expectedDate: '2026-11-15T00:00:00Z',
    id,
    stageName: 'Flowering',
    ...overrides,
  };
}

/**
 * Creates a valid SafeFindingDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the Finding payload.
 * @returns {SafeFindingDetailDto} Fully formed Finding detail DTO fixture.
 */
export function createFindingBranch(
  id: string,
  overrides?: Partial<SafeFindingDetailDto>,
): SafeFindingDetailDto {
  return {
    affectedScope: 'Zone A - Row 3',
    description: 'Aphid infestation detected on leaves',
    id,
    notes: 'Requires targeted spraying',
    observationDate: '2026-11-05T09:30:00Z',
    status: 'Investigating',
    ...overrides,
  };
}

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
      totalItemsCount: 1,
      fulfilledItemsCount: 0,
      items: [
        {
          contractItemId: 'contract-item-1',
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
      ],
    },
    contractCode: 'HQS-2026-CONT-01',
    deliveryDeadline: '2026-06-30T00:00:00Z',
    id,
    status: 'Active',
    ...overrides,
  };
}

/**
 * Creates a valid SafeSeasonProductionSummaryDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the SeasonProductionSummary payload.
 * @returns {SafeSeasonProductionSummaryDetailDto} Fully formed SeasonProductionSummary detail DTO fixture.
 */
export function createSeasonProductionSummaryBranch(
  id: string,
  overrides?: Partial<SafeSeasonProductionSummaryDetailDto>,
): SafeSeasonProductionSummaryDetailDto {
  return {
    cropSeasonId: 'crop-season-sps-2026',
    id,
    publishedAt: '2026-06-30T10:00:00Z',
    seasonName: 'Export Durian Season 2026',
    totalYieldKg: 20000,
    ...overrides,
  };
}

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
