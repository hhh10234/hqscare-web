import { MaterialConsumptionGet$Params } from '@api/fn/material-consumption/material-consumption-get';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { MaterialConsumptionRowResponse as MaterialConsumptionRowDto } from '@api/models/material-consumption-row-response';
import { MATERIAL_UNKNOWN_COST_LABEL } from '../constants/material-consumption.constants';
import {
  EXPENSE_FILTER_MAX_DATE,
  EXPENSE_FILTER_MIN_DATE,
} from '@core/operational-expenses/constants/operational-expense.constants';
import {
  ConsumableItemOption,
  MaterialConsumptionFilter,
  SeasonFilterOption,
  UnknownCostLabel,
} from '../models/material-consumption.model';

/**
 * Builds report parameters without null filters.
 * @param orchardId - Active orchard identifier.
 * @param filter - Optional report filters.
 * @param pageIndex - Zero-based page index.
 * @param pageSize - Number of rows per page.
 * @returns {MaterialConsumptionGet$Params} Generated API parameters.
 */
export function buildMaterialConsumptionQuery(
  orchardId: string,
  filter: MaterialConsumptionFilter,
  pageIndex: number,
  pageSize: number,
): MaterialConsumptionGet$Params {
  const query: MaterialConsumptionGet$Params = { orchardId, pageNumber: pageIndex + 1, pageSize };
  if (filter.zoneId !== null) query.zoneId = filter.zoneId;
  if (filter.cropSeasonId !== null) query.cropSeasonId = filter.cropSeasonId;
  if (filter.inventoryItemId !== null) query.inventoryItemId = filter.inventoryItemId;
  if (filter.fromDate !== null) query.fromDate = filter.fromDate;
  if (filter.toDate !== null) query.toDate = filter.toDate;
  return query;
}

/**
 * Checks optional calendar date boundaries and their order.
 * @param filter - Report filter to validate.
 * @returns {string | null} English-text error key or null when valid.
 */
export function validateMaterialConsumptionRange(filter: MaterialConsumptionFilter): string | null {
  if (
    filter.fromDate !== null &&
    (filter.fromDate < EXPENSE_FILTER_MIN_DATE || filter.fromDate > EXPENSE_FILTER_MAX_DATE)
  )
    return 'The start date must be between 01/01/2000 and 31/12/2100.';
  if (
    filter.toDate !== null &&
    (filter.toDate < EXPENSE_FILTER_MIN_DATE || filter.toDate > EXPENSE_FILTER_MAX_DATE)
  )
    return 'The end date must be between 01/01/2000 and 31/12/2100.';
  if (filter.fromDate !== null && filter.toDate !== null && filter.toDate < filter.fromDate)
    return 'The end date must be on or after the start date.';
  return null;
}

/**
 * Determines whether any report filter is active.
 * @param filter - Report filters to inspect.
 * @returns {boolean} Whether at least one value is set.
 */
export function hasActiveFilter(filter: MaterialConsumptionFilter): boolean {
  return Object.values(filter).some((value) => value !== null);
}

/**
 * Selects consumable materials for the filter while preserving order.
 * @param items - Inventory items from the lookup.
 * @returns {ConsumableItemOption[]} Consumable options with retired status.
 */
export function toItemOptions(items: readonly InventoryItemDto[]): ConsumableItemOption[] {
  return items
    .filter((item) => item.itemType === 'ConsumableMaterial')
    .map((item) => ({ id: item.id, name: item.itemName, retired: item.status === 'Retired' }));
}

/**
 * Builds crop season options, omitting entries without identifiers.
 * @param seasons - Crop season lookup results.
 * @returns {SeasonFilterOption[]} Options with available season and zone names.
 */
export function toSeasonFilterOptions(
  seasons: readonly CropSeasonSummaryDto[],
): SeasonFilterOption[] {
  return seasons.flatMap((season) => {
    if (!season.id) return [];
    const text = season.seasonName
      ? season.zoneName
        ? `${season.seasonName} · ${season.zoneName}`
        : season.seasonName
      : '—';
    return [{ id: season.id, text }];
  });
}

/**
 * Extracts the unpriced quantity without rounding it.
 * @param row - Material consumption report row.
 * @returns {UnknownCostLabel | null} Warning parameters when the cost basis is unknown.
 */
export function unknownCostLabel(row: MaterialConsumptionRowDto): UnknownCostLabel | null {
  return row.hasUnknownCostBasis
    ? {
        key: MATERIAL_UNKNOWN_COST_LABEL,
        quantity: row.unknownCostQuantity,
        unit: row.stockUnitName,
      }
    : null;
}
