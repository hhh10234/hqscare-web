import { InventoryItemsGetItems$Params } from '@api/fn/inventory-items/inventory-items-get-items';
import { CreateInventoryItemRequest } from '@api/models/create-inventory-item-request';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { InventoryItemType } from '@api/models/inventory-item-type';
import { UpdateInventoryItemRequest } from '@api/models/update-inventory-item-request';
import { FilterSort } from '@shared/components/app-filter/models/filter.model';
import {
  CONVERSION_FACTOR_EXCLUSIVE_MAX,
  CONVERSION_FACTOR_MAX_DECIMALS,
  INVENTORY_ITEM_SORT_FIELDS,
} from '../constants/inventory-item.constants';
import {
  InventoryItemFilter,
  InventoryItemFormValue,
  InventoryItemSort,
} from '../models/inventory-item.model';

/**
 * Validates the optional positive conversion factor with four decimal places.
 * @param value - Factor entered in the form, or null for the backend default.
 * @returns {boolean} Whether the factor satisfies the inventory limits.
 */
export function isValidConversionFactor(value: number | null): boolean {
  return (
    value === null ||
    (Number.isFinite(value) &&
      value > 0 &&
      value < CONVERSION_FACTOR_EXCLUSIVE_MAX &&
      // Decimal-representation check: multiplying by 10 000 drifts (10000000.0005 failed) and a tolerance let 1e-11 pass.
      Number(value.toFixed(CONVERSION_FACTOR_MAX_DECIMALS)) === value)
  );
}

/**
 * Normalizes optional purchase package text.
 * @param value - Untrimmed text.
 * @returns {string | null} Trimmed text or null when blank.
 */
function trimToNull(value: string): string | null {
  return value.trim() || null;
}

/**
 * Applies the tool or consumable rules to a new inventory item.
 * @param value - Current draft.
 * @returns {CreateInventoryItemRequest} Normalized generated create request.
 */
export function toCreateInventoryItemRequest(
  value: InventoryItemFormValue,
): CreateInventoryItemRequest {
  const tool = value.itemType === 'ReusableTool';
  return {
    itemType: value.itemType,
    itemName: value.itemName.trim(),
    stockUnitId: value.stockUnitId,
    inputProductId: tool ? null : value.inputProductId || null,
    purchasePackage: tool ? null : trimToNull(value.purchasePackage),
    conversionFactor: tool ? null : value.conversionFactor,
  };
}

/**
 * Preserves the authoritative item type and current factor during an edit.
 * @param value - Current draft.
 * @param itemType - Immutable type read from the item.
 * @param rowVersion - Original concurrency version.
 * @returns {UpdateInventoryItemRequest} Normalized update without an itemType property.
 */
export function toUpdateInventoryItemRequest(
  value: InventoryItemFormValue,
  itemType: InventoryItemType,
  rowVersion: string,
): UpdateInventoryItemRequest {
  const request = toCreateInventoryItemRequest({ ...value, itemType });
  return {
    itemName: request.itemName,
    stockUnitId: request.stockUnitId,
    inputProductId: request.inputProductId,
    purchasePackage: request.purchasePackage,
    conversionFactor: request.conversionFactor,
    rowVersion,
  };
}

/**
 * Populates controls while clearing fields unavailable for tools.
 * @param dto - Item returned by the API.
 * @returns {InventoryItemFormValue} Editable form values.
 */
export function toInventoryItemFormValue(dto: InventoryItemDto): InventoryItemFormValue {
  const tool = dto.itemType === 'ReusableTool';
  return {
    itemType: dto.itemType,
    itemName: dto.itemName,
    stockUnitId: dto.stockUnitId,
    inputProductId: tool ? null : dto.inputProductId,
    purchasePackage: tool ? '' : (dto.purchasePackage ?? ''),
    conversionFactor: tool ? null : dto.conversionFactor,
  };
}

/**
 * Converts the app-filter sort selection into the inventory API sort.
 * @param sort - Sort emitted by app-filter, or null when none is selected.
 * @returns {InventoryItemSort | null} API sort, or null when nothing is selected or the column is not sortable.
 */
export function toInventoryItemSort(sort: FilterSort | null): InventoryItemSort | null {
  if (sort === null) return null;
  const field = INVENTORY_ITEM_SORT_FIELDS.find((f) => f.key === sort.sortBy);
  if (field === undefined) return null;
  return { sortBy: field.key, sortDirection: sort.sortType === 'DESC' ? 'Desc' : 'Asc' };
}

/**
 * Builds lower-case inventory query keys and omits empty filters.
 * @param orchardId - Orchard owning the inventory.
 * @param filter - Current list filters and sort.
 * @param pageIndex - Zero-based UI page index.
 * @param pageSize - Requested number of items.
 * @returns {InventoryItemsGetItems$Params} Generated API parameters.
 */
export function buildInventoryItemsQuery(
  orchardId: string,
  filter: InventoryItemFilter,
  pageIndex: number,
  pageSize: number,
): InventoryItemsGetItems$Params {
  const query: InventoryItemsGetItems$Params = { orchardId, pageNumber: pageIndex + 1, pageSize };
  const searchTerm = filter.searchTerm.trim();
  if (searchTerm) query.searchTerm = searchTerm;
  if (filter.itemType !== null) query.itemType = filter.itemType;
  if (filter.status !== null) query.status = filter.status;
  if (filter.sort !== null) {
    query.sortBy = filter.sort.sortBy;
    query.sortDirection = filter.sort.sortDirection;
  }
  return query;
}
