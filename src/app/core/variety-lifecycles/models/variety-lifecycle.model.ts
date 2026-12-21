import { InjectionToken } from '@angular/core';
import { CareEnforcementLevel } from '@api/models/care-enforcement-level';
import { VietGapPermittedStatus } from '@api/models/viet-gap-permitted-status';
import { CareActionRecurrence } from '@api/models/care-action-recurrence';

/** Signals VarietyLifecycleDetail constructor that it is mounted dynamically inside an embedded modal. */
export const EMBEDDED_VARIETY_LIFECYCLE_MODAL = new InjectionToken<boolean>(
  'EMBEDDED_VARIETY_LIFECYCLE_MODAL',
);

/**
 * Composite view state for the orchard variety lifecycles list page.
 */
export type VarietyLifecycleListViewState =
  'noOrchard' | 'orchardNotFound' | 'orchardError' | 'listError' | 'table';

/**
 * View state for the variety lifecycle detail and version history page.
 */
export type VarietyLifecycleDetailViewState =
  'loading' | 'invalidId' | 'orchardNotFound' | 'notFound' | 'error' | 'ready';

/**
 * Selectable fruit type lookup item for spatial summary and plant filtering.
 */
export interface FruitTypeLookupOption {
  /** Unique fruit type UUID. */
  readonly id: string;
  /** Fruit type display name. */
  readonly name: string;
  /** Display label for PrimeNG select filtering (never includes catalog code). */
  readonly label: string;
}

/**
 * Selectable variety lookup item for filtering and creation.
 */
export interface VarietyLookupOption {
  /** Unique variety UUID. */
  readonly id: string;
  /** Variety display name. */
  readonly name: string;
  /** Optional parent fruit type UUID for cascading filters. */
  readonly fruitTypeId?: string;
  /** Fruit type name associated with the variety. */
  readonly fruitTypeName: string;
  /** Combined display label for PrimeNG select filtering. */
  readonly label: string;
}

/**
 * Selectable orchard inventory item lookup option for care action defaults.
 */
export interface InventoryItemLookupOption {
  /** Inventory item UUID. */
  readonly id: string;
  /** Inventory item name. */
  readonly name: string;
  /** Stock unit display name or code. */
  readonly stockUnitName: string;
  /** Combined display label for PrimeNG select filtering. */
  readonly label: string;
  /** Available quantity reported by the inventory list; absent for retired fallback options. */
  readonly availableQuantity?: number;
  /** Indicates whether the option is a retired fallback carried from an existing template. */
  readonly retired?: boolean;
}

/**
 * State snapshot for an asynchronous dropdown lookup collection.
 */
export interface LookupCollectionState<T> {
  /** Available lookup options. */
  readonly options: readonly T[];
  /** True while the lookup request is in flight. */
  readonly loading: boolean;
  /** True when the latest lookup attempt failed. */
  readonly failed: boolean;
  /** True when server totalCount exceeded the requested lookup page size. */
  readonly truncated: boolean;
  /** True after a lookup fetch succeeded. */
  readonly loaded: boolean;
}

/**
 * Client-side draft node representing one care action under a seasonal stage.
 */
export interface CareActionNodeDraft {
  /** Stable client-generated identifier used for trackBy and server error attribution. */
  readonly uid: string;
  /** Action type name. */
  readonly careType: string;
  /** Recurrence mode ('Recurring' or 'OneTime'). */
  readonly recurrence: CareActionRecurrence;
  /** Interval in days when recurrence is 'Recurring'; null otherwise. */
  readonly cycleIntervalDays: number | null;
  /** Milestone description when recurrence is 'OneTime'; empty string otherwise. */
  readonly milestone: string;
  /** Catalog product UUID already assigned by the API, if present. */
  readonly defaultInputProductId: string | null;
  /** Optional default quantity. */
  readonly defaultQuantity: number | null;
  /** Optional care instructions. */
  readonly instructions: string;
  readonly enforcementLevel?: CareEnforcementLevel;
  readonly vietGapCriterionCode?: string;
  readonly allowedToleranceDays?: number | null;
  readonly recommendedDosage?: string;
  readonly preHarvestCutoffDays?: number | null;
  readonly existingProductStatus?: VietGapPermittedStatus | null;
  readonly existingProductName?: string;
}

/**
 * Client-side draft node representing one seasonal stage under a growth stage.
 */
export interface SeasonalStageNodeDraft {
  /** Stable client-generated identifier used for trackBy and server error attribution. */
  readonly uid: string;
  /** Positive integer display/sequence order unique within the parent growth stage. */
  readonly stageOrder: number | null;
  /** Seasonal stage name. */
  readonly stageName: string;
  /** Ordered list of care actions belonging to this seasonal stage. */
  readonly careActions: readonly CareActionNodeDraft[];
  readonly vietGapClauseRef?: string;
  readonly expectedDurationDays?: number | null;
}

/**
 * Client-side draft node representing one top-level growth stage in a variety lifecycle.
 */
export interface GrowthStageNodeDraft {
  /** Stable client-generated identifier used for trackBy and server error attribution. */
  readonly uid: string;
  /** Positive integer sequence order unique within the lifecycle template. */
  readonly stageOrder: number | null;
  /** Growth stage name. */
  readonly stageName: string;
  /** Optional technical guidance notes for this growth stage. */
  readonly technicalGuidance: string;
  /** Nested seasonal stages belonging to this growth stage. */
  readonly seasonalStages: readonly SeasonalStageNodeDraft[];
  readonly vietGapClauseRef?: string;
}

/**
 * Map of node UID to field-level error translation keys.
 */
export type NodeErrorMap = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * Mutable index-to-UID snapshot captured at submit time to resolve array validation paths safely.
 */
export interface LifecycleSnapshotKeys {
  /** Ordered growth stage UID snapshots matching submitted array indices. */
  readonly stages: readonly {
    readonly uid: string;
    readonly seasonalStages: readonly {
      readonly uid: string;
      readonly careActions: readonly { readonly uid: string }[];
    }[];
  }[];
}

/**
 * Discriminated classification for variety lifecycle operation failures.
 */
export type VarietyLifecycleFailureKind =
  | 'discarded'
  | 'validation'
  | 'conflict'
  | 'historicalReadOnly'
  | 'activeAlreadyExists'
  | 'orchardNotFound'
  | 'notFound'
  | 'forbidden'
  | 'error';

/**
 * Normalized failure state for variety lifecycle reads and mutations.
 */
export interface VarietyLifecycleFailure {
  /** Discriminated error category driving specialized banners and recovery flows. */
  readonly kind: VarietyLifecycleFailureKind;
  /** Safe localized English translation key for banner display. */
  readonly messageKey: string;
  /** Optional wire backend error code. */
  readonly errorCode?: string;
  /** Optional RFC 9457 trace identifier. */
  readonly traceId?: string;
  /** Top-level form field errors mapped to localized keys. */
  readonly rootFieldErrors: Readonly<Record<string, string>>;
  /** Nested tree node errors keyed by stable node UID and field name. */
  readonly nodeErrors: NodeErrorMap;
  /** Additional unmapped/banner validation error entries. */
  readonly unmappedErrors: readonly string[];
  /** True when transport or server state indicates an unknown mutation outcome. */
  readonly uncertain: boolean;
}

/**
 * Discriminated result returned by variety lifecycle service operations.
 */
export type VarietyLifecycleResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: VarietyLifecycleFailure;
      readonly handledGlobally?: true;
    };
