import { CareTaskStatus } from '@api/models/care-task-status';
import { CareTaskType } from '@api/models/care-task-type';
import { TaskResourceShortageWarningDto } from '@api/models/task-resource-shortage-warning-dto';
import { InventoryOrchardState } from './inventory-item.model';

/**
 * Composite view state for the orchard care task schedule list page (`UC-051`).
 */
export type CareTaskListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'listError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * Active view mode toggled inside `CareTaskList` (`UC-051`).
 */
export type CareTaskListViewMode = 'list' | 'timeline';

/**
 * Supported recurrence filter values on `Orchards_GetCareSchedule` / `CropSeasons_GetCareSchedule` (`UC-051`).
 */
export type CareScheduleCareType = 'Recurring' | 'OneTime';

/**
 * Supported status filter tokens accepted by the Care Schedule timeline endpoints (`UC-051`).
 */
export type CareScheduleStatusToken =
  'Scheduled' | 'InProgress' | 'Completed' | 'Verified' | 'Cancelled' | 'Planned';

/**
 * Supported operational state filter tokens accepted by the Care Schedule timeline endpoints (`UC-051`).
 */
export type CareScheduleOperationalStateToken =
  'WaitingVerification' | 'Overdue' | 'Due' | 'Normal';

/**
 * Composite view state for the consolidated `CareScheduleTimeline` workspace (`UC-051`),
 * including the dedicated `503 CareSchedule.ConsistentReadUnavailable` recovery screen.
 */
export type CareScheduleTimelineViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'consistentReadUnavailable'
  | 'scheduleError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * Normalized timeline filters bound to `Orchards_GetCareSchedule` & `CropSeasons_GetCareSchedule` (`UC-051`).
 */
export interface CareScheduleFilterState {
  /** Optional crop season UUID filter (`CropSeasons_GetCareSchedule` when set). */
  readonly cropSeasonId: string | null;
  /** Optional orchard zone UUID filter. */
  readonly zoneId: string | null;
  /** Optional seasonal stage UUID filter (relevant when `cropSeasonId` is selected). */
  readonly stageId: string | null;
  /** Optional care recurrence filter (`Recurring` or `OneTime`). */
  readonly careType: CareScheduleCareType | null;
  /** Selected status tokens serialized as comma-separated query value when non-empty. */
  readonly statuses: readonly CareScheduleStatusToken[];
  /** Selected operational state tokens serialized as comma-separated query value when non-empty. */
  readonly operationalStates: readonly CareScheduleOperationalStateToken[];
  /** Optional inclusive lower scheduled date (`YYYY-MM-DD`). */
  readonly fromDate: string | null;
  /** Optional inclusive upper scheduled date (`YYYY-MM-DD`). */
  readonly toDate: string | null;
}

/**
 * View state for the orchard care task detail and lifecycle actions page (`UC-053`..`UC-055`).
 */
export type CareTaskDetailViewState =
  'loading' | 'invalidId' | 'orchardNotFound' | 'notFound' | 'error' | 'ready';

/**
 * Orchard context bootstrap state reused across care task pages.
 */
export type CareTaskOrchardState = InventoryOrchardState;

/**
 * Supported PrimeNG Tag severity values for care task badges.
 */
export type CareTaskTagSeverity = 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';

/**
 * Normalized schedule list filters bound to `careTasksGetPaged`.
 */
export interface CareTaskFilterState {
  /** Optional status filter (`Scheduled | InProgress | Completed | Verified | Cancelled`). */
  readonly status: CareTaskStatus | null;
  /** Optional task type filter (`RoutineCare | Corrective`). */
  readonly taskType: CareTaskType | null;
  /** Optional orchard zone UUID filter. */
  readonly zoneId: string | null;
  /** Optional crop season UUID filter. */
  readonly cropSeasonId: string | null;
  /** Optional inclusive lower calendar execution date (`YYYY-MM-DD`). */
  readonly fromDate: string | null;
  /** Optional inclusive upper calendar execution date (`YYYY-MM-DD`). */
  readonly toDate: string | null;
  /** True when filtering strictly to overdue tasks (`isOverdueOnly=true`). */
  readonly isOverdueOnly: boolean;
}

/**
 * Selectable crop season option for schedule filtering and routine task creation.
 */
export interface CropSeasonLookupOption {
  /** Crop season UUID. */
  readonly id: string;
  /** Crop season display name. */
  readonly name: string;
  /** Zone display name associated with the season. */
  readonly zoneName: string;
  /** Crop season status string (`Active` or `Closed`). */
  readonly status: string;
  /** Combined searchable label for PrimeNG select filtering. */
  readonly label: string;
}

/**
 * Selectable seasonal stage option extracted from `CropSeasonDetailDto.stages`.
 */
export interface CropSeasonStageLookupOption {
  /** Crop season stage UUID (`cropSeasonStageId`). */
  readonly id: string;
  /** Positive integer sequence order of the stage. */
  readonly stageOrder: number;
  /** Stage name. */
  readonly stageName: string;
  /** Stage lifecycle status string (`Active`, `NotStarted`, `Closed`). */
  readonly status: string;
  /** Formatted label for PrimeNG select display. */
  readonly label: string;
}

/**
 * Selectable expected care option belonging strictly to the chosen `CropSeasonStageDto`.
 */
export interface ExpectedCareLookupOption {
  /** Expected care UUID (`expectedCareId`). */
  readonly id: string;
  /** Expected care action type label. */
  readonly careType: string;
  /** Recurrence rule string (`Recurring` or `OneTime`). */
  readonly recurrence: string;
  /** Scheduled expected calendar date (`YYYY-MM-DD`). */
  readonly expectedDate: string;
  /** Combined display label for PrimeNG select filtering. */
  readonly label: string;
}

/**
 * Selectable planting row option loaded for a zone (`plantingRowsGetRows`).
 */
export interface PlantingRowLookupOption {
  /** Planting row UUID. */
  readonly id: string;
  /** Owning zone UUID. */
  readonly zoneId: string;
  /** Row short code. */
  readonly code: string;
  /** Row display name. */
  readonly name: string;
  /** Formatted label (`code · name`). */
  readonly label: string;
}

/**
 * Selectable active plant option returned by `orchardMapSearch`.
 */
export interface PlantLookupOption {
  /** Plant UUID. */
  readonly id: string;
  /** Owning zone UUID. */
  readonly zoneId: string;
  /** Owning row UUID. */
  readonly rowId: string;
  /** Numeric planting position code within the row. */
  readonly positionCode: number;
  /** Plant variety display name. */
  readonly varietyName: string;
  /** Owning row code. */
  readonly rowCode: string;
  /** Owning zone code. */
  readonly zoneCode: string;
  /** Combined searchable label for PrimeNG Select / MultiSelect filtering. */
  readonly label: string;
}

/**
 * Result snapshot returned by active plant search (`orchardMapSearch`).
 */
export interface PlantSearchLookupResult {
  /** Matched active plant options. */
  readonly options: readonly PlantLookupOption[];
  /** True when backend reported `'Plant'` in `truncatedTypes`. */
  readonly truncated: boolean;
}

/**
 * Client-side draft entry representing one planned resource row.
 */
export interface PlannedResourceRowDraft {
  /** Stable client-generated UID used for tracking and server validation attribution. */
  readonly uid: string;
  /** Selected orchard inventory item UUID, or null when unset. */
  readonly inventoryItemId: string | null;
  /** Planned positive resource quantity (up to 4 decimal places), or null when unset. */
  readonly plannedQuantity: number | null;
}

/**
 * Submit-time index-to-UID snapshot mapping `plannedResources[i]` paths to stable row UIDs.
 */
export interface PlannedResourceSnapshotKey {
  /** Stable local row UID matching the submitted array position. */
  readonly uid: string;
}

/**
 * Map of planned resource row UID to field-level error translation keys.
 */
export type PlannedResourceRowErrors = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * Discriminated classification for care task and care schedule endpoint failures.
 */
export type CareTaskFailureKind =
  | 'discarded'
  | 'validation'
  | 'conflict'
  | 'detailsLocked'
  | 'invalidTransition'
  | 'cropSeasonNotActive'
  | 'duplicateAssignment'
  | 'consistentReadUnavailable'
  | 'orchardNotFound'
  | 'notFound'
  | 'forbidden'
  | 'error';

/**
 * Normalized failure state for care task read and mutation endpoints.
 */
export interface CareTaskFailure {
  /** Discriminated error category driving UI banners and recovery controls. */
  readonly kind: CareTaskFailureKind;
  /** Safe localized English translation key for banner display. */
  readonly messageKey: string;
  /** Optional wire backend error code. */
  readonly errorCode?: string;
  /** Optional RFC 9457 trace identifier. */
  readonly traceId?: string;
  /** Top-level form field errors mapped to localized translation keys. */
  readonly fieldErrors: Readonly<Record<string, string>>;
  /** Per-row planned resource validation errors keyed by stable row `uid`. */
  readonly resourceErrors: PlannedResourceRowErrors;
  /** Additional form-level or unmapped validation error keys. */
  readonly unmappedErrors: readonly string[];
  /** True when transport or server error indicates an unknown outcome. */
  readonly uncertain: boolean;
}

/**
 * Discriminated result returned by `CareTaskService` operations.
 */
export type CareTaskResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: CareTaskFailure };

/**
 * Optional router navigation state passed from `CareTaskCreate` to `CareTaskDetail`.
 */
export interface CareTaskNavigationState {
  /** Inventory shortage warnings returned upon routine care task creation. */
  readonly shortageWarnings?: readonly TaskResourceShortageWarningDto[];
}
