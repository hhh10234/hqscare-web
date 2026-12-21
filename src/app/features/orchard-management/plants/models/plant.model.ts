import { MapSearchPlantResponse as MapSearchPlantDto } from '@api/models/map-search-plant-response';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';

/**
 * Orchard context bootstrap state reused across plant management pages.
 */
export type PlantOrchardState = InventoryOrchardState;

/**
 * View state for the orchard plant detail and status change page (`UC-038` & `UC-039`).
 */
export type PlantDetailViewState =
  'loading' | 'invalidId' | 'orchardNotFound' | 'notFound' | 'error' | 'ready';

/**
 * View state for the plant position history and replacement page (`UC-043` & `UC-040`).
 */
export type PlantPositionHistoryViewState =
  'loading' | 'invalidId' | 'orchardNotFound' | 'notFound' | 'error' | 'ready';

/**
 * Supported PrimeNG Tag severity values for plant lifecycle badges.
 */
export type PlantTagSeverity = 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';

/**
 * Normalized search filter state bound to `orchardMapSearch` for plants.
 */
export interface PlantSearchFilter {
  /** Optional orchard zone UUID filter. */
  readonly zoneId: string | null;
  /** Optional planting row UUID filter within the selected zone. */
  readonly rowId: string | null;
  /** Optional fruit type UUID filter. */
  readonly fruitTypeId?: string | null;
  /** Optional variety UUID filter. */
  readonly varietyId?: string | null;
  /** Selected plant lifecycle statuses; empty array omits filter parameter. */
  readonly lifecycleStatuses: readonly PlantLifecycleStatus[];
  /** Optional search keyword (trimmed, up to 100 characters). */
  readonly searchTerm: string;
}

/**
 * Selectable physical planting position option loaded via `plantPositionsGetPositions`.
 */
export interface PlantPositionOption {
  /** Plant position UUID. */
  readonly id: string;
  /** Numeric sequence position code within the planting row. */
  readonly positionCode: number;
  /** Whether the position currently has an associated plant record. */
  readonly hasPlant: boolean;
  /** Optimistic concurrency row version token of the position. */
  readonly rowVersion: string;
  /** Combined display label (`#code · Empty` or `#code · Occupied`). */
  readonly label: string;
}

/**
 * RFC 9457 extension payload returned on `409 Plant.OccupiedPositionsConfirmationRequired` (`UC-037`).
 */
export interface PlantOccupiedPositionsConfirmation {
  /** Identifiers of selected positions that are already occupied by active plants. */
  readonly occupiedPositionIds: readonly string[];
  /** Total count of occupied positions that would be skipped. */
  readonly occupiedCount: number;
  /** Total count of empty positions eligible for registration. */
  readonly remainingEmptyCount: number;
  /** Server snapshot token required when confirming registration of remaining empty positions. */
  readonly confirmationSnapshotToken: string;
}

/**
 * Individual open task item returned inside `409 Plant.OpenTasksNotConfirmed` (`UC-039` / `UC-040`).
 */
export interface PlantOpenTaskItem {
  /** Care or corrective task UUID. */
  readonly id: string;
  /** Task type (`RoutineCare` | `Corrective`). */
  readonly taskType: string;
  /** Target scope (`Zone` | `Row` | `Plant` | `SpecificPlants`). */
  readonly targetScope: string;
  /** Current care task status (`Scheduled` | `InProgress` | `Completed`). */
  readonly status: string;
  /** Scheduled calendar execution date (`YYYY-MM-DD`). */
  readonly executionDate: string;
}

/**
 * RFC 9457 extension payload returned on `409 Plant.OpenTasksNotConfirmed` (`UC-039` / `UC-040`).
 */
export interface PlantOpenTasksConfirmation {
  /** Open tasks targeting the plant that must be confirmed by the owner. */
  readonly openTasks: readonly PlantOpenTaskItem[];
  /** Total number of open tasks requiring confirmation. */
  readonly openTaskCount: number;
  /** Concurrency token representing the current open-tasks set. */
  readonly openTasksVersion: string;
}

/**
 * Discriminated classification for plant management endpoint failures.
 */
export type PlantFailureKind =
  | 'discarded'
  | 'validation'
  | 'conflict'
  | 'occupiedConfirmationRequired'
  | 'positionRequiresReplacement'
  | 'staleConfirmationSnapshot'
  | 'allPositionsOccupied'
  | 'openTasksNotConfirmed'
  | 'currentPlantChanged'
  | 'cannotChangeTerminalPlant'
  | 'noPlantToReplace'
  | 'activePlantAlreadyExistsAtPosition'
  | 'varietyInactive'
  | 'orchardInactive'
  | 'orchardNotFound'
  | 'notFound'
  | 'forbidden'
  | 'error';

/**
 * Normalized failure payload for plant read and mutation operations.
 */
export interface PlantFailure {
  /** Discriminated error category driving specialized banners, dialogs, and recovery actions. */
  readonly kind: PlantFailureKind;
  /** Safe localized English translation key for banner or dialog display. */
  readonly messageKey: string;
  /** Optional wire backend error code. */
  readonly errorCode?: string;
  /** Optional RFC 9457 trace identifier. */
  readonly traceId?: string;
  /** Top-level form field errors mapped to localized translation keys. */
  readonly fieldErrors: Readonly<Record<string, string>>;
  /** Additional form-level or unmapped validation error keys. */
  readonly unmappedErrors: readonly string[];
  /** True when transport or server error indicates an unknown outcome. */
  readonly uncertain: boolean;
  /** Structured confirmation details for `409 Plant.OccupiedPositionsConfirmationRequired`. */
  readonly occupiedConfirmation?: PlantOccupiedPositionsConfirmation;
  /** Position IDs requiring replacement workflow (`409 Plant.PositionRequiresReplacement`). */
  readonly requiresReplacementPositionIds?: readonly string[];
  /** Open task confirmation details for `409 Plant.OpenTasksNotConfirmed`. */
  readonly openTasksConfirmation?: PlantOpenTasksConfirmation;
}

/**
 * Discriminated result returned by `PlantService` operations.
 */
export type PlantResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: PlantFailure; readonly globallyHandled?: true };

/**
 * Discriminated replacement workflow state computed for a plant position (`UC-040`).
 */
export type PlantReplaceBranch =
  | { readonly kind: 'emptyPosition' }
  | {
      readonly kind: 'activePlant';
      readonly activePlantId: string;
      readonly rowVersion: string;
      readonly minPlantingDate: string;
    }
  | {
      readonly kind: 'endedPosition';
      readonly latestEndedEffectiveDate: string;
    };

/**
 * Normalized search response returned by `PlantService.searchPlants`.
 */
export interface PlantSearchResult {
  /** Matched plant entries returned from `orchardMapSearch`. */
  readonly items: readonly MapSearchPlantDto[];
  /** True when backend omitted additional plants (`truncatedTypes` includes `'Plant'`). */
  readonly truncated: boolean;
}

/**
 * Loaded planting row position snapshot returned by `PlantService.loadRowPositions`.
 */
export interface PlantRowPositionsSnapshot {
  /** Total configured positions in the row (`rowCount`). */
  readonly rowCount: number;
  /** Sorted selectable position options (`toPlantPositionOptions`). */
  readonly options: readonly PlantPositionOption[];
}
