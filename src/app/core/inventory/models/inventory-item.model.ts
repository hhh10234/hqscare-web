import { InventoryItemSortField } from '@api/models/inventory-item-sort-field';
import { InventoryItemStatus } from '@api/models/inventory-item-status';
import { InventoryItemType } from '@api/models/inventory-item-type';
import { SortDirection as ApiSortDirection } from '@api/models/sort-direction';

/**
 * Inventory list sort sent to the API.
 */
export interface InventoryItemSort {
  readonly sortBy: NonNullable<InventoryItemSortField>;
  readonly sortDirection: NonNullable<ApiSortDirection>;
}

export interface InventoryItemFilter {
  readonly searchTerm: string;
  readonly itemType: InventoryItemType | null;
  readonly status: InventoryItemStatus | null;
  readonly sort: InventoryItemSort | null;
}

export interface InventoryItemFormValue {
  itemType: InventoryItemType;
  itemName: string;
  stockUnitId: string;
  inputProductId: string | null;
  purchasePackageUnitId: string | null;
  conversionFactor: number | null;
}

export type InventoryItemField = keyof InventoryItemFormValue;
export type InventoryItemErrorKind =
  | 'validation'
  | 'mapping'
  | 'unit'
  | 'unitLocked'
  | 'retired'
  | 'statusChanged'
  | 'conflict'
  | 'notFound'
  | 'orchardNotFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

export interface ParsedInventoryItemError {
  readonly kind: InventoryItemErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly fieldErrors: Readonly<Partial<Record<InventoryItemField, readonly string[]>>>;
  readonly formErrors: readonly string[];
  readonly reloadLookups: boolean;
}

export type InventoryItemResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: ParsedInventoryItemError;
      readonly globallyHandled?: boolean;
      readonly ownsScope?: () => boolean;
    };

export type InventoryOrchardState =
  'idle' | 'loading' | 'ready' | 'noOrchard' | 'orchardNotFound' | 'error';
