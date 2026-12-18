import { CreateHarvestGradeRequest } from '@api/models/create-harvest-grade-request';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { UpdateHarvestGradeRequest } from '@api/models/update-harvest-grade-request';
import { VarietyResponse as VarietyDto } from '@api/models/variety-response';
import {
  HARVEST_GRADE_DESCRIPTION_MAX_LENGTH,
  HARVEST_GRADE_LIMIT,
  HARVEST_GRADE_NAME_MAX_LENGTH,
  HARVEST_GRADE_ORDER_MAX,
  HARVEST_GRADE_ORDER_MIN,
} from '../constants/harvest-grade.constants';
import {
  HarvestGradeActions,
  HarvestGradeField,
  HarvestGradeFormValue,
  HarvestGradeStatusFilter,
  VarietyOption,
} from '../models/harvest-grade.model';
import { HARVEST_GRADE_ERROR_MESSAGES } from './harvest-grade-error.util';
import { normalizeOptionalText } from '@core/labor-costs/utils/labor-cost.util';

/**
 * Trims surrounding whitespace from a harvest grade name.
 * @param value - Raw grade name input.
 * @returns {string} Trimmed grade name.
 */
export function normalizeGradeName(value: string): string {
  return value.trim();
}

/**
 * Compares two grade names case-insensitively using Vietnamese locale after trimming.
 * @param a - First grade name.
 * @param b - Second grade name.
 * @returns {boolean} True if both names match after normalization and lowercase comparison.
 */
export function isSameGradeName(a: string, b: string): boolean {
  return (
    normalizeGradeName(a).toLocaleLowerCase('vi') === normalizeGradeName(b).toLocaleLowerCase('vi')
  );
}

/**
 * Validates harvest grade form inputs against business constraints and duplicate checks.
 * @param value - Form input values.
 * @param grades - Existing grades for the variety, including retired grades.
 * @param editingId - Identifier of the grade being edited, or null when creating.
 * @returns {Partial<Record<HarvestGradeField, string>>} Mapping of invalid field names to error messages.
 */
export function validateHarvestGradeForm(
  value: HarvestGradeFormValue,
  grades: readonly HarvestGradeDto[],
  editingId: string | null,
): Partial<Record<HarvestGradeField, string>> {
  const errors: Partial<Record<HarvestGradeField, string>> = {};

  const trimmedName = normalizeGradeName(value.gradeName);
  if (trimmedName === '') {
    errors.gradeName = HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.Required'];
  } else if (trimmedName.length > HARVEST_GRADE_NAME_MAX_LENGTH) {
    errors.gradeName = HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.TooLong'];
  } else if (
    grades.some((g) => g.id !== editingId && isSameGradeName(g.gradeName, value.gradeName))
  ) {
    errors.gradeName = HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.DuplicateName'];
  }

  if (value.gradeOrder === null) {
    errors.gradeOrder = HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeOrder.Required'];
  } else if (
    !Number.isInteger(value.gradeOrder) ||
    value.gradeOrder < HARVEST_GRADE_ORDER_MIN ||
    value.gradeOrder > HARVEST_GRADE_ORDER_MAX
  ) {
    errors.gradeOrder = HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeOrder.OutOfRange'];
  }

  if (value.description.trim().length > HARVEST_GRADE_DESCRIPTION_MAX_LENGTH) {
    errors.description = HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.Description.TooLong'];
  }

  return errors;
}

/**
 * Transforms form values into a create request DTO with exactly three expected properties.
 * @param value - Validated form input values.
 * @returns {CreateHarvestGradeRequest} Create request payload.
 */
export function toCreateHarvestGradeRequest(
  value: HarvestGradeFormValue,
): CreateHarvestGradeRequest {
  return {
    description: normalizeOptionalText(value.description),
    gradeName: normalizeGradeName(value.gradeName),
    gradeOrder: value.gradeOrder,
  };
}

/**
 * Transforms form values and a concurrency row version into an update request payload.
 * @param value - Validated form input values.
 * @param rowVersion - Existing record row version.
 * @returns {UpdateHarvestGradeRequest} Update request payload.
 */
export function toUpdateHarvestGradeRequest(
  value: HarvestGradeFormValue,
  rowVersion: string,
): UpdateHarvestGradeRequest {
  return {
    description: normalizeOptionalText(value.description),
    gradeName: normalizeGradeName(value.gradeName),
    gradeOrder: value.gradeOrder,
    rowVersion,
  };
}

/**
 * Determines the next recommended grade order value, capped at HARVEST_GRADE_ORDER_MAX.
 * @param grades - List of existing grades for the variety.
 * @returns {number} Default order starting from 1 or max order plus one.
 */
export function nextGradeOrder(grades: readonly HarvestGradeDto[]): number {
  if (grades.length === 0) {
    return HARVEST_GRADE_ORDER_MIN;
  }
  const maxOrder = Math.max(...grades.map((g) => g.gradeOrder));
  return Math.min(maxOrder + 1, HARVEST_GRADE_ORDER_MAX);
}

/**
 * Filters the harvest grade list by status while maintaining original list ordering.
 * @param grades - Full list of grades.
 * @param filter - Selected status filter ('All', 'Active', 'Retired').
 * @returns {HarvestGradeDto[]} Filtered copy of the grades array.
 */
export function filterGradesByStatus(
  grades: readonly HarvestGradeDto[],
  filter: HarvestGradeStatusFilter,
): HarvestGradeDto[] {
  if (filter === 'All') {
    return [...grades];
  }
  return grades.filter((g) => g.status === filter);
}

/**
 * Evaluates allowable actions for a grade according to usage and status rules.
 * @param grade - Harvest grade DTO.
 * @returns {HarvestGradeActions} Action capability flags.
 */
export function harvestGradeActions(grade: HarvestGradeDto): HarvestGradeActions {
  return {
    canEdit: true,
    canRetire: grade.status === 'Active',
    canDelete: !grade.isUsed,
  };
}

/**
 * Determines whether new harvest grades can be added for the selected variety.
 * @param grades - Current grades of the variety.
 * @param variety - Currently selected variety option, if any.
 * @returns {boolean} True if variety is active and total grades are below the limit.
 */
export function canCreateGrade(
  grades: readonly HarvestGradeDto[],
  variety: VarietyOption | null,
): boolean {
  return variety !== null && !variety.isInactive && grades.length < HARVEST_GRADE_LIMIT;
}

/**
 * Checks whether form inputs differ from existing grade values after normalization.
 * @param value - Current form input values.
 * @param grade - Existing grade DTO being edited.
 * @returns {boolean} True if any normalized field value has changed.
 */
export function isGradeFormChanged(value: HarvestGradeFormValue, grade: HarvestGradeDto): boolean {
  return (
    normalizeGradeName(value.gradeName) !== grade.gradeName ||
    value.gradeOrder !== grade.gradeOrder ||
    normalizeOptionalText(value.description) !== grade.description
  );
}

/**
 * Maps variety DTOs into dropdown selection options.
 * @param items - Varieties fetched from the backend.
 * @returns {VarietyOption[]} Dropdown options preserving backend order.
 */
export function toVarietyOptions(items: readonly VarietyDto[]): VarietyOption[] {
  return items.map((item) => ({
    id: item.id,
    label: `${item.name} · ${item.fruitTypeName}`,
    name: item.name,
    isInactive: item.status === 'Inactive',
  }));
}
