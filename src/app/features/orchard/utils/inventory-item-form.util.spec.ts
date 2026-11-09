import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { CONVERSION_FACTOR_EXCLUSIVE_MAX } from '../constants/inventory-item.constants';
import { InventoryItemFormValue } from '../models/inventory-item.model';
import {
  buildInventoryItemsQuery,
  isValidConversionFactor,
  toCreateInventoryItemRequest,
  toInventoryItemFormValue,
  toUpdateInventoryItemRequest,
} from './inventory-item-form.util';

const draft: InventoryItemFormValue = {
  itemType: 'ConsumableMaterial',
  itemName: ' Fertilizer ',
  stockUnitId: 'unit-1',
  inputProductId: 'product-1',
  purchasePackage: ' 25 kg ',
  conversionFactor: 25.1234,
};

const item = {
  ...draft,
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
      purchasePackage: null,
      conversionFactor: null,
    });
    expect(toUpdateInventoryItemRequest(draft, 'ReusableTool', '+/AQ==')).toEqual({
      itemName: 'Fertilizer',
      stockUnitId: 'unit-1',
      rowVersion: '+/AQ==',
      inputProductId: null,
      purchasePackage: null,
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
      purchasePackage: '25 kg',
      conversionFactor: 25.1234,
    });
  });

  it('trims text and preserves nullable defaults and unlinking', () => {
    expect(toCreateInventoryItemRequest(draft)).toMatchObject({
      itemName: 'Fertilizer',
      purchasePackage: '25 kg',
    });
    expect(
      toCreateInventoryItemRequest({
        ...draft,
        inputProductId: '',
        purchasePackage: ' ',
        conversionFactor: null,
      }),
    ).toMatchObject({
      inputProductId: null,
      purchasePackage: null,
      conversionFactor: null,
    });
    expect(
      toUpdateInventoryItemRequest({ ...draft, inputProductId: null }, 'ConsumableMaterial', 'v'),
    ).toMatchObject({ inputProductId: null });
  });

  it('populates consumable fields and clears unsupported tool fields', () => {
    expect(toInventoryItemFormValue(item)).toEqual({ ...draft, itemName: 'Fertilizer' });
    expect(toInventoryItemFormValue({ ...item, purchasePackage: null })).toMatchObject({
      purchasePackage: '',
    });
    expect(toInventoryItemFormValue({ ...item, itemType: 'ReusableTool' })).toMatchObject({
      inputProductId: null,
      purchasePackage: '',
      conversionFactor: null,
    });
  });

  it('uses lower-case query keys and omits empty filters', () => {
    expect(
      buildInventoryItemsQuery(
        'orchard-1',
        { searchTerm: ' ', itemType: null, status: null },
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
        { searchTerm: ' tool ', itemType: 'ReusableTool', status: 'Retired' },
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
});
