import { AbstractControl, ValidationErrors } from '@angular/forms';
import { ParamMap } from '@angular/router';
import { FindingsGetPaged$Params } from '@api/fn/findings/findings-get-paged';
import { InspectionsGetPaged$Params } from '@api/fn/inspections/inspections-get-paged';
import { AddFindingObservationRequest } from '@api/models/add-finding-observation-request';
import { CareScheduleResponse as CareScheduleResponseDto } from '@api/models/care-schedule-response';
import { CorrectivePlannedResourceInput } from '@api/models/corrective-planned-resource-input';
import { CorrectiveResourceShortageWarningResponse as CorrectiveResourceShortageWarningDto } from '@api/models/corrective-resource-shortage-warning-response';
import { CreateCorrectiveCareTaskRequest } from '@api/models/create-corrective-care-task-request';
import { CreateFindingRequest } from '@api/models/create-finding-request';
import { CreateInspectionRequest } from '@api/models/create-inspection-request';
import { FindingStatus } from '@api/models/finding-status';
import { InspectionDetailResponse as InspectionDetailDto } from '@api/models/inspection-detail-response';
import { InspectionOutcome } from '@api/models/inspection-outcome';
import { InspectionScope } from '@api/models/inspection-scope';
import { InspectionSummaryResponse as InspectionSummaryDto } from '@api/models/inspection-summary-response';
import { ResolveFindingRequest } from '@api/models/resolve-finding-request';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { formatLocalDate, isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { isRecord } from '@shared/utils/type-guards.util';
import {
  FINDING_STATUS_LABEL_KEYS,
  FINDING_STATUS_SEVERITIES,
  INSPECTION_FINDING_LIMITS,
  INSPECTION_OUTCOME_LABEL_KEYS,
  INSPECTION_OUTCOME_SEVERITIES,
  INSPECTION_SCOPE_LABEL_KEYS,
  ZERO_UUID,
} from '../constants/inspection-finding.constants';
import {
  AbnormalInspectionOption,
  CareActionLookupOption,
  CreateFindingQueryPrefill,
  FindingFilterState,
  InspectionFilterState,
  InspectionFindingTagSeverity,
  ShortageWarningDisplayItem,
} from '../models/inspection-finding.model';
import { InventoryItemLookupOption } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import {
  formatCareTaskCalendarDate,
  isCalendarDateNotInPastVietnam,
  isFromDateOnOrBeforeToDate,
  todayVietnamMinDate,
} from '@core/care-tasks/utils/care-task.util';
import { normalizeOptionalText } from '@core/labor-costs/utils/labor-cost.util';
import { isCalendarDateNotInFutureVietnam, todayVietnamMaxDate } from '../plants/utils/plant.util';

/**
 * Validates that a candidate string is a well-formed RFC 4122 UUID and not the zero UUID sentinel.
 *
 * @param value - Candidate UUID value.
 * @returns {boolean} True when `value` is a trimmed non-zero UUID string.
 */
export function isNonZeroUuid(value: unknown): value is string {
  if (!isValidUuid(value)) {
    return false;
  }
  return value.trim().toLowerCase() !== ZERO_UUID;
}

/**
 * Checks whether a calendar `Date` is valid and on or before today in Vietnam timezone (`UTC+7`).
 * Returns true when `candidate` is null so `Validators.required` owns unset fields cleanly.
 *
 * @param candidate - Selected `Date` or null.
 * @param now - Optional reference instant (defaults to current clock time).
 * @returns {boolean} True when unset or not later than Vietnam today.
 */
export function isInspectionFindingDateNotInFutureVietnam(
  candidate: Date | null,
  now: Date = new Date(),
): boolean {
  return isCalendarDateNotInFutureVietnam(candidate, now);
}

/**
 * Returns today's calendar `Date` in Vietnam timezone (`UTC+7`) for DatePicker `[maxDate]` bounds.
 *
 * @param now - Optional reference instant.
 * @returns {Date} Local midnight Date corresponding to today in Vietnam (`UTC+7`).
 */
export function maxVietnamTodayDate(now: Date = new Date()): Date {
  return todayVietnamMaxDate(now);
}

/**
 * Returns today's calendar `Date` in Vietnam timezone (`UTC+7`) for corrective execution `[minDate]`.
 *
 * @param now - Optional reference instant.
 * @returns {Date} Local midnight Date corresponding to today in Vietnam (`UTC+7`).
 */
export function minVietnamTodayDate(now: Date = new Date()): Date {
  return todayVietnamMinDate(now);
}

/**
 * Angular validator enforcing required non-whitespace text and optional maximum trimmed character length.
 *
 * @param maxLength - Maximum allowed trimmed string length.
 * @returns {(control: AbstractControl) => ValidationErrors | null} Angular validator function.
 */
export function requiredTrimmedMaxLengthValidator(
  maxLength: number,
): (control: AbstractControl) => ValidationErrors | null {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw: unknown = control.value;
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return { required: true };
    }
    return raw.trim().length > maxLength ? { maxlength: true } : null;
  };
}

/**
 * Angular validator enforcing maximum trimmed length on optional text controls.
 *
 * @param maxLength - Maximum allowed trimmed string length.
 * @returns {(control: AbstractControl) => ValidationErrors | null} Angular validator function.
 */
export function optionalTrimmedMaxLengthValidator(
  maxLength: number,
): (control: AbstractControl) => ValidationErrors | null {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw: unknown = control.value;
    if (typeof raw !== 'string') {
      return null;
    }
    return raw.trim().length > maxLength ? { maxlength: true } : null;
  };
}

/**
 * Angular validator ensuring a picked `Date` is not in the future in Vietnam timezone (`UTC+7`).
 *
 * @param control - Form control holding `Date | null`.
 * @returns {ValidationErrors | null} `{ futureDate: true }` when after Vietnam today, else null.
 */
export function dateNotInFutureVietnamValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (!(value instanceof Date)) {
    return null;
  }
  return isInspectionFindingDateNotInFutureVietnam(value) ? null : { futureDate: true };
}

/**
 * Angular validator ensuring a corrective care task execution `Date` is not in the past in Vietnam (`UTC+7`).
 *
 * @param control - Form control holding `Date | null`.
 * @returns {ValidationErrors | null} `{ pastDate: true }` when earlier than Vietnam today, else null.
 */
export function dateNotInPastVietnamValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (!(value instanceof Date)) {
    return null;
  }
  return isCalendarDateNotInPastVietnam(value) ? null : { pastDate: true };
}

/**
 * Angular validator accepting blank/null or a valid non-zero UUID string for optional `plannedCareActionId`.
 *
 * @param control - Form control containing candidate UUID string or null.
 * @returns {ValidationErrors | null} `{ invalidUuid: true }` when non-blank and invalid or zero UUID.
 */
export function optionalNonZeroUuidValidator(control: AbstractControl): ValidationErrors | null {
  const raw: unknown = control.value;
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return null;
  }
  return isNonZeroUuid(raw) ? null : { invalidUuid: true };
}

/**
 * Re-exports date range validation (`fromDate <= toDate`) using local `CalendarDate` comparison.
 *
 * @param fromDate - Start Date or null.
 * @param toDate - End Date or null.
 * @returns {boolean} True when either bound is unset or `fromDate <= toDate`.
 */
export function isInspectionFindingDateRangeValid(
  fromDate: Date | null,
  toDate: Date | null,
): boolean {
  return isFromDateOnOrBeforeToDate(fromDate, toDate);
}

/**
 * Formats an optional backend `YYYY-MM-DD` calendar date string to `dd/MM/yyyy` without UTC offset drift.
 *
 * @param value - Backend calendar date string or null/undefined.
 * @returns {string} Formatted date string or `'—'` when unset/invalid.
 */
export function formatInspectionFindingDate(value: string | null | undefined): string {
  return formatCareTaskCalendarDate(value);
}

/**
 * Builds backend query parameters for `Inspections_GetPaged` (`UC-063`), omitting unset filters.
 *
 * @param filters - Normalized inspection list filters.
 * @param pageIndex - Zero-based UI pagination page index.
 * @param pageSize - Requested page size (`1..100`).
 * @returns {Omit<InspectionsGetPaged$Params, 'orchardId'>} Query object without `orchardId`.
 */
export function buildInspectionsPagedQuery(
  filters: InspectionFilterState,
  pageIndex: number,
  pageSize: number,
): Omit<InspectionsGetPaged$Params, 'orchardId'> {
  const query: Omit<InspectionsGetPaged$Params, 'orchardId'> = {
    pageNumber: pageIndex + 1,
    pageSize,
  };
  if (filters.scope !== null) {
    query.scope = filters.scope;
  }
  if (filters.result !== null) {
    query.result = filters.result;
  }
  if (isValidCalendarDateString(filters.fromDate)) {
    query.fromDate = filters.fromDate;
  }
  if (isValidCalendarDateString(filters.toDate)) {
    query.toDate = filters.toDate;
  }
  return query;
}

/**
 * Determines whether any inspection list filter criterion is currently active.
 *
 * @param filters - Current inspection list filter state.
 * @returns {boolean} True when at least one filter is active.
 */
export function hasActiveInspectionFilters(filters: InspectionFilterState): boolean {
  return (
    filters.scope !== null ||
    filters.result !== null ||
    filters.fromDate !== null ||
    filters.toDate !== null
  );
}

/**
 * Normalizes abnormal finding filters so `status === 'Resolved'` and `isUnresolved === true`
 * can never coexist (`Finding.StatusFilter.Conflicting`).
 *
 * @param filters - Candidate finding filter state.
 * @returns {FindingFilterState} Conflict-free finding filter state.
 */
export function normalizeFindingFilterState(filters: FindingFilterState): FindingFilterState {
  if ((filters.status === 'Resolved' || filters.status === 'Cancelled') && filters.isUnresolved) {
    return {
      ...filters,
      isUnresolved: false,
    };
  }
  return filters;
}

/**
 * Resolves updated filter values when the user selects or clears `status` on `FindingList`.
 * Selecting `'Resolved'` automatically clears `isUnresolved` to avoid `Finding.StatusFilter.Conflicting`.
 *
 * @param current - Current filter state.
 * @param nextStatus - Selected `FindingStatus` or null.
 * @returns {FindingFilterState} Conflict-free updated filter state.
 */
export function applyFindingStatusFilterSelection(
  current: FindingFilterState,
  nextStatus: FindingStatus | null,
): FindingFilterState {
  if (nextStatus === 'Resolved' || nextStatus === 'Cancelled') {
    return {
      ...current,
      status: nextStatus,
      isUnresolved: false,
    };
  }
  return {
    ...current,
    status: nextStatus,
  };
}

/**
 * Resolves updated filter values when the user toggles `isUnresolved` on `FindingList`.
 * Turning `isUnresolved` on while `status === 'Resolved'` clears `status` to `null`.
 *
 * @param current - Current filter state.
 * @param isUnresolved - Next checkbox state.
 * @returns {FindingFilterState} Conflict-free updated filter state.
 */
export function applyFindingUnresolvedFilterToggle(
  current: FindingFilterState,
  isUnresolved: boolean,
): FindingFilterState {
  if (isUnresolved && (current.status === 'Resolved' || current.status === 'Cancelled')) {
    return {
      ...current,
      status: null,
      isUnresolved: true,
    };
  }
  return {
    ...current,
    isUnresolved,
  };
}

/**
 * Builds backend query parameters for `Findings_GetPaged` (`UC-064`),
 * guaranteeing `isUnresolved: true` and `status: 'Resolved'` are never sent together.
 *
 * @param filters - Candidate finding list filters.
 * @param pageIndex - Zero-based UI pagination page index.
 * @param pageSize - Requested page size (`1..100`).
 * @returns {Omit<FindingsGetPaged$Params, 'orchardId'>} Query object without `orchardId`.
 */
export function buildFindingsPagedQuery(
  filters: FindingFilterState,
  pageIndex: number,
  pageSize: number,
): Omit<FindingsGetPaged$Params, 'orchardId'> {
  const safe = normalizeFindingFilterState(filters);
  const query: Omit<FindingsGetPaged$Params, 'orchardId'> = {
    pageNumber: pageIndex + 1,
    pageSize,
  };
  if (safe.status !== null) {
    query.status = safe.status;
  }
  if (safe.isUnresolved && safe.status !== 'Resolved' && safe.status !== 'Cancelled') {
    query.isUnresolved = true;
  }
  if (safe.affectedScope !== null) {
    query.affectedScope = safe.affectedScope;
  }
  if (isValidCalendarDateString(safe.fromDate)) {
    query.fromDate = safe.fromDate;
  }
  if (isValidCalendarDateString(safe.toDate)) {
    query.toDate = safe.toDate;
  }
  return query;
}

/**
 * Determines whether any abnormal finding list filter criterion is currently active.
 *
 * @param filters - Current finding filter state.
 * @returns {boolean} True when at least one filter criterion is populated.
 */
export function hasActiveFindingFilters(filters: FindingFilterState): boolean {
  return (
    filters.status !== null ||
    filters.isUnresolved ||
    filters.affectedScope !== null ||
    filters.fromDate !== null ||
    filters.toDate !== null
  );
}

/**
 * Builds a `CreateInspectionRequest` enforcing strict single-target ownership (`Inspection.InvalidScope`):
 * only the single target ID matching `scope` is populated and the other two are explicitly `null`.
 *
 * @param params - Validated form fields from `InspectionCreate`.
 * @returns {CreateInspectionRequest} Clean OpenAPI inspection creation request payload.
 */
export function toCreateInspectionRequest(params: {
  readonly inspectionDate: Date;
  readonly scope: InspectionScope;
  readonly targetZoneId: string | null;
  readonly targetRowId: string | null;
  readonly targetPlantId: string | null;
  readonly plannedCareActionId: string | null;
  readonly result: InspectionOutcome;
  readonly notes: string;
}): CreateInspectionRequest {
  const trimmedCareAction =
    typeof params.plannedCareActionId === 'string' && isNonZeroUuid(params.plannedCareActionId)
      ? params.plannedCareActionId.trim()
      : null;

  return {
    inspectionDate: formatLocalDate(params.inspectionDate) ?? '',
    scope: params.scope,
    targetZoneId: params.scope === 'Zone' ? (params.targetZoneId?.trim() ?? null) : null,
    targetRowId: params.scope === 'Row' ? (params.targetRowId?.trim() ?? null) : null,
    targetPlantId: params.scope === 'Plant' ? (params.targetPlantId?.trim() ?? null) : null,
    plannedCareActionId: trimmedCareAction,
    result: params.result,
    notes: normalizeOptionalText(params.notes),
  };
}

/**
 * Builds a `CreateFindingRequest` enforcing strict single-target ownership (`Finding.InvalidScope`):
 * only the single target ID matching `affectedScope` is populated and the other two are explicitly `null`.
 *
 * @param params - Validated form fields from `FindingCreate`.
 * @returns {CreateFindingRequest} Clean OpenAPI finding creation request payload.
 */
export function toCreateFindingRequest(params: {
  readonly recordedDate: Date;
  readonly affectedScope: InspectionScope;
  readonly affectedZoneId: string | null;
  readonly affectedRowId: string | null;
  readonly affectedPlantId: string | null;
  readonly inspectionResultId: string | null;
  readonly description: string;
  readonly notes: string;
}): CreateFindingRequest {
  const trimmedInspectionId =
    typeof params.inspectionResultId === 'string' && isNonZeroUuid(params.inspectionResultId)
      ? params.inspectionResultId.trim()
      : null;

  return {
    recordedDate: formatLocalDate(params.recordedDate) ?? '',
    affectedScope: params.affectedScope,
    affectedZoneId:
      params.affectedScope === 'Zone' ? (params.affectedZoneId?.trim() ?? null) : null,
    affectedRowId: params.affectedScope === 'Row' ? (params.affectedRowId?.trim() ?? null) : null,
    affectedPlantId:
      params.affectedScope === 'Plant' ? (params.affectedPlantId?.trim() ?? null) : null,
    inspectionResultId: trimmedInspectionId,
    description: params.description.trim(),
    notes: normalizeOptionalText(params.notes),
  };
}

/**
 * Builds an `AddFindingObservationRequest` payload (`UC-065`).
 *
 * @param params - Validated observation inputs and latest `rowVersion`.
 * @returns {AddFindingObservationRequest} API observation request payload.
 */
export function toAddFindingObservationRequest(params: {
  readonly observationDate: Date;
  readonly observation: string;
  readonly rowVersion: string;
}): AddFindingObservationRequest {
  return {
    observationDate: formatLocalDate(params.observationDate) ?? '',
    observation: params.observation.trim(),
    rowVersion: params.rowVersion,
  };
}

/**
 * Builds a `ResolveFindingRequest` payload matching exact OpenAPI fields `resolvedDate` and `concludingObservation` (`UC-065`).
 *
 * @param params - Validated resolution inputs and latest `rowVersion`.
 * @returns {ResolveFindingRequest} API resolution request payload.
 */
export function toResolveFindingRequest(params: {
  readonly resolvedDate: Date;
  readonly concludingObservation: string;
  readonly rowVersion: string;
}): ResolveFindingRequest {
  return {
    resolvedDate: formatLocalDate(params.resolvedDate) ?? '',
    concludingObservation: normalizeOptionalText(params.concludingObservation),
    rowVersion: params.rowVersion,
  };
}

/**
 * Builds a `CreateCorrectiveCareTaskRequest` payload for `Findings_CreateCorrectiveTask` (`UC-066`).
 *
 * @param params - Validated corrective task fields, planned resources, and latest `findingRowVersion`.
 * @returns {CreateCorrectiveCareTaskRequest} API corrective care task creation payload.
 */
export function toCreateCorrectiveTaskRequest(params: {
  readonly executionDate: Date;
  readonly chosenTreatment: string;
  readonly workInstructions: string;
  readonly notes: string;
  readonly findingRowVersion: string;
  readonly plannedResources: readonly CorrectivePlannedResourceInput[];
}): CreateCorrectiveCareTaskRequest {
  return {
    executionDate: formatLocalDate(params.executionDate) ?? '',
    chosenTreatment: params.chosenTreatment.trim(),
    workInstructions: normalizeOptionalText(params.workInstructions),
    notes: normalizeOptionalText(params.notes),
    findingRowVersion: params.findingRowVersion,
    plannedResources: [...params.plannedResources],
  };
}

/**
 * Extracts deduplicated `CareActionLookupOption` entries from `Orchards_GetCareSchedule`
 * for optional `plannedCareActionId` selection on `InspectionCreate` (`UC-063`).
 *
 * @param schedule - Care schedule response DTO or null/undefined.
 * @returns {CareActionLookupOption[]} Unique care action candidates sorted cleanly for dropdown filtering.
 */
export function extractCareActionLookupOptions(
  schedule: CareScheduleResponseDto | null | undefined,
): CareActionLookupOption[] {
  const byId = new Map<string, string>();
  for (const item of schedule?.pagedTimeline?.items ?? []) {
    const id = item.careActionId?.trim();
    if (!id || !isNonZeroUuid(id)) {
      continue;
    }
    const name = item.careActionName?.trim() || id;
    if (!byId.has(id) || (byId.get(id) === id && name !== id)) {
      byId.set(id, name);
    }
  }

  const nameCounts = new Map<string, number>();
  for (const name of byId.values()) {
    const normalized = name.toLowerCase();
    nameCounts.set(normalized, (nameCounts.get(normalized) ?? 0) + 1);
  }

  const options: CareActionLookupOption[] = [];
  for (const [id, name] of byId.entries()) {
    const isDuplicateName = (nameCounts.get(name.toLowerCase()) ?? 0) > 1;
    const label = isDuplicateName && name !== id ? `${name} (${id.slice(0, 8)})` : name;
    options.push({ id, name, label });
  }

  return options.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Maps `InspectionSummaryDto[]` (`result === 'AbnormalityFound'`) into selectable dropdown options
 * for optional linkage on `FindingCreate` (`UC-064`).
 *
 * @param items - Abnormal inspection summary DTOs from `Inspections_GetPaged`.
 * @returns {AbnormalInspectionOption[]} Selectable abnormal inspection options.
 */
export function toAbnormalInspectionOptions(
  items: readonly InspectionSummaryDto[],
): AbnormalInspectionOption[] {
  const options: AbnormalInspectionOption[] = [];
  for (const item of items) {
    const id = item.id?.trim();
    if (!id || !isNonZeroUuid(id)) {
      continue;
    }
    const inspectionDate = item.inspectionDate ?? '';
    const dateLabel = formatInspectionFindingDate(inspectionDate);
    const scope = item.scope ?? null;
    const targetDisplayName = item.targetDisplayName?.trim() || scope || id.slice(0, 8);
    options.push({
      id,
      inspectionDate,
      scope,
      targetZoneId: item.targetZoneId ?? null,
      targetRowId: item.targetRowId ?? null,
      targetPlantId: item.targetPlantId ?? null,
      targetDisplayName,
      label: `${dateLabel} · ${targetDisplayName}`,
    });
  }
  return options;
}

/**
 * Type guard verifying `ParamMap`-shaped objects cleanly without type assertions.
 *
 * @param value - Unknown route param object.
 * @returns {boolean} True when `value` exposes `get` and `has` functions.
 */
function isParamMap(value: unknown): value is ParamMap {
  return (
    isRecord(value) &&
    typeof value['get'] === 'function' &&
    typeof value['has'] === 'function' &&
    typeof value['getAll'] === 'function'
  );
}

/**
 * Safely extracts optional query parameter string from either a `ParamMap` or plain dictionary.
 *
 * @param source - Route `queryParamMap` or plain object.
 * @param key - Query parameter name.
 * @returns {string | null} Trimmed value or null.
 */
function readQueryParamValue(
  source: ParamMap | Record<string, unknown>,
  key: string,
): string | null {
  if (isParamMap(source)) {
    const val = source.get(key);
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
  }
  if (isRecord(source)) {
    const val = source[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
  }
  return null;
}

/**
 * Parses and validates optional deep-link prefill query parameters for `FindingCreate` (`UC-063` -> `UC-064`).
 *
 * @param queryParams - ActivatedRoute `queryParamMap` or snapshot `queryParams`.
 * @returns {CreateFindingQueryPrefill} Sanitized prefill identifiers and scope.
 */
export function parseCreateFindingQueryPrefill(
  queryParams: ParamMap | Record<string, unknown>,
): CreateFindingQueryPrefill {
  const rawInspectionId = readQueryParamValue(queryParams, 'inspectionResultId');
  const rawScope = readQueryParamValue(queryParams, 'scope');
  const rawZoneId = readQueryParamValue(queryParams, 'zoneId');
  const rawRowId = readQueryParamValue(queryParams, 'rowId');
  const rawPlantId = readQueryParamValue(queryParams, 'plantId');

  let scope: InspectionScope | null = null;
  if (rawScope === 'Zone' || rawScope === 'Row' || rawScope === 'Plant') {
    scope = rawScope;
  } else if (isNonZeroUuid(rawPlantId)) {
    scope = 'Plant';
  } else if (isNonZeroUuid(rawRowId)) {
    scope = 'Row';
  } else if (isNonZeroUuid(rawZoneId)) {
    scope = 'Zone';
  }

  return {
    inspectionResultId: isNonZeroUuid(rawInspectionId) ? rawInspectionId : null,
    scope,
    zoneId: isNonZeroUuid(rawZoneId) ? rawZoneId : null,
    rowId: isNonZeroUuid(rawRowId) ? rawRowId : null,
    plantId: isNonZeroUuid(rawPlantId) ? rawPlantId : null,
  };
}

/**
 * Builds router query params when navigating from an `AbnormalityFound` `InspectionDetail`
 * to `FindingCreate` (`UC-063` -> `UC-064`).
 *
 * @param detail - Loaded inspection detail DTO.
 * @returns {Record<string, string>} Query parameter dictionary for `[queryParams]`.
 */
export function buildCreateFindingQueryParamsFromInspection(
  detail: InspectionDetailDto,
): Record<string, string> {
  const params: Record<string, string> = {};
  if (isNonZeroUuid(detail.id)) {
    params['inspectionResultId'] = detail.id.trim();
  }
  if (detail.scope === 'Zone' || detail.scope === 'Row' || detail.scope === 'Plant') {
    params['scope'] = detail.scope;
  }
  if (isNonZeroUuid(detail.targetZoneId)) {
    params['zoneId'] = detail.targetZoneId.trim();
  }
  if (isNonZeroUuid(detail.targetRowId)) {
    params['rowId'] = detail.targetRowId.trim();
  }
  if (isNonZeroUuid(detail.targetPlantId)) {
    params['plantId'] = detail.targetPlantId.trim();
  }
  return params;
}

/**
 * Returns true when a finding is active (`OpenMonitoring` or `UnderTreatment`)
 * and allows adding photos, observations, corrective tasks, or resolving (`UC-064`..`UC-066`).
 *
 * @param status - Finding status value.
 * @returns {boolean} True when finding is not `Resolved`.
 */
export function canModifyFinding(status: FindingStatus | string | null | undefined): boolean {
  return status === 'OpenMonitoring' || status === 'UnderTreatment';
}

/**
 * Returns true when uploading another private finding photo is permitted (`status !== 'Resolved'`
 * and existing + in-flight count is strictly below 10).
 *
 * @param status - Current finding status.
 * @param totalPhotoCount - Existing photos count plus staged/uploading queue count.
 * @returns {boolean} True when more photos can be uploaded.
 */
export function canUploadFindingPhoto(
  status: FindingStatus | string | null | undefined,
  totalPhotoCount: number,
): boolean {
  return canModifyFinding(status) && totalPhotoCount < INSPECTION_FINDING_LIMITS.photoMaxCount;
}

/**
 * Computes remaining private photo upload slots before reaching the 10-photo limit per finding (`UC-064`).
 *
 * @param existingPhotoCount - Count of photos already saved on the finding.
 * @param queuedUploadCount - Count of staged/failed/uploading queue items in `FindingPhotoPanel`.
 * @returns {number} Remaining slots in `[0, 10]`.
 */
export function remainingFindingPhotoSlots(
  existingPhotoCount: number,
  queuedUploadCount: number,
): number {
  return Math.max(
    0,
    INSPECTION_FINDING_LIMITS.photoMaxCount -
      Math.max(0, existingPhotoCount) -
      Math.max(0, queuedUploadCount),
  );
}

/**
 * Resolves localized label key for an inspection/finding target scope (`Zone | Row | Plant`).
 *
 * @param scope - Scope token.
 * @returns {string} Localized translation key or fallback `'—'`.
 */
export function resolveInspectionScopeLabelKey(
  scope: InspectionScope | string | null | undefined,
): string {
  if (scope === 'Zone' || scope === 'Row' || scope === 'Plant') {
    return INSPECTION_SCOPE_LABEL_KEYS[scope];
  }
  return scope && scope.trim().length > 0 ? scope : '—';
}

/**
 * Resolves localized label key and PrimeNG Tag severity for an inspection outcome (`UC-063`).
 *
 * @param result - Inspection outcome token.
 * @returns {{ labelKey: string; severity: InspectionFindingTagSeverity }} Display metadata.
 */
export function resolveInspectionOutcomeDisplay(
  result: InspectionOutcome | string | null | undefined,
): {
  labelKey: string;
  severity: InspectionFindingTagSeverity;
} {
  if (result === 'NoAbnormality' || result === 'AbnormalityFound') {
    return {
      labelKey: INSPECTION_OUTCOME_LABEL_KEYS[result],
      severity: INSPECTION_OUTCOME_SEVERITIES[result],
    };
  }
  return {
    labelKey: result && result.trim().length > 0 ? result : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized label key and PrimeNG Tag severity for an abnormal finding status (`UC-064`..`UC-066`).
 *
 * @param status - Finding status token.
 * @returns {{ labelKey: string; severity: InspectionFindingTagSeverity }} Display metadata.
 */
export function resolveFindingStatusDisplay(status: FindingStatus | string | null | undefined): {
  labelKey: string;
  severity: InspectionFindingTagSeverity;
} {
  if (
    status === 'OpenMonitoring' ||
    status === 'UnderTreatment' ||
    status === 'Resolved' ||
    status === 'Cancelled'
  ) {
    return {
      labelKey: FINDING_STATUS_LABEL_KEYS[status],
      severity: FINDING_STATUS_SEVERITIES[status],
    };
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Formats ancestor zone/row and plant position code fields into a readable hierarchy label.
 *
 * @param target - Object containing optional `ancestorZoneName`, `ancestorRowName`, and plant code.
 * @returns {string} Combined target hierarchy text or `'—'`.
 */
export function formatInspectionTargetHierarchy(target: {
  readonly ancestorZoneName?: string | null;
  readonly ancestorRowName?: string | null;
  readonly targetPlantCode?: string | null;
  readonly affectedPlantCode?: string | null;
}): string {
  const parts = [
    target.ancestorZoneName?.trim(),
    target.ancestorRowName?.trim(),
    target.targetPlantCode?.trim() || target.affectedPlantCode?.trim(),
  ].filter((part): part is string => Boolean(part && part.length > 0));
  return parts.length > 0 ? parts.join(' · ') : '—';
}

/**
 * Enriches corrective care task `shortageWarnings` with inventory item names and stock units (`UC-066`).
 *
 * @param warnings - Raw shortage warnings returned by `Findings_CreateCorrectiveTask`.
 * @param options - Loaded orchard inventory lookup options.
 * @returns {ShortageWarningDisplayItem[]} Enriched warning items ready for alert rendering.
 */
export function toShortageWarningDisplayItems(
  warnings: readonly CorrectiveResourceShortageWarningDto[] | undefined,
  options: readonly InventoryItemLookupOption[],
): ShortageWarningDisplayItem[] {
  if (!warnings || warnings.length === 0) {
    return [];
  }
  const byId = new Map<string, InventoryItemLookupOption>();
  for (const option of options) {
    byId.set(option.id, option);
  }
  const items: ShortageWarningDisplayItem[] = [];
  for (const warning of warnings) {
    const id = warning.inventoryItemId?.trim() ?? '';
    const quantity = warning.shortageQuantity ?? 0;
    if (!id && quantity <= 0) {
      continue;
    }
    const matched = id ? byId.get(id) : undefined;
    items.push({
      inventoryItemId: id,
      itemName: matched?.name || id || '—',
      unitName: matched?.stockUnitName || '',
      shortageQuantity: quantity,
    });
  }
  return items;
}
