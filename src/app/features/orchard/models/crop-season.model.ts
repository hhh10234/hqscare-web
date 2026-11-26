import { InventoryOrchardState } from './inventory-item.model';

/**
 * Composite view state for the orchard crop seasons list page.
 */
export type CropSeasonListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'listError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * View state for the crop season detail, care plan application, and production summary page.
 */
export type CropSeasonDetailViewState =
  'loading' | 'invalidId' | 'orchardNotFound' | 'notFound' | 'error' | 'ready';

/**
 * View state for the season production summary card (`UC-087`).
 */
export type ProductionSummaryViewState = 'loading' | 'published' | 'unpublished' | 'error';

/**
 * Orchard context bootstrap state reused across crop season pages.
 */
export type CropSeasonOrchardState = InventoryOrchardState;

/**
 * Selectable orchard zone option for crop season filtering and creation.
 */
export interface ZoneLookupOption {
  /** Zone UUID. */
  readonly id: string;
  /** Zone short code. */
  readonly code: string;
  /** Zone display name. */
  readonly name: string;
  /** Formatted label for PrimeNG select filtering. */
  readonly label: string;
}

/**
 * Selectable top-level growth stage option derived from a variety's baseline lifecycle.
 */
export interface LifecycleStageOption {
  /** Lifecycle stage UUID (`currentLifecycleStageId`). */
  readonly id: string;
  /** Positive integer stage order within the baseline lifecycle. */
  readonly stageOrder: number;
  /** Growth stage name. */
  readonly stageName: string;
  /** Combined display label (`order. name`). */
  readonly label: string;
  /** Count of child seasonal stages configured under this growth stage. */
  readonly seasonalStagesCount: number;
}

/**
 * Selectable seasonal stage option filtered strictly to the chosen growth stage.
 */
export interface SeasonalStageOption {
  /** Seasonal stage UUID (`initialSeasonalStageId`). */
  readonly id: string;
  /** Positive integer stage order within the parent growth stage. */
  readonly stageOrder: number;
  /** Seasonal stage name. */
  readonly stageName: string;
  /** Combined display label (`order. name`). */
  readonly label: string;
}

/**
 * Descriptor for a required one-time expected date input on care plan application.
 */
export interface OneTimeCareActionPrompt {
  /** Care action UUID used as key in `oneTimeDates`. */
  readonly id: string;
  /** Care type name. */
  readonly careType: string;
  /** One-time milestone label. */
  readonly milestone: string;
  /** Optional technical instructions. */
  readonly instructions: string | null;
}

/**
 * Descriptor for an optional expected review date input on care plan application.
 */
export interface ExpectedReviewStagePrompt {
  /** Seasonal stage UUID used as key in `expectedReviewDates`. */
  readonly id: string;
  /** Positive integer stage order within the pinned lifecycle stage. */
  readonly stageOrder: number;
  /** Seasonal stage name. */
  readonly stageName: string;
  /** Combined display label (`order. name`). */
  readonly label: string;
}

/**
 * Extracted prompts required to build the Apply Seasonal Care Plan form (`UC-048`).
 */
export interface ApplyCarePlanPromptModel {
  /** One-time care actions belonging strictly to `initialSeasonalStage`. */
  readonly oneTimeActions: readonly OneTimeCareActionPrompt[];
  /** All seasonal stages belonging strictly to `currentLifecycleStage` sorted by order. */
  readonly seasonalStages: readonly ExpectedReviewStagePrompt[];
}

/**
 * Supported PrimeNG Tag severity values for crop season statuses and badges.
 */
export type CropSeasonTagSeverity =
  'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';

/**
 * Discriminated classification for crop season and production summary operation failures.
 */
export type CropSeasonFailureKind =
  | 'discarded'
  | 'validation'
  | 'conflict'
  | 'activeAlreadyExists'
  | 'carePlanAlreadyApplied'
  | 'alreadyPublished'
  | 'noHarvestRecords'
  | 'orchardNotFound'
  | 'notFound'
  | 'summaryNotFound'
  | 'forbidden'
  | 'error';

/**
 * Normalized failure state for crop season and production summary endpoints.
 */
export interface CropSeasonFailure {
  /** Discriminated error category driving UI banners and recovery actions. */
  readonly kind: CropSeasonFailureKind;
  /** Safe localized English translation key for banner display. */
  readonly messageKey: string;
  /** Optional wire backend error code. */
  readonly errorCode?: string;
  /** Optional RFC 9457 trace identifier. */
  readonly traceId?: string;
  /** Top-level form field errors mapped to localized translation keys. */
  readonly fieldErrors: Readonly<Record<string, string>>;
  /** Per-care-action validation errors keyed by `careAction.id` for `oneTimeDates`. */
  readonly oneTimeDateErrors: Readonly<Record<string, string>>;
  /** Per-seasonal-stage validation errors keyed by `seasonalStage.id` for `expectedReviewDates`. */
  readonly expectedReviewDateErrors: Readonly<Record<string, string>>;
  /** Additional form-level or unmapped validation error keys. */
  readonly unmappedErrors: readonly string[];
  /** True when transport or server error indicates an unknown outcome. */
  readonly uncertain: boolean;
}

/**
 * Discriminated result returned by crop season service operations.
 */
export type CropSeasonResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: CropSeasonFailure };
