import { OrchardObjectType } from '@api/models/orchard-object-type';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { Position2D } from './orchard-geo.model';

/**
 * Active tab in the Orchard Map spatial explorer drawer (`UC-044` summary / `UC-042` search).
 */
export type SpatialExplorerTab = 'summary' | 'search';

/**
 * Scope filters bound to `GET /api/orchards/{orchardId}/spatial-summary` (`UC-044`).
 */
export interface SpatialSummaryFilter {
  /** Optional zone UUID scope. */
  readonly zoneId: string | null;
  /** Optional fruit type UUID scope. */
  readonly fruitTypeId: string | null;
  /** Optional variety UUID scope. */
  readonly varietyId: string | null;
}

/**
 * Filter state bound to `GET /api/orchardmap/search` across all orchard object types (`UC-042`).
 */
export interface OrchardMapObjectSearchFilter {
  /** Optional trimmed search keyword. */
  readonly searchTerm: string;
  /** Optional orchard zone UUID filter. */
  readonly zoneId: string | null;
  /** Optional planting row UUID filter within a selected zone. */
  readonly rowId: string | null;
  /** Optional fruit type UUID filter. */
  readonly fruitTypeId: string | null;
  /** Optional variety UUID filter. */
  readonly varietyId: string | null;
  /** Optional occupancy filter for positions (`true` empty, `false` occupied, `null` all). */
  readonly isEmptyPosition: boolean | null;
  /** Selected plant lifecycle statuses. */
  readonly lifecycleStatuses: readonly PlantLifecycleStatus[];
  /** Selected orchard object types to include in search results. */
  readonly objectTypes: readonly OrchardObjectType[];
}

/**
 * Normalized failure payload for spatial summary and map object search requests.
 */
export interface SpatialExplorerFailure {
  /** Discriminated error category for retry and inline recovery UI. */
  readonly kind: 'discarded' | 'validation' | 'orchardNotFound' | 'forbidden' | 'error';
  /** Safe localized English translation key for banner display. */
  readonly messageKey: string;
  /** Optional backend error code. */
  readonly errorCode?: string;
  /** Optional RFC 9457 trace identifier. */
  readonly traceId?: string;
}

/**
 * Discriminated result wrapper returned by `OrchardSpatialExplorerService`.
 */
export type SpatialExplorerResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: SpatialExplorerFailure };

/**
 * Selection and viewport target emitted when the user focuses an entity from spatial search/summary.
 */
export type SpatialMapTargetEvent =
  | { readonly kind: 'configureBoundary' }
  | { readonly kind: 'zone'; readonly zoneId: string; readonly points: readonly Position2D[] }
  | {
      readonly kind: 'row';
      readonly zoneId: string;
      readonly rowId: string;
      readonly points: readonly Position2D[];
    }
  | {
      readonly kind: 'position';
      readonly zoneId: string;
      readonly rowId: string;
      readonly positionId: string;
      readonly points: readonly Position2D[];
    };
