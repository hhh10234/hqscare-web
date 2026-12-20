import { PaginatedListOfOrchardIndicatorItemResponse as PaginatedListOfOrchardIndicatorItemDto } from '@api/models/paginated-list-of-orchard-indicator-item-response';
import { SafeCareTaskDetailResponse as SafeCareTaskDetailDto } from '@api/models/safe-care-task-detail-response';
import { SafeCropSeasonDetailResponse as SafeCropSeasonDetailDto } from '@api/models/safe-crop-season-detail-response';
import { SafeExpectedCareDetailResponse as SafeExpectedCareDetailDto } from '@api/models/safe-expected-care-detail-response';
import { SafeFindingDetailResponse as SafeFindingDetailDto } from '@api/models/safe-finding-detail-response';
import { SafeInventoryItemDetailResponse as SafeInventoryItemDetailDto } from '@api/models/safe-inventory-item-detail-response';
import { OwnerOperationalError } from './owner-operational-state.model';

/**
 * Canonical operational indicators supported by UC-083 Owner Monitoring.
 */
export type CanonicalIndicator =
  | 'TodayWork'
  | 'UpcomingWork'
  | 'OverdueWork'
  | 'DueCare'
  | 'OverdueCare'
  | 'PendingVerification'
  | 'UnresolvedFindings'
  | 'InventoryShortages'
  | 'ActiveSeasons';

/**
 * Whitelist record types permitted for Safe Record Detail queries and drawer presentation.
 */
export type SafeRecordType =
  'CareTask' | 'ExpectedCare' | 'Finding' | 'InventoryItem' | 'CropSeason';

/**
 * Discriminated safe detail payload for a CareTask entity.
 */
export interface ValidatedCareTaskDetail {
  readonly recordType: 'CareTask';
  readonly recordId: string;
  readonly status: string;
  readonly title: string;
  readonly careTask: SafeCareTaskDetailDto;
}

/**
 * Discriminated safe detail payload for an ExpectedCare entity.
 */
export interface ValidatedExpectedCareDetail {
  readonly recordType: 'ExpectedCare';
  readonly recordId: string;
  readonly status: string;
  readonly title: string;
  readonly expectedCare: SafeExpectedCareDetailDto;
}

/**
 * Discriminated safe detail payload for an abnormal Finding entity.
 */
export interface ValidatedFindingDetail {
  readonly recordType: 'Finding';
  readonly recordId: string;
  readonly status: string;
  readonly title: string;
  readonly finding: SafeFindingDetailDto;
}

/**
 * Discriminated safe detail payload for an InventoryItem entity.
 */
export interface ValidatedInventoryItemDetail {
  readonly recordType: 'InventoryItem';
  readonly recordId: string;
  readonly status: string;
  readonly title: string;
  readonly inventoryItem: SafeInventoryItemDetailDto;
}

/**
 * Discriminated safe detail payload for an active CropSeason entity.
 */
export interface ValidatedCropSeasonDetail {
  readonly recordType: 'CropSeason';
  readonly recordId: string;
  readonly status: string;
  readonly title: string;
  readonly cropSeason: SafeCropSeasonDetailDto;
}

/**
 * Discriminated union of all validated safe record detail types.
 */
export type ValidatedRecordDetail =
  | ValidatedCareTaskDetail
  | ValidatedExpectedCareDetail
  | ValidatedFindingDetail
  | ValidatedInventoryItemDetail
  | ValidatedCropSeasonDetail;

/**
 * Scoped error type for indicator pagination failures.
 */
export type OwnerIndicatorError = OwnerOperationalError;

/**
 * Scoped error type for record detail resolution failures.
 */
export type OwnerDetailError = OwnerOperationalError;

/**
 * Immutable reactive snapshot encapsulating pagination and detail states.
 */
export interface IndicatorSnapshot {
  /** Unique context token per auth transition preventing stale cross-session callbacks. */
  readonly contextToken: object;
  /** Current paginated indicator list, or null when idle/loading/unauthorized. */
  readonly indicatorPage: PaginatedListOfOrchardIndicatorItemDto | null;
  /** True while an indicator pagination request is in flight. */
  readonly loadingIndicator: boolean;
  /** Operational error associated with indicator pagination. */
  readonly indicatorError: OwnerOperationalError | null;
  /** The currently selected canonical indicator card, or null. */
  readonly selectedIndicator: CanonicalIndicator | null;
  /** Validated safe record detail payload, or null when closed/idle. */
  readonly recordDetail: ValidatedRecordDetail | null;
  /** True while a safe record detail query is in flight. */
  readonly loadingDetail: boolean;
  /** Operational error associated with record detail query. */
  readonly detailError: OwnerOperationalError | null;
}
