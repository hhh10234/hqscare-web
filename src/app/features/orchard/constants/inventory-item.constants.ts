import { InventoryItemSortField } from '@api/models/inventory-item-sort-field';
import { InventoryItemFilter } from '../models/inventory-item.model';

export const INVENTORY_ITEM_LIMITS = {
  itemName: 150,
  purchasePackage: 100,
  searchTerm: 100,
} as const;

/**
 * Exclusive upper bound of the conversion factor. The backend limit is 99 999 999 999 999.9999 (decimal 18,4), which a JS number
 * cannot represent exactly, so the client checks `value < 1e14` instead (equivalent for every representable input).
 */
export const CONVERSION_FACTOR_EXCLUSIVE_MAX = 100_000_000_000_000;
export const CONVERSION_FACTOR_MAX_DECIMALS = 4;
export const LOOKUP_PAGE_SIZE = 100;
export const INVENTORY_ITEM_DEFAULT_FILTER: InventoryItemFilter = {
  searchTerm: '',
  itemType: null,
  status: null,
  sort: null,
};

/**
 * Sortable inventory list columns; keys are the API sort field values and labels are English-text i18n keys.
 */
export const INVENTORY_ITEM_SORT_FIELDS: readonly {
  readonly key: NonNullable<InventoryItemSortField>;
  readonly labelKey: string;
}[] = [
  { key: 'ItemName', labelKey: 'Item name' },
  { key: 'ItemType', labelKey: 'Item type' },
  { key: 'Status', labelKey: 'Status' },
  { key: 'OnHandQuantity', labelKey: 'On hand' },
  { key: 'AvailableQuantity', labelKey: 'Available' },
];
