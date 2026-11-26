import { CropSeasonsGetPaged$Params } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { ApplySeasonalCarePlanRequestDto } from '@api/models/apply-seasonal-care-plan-request-dto';
import { CreateCropSeasonCommand } from '@api/models/create-crop-season-command';
import { CropSeasonStageDto } from '@api/models/crop-season-stage-dto';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import { ZoneDto } from '@api/models/zone-dto';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
} from '@shared/utils/calendar-date.util';
import {
  CARE_RECURRENCE_LABEL_KEYS,
  CROP_SEASON_STAGE_STATUS_LABEL_KEYS,
  CROP_SEASON_STAGE_STATUS_SEVERITIES,
  CROP_SEASON_STATUS_LABEL_KEYS,
  CROP_SEASON_STATUS_SEVERITIES,
} from '../constants/crop-season.constants';
import {
  ApplyCarePlanPromptModel,
  CropSeasonTagSeverity,
  ExpectedReviewStagePrompt,
  LifecycleStageOption,
  OneTimeCareActionPrompt,
  SeasonalStageOption,
  ZoneLookupOption,
} from '../models/crop-season.model';
import { formatDateOnly } from './operational-expense.util';

/**
 * Builds API query parameters for paginated orchard crop seasons.
 * Always scopes the query with `memberOrchardId` and converts zero-based UI page indices to 1-based page numbers.
 *
 * @param orchardId - Active member orchard UUID.
 * @param zoneId - Optional zone filter UUID.
 * @param varietyId - Optional variety filter UUID.
 * @param status - Optional crop season status filter (`'Active' | 'Closed' | null`).
 * @param pageIndex - Zero-based UI pagination page index.
 * @param pageSize - Requested page size.
 * @returns {CropSeasonsGetPaged$Params} Query parameters for `cropSeasonsGetPaged`.
 */
export function buildCropSeasonsPagedQuery(
  orchardId: string,
  zoneId: string | null,
  varietyId: string | null,
  status: CropSeasonStatus,
  pageIndex: number,
  pageSize: number,
): CropSeasonsGetPaged$Params {
  const query: CropSeasonsGetPaged$Params = {
    memberOrchardId: orchardId,
    pageNumber: pageIndex + 1,
    pageSize,
  };
  if (typeof zoneId === 'string' && zoneId.trim().length > 0) {
    query.zoneId = zoneId.trim();
  }
  if (typeof varietyId === 'string' && varietyId.trim().length > 0) {
    query.varietyId = varietyId.trim();
  }
  if (status === 'Active' || status === 'Closed') {
    query.status = status;
  }
  return query;
}

/**
 * Converts orchard zone DTOs into filterable PrimeNG select options.
 * Skips items lacking a non-empty identifier and formats `zoneCode · zoneName`.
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
    const code = zone.zoneCode?.trim() ?? '';
    const name = zone.zoneName?.trim() ?? '';
    let label = '—';
    if (code && name) {
      label = `${code} · ${name}`;
    } else if (name) {
      label = name;
    } else if (code) {
      label = code;
    }
    options.push({
      id: zone.id,
      code,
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

  const oneTimeActions: OneTimeCareActionPrompt[] = [];
  for (const action of initialSeasonal.careActions ?? []) {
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
  if (status === 'Active' || status === 'Closed') {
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
 * Resolves localized label key for an expected care recurrence rule.
 *
 * @param recurrence - Raw recurrence string from `ExpectedCareDto`.
 * @returns {string} Localized English translation key or fallback.
 */
export function resolveCareRecurrenceLabelKey(recurrence: string | null | undefined): string {
  if (
    typeof recurrence === 'string' &&
    Object.prototype.hasOwnProperty.call(CARE_RECURRENCE_LABEL_KEYS, recurrence)
  ) {
    return CARE_RECURRENCE_LABEL_KEYS[recurrence];
  }
  return recurrence && recurrence.trim().length > 0 ? recurrence : '—';
}
