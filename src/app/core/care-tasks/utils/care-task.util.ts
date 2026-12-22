import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { CareTasksGetPaged$Params } from '@api/fn/care-tasks/care-tasks-get-paged';
import { CropSeasonsGetCareSchedule$Params } from '@api/fn/crop-seasons/crop-seasons-get-care-schedule';
import { OrchardsGetCareSchedule$Params } from '@api/fn/orchards/orchards-get-care-schedule';
import { CancelCareTaskRequest as CancelCareTaskRequestDto } from '@api/models/cancel-care-task-request';
import { CareScheduleItemResponse as CareScheduleItemDto } from '@api/models/care-schedule-item-response';
import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CareTaskStatus } from '@api/models/care-task-status';
import { CareTaskTargetScope } from '@api/models/care-task-target-scope';
import { CareTaskType } from '@api/models/care-task-type';
import { CompleteCareTaskRequest as CompleteCareTaskRequestDto } from '@api/models/complete-care-task-request';
import { CreateRoutineCareTaskRequest as CreateRoutineCareTaskRequestDto } from '@api/models/create-routine-care-task-request';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { InventoryItemType } from '@api/models/inventory-item-type';
import { MapSearchPlantResponse as MapSearchPlantDto } from '@api/models/map-search-plant-response';
import { PlannedResourceInput as PlannedResourceInputDto } from '@api/models/planned-resource-input';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { RequestCareTaskReworkRequest as RequestCareTaskReworkRequestDto } from '@api/models/request-care-task-rework-request';
import { RescheduleCareTaskRequest as RescheduleCareTaskRequestDto } from '@api/models/reschedule-care-task-request';
import { ResourceResponse as ResourceDto } from '@api/models/resource-response';
import { ResourceVerificationItem as ResourceVerificationItemDto } from '@api/models/resource-verification-item';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { UpdateCareTaskDetailsRequest as UpdateCareTaskDetailsRequestDto } from '@api/models/update-care-task-details-request';
import { UpdateCareTaskNotesRequest as UpdateCareTaskNotesRequestDto } from '@api/models/update-care-task-notes-request';
import { UserProfileResponse as UserProfileDto } from '@api/models/user-profile-response';
import { VerifyCareTaskRequest as VerifyCareTaskRequestDto } from '@api/models/verify-care-task-request';
import { WorkerRejoinRequestItemResponse as WorkerRejoinRequestItemDto } from '@api/models/worker-rejoin-request-item-response';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import {
  CARE_SCHEDULE_OPERATIONAL_STATE_LABELS,
  CARE_SCHEDULE_OPERATIONAL_STATE_SEVERITY,
  CARE_SCHEDULE_STATUS_LABELS,
  CARE_SCHEDULE_STATUS_SEVERITY,
  CARE_TASK_EXECUTION_LIMITS,
  CARE_TASK_LIMITS,
  CARE_TASK_PHOTO_ALLOWED_EXTENSIONS,
  CARE_TASK_PHOTO_ALLOWED_MIME_TYPES,
  CARE_TASK_REJOIN_SEAT_CLASS_LABELS,
  CARE_TASK_REJOIN_STATUS_LABELS,
  CARE_TASK_REJOIN_STATUS_SEVERITY,
  CARE_TASK_RESERVATION_STATUS_LABELS,
  CARE_TASK_TARGET_SCOPE_LABELS,
} from '../constants/care-task.constants';
import {
  CARE_RECURRENCE_LABEL_KEYS,
  CROP_SEASON_STAGE_STATUS_LABEL_KEYS,
} from '@core/crop-seasons/constants/crop-season.constants';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_STATUS_SEVERITY,
  CARE_TASK_TYPE_LABELS,
  CARE_TASK_TYPE_SEVERITY,
  EXECUTION_METHOD_LABELS,
} from '@core/labor-costs/constants/labor-cost.constants';
import {
  CareScheduleFilterState,
  CareTaskFilterState,
  CareTaskPhotoMimeType,
  CareTaskTagSeverity,
  CropSeasonLookupOption,
  CropSeasonStageLookupOption,
  ExpectedCareLookupOption,
  PlantingRowLookupOption,
  PlantLookupOption,
  PlannedResourceRowDraft,
  PlannedResourceSnapshotKey,
  PhotoValidationResult,
  ResourceVerificationRowMeta,
  WorkerCandidateOption,
} from '../models/care-task.model';
import { InventoryItemLookupOption } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { normalizeOptionalText } from '@core/labor-costs/utils/labor-cost.util';
import { formatDateOnly } from '@core/operational-expenses/utils/operational-expense.util';
import { hasAtMostDecimals } from '@core/inventory/utils/stock-movement-form.util';

const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Strongly typed reactive form group for a single planned resource line item.
 */
export type PlannedResourceFormGroup = FormGroup<{
  uid: FormControl<string>;
  inventoryItemId: FormControl<string | null>;
  plannedQuantity: FormControl<number | null>;
}>;

/**
 * Returns today's calendar date (`YYYY-MM-DD`) in Vietnam timezone (`UTC+7`, no DST),
 * independent of the browser's host timezone.
 *
 * @param now - Reference instant (defaults to current clock time).
 * @returns {string} Vietnam local calendar date in `YYYY-MM-DD` format.
 */
export function todayVietnamCalendarDate(now: Date = new Date()): string {
  const vnTime = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnTime.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns a local midnight `Date` representing today in Vietnam timezone (`UTC+7`)
 * for PrimeNG DatePicker `[minDate]` bounds.
 *
 * @param now - Reference instant (defaults to current clock time).
 * @returns {Date} Local midnight Date corresponding to Vietnam's current calendar day.
 */
export function todayVietnamMinDate(now: Date = new Date()): Date {
  return parseLocalDate(todayVietnamCalendarDate(now)) ?? new Date();
}

/**
 * Checks whether a picked calendar Date is on or after today's calendar date in Vietnam (`UTC+7`).
 * Returns true when `candidate` is null so required validation handles empty state cleanly.
 *
 * @param candidate - Picked local Date or null.
 * @param now - Reference instant (defaults to current clock time).
 * @returns {boolean} True when unset or not earlier than today in Vietnam timezone.
 */
export function isCalendarDateNotInPastVietnam(
  candidate: Date | null,
  now: Date = new Date(),
): boolean {
  if (candidate === null) {
    return true;
  }
  const candidateStr = formatLocalDate(candidate);
  if (candidateStr === null) {
    return false;
  }
  return compareCalendarDates(candidateStr, todayVietnamCalendarDate(now)) >= 0;
}

/**
 * Checks whether optional `fromDate` and `toDate` bounds form a valid non-inverted date range.
 *
 * @param fromDate - Optional start Date or null.
 * @param toDate - Optional end Date or null.
 * @returns {boolean} True when either bound is null or `fromDate <= toDate`.
 */
export function isFromDateOnOrBeforeToDate(fromDate: Date | null, toDate: Date | null): boolean {
  if (fromDate === null || toDate === null) {
    return true;
  }
  const fromStr = formatLocalDate(fromDate);
  const toStr = formatLocalDate(toDate);
  if (fromStr === null || toStr === null) {
    return false;
  }
  return compareCalendarDates(fromStr, toStr) <= 0;
}

/**
 * Formats a `YYYY-MM-DD` calendar date string to `dd/MM/yyyy` without timezone shift.
 *
 * @param value - Backend calendar date string or null/undefined.
 * @returns {string} Formatted `dd/MM/yyyy` date string or `'—'` when absent/invalid.
 */
export function formatCareTaskCalendarDate(value: string | null | undefined): string {
  if (!isValidCalendarDateString(value)) {
    return '—';
  }
  return formatDateOnly(value);
}

/**
 * Builds API query parameters for paginated orchard care tasks (`UC-051`).
 * Always attaches `memberOrchardId`, converts zero-based UI page index to 1-based pageNumber,
 * omits null filters, and sends `isOverdueOnly: true` only when toggled on.
 *
 * @param orchardId - Active member orchard UUID.
 * @param filters - Normalized care task list filters.
 * @param pageIndex - Zero-based UI pagination page index.
 * @param pageSize - Requested items per page.
 * @returns {CareTasksGetPaged$Params} Query parameters for `careTasksGetPaged`.
 */
export function buildCareTasksPagedQuery(
  orchardId: string,
  filters: CareTaskFilterState,
  pageIndex: number,
  pageSize: number,
): CareTasksGetPaged$Params {
  const query: CareTasksGetPaged$Params = {
    memberOrchardId: orchardId,
    pageNumber: pageIndex + 1,
    pageSize,
  };

  if (filters.status !== null) {
    query.status = filters.status;
  }
  if (filters.taskType !== null) {
    query.taskType = filters.taskType;
  }
  if (typeof filters.zoneId === 'string' && filters.zoneId.trim().length > 0) {
    query.zoneId = filters.zoneId.trim();
  }
  if (typeof filters.cropSeasonId === 'string' && filters.cropSeasonId.trim().length > 0) {
    query.cropSeasonId = filters.cropSeasonId.trim();
  }
  if (isValidCalendarDateString(filters.fromDate)) {
    query.fromDate = filters.fromDate;
  }
  if (isValidCalendarDateString(filters.toDate)) {
    query.toDate = filters.toDate;
  }
  if (filters.isOverdueOnly) {
    query.isOverdueOnly = true;
  }

  return query;
}

/**
 * Determines whether any schedule filter is currently active.
 *
 * @param filters - Current care task filter state.
 * @returns {boolean} True when at least one filter criterion is populated.
 */
export function hasActiveCareTaskFilters(filters: CareTaskFilterState): boolean {
  return (
    filters.status !== null ||
    filters.taskType !== null ||
    filters.zoneId !== null ||
    filters.cropSeasonId !== null ||
    filters.fromDate !== null ||
    filters.toDate !== null ||
    filters.isOverdueOnly
  );
}

/**
 * Determines whether any Care Schedule timeline filter is currently active (`UC-051`).
 *
 * @param filters - Current consolidated schedule timeline filter state.
 * @returns {boolean} True when at least one filter criterion is populated.
 */
export function hasActiveCareScheduleFilters(filters: CareScheduleFilterState): boolean {
  return (
    filters.cropSeasonId !== null ||
    filters.zoneId !== null ||
    filters.stageId !== null ||
    filters.careType !== null ||
    filters.statuses.length > 0 ||
    filters.operationalStates.length > 0 ||
    filters.fromDate !== null ||
    filters.toDate !== null
  );
}

/**
 * Builds shared Care Schedule timeline query parameters and omits blank/empty list tokens
 * so backend enum list validation never receives empty strings (`CareSchedule.*.Invalid`).
 *
 * @param filters - Normalized Care Schedule filter state.
 * @param pageIndex - Zero-based UI pagination page index.
 * @param pageSize - Requested page size.
 * @returns {Omit<OrchardsGetCareSchedule$Params, 'orchardId'>} Query object compatible with both orchard and season endpoints.
 */
function buildCommonCareScheduleParams(
  filters: CareScheduleFilterState,
  pageIndex: number,
  pageSize: number,
): Omit<OrchardsGetCareSchedule$Params, 'orchardId' | 'cropSeasonId'> {
  const query: Omit<OrchardsGetCareSchedule$Params, 'orchardId' | 'cropSeasonId'> = {
    pageNumber: pageIndex + 1,
    pageSize,
  };

  if (typeof filters.zoneId === 'string' && filters.zoneId.trim().length > 0) {
    query.zoneId = filters.zoneId.trim();
  }
  if (typeof filters.stageId === 'string' && filters.stageId.trim().length > 0) {
    query.stageId = filters.stageId.trim();
  }
  if (isValidCalendarDateString(filters.fromDate)) {
    query.fromDate = filters.fromDate;
  }
  if (isValidCalendarDateString(filters.toDate)) {
    query.toDate = filters.toDate;
  }
  if (filters.careType === 'Recurring' || filters.careType === 'OneTime') {
    query.careType = filters.careType;
  }
  if (filters.statuses.length > 0) {
    query.status = filters.statuses.join(',');
  }
  if (filters.operationalStates.length > 0) {
    query.operationalState = filters.operationalStates.join(',');
  }

  return query;
}

/**
 * Builds API query parameters for orchard-wide Care Schedule timeline (`Orchards_GetCareSchedule`).
 *
 * @param orchardId - Active member orchard UUID.
 * @param filters - Normalized Care Schedule filter state.
 * @param pageIndex - Zero-based UI pagination index.
 * @param pageSize - Requested items per page.
 * @returns {OrchardsGetCareSchedule$Params} Query parameters for `orchardsGetCareSchedule`.
 */
export function buildOrchardCareScheduleQuery(
  orchardId: string,
  filters: CareScheduleFilterState,
  pageIndex: number,
  pageSize: number,
): OrchardsGetCareSchedule$Params {
  const query: OrchardsGetCareSchedule$Params = {
    orchardId,
    ...buildCommonCareScheduleParams(filters, pageIndex, pageSize),
  };
  if (typeof filters.cropSeasonId === 'string' && filters.cropSeasonId.trim().length > 0) {
    query.cropSeasonId = filters.cropSeasonId.trim();
  }
  return query;
}

/**
 * Builds API query parameters for season-scoped Care Schedule timeline (`CropSeasons_GetCareSchedule`).
 *
 * @param cropSeasonId - Selected crop season UUID.
 * @param filters - Normalized Care Schedule filter state.
 * @param pageIndex - Zero-based UI pagination index.
 * @param pageSize - Requested items per page.
 * @returns {CropSeasonsGetCareSchedule$Params} Query parameters for `cropSeasonsGetCareSchedule`.
 */
export function buildCropSeasonCareScheduleQuery(
  cropSeasonId: string,
  filters: CareScheduleFilterState,
  pageIndex: number,
  pageSize: number,
): CropSeasonsGetCareSchedule$Params {
  return {
    cropSeasonId,
    ...buildCommonCareScheduleParams(filters, pageIndex, pageSize),
  };
}

/**
 * Determines whether a Care Schedule timeline row represents an uninstantiated `ExpectedCare`
 * item rather than a created `CareTask` (`UC-051`).
 *
 * @param item - Timeline entry returned by Care Schedule endpoint.
 * @returns {boolean} True when row represents a planned expected care action awaiting task creation.
 */
export function isExpectedCareScheduleItem(item: CareScheduleItemDto): boolean {
  return item.itemKind === 'ExpectedCare' || item.status === 'Planned';
}

/**
 * Builds form prefill parameters for `CareTaskCreate` from an `ExpectedCare` timeline row (`UC-051`).
 *
 * @param item - ExpectedCare timeline entry from `CareScheduleResponseDto`.
 * @returns {Record<string, string>} Non-empty parameters for the care task form.
 */
export function buildCreateTaskQueryFromExpectedCare(
  item: CareScheduleItemDto,
): Record<string, string> {
  const params: Record<string, string> = {};
  if (typeof item.cropSeasonId === 'string' && item.cropSeasonId.trim().length > 0) {
    params['cropSeasonId'] = item.cropSeasonId.trim();
  }
  if (typeof item.cropSeasonStageId === 'string' && item.cropSeasonStageId.trim().length > 0) {
    params['cropSeasonStageId'] = item.cropSeasonStageId.trim();
  }
  const expectedCareId =
    typeof item.expectedCareId === 'string' && item.expectedCareId.trim().length > 0
      ? item.expectedCareId.trim()
      : isExpectedCareScheduleItem(item) && typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim()
        : null;
  if (expectedCareId !== null) {
    params['expectedCareId'] = expectedCareId;
  }
  return params;
}

/**
 * Resolves localized label key and PrimeNG Tag severity for a Care Schedule status (`UC-051`).
 *
 * @param status - Schedule status string (`Scheduled | InProgress | Completed | Verified | Cancelled | Planned`).
 * @returns {{ labelKey: string; severity: CareTaskTagSeverity }} Localized status display metadata.
 */
export function resolveCareScheduleStatusDisplay(status: string | null | undefined): {
  labelKey: string;
  severity: CareTaskTagSeverity;
} {
  if (
    status === 'Scheduled' ||
    status === 'InProgress' ||
    status === 'Completed' ||
    status === 'Verified' ||
    status === 'Cancelled' ||
    status === 'Planned'
  ) {
    return {
      labelKey: CARE_SCHEDULE_STATUS_LABELS[status],
      severity: CARE_SCHEDULE_STATUS_SEVERITY[status],
    };
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized label key and PrimeNG Tag severity for a Care Schedule operational state (`UC-051`).
 *
 * @param state - Operational state string (`WaitingVerification | Overdue | Due | Normal`).
 * @returns {{ labelKey: string; severity: CareTaskTagSeverity }} Localized operational state display metadata.
 */
export function resolveOperationalStateDisplay(state: string | null | undefined): {
  labelKey: string;
  severity: CareTaskTagSeverity;
} {
  if (
    state === 'WaitingVerification' ||
    state === 'Overdue' ||
    state === 'Due' ||
    state === 'Normal'
  ) {
    return {
      labelKey: CARE_SCHEDULE_OPERATIONAL_STATE_LABELS[state],
      severity: CARE_SCHEDULE_OPERATIONAL_STATE_SEVERITY[state],
    };
  }
  return {
    labelKey: state && state.trim().length > 0 ? state : '—',
    severity: 'secondary',
  };
}

/**
 * Converts crop season summaries into filterable PrimeNG Select options.
 *
 * @param seasons - Crop season summary DTOs returned by `cropSeasonsGetPaged`.
 * @returns {CropSeasonLookupOption[]} Normalized options preserving backend order.
 */
export function toCropSeasonLookupOptions(
  seasons: readonly CropSeasonSummaryDto[],
): CropSeasonLookupOption[] {
  const options: CropSeasonLookupOption[] = [];
  for (const season of seasons) {
    if (typeof season.id !== 'string' || season.id.trim().length === 0) {
      continue;
    }
    const name = season.seasonName?.trim() || '—';
    const zoneName = season.zoneName?.trim() ?? '';
    const status = season.status?.trim() ?? '';
    options.push({
      id: season.id,
      name,
      zoneName,
      status,
      label: zoneName ? `${name} · ${zoneName}` : name,
    });
  }
  return options;
}

/**
 * Gets a translation key for a standard action without treating custom names as keys.
 * @param name - Action name supplied by the care plan.
 * @returns {string | null} Translation key for a known action.
 */
export function resolveCareActionLabelKey(name: string | null | undefined): string | null {
  const standardName = name?.trim();
  switch (standardName) {
    case 'Watering':
    case 'Pruning':
    case 'Pesticide':
    case 'Fertilization':
      return standardName;
    case 'Fertilizing':
      return 'Fertilization';
    default:
      return null;
  }
}

/**
 * Resolves the responsible owner's name only when the available profile matches the assignment.
 * @param ownerId - Owner ID stored on the expected care record.
 * @param profile - Active user's profile, when available.
 * @returns {string | null} Display name, or null when the assignment cannot be resolved.
 */
export function resolveAssignedCareOwnerName(
  ownerId: string,
  profile: Pick<UserProfileDto, 'id' | 'fullName'> | null,
): string | null {
  return profile?.id.toLowerCase() === ownerId.toLowerCase()
    ? profile.fullName.trim() || null
    : null;
}

/**
 * Extracts selectable stage options from a loaded crop season detail sorted ascending by `stageOrder`.
 *
 * @param season - Crop season detail DTO returned by `cropSeasonsGetById`.
 * @returns {CropSeasonStageLookupOption[]} Ordered seasonal stages belonging to the crop season.
 */
export function extractCropSeasonStageOptions(
  season: CropSeasonDetailDto | null,
): CropSeasonStageLookupOption[] {
  const sorted = [...(season?.stages ?? [])].sort(
    (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
  );
  const options: CropSeasonStageLookupOption[] = [];
  for (const stage of sorted) {
    if (typeof stage.stageId !== 'string' || stage.stageId.trim().length === 0) {
      continue;
    }
    const stageOrder = stage.stageOrder ?? 0;
    const stageName = stage.stageName?.trim() || '—';
    const status = stage.status?.trim() ?? '';
    const statusText =
      status && Object.prototype.hasOwnProperty.call(CROP_SEASON_STAGE_STATUS_LABEL_KEYS, status)
        ? CROP_SEASON_STAGE_STATUS_LABEL_KEYS[status]
        : status;
    const base = stageOrder > 0 ? `${stageOrder}. ${stageName}` : stageName;
    options.push({
      id: stage.stageId,
      stageOrder,
      stageName,
      status,
      label: statusText ? `${base} (${statusText})` : base,
    });
  }
  return options;
}

/**
 * Extracts optional expected care options belonging strictly to `cropSeasonStageId`
 * within the loaded crop season detail.
 *
 * @param season - Loaded crop season detail DTO.
 * @param cropSeasonStageId - Selected crop season stage UUID.
 * @returns {ExpectedCareLookupOption[]} Matching expected care options for the selected stage.
 */
export function extractExpectedCareOptions(
  season: CropSeasonDetailDto | null,
  cropSeasonStageId: string | null,
): ExpectedCareLookupOption[] {
  if (!season || typeof cropSeasonStageId !== 'string' || cropSeasonStageId.trim().length === 0) {
    return [];
  }
  const matchingStage = (season.stages ?? []).find((stage) => stage.stageId === cropSeasonStageId);
  if (!matchingStage) {
    return [];
  }

  const options: ExpectedCareLookupOption[] = [];
  for (const care of matchingStage.expectedCares ?? []) {
    if (typeof care.expectedCareId !== 'string' || care.expectedCareId.trim().length === 0) {
      continue;
    }
    const careType = care.careType?.trim() || '—';
    const recurrence = care.recurrence?.trim() ?? '';
    const recurrenceText =
      recurrence && Object.prototype.hasOwnProperty.call(CARE_RECURRENCE_LABEL_KEYS, recurrence)
        ? CARE_RECURRENCE_LABEL_KEYS[recurrence]
        : recurrence;
    const expectedDate = care.expectedDate?.trim() ?? '';
    const dateLabel = formatCareTaskCalendarDate(expectedDate);
    const meta = [dateLabel !== '—' ? dateLabel : '', recurrenceText].filter(Boolean).join(' · ');

    options.push({
      id: care.expectedCareId,
      careType,
      recurrence,
      expectedDate,
      label: meta ? `${careType} (${meta})` : careType,
    });
  }
  return options;
}

/**
 * Maps planting row DTOs into PrimeNG Select options by name.
 *
 * @param rows - Planting row DTOs returned by `plantingRowsGetRows`.
 * @returns {PlantingRowLookupOption[]} Normalized row options preserving input order.
 */
export function toPlantingRowLookupOptions(
  rows: readonly PlantingRowDto[],
): PlantingRowLookupOption[] {
  const options: PlantingRowLookupOption[] = [];
  for (const row of rows) {
    if (typeof row.id !== 'string' || row.id.trim().length === 0) {
      continue;
    }
    const name = row.rowName?.trim() ?? '';
    const label = name || '—';
    options.push({
      id: row.id,
      zoneId: row.zoneId ?? '',
      name,
      label,
    });
  }
  return options;
}

/**
 * Maps `MapSearchPlantDto` items into PrimeNG Select / MultiSelect options.
 *
 * @param plants - Active plant DTOs returned by `orchardMapSearch`.
 * @returns {PlantLookupOption[]} Normalized plant options with position, variety, row, and zone labels.
 */
export function toPlantLookupOptions(plants: readonly MapSearchPlantDto[]): PlantLookupOption[] {
  const options: PlantLookupOption[] = [];
  for (const plant of plants) {
    if (typeof plant.id !== 'string' || plant.id.trim().length === 0) {
      continue;
    }
    const positionLabel = `#${plant.positionCode}`;
    const varietyName = plant.varietyName?.trim() || '—';
    const rowName = plant.rowName?.trim() ?? '';
    const zoneName = plant.zoneName?.trim() ?? '';
    const location = [rowName, zoneName].filter(Boolean).join(' / ');
    options.push({
      id: plant.id,
      zoneId: plant.zoneId,
      rowId: plant.rowId,
      positionCode: plant.positionCode,
      varietyName,
      rowName,
      zoneName,
      label: location
        ? `${positionLabel} · ${varietyName} (${location})`
        : `${positionLabel} · ${varietyName}`,
    });
  }
  return options;
}

/**
 * Merges newly fetched active plant options with previously selected plant options in the same zone
 * so narrowing row or search filters in `SpecificPlants` does not drop selected chips.
 *
 * @param fetched - Latest active plant options returned by `orchardMapSearch`.
 * @param selected - Previously cached options for currently selected plant IDs.
 * @param zoneId - Active target zone UUID filtering out cross-zone stale entries.
 * @returns {PlantLookupOption[]} Deduplicated merged plant options.
 */
export function mergeSelectedPlantOptions(
  fetched: readonly PlantLookupOption[],
  selected: readonly PlantLookupOption[],
  zoneId: string | null,
): PlantLookupOption[] {
  const seen = new Set(fetched.map((item) => item.id));
  const merged = [...fetched];
  for (const item of selected) {
    if (seen.has(item.id)) {
      continue;
    }
    if (zoneId !== null && item.zoneId !== zoneId) {
      continue;
    }
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}

/**
 * Merges active orchard inventory options with retired inventory items referenced by existing task resources
 * so editing a `Scheduled` care task never silently drops previously linked retired items.
 *
 * @param activeOptions - Active inventory lookup options for the orchard.
 * @param resources - Existing `ResourceDto[]` from `CareTaskDetailDto`.
 * @returns {InventoryItemLookupOption[]} Combined inventory options including retired fallbacks.
 */
export function mergeTaskInventoryItemOptions(
  activeOptions: readonly InventoryItemLookupOption[],
  resources: readonly ResourceDto[] | undefined,
): InventoryItemLookupOption[] {
  const seenIds = new Set(activeOptions.map((option) => option.id));
  const merged = [...activeOptions];

  for (const res of resources ?? []) {
    const itemId = res.inventoryItemId;
    if (!itemId || seenIds.has(itemId)) {
      continue;
    }
    seenIds.add(itemId);
    const name = res.inventoryItemName || itemId;
    const unit = res.unitName || '';
    merged.push({
      id: itemId,
      name,
      stockUnitName: unit,
      label: unit ? `${name} (${unit})` : name,
      retired: true,
    });
  }

  return merged;
}

/**
 * Indexes the quantity an existing care task already reserves per inventory item.
 * Used to add the task's own reservation back to the available quantity while editing it.
 *
 * @param resources - Existing `ResourceDto[]` from `CareTaskDetailDto`, or undefined when not loaded.
 * @returns {ReadonlyMap<string, number>} Reserved quantity keyed by inventory item id.
 */
export function toReservedQuantityByItem(
  resources: readonly ResourceDto[] | undefined,
): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  for (const res of resources ?? []) {
    if (res.inventoryItemId) {
      map.set(res.inventoryItemId, res.reservedQuantity);
    }
  }
  return map;
}

/**
 * Resolves the available quantity to show for a planned resource row: the inventory available quantity
 * plus what this task already reserves for the same item, rounded to 4 decimal places.
 *
 * @param option - Selected inventory lookup option, if known.
 * @param reservedForThisTask - Quantity this task already reserves for the item (0 when creating).
 * @returns {number | null} Effective available quantity, or null when the option has no available quantity.
 */
export function resolveEffectiveAvailableQuantity(
  option: InventoryItemLookupOption | undefined,
  reservedForThisTask: number,
): number | null {
  if (option === undefined || option.availableQuantity === undefined) {
    return null;
  }
  return Math.round((option.availableQuantity + reservedForThisTask) * 10_000) / 10_000;
}

/**
 * Tells whether a planned quantity exceeds the effective available quantity. Used only for a warning; saving is never blocked.
 *
 * @param plannedQuantity - Planned quantity entered in the row, or null when empty.
 * @param effectiveAvailable - Effective available quantity, or null when unknown.
 * @returns {boolean} True when both values are known and the planned quantity is strictly greater.
 */
export function isPlannedQuantityOverAvailable(
  plannedQuantity: number | null,
  effectiveAvailable: number | null,
): boolean {
  if (
    plannedQuantity === null ||
    !Number.isFinite(plannedQuantity) ||
    effectiveAvailable === null
  ) {
    return false;
  }
  return plannedQuantity > effectiveAvailable;
}

/**
 * Validates that a planned resource quantity is strictly positive, finite, `< 1e14`,
 * and uses at most 4 decimal places.
 *
 * @param value - Candidate quantity value.
 * @returns {boolean} True when value is valid for `PlannedResourceInputDto.plannedQuantity`.
 */
export function isValidPlannedQuantity(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0 &&
    value < CARE_TASK_LIMITS.quantityExclusiveMax &&
    hasAtMostDecimals(value, CARE_TASK_LIMITS.quantityDecimals)
  );
}

/**
 * Finds inventory item IDs that appear more than once across planned resource rows.
 *
 * @param itemIds - Selected inventory item IDs across all rows.
 * @returns {ReadonlySet<string>} Set of duplicated inventory item UUIDs.
 */
export function findDuplicateInventoryItemIds(
  itemIds: readonly (string | null | undefined)[],
): ReadonlySet<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const id of itemIds) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      continue;
    }
    const normalized = id.trim();
    if (seen.has(normalized)) {
      duplicates.add(normalized);
    } else {
      seen.add(normalized);
    }
  }
  return duplicates;
}

/**
 * Angular validator ensuring planned resource `inventoryItemId` is unique across sibling rows.
 *
 * @param getSiblingIds - Callback returning all `inventoryItemId` values in the `FormArray`.
 * @returns {ValidatorFn} Validator emitting `{ duplicateInventoryItem: true }` on duplicates.
 */
export function uniqueInventoryItemValidator(
  getSiblingIds: () => readonly (string | null | undefined)[],
): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value: unknown = control.value;
    if (typeof value !== 'string' || value.trim().length === 0) {
      return null;
    }
    const duplicates = findDuplicateInventoryItemIds(getSiblingIds());
    return duplicates.has(value.trim()) ? { duplicateInventoryItem: true } : null;
  };
}

/**
 * Angular validator enforcing `plannedQuantity > 0`, `< 1e14`, and at most 4 decimal places.
 *
 * @param control - Control containing a planned quantity number.
 * @returns {ValidationErrors | null} `{ invalidQuantity: true }` when invalid, else null.
 */
export function plannedQuantityValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return isValidPlannedQuantity(value) ? null : { invalidQuantity: true };
}

/**
 * Angular validator enforcing a non-empty array of unique plant IDs for `SpecificPlants` scope.
 *
 * @param control - MultiSelect control holding selected plant UUIDs.
 * @returns {ValidationErrors | null} `{ required: true }`, `{ duplicatePlantIds: true }`, or null.
 */
export function nonEmptyUniquePlantIdsValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (!Array.isArray(value) || value.length === 0) {
    return { required: true };
  }
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0) {
      return { required: true };
    }
    if (seen.has(item)) {
      return { duplicatePlantIds: true };
    }
    seen.add(item);
  }
  return null;
}

/**
 * Creates a strongly typed `PlannedResourceFormGroup` with sibling-uniqueness and decimal precision validation.
 *
 * @param fb - NonNullableFormBuilder instance.
 * @param uid - Stable unique client row identifier.
 * @param getSiblingIds - Callback collecting `inventoryItemId` values from all rows.
 * @param initial - Optional initial draft values.
 * @returns {PlannedResourceFormGroup} Initialized planned resource reactive group.
 */
export function createPlannedResourceFormGroup(
  fb: NonNullableFormBuilder,
  uid: string,
  getSiblingIds: () => readonly (string | null)[],
  initial?: Partial<PlannedResourceRowDraft>,
): PlannedResourceFormGroup {
  return fb.group({
    uid: fb.control(uid),
    inventoryItemId: new FormControl<string | null>(initial?.inventoryItemId ?? null, {
      validators: [Validators.required, uniqueInventoryItemValidator(getSiblingIds)],
    }),
    plannedQuantity: new FormControl<number | null>(initial?.plannedQuantity ?? null, {
      validators: [Validators.required, plannedQuantityValidator],
    }),
  });
}

/**
 * Builds a complete `FormArray<PlannedResourceFormGroup>` from draft entries and validates sibling uniqueness.
 *
 * @param fb - NonNullableFormBuilder instance.
 * @param drafts - Initial planned resource rows.
 * @param createUid - Factory generating stable row UIDs.
 * @returns {FormArray<PlannedResourceFormGroup>} Validated reactive FormArray.
 */
export function buildPlannedResourcesFormArray(
  fb: NonNullableFormBuilder,
  drafts: readonly PlannedResourceRowDraft[],
  createUid: () => string,
): FormArray<PlannedResourceFormGroup> {
  const array = fb.array<PlannedResourceFormGroup>([]);
  /**
   * Collects currently selected inventory item IDs across all planned resource rows.
   *
   * @returns {readonly (string | null)[]} List of inventory item IDs.
   */
  const getSiblingIds = (): readonly (string | null)[] =>
    array.controls.map((ctrl) => ctrl.controls.inventoryItemId.value);

  for (const draft of drafts) {
    array.push(createPlannedResourceFormGroup(fb, draft.uid || createUid(), getSiblingIds, draft));
  }

  for (const ctrl of array.controls) {
    ctrl.controls.inventoryItemId.updateValueAndValidity({ onlySelf: true, emitEvent: false });
  }

  return array;
}

/**
 * Extracts validated `PlannedResourceInputDto[]` and a parallel submit-time UID snapshot
 * from a `FormArray<PlannedResourceFormGroup>`.
 *
 * @param array - Planned resources reactive FormArray.
 * @returns {{ items: PlannedResourceInputDto[]; snapshot: readonly PlannedResourceSnapshotKey[] }} API payload list and UID snapshot.
 */
export function extractPlannedResourcesAndSnapshot(array: FormArray<PlannedResourceFormGroup>): {
  items: PlannedResourceInputDto[];
  snapshot: readonly PlannedResourceSnapshotKey[];
} {
  const items: PlannedResourceInputDto[] = [];
  const snapshot: PlannedResourceSnapshotKey[] = [];

  for (const row of array.controls) {
    const raw = row.getRawValue();
    items.push({
      inventoryItemId: raw.inventoryItemId ?? '',
      plannedQuantity: raw.plannedQuantity ?? 0,
    });
    snapshot.push({ uid: raw.uid });
  }

  return { items, snapshot };
}

/**
 * Deduplicates non-empty string identifiers while preserving selection order.
 *
 * @param ids - Candidate plant UUIDs.
 * @returns {string[]} Unique non-empty plant UUID list.
 */
export function deduplicateStringIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && id.trim().length > 0 && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

/**
 * Builds a clean `CreateRoutineCareTaskRequestDto` ensuring inactive `targetScope` fields
 * are explicitly cleared to `null` and `executionDate` uses local `CalendarDate` formatting.
 *
 * @param params - Validated routine care task form fields.
 * @returns {CreateRoutineCareTaskRequestDto} API creation payload.
 */
export function toCreateRoutineCareTaskRequest(params: {
  readonly cropSeasonId: string;
  readonly cropSeasonStageId: string;
  readonly expectedCareId: string | null;
  readonly targetScope: CareTaskTargetScope;
  readonly targetZoneId: string | null;
  readonly targetRowId: string | null;
  readonly targetPlantId: string | null;
  readonly specificPlantIds: readonly string[];
  readonly executionDate: Date;
  readonly executionMethod: CareTaskExecutionMethod;
  readonly workInstructions: string;
  readonly notes: string;
  readonly plannedResources: readonly PlannedResourceInputDto[];
}): CreateRoutineCareTaskRequestDto {
  const formattedDate = formatLocalDate(params.executionDate) ?? '';
  const targetZoneId =
    params.targetScope === 'Zone' || params.targetScope === 'SpecificPlants'
      ? params.targetZoneId
      : null;
  const targetRowId = params.targetScope === 'Row' ? params.targetRowId : null;
  const targetPlantId = params.targetScope === 'Plant' ? params.targetPlantId : null;
  const specificPlantIds =
    params.targetScope === 'SpecificPlants' ? deduplicateStringIds(params.specificPlantIds) : null;

  return {
    cropSeasonId: params.cropSeasonId,
    cropSeasonStageId: params.cropSeasonStageId,
    expectedCareId: params.expectedCareId ?? null,
    targetScope: params.targetScope,
    targetZoneId,
    targetRowId,
    targetPlantId,
    specificPlantIds,
    executionDate: formattedDate,
    executionMethod: params.executionMethod,
    workInstructions: normalizeOptionalText(params.workInstructions),
    notes: normalizeOptionalText(params.notes),
    plannedResources: [...params.plannedResources],
  };
}

/**
 * Builds an `UpdateCareTaskDetailsRequestDto` payload (`UC-053`).
 *
 * @param params - Validated edit details values and latest concurrency token.
 * @returns {UpdateCareTaskDetailsRequestDto} API update details payload.
 */
export function toUpdateCareTaskDetailsRequest(params: {
  readonly executionMethod: CareTaskExecutionMethod;
  readonly workInstructions: string;
  readonly notes: string;
  readonly plannedResources: readonly PlannedResourceInputDto[];
  readonly rowVersion: string;
}): UpdateCareTaskDetailsRequestDto {
  return {
    executionMethod: params.executionMethod,
    workInstructions: normalizeOptionalText(params.workInstructions),
    notes: normalizeOptionalText(params.notes),
    plannedResources: [...params.plannedResources],
    rowVersion: params.rowVersion,
  };
}

/**
 * Builds an `UpdateCareTaskNotesRequestDto` payload (`UC-053`).
 *
 * @param notes - Notes text input.
 * @param rowVersion - Latest optimistic concurrency token.
 * @returns {UpdateCareTaskNotesRequestDto} API update notes payload.
 */
export function toUpdateCareTaskNotesRequest(
  notes: string,
  rowVersion: string,
): UpdateCareTaskNotesRequestDto {
  return {
    notes: normalizeOptionalText(notes),
    rowVersion,
  };
}

/**
 * Builds a `RescheduleCareTaskRequestDto` payload (`UC-054`) using `CalendarDate` formatting.
 *
 * @param newExecutionDate - Validated new execution Date.
 * @param reason - Optional reschedule reason text.
 * @param rowVersion - Latest optimistic concurrency token.
 * @returns {RescheduleCareTaskRequestDto} API reschedule payload.
 */
export function toRescheduleCareTaskRequest(
  newExecutionDate: Date,
  reason: string,
  rowVersion: string,
): RescheduleCareTaskRequestDto {
  return {
    newExecutionDate: formatLocalDate(newExecutionDate) ?? '',
    reason: normalizeOptionalText(reason),
    rowVersion,
  };
}

/**
 * Builds a `CancelCareTaskRequestDto` payload (`UC-055`).
 *
 * @param cancellationReason - Non-empty trimmed cancellation reason.
 * @param rowVersion - Latest optimistic concurrency token.
 * @returns {CancelCareTaskRequestDto} API cancel payload.
 */
export function toCancelCareTaskRequest(
  cancellationReason: string,
  rowVersion: string,
): CancelCareTaskRequestDto {
  return {
    cancellationReason: cancellationReason.trim(),
    rowVersion,
  };
}

/**
 * Returns true only when `status === 'Scheduled'` (`UpdateDetails` is locked after start).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when full detail editing is permitted.
 */
export function canEditCareTaskDetails(
  status: CareTaskStatus | string | null | undefined,
): boolean {
  return status === 'Scheduled';
}

/**
 * Returns true only when `status === 'Scheduled'` (matching BE `CareTask.Reschedule`).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when rescheduling execution date is permitted.
 */
export function canRescheduleCareTask(status: CareTaskStatus | string | null | undefined): boolean {
  return status === 'Scheduled';
}

/**
 * Returns true when task is in `'Scheduled'` or `'InProgress'` status (`UC-055`).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when cancelling the task is permitted.
 */
export function canCancelCareTask(status: CareTaskStatus | string | null | undefined): boolean {
  return status === 'Scheduled' || status === 'InProgress';
}

/**
 * Returns true for non-terminal statuses (`Scheduled | InProgress | Completed`),
 * disabling note edits on terminal `Verified` and `Cancelled` tasks.
 *
 * @param status - Care task status string.
 * @returns {boolean} True when updating task notes is permitted.
 */
export function canUpdateCareTaskNotes(
  status: CareTaskStatus | string | null | undefined,
): boolean {
  return status === 'Scheduled' || status === 'InProgress' || status === 'Completed';
}

/**
 * Resolves localized label key and PrimeNG Tag severity for a care task status.
 *
 * @param status - Care task status string.
 * @returns {{ labelKey: string; severity: CareTaskTagSeverity }} Localized status display metadata.
 */
export function resolveCareTaskStatusDisplay(status: CareTaskStatus | string | null | undefined): {
  labelKey: string;
  severity: CareTaskTagSeverity;
} {
  if (
    status === 'PendingScheduling' ||
    status === 'Scheduled' ||
    status === 'InProgress' ||
    status === 'Completed' ||
    status === 'Verified' ||
    status === 'Cancelled'
  ) {
    return {
      labelKey: CARE_TASK_STATUS_LABELS[status],
      severity: CARE_TASK_STATUS_SEVERITY[status],
    };
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized label key and PrimeNG Tag severity for a care task type.
 *
 * @param taskType - Care task type string.
 * @returns {{ labelKey: string; severity: CareTaskTagSeverity }} Localized task type display metadata.
 */
export function resolveCareTaskTypeDisplay(taskType: CareTaskType | string | null | undefined): {
  labelKey: string;
  severity: CareTaskTagSeverity;
} {
  if (taskType === 'RoutineCare' || taskType === 'Corrective') {
    return {
      labelKey: CARE_TASK_TYPE_LABELS[taskType],
      severity: CARE_TASK_TYPE_SEVERITY[taskType],
    };
  }
  return {
    labelKey: taskType && taskType.trim().length > 0 ? taskType : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized label key for a care task execution method.
 *
 * @param method - Care task execution method (`Personal` or `Worker`).
 * @returns {string} Localized translation key or fallback.
 */
export function resolveExecutionMethodLabelKey(
  method: CareTaskExecutionMethod | string | null | undefined,
): string {
  if (method === 'Personal' || method === 'Worker') {
    return EXECUTION_METHOD_LABELS[method];
  }
  return method && method.trim().length > 0 ? method : '—';
}

/**
 * Resolves localized label key for a care task target scope.
 *
 * @param scope - Care task target scope (`Zone | Row | Plant | SpecificPlants`).
 * @returns {string} Localized translation key or fallback.
 */
export function resolveTargetScopeLabelKey(
  scope: CareTaskTargetScope | string | null | undefined,
): string {
  if (scope === 'Zone' || scope === 'Row' || scope === 'Plant' || scope === 'SpecificPlants') {
    return CARE_TASK_TARGET_SCOPE_LABELS[scope];
  }
  return scope && scope.trim().length > 0 ? scope : '—';
}

/**
 * Strongly typed reactive form group for a single resource verification row (`UC-058`).
 */
export type VerifyResourceFormGroup = FormGroup<{
  inventoryItemId: FormControl<string>;
  itemType: FormControl<InventoryItemType>;
  plannedQuantity: FormControl<number>;
  actualQuantityUsed: FormControl<number | null>;
  returnedQuantity: FormControl<number | null>;
  damagedQuantity: FormControl<number | null>;
  lostQuantity: FormControl<number | null>;
}>;

/**
 * Returns true when the care task is `Scheduled` and can transition to `InProgress` (`UC-057`).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when starting execution is permitted.
 */
export function canStartCareTask(status: CareTaskStatus | string | null | undefined): boolean {
  return status === 'Scheduled';
}

/**
 * Returns true when the care task is `InProgress` and accepts completion photo uploads (`UC-057`).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when uploading completion photos is permitted.
 */
export function canUploadCareTaskPhoto(
  status: CareTaskStatus | string | null | undefined,
): boolean {
  return status === 'InProgress';
}

/**
 * Returns true when the care task is `InProgress` and can submit a completion report (`UC-057`).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when reporting completion is permitted.
 */
export function canCompleteCareTask(status: CareTaskStatus | string | null | undefined): boolean {
  return status === 'InProgress';
}

/**
 * Returns true when the care task is `Completed` and awaits owner rework request (`UC-058`).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when requesting rework is permitted.
 */
export function canRequestCareTaskRework(
  status: CareTaskStatus | string | null | undefined,
): boolean {
  return status === 'Completed';
}

/**
 * Returns true when the care task is `Completed` and awaits owner verification (`UC-058`).
 *
 * @param status - Care task status string.
 * @returns {boolean} True when verifying the task is permitted.
 */
export function canVerifyCareTask(status: CareTaskStatus | string | null | undefined): boolean {
  return status === 'Completed';
}

/**
 * Returns true when a worker invitation can be created or returned (`Scheduled | InProgress` on `Worker` tasks).
 *
 * @param status - Care task status string.
 * @param executionMethod - Care task execution method (`Personal` or `Worker`).
 * @returns {boolean} True when worker invitation creation is allowed.
 */
export function canManageWorkerInvitation(
  status: CareTaskStatus | string | null | undefined,
  executionMethod: CareTaskExecutionMethod | string | null | undefined,
): boolean {
  return executionMethod === 'Worker' && (status === 'Scheduled' || status === 'InProgress');
}

/**
 * Validates a candidate completion photo on the client prior to uploading via `CareTasks_UploadPhoto`.
 * Checks non-empty size, allowed static MIME type/extension (`JPEG`, `PNG`, `WEBP`), and max 10 MB ceiling.
 *
 * @param file - Selected `File` object from input picker.
 * @returns {PhotoValidationResult} Discriminated validation result with normalized content type.
 */
export function validatePhotoUploadFile(file: File): PhotoValidationResult {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      reason: 'empty',
      errorKey: 'The selected photo file is empty.',
    };
  }

  const normalizedMime = resolveMimeFromFile(file);
  if (!normalizedMime) {
    return {
      valid: false,
      reason: 'unsupportedType',
      errorKey: 'Only static JPEG, PNG, and WEBP photos are supported.',
    };
  }

  if (file.size > CARE_TASK_EXECUTION_LIMITS.photoMaxBytes) {
    return {
      valid: false,
      reason: 'tooLarge',
      errorKey: 'Selected photo exceeds the maximum allowed size of 10 MB.',
    };
  }

  return {
    valid: true,
    contentType: normalizedMime,
  };
}

/**
 * Resolves a supported MIME content type (`image/jpeg`, `image/png`, `image/webp`) from `File.type`
 * or filename extension fallback when `File.type` is empty.
 *
 * @param file - Browser `File` instance.
 * @returns {CareTaskPhotoMimeType | null} Supported MIME type, or null when unsupported.
 */
function resolveMimeFromFile(file: File): CareTaskPhotoMimeType | null {
  const rawType = file.type.trim().toLowerCase();
  if (rawType.length > 0) {
    for (const allowed of CARE_TASK_PHOTO_ALLOWED_MIME_TYPES) {
      if (rawType === allowed) {
        return allowed;
      }
    }
    return null;
  }

  const lowerName = file.name.trim().toLowerCase();
  const matchedExt = CARE_TASK_PHOTO_ALLOWED_EXTENSIONS.find((ext) => lowerName.endsWith(ext));
  if (!matchedExt) {
    return null;
  }
  if (matchedExt === '.png') {
    return 'image/png';
  }
  if (matchedExt === '.webp') {
    return 'image/webp';
  }
  return 'image/jpeg';
}

/**
 * Generates a unique UUIDv4 string for upload `Idempotency-Key` headers using `crypto.randomUUID`
 * or `crypto.getRandomValues` fallback.
 *
 * @returns {string} UUIDv4 identifier string (36 characters, under 64-char API ceiling).
 */
export function generatePhotoIdempotencyKey(): string {
  if (typeof globalThis.crypto !== 'undefined') {
    if (typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    if (typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  const timestampHex = Date.now().toString(16).padStart(12, '0').slice(-12);
  const randHex = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0');
  return `${randHex}-0000-4000-8000-${timestampHex}`;
}

/**
 * Maps a completion photo attachment MIME content type to one of the 3 OpenAPI Accept headers.
 *
 * @param contentType - Attachment `contentType` string from `CareTaskPhotoAttachmentDto`.
 * @returns {CareTaskPhotoMimeType} Supported photo MIME type (`image/jpeg` fallback).
 */
export function resolvePhotoAcceptContentType(
  contentType: string | null | undefined,
): CareTaskPhotoMimeType {
  const normalized = contentType?.trim().toLowerCase() ?? '';
  if (normalized === 'image/png') {
    return 'image/png';
  }
  if (normalized === 'image/webp') {
    return 'image/webp';
  }
  return 'image/jpeg';
}

/**
 * Formats a byte size into a compact human-readable label (`B`, `KB`, `MB`).
 *
 * @param bytes - File size in bytes.
 * @returns {string} Compact formatted file size string.
 */
export function formatFileSizeBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Builds the `CompleteCareTaskRequestDto` body with deduplicated attachment IDs and trimmed optional notes.
 *
 * @param photoAttachmentIds - Staged attachment UUIDs (`1..10`).
 * @param completionNotes - Optional completion summary (`<= 500` chars).
 * @param rowVersion - Latest task concurrency token.
 * @returns {CompleteCareTaskRequestDto} API completion payload.
 */
export function toCompleteCareTaskRequest(
  photoAttachmentIds: readonly string[],
  completionNotes: string | null | undefined,
  rowVersion: string,
): CompleteCareTaskRequestDto {
  return {
    photoAttachmentIds: deduplicateStringIds(photoAttachmentIds),
    completionNotes: normalizeOptionalText(completionNotes ?? ''),
    rowVersion,
  };
}

/**
 * Builds the `RequestCareTaskReworkRequestDto` payload with trimmed required rework reason.
 *
 * @param reworkReason - Mandatory owner feedback (`<= 500` chars).
 * @param rowVersion - Latest task concurrency token.
 * @returns {RequestCareTaskReworkRequestDto} API rework request payload.
 */
export function toRequestReworkRequest(
  reworkReason: string,
  rowVersion: string,
): RequestCareTaskReworkRequestDto {
  return {
    reworkReason: reworkReason.trim(),
    rowVersion,
  };
}

/**
 * Checks whether a calendar `Date` is on or before today in Vietnam timezone (`UTC+7`).
 *
 * @param date - Selected `Date` value.
 * @param now - Optional reference instant (defaults to current clock time).
 * @returns {boolean} True when date is valid and not in the future in Vietnam (`UTC+7`).
 */
export function isCalendarDateNotFutureVietnam(date: Date, now: Date = new Date()): boolean {
  const formatted = formatLocalDate(date);
  if (!formatted) {
    return false;
  }
  return compareCalendarDates(formatted, todayVietnamCalendarDate(now)) <= 0;
}

/**
 * Validates that a verification labor cost amount is finite, `>= 0`, `<= LABOR_COST_MAX`,
 * and uses at most 2 decimal places (`UC-058`).
 *
 * @param value - Candidate numeric value.
 * @returns {boolean} True when valid for `VerifyCareTaskRequestDto.totalLaborCost`.
 */
export function isValidVerificationLaborCost(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= CARE_TASK_EXECUTION_LIMITS.laborCostMax &&
    hasAtMostDecimals(value, CARE_TASK_EXECUTION_LIMITS.laborCostDecimals)
  );
}

/**
 * Angular validator enforcing optional `totalLaborCost >= 0`, `<= LABOR_COST_MAX`,
 * and at most 2 decimal places.
 *
 * @param control - Control containing `number | null`.
 * @returns {ValidationErrors | null} `{ invalidLaborCost: true }` when invalid, else null.
 */
export function verificationLaborCostValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return isValidVerificationLaborCost(value) ? null : { invalidLaborCost: true };
}

/**
 * Validates that a consumable material actual used quantity is `>= 0`, `< 1e14`,
 * and has at most 4 decimal places (`UC-058`).
 *
 * @param value - Candidate quantity value.
 * @returns {boolean} True when valid for `ResourceVerificationItemDto.actualQuantityUsed`.
 */
export function isValidActualConsumableQuantity(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value < CARE_TASK_LIMITS.quantityExclusiveMax &&
    hasAtMostDecimals(value, CARE_TASK_LIMITS.quantityDecimals)
  );
}

/**
 * Angular validator enforcing required `actualQuantityUsed >= 0` with at most 4 decimal places.
 *
 * @param control - Form control holding consumable actual quantity.
 * @returns {ValidationErrors | null} `{ required: true }`, `{ invalidQuantity: true }`, or null.
 */
export function consumableActualQuantityValidator(
  control: AbstractControl,
): ValidationErrors | null {
  const value: unknown = control.value;
  if (value === null || value === undefined || value === '') {
    return { required: true };
  }
  return isValidActualConsumableQuantity(value) ? null : { invalidQuantity: true };
}

/**
 * Validates that a reusable tool verification count is a whole non-negative integer (`>= 0`, `< 1e14`).
 *
 * @param value - Candidate tool count.
 * @returns {boolean} True when value is a whole integer within allowed bounds.
 */
export function isWholeNonNegativeToolQuantity(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < CARE_TASK_LIMITS.quantityExclusiveMax
  );
}

/**
 * Angular validator enforcing required whole non-negative integer quantities for tool verification.
 *
 * @param control - Form control holding tool return/damaged/lost count.
 * @returns {ValidationErrors | null} `{ required: true }`, `{ invalidToolQuantity: true }`, or null.
 */
export function wholeNonNegativeToolQuantityValidator(
  control: AbstractControl,
): ValidationErrors | null {
  const value: unknown = control.value;
  if (value === null || value === undefined || value === '') {
    return { required: true };
  }
  return isWholeNonNegativeToolQuantity(value) ? null : { invalidToolQuantity: true };
}

/**
 * Group-level Angular validator verifying `returnedQuantity + damagedQuantity + lostQuantity === plannedQuantity`
 * for a `ReusableTool` row (`UC-058` / `CareTask.ToolQuantityMismatch`).
 *
 * @param plannedQuantity - Originally planned tool quantity from `ResourceDto`.
 * @returns {ValidatorFn} Group validator emitting `{ toolQuantityMismatch: true }` on sum mismatch.
 */
export function reconcileToolQuantitiesValidator(plannedQuantity: number): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const returned: unknown = group.get('returnedQuantity')?.value;
    const damaged: unknown = group.get('damagedQuantity')?.value;
    const lost: unknown = group.get('lostQuantity')?.value;

    if (
      !isWholeNonNegativeToolQuantity(returned) ||
      !isWholeNonNegativeToolQuantity(damaged) ||
      !isWholeNonNegativeToolQuantity(lost)
    ) {
      return null;
    }

    const total = returned + damaged + lost;
    return total === plannedQuantity ? null : { toolQuantityMismatch: true };
  };
}

/**
 * Builds a typed reactive `FormGroup` for reconciling a single task resource during verification (`UC-058`).
 *
 * @param fb - Angular `NonNullableFormBuilder`.
 * @param resource - Planned resource entry from `CareTaskDetailDto.resources`.
 * @returns {VerifyResourceFormGroup} Configured reactive form group for Material or Tool verification.
 */
export function buildVerifyResourceFormGroup(
  fb: NonNullableFormBuilder,
  resource: ResourceDto,
): VerifyResourceFormGroup {
  const isTool = resource.itemType === 'ReusableTool';
  return fb.group(
    {
      inventoryItemId: fb.control(resource.inventoryItemId),
      itemType: fb.control<InventoryItemType>(resource.itemType),
      plannedQuantity: fb.control(resource.plannedQuantity),
      actualQuantityUsed: fb.control<number | null>(
        isTool ? null : resource.plannedQuantity,
        isTool ? [] : [consumableActualQuantityValidator],
      ),
      returnedQuantity: fb.control<number | null>(
        isTool ? resource.plannedQuantity : null,
        isTool ? [wholeNonNegativeToolQuantityValidator] : [],
      ),
      damagedQuantity: fb.control<number | null>(
        isTool ? 0 : null,
        isTool ? [wholeNonNegativeToolQuantityValidator] : [],
      ),
      lostQuantity: fb.control<number | null>(
        isTool ? 0 : null,
        isTool ? [wholeNonNegativeToolQuantityValidator] : [],
      ),
    },
    isTool
      ? { validators: [reconcileToolQuantitiesValidator(resource.plannedQuantity)] }
      : undefined,
  );
}

/**
 * Extracts immutable display metadata from `CareTaskDetailDto.resources` matching `VerifyResourceFormGroup` rows.
 *
 * @param resources - Planned resources from `CareTaskDetailDto.resources`.
 * @returns {ResourceVerificationRowMeta[]} Row display metadata list.
 */
export function toResourceVerificationRowMeta(
  resources: readonly ResourceDto[] | undefined,
): ResourceVerificationRowMeta[] {
  return (resources ?? []).map((resource) => ({
    inventoryItemId: resource.inventoryItemId,
    inventoryItemName: resource.inventoryItemName,
    itemType: resource.itemType,
    unitName: resource.unitName,
    plannedQuantity: resource.plannedQuantity,
  }));
}

/**
 * Builds the `VerifyCareTaskRequestDto` payload from verified form values and resource rows.
 *
 * @param params - Verified form inputs and latest `rowVersion`.
 * @returns {VerifyCareTaskRequestDto} API verification request payload.
 */
export function toVerifyCareTaskRequest(params: {
  readonly actualVerifiedDate: Date | null;
  readonly totalLaborCost: number | null;
  readonly rows: readonly {
    readonly inventoryItemId: string;
    readonly itemType: InventoryItemType;
    readonly actualQuantityUsed: number | null;
    readonly returnedQuantity: number | null;
    readonly damagedQuantity: number | null;
    readonly lostQuantity: number | null;
  }[];
  readonly rowVersion: string;
}): VerifyCareTaskRequestDto {
  const actualVerifiedDate = params.actualVerifiedDate
    ? formatLocalDate(params.actualVerifiedDate) || null
    : null;
  const totalLaborCost =
    typeof params.totalLaborCost === 'number' && Number.isFinite(params.totalLaborCost)
      ? params.totalLaborCost
      : null;

  const resourceVerifications: ResourceVerificationItemDto[] = params.rows.map((row) =>
    row.itemType === 'ReusableTool'
      ? {
          inventoryItemId: row.inventoryItemId,
          actualQuantityUsed: null,
          returnedQuantity: row.returnedQuantity ?? 0,
          damagedQuantity: row.damagedQuantity ?? 0,
          lostQuantity: row.lostQuantity ?? 0,
        }
      : {
          inventoryItemId: row.inventoryItemId,
          actualQuantityUsed: row.actualQuantityUsed ?? 0,
          returnedQuantity: null,
          damagedQuantity: null,
          lostQuantity: null,
        },
  );

  return {
    actualVerifiedDate,
    totalLaborCost,
    resourceVerifications,
    rowVersion: params.rowVersion,
  };
}

/**
 * Resolves the authoritative care task `rowVersion` returned with `CareTasks_GetWorkerRejoinRequests` (`UC-056`),
 * preferring the required HTTP `X-Task-RowVersion` response header (even when `items` is empty)
 * before falling back to item-level tokens or the caller's latest detail `rowVersion`.
 *
 * @param headers - HTTP response headers accessor.
 * @param items - Returned rejoin queue page items.
 * @param fallbackDetailRowVersion - Caller's latest known `CareTaskDetailDto.rowVersion`.
 * @returns {string | null} Authoritative `taskRowVersion` or null if unavailable.
 */
export function extractTaskRowVersionFromRejoinResponse(
  headers: { get(name: string): string | null } | null | undefined,
  items: readonly WorkerRejoinRequestItemDto[] | undefined,
  fallbackDetailRowVersion?: string | null,
): string | null {
  const headerToken =
    headers?.get('X-Task-RowVersion') ?? headers?.get('x-task-rowversion') ?? null;
  if (typeof headerToken === 'string' && headerToken.trim().length > 0) {
    return headerToken.trim();
  }
  const itemToken = items?.[0]?.taskRowVersion;
  if (typeof itemToken === 'string' && itemToken.trim().length > 0) {
    return itemToken.trim();
  }
  if (typeof fallbackDetailRowVersion === 'string' && fallbackDetailRowVersion.trim().length > 0) {
    return fallbackDetailRowVersion.trim();
  }
  return null;
}

/**
 * Converts `TaskLaborCostDto.workers[]` into deduplicated `WorkerCandidateOption` entries
 * for `CareTasks_ApproveWorkerRejoinRequest` (`selectedWorkerId`).
 *
 * @param laborCost - Loaded `TaskLaborCostDto` payload.
 * @returns {WorkerCandidateOption[]} Deduplicated selectable worker options.
 */
export function toWorkerCandidateOptions(
  laborCost: TaskLaborCostDto | null | undefined,
): WorkerCandidateOption[] {
  const seen = new Set<string>();
  const result: WorkerCandidateOption[] = [];
  for (const worker of laborCost?.workers ?? []) {
    if (!worker.workerId || seen.has(worker.workerId)) {
      continue;
    }
    seen.add(worker.workerId);
    const shortId = worker.workerId.slice(0, 8);
    result.push({
      value: worker.workerId,
      name: worker.name,
      joinedAt: worker.joinedAt,
      completedAt: worker.completedAt,
      label: `${worker.name} (${shortId})`,
    });
  }
  return result;
}

/**
 * Returns true when a worker rejoin request is in `'Pending'` status and eligible for approve/deny actions.
 *
 * @param item - Worker rejoin request item DTO.
 * @returns {boolean} True when status equals `'Pending'`.
 */
export function isPendingWorkerRejoinRequest(item: WorkerRejoinRequestItemDto): boolean {
  return item.status === 'Pending';
}

/**
 * Resolves localized label key and PrimeNG Tag severity for a worker rejoin request status (`UC-056`).
 *
 * @param status - Rejoin request status token.
 * @returns {{ labelKey: string; severity: CareTaskTagSeverity }} Status display metadata.
 */
export function resolveRejoinStatusDisplay(status: string | null | undefined): {
  labelKey: string;
  severity: CareTaskTagSeverity;
} {
  if (status && Object.prototype.hasOwnProperty.call(CARE_TASK_REJOIN_STATUS_LABELS, status)) {
    return {
      labelKey: CARE_TASK_REJOIN_STATUS_LABELS[status],
      severity: CARE_TASK_REJOIN_STATUS_SEVERITY[status] ?? 'secondary',
    };
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized label key for a worker rejoin request seat class (`OwnerReserved | Standard`).
 *
 * @param seatClass - Seat class token from `WorkerRejoinRequestItemDto.seatClass`.
 * @returns {string} Localized seat class label key.
 */
export function resolveRejoinSeatClassLabelKey(seatClass: string | null | undefined): string {
  if (
    seatClass &&
    Object.prototype.hasOwnProperty.call(CARE_TASK_REJOIN_SEAT_CLASS_LABELS, seatClass)
  ) {
    return CARE_TASK_REJOIN_SEAT_CLASS_LABELS[seatClass];
  }
  return seatClass && seatClass.trim().length > 0 ? seatClass : '—';
}

/**
 * Resolves localized label key for a worker rejoin admission reservation status.
 *
 * @param status - Reservation status token from `WorkerRejoinAdmissionReservationDto.status`.
 * @returns {string} Localized reservation status label key.
 */
export function resolveReservationStatusLabelKey(status: string | null | undefined): string {
  if (status && Object.prototype.hasOwnProperty.call(CARE_TASK_RESERVATION_STATUS_LABELS, status)) {
    return CARE_TASK_RESERVATION_STATUS_LABELS[status];
  }
  return status && status.trim().length > 0 ? status : '—';
}
