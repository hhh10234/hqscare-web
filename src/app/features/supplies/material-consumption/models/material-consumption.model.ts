/** Optional report filters combined with AND; dates use yyyy-MM-dd. */
export interface MaterialConsumptionFilter {
  zoneId: string | null;
  cropSeasonId: string | null;
  inventoryItemId: string | null;
  fromDate: string | null;
  toDate: string | null;
}

/** Filters referencing an entity that can be cleared after an error. */
export type MaterialConsumptionFilterKey = 'zoneId' | 'cropSeasonId' | 'inventoryItemId';

/** Consumable material available in the filter. */
export interface ConsumableItemOption {
  readonly id: string;
  readonly name: string;
  readonly retired: boolean;
}

/** Crop season filter option with untranslated text. */
export interface SeasonFilterOption {
  readonly id: string;
  readonly text: string;
}

/** Warning about consumption without a known unit cost. */
export interface UnknownCostLabel {
  readonly key: string;
  readonly quantity: number;
  readonly unit: string;
}

/** Classification of a material consumption request failure. */
export type MaterialConsumptionErrorKind =
  | 'dateRange'
  | 'itemIsTool'
  | 'filterTargetNotFound'
  | 'orchardNotFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

/** Safe error classification and diagnostic metadata. */
export interface ParsedMaterialConsumptionError {
  readonly kind: MaterialConsumptionErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  /** Filter to clear for itemIsTool or filterTargetNotFound. */
  readonly target?: MaterialConsumptionFilterKey;
  /** English-text i18n message key, or null. */
  readonly message: string | null;
}
