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
import { VarietyLifecyclesGetPaged$Params } from '@api/fn/variety-lifecycles/variety-lifecycles-get-paged';
import { ProtocolScopeType } from '@api/models/protocol-scope-type';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { CareEnforcementLevel } from '@api/models/care-enforcement-level';
import { VietGapPermittedStatus } from '@api/models/viet-gap-permitted-status';
import { ProtocolLifecycleStatus } from '@api/models/protocol-lifecycle-status';
import { CareActionRecurrence } from '@api/models/care-action-recurrence';
import { CreateCareActionInput } from '@api/models/create-care-action-input';
import { CreateLifecycleStageInput } from '@api/models/create-lifecycle-stage-input';
import { CreateSeasonalStageInput } from '@api/models/create-seasonal-stage-input';
import { CreateVarietyLifecycleRequest as CreateVarietyLifecycleCommand } from '@api/models/create-variety-lifecycle-request';
import { FruitTypeResponse as FruitTypeDto } from '@api/models/fruit-type-response';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { LifecycleStageResponse as LifecycleStageDto } from '@api/models/lifecycle-stage-response';
import { UpdateVarietyLifecycleRequest } from '@api/models/update-variety-lifecycle-request';
import { VarietyResponse as VarietyDto } from '@api/models/variety-response';
import { VarietyLifecycleVersionResponse as VarietyLifecycleVersionDto } from '@api/models/variety-lifecycle-version-response';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import { VARIETY_LIFECYCLE_LIMITS } from '../constants/variety-lifecycle.constants';
import {
  CareActionNodeDraft,
  FruitTypeLookupOption,
  GrowthStageNodeDraft,
  InventoryItemLookupOption,
  LifecycleSnapshotKeys,
  SeasonalStageNodeDraft,
  VarietyLookupOption,
} from '../models/variety-lifecycle.model';
import { normalizeOptionalText } from '@core/labor-costs/utils/labor-cost.util';
import { formatDateOnly } from '@core/operational-expenses/utils/operational-expense.util';
import { hasAtMostDecimals } from '@core/inventory/utils/stock-movement-form.util';

/**
 * Strongly typed reactive form group for a care action row.
 */
export type CareActionFormGroup = FormGroup<{
  uid: FormControl<string>;
  careType: FormControl<string>;
  recurrence: FormControl<CareActionRecurrence>;
  cycleIntervalDays: FormControl<number | null>;
  milestone: FormControl<string>;
  defaultInputProductId: FormControl<string | null>;
  defaultQuantity: FormControl<number | null>;
  instructions: FormControl<string>;
  enforcementLevel: FormControl<CareEnforcementLevel>;
  vietGapCriterionCode: FormControl<string>;
  allowedToleranceDays: FormControl<number | null>;
  recommendedDosage: FormControl<string>;
  preHarvestCutoffDays: FormControl<number | null>;
  existingProductStatus: FormControl<VietGapPermittedStatus | null>;
  existingProductName: FormControl<string>;
  existingProductId: FormControl<string | null>;
}>;

/**
 * Strongly typed reactive form group for a seasonal stage row.
 */
export type SeasonalStageFormGroup = FormGroup<{
  uid: FormControl<string>;
  stageOrder: FormControl<number | null>;
  stageName: FormControl<string>;
  careActions: FormArray<CareActionFormGroup>;
  vietGapClauseRef: FormControl<string>;
  expectedDurationDays: FormControl<number | null>;
}>;

/**
 * Strongly typed reactive form group for a top-level growth stage row.
 */
export type GrowthStageFormGroup = FormGroup<{
  uid: FormControl<string>;
  stageOrder: FormControl<number | null>;
  stageName: FormControl<string>;
  technicalGuidance: FormControl<string>;
  seasonalStages: FormArray<SeasonalStageFormGroup>;
  vietGapClauseRef: FormControl<string>;
}>;

/**
 * Builds API query parameters for paginated variety lifecycles.
 * Omits `varietyId` when null or blank and converts zero-based UI index to 1-based backend pageNumber.
 *
 * @param varietyId - Selected variety filter UUID or null.
 * @param pageIndex - Zero-based pagination page index.
 * @param status - Optional cooperative protocol status.
 * @param pageSize - Requested page size.
 * @returns {VarietyLifecyclesGetPaged$Params} Query parameters for `varietyLifecyclesGetPaged`.
 */
export function buildVarietyLifecyclesPagedQuery(
  varietyId: string | null,
  pageIndex: number,
  pageSize: number,
  status: ProtocolLifecycleStatus | null = null,
): VarietyLifecyclesGetPaged$Params {
  const query: VarietyLifecyclesGetPaged$Params = {
    pageNumber: pageIndex + 1,
    pageSize,
  };
  if (typeof varietyId === 'string' && varietyId.trim().length > 0) {
    query.varietyId = varietyId.trim();
  }
  if (status) query.status = status;
  return query;
}

/**
 * Formats a calendar `YYYY-MM-DD` date string to `dd/MM/yyyy` without timezone conversion.
 * Returns an em-dash placeholder if the value is missing or not a valid calendar date.
 *
 * @param value - Calendar date string from the backend API.
 * @returns {string} Localized `dd/MM/yyyy` text or `'—'`.
 */
export function formatCalendarDateDisplay(value: string | null | undefined): string {
  if (!isValidCalendarDateString(value)) {
    return '—';
  }
  return formatDateOnly(value);
}

/**
 * Checks whether a picked calendar Date is on or after a baseline `YYYY-MM-DD` calendar date string.
 *
 * @param candidate - Candidate Date picked by the user.
 * @param baselineDateStr - Baseline `YYYY-MM-DD` date string of the current version.
 * @returns {boolean} True when baseline is missing/invalid or candidate is on or after baseline.
 */
export function isEffectiveDateOnOrAfter(
  candidate: Date | null,
  baselineDateStr: string | null | undefined,
): boolean {
  if (candidate === null) {
    return true;
  }
  const candidateStr = formatLocalDate(candidate);
  if (candidateStr === null) {
    return false;
  }
  if (!isValidCalendarDateString(baselineDateStr)) {
    return true;
  }
  return compareCalendarDates(candidateStr, baselineDateStr) >= 0;
}

/**
 * Parses a backend calendar `YYYY-MM-DD` string into a local Date for PrimeNG DatePicker.
 *
 * @param value - Backend calendar date string.
 * @returns {Date | null} Local midnight Date or null when invalid.
 */
export function parseCalendarDateInput(value: string | null | undefined): Date | null {
  return parseLocalDate(value);
}

/**
 * Checks whether a value is a positive 32-bit integer (`>= 1` and `<= 2147483647`).
 *
 * @param value - Value to inspect.
 * @returns {boolean} True when value is an integer within positive Int32 range.
 */
export function isPositiveInt32(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= VARIETY_LIFECYCLE_LIMITS.int32Max
  );
}

/**
 * Validates optional care action default quantity (`null` or strictly positive number `< 1e14` with at most 4 decimal places).
 *
 * @param value - Default quantity value to test.
 * @returns {boolean} True when empty or valid positive quantity within precision rules.
 */
export function isValidDefaultQuantity(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0 &&
    value < VARIETY_LIFECYCLE_LIMITS.quantityExclusiveMax &&
    hasAtMostDecimals(value, VARIETY_LIFECYCLE_LIMITS.quantityDecimals)
  );
}

/**
 * Returns the set of positive integers appearing more than once within a stage order list.
 * Non-contiguous positive orders (such as `[1, 3, 10]`) are valid and yield an empty set.
 *
 * @param orders - Collection of candidate stage orders within the same parent scope.
 * @returns {ReadonlySet<number>} Duplicate positive order numbers.
 */
export function findDuplicateStageOrders(
  orders: readonly (number | null | undefined)[],
): ReadonlySet<number> {
  const seen = new Set<number>();
  const duplicates = new Set<number>();
  for (const order of orders) {
    if (!isPositiveInt32(order)) {
      continue;
    }
    if (seen.has(order)) {
      duplicates.add(order);
    } else {
      seen.add(order);
    }
  }
  return duplicates;
}

/**
 * Validates that at least one growth stage exists and at least one growth stage contains a seasonal stage.
 *
 * @param stages - Collection of growth stages with nested seasonal stages.
 * @returns {string | null} English i18n error key when missing required stages, or null when valid.
 */
export function validateLifecycleStagePresence(
  stages: readonly { readonly seasonalStages: readonly unknown[] }[],
): string | null {
  if (stages.length === 0) {
    return 'At least one growth stage is required.';
  }
  if (!stages.some((stage) => stage.seasonalStages.length > 0)) {
    return 'At least one growth stage must contain at least one seasonal stage.';
  }
  return null;
}

/**
 * Angular validator enforcing non-empty text after trimming whitespace.
 *
 * @param control - Control containing a string value.
 * @returns {ValidationErrors | null} `{ required: true }` when blank, else null.
 */
export function requiredTrimmedValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { required: true };
  }
  return null;
}

/**
 * Angular validator enforcing a positive Int32 integer (`>= 1`).
 *
 * @param control - Control containing a numeric value.
 * @returns {ValidationErrors | null} Validation error object when invalid, else null.
 */
export function positiveInt32Validator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return isPositiveInt32(value) ? null : { positiveInteger: true };
}

/**
 * Angular validator enforcing optional default quantity rules (`> 0`, `< 1e14`, max 4 decimal places).
 *
 * @param control - Control containing an optional numeric quantity.
 * @returns {ValidationErrors | null} `{ invalidQuantity: true }` when invalid, else null.
 */
export function optionalDefaultQuantityValidator(
  control: AbstractControl,
): ValidationErrors | null {
  const value: unknown = control.value;
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return isValidDefaultQuantity(value) ? null : { invalidQuantity: true };
}

/**
 * Creates a validator checking that a stage order does not duplicate any sibling stage order in the same parent list.
 *
 * @param getSiblingOrders - Callback returning all stage orders currently in the same parent scope.
 * @returns {ValidatorFn} Angular validator function emitting `{ duplicateStageOrder: true }` on collisions.
 */
export function uniqueStageOrderValidator(
  getSiblingOrders: () => readonly (number | null | undefined)[],
): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value: unknown = control.value;
    if (!isPositiveInt32(value)) {
      return null;
    }
    const duplicates = findDuplicateStageOrders(getSiblingOrders());
    return duplicates.has(value) ? { duplicateStageOrder: true } : null;
  };
}

/**
 * Synchronizes conditional validators, disabled states, and reset behavior when care action recurrence changes.
 * Switching to `'Recurring'` clears and disables `milestone` while requiring positive integer `cycleIntervalDays`;
 * switching to `'OneTime'` clears and disables `cycleIntervalDays` while requiring non-empty `milestone` (<= 150 chars).
 *
 * @param group - Target care action reactive form group.
 * @param recurrence - Selected recurrence mode.
 * @returns {void}
 */
export function syncCareActionRecurrenceControls(
  group: CareActionFormGroup,
  recurrence: CareActionRecurrence,
): void {
  const cycleCtrl = group.controls.cycleIntervalDays;
  const milestoneCtrl = group.controls.milestone;

  if (recurrence === 'Recurring') {
    milestoneCtrl.setValue('', { emitEvent: false });
    milestoneCtrl.clearValidators();
    milestoneCtrl.disable({ emitEvent: false });
    milestoneCtrl.updateValueAndValidity({ emitEvent: false });

    cycleCtrl.setValidators([Validators.required, positiveInt32Validator]);
    cycleCtrl.enable({ emitEvent: false });
    cycleCtrl.updateValueAndValidity({ emitEvent: false });
    return;
  }

  cycleCtrl.setValue(null, { emitEvent: false });
  cycleCtrl.clearValidators();
  cycleCtrl.disable({ emitEvent: false });
  cycleCtrl.updateValueAndValidity({ emitEvent: false });

  milestoneCtrl.setValidators([
    requiredTrimmedValidator,
    Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.milestoneMaxLength),
  ]);
  milestoneCtrl.enable({ emitEvent: false });
  milestoneCtrl.updateValueAndValidity({ emitEvent: false });
}

/**
 * Creates a strongly typed CareActionFormGroup initialized from optional draft data.
 *
 * @param fb - NonNullableFormBuilder instance.
 * @param uid - Stable unique identifier for the node.
 * @param initial - Optional initial draft values.
 * @returns {CareActionFormGroup} Initialized care action form group.
 */
export function createCareActionFormGroup(
  fb: NonNullableFormBuilder,
  uid: string,
  initial?: Partial<CareActionNodeDraft>,
): CareActionFormGroup {
  const recurrence: CareActionRecurrence =
    initial?.recurrence === 'OneTime' ? 'OneTime' : 'Recurring';
  const group: CareActionFormGroup = fb.group({
    uid: fb.control(uid),
    careType: fb.control(initial?.careType ?? '', [
      requiredTrimmedValidator,
      Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.careTypeMaxLength),
    ]),
    recurrence: fb.control<CareActionRecurrence>(recurrence),
    cycleIntervalDays: new FormControl<number | null>(
      recurrence === 'Recurring' ? (initial?.cycleIntervalDays ?? null) : null,
    ),
    milestone: fb.control(recurrence === 'OneTime' ? (initial?.milestone ?? '') : ''),
    defaultInputProductId: new FormControl<string | null>(initial?.defaultInputProductId ?? null),
    defaultQuantity: new FormControl<number | null>(initial?.defaultQuantity ?? null, {
      validators: [optionalDefaultQuantityValidator],
    }),
    enforcementLevel: fb.control<CareEnforcementLevel>(initial?.enforcementLevel ?? 'Recommended'),
    vietGapCriterionCode: fb.control(initial?.vietGapCriterionCode ?? ''),
    allowedToleranceDays: new FormControl<number | null>(initial?.allowedToleranceDays ?? 3, [
      Validators.min(0),
      Validators.pattern(/^\d+$/),
    ]),
    recommendedDosage: fb.control(initial?.recommendedDosage ?? ''),
    preHarvestCutoffDays: new FormControl<number | null>(initial?.preHarvestCutoffDays ?? null, [
      Validators.min(0),
      Validators.pattern(/^\d+$/),
    ]),
    existingProductStatus: new FormControl<VietGapPermittedStatus | null>(
      initial?.existingProductStatus ?? null,
    ),
    existingProductName: fb.control(initial?.existingProductName ?? ''),
    existingProductId: new FormControl<string | null>(initial?.defaultInputProductId ?? null),
    instructions: fb.control(initial?.instructions ?? '', [
      Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.instructionsMaxLength),
    ]),
  });

  syncCareActionRecurrenceControls(group, recurrence);
  return group;
}

/**
 * Creates a strongly typed SeasonalStageFormGroup initialized from optional draft data.
 *
 * @param fb - NonNullableFormBuilder instance.
 * @param uid - Stable unique identifier for the node.
 * @param getSiblingOrders - Callback returning seasonal stage orders within the parent growth stage.
 * @param createUid - Factory generating child node UIDs.
 * @param initial - Optional initial draft values.
 * @returns {SeasonalStageFormGroup} Initialized seasonal stage form group.
 */
export function createSeasonalStageFormGroup(
  fb: NonNullableFormBuilder,
  uid: string,
  getSiblingOrders: () => readonly (number | null)[],
  createUid: () => string,
  initial?: Partial<SeasonalStageNodeDraft>,
): SeasonalStageFormGroup {
  const actions = (initial?.careActions ?? []).map((action) =>
    createCareActionFormGroup(fb, action.uid || createUid(), action),
  );
  return fb.group({
    uid: fb.control(uid),
    stageOrder: new FormControl<number | null>(initial?.stageOrder ?? null, {
      validators: [
        Validators.required,
        positiveInt32Validator,
        uniqueStageOrderValidator(getSiblingOrders),
      ],
    }),
    vietGapClauseRef: fb.control(initial?.vietGapClauseRef ?? ''),
    expectedDurationDays: new FormControl<number | null>(initial?.expectedDurationDays ?? null, [
      Validators.min(1),
      Validators.pattern(/^\d+$/),
    ]),
    stageName: fb.control(initial?.stageName ?? '', [
      requiredTrimmedValidator,
      Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.seasonalStageNameMaxLength),
    ]),
    careActions: fb.array(actions),
  });
}

/**
 * Creates a strongly typed GrowthStageFormGroup initialized from optional draft data.
 *
 * @param fb - NonNullableFormBuilder instance.
 * @param uid - Stable unique identifier for the node.
 * @param getSiblingOrders - Callback returning top-level growth stage orders in the lifecycle.
 * @param createUid - Factory generating child node UIDs.
 * @param initial - Optional initial draft values.
 * @returns {GrowthStageFormGroup} Initialized growth stage form group.
 */
export function createGrowthStageFormGroup(
  fb: NonNullableFormBuilder,
  uid: string,
  getSiblingOrders: () => readonly (number | null)[],
  createUid: () => string,
  initial?: Partial<GrowthStageNodeDraft>,
): GrowthStageFormGroup {
  const seasonalArray = fb.array<SeasonalStageFormGroup>([]);
  /**
   * Collects seasonal stage orders currently in this growth stage for sibling uniqueness checks.
   *
   * @returns {readonly (number | null)[]} Sibling seasonal stage order list.
   */
  const getSeasonalSiblingOrders = (): readonly (number | null)[] =>
    seasonalArray.controls.map((ctrl) => ctrl.controls.stageOrder.value);

  for (const seasonal of initial?.seasonalStages ?? []) {
    seasonalArray.push(
      createSeasonalStageFormGroup(
        fb,
        seasonal.uid || createUid(),
        getSeasonalSiblingOrders,
        createUid,
        seasonal,
      ),
    );
  }

  for (const ctrl of seasonalArray.controls) {
    ctrl.controls.stageOrder.updateValueAndValidity({ onlySelf: true, emitEvent: false });
  }

  return fb.group({
    uid: fb.control(uid),
    stageOrder: new FormControl<number | null>(initial?.stageOrder ?? null, {
      validators: [
        Validators.required,
        positiveInt32Validator,
        uniqueStageOrderValidator(getSiblingOrders),
      ],
    }),
    stageName: fb.control(initial?.stageName ?? '', [
      requiredTrimmedValidator,
      Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.stageNameMaxLength),
    ]),
    vietGapClauseRef: fb.control(initial?.vietGapClauseRef ?? ''),
    technicalGuidance: fb.control(initial?.technicalGuidance ?? '', [
      Validators.maxLength(VARIETY_LIFECYCLE_LIMITS.technicalGuidanceMaxLength),
    ]),
    seasonalStages: seasonalArray,
  });
}

/**
 * Builds a complete GrowthStage FormArray from draft nodes and immediately validates
 * all sibling growth stage orders and seasonal stage orders.
 *
 * @param fb - NonNullableFormBuilder instance.
 * @param drafts - Initial growth stage draft tree.
 * @param createUid - Factory generating fallback node UIDs when absent.
 * @returns {FormArray<GrowthStageFormGroup>} Validated growth stage FormArray.
 */
export function buildGrowthStagesFormArray(
  fb: NonNullableFormBuilder,
  drafts: readonly GrowthStageNodeDraft[],
  createUid: () => string,
): FormArray<GrowthStageFormGroup> {
  const array = fb.array<GrowthStageFormGroup>([]);
  /**
   * Collects top-level growth stage orders in the array for sibling uniqueness checks.
   *
   * @returns {readonly (number | null)[]} Sibling growth stage order list.
   */
  const getSiblingOrders = (): readonly (number | null)[] =>
    array.controls.map((ctrl) => ctrl.controls.stageOrder.value);

  for (const draft of drafts) {
    array.push(
      createGrowthStageFormGroup(fb, draft.uid || createUid(), getSiblingOrders, createUid, draft),
    );
  }

  for (const ctrl of array.controls) {
    ctrl.controls.stageOrder.updateValueAndValidity({ onlySelf: true, emitEvent: false });
  }

  return array;
}

/**
 * Extracts immutable draft nodes and index-to-UID snapshot keys from a GrowthStageFormGroup array.
 *
 * @param stagesArray - Reactive FormArray containing growth stage groups.
 * @returns {{ drafts: GrowthStageNodeDraft[]; snapshot: LifecycleSnapshotKeys }} Extracted drafts and UID snapshot.
 */
export function extractLifecycleDraftAndSnapshot(stagesArray: FormArray<GrowthStageFormGroup>): {
  drafts: GrowthStageNodeDraft[];
  snapshot: LifecycleSnapshotKeys;
} {
  const drafts: GrowthStageNodeDraft[] = [];
  const snapshotStages: {
    uid: string;
    seasonalStages: { uid: string; careActions: { uid: string }[] }[];
  }[] = [];

  for (const stageCtrl of stagesArray.controls) {
    const rawStage = stageCtrl.getRawValue();
    const seasonalDrafts: SeasonalStageNodeDraft[] = [];
    const snapshotSeasonal: { uid: string; careActions: { uid: string }[] }[] = [];

    for (const seasonalCtrl of stageCtrl.controls.seasonalStages.controls) {
      const rawSeasonal = seasonalCtrl.getRawValue();
      const actionDrafts: CareActionNodeDraft[] = [];
      const snapshotActions: { uid: string }[] = [];

      for (const actionCtrl of seasonalCtrl.controls.careActions.controls) {
        const rawAction = actionCtrl.getRawValue();
        const recurrence: CareActionRecurrence =
          rawAction.recurrence === 'OneTime' ? 'OneTime' : 'Recurring';
        actionDrafts.push({
          uid: rawAction.uid,
          careType: rawAction.careType,
          recurrence,
          cycleIntervalDays: recurrence === 'Recurring' ? rawAction.cycleIntervalDays : null,
          milestone: recurrence === 'OneTime' ? rawAction.milestone : '',
          defaultInputProductId: rawAction.defaultInputProductId,
          defaultQuantity: rawAction.defaultQuantity,
          instructions: rawAction.instructions,
          enforcementLevel: rawAction.enforcementLevel,
          vietGapCriterionCode: rawAction.vietGapCriterionCode,
          allowedToleranceDays: rawAction.allowedToleranceDays,
          recommendedDosage: rawAction.recommendedDosage,
          preHarvestCutoffDays: rawAction.preHarvestCutoffDays,
          existingProductStatus:
            rawAction.defaultInputProductId === rawAction.existingProductId
              ? rawAction.existingProductStatus
              : null,
          existingProductName: rawAction.existingProductName,
        });
        snapshotActions.push({ uid: rawAction.uid });
      }

      seasonalDrafts.push({
        uid: rawSeasonal.uid,
        stageOrder: rawSeasonal.stageOrder,
        stageName: rawSeasonal.stageName,
        vietGapClauseRef: rawSeasonal.vietGapClauseRef,
        expectedDurationDays: rawSeasonal.expectedDurationDays,
        careActions: actionDrafts,
      });
      snapshotSeasonal.push({ uid: rawSeasonal.uid, careActions: snapshotActions });
    }

    drafts.push({
      uid: rawStage.uid,
      stageOrder: rawStage.stageOrder,
      stageName: rawStage.stageName,
      technicalGuidance: rawStage.technicalGuidance,
      vietGapClauseRef: rawStage.vietGapClauseRef,
      seasonalStages: seasonalDrafts,
    });
    snapshotStages.push({ uid: rawStage.uid, seasonalStages: snapshotSeasonal });
  }

  return {
    drafts,
    snapshot: { stages: snapshotStages },
  };
}

/**
 * Serializes growth stage drafts into generated API `CreateLifecycleStageInput` tree payloads.
 * Preserves exact array index order matching the captured `LifecycleSnapshotKeys`.
 *
 * @param stages - Growth stage drafts to serialize.
 * @returns {CreateLifecycleStageInput[]} API-ready stage payload list.
 */
export function mapGrowthStagesToInput(
  stages: readonly GrowthStageNodeDraft[],
): CreateLifecycleStageInput[] {
  return stages.map((stage): CreateLifecycleStageInput => ({
    stageOrder: stage.stageOrder,
    stageName: stage.stageName.trim(),
    technicalGuidance: normalizeOptionalText(stage.technicalGuidance),
    ...(stage.vietGapClauseRef == null
      ? {}
      : { vietGapClauseRef: normalizeOptionalText(stage.vietGapClauseRef) }),
    seasonalStages: stage.seasonalStages.map((seasonal): CreateSeasonalStageInput => ({
      stageOrder: seasonal.stageOrder,
      stageName: seasonal.stageName.trim(),
      ...(seasonal.vietGapClauseRef == null
        ? {}
        : { vietGapClauseRef: normalizeOptionalText(seasonal.vietGapClauseRef) }),
      ...(seasonal.expectedDurationDays === undefined
        ? {}
        : { expectedDurationDays: seasonal.expectedDurationDays }),
      careActions: seasonal.careActions.map((action): CreateCareActionInput => ({
        careType: action.careType.trim(),
        recurrence: action.recurrence,
        cycleIntervalDays: action.recurrence === 'Recurring' ? action.cycleIntervalDays : null,
        milestone: action.recurrence === 'OneTime' ? normalizeOptionalText(action.milestone) : null,
        ...(action.defaultInputProductId === null
          ? {}
          : { defaultInputProductId: action.defaultInputProductId }),
        defaultQuantity: action.defaultQuantity ?? null,
        instructions: normalizeOptionalText(action.instructions),
        ...(action.enforcementLevel === undefined
          ? {}
          : { enforcementLevel: action.enforcementLevel }),
        ...(action.vietGapCriterionCode == null
          ? {}
          : { vietGapCriterionCode: normalizeOptionalText(action.vietGapCriterionCode) }),
        ...(action.allowedToleranceDays == null
          ? {}
          : { allowedToleranceDays: action.allowedToleranceDays }),
        ...(action.recommendedDosage == null
          ? {}
          : { recommendedDosage: normalizeOptionalText(action.recommendedDosage) }),
        ...(action.preHarvestCutoffDays === undefined
          ? {}
          : { preHarvestCutoffDays: action.preHarvestCutoffDays }),
      })),
    })),
  }));
}

/**
 * Builds a `CreateVarietyLifecycleCommand` payload from validated create form values.
 *
 * @param varietyId - Selected variety UUID.
 * @param effectiveDate - Local calendar effective Date.
 * @param stages - Growth stage drafts.
 * @returns {CreateVarietyLifecycleCommand} API creation request payload.
 */
export function toCreateVarietyLifecycleCommand(
  varietyId: string,
  effectiveDate: Date,
  stages: readonly GrowthStageNodeDraft[],
): CreateVarietyLifecycleCommand {
  return {
    varietyId,
    effectiveDate: formatLocalDate(effectiveDate),
    stages: mapGrowthStagesToInput(stages),
  };
}

/**
 * Builds an `UpdateVarietyLifecycleRequest` payload from validated update form values.
 *
 * @param effectiveDate - Local calendar effective Date.
 * @param reason - Optional update reason text.
 * @param rowVersion - Optimistic concurrency row version token from loaded current version.
 * @param stages - Growth stage drafts.
 * @returns {UpdateVarietyLifecycleRequest} API update request payload.
 */
export function toUpdateVarietyLifecycleRequest(
  effectiveDate: Date,
  reason: string,
  rowVersion: string,
  stages: readonly GrowthStageNodeDraft[],
): UpdateVarietyLifecycleRequest {
  return {
    effectiveDate: formatLocalDate(effectiveDate),
    reason: normalizeOptionalText(reason),
    rowVersion,
    stages: mapGrowthStagesToInput(stages),
  };
}

/**
 * Converts backend `LifecycleStageDto` hierarchy into editable client drafts sorted by `stageOrder`.
 *
 * @param stages - Lifecycle stages returned by `varietyLifecyclesGetById`.
 * @param createUid - Factory generating unique client node UIDs.
 * @returns {GrowthStageNodeDraft[]} Client-side draft tree ready for form initialization.
 */
export function detailStagesToDrafts(
  stages: readonly LifecycleStageDto[] | undefined,
  createUid: () => string,
): GrowthStageNodeDraft[] {
  const sortedStages = [...(stages ?? [])].sort(
    (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
  );
  return sortedStages.map((stage) => {
    const sortedSeasonal = [...(stage.seasonalStages ?? [])].sort(
      (a, b) => (a.stageOrder ?? 0) - (b.stageOrder ?? 0),
    );
    return {
      uid: createUid(),
      stageOrder: stage.stageOrder ?? null,
      stageName: stage.stageName ?? '',
      technicalGuidance: stage.technicalGuidance ?? '',
      ...(stage.vietGapClauseRef == null ? {} : { vietGapClauseRef: stage.vietGapClauseRef }),
      seasonalStages: sortedSeasonal.map((seasonal) => ({
        uid: createUid(),
        stageOrder: seasonal.stageOrder ?? null,
        stageName: seasonal.stageName ?? '',
        ...(seasonal.vietGapClauseRef == null
          ? {}
          : { vietGapClauseRef: seasonal.vietGapClauseRef }),
        ...(seasonal.expectedDurationDays === undefined
          ? {}
          : { expectedDurationDays: seasonal.expectedDurationDays }),
        careActions: (seasonal.careActions ?? []).map((action) => ({
          uid: createUid(),
          careType: action.careType ?? '',
          recurrence: action.recurrence === 'OneTime' ? 'OneTime' : 'Recurring',
          cycleIntervalDays:
            action.recurrence === 'OneTime' ? null : (action.cycleIntervalDays ?? null),
          milestone: action.recurrence === 'OneTime' ? (action.milestone ?? '') : '',
          defaultInputProductId: action.defaultInputProductId ?? null,
          defaultQuantity: action.defaultQuantity ?? null,
          instructions: action.instructions ?? '',
          ...(action.enforcementLevel === undefined
            ? {}
            : { enforcementLevel: action.enforcementLevel }),
          ...(action.vietGapCriterionCode == null
            ? {}
            : { vietGapCriterionCode: action.vietGapCriterionCode }),
          ...(action.allowedToleranceDays === undefined
            ? {}
            : { allowedToleranceDays: action.allowedToleranceDays }),
          ...(action.recommendedDosage == null
            ? {}
            : { recommendedDosage: action.recommendedDosage }),
          ...(action.preHarvestCutoffDays === undefined
            ? {}
            : { preHarvestCutoffDays: action.preHarvestCutoffDays }),
          ...(action.defaultInputProductVietGapStatus === undefined
            ? {}
            : { existingProductStatus: action.defaultInputProductVietGapStatus }),
          ...(action.defaultInputProductName == null
            ? {}
            : { existingProductName: action.defaultInputProductName }),
        })),
      })),
    };
  });
}

/**
 * Maps `FruitTypeDto` objects into filterable lookup options preserving input order without catalog codes.
 *
 * @param fruitTypes - Fruit type DTOs returned by `fruitTypesGetPaged`.
 * @returns {FruitTypeLookupOption[]} Lookup options for PrimeNG select controls.
 */
export function toFruitTypeLookupOptions(
  fruitTypes: readonly FruitTypeDto[],
): FruitTypeLookupOption[] {
  return fruitTypes
    .filter((fruitType) => typeof fruitType.id === 'string' && fruitType.id.length > 0)
    .map((fruitType) => ({
      id: fruitType.id,
      name: fruitType.name,
      label: fruitType.name?.trim() || '—',
    }));
}

/**
 * Maps `VarietyDto` objects into filterable lookup options preserving input order.
 *
 * @param varieties - Variety DTOs returned by `varietiesGetPaged`.
 * @returns {VarietyLookupOption[]} Lookup options for PrimeNG select controls.
 */
export function toVarietyLookupOptions(varieties: readonly VarietyDto[]): VarietyLookupOption[] {
  return varieties
    .filter((variety) => typeof variety.id === 'string' && variety.id.length > 0)
    .map((variety) => ({
      id: variety.id,
      name: variety.name,
      ...(typeof variety.fruitTypeId === 'string' && variety.fruitTypeId.length > 0
        ? { fruitTypeId: variety.fruitTypeId }
        : {}),
      fruitTypeName: variety.fruitTypeName,
      label: variety.name?.trim() || '—',
    }));
}

/**
 * Maps active `InventoryItemDto` objects into care-action default material lookup options,
 * including the available quantity.
 *
 * @param items - Active inventory items belonging to the current orchard.
 * @returns {InventoryItemLookupOption[]} Lookup options for care action selects.
 */
export function toInventoryItemLookupOptions(
  items: readonly InventoryItemDto[],
): InventoryItemLookupOption[] {
  return items
    .filter((item) => typeof item.id === 'string' && item.id.length > 0)
    .map((item) => ({
      id: item.id,
      name: item.itemName,
      stockUnitName: item.stockUnitName,
      label: item.stockUnitName ? `${item.itemName} (${item.stockUnitName})` : item.itemName,
      availableQuantity: item.availableQuantity,
    }));
}

/**
 * Comparator sorting lifecycle versions with the current version first, then descending version numbers.
 *
 * @param a - First version summary.
 * @param b - Second version summary.
 * @returns {number} Sort comparison order.
 */
export function compareLifecycleVersions(
  a: VarietyLifecycleVersionDto,
  b: VarietyLifecycleVersionDto,
): number {
  if (Boolean(a.isCurrent) !== Boolean(b.isCurrent)) {
    return a.isCurrent ? -1 : 1;
  }
  return (b.version ?? 0) - (a.version ?? 0);
}

export const VIETGAP_STANDARD_CODE = 'TCVN 11892-1:2026';

/**
 * Creates the protocol metadata controls shared by both version forms.
 * @param fb - Typed form builder.
 * @param detail - Existing version being edited, if any.
 * @returns {ReturnType<typeof createProtocolMetadataForm>} Protocol metadata controls.
 */
export function createProtocolMetadataForm(
  fb: NonNullableFormBuilder,
  detail?: VarietyLifecycleDetailDto,
) {
  return fb.group(
    {
      protocolCode: fb.control(
        detail?.protocolCode ?? '',
        detail ? [] : [requiredTrimmedValidator, Validators.maxLength(50)],
      ),
      protocolName: fb.control(detail?.protocolName ?? '', [
        requiredTrimmedValidator,
        Validators.maxLength(200),
      ]),
      standardCode: detail?.standardCode ?? VIETGAP_STANDARD_CODE,
      standardVersion: detail?.standardVersion ?? '2026',
      technicalReference: detail?.technicalReference ?? '',
      scopeType: fb.control<ProtocolScopeType>(detail?.scopeType ?? 'AllVarietyOrchards'),
      designatedOrchardIds: fb.control(
        detail?.adoptions?.flatMap((adoption) =>
          adoption.memberOrchardId ? [adoption.memberOrchardId] : [],
        ) ?? [],
      ),
      publishImmediately: detail?.isCurrent === true && detail.status !== 'Draft',
      approverTechnicalTitle: '',
      approverCredentialRef: '',
      changeSummary: '',
    },
    { validators: [validateProtocolMetadata] },
  );
}

/**
 * Checks conditional publication and orchard assignment requirements.
 * @param control - Group whose metadata is validated.
 * @returns {ValidationErrors | null} Metadata constraints violated by the current form.
 */
function validateProtocolMetadata(control: AbstractControl): ValidationErrors | null {
  const title = control.get('approverTechnicalTitle')?.value;
  const credential = control.get('approverCredentialRef')?.value;
  const designatedIds: unknown = control.get('designatedOrchardIds')?.value;
  const isDesignated = control.get('scopeType')?.value === 'DesignatedOrchards';
  const requiresApproval = control.get('publishImmediately')?.value === true;
  const missingApproval =
    requiresApproval &&
    (typeof title !== 'string' ||
      !title.trim() ||
      typeof credential !== 'string' ||
      !credential.trim());
  const missingOrchards =
    isDesignated && (!Array.isArray(designatedIds) || designatedIds.length === 0);
  return missingApproval || missingOrchards ? { missingApproval, missingOrchards } : null;
}

/**
 * Projects metadata into the generated write payload and pins new publications to VietGAP 2026.
 * @param form - Validated metadata controls.
 * @returns {Partial<CreateVarietyLifecycleCommand>} Normalized protocol metadata.
 */
export function protocolMetadataPayload(
  form: ReturnType<typeof createProtocolMetadataForm>,
): Partial<CreateVarietyLifecycleCommand> {
  const value = form.getRawValue();
  return {
    protocolName: normalizeOptionalText(value.protocolName),
    standardCode: value.publishImmediately
      ? VIETGAP_STANDARD_CODE
      : normalizeOptionalText(value.standardCode),
    standardVersion: value.publishImmediately
      ? '2026'
      : normalizeOptionalText(value.standardVersion),
    technicalReference: normalizeOptionalText(value.technicalReference),
    scopeType: value.scopeType,
    designatedOrchardIds:
      value.scopeType === 'DesignatedOrchards' ? value.designatedOrchardIds : null,
    publishImmediately: value.publishImmediately,
    approverTechnicalTitle: value.publishImmediately
      ? normalizeOptionalText(value.approverTechnicalTitle)
      : null,
    approverCredentialRef: value.publishImmediately
      ? normalizeOptionalText(value.approverCredentialRef)
      : null,
    changeSummary: normalizeOptionalText(value.changeSummary),
  };
}

/**
 * Checks assignments against the current product catalog and the status of previously assigned products.
 * @param stages - Proposed stage tree.
 * @param products - Products returned by the cooperative catalog.
 * @returns {boolean} Whether any assigned product is prohibited.
 */
export function hasProhibitedProtocolProduct(
  stages: readonly GrowthStageNodeDraft[],
  products: readonly InputProductDto[],
): boolean {
  const byId = new Map(products.map((product) => [product.id, product.vietGapPermittedStatus]));
  return stages.some((stage) =>
    stage.seasonalStages.some((seasonal) =>
      seasonal.careActions.some(
        (action) =>
          !!action.defaultInputProductId &&
          (byId.get(action.defaultInputProductId) ?? action.existingProductStatus) === 'Prohibited',
      ),
    ),
  );
}
