import { CorrectHarvestRecordRequest } from '@api/models/correct-harvest-record-request';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { RecordHarvestRequest } from '@api/models/record-harvest-request';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { compareCalendarDates } from '@shared/utils/calendar-date.util';
import {
  HARVEST_CORRECTION_REASON_MAX_LENGTH,
  HARVEST_MASS_UNIT_FACTORS,
  HARVEST_MASS_UNIT_ORDER,
  HARVEST_QUANTITY_MAX_FRACTION_DIGITS,
  HARVEST_QUANTITY_SCALE,
  HARVEST_VIETNAM_TIME_ZONE,
} from '../constants/harvest-record.constants';
import {
  CropSeasonOption,
  HarvestBalance,
  HarvestMassUnitCode,
  HarvestRecordField,
  HarvestRecordFormErrors,
  HarvestRecordFormValue,
  HarvestSeasonDetail,
  HarvestSeasonStatus,
  HarvestUnitOption,
  HarvestValidationContext,
} from '../models/harvest-record.model';
import { HARVEST_RECORD_ERROR_MESSAGES, HARVEST_RECORD_MSG64 } from './harvest-record-error.util';

/**
 * Type guard for supported harvest mass unit codes (KG, TA, TAN).
 * @param code - Raw unit code string.
 * @returns {boolean} True if the code is KG, TA, or TAN.
 */
export function isHarvestMassUnitCode(code: string): code is HarvestMassUnitCode {
  return code === 'KG' || code === 'TA' || code === 'TAN';
}

/**
 * Type guard for recognized crop season statuses (Active, Closed).
 * @param status - Raw status string.
 * @returns {boolean} True if the status is Active or Closed.
 */
export function isHarvestSeasonStatus(
  status: string | null | undefined,
): status is HarvestSeasonStatus {
  return status === 'Active' || status === 'Closed';
}

/**
 * Type guard for active units bearing supported harvest mass unit codes.
 * @param unit - Unit DTO from catalog.
 * @returns {boolean} True if unit is Active and has a recognized mass unit code.
 */
function isActiveHarvestUnit(unit: UnitDto): unit is UnitDto & { code: HarvestMassUnitCode } {
  return unit.status === 'Active' && isHarvestMassUnitCode(unit.code);
}

/**
 * Converts a decimal quantity into a fixed-scale integer to eliminate floating-point drift.
 * @param value - Quantity decimal number.
 * @returns {number} Integer representing quantity in ten-thousandths.
 */
export function toScaled(value: number): number {
  return Math.round(value * HARVEST_QUANTITY_SCALE);
}

/**
 * Converts a quantity in a specified mass unit to equivalent kilograms.
 * @param quantity - Mass quantity.
 * @param code - Mass unit code (KG, TA, TAN).
 * @returns {number} Quantity in kilograms.
 */
export function toKg(quantity: number, code: HarvestMassUnitCode): number {
  return (toScaled(quantity) * HARVEST_MASS_UNIT_FACTORS[code]) / HARVEST_QUANTITY_SCALE;
}

/**
 * Returns today's calendar date in Vietnam time zone (Asia/Ho_Chi_Minh).
 * @param now - Current reference Date.
 * @returns {string} Calendar date string in YYYY-MM-DD format.
 */
export function vietnamToday(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: HARVEST_VIETNAM_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Formats a decimal quantity with up to 4 decimal places using locale formatting.
 * @param value - Numeric quantity.
 * @param lang - Target language ('vi' or other).
 * @returns {string} Formatted number string.
 */
export function formatQuantity(value: number, lang: string): string {
  return new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
    maximumFractionDigits: HARVEST_QUANTITY_MAX_FRACTION_DIGITS,
  }).format(value);
}

/**
 * Formats a calendar date from YYYY-MM-DD into DD/MM/YYYY without timezone adjustments.
 * @param value - Date string in YYYY-MM-DD format.
 * @returns {string} Date string formatted as DD/MM/YYYY, or unchanged if format is invalid.
 */
export function formatCalendarDate(value: string): string {
  const parts = value.split('-');
  if (
    parts.length === 3 &&
    parts[0]?.length === 4 &&
    parts[1]?.length === 2 &&
    parts[2]?.length === 2
  ) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return value;
}

/**
 * Transforms crop season summary DTOs into dropdown selection options.
 * @param items - Crop season summaries fetched from the backend.
 * @returns {CropSeasonOption[]} Filtered dropdown options preserving order.
 */
export function toCropSeasonOptions(items: readonly CropSeasonSummaryDto[]): CropSeasonOption[] {
  const result: CropSeasonOption[] = [];
  for (const item of items) {
    if (!item.id || !item.startDate || !isHarvestSeasonStatus(item.status)) {
      continue;
    }
    const labelParts = [item.seasonName, item.zoneName, item.varietyName]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part && part.length > 0));
    result.push({
      id: item.id,
      label: labelParts.join(' · '),
      seasonName: item.seasonName ?? '',
      status: item.status,
      startDate: item.startDate,
    });
  }
  return result;
}

/**
 * Extracts essential crop season fields needed for recording harvest entries.
 * @param dto - Full crop season detail DTO.
 * @returns {HarvestSeasonDetail | null} Sanitized harvest season detail or null if incomplete.
 */
export function toSeasonDetail(dto: CropSeasonDetailDto): HarvestSeasonDetail | null {
  if (!dto.id || !dto.varietyId || !dto.startDate || !isHarvestSeasonStatus(dto.status)) {
    return null;
  }
  return {
    id: dto.id,
    varietyId: dto.varietyId,
    startDate: dto.startDate,
    status: dto.status,
  };
}

/**
 * Maps unit catalog DTOs into sorted options, appending any inactive unit currently bound to a record.
 * @param units - Unit DTOs retrieved from the catalog.
 * @param current - Current unit information from an existing harvest record during correction.
 * @returns {HarvestUnitOption[]} Harvest unit selection options.
 */
export function toHarvestUnitOptions(
  units: readonly UnitDto[],
  current: { id: string; code: string; name: string } | null = null,
): HarvestUnitOption[] {
  const activeUnits = units.filter(isActiveHarvestUnit);
  activeUnits.sort((a, b) => {
    return HARVEST_MASS_UNIT_ORDER.indexOf(a.code) - HARVEST_MASS_UNIT_ORDER.indexOf(b.code);
  });

  const result: HarvestUnitOption[] = activeUnits.map((u) => ({
    id: u.id,
    code: u.code,
    label: u.name,
    isInactive: false,
  }));

  if (current) {
    const currentCode = current.code;
    if (isHarvestMassUnitCode(currentCode) && !result.some((opt) => opt.id === current.id)) {
      result.push({
        id: current.id,
        code: currentCode,
        label: current.name,
        isInactive: true,
      });
    }
  }

  return result;
}

/**
 * Identifies the default active KG unit from a list of unit options.
 * @param units - Available unit options.
 * @returns {string | null} Unit identifier for active KG, or null if absent.
 */
export function defaultUnitId(units: readonly HarvestUnitOption[]): string | null {
  const kgUnit = units.find((u) => u.code === 'KG' && !u.isInactive);
  return kgUnit ? kgUnit.id : null;
}

/**
 * Initializes form values for creating a new harvest entry.
 * @param today - Current calendar date in Vietnam.
 * @param seasonStartDate - Season start calendar date.
 * @param units - Available unit options.
 * @returns {HarvestRecordFormValue} Initialized form value.
 */
export function createFormValue(
  today: string,
  seasonStartDate: string,
  units: readonly HarvestUnitOption[],
): HarvestRecordFormValue {
  return {
    harvestDate: compareCalendarDates(today, seasonStartDate) >= 0 ? today : null,
    measurementUnitId: defaultUnitId(units),
    enteredQuantity: null,
    estimatedDiscardedQuantityKg: null,
    correctionReason: '',
  };
}

/**
 * Populates form values from an existing harvest record for correction.
 * @param record - Existing harvest record DTO.
 * @returns {HarvestRecordFormValue} Form values reflecting the record state.
 */
export function correctionFormValue(record: HarvestRecordDto): HarvestRecordFormValue {
  return {
    harvestDate: record.harvestDate,
    measurementUnitId: record.measurementUnitId,
    enteredQuantity: record.enteredQuantity,
    estimatedDiscardedQuantityKg: record.estimatedDiscardedQuantityKg,
    correctionReason: '',
  };
}

/**
 * Computes what is left of the harvest after the discarded quantity.
 * @param value - Form input values.
 * @param units - Available unit options.
 * @returns {HarvestBalance} Total, discarded, remaining mass in kg and exceedance flag.
 */
export function computeBalance(
  value: HarvestRecordFormValue,
  units: readonly HarvestUnitOption[],
): HarvestBalance {
  const unit = units.find((u) => u.id === value.measurementUnitId);
  const code = unit?.code;
  const totalKg = code && value.enteredQuantity !== null ? toKg(value.enteredQuantity, code) : null;

  const discardedKg = value.estimatedDiscardedQuantityKg ?? 0;
  const remainingKg =
    totalKg === null ? null : (toScaled(totalKg) - toScaled(discardedKg)) / HARVEST_QUANTITY_SCALE;
  const exceeds = totalKg !== null && toScaled(discardedKg) > toScaled(totalKg);

  return {
    totalKg,
    discardedKg,
    remainingKg,
    exceeds,
  };
}

/**
 * Validates harvest record form controls against client business rules.
 * @param value - Current form input values.
 * @param ctx - Validation context providing rules and catalog collections.
 * @returns {HarvestRecordFormErrors} Structured field errors and balance calculation.
 */
export function validateHarvestRecordForm(
  value: HarvestRecordFormValue,
  ctx: HarvestValidationContext,
): HarvestRecordFormErrors {
  const fieldErrors: Partial<Record<HarvestRecordField, string>> = {};

  if (ctx.mode === 'create') {
    if (value.harvestDate === null) {
      fieldErrors.harvestDate = HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDate.Required'];
    } else if (compareCalendarDates(value.harvestDate, ctx.today) > 0) {
      fieldErrors.harvestDate = HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDate.InFuture'];
    } else if (compareCalendarDates(value.harvestDate, ctx.seasonStartDate) < 0) {
      fieldErrors.harvestDate =
        HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDateBeforeSeasonStart'];
    }
  }

  if (
    value.measurementUnitId === null ||
    !ctx.units.some((u) => u.id === value.measurementUnitId)
  ) {
    fieldErrors.measurementUnitId =
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.MeasurementUnitId.Required'];
  }

  if (value.enteredQuantity === null) {
    fieldErrors.enteredQuantity =
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantity.Required'];
  } else if (value.enteredQuantity <= 0) {
    fieldErrors.enteredQuantity =
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityMustBePositive'];
  }

  if (value.estimatedDiscardedQuantityKg !== null && value.estimatedDiscardedQuantityKg < 0) {
    fieldErrors.estimatedDiscardedQuantityKg =
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.DiscardedQuantityMustBeNonNegative'];
  }

  if (ctx.mode === 'correct') {
    const trimmedReason = value.correctionReason.trim();
    if (trimmedReason === '') {
      fieldErrors.correctionReason = ctx.seasonClosed
        ? HARVEST_RECORD_MSG64
        : HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.Required'];
    } else if (trimmedReason.length > HARVEST_CORRECTION_REASON_MAX_LENGTH) {
      fieldErrors.correctionReason =
        HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.TooLong'];
    }
  }

  const balance = computeBalance(value, ctx.units);

  return {
    fieldErrors,
    balance,
  };
}

/**
 * Checks whether client validation errors or quantity exceedance are present.
 * @param errors - Validation outcome structure.
 * @returns {boolean} True if any field error exists or total is exceeded.
 */
export function hasHarvestFormErrors(errors: HarvestRecordFormErrors): boolean {
  return Object.keys(errors.fieldErrors).length > 0 || errors.balance.exceeds;
}

/**
 * Detects whether any editable field has changed during correction.
 * @param value - Current form input values.
 * @param record - Original harvest record DTO being corrected.
 * @returns {boolean} True if unit, quantity or discarded quantity changed.
 */
export function isCorrectionChanged(
  value: HarvestRecordFormValue,
  record: HarvestRecordDto,
): boolean {
  if (value.measurementUnitId !== record.measurementUnitId) {
    return true;
  }
  if (
    value.enteredQuantity === null ||
    toScaled(value.enteredQuantity) !== toScaled(record.enteredQuantity)
  ) {
    return true;
  }
  if (value.estimatedDiscardedQuantityKg === null) {
    if (record.estimatedDiscardedQuantityKg !== null) {
      return true;
    }
  } else {
    if (
      record.estimatedDiscardedQuantityKg === null ||
      toScaled(value.estimatedDiscardedQuantityKg) !== toScaled(record.estimatedDiscardedQuantityKg)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Constructs a create request DTO with exactly four expected properties.
 * @param value - Form input values.
 * @returns {RecordHarvestRequest} Request payload for record creation.
 */
export function toRecordHarvestRequest(value: HarvestRecordFormValue): RecordHarvestRequest {
  return {
    enteredQuantity: value.enteredQuantity,
    estimatedDiscardedQuantityKg: value.estimatedDiscardedQuantityKg,
    harvestDate: value.harvestDate,
    measurementUnitId: value.measurementUnitId,
  };
}

/**
 * Constructs a correction request DTO with exactly five expected properties.
 * @param value - Form input values.
 * @param rowVersion - Existing record concurrency version.
 * @returns {CorrectHarvestRecordRequest} Request payload for record correction.
 */
export function toCorrectHarvestRecordRequest(
  value: HarvestRecordFormValue,
  rowVersion: string,
): CorrectHarvestRecordRequest {
  return {
    correctionReason: value.correctionReason.trim(),
    enteredQuantity: value.enteredQuantity,
    estimatedDiscardedQuantityKg: value.estimatedDiscardedQuantityKg,
    measurementUnitId: value.measurementUnitId,
    rowVersion,
  };
}
