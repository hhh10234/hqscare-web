import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import {
  CONVERSION_FACTOR_EXCLUSIVE_MAX,
  INVENTORY_ITEM_DEFAULT_FILTER,
  INVENTORY_ITEM_SORT_FIELDS,
} from '../constants/inventory-item.constants';
import { InventoryItemFormValue } from '@core/inventory/models/inventory-item.model';
import {
  buildInventoryItemsQuery,
  isValidConversionFactor,
  toCreateInventoryItemRequest,
  toInventoryItemFormValue,
  toInventoryItemSort,
  toUpdateInventoryItemRequest,
} from './inventory-item-form.util';

const draft: InventoryItemFormValue = {
  itemType: 'ConsumableMaterial',
  itemName: ' Fertilizer ',
  stockUnitId: 'unit-1',
  inputProductId: 'product-1',
  purchasePackageUnitId: 'unit-bag',
  conversionFactor: 25.1234,
};

const item = {
  ...draft,
  purchasePackage: 'Legacy 25 kg',
  purchasePackageUnitName: 'Bag',
  conversionFactorLocked: false,
  itemName: 'Fertilizer',
  conversionFactor: 25.1234,
  id: 'item-1',
  orchardId: 'orchard-1',
  inputProductName: 'Shared fertilizer',
  stockUnitName: 'kg',
  rowVersion: '+/AQ==',
  status: 'Active',
  onHandQuantity: 0,
  reservedQuantity: 0,
  availableQuantity: 0,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: null,
} satisfies InventoryItemDto;

describe('inventory item form mapping', () => {
  it('sends only type, name and unit for tools', () => {
    expect(toCreateInventoryItemRequest({ ...draft, itemType: 'ReusableTool' })).toEqual({
      itemType: 'ReusableTool',
      itemName: 'Fertilizer',
      stockUnitId: 'unit-1',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: null,
    });
    expect(toUpdateInventoryItemRequest(draft, 'ReusableTool', '+/AQ==')).toEqual({
      itemName: 'Fertilizer',
      stockUnitId: 'unit-1',
      rowVersion: '+/AQ==',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: null,
    });
  });

  it('accepts up to 4 decimals and rejects 5', () => {
    for (const value of [null, 1, 1.2, 1.23, 1.234, 1.2345, 0.0001, 99_999_999_999_999]) {
      expect(isValidConversionFactor(value)).toBe(true);
    }
    for (const value of [1.23456, 0.00001]) expect(isValidConversionFactor(value)).toBe(false);
  });

  it('checks decimals on the decimal representation, not by multiplying', () => {
    // 10000000.0005 * 10000 drifts off an integer; 1e-11 * 10000 falls under a tolerance.
    expect(isValidConversionFactor(10000000.0005)).toBe(true);
    expect(isValidConversionFactor(1e-11)).toBe(false);
  });

  it('rejects zero, negative and values above the maximum', () => {
    for (const value of [0, -1, CONVERSION_FACTOR_EXCLUSIVE_MAX, NaN, Infinity, -Infinity]) {
      expect(isValidConversionFactor(value)).toBe(false);
    }
  });

  it('keeps the current conversion factor when updating a consumable', () => {
    expect(
      toUpdateInventoryItemRequest(
        { ...draft, itemType: 'ReusableTool' },
        'ConsumableMaterial',
        '+/AQ==',
      ),
    ).toEqual({
      itemName: 'Fertilizer',
      stockUnitId: 'unit-1',
      rowVersion: '+/AQ==',
      inputProductId: 'product-1',
      purchasePackageUnitId: 'unit-bag',
      conversionFactor: 25.1234,
    });
  });

  it('trims text and preserves nullable defaults and unlinking', () => {
    expect(toCreateInventoryItemRequest(draft)).toMatchObject({
      itemName: 'Fertilizer',
      purchasePackageUnitId: 'unit-bag',
    });
    expect(
      toCreateInventoryItemRequest({
        ...draft,
        inputProductId: '',
        purchasePackageUnitId: null,
        conversionFactor: null,
      }),
    ).toMatchObject({
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: null,
    });
    expect(
      toUpdateInventoryItemRequest({ ...draft, inputProductId: null }, 'ConsumableMaterial', 'v'),
    ).toMatchObject({ inputProductId: null });
  });

  it('populates consumable fields and clears unsupported tool fields', () => {
    expect(toInventoryItemFormValue(item)).toEqual({ ...draft, itemName: 'Fertilizer' });
    expect(
      toInventoryItemFormValue({
        ...item,
        purchasePackageUnitId: null,
        purchasePackageUnitName: null,
      }),
    ).toMatchObject({
      purchasePackageUnitId: null,
    });
    expect(toInventoryItemFormValue({ ...item, itemType: 'ReusableTool' })).toMatchObject({
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: null,
    });
  });

  it('uses lower-case query keys and omits empty filters', () => {
    expect(
      buildInventoryItemsQuery(
        'orchard-1',
        { searchTerm: ' ', itemType: null, status: null, sort: null },
        0,
        12,
      ),
    ).toEqual({
      orchardId: 'orchard-1',
      pageNumber: 1,
      pageSize: 12,
    });
    expect(
      buildInventoryItemsQuery(
        'orchard-2',
        { searchTerm: ' tool ', itemType: 'ReusableTool', status: 'Retired', sort: null },
        2,
        25,
      ),
    ).toEqual({
      orchardId: 'orchard-2',
      pageNumber: 3,
      pageSize: 25,
      searchTerm: 'tool',
      itemType: 'ReusableTool',
      status: 'Retired',
    });
  });

  it('sends sortBy and sortDirection when a sort is set', () => {
    expect(
      buildInventoryItemsQuery(
        'orchard-1',
        {
          ...INVENTORY_ITEM_DEFAULT_FILTER,
          sort: { sortBy: 'AvailableQuantity', sortDirection: 'Desc' },
        },
        0,
        12,
      ),
    ).toEqual({
      orchardId: 'orchard-1',
      pageNumber: 1,
      pageSize: 12,
      sortBy: 'AvailableQuantity',
      sortDirection: 'Desc',
    });
  });

  it('omits sort parameters when sort is null', () => {
    const query = buildInventoryItemsQuery('orchard-1', INVENTORY_ITEM_DEFAULT_FILTER, 0, 12);
    expect('sortBy' in query).toBe(false);
    expect('sortDirection' in query).toBe(false);
  });

  describe('toInventoryItemSort', () => {
    it('returns null when no sort is selected', () => {
      expect(toInventoryItemSort(null)).toBeNull();
    });

    it('maps ASC to Asc and DESC to Desc', () => {
      expect(toInventoryItemSort({ sortBy: 'ItemName', sortType: 'ASC' })).toEqual({
        sortBy: 'ItemName',
        sortDirection: 'Asc',
      });
      expect(toInventoryItemSort({ sortBy: 'Status', sortType: 'DESC' })).toEqual({
        sortBy: 'Status',
        sortDirection: 'Desc',
      });
    });

    it('maps every sortable column key to the same API sort field', () => {
      for (const field of INVENTORY_ITEM_SORT_FIELDS) {
        expect(toInventoryItemSort({ sortBy: field.key, sortType: 'ASC' })?.sortBy).toBe(field.key);
      }
      expect(INVENTORY_ITEM_SORT_FIELDS.map((f) => f.key)).toEqual([
        'ItemName',
        'ItemType',
        'Status',
        'OnHandQuantity',
        'AvailableQuantity',
      ]);
    });

    it('returns null for a key that is not a sortable column', () => {
      expect(toInventoryItemSort({ sortBy: 'searchTerm', sortType: 'ASC' })).toBeNull();
    });
  });
});
