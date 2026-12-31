import { CropSeasonsGetPaged$Params } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { AdjustCarePlanRequest as AdjustCarePlanRequestDto } from '@api/models/adjust-care-plan-request';
import { ApplySeasonalCarePlanRequest as ApplySeasonalCarePlanRequestDto } from '@api/models/apply-seasonal-care-plan-request';
import { CreateCropSeasonRequest as CreateCropSeasonCommand } from '@api/models/create-crop-season-request';
import { CropSeasonStageResponse as CropSeasonStageDto } from '@api/models/crop-season-stage-response';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { ReviewStageRequest as ReviewStageRequestDto } from '@api/models/review-stage-request';
import { SeasonalCarePlanExpectedCareItemResponse as SeasonalCarePlanExpectedCareItemDto } from '@api/models/seasonal-care-plan-expected-care-item-response';
import { SeasonalStageResponse as SeasonalStageDto } from '@api/models/seasonal-stage-response';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import {
  CARE_PLAN_ADJUSTMENT_STATUS_LABEL_KEYS,
  CARE_PLAN_ADJUSTMENT_STATUS_SEVERITIES,
  CARE_RECURRENCE_LABEL_KEYS,
  CROP_SEASON_STAGE_STATUS_LABEL_KEYS,
  CROP_SEASON_STAGE_STATUS_SEVERITIES,
  CROP_SEASON_STATUS_LABEL_KEYS,
  CROP_SEASON_STATUS_SEVERITIES,
} from '../constants/crop-season.constants';
import {
  ApplyCarePlanPromptModel,
  CarePlanAdjustmentMode,
  CropSeasonTagSeverity,
  ExpectedReviewStagePrompt,
  LifecycleStageOption,
  NextStageOneTimePromptModel,
  OneTimeCareActionPrompt,
  SeasonalStageOption,
  StageReviewDecision,
  ZoneLookupOption,
} from '../models/crop-season.model';
import { formatDateOnly } from '@core/operational-expenses/utils/operational-expense.util';

const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Builds API query parameters for paginated orchard crop seasons.
 * Always scopes the query with `memberOrchardId` and converts zero-based UI page indices to 1-based page numbers.
 *
 * @param orchardId - Active member orchard UUID.
 * @param zoneId - Optional zone filter UUID.
 * @param varietyId - Optional variety filter UUID.
 * @param status - Optional crop season status filter (`'Active' | 'Closed' | 'Cancelled' | null`).
 * @param pageIndex - Zero-based UI pagination page index.
 * @param pageSize - Requested page size.
 * @returns {CropSeasonsGetPaged$Params} Query parameters for `cropSeasonsGetPaged`.
 */
export function buildCropSeasonsPagedQuery(
  orchardId: string | null,
  zoneId: string | null,
  varietyId: string | null,
  status: CropSeasonStatus | null,
  pageIndex: number,
  pageSize: number,
): CropSeasonsGetPaged$Params {
  const query: CropSeasonsGetPaged$Params = {
    ...(orchardId ? { memberOrchardId: orchardId } : {}),
    pageNumber: pageIndex + 1,
    pageSize,
  };
  if (typeof zoneId === 'string' && zoneId.trim().length > 0) {
    query.zoneId = zoneId.trim();
  }
  if (typeof varietyId === 'string' && varietyId.trim().length > 0) {
    query.varietyId = varietyId.trim();
  }
  if (status === 'Active' || status === 'Closed' || status === 'Cancelled') {
    query.status = status;
  }
  return query;
}

/**
 * Converts orchard zone DTOs into filterable PrimeNG select options.
 * Skips items lacking a non-empty identifier and uses the zone name as the label.
 *
 * @param zones - Orchard zone DTOs returned by `orchardsGetAllZones`.
 * @returns {ZoneLookupOption[]} Normalized zone options preserving backend order.
 */
export function toZoneLookupOptions(zones: readonly ZoneDto[]): ZoneLookupOption[] {
  const options: ZoneLookupOption[] = [];
  for (const zone of zones) {
    if (typeof zone.id !== 'string' || zone.id.trim().length === 0) {
      continue;
    }
    const name = zone.zoneName?.trim() ?? '';
    const label = name || '—';
    options.push({
      id: zone.id,
      name,
      label,
    });
  }
  return options;
}

/**
 * Extracts growth stage options from a variety lifecycle detail DTO sorted ascending by `stageOrder`.
 *
 * @param lifecycle - Active variety lifecycle detail DTO or null.
 * @returns {LifecycleStageOption[]} Ordered growth stage options.
 */
export function extractGrowthStageOptions(
  lifecycle: VarietyLifecycleDetailDto | null,
): LifecycleStageOption[] {
  const stages = [...(lifecycle?.stages ?? [])].sort(
    (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
  );
  const options: LifecycleStageOption[] = [];
  for (const stage of stages) {
    if (typeof stage.id !== 'string' || stage.id.trim().length === 0) {
      continue;
    }
    const stageOrder = stage.stageOrder ?? 0;
    const stageName = stage.stageName?.trim() ?? '';
    const label = stageOrder > 0 ? `${stageOrder}. ${stageName}` : stageName;
    options.push({
      id: stage.id,
      stageOrder,
      stageName,
      label,
      seasonalStagesCount: stage.seasonalStages?.length ?? 0,
    });
  }
  return options;
}

/**
 * Extracts seasonal stage options belonging strictly to the selected growth stage,
 * sorted ascending by `stageOrder` to prevent `CropSeason.InitialSeasonalStageMismatch`.
 *
 * @param lifecycle - Active variety lifecycle detail DTO or null.
 * @param growthStageId - Selected growth stage UUID (`currentLifecycleStageId`).
 * @returns {SeasonalStageOption[]} Ordered seasonal stages belonging strictly to `growthStageId`.
 */
export function extractSeasonalStageOptions(
  lifecycle: VarietyLifecycleDetailDto | null,
  growthStageId: string | null,
): SeasonalStageOption[] {
  if (!lifecycle || typeof growthStageId !== 'string' || growthStageId.trim().length === 0) {
    return [];
  }
  const matchingStage = (lifecycle.stages ?? []).find((stage) => stage.id === growthStageId);
  if (!matchingStage) {
    return [];
  }
  const seasonal = [...(matchingStage.seasonalStages ?? [])].sort(
    (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
  );
  const options: SeasonalStageOption[] = [];
  for (const item of seasonal) {
    if (typeof item.id !== 'string' || item.id.trim().length === 0) {
      continue;
    }
    const stageOrder = item.stageOrder ?? 0;
    const stageName = item.stageName?.trim() ?? '';
    const label = stageOrder > 0 ? `${stageOrder}. ${stageName}` : stageName;
    options.push({
      id: item.id,
      stageOrder,
      stageName,
      label,
    });
  }
  return options;
}

/**
 * Extracts `OneTime` care action prompts from a baseline `SeasonalStageDto`.
 * Shared between `UC-048` care plan application (`extractApplyCarePlanPrompts`) and
 * `UC-050` stage transition (`extractNextStageOneTimePrompts`) for identical action matching.
 *
 * @param seasonalStage - Baseline seasonal stage DTO containing `careActions`.
 * @returns {OneTimeCareActionPrompt[]} Ordered one-time care action prompts keyed by `careAction.id`.
 */
export function extractOneTimeActionsFromSeasonalStage(
  seasonalStage: SeasonalStageDto | null | undefined,
): OneTimeCareActionPrompt[] {
  const oneTimeActions: OneTimeCareActionPrompt[] = [];
  for (const action of seasonalStage?.careActions ?? []) {
    if (
      action.recurrence === 'OneTime' &&
      typeof action.id === 'string' &&
      action.id.trim().length > 0
    ) {
      oneTimeActions.push({
        id: action.id,
        careType: action.careType?.trim() ?? '',
        milestone: action.milestone?.trim() ?? '',
        instructions: action.instructions?.trim() || null,
      });
    }
  }
  return oneTimeActions;
}

/**
 * Extracts exact `oneTimeDates` and `expectedReviewDates` prompts from a baseline lifecycle template
 * according to the backend care-plan application contract:
 * - `oneTimeDates` requires every `OneTime` care action in `initialSeasonalStage.careActions`.
 * - `expectedReviewDates` accepts optional review dates for every seasonal stage in `currentLifecycleStage.seasonalStages`.
 *
 * @param lifecycle - Baseline lifecycle detail DTO loaded by `detail.baselineLifecycleId`.
 * @param currentLifecycleStageId - Pinned growth stage ID (`detail.currentLifecycleStageId`).
 * @param initialSeasonalStageId - Initial seasonal stage ID (`detail.initialSeasonalStageId`).
 * @returns {{ ok: true; value: ApplyCarePlanPromptModel } | { ok: false; reasonKey: string }} Prompt model or error key.
 */
export function extractApplyCarePlanPrompts(
  lifecycle: VarietyLifecycleDetailDto | null,
  currentLifecycleStageId: string | undefined,
  initialSeasonalStageId: string | undefined,
): { ok: true; value: ApplyCarePlanPromptModel } | { ok: false; reasonKey: string } {
  if (!lifecycle) {
    return { ok: false, reasonKey: 'Baseline lifecycle template could not be loaded.' };
  }
  const growthStage = (lifecycle.stages ?? []).find(
    (stage) => typeof stage.id === 'string' && stage.id === currentLifecycleStageId,
  );
  if (!growthStage) {
    return {
      ok: false,
      reasonKey: 'Baseline growth stage was not found in the lifecycle template.',
    };
  }

  const sortedSeasonal = [...(growthStage.seasonalStages ?? [])].sort(
    (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
  );
  const initialSeasonal = sortedSeasonal.find(
    (stage) => typeof stage.id === 'string' && stage.id === initialSeasonalStageId,
  );
  if (!initialSeasonal) {
    return {
      ok: false,
      reasonKey: 'Baseline seasonal stage was not found in the lifecycle template.',
    };
  }

  const oneTimeActions = extractOneTimeActionsFromSeasonalStage(initialSeasonal);

  const seasonalStages: ExpectedReviewStagePrompt[] = [];
  for (const stage of sortedSeasonal) {
    if (typeof stage.id !== 'string' || stage.id.trim().length === 0) {
      continue;
    }
    const stageOrder = stage.stageOrder ?? 0;
    const stageName = stage.stageName?.trim() ?? '';
    seasonalStages.push({
      id: stage.id,
      stageOrder,
      stageName,
      label: stageOrder > 0 ? `${stageOrder}. ${stageName}` : stageName,
    });
  }

  return {
    ok: true,
    value: {
      oneTimeActions,
      seasonalStages,
    },
  };
}

/**
 * Finds the next seasonal stage following the currently active crop season stage (`UC-050`).
 *
 * @param stages - Stages from `CropSeasonDetailDto`.
 * @param activeStageId - Currently active `CropSeasonStageDto.stageId`.
 * @returns {CropSeasonStageDto | null} Next stage in order, or null when active stage is final.
 */
export function findNextCropSeasonStage(
  stages: readonly CropSeasonStageDto[] | undefined,
  activeStageId: string,
): CropSeasonStageDto | null {
  const sorted = sortCropSeasonStages(stages);
  const activeIdx = sorted.findIndex(
    (stage) => stage.stageId === activeStageId || stage.status === 'Active',
  );
  if (activeIdx < 0) {
    return null;
  }
  const activeOrder = sorted[activeIdx]?.stageOrder ?? activeIdx;
  const candidate = sorted.find(
    (stage, index) => index > activeIdx && (stage.stageOrder ?? index) >= activeOrder,
  );
  return candidate ?? null;
}

/**
 * Extracts `OneTime` care action prompts for the next seasonal stage during stage transition (`UC-050`).
 * Matches the next `CropSeasonStageDto` to its baseline `SeasonalStageDto` by `stageOrder` (with fallback
 * to `id` and normalized `stageName`) and shares `extractOneTimeActionsFromSeasonalStage` with `UC-048`.
 *
 * @param lifecycle - Baseline lifecycle detail DTO loaded by `detail.baselineLifecycleId`.
 * @param currentLifecycleStageId - Pinned growth stage ID (`detail.currentLifecycleStageId`).
 * @param nextCropStage - Next crop season stage returned by `findNextCropSeasonStage`, or null for final stage.
 * @returns {{ ok: true; value: NextStageOneTimePromptModel | null } | { ok: false; reasonKey: string }} Next-stage prompts or error key.
 */
export function extractNextStageOneTimePrompts(
  lifecycle: VarietyLifecycleDetailDto | null,
  currentLifecycleStageId: string | undefined,
  nextCropStage: CropSeasonStageDto | null,
): { ok: true; value: NextStageOneTimePromptModel | null } | { ok: false; reasonKey: string } {
  if (!nextCropStage) {
    return { ok: true, value: null };
  }
  if (!lifecycle) {
    return { ok: false, reasonKey: 'Baseline lifecycle template could not be loaded.' };
  }
  const growthStage = (lifecycle.stages ?? []).find(
    (stage) => typeof stage.id === 'string' && stage.id === currentLifecycleStageId,
  );
  if (!growthStage) {
    return {
      ok: false,
      reasonKey: 'Baseline growth stage was not found in the lifecycle template.',
    };
  }

  const seasonalStages = [...(growthStage.seasonalStages ?? [])].sort(
    (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
  );

  let matchingSeasonal: SeasonalStageDto | undefined;
  if (nextCropStage.stageOrder !== undefined) {
    matchingSeasonal = seasonalStages.find((s) => s.stageOrder === nextCropStage.stageOrder);
  }
  if (!matchingSeasonal && nextCropStage.stageId) {
    matchingSeasonal = seasonalStages.find((s) => s.id === nextCropStage.stageId);
  }
  if (!matchingSeasonal && nextCropStage.stageName) {
    const normalizedName = nextCropStage.stageName.trim().toLowerCase();
    matchingSeasonal = seasonalStages.find(
      (s) => (s.stageName?.trim().toLowerCase() ?? '') === normalizedName,
    );
  }

  if (!matchingSeasonal) {
    return {
      ok: false,
      reasonKey: 'Next seasonal stage was not found in the baseline lifecycle template.',
    };
  }

  return {
    ok: true,
    value: {
      nextStageOrder: nextCropStage.stageOrder ?? matchingSeasonal.stageOrder ?? 0,
      nextStageName: nextCropStage.stageName?.trim() || matchingSeasonal.stageName?.trim() || '—',
      oneTimeActions: extractOneTimeActionsFromSeasonalStage(matchingSeasonal),
    },
  };
}

/**
 * Formats a `YYYY-MM-DD` calendar date string to `dd/MM/yyyy` without timezone shift.
 *
 * @param value - Backend calendar date string or null/undefined.
 * @returns {string} Formatted `dd/MM/yyyy` date string or `'—'` when absent/invalid.
 */
export function formatCropSeasonCalendarDate(value: string | null | undefined): string {
  if (!isValidCalendarDateString(value)) {
    return '—';
  }
  return formatDateOnly(value);
}

/**
 * Checks whether an optional end Date is on or after a start Date using local `CalendarDate` semantics.
 * Returns true if either date is null so missing-required validation remains isolated.
 *
 * @param startDate - Selected start Date or null.
 * @param endDate - Selected optional end Date or null.
 * @returns {boolean} True when valid or unset, false when `endDate < startDate`.
 */
export function isEndDateOnOrAfterStart(startDate: Date | null, endDate: Date | null): boolean {
  if (startDate === null || endDate === null) {
    return true;
  }
  const startStr = formatLocalDate(startDate);
  const endStr = formatLocalDate(endDate);
  if (startStr === null || endStr === null) {
    return false;
  }
  return compareCalendarDates(endStr, startStr) >= 0;
}

/**
 * Checks whether an optional picked Date falls inclusively inside the crop season `[startDate, endDate]` bounds.
 * When `seasonEndStr` is null/empty (open-ended season), only the lower bound `>= seasonStartStr` is enforced.
 *
 * @param candidate - Picked local Date or null.
 * @param seasonStartStr - Season start calendar date (`YYYY-MM-DD`).
 * @param seasonEndStr - Optional season end calendar date (`YYYY-MM-DD`) or null.
 * @returns {boolean} True when `candidate` is null or within season calendar bounds.
 */
export function isDateWithinSeasonBounds(
  candidate: Date | null,
  seasonStartStr: string | null | undefined,
  seasonEndStr: string | null | undefined,
): boolean {
  if (candidate === null) {
    return true;
  }
  const candidateStr = formatLocalDate(candidate);
  if (candidateStr === null) {
    return false;
  }
  if (
    isValidCalendarDateString(seasonStartStr) &&
    compareCalendarDates(candidateStr, seasonStartStr) < 0
  ) {
    return false;
  }
  if (
    isValidCalendarDateString(seasonEndStr) &&
    compareCalendarDates(candidateStr, seasonEndStr) > 0
  ) {
    return false;
  }
  return true;
}

/**
 * Builds a `CreateCropSeasonCommand` payload from validated create form values.
 *
 * @param memberOrchardId - Active orchard UUID.
 * @param zoneId - Selected zone UUID.
 * @param varietyId - Selected variety UUID.
 * @param baselineLifecycleId - Pinned active lifecycle template UUID.
 * @param currentLifecycleStageId - Selected growth stage UUID within `baselineLifecycleId`.
 * @param initialSeasonalStageId - Selected seasonal stage UUID within `currentLifecycleStageId`.
 * @param seasonName - Raw crop season name input.
 * @param startDate - Required season start Date.
 * @param endDate - Optional season end Date or null.
 * @returns {CreateCropSeasonCommand} API creation request payload.
 */
export function toCreateCropSeasonCommand(
  memberOrchardId: string,
  zoneId: string,
  varietyId: string,
  baselineLifecycleId: string,
  currentLifecycleStageId: string,
  initialSeasonalStageId: string,
  seasonName: string,
  startDate: Date,
  endDate: Date | null,
): CreateCropSeasonCommand {
  return {
    memberOrchardId,
    zoneId,
    varietyId,
    baselineLifecycleId,
    currentLifecycleStageId,
    initialSeasonalStageId,
    seasonName: seasonName.trim(),
    startDate: formatLocalDate(startDate),
    endDate: endDate ? formatLocalDate(endDate) : null,
  };
}

/**
 * Builds an `ApplySeasonalCarePlanRequestDto` payload from form control maps.
 * Converts local Dates via `formatLocalDate` (`YYYY-MM-DD`) and omits unset optional `expectedReviewDates`.
 *
 * @param rowVersion - Optimistic concurrency token from `CropSeasonDetailDto`.
 * @param oneTimeValues - Map of `careActionId` to picked `Date | null`.
 * @param expectedReviewValues - Map of `seasonalStageId` to picked `Date | null`.
 * @returns {ApplySeasonalCarePlanRequestDto} Request body for `cropSeasonsApplyCarePlan`.
 */
export function toApplySeasonalCarePlanRequest(
  rowVersion: string,
  oneTimeValues: Readonly<Record<string, Date | null>>,
  expectedReviewValues: Readonly<Record<string, Date | null>>,
): ApplySeasonalCarePlanRequestDto {
  const oneTimeDates: Record<string, string> = {};
  for (const [actionId, date] of Object.entries(oneTimeValues)) {
    const formatted = formatLocalDate(date);
    if (formatted !== null) {
      oneTimeDates[actionId] = formatted;
    }
  }

  const expectedReviewDates: Record<string, string> = {};
  for (const [stageId, date] of Object.entries(expectedReviewValues)) {
    const formatted = formatLocalDate(date);
    if (formatted !== null) {
      expectedReviewDates[stageId] = formatted;
    }
  }

  return {
    rowVersion,
    oneTimeDates,
    expectedReviewDates,
  };
}

/**
 * Returns a new array of crop season stages sorted ascending by `stageOrder`.
 *
 * @param stages - Unsorted stage DTOs from `CropSeasonDetailDto`.
 * @returns {CropSeasonStageDto[]} Sorted crop season stages.
 */
export function sortCropSeasonStages(
  stages: readonly CropSeasonStageDto[] | undefined,
): CropSeasonStageDto[] {
  return [...(stages ?? [])].sort((a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0));
}

/**
 * Resolves localized status label key and PrimeNG Tag severity for a crop season status.
 *
 * @param status - Raw crop season status string from DTO.
 * @returns {{ labelKey: string; severity: CropSeasonTagSeverity }} Localized display pair.
 */
export function resolveCropSeasonStatusDisplay(status: string | null | undefined): {
  labelKey: string;
  severity: CropSeasonTagSeverity;
} {
  if (status === 'Active' || status === 'Closed' || status === 'Cancelled') {
    return {
      labelKey: CROP_SEASON_STATUS_LABEL_KEYS[status],
      severity: CROP_SEASON_STATUS_SEVERITIES[status],
    };
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized status label key and PrimeNG Tag severity for a crop season stage status.
 *
 * @param status - Raw stage status string (`Active`, `NotStarted`, `Closed`, etc.).
 * @returns {{ labelKey: string; severity: CropSeasonTagSeverity }} Localized display pair.
 */
export function resolveStageStatusDisplay(status: string | null | undefined): {
  labelKey: string;
  severity: CropSeasonTagSeverity;
} {
  if (typeof status === 'string') {
    if (Object.prototype.hasOwnProperty.call(CROP_SEASON_STAGE_STATUS_LABEL_KEYS, status)) {
      return {
        labelKey: CROP_SEASON_STAGE_STATUS_LABEL_KEYS[status],
        severity: CROP_SEASON_STAGE_STATUS_SEVERITIES[status] ?? 'secondary',
      };
    }
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Returns today's calendar date (`YYYY-MM-DD`) in Vietnam timezone (`UTC+7`, no DST),
 * independent of the host browser's local timezone.
 *
 * @param now - Optional reference instant (defaults to current clock time).
 * @returns {string} Vietnam local calendar date in `YYYY-MM-DD` format.
 */
export function todayVietnamCalendarDateCropSeason(now: Date = new Date()): string {
  const vnTime = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnTime.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns a local midnight `Date` representing today in Vietnam timezone (`UTC+7`)
 * for PrimeNG DatePicker `[maxDate]` bounds on stage reviews (`UC-050`).
 *
 * @param now - Optional reference instant (defaults to current clock time).
 * @returns {Date} Local midnight Date corresponding to Vietnam's current calendar day.
 */
export function todayVietnamMaxDateCropSeason(now: Date = new Date()): Date {
  return parseLocalDate(todayVietnamCalendarDateCropSeason(now)) ?? new Date();
}

/**
 * Checks whether a picked calendar Date is on or before today's calendar date in Vietnam (`UTC+7`).
 * Returns true when `candidate` is null so required validation handles empty state cleanly.
 *
 * @param candidate - Picked local Date or null.
 * @param now - Optional reference instant (defaults to current clock time).
 * @returns {boolean} True when unset or not in the future in Vietnam timezone.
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
  return compareCalendarDates(candidateStr, todayVietnamCalendarDateCropSeason(now)) <= 0;
}

/**
 * Checks whether a candidate `Date` is strictly after a reference `Date` using local `CalendarDate` ordering.
 * Returns true when either input is null so missing-required validation stays isolated.
 *
 * @param candidate - Target Date (such as `nextReviewDate`).
 * @param reference - Baseline Date (such as `reviewDate`).
 * @returns {boolean} True when unset or strictly later (`candidate > reference`).
 */
export function isDateStrictlyAfter(candidate: Date | null, reference: Date | null): boolean {
  if (candidate === null || reference === null) {
    return true;
  }
  const candidateStr = formatLocalDate(candidate);
  const refStr = formatLocalDate(reference);
  if (candidateStr === null || refStr === null) {
    return false;
  }
  return compareCalendarDates(candidateStr, refStr) > 0;
}

/**
 * Determines whether a `SeasonalCarePlanExpectedCareItemDto` represents a `Recurring` action.
 * Checks `actionType` first and falls back to presence of `cycleIntervalDays`.
 *
 * @param item - Expected care item from `SeasonalCarePlanDetailDto`.
 * @returns {boolean} True when action is recurring; false when one-time.
 */
export function isCarePlanActionRecurring(item: SeasonalCarePlanExpectedCareItemDto): boolean {
  if (item.actionType === 'Recurring') {
    return true;
  }
  if (item.actionType === 'OneTime') {
    return false;
  }
  return item.cycleIntervalDays !== null && item.cycleIntervalDays !== undefined;
}

/**
 * Checks whether an input value is a positive finite integer (`>= 1`).
 *
 * @param value - Unknown control value.
 * @returns {boolean} True when value is a positive integer.
 */
export function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

/**
 * Builds an `AdjustCarePlanRequestDto` enforcing strict mutual exclusivity across all 3 adjustment modes (`UC-049`):
 * - `'recurringInterval'`: sends `newCycleIntervalDays` (`number >= 1`) and `newOneTimeDate: null`
 * - `'oneTimeDate'`: sends `newOneTimeDate` (`YYYY-MM-DD`) and `newCycleIntervalDays: null`
 * - `'instructionsOnly'`: sends both `newCycleIntervalDays: null` and `newOneTimeDate: null`
 *
 * @param params - Validated adjustment form inputs and concurrency token.
 * @returns {AdjustCarePlanRequestDto} Request body for `cropSeasonsAdjustCarePlan`.
 */
export function toAdjustCarePlanRequest(params: {
  readonly careActionId: string;
  readonly mode: CarePlanAdjustmentMode;
  readonly adjustedRule: string;
  readonly reason: string;
  readonly newCycleIntervalDays: number | null;
  readonly effectiveDate?: Date | null;
  readonly newOneTimeDate: Date | null;
  readonly rowVersion: string;
}): AdjustCarePlanRequestDto {
  let newCycleIntervalDays: number | null = null;
  let newOneTimeDate: string | null = null;

  if (params.mode === 'recurringInterval') {
    newCycleIntervalDays = params.newCycleIntervalDays;
  } else if (params.mode === 'oneTimeDate') {
    newOneTimeDate = formatLocalDate(params.newOneTimeDate);
  }

  return {
    careActionId: params.careActionId,
    ...(params.effectiveDate ? { effectiveDate: formatLocalDate(params.effectiveDate) } : {}),
    adjustedRule: params.adjustedRule.trim(),
    reason: params.reason.trim(),
    newCycleIntervalDays,
    newOneTimeDate,
    rowVersion: params.rowVersion,
  };
}

/**
 * Builds a `ReviewStageRequestDto` payload matching backend `Keep` and `Transition` contracts (`UC-050`).
 * Forces `nextReviewDate: null` and `nextStageOneTimeDates: {}` when `decision === 'Transition'` or `'Keep'` respectively.
 *
 * @param params - Validated stage review inputs and latest concurrency token.
 * @returns {ReviewStageRequestDto} Request body for `cropSeasonsReviewStage`.
 */
export function toReviewStageRequest(params: {
  readonly reviewDate: Date;
  readonly fieldObservations: string;
  readonly decision: StageReviewDecision;
  readonly reason: string;
  readonly nextReviewDate: Date | null;
  readonly nextStageOneTimeDates: Readonly<Record<string, Date | null>>;
  readonly rowVersion: string;
}): ReviewStageRequestDto {
  const trimmedReason = params.reason.trim();
  const nextOneTimeMap: Record<string, string> = {};

  if (params.decision === 'Transition') {
    for (const [actionId, date] of Object.entries(params.nextStageOneTimeDates)) {
      const formatted = formatLocalDate(date);
      if (formatted !== null) {
        nextOneTimeMap[actionId] = formatted;
      }
    }
  }

  return {
    reviewDate: formatLocalDate(params.reviewDate),
    fieldObservations: params.fieldObservations.trim(),
    decision: params.decision,
    reason: trimmedReason.length > 0 ? trimmedReason : null,
    nextReviewDate: params.decision === 'Keep' ? formatLocalDate(params.nextReviewDate) : null,
    nextStageOneTimeDates: nextOneTimeMap,
    rowVersion: params.rowVersion,
  };
}

/**
 * Resolves localized status label key and PrimeNG Tag severity for a care plan adjustment status (`UC-049`).
 *
 * @param status - Raw adjustment status (`Pending`, `Applied`, `Superseded`, `Failed`).
 * @returns {{ labelKey: string; severity: CropSeasonTagSeverity }} Localized display metadata.
 */
export function resolveAdjustmentStatusDisplay(status: string | null | undefined): {
  labelKey: string;
  severity: CropSeasonTagSeverity;
} {
  if (
    typeof status === 'string' &&
    Object.prototype.hasOwnProperty.call(CARE_PLAN_ADJUSTMENT_STATUS_LABEL_KEYS, status)
  ) {
    return {
      labelKey: CARE_PLAN_ADJUSTMENT_STATUS_LABEL_KEYS[status],
      severity: CARE_PLAN_ADJUSTMENT_STATUS_SEVERITIES[status] ?? 'secondary',
    };
  }
  return {
    labelKey: status && status.trim().length > 0 ? status : '—',
    severity: 'secondary',
  };
}

/**
 * Resolves localized label key for an expected care recurrence rule.
 *
 * @param recurrence - Raw recurrence string from `ExpectedCareDto`.
 * @returns {string | null} Translation key when recurrence is present.
 */
export function resolveCareRecurrenceLabelKey(
  recurrence: string | null | undefined,
): string | null {
  if (
    typeof recurrence === 'string' &&
    Object.prototype.hasOwnProperty.call(CARE_RECURRENCE_LABEL_KEYS, recurrence)
  ) {
    return CARE_RECURRENCE_LABEL_KEYS[recurrence];
  }
  return recurrence && recurrence.trim().length > 0 ? recurrence : null;
}
