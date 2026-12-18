import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { MaterialConsumptionRowResponse as MaterialConsumptionRowDto } from '@api/models/material-consumption-row-response';
import {
  MATERIAL_CONSUMPTION_DEFAULT_FILTER,
  MATERIAL_UNKNOWN_COST_LABEL,
} from '../constants/material-consumption.constants';
import { MaterialConsumptionFilter } from '../models/material-consumption.model';
import {
  buildMaterialConsumptionQuery,
  hasActiveFilter,
  toItemOptions,
  toSeasonFilterOptions,
  unknownCostLabel,
  validateMaterialConsumptionRange,
} from './material-consumption.util';

/**
 * Builds a complete consumption row for tests.
 * @param overrides - Fields to replace in the default row.
 * @returns {MaterialConsumptionRowDto} Generated row fixture.
 */
function makeRow(overrides: Partial<MaterialConsumptionRowDto> = {}): MaterialConsumptionRowDto {
  return {
    estimatedCost: 10,
    hasUnknownCostBasis: false,
    inputProductId: null,
    inventoryItemId: 'item',
    itemName: 'Item',
    itemStatus: 'Active',
    quantityUsed: 2,
    stockUnitCode: 'kg',
    stockUnitId: 'unit',
    stockUnitName: 'kg',
    taskCount: 1,
    unknownCostQuantity: 0,
    ...overrides,
  };
}

/**
 * Builds a complete inventory item for tests.
 * @param overrides - Fields to replace in the default item.
 * @returns {InventoryItemDto} Generated item fixture.
 */
function makeItem(overrides: Partial<InventoryItemDto> = {}): InventoryItemDto {
  return {
    availableQuantity: 0,
    conversionFactor: 1,
    damagedQuantity: 0,
    id: 'item',
    inputProductId: null,
    inputProductName: null,
    itemName: 'Item',
    itemType: 'ConsumableMaterial',
    lostQuantity: 0,
    onHandQuantity: 0,
    orchardId: 'orchard',
    purchasePackage: null,
    purchasePackageUnitId: null,
    purchasePackageUnitName: null,
    conversionFactorLocked: false,
    reservedQuantity: 0,
    retiredQuantity: 0,
    rowVersion: 'version',
    status: 'Active',
    stockUnitId: 'unit',
    stockUnitName: 'kg',
    weightedAverageCost: null,
    ...overrides,
  };
}

/**
 * Builds a crop season for tests.
 * @param overrides - Fields to replace in the default season.
 * @returns {CropSeasonSummaryDto} Generated season fixture.
 */
function makeSeason(overrides: Partial<CropSeasonSummaryDto> = {}): CropSeasonSummaryDto {
  return { id: 'season', seasonName: 'Spring', zoneName: 'North', ...overrides };
}

describe('material consumption utilities', () => {
  it('buildMaterialConsumptionQuery omits null filters and converts the page index', () => {
    expect(
      buildMaterialConsumptionQuery('orchard', MATERIAL_CONSUMPTION_DEFAULT_FILTER, 2, 12),
    ).toEqual({ orchardId: 'orchard', pageNumber: 3, pageSize: 12 });
  });
  it('buildMaterialConsumptionQuery sends every filter that is set', () => {
    const filter: MaterialConsumptionFilter = {
      zoneId: 'zone',
      cropSeasonId: 'season',
      inventoryItemId: 'item',
      fromDate: '2026-01-01',
      toDate: '2026-12-31',
    };
    expect(buildMaterialConsumptionQuery('orchard', filter, 0, 25)).toEqual({
      orchardId: 'orchard',
      pageNumber: 1,
      pageSize: 25,
      ...filter,
    });
  });
  it('validateMaterialConsumptionRange accepts no dates, a single date and equal dates', () => {
    for (const dates of [
      {},
      { fromDate: '2000-01-01' },
      { toDate: '2100-12-31' },
      { fromDate: '2026-01-01', toDate: '2026-01-01' },
    ])
      expect(
        validateMaterialConsumptionRange({ ...MATERIAL_CONSUMPTION_DEFAULT_FILTER, ...dates }),
      ).toBeNull();
  });
  it('validateMaterialConsumptionRange rejects out-of-range dates and an end before the start', () => {
    for (const fromDate of ['1999-12-31', '2101-01-01'])
      expect(
        validateMaterialConsumptionRange({ ...MATERIAL_CONSUMPTION_DEFAULT_FILTER, fromDate }),
      ).toBe('The start date must be between 01/01/2000 and 31/12/2100.');
    for (const toDate of ['1999-12-31', '2101-01-01'])
      expect(
        validateMaterialConsumptionRange({ ...MATERIAL_CONSUMPTION_DEFAULT_FILTER, toDate }),
      ).toBe('The end date must be between 01/01/2000 and 31/12/2100.');
    expect(
      validateMaterialConsumptionRange({
        ...MATERIAL_CONSUMPTION_DEFAULT_FILTER,
        fromDate: '2026-02-01',
        toDate: '2026-01-31',
      }),
    ).toBe('The end date must be on or after the start date.');
  });
  it('hasActiveFilter is false for the default filter and true for any single filter', () => {
    expect(hasActiveFilter(MATERIAL_CONSUMPTION_DEFAULT_FILTER)).toBe(false);
    for (const key of ['zoneId', 'cropSeasonId', 'inventoryItemId', 'fromDate', 'toDate'])
      expect(hasActiveFilter({ ...MATERIAL_CONSUMPTION_DEFAULT_FILTER, [key]: 'value' })).toBe(
        true,
      );
  });
  it('toItemOptions keeps consumable materials only and marks retired ones', () => {
    expect(
      toItemOptions([
        makeItem({ id: 'a' }),
        makeItem({ id: 'tool', itemType: 'ReusableTool' }),
        makeItem({ id: 'b', itemName: 'Retired', status: 'Retired' }),
      ]),
    ).toEqual([
      { id: 'a', name: 'Item', retired: false },
      { id: 'b', name: 'Retired', retired: true },
    ]);
  });
  it('toSeasonFilterOptions skips seasons without an id and joins season and zone names', () => {
    expect(
      toSeasonFilterOptions([
        makeSeason(),
        makeSeason({ id: '' }),
        { seasonName: 'No id' },
        makeSeason({ id: 'b', zoneName: undefined }),
        makeSeason({ id: 'c', seasonName: undefined }),
      ]),
    ).toEqual([
      { id: 'season', text: 'Spring · North' },
      { id: 'b', text: 'Spring' },
      { id: 'c', text: '—' },
    ]);
  });
  it('unknownCostLabel returns the unknown quantity and unit only when the cost basis is unknown', () => {
    expect(unknownCostLabel(makeRow())).toBeNull();
    expect(
      unknownCostLabel(
        makeRow({ hasUnknownCostBasis: true, unknownCostQuantity: 0.125, stockUnitName: 'litre' }),
      ),
    ).toEqual({ key: MATERIAL_UNKNOWN_COST_LABEL, quantity: 0.125, unit: 'litre' });
  });
});
