import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { VarietyResponse as VarietyDto } from '@api/models/variety-response';
import { HarvestGradeFormValue, VarietyOption } from '../models/harvest-grade.model';
import { HARVEST_GRADE_ERROR_MESSAGES } from './harvest-grade-error.util';
import {
  canCreateGrade,
  filterGradesByStatus,
  harvestGradeActions,
  isGradeFormChanged,
  nextGradeOrder,
  toCreateHarvestGradeRequest,
  toUpdateHarvestGradeRequest,
  toVarietyOptions,
  validateHarvestGradeForm,
} from './harvest-grade.util';

/**
 * Builds a valid default harvest grade DTO for testing.
 * @param overrides - Partial fields to override.
 * @returns {HarvestGradeDto} Complete DTO test object.
 */
function makeGrade(overrides: Partial<HarvestGradeDto> = {}): HarvestGradeDto {
  return {
    id: 'g1',
    varietyId: 'v1',
    gradeName: 'Loại 1',
    gradeOrder: 1,
    description: null,
    status: 'Active',
    isUsed: false,
    rowVersion: 'AAAAAAAAB9E=',
    ...overrides,
  };
}

/**
 * Builds a valid default harvest grade form value for testing.
 * @param overrides - Partial fields to override.
 * @returns {HarvestGradeFormValue} Form test value.
 */
function makeForm(overrides: Partial<HarvestGradeFormValue> = {}): HarvestGradeFormValue {
  return {
    gradeName: 'Loại 2',
    gradeOrder: 2,
    description: '',
    ...overrides,
  };
}

/**
 * Builds a valid variety DTO for testing.
 * @param overrides - Partial fields to override.
 * @returns {VarietyDto} Variety test object.
 */
function makeVariety(overrides: Partial<VarietyDto> = {}): VarietyDto {
  return {
    id: 'v1',
    name: 'Sầu riêng Ri6',
    fruitTypeId: 'ft1',
    fruitTypeName: 'Sầu riêng',
    description: null,
    status: 'Active',
    rowVersion: 'AAAAAAAAB9E=',
    ...overrides,
  };
}

/**
 * Builds a variety option for testing.
 * @param overrides - Partial fields to override.
 * @returns {VarietyOption} Variety option test object.
 */
function makeVarietyOption(overrides: Partial<VarietyOption> = {}): VarietyOption {
  return {
    id: 'v1',
    label: 'Sầu riêng Ri6 · Sầu riêng',
    name: 'Sầu riêng Ri6',
    isInactive: false,
    ...overrides,
  };
}

describe('harvest-grade.util', () => {
  it('validateHarvestGradeForm returns no errors for a valid form', () => {
    const form = makeForm({ gradeName: 'Loại 2', gradeOrder: 2, description: 'Mô tả hợp lệ' });
    const errors = validateHarvestGradeForm(form, [], null);

    expect(errors).toEqual({});
  });

  it('validateHarvestGradeForm requires a grade name after trimming', () => {
    const emptyErrors = validateHarvestGradeForm(makeForm({ gradeName: '' }), [], null);
    expect(emptyErrors.gradeName).toBe(
      HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.Required'],
    );

    const whitespaceErrors = validateHarvestGradeForm(makeForm({ gradeName: '   ' }), [], null);
    expect(whitespaceErrors.gradeName).toBe(
      HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.Required'],
    );
  });

  it('validateHarvestGradeForm accepts 50 characters and rejects 51 after trimming', () => {
    const valid50 = '  ' + 'a'.repeat(50) + '  ';
    const validErrors = validateHarvestGradeForm(makeForm({ gradeName: valid50 }), [], null);
    expect(validErrors.gradeName).toBeUndefined();

    const invalid51 = 'a'.repeat(51);
    const invalidErrors = validateHarvestGradeForm(makeForm({ gradeName: invalid51 }), [], null);
    expect(invalidErrors.gradeName).toBe(
      HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeName.TooLong'],
    );
  });

  it('validateHarvestGradeForm rejects a duplicate name ignoring case and surrounding spaces', () => {
    const existing = makeGrade({ gradeName: 'Loại 1' });
    const errors = validateHarvestGradeForm(makeForm({ gradeName: '  loại 1 ' }), [existing], null);

    expect(errors.gradeName).toBe(HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.DuplicateName']);
  });

  it('validateHarvestGradeForm rejects a name used by a retired grade', () => {
    const retiredGrade = makeGrade({ gradeName: 'Loại Cũ', status: 'Retired' });
    const errors = validateHarvestGradeForm(
      makeForm({ gradeName: 'Loại Cũ' }),
      [retiredGrade],
      null,
    );

    expect(errors.gradeName).toBe(HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.DuplicateName']);
  });

  it('validateHarvestGradeForm allows keeping the same name when editing that grade', () => {
    const existing = makeGrade({ id: 'g1', gradeName: 'Loại 1' });
    const errors = validateHarvestGradeForm(
      makeForm({ gradeName: '  Loại 1  ' }),
      [existing],
      'g1',
    );

    expect(errors.gradeName).toBeUndefined();
  });

  it('validateHarvestGradeForm checks the grade order range and integer', () => {
    const nullErrors = validateHarvestGradeForm(makeForm({ gradeOrder: null }), [], null);
    expect(nullErrors.gradeOrder).toBe(
      HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeOrder.Required'],
    );

    const outOfRangeValues = [0, 1001, 1.5];
    for (const val of outOfRangeValues) {
      const errors = validateHarvestGradeForm(makeForm({ gradeOrder: val }), [], null);
      expect(errors.gradeOrder).toBe(
        HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.GradeOrder.OutOfRange'],
      );
    }

    const validValues = [1, 1000];
    for (const val of validValues) {
      const errors = validateHarvestGradeForm(makeForm({ gradeOrder: val }), [], null);
      expect(errors.gradeOrder).toBeUndefined();
    }
  });

  it('validateHarvestGradeForm accepts a 500-character description and rejects 501 after trimming', () => {
    const valid500 = '  ' + 'x'.repeat(500) + '  ';
    const validErrors = validateHarvestGradeForm(makeForm({ description: valid500 }), [], null);
    expect(validErrors.description).toBeUndefined();

    const invalid501 = 'x'.repeat(501);
    const invalidErrors = validateHarvestGradeForm(makeForm({ description: invalid501 }), [], null);
    expect(invalidErrors.description).toBe(
      HARVEST_GRADE_ERROR_MESSAGES['HarvestGrade.Description.TooLong'],
    );
  });

  it('toCreateHarvestGradeRequest sends exactly three keys with trimmed name and null blank description', () => {
    const form = makeForm({
      gradeName: '  Loại A  ',
      gradeOrder: 3,
      description: '   ',
    });

    const req = toCreateHarvestGradeRequest(form);

    expect(Object.keys(req).sort()).toEqual(['description', 'gradeName', 'gradeOrder']);
    expect(req).toEqual({
      description: null,
      gradeName: 'Loại A',
      gradeOrder: 3,
    });
  });

  it('toCreateHarvestGradeRequest keeps the grade order and trims the description', () => {
    const form = makeForm({
      gradeName: 'Loại B',
      gradeOrder: 5,
      description: '  Mô tả chi tiết  ',
    });

    const req = toCreateHarvestGradeRequest(form);

    expect(req.gradeOrder).toBe(5);
    expect(req.description).toBe('Mô tả chi tiết');
  });

  it('toUpdateHarvestGradeRequest adds the row version unchanged', () => {
    const form = makeForm({
      gradeName: 'Loại B',
      gradeOrder: 5,
      description: 'Mô tả',
    });

    const req = toUpdateHarvestGradeRequest(form, 'AAAAAAAAB9E=');

    expect(Object.keys(req).sort()).toEqual([
      'description',
      'gradeName',
      'gradeOrder',
      'rowVersion',
    ]);
    expect(req).toEqual({
      description: 'Mô tả',
      gradeName: 'Loại B',
      gradeOrder: 5,
      rowVersion: 'AAAAAAAAB9E=',
    });
  });

  it('nextGradeOrder returns 1 without grades, max plus one, and caps at 1000', () => {
    expect(nextGradeOrder([])).toBe(1);

    const grades = [makeGrade({ gradeOrder: 2 }), makeGrade({ gradeOrder: 7 })];
    expect(nextGradeOrder(grades)).toBe(8);

    const maxGrades = [makeGrade({ gradeOrder: 1000 })];
    expect(nextGradeOrder(maxGrades)).toBe(1000);
  });

  it('filterGradesByStatus keeps order for All, Active and Retired', () => {
    const g1 = makeGrade({ id: '1', status: 'Active' });
    const g2 = makeGrade({ id: '2', status: 'Retired' });
    const g3 = makeGrade({ id: '3', status: 'Active' });
    const list = [g1, g2, g3];

    expect(filterGradesByStatus(list, 'All')).toEqual([g1, g2, g3]);
    expect(filterGradesByStatus(list, 'Active')).toEqual([g1, g3]);
    expect(filterGradesByStatus(list, 'Retired')).toEqual([g2]);
  });

  it('harvestGradeActions follows the used and status matrix', () => {
    const activeUnused = harvestGradeActions(makeGrade({ isUsed: false, status: 'Active' }));
    expect(activeUnused).toEqual({ canEdit: true, canRetire: true, canDelete: true });

    const activeUsed = harvestGradeActions(makeGrade({ isUsed: true, status: 'Active' }));
    expect(activeUsed).toEqual({ canEdit: true, canRetire: true, canDelete: false });

    const retiredUnused = harvestGradeActions(makeGrade({ isUsed: false, status: 'Retired' }));
    expect(retiredUnused).toEqual({ canEdit: true, canRetire: false, canDelete: true });

    const retiredUsed = harvestGradeActions(makeGrade({ isUsed: true, status: 'Retired' }));
    expect(retiredUsed).toEqual({ canEdit: true, canRetire: false, canDelete: false });
  });

  it('canCreateGrade requires an active variety and fewer than 50 grades', () => {
    const activeVariety = makeVarietyOption({ isInactive: false });
    const inactiveVariety = makeVarietyOption({ isInactive: true });

    expect(canCreateGrade([], null)).toBe(false);
    expect(canCreateGrade([], inactiveVariety)).toBe(false);

    const grades49 = Array.from({ length: 49 }, (_, i) => makeGrade({ id: `g-${i}` }));
    expect(canCreateGrade(grades49, activeVariety)).toBe(true);

    const grades50 = Array.from({ length: 50 }, (_, i) => makeGrade({ id: `g-${i}` }));
    expect(canCreateGrade(grades50, activeVariety)).toBe(false);
  });

  it('isGradeFormChanged detects changes after normalization', () => {
    const existing = makeGrade({
      gradeName: 'Loại 1',
      gradeOrder: 1,
      description: null,
    });

    const unchangedForm = makeForm({
      gradeName: '  Loại 1  ',
      gradeOrder: 1,
      description: '   ',
    });
    expect(isGradeFormChanged(unchangedForm, existing)).toBe(false);

    const changedNameForm = makeForm({
      gradeName: 'Loại 2',
      gradeOrder: 1,
      description: '',
    });
    expect(isGradeFormChanged(changedNameForm, existing)).toBe(true);

    const changedOrderForm = makeForm({
      gradeName: 'Loại 1',
      gradeOrder: 2,
      description: '',
    });
    expect(isGradeFormChanged(changedOrderForm, existing)).toBe(true);

    const changedDescForm = makeForm({
      gradeName: 'Loại 1',
      gradeOrder: 1,
      description: 'Ghi chú mới',
    });
    expect(isGradeFormChanged(changedDescForm, existing)).toBe(true);
  });

  it('toVarietyOptions builds the label and flags inactive varieties', () => {
    const varieties = [
      makeVariety({ id: 'v1', name: 'Ri6', fruitTypeName: 'Sầu riêng', status: 'Active' }),
      makeVariety({ id: 'v2', name: 'Monthong', fruitTypeName: 'Sầu riêng', status: 'Inactive' }),
    ];

    const options = toVarietyOptions(varieties);

    expect(options).toEqual([
      {
        id: 'v1',
        label: 'Ri6 · Sầu riêng',
        name: 'Ri6',
        isInactive: false,
      },
      {
        id: 'v2',
        label: 'Monthong · Sầu riêng',
        name: 'Monthong',
        isInactive: true,
      },
    ]);
  });
});
