import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import {
  HarvestRecordFormValue,
  HarvestUnitOption,
  HarvestValidationContext,
} from '../models/harvest-record.model';
import { HARVEST_RECORD_ERROR_MESSAGES, HARVEST_RECORD_MSG64 } from './harvest-record-error.util';
import {
  computeBalance,
  correctionFormValue,
  createFormValue,
  defaultUnitId,
  formatCalendarDate,
  formatQuantity,
  hasHarvestFormErrors,
  isCorrectionChanged,
  isHarvestMassUnitCode,
  isHarvestSeasonStatus,
  toCorrectHarvestRecordRequest,
  toCropSeasonOptions,
  toHarvestUnitOptions,
  toKg,
  toRecordHarvestRequest,
  toScaled,
  toSeasonDetail,
  validateHarvestRecordForm,
  vietnamToday,
} from './harvest-record.util';

/**
 * Builds a complete mock harvest record DTO for testing.
 * @param overrides - Partial overrides to apply.
 * @returns {HarvestRecordDto} Fully populated record DTO.
 */
function makeRecord(overrides: Partial<HarvestRecordDto> = {}): HarvestRecordDto {
  return {
    id: 'r1',
    cropSeasonId: 's1',
    zoneId: 'z1',
    harvestDate: '2026-06-12',
    measurementUnitId: 'u-kg',
    measurementUnitCode: 'KG',
    measurementUnitName: 'Kilogram',
    enteredQuantity: 980,
    totalHarvestedQuantityKg: 980,
    estimatedDiscardedQuantityKg: null,
    correctionReason: null,
    isCorrected: false,
    rowVersion: 'AAAAAAAAB9E=',
    ...overrides,
  };
}

/**
 * Builds a mock unit DTO for testing.
 * @param overrides - Partial overrides to apply.
 * @returns {UnitDto} Fully populated unit DTO.
 */
function makeUnit(overrides: Partial<UnitDto> = {}): UnitDto {
  return {
    id: 'u-kg',
    code: 'KG',
    name: 'Kilogram',
    description: null,
    status: 'Active',
    rowVersion: 'AAAAAAAAB9E=',
    ...overrides,
  };
}

const UNITS: readonly HarvestUnitOption[] = [
  { id: 'u-kg', code: 'KG', label: 'Kilogram', isInactive: false },
  { id: 'u-ta', code: 'TA', label: 'Tạ', isInactive: false },
  { id: 'u-tan', code: 'TAN', label: 'Tấn', isInactive: false },
];

/**
 * Builds a mock harvest record form value for testing.
 * @param overrides - Partial overrides to apply.
 * @returns {HarvestRecordFormValue} Initialized form values.
 */
function makeForm(overrides: Partial<HarvestRecordFormValue> = {}): HarvestRecordFormValue {
  return {
    harvestDate: '2026-06-20',
    measurementUnitId: 'u-ta',
    enteredQuantity: 12.5,
    estimatedDiscardedQuantityKg: null,
    correctionReason: '',
    ...overrides,
  };
}

/**
 * Builds a mock harvest validation context for testing.
 * @param overrides - Partial overrides to apply.
 * @returns {HarvestValidationContext} Validation context.
 */
function makeCtx(overrides: Partial<HarvestValidationContext> = {}): HarvestValidationContext {
  return {
    mode: 'create',
    today: '2026-06-20',
    seasonStartDate: '2026-03-01',
    seasonClosed: false,
    units: UNITS,
    ...overrides,
  };
}

describe('harvest-record.util', () => {
  it('toKg converts KG, TA and TAN to kilograms', () => {
    expect(isHarvestMassUnitCode('KG')).toBe(true);
    expect(isHarvestMassUnitCode('TA')).toBe(true);
    expect(isHarvestMassUnitCode('TAN')).toBe(true);
    expect(isHarvestMassUnitCode('BOX')).toBe(false);
    expect(toScaled(1.2345)).toBe(12345);
    expect(toKg(12.5, 'TA')).toBe(1250);
    expect(toKg(1.2, 'TAN')).toBe(1200);
    expect(toKg(0.0001, 'KG')).toBe(0.0001);
  });

  it('vietnamToday uses the Vietnam calendar day', () => {
    expect(vietnamToday(new Date('2026-06-19T17:30:00Z'))).toBe('2026-06-20');
    expect(vietnamToday(new Date('2026-06-19T16:59:00Z'))).toBe('2026-06-19');
  });

  it('formatQuantity formats Vietnamese and English numbers with up to 4 decimals', () => {
    expect(formatQuantity(1250.5, 'vi')).toBe('1.250,5');
    expect(formatQuantity(1250.5, 'en')).toBe('1,250.5');
    expect(formatQuantity(0.12345, 'en')).toBe('0.1235');
  });

  it('formatCalendarDate turns yyyy-MM-dd into dd/MM/yyyy', () => {
    expect(formatCalendarDate('2026-06-20')).toBe('20/06/2026');
    expect(formatCalendarDate('invalid-date')).toBe('invalid-date');
  });

  it('toCropSeasonOptions builds labels and skips items without id, start date or a known status', () => {
    expect(isHarvestSeasonStatus('Active')).toBe(true);
    expect(isHarvestSeasonStatus('Closed')).toBe(true);
    expect(isHarvestSeasonStatus('Unknown')).toBe(false);
    expect(isHarvestSeasonStatus(null)).toBe(false);

    const items = [
      {
        id: 's1',
        seasonName: 'Vụ 1',
        zoneName: 'Khu A',
        varietyName: 'Sầu riêng Ri6',
        status: 'Active',
        startDate: '2026-01-01',
      },
      {
        id: 's2',
        seasonName: 'Vụ 2',
        status: 'Closed',
        startDate: '2025-01-01',
      },
      {
        id: 's3',
        status: 'Active',
        startDate: undefined,
      },
      {
        id: undefined,
        status: 'Active',
        startDate: '2026-01-01',
      },
      {
        id: 's4',
        status: 'UnknownStatus',
        startDate: '2026-01-01',
      },
    ];

    const options = toCropSeasonOptions(items);
    expect(options).toEqual([
      {
        id: 's1',
        label: 'Vụ 1 · Khu A · Sầu riêng Ri6',
        seasonName: 'Vụ 1',
        status: 'Active',
        startDate: '2026-01-01',
      },
      {
        id: 's2',
        label: 'Vụ 2',
        seasonName: 'Vụ 2',
        status: 'Closed',
        startDate: '2025-01-01',
      },
    ]);
  });

  it('toSeasonDetail returns null when the variety id is missing', () => {
    expect(
      toSeasonDetail({
        id: 's1',
        varietyId: undefined,
        startDate: '2026-01-01',
        status: 'Active',
      }),
    ).toBeNull();

    expect(
      toSeasonDetail({
        id: 's1',
        varietyId: 'v1',
        startDate: '2026-01-01',
        status: 'Active',
      }),
    ).toEqual({
      id: 's1',
      varietyId: 'v1',
      startDate: '2026-01-01',
      status: 'Active',
    });
  });

  it('toHarvestUnitOptions keeps active KG, TA and TAN in order', () => {
    const rawUnits = [
      makeUnit({ id: 'u-box', code: 'BOX', name: 'Thùng', status: 'Active' }),
      makeUnit({ id: 'u-tan', code: 'TAN', name: 'Tấn', status: 'Active' }),
      makeUnit({ id: 'u-ta', code: 'TA', name: 'Tạ', status: 'Inactive' }),
      makeUnit({ id: 'u-kg', code: 'KG', name: 'Kilogram', status: 'Active' }),
    ];

    const options = toHarvestUnitOptions(rawUnits);
    expect(options).toEqual([
      { id: 'u-kg', code: 'KG', label: 'Kilogram', isInactive: false },
      { id: 'u-tan', code: 'TAN', label: 'Tấn', isInactive: false },
    ]);
  });

  it('toHarvestUnitOptions appends the current inactive unit for corrections', () => {
    const rawUnits = [makeUnit({ id: 'u-kg', code: 'KG', name: 'Kilogram', status: 'Active' })];

    const withCurrent = toHarvestUnitOptions(rawUnits, {
      id: 'u-ta',
      code: 'TA',
      name: 'Tạ',
    });
    expect(withCurrent).toEqual([
      { id: 'u-kg', code: 'KG', label: 'Kilogram', isInactive: false },
      { id: 'u-ta', code: 'TA', label: 'Tạ', isInactive: true },
    ]);

    const alreadyPresent = toHarvestUnitOptions(rawUnits, {
      id: 'u-kg',
      code: 'KG',
      name: 'Kilogram',
    });
    expect(alreadyPresent).toEqual([
      { id: 'u-kg', code: 'KG', label: 'Kilogram', isInactive: false },
    ]);
  });

  it('createFormValue defaults to today and KG, or no date when today is before the season start', () => {
    expect(defaultUnitId(UNITS)).toBe('u-kg');
    expect(defaultUnitId([])).toBeNull();

    const normal = createFormValue('2026-06-20', '2026-03-01', UNITS);
    expect(normal).toEqual({
      harvestDate: '2026-06-20',
      measurementUnitId: 'u-kg',
      enteredQuantity: null,
      estimatedDiscardedQuantityKg: null,
      correctionReason: '',
    });

    const beforeStart = createFormValue('2026-02-15', '2026-03-01', UNITS);
    expect(beforeStart.harvestDate).toBeNull();
  });

  it('correctionFormValue copies the record figures', () => {
    const record = makeRecord();
    const form = correctionFormValue(record);

    expect(form).toEqual({
      harvestDate: '2026-06-12',
      measurementUnitId: 'u-kg',
      enteredQuantity: 980,
      estimatedDiscardedQuantityKg: null,
      correctionReason: '',
    });
  });

  it('computeBalance reports remaining and exceeding quantities in kg', () => {
    const validForm = makeForm({
      measurementUnitId: 'u-ta',
      enteredQuantity: 12.5,
      estimatedDiscardedQuantityKg: 60,
    });
    const balance = computeBalance(validForm, UNITS);
    expect(balance).toEqual({
      totalKg: 1250,
      discardedKg: 60,
      remainingKg: 1190,
      exceeds: false,
    });

    const exceedForm = makeForm({
      measurementUnitId: 'u-ta',
      enteredQuantity: 12.5,
      estimatedDiscardedQuantityKg: 1250.0001,
    });
    const exceedBalance = computeBalance(exceedForm, UNITS);
    expect(exceedBalance.exceeds).toBe(true);

    const noUnitForm = makeForm({
      measurementUnitId: null,
      enteredQuantity: 12.5,
    });
    const noUnitBalance = computeBalance(noUnitForm, UNITS);
    expect(noUnitBalance.totalKg).toBeNull();
    expect(noUnitBalance.exceeds).toBe(false);
  });

  it('validateHarvestRecordForm returns no errors for a valid create form', () => {
    const form = makeForm({
      harvestDate: '2026-06-20',
      measurementUnitId: 'u-ta',
      enteredQuantity: 12.5,
      estimatedDiscardedQuantityKg: 50,
    });
    const errors = validateHarvestRecordForm(form, makeCtx());
    expect(hasHarvestFormErrors(errors)).toBe(false);
    expect(errors.fieldErrors).toEqual({});
  });

  it('validateHarvestRecordForm checks the harvest date only in create mode', () => {
    const ctx = makeCtx({ mode: 'create', today: '2026-06-20', seasonStartDate: '2026-03-01' });

    const nullErrors = validateHarvestRecordForm(makeForm({ harvestDate: null }), ctx);
    expect(nullErrors.fieldErrors.harvestDate).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDate.Required'],
    );

    const futureErrors = validateHarvestRecordForm(makeForm({ harvestDate: '2026-06-21' }), ctx);
    expect(futureErrors.fieldErrors.harvestDate).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDate.InFuture'],
    );

    const beforeStartErrors = validateHarvestRecordForm(
      makeForm({ harvestDate: '2026-02-28' }),
      ctx,
    );
    expect(beforeStartErrors.fieldErrors.harvestDate).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.HarvestDateBeforeSeasonStart'],
    );

    const onStartErrors = validateHarvestRecordForm(makeForm({ harvestDate: '2026-03-01' }), ctx);
    expect(onStartErrors.fieldErrors.harvestDate).toBeUndefined();

    const correctModeErrors = validateHarvestRecordForm(
      makeForm({ harvestDate: null, correctionReason: 'Valid reason' }),
      makeCtx({ mode: 'correct' }),
    );
    expect(correctModeErrors.fieldErrors.harvestDate).toBeUndefined();
  });

  it('validateHarvestRecordForm requires a known unit and a positive total', () => {
    const ctx = makeCtx();

    const nullUnit = validateHarvestRecordForm(makeForm({ measurementUnitId: null }), ctx);
    expect(nullUnit.fieldErrors.measurementUnitId).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.MeasurementUnitId.Required'],
    );

    const unknownUnit = validateHarvestRecordForm(
      makeForm({ measurementUnitId: 'u-unknown' }),
      ctx,
    );
    expect(unknownUnit.fieldErrors.measurementUnitId).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.MeasurementUnitId.Required'],
    );

    const nullTotal = validateHarvestRecordForm(makeForm({ enteredQuantity: null }), ctx);
    expect(nullTotal.fieldErrors.enteredQuantity).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantity.Required'],
    );

    const zeroTotal = validateHarvestRecordForm(makeForm({ enteredQuantity: 0 }), ctx);
    expect(zeroTotal.fieldErrors.enteredQuantity).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityMustBePositive'],
    );

    const negativeTotal = validateHarvestRecordForm(makeForm({ enteredQuantity: -1 }), ctx);
    expect(negativeTotal.fieldErrors.enteredQuantity).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.EnteredQuantityMustBePositive'],
    );
  });

  it('validateHarvestRecordForm accepts zero discarded quantity and rejects negative', () => {
    const ctx = makeCtx();

    const zeroDiscarded = validateHarvestRecordForm(
      makeForm({ estimatedDiscardedQuantityKg: 0 }),
      ctx,
    );
    expect(zeroDiscarded.fieldErrors.estimatedDiscardedQuantityKg).toBeUndefined();

    const negativeDiscarded = validateHarvestRecordForm(
      makeForm({ estimatedDiscardedQuantityKg: -0.1 }),
      ctx,
    );
    expect(negativeDiscarded.fieldErrors.estimatedDiscardedQuantityKg).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.DiscardedQuantityMustBeNonNegative'],
    );
  });

  it('validateHarvestRecordForm requires a correction reason with MSG-64 for closed seasons', () => {
    const activeCtx = makeCtx({ mode: 'correct', seasonClosed: false });
    const emptyActive = validateHarvestRecordForm(makeForm({ correctionReason: '   ' }), activeCtx);
    expect(emptyActive.fieldErrors.correctionReason).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.Required'],
    );

    const closedCtx = makeCtx({ mode: 'correct', seasonClosed: true });
    const emptyClosed = validateHarvestRecordForm(makeForm({ correctionReason: '' }), closedCtx);
    expect(emptyClosed.fieldErrors.correctionReason).toBe(HARVEST_RECORD_MSG64);

    const reason500 = 'x'.repeat(500);
    const valid500 = validateHarvestRecordForm(
      makeForm({ correctionReason: `  ${reason500}  ` }),
      activeCtx,
    );
    expect(valid500.fieldErrors.correctionReason).toBeUndefined();

    const reason501 = 'x'.repeat(501);
    const invalid501 = validateHarvestRecordForm(
      makeForm({ correctionReason: `  ${reason501}  ` }),
      activeCtx,
    );
    expect(invalid501.fieldErrors.correctionReason).toBe(
      HARVEST_RECORD_ERROR_MESSAGES['HarvestRecord.CorrectionReason.TooLong'],
    );
  });

  it('hasHarvestFormErrors is true for field or balance errors', () => {
    const cleanErrors = validateHarvestRecordForm(makeForm(), makeCtx());
    expect(hasHarvestFormErrors(cleanErrors)).toBe(false);

    const withField = validateHarvestRecordForm(makeForm({ enteredQuantity: null }), makeCtx());
    expect(hasHarvestFormErrors(withField)).toBe(true);

    const withExceed = validateHarvestRecordForm(
      makeForm({
        enteredQuantity: 1,
        measurementUnitId: 'u-kg',
        estimatedDiscardedQuantityKg: 2,
      }),
      makeCtx(),
    );
    expect(hasHarvestFormErrors(withExceed)).toBe(true);
  });

  it('isCorrectionChanged detects unit, quantity and discarded changes', () => {
    const record = makeRecord();
    const unchanged = correctionFormValue(record);
    expect(isCorrectionChanged(unchanged, record)).toBe(false);

    const unitChanged = { ...unchanged, measurementUnitId: 'u-ta' };
    expect(isCorrectionChanged(unitChanged, record)).toBe(true);

    const quantityChanged = { ...unchanged, enteredQuantity: 990 };
    expect(isCorrectionChanged(quantityChanged, record)).toBe(true);

    const sameScaledQuantity = { ...unchanged, enteredQuantity: 980.0 };
    expect(isCorrectionChanged(sameScaledQuantity, record)).toBe(false);

    const discardedChanged = { ...unchanged, estimatedDiscardedQuantityKg: 10 };
    expect(isCorrectionChanged(discardedChanged, record)).toBe(true);
  });

  it('toRecordHarvestRequest sends exactly four keys', () => {
    const form = makeForm({
      harvestDate: '2026-06-20',
      measurementUnitId: 'u-ta',
      enteredQuantity: 12.5,
      estimatedDiscardedQuantityKg: null,
    });

    const req = toRecordHarvestRequest(form);
    expect(Object.keys(req).sort()).toEqual([
      'enteredQuantity',
      'estimatedDiscardedQuantityKg',
      'harvestDate',
      'measurementUnitId',
    ]);
  });

  it('toCorrectHarvestRecordRequest sends five keys with a trimmed reason and the row version', () => {
    const form = makeForm({
      measurementUnitId: 'u-kg',
      enteredQuantity: 500,
      estimatedDiscardedQuantityKg: 10,
      correctionReason: '  Nhập nhầm khối lượng  ',
    });

    const req = toCorrectHarvestRecordRequest(form, 'AAAAAAAAB9E=');
    expect(Object.keys(req).sort()).toEqual([
      'correctionReason',
      'enteredQuantity',
      'estimatedDiscardedQuantityKg',
      'measurementUnitId',
      'rowVersion',
    ]);
    expect(req.correctionReason).toBe('Nhập nhầm khối lượng');
    expect(req.rowVersion).toBe('AAAAAAAAB9E=');
  });
});
