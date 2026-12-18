import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { OrchardMapSearch$Params } from '@api/fn/orchard-map/orchard-map-search';
import { ChangePlantStatusRequest } from '@api/models/change-plant-status-request';
import { PlantDetailResponse as PlantDetailDto } from '@api/models/plant-detail-response';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { PlantPositionHistoryResponse as PlantPositionHistoryDto } from '@api/models/plant-position-history-response';
import { PlantPositionHistoryItemResponse as PlantPositionHistoryItemDto } from '@api/models/plant-position-history-item-response';
import { PlantPositionListItemResponse as PlantPositionListItemDto } from '@api/models/plant-position-list-item-response';
import { RegisterPlantsRegistrationMode } from '@api/models/register-plants-registration-mode';
import { RegisterPlantsRequest } from '@api/models/register-plants-request';
import { ReplacePlantRequest } from '@api/models/replace-plant-request';
import { UpdatePlantInformationRequest } from '@api/models/update-plant-information-request';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import {
  PLANT_FINDING_STATUS_LABEL_KEYS,
  PLANT_INSPECTION_OUTCOME_LABEL_KEYS,
  PLANT_LIFECYCLE_STATUS_LABEL_KEYS,
  PLANT_LIFECYCLE_STATUS_SEVERITIES,
  PLANT_LIMITS,
} from '../constants/plant.constants';
import {
  PlantPositionOption,
  PlantReplaceBranch,
  PlantSearchFilter,
  PlantTagSeverity,
} from '../models/plant.model';
import { VarietyLookupOption } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import {
  deduplicateStringIds,
  todayVietnamCalendarDate,
} from '@core/care-tasks/utils/care-task.util';
import { normalizeOptionalText } from '@core/labor-costs/utils/labor-cost.util';

/**
 * Returns a local midnight `Date` representing today in Vietnam timezone (`UTC+7`)
 * for PrimeNG DatePicker `[maxDate]` bounds.
 *
 * @param now - Optional reference clock instant.
 * @returns {Date} Local midnight Date corresponding to Vietnam's current calendar day.
 */
export function todayVietnamMaxDate(now: Date = new Date()): Date {
  return parseLocalDate(todayVietnamCalendarDate(now)) ?? new Date();
}

/**
 * Checks whether a picked Date is on or before today's calendar date in Vietnam (`UTC+7`).
 * Returns true when `candidate` is null so required validation handles unset state cleanly.
 *
 * @param candidate - Picked local Date or null.
 * @param now - Optional reference clock instant.
 * @returns {boolean} True when unset or not later than today in Vietnam timezone.
 */
export function isCalendarDateNotInFutureVietnam(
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
  return compareCalendarDates(candidateStr, todayVietnamCalendarDate(now)) <= 0;
}

/**
 * Checks whether an optional picked Date falls inclusively within `[minDateStr, maxDateStr]`.
 *
 * @param candidate - Picked local Date or null.
 * @param minDateStr - Inclusive lower bound (`YYYY-MM-DD`) or null/undefined.
 * @param maxDateStr - Inclusive upper bound (`YYYY-MM-DD`) or null/undefined.
 * @returns {boolean} True when `candidate` is null or satisfies both calendar date bounds.
 */
export function isDateWithinInclusiveBounds(
  candidate: Date | null,
  minDateStr: string | null | undefined,
  maxDateStr: string | null | undefined,
): boolean {
  if (candidate === null) {
    return true;
  }
  const candidateStr = formatLocalDate(candidate);
  if (candidateStr === null) {
    return false;
  }
  if (isValidCalendarDateString(minDateStr) && compareCalendarDates(candidateStr, minDateStr) < 0) {
    return false;
  }
  if (isValidCalendarDateString(maxDateStr) && compareCalendarDates(candidateStr, maxDateStr) > 0) {
    return false;
  }
  return true;
}

/**
 * Builds `OrchardMapSearch$Params` scoped strictly to `'Plant'` objects (`PlantWorkspace`).
 * Omits blank or empty filters and populates all lifecycle statuses when no search criteria are
 * specified so backend `orchardMapSearch` satisfies `OrchardMap.SearchTerm.Required`.
 *
 * @param filter - Current workspace plant search criteria.
 * @returns {OrchardMapSearch$Params} Query parameters for `orchardMapSearch`.
 */
export function buildPlantSearchParams(filter: PlantSearchFilter): OrchardMapSearch$Params {
  const params: OrchardMapSearch$Params = {
    ObjectTypes: ['Plant'],
  };
  if (typeof filter.zoneId === 'string' && filter.zoneId.trim().length > 0) {
    params.ZoneId = filter.zoneId.trim();
  }
  if (typeof filter.rowId === 'string' && filter.rowId.trim().length > 0) {
    params.RowId = filter.rowId.trim();
  }
  if (typeof filter.fruitTypeId === 'string' && filter.fruitTypeId.trim().length > 0) {
    params.FruitTypeId = filter.fruitTypeId.trim();
  }
  if (typeof filter.varietyId === 'string' && filter.varietyId.trim().length > 0) {
    params.VarietyId = filter.varietyId.trim();
  }
  if (filter.lifecycleStatuses.length > 0) {
    params.LifecycleStatuses = [...filter.lifecycleStatuses];
  }
  const trimmedSearch = filter.searchTerm.trim();
  if (trimmedSearch.length > 0) {
    params.SearchTerm = trimmedSearch;
  }
  if (
    !params.ZoneId &&
    !params.RowId &&
    !params.FruitTypeId &&
    !params.VarietyId &&
    !params.LifecycleStatuses &&
    !params.SearchTerm
  ) {
    params.LifecycleStatuses = ['Active', 'Dead', 'Removed', 'Ended'];
  }
  return params;
}

/**
 * Maps `PlantPositionListItemDto[]` sorted ascending by `positionCode` into UI position options
 * indicating whether each physical position currently has a plant (`hasPlant`).
 *
 * @param positions - Position list items returned by `plantPositionsGetPositions`.
 * @returns {PlantPositionOption[]} Sorted position options with occupancy labels.
 */
export function toPlantPositionOptions(
  positions: readonly PlantPositionListItemDto[],
): PlantPositionOption[] {
  return [...positions]
    .filter((pos) => typeof pos.id === 'string' && pos.id.trim().length > 0)
    .sort((a, b) => a.positionCode - b.positionCode)
    .map((pos) => ({
      id: pos.id,
      positionCode: pos.positionCode,
      hasPlant: Boolean(pos.hasPlant),
      rowVersion: pos.rowVersion,
      label: `#${pos.positionCode} · ${pos.hasPlant ? 'Occupied' : 'Empty'}`,
    }));
}

/**
 * Merges active varieties with a fallback option for `detail.varietyId` when the plant's current variety
 * is inactive or absent from the first lookup page so opening Edit (`UC-038`) never drops the current selection.
 *
 * @param activeOptions - Active variety lookup options loaded from `varietiesGetPaged`.
 * @param detail - Loaded plant detail DTO or null.
 * @returns {VarietyLookupOption[]} Merged variety options preserving active list order.
 */
export function mergePlantVarietyOptions(
  activeOptions: readonly VarietyLookupOption[],
  detail: PlantDetailDto | null,
): VarietyLookupOption[] {
  if (!detail || typeof detail.varietyId !== 'string' || detail.varietyId.trim().length === 0) {
    return [...activeOptions];
  }
  if (activeOptions.some((opt) => opt.id === detail.varietyId)) {
    return [...activeOptions];
  }
  const name = detail.varietyName?.trim() || '—';
  return [
    ...activeOptions,
    {
      id: detail.varietyId,
      name,
      fruitTypeName: '',
      label: name,
    },
  ];
}

/**
 * Resolves localized label key and PrimeNG Tag severity for a plant lifecycle status.
 *
 * @param status - Plant lifecycle status string (`Active | Dead | Removed | Ended`).
 * @returns {{ labelKey: string; severity: PlantTagSeverity }} Localized label key and severity.
 */
export function resolvePlantLifecycleDisplay(
  status: PlantLifecycleStatus | string | null | undefined,
): {
  labelKey: string;
  severity: PlantTagSeverity;
} {
  if (status === 'Active' || status === 'Dead' || status === 'Removed' || status === 'Ended') {
    return {
      labelKey: PLANT_LIFECYCLE_STATUS_LABEL_KEYS[status],
      severity: PLANT_LIFECYCLE_STATUS_SEVERITIES[status],
    };
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized translation key for a plant linked finding status.
 *
 * @param status - Finding status string from `PlantFindingHistoryItemDto`.
 * @returns {string} Localized translation key or raw fallback.
 */
export function resolveFindingStatusLabelKey(status: string | null | undefined): string {
  if (
    typeof status === 'string' &&
    Object.prototype.hasOwnProperty.call(PLANT_FINDING_STATUS_LABEL_KEYS, status)
  ) {
    return PLANT_FINDING_STATUS_LABEL_KEYS[status];
  }
  return status && status.trim().length > 0 ? status : '—';
}

/**
 * Resolves localized translation key for a plant linked inspection outcome.
 *
 * @param result - Inspection outcome string from `PlantInspectionHistoryItemDto`.
 * @returns {string} Localized translation key or raw fallback.
 */
export function resolveInspectionOutcomeLabelKey(result: string | null | undefined): string {
  if (
    typeof result === 'string' &&
    Object.prototype.hasOwnProperty.call(PLANT_INSPECTION_OUTCOME_LABEL_KEYS, result)
  ) {
    return PLANT_INSPECTION_OUTCOME_LABEL_KEYS[result];
  }
  return result && result.trim().length > 0 ? result : '—';
}

/**
 * Returns true when a plant is terminal/ended and both Edit Information and Change Status must stay locked.
 *
 * @param detail - Plant detail or partial lifecycle snapshot.
 * @returns {boolean} True when plant is terminal (`isEnded === true` or `lifecycleStatus !== 'Active'`).
 */
export function isPlantTerminalLocked(
  detail: Pick<PlantDetailDto, 'isEnded' | 'lifecycleStatus'> | null | undefined,
): boolean {
  if (!detail) {
    return true;
  }
  return detail.isEnded === true || detail.lifecycleStatus !== 'Active';
}

/**
 * Angular validator enforcing non-empty unique plant position IDs within `[1, maxCount]` (`1..500`).
 *
 * @param maxCount - Maximum allowed batch size (defaults to `PLANT_LIMITS.maxBatchPositions`).
 * @returns {ValidatorFn} Validator emitting `required`, `duplicatePositionIds`, or `maxPositionsExceeded`.
 */
export function selectedPositionIdsValidator(
  maxCount: number = PLANT_LIMITS.maxBatchPositions,
): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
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
        return { duplicatePositionIds: true };
      }
      seen.add(item);
    }
    if (value.length > maxCount) {
      return { maxPositionsExceeded: true };
    }
    return null;
  };
}

/**
 * Builds a strictly mutually exclusive `RegisterPlantsRequest` payload (`UC-037`):
 * - `'AllEmptyInRow'` requires `zoneId` & `rowId` and forces `positionIds: null`, `confirmRemaining: false`, `confirmationSnapshotToken: null`.
 * - `'SelectedPositions'` forces `zoneId: null`, `rowId: null` and sends deduplicated `positionIds` + optional confirmation token.
 * - `'Active'` initialStatus forces `statusEffectiveDate: null`, `statusReason: null`; non-active status sends trimmed `statusReason` and `statusEffectiveDate`.
 *
 * @param params - Validated registration form fields and confirmation token state.
 * @returns {RegisterPlantsRequest} API request payload conforming strictly to BE validators.
 */
export function toRegisterPlantsRequest(params: {
  readonly mode: RegisterPlantsRegistrationMode;
  readonly zoneId: string | null;
  readonly rowId: string | null;
  readonly positionIds: readonly string[];
  readonly varietyId: string;
  readonly plantingDate: Date;
  readonly initialStatus: PlantLifecycleStatus;
  readonly statusEffectiveDate: Date | null;
  readonly statusReason: string;
  readonly notes: string;
  readonly confirmRemaining: boolean;
  readonly confirmationSnapshotToken: string | null;
}): RegisterPlantsRequest {
  const isActiveInitial = params.initialStatus === 'Active';
  const plantingDateStr = formatLocalDate(params.plantingDate) ?? '';
  const statusEffectiveDateStr = isActiveInitial
    ? null
    : formatLocalDate(params.statusEffectiveDate);
  const statusReasonVal = isActiveInitial ? null : params.statusReason.trim();
  const notesVal = normalizeOptionalText(params.notes);

  if (params.mode === 'AllEmptyInRow') {
    return {
      mode: 'AllEmptyInRow',
      zoneId: params.zoneId,
      rowId: params.rowId,
      positionIds: null,
      confirmRemaining: false,
      confirmationSnapshotToken: null,
      varietyId: params.varietyId,
      plantingDate: plantingDateStr,
      initialStatus: params.initialStatus,
      statusEffectiveDate: statusEffectiveDateStr,
      statusReason: statusReasonVal,
      notes: notesVal,
    };
  }

  const confirmed = params.confirmRemaining && Boolean(params.confirmationSnapshotToken);
  return {
    mode: 'SelectedPositions',
    zoneId: null,
    rowId: null,
    positionIds: deduplicateStringIds(params.positionIds),
    confirmRemaining: confirmed,
    confirmationSnapshotToken: confirmed ? params.confirmationSnapshotToken : null,
    varietyId: params.varietyId,
    plantingDate: plantingDateStr,
    initialStatus: params.initialStatus,
    statusEffectiveDate: statusEffectiveDateStr,
    statusReason: statusReasonVal,
    notes: notesVal,
  };
}

/**
 * Builds an `UpdatePlantInformationRequest` payload (`UC-038`).
 *
 * @param params - Validated variety, planting date, trimmed notes, and latest `rowVersion`.
 * @returns {UpdatePlantInformationRequest} API payload for `plantsUpdateInformation`.
 */
export function toUpdatePlantInformationRequest(params: {
  readonly varietyId: string;
  readonly plantingDate: Date;
  readonly notes: string;
  readonly rowVersion: string;
}): UpdatePlantInformationRequest {
  return {
    varietyId: params.varietyId,
    plantingDate: formatLocalDate(params.plantingDate) ?? '',
    notes: normalizeOptionalText(params.notes),
    rowVersion: params.rowVersion,
  };
}

/**
 * Builds a `ChangePlantStatusRequest` payload (`UC-039`).
 * Rejects any status outside `'Dead' | 'Removed'` to enforce `Plant.NewStatus.InvalidValue`.
 *
 * @param params - Validated new status (`Dead` | `Removed`), effective date, reason, and concurrency tokens.
 * @returns {ChangePlantStatusRequest} API payload for `plantsChangeStatus`.
 */
export function toChangePlantStatusRequest(params: {
  readonly newStatus: Extract<PlantLifecycleStatus, 'Dead' | 'Removed'>;
  readonly effectiveDate: Date;
  readonly reason: string;
  readonly rowVersion: string;
  readonly confirmedOpenTasksVersion?: string | null;
}): ChangePlantStatusRequest {
  if (params.newStatus !== 'Dead' && params.newStatus !== 'Removed') {
    throw new Error('Plant status change only permits Dead or Removed.');
  }
  return {
    newStatus: params.newStatus,
    effectiveDate: formatLocalDate(params.effectiveDate) ?? '',
    reason: params.reason.trim(),
    rowVersion: params.rowVersion,
    confirmedOpenTasksVersion: params.confirmedOpenTasksVersion ?? null,
  };
}

/**
 * Finds the most recent ended/terminal plant record in position history using `CalendarDate` comparison,
 * independent of whether backend returns `plants[]` ascending or descending.
 *
 * @param plants - Position history plant entries from `PlantPositionHistoryDto`.
 * @returns {PlantPositionHistoryItemDto | null} Latest non-Active plant entry, or null when absent.
 */
export function findLatestEndedPlant(
  plants: readonly PlantPositionHistoryItemDto[],
): PlantPositionHistoryItemDto | null {
  let latest: PlantPositionHistoryItemDto | null = null;
  for (const item of plants) {
    if (item.lifecycleStatus === 'Active') {
      continue;
    }
    if (
      latest === null ||
      (isValidCalendarDateString(item.statusEffectiveDate) &&
        (!isValidCalendarDateString(latest.statusEffectiveDate) ||
          compareCalendarDates(item.statusEffectiveDate, latest.statusEffectiveDate) > 0))
    ) {
      latest = item;
    }
  }
  return latest;
}

/**
 * Resolves the strict replacement branch (`UC-040`) for a plant position based on `PlantPositionHistoryDto`
 * and optional loaded `PlantDetailDto` for the active occupant.
 *
 * @param history - Position history payload from `plantsGetPositionHistory`.
 * @param activePlantDetail - Full detail DTO of the active plant when one exists on the position.
 * @returns {PlantReplaceBranch} Empty position, active-plant Branch A, or ended-position Branch B.
 */
export function resolvePositionReplaceBranch(
  history: PlantPositionHistoryDto | null,
  activePlantDetail: PlantDetailDto | null,
): PlantReplaceBranch {
  if (!history || history.plantCount === 0 || history.plants.length === 0) {
    return { kind: 'emptyPosition' };
  }
  const activeItem = history.plants.find((item) => item.lifecycleStatus === 'Active');
  if (activeItem) {
    if (activePlantDetail && activePlantDetail.id === activeItem.plantId) {
      return {
        kind: 'activePlant',
        activePlantId: activePlantDetail.id,
        rowVersion: activePlantDetail.rowVersion,
        minPlantingDate: activePlantDetail.plantingDate,
      };
    }
    return {
      kind: 'activePlant',
      activePlantId: activeItem.plantId,
      rowVersion: '',
      minPlantingDate: activeItem.plantingDate,
    };
  }
  const latestEnded = findLatestEndedPlant(history.plants);
  return {
    kind: 'endedPosition',
    latestEndedEffectiveDate: latestEnded?.statusEffectiveDate ?? '',
  };
}

/**
 * Builds a `ReplacePlantRequest` payload (`UC-040`) distinguishing strictly between:
 * - Branch A (replacing an `Active` plant): sets `currentPlantId`, `rowVersion`, required `reason`, optional `confirmedOpenTasksVersion`.
 * - Branch B (replacing at a position with only ended plants): forces `currentPlantId: null`, `rowVersion: null`, `confirmedOpenTasksVersion: null`.
 *
 * @param params - Replacement branch tokens and validated form values.
 * @returns {ReplacePlantRequest} API payload for `plantsReplace`.
 */
export function toReplacePlantRequest(params: {
  readonly currentPlantId: string | null;
  readonly rowVersion: string | null;
  readonly varietyId: string;
  readonly plantingDate: Date;
  readonly reason: string;
  readonly confirmedOpenTasksVersion?: string | null;
}): ReplacePlantRequest {
  const plantingDateStr = formatLocalDate(params.plantingDate) ?? '';
  if (params.currentPlantId !== null) {
    return {
      currentPlantId: params.currentPlantId,
      rowVersion: params.rowVersion ?? '',
      varietyId: params.varietyId,
      plantingDate: plantingDateStr,
      reason: params.reason.trim(),
      confirmedOpenTasksVersion: params.confirmedOpenTasksVersion ?? null,
    };
  }

  return {
    currentPlantId: null,
    rowVersion: null,
    varietyId: params.varietyId,
    plantingDate: plantingDateStr,
    reason: normalizeOptionalText(params.reason),
    confirmedOpenTasksVersion: null,
  };
}

/**
 * Safely reads an optional string property from a record via `Object.getOwnPropertyDescriptor`
 * without type assertions, returning a trimmed string or `''`.
 *
 * @param record - Arbitrary object record to inspect.
 * @param prop - Property name to read.
 * @returns {string} Trimmed string value when present, else `''`.
 */
export function readOptionalStringField(record: object, prop: string): string {
  const descriptor = Object.getOwnPropertyDescriptor(record, prop);
  const val: unknown = descriptor?.value;
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Formats a concise `zone / row` location label from non-empty `zoneName`/`rowName`
 * without stray `/` separators.
 *
 * @param input - Location zone and row display names.
 * @returns {string} Joined label (`'Trồng cam / Cam lọa 1'`), or `''` when both are empty.
 */
export function formatPlantZoneRowLabel(input: {
  readonly zoneName?: string | null;
  readonly rowName?: string | null;
}): string {
  const zonePart = typeof input.zoneName === 'string' ? input.zoneName.trim() : '';
  const rowPart = typeof input.rowName === 'string' ? input.rowName.trim() : '';
  return [zonePart, rowPart].filter((part) => part.length > 0).join(' / ');
}
