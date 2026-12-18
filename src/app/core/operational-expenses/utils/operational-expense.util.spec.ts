import { CareTaskSummaryResponse as CareTaskSummaryDto } from '@api/models/care-task-summary-response';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { OperationalExpenseResponse as OperationalExpenseDto } from '@api/models/operational-expense-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { EXPENSE_AMOUNT_MAX } from '../constants/operational-expense.constants';
import { OperationalExpenseFormValue } from '../models/operational-expense.model';
import {
  buildOperationalExpenseListQuery,
  expenseLinkLabel,
  formatDateOnly,
  isValidExpenseAmount,
  taskWindow,
  toCareTaskOptions,
  toCreateOperationalExpenseRequest,
  toCropSeasonOptions,
  toZoneOptions,
  validateExpenseDateRange,
  validateExpenseForm,
} from './operational-expense.util';

/**
 * Builds a valid default operational expense form value for testing.
 * @param overrides - Partial fields to override.
 * @returns {OperationalExpenseFormValue} Form test value.
 */
function makeForm(
  overrides: Partial<OperationalExpenseFormValue> = {},
): OperationalExpenseFormValue {
  return {
    expenseDate: '2026-11-12',
    amount: 1250000,
    category: 'Transport',
    note: '',
    linkType: 'None',
    targetId: null,
    ...overrides,
  };
}

/**
 * Builds a complete operational expense DTO with all 13 fields for testing.
 * @param overrides - Partial fields to override.
 * @returns {OperationalExpenseDto} Complete DTO test object.
 */
function makeExpense(overrides: Partial<OperationalExpenseDto> = {}): OperationalExpenseDto {
  return {
    id: 'exp-1',
    expenseDate: '2026-11-12',
    amount: 1250000,
    category: 'Transport',
    note: null,
    relatedCareTaskId: null,
    relatedCareTaskType: null,
    relatedCareTaskExecutionDate: null,
    relatedZoneId: null,
    relatedZoneName: null,
    relatedCropSeasonId: null,
    relatedCropSeasonName: null,
    rowVersion: 'AAAAAAAAB9E=',
    ...overrides,
  };
}

/**
 * Builds a valid care task summary DTO for testing.
 * @param overrides - Partial fields to override.
 * @returns {CareTaskSummaryDto} Complete care task test object.
 */
function makeTask(overrides: Partial<CareTaskSummaryDto> = {}): CareTaskSummaryDto {
  return {
    id: 'task-1',
    executionDate: '2026-11-12',
    executionMethod: 'Personal',
    isOverdue: false,
    plannedResourceCount: 0,
    rowVersion: 'AAAAAAAAB9E=',
    status: 'Scheduled',
    targetDescription: 'Row 1 · Zone A',
    targetScope: 'Row',
    taskType: 'RoutineCare',
    ...overrides,
  };
}

describe('operational-expense.util', () => {
  it('buildOperationalExpenseListQuery omits null filters and converts the page index', () => {
    const query = buildOperationalExpenseListQuery(
      'orchard-1',
      { category: null, fromDate: null, toDate: null },
      0,
      12,
    );

    expect(query).toEqual({
      orchardId: 'orchard-1',
      pageNumber: 1,
      pageSize: 12,
    });
    expect('category' in query).toBe(false);
    expect('fromDate' in query).toBe(false);
    expect('toDate' in query).toBe(false);
  });

  it('buildOperationalExpenseListQuery sends category and both dates', () => {
    const query = buildOperationalExpenseListQuery(
      'orchard-1',
      { category: 'Transport', fromDate: '2026-01-01', toDate: '2026-01-31' },
      1,
      25,
    );

    expect(query).toEqual({
      orchardId: 'orchard-1',
      category: 'Transport',
      fromDate: '2026-01-01',
      toDate: '2026-01-31',
      pageNumber: 2,
      pageSize: 25,
    });
  });

  it('validateExpenseDateRange accepts open and equal ranges and the bounds', () => {
    expect(validateExpenseDateRange({ category: null, fromDate: null, toDate: null })).toBeNull();
    expect(
      validateExpenseDateRange({ category: null, fromDate: '2026-01-01', toDate: null }),
    ).toBeNull();
    expect(
      validateExpenseDateRange({ category: null, fromDate: null, toDate: '2026-12-31' }),
    ).toBeNull();
    expect(
      validateExpenseDateRange({
        category: null,
        fromDate: '2026-05-01',
        toDate: '2026-05-01',
      }),
    ).toBeNull();
    expect(
      validateExpenseDateRange({
        category: null,
        fromDate: '2000-01-01',
        toDate: '2100-12-31',
      }),
    ).toBeNull();
  });

  it('validateExpenseDateRange rejects out-of-range dates and an end before the start', () => {
    expect(
      validateExpenseDateRange({
        category: null,
        fromDate: '1999-12-31',
        toDate: '2026-01-01',
      }),
    ).toBe('The start date must be between 01/01/2000 and 31/12/2100.');

    expect(
      validateExpenseDateRange({
        category: null,
        fromDate: '2101-01-01',
        toDate: null,
      }),
    ).toBe('The start date must be between 01/01/2000 and 31/12/2100.');

    expect(
      validateExpenseDateRange({
        category: null,
        fromDate: '2026-01-01',
        toDate: '1999-12-31',
      }),
    ).toBe('The end date must be between 01/01/2000 and 31/12/2100.');

    expect(
      validateExpenseDateRange({
        category: null,
        fromDate: null,
        toDate: '2101-01-01',
      }),
    ).toBe('The end date must be between 01/01/2000 and 31/12/2100.');

    expect(
      validateExpenseDateRange({
        category: null,
        fromDate: '2026-05-02',
        toDate: '2026-05-01',
      }),
    ).toBe('The end date must be on or after the start date.');
  });

  it('isValidExpenseAmount rejects 0, negatives, NaN, 3 decimals, null and values above the max', () => {
    expect(isValidExpenseAmount(0)).toBe(false);
    expect(isValidExpenseAmount(-1)).toBe(false);
    expect(isValidExpenseAmount(-0.01)).toBe(false);
    expect(isValidExpenseAmount(NaN)).toBe(false);
    expect(isValidExpenseAmount(Infinity)).toBe(false);
    expect(isValidExpenseAmount(-Infinity)).toBe(false);
    expect(isValidExpenseAmount(1.005)).toBe(false);
    expect(isValidExpenseAmount(EXPENSE_AMOUNT_MAX + 0.01)).toBe(false);
    expect(isValidExpenseAmount(null)).toBe(false);
  });

  it('isValidExpenseAmount accepts 0.01, 2 decimals and the max', () => {
    expect(isValidExpenseAmount(0.01)).toBe(true);
    expect(isValidExpenseAmount(100.5)).toBe(true);
    expect(isValidExpenseAmount(12345.67)).toBe(true);
    expect(isValidExpenseAmount(EXPENSE_AMOUNT_MAX)).toBe(true);
  });

  it('validateExpenseForm returns no errors for a valid form and allows future dates', () => {
    expect(validateExpenseForm(makeForm({ expenseDate: '2099-12-31' }))).toEqual({});
  });

  it('validateExpenseForm reports each missing or invalid field', () => {
    expect(validateExpenseForm(makeForm({ expenseDate: null }))).toEqual({
      expenseDate: 'Expense date is required.',
    });

    expect(validateExpenseForm(makeForm({ expenseDate: 'invalid-date' }))).toEqual({
      expenseDate: 'Expense date is required.',
    });

    expect(validateExpenseForm(makeForm({ amount: null }))).toEqual({
      amount: 'Amount is required.',
    });

    expect(validateExpenseForm(makeForm({ amount: 0 }))).toEqual({
      amount: 'Amount must be greater than 0 with at most 2 decimal places.',
    });

    expect(validateExpenseForm(makeForm({ category: null }))).toEqual({
      category: 'Expense category is required.',
    });

    expect(validateExpenseForm(makeForm({ note: 'a'.repeat(501) }))).toEqual({
      note: 'Note must not exceed 500 characters.',
    });

    expect(validateExpenseForm(makeForm({ linkType: 'Zone', targetId: null }))).toEqual({
      target: 'Select the linked item.',
    });
  });

  it('toCreateOperationalExpenseRequest sends all seven keys with no link', () => {
    const req = toCreateOperationalExpenseRequest(makeForm({ linkType: 'None', targetId: null }));

    expect(Object.keys(req).sort()).toEqual([
      'amount',
      'category',
      'expenseDate',
      'note',
      'relatedCareTaskId',
      'relatedCropSeasonId',
      'relatedZoneId',
    ]);
    expect(req.relatedCareTaskId).toBeNull();
    expect(req.relatedZoneId).toBeNull();
    expect(req.relatedCropSeasonId).toBeNull();
  });

  it('toCreateOperationalExpenseRequest sends only the task id for a task link', () => {
    const req = toCreateOperationalExpenseRequest(
      makeForm({ linkType: 'CareTask', targetId: 'task-123' }),
    );

    expect(req.relatedCareTaskId).toBe('task-123');
    expect(req.relatedZoneId).toBeNull();
    expect(req.relatedCropSeasonId).toBeNull();
  });

  it('toCreateOperationalExpenseRequest sends only the zone id for a zone link', () => {
    const req = toCreateOperationalExpenseRequest(
      makeForm({ linkType: 'Zone', targetId: 'zone-123' }),
    );

    expect(req.relatedCareTaskId).toBeNull();
    expect(req.relatedZoneId).toBe('zone-123');
    expect(req.relatedCropSeasonId).toBeNull();
  });

  it('toCreateOperationalExpenseRequest sends only the crop season id for a crop season link', () => {
    const req = toCreateOperationalExpenseRequest(
      makeForm({ linkType: 'CropSeason', targetId: 'season-123' }),
    );

    expect(req.relatedCareTaskId).toBeNull();
    expect(req.relatedZoneId).toBeNull();
    expect(req.relatedCropSeasonId).toBe('season-123');
  });

  it('toCreateOperationalExpenseRequest drops a stale target id when the link type is None', () => {
    const req = toCreateOperationalExpenseRequest(
      makeForm({ linkType: 'None', targetId: 'stale-target-id' }),
    );

    expect(req.relatedCareTaskId).toBeNull();
    expect(req.relatedZoneId).toBeNull();
    expect(req.relatedCropSeasonId).toBeNull();
  });

  it('toCreateOperationalExpenseRequest keeps the amount unchanged and normalizes the note', () => {
    const floatSum = 0.1 + 0.2;
    const reqFloat = toCreateOperationalExpenseRequest(makeForm({ amount: floatSum }));
    expect(reqFloat.amount).toBe(floatSum);

    const reqRaw = toCreateOperationalExpenseRequest(makeForm({ amount: 1234.5 }));
    expect(reqRaw.amount).toBe(1234.5);

    const reqTrim = toCreateOperationalExpenseRequest(makeForm({ note: '  a  ' }));
    expect(reqTrim.note).toBe('a');

    const reqEmpty = toCreateOperationalExpenseRequest(makeForm({ note: '   ' }));
    expect(reqEmpty.note).toBeNull();
  });

  it('taskWindow returns 30 days around the expense date across months and years', () => {
    expect(taskWindow('2026-01-15')).toEqual({
      fromDate: '2025-12-16',
      toDate: '2026-02-14',
    });

    expect(taskWindow('2026-03-01')).toEqual({
      fromDate: '2026-01-30',
      toDate: '2026-03-31',
    });
  });

  it('taskWindow clamps to the supported range and rejects invalid dates', () => {
    expect(taskWindow('2000-01-10')).toEqual({
      fromDate: '2000-01-01',
      toDate: '2000-02-09',
    });

    expect(taskWindow('2100-12-20')).toEqual({
      fromDate: '2100-11-20',
      toDate: '2100-12-31',
    });

    expect(taskWindow('2026-13-01')).toBeNull();
    expect(taskWindow('not-a-date')).toBeNull();
  });

  it('formatDateOnly formats yyyy-MM-dd and returns other input unchanged', () => {
    expect(formatDateOnly('2026-11-12')).toBe('12/11/2026');
    expect(formatDateOnly('2026-02-28')).toBe('28/02/2026');
    expect(formatDateOnly('invalid')).toBe('invalid');
    expect(formatDateOnly('')).toBe('');
  });

  it('toZoneOptions skips zones without an id and uses names and a placeholder for missing names', () => {
    const zones: ZoneDto[] = [
      { id: 'z1', zoneName: 'Zone Alpha' },
      { id: 'z2', zoneName: '   ' },
      { id: 'z3', zoneName: 'Zone Gamma' },
      { id: 'z4' },
      { id: '' },
      { zoneName: 'No ID' },
    ];

    const options = toZoneOptions(zones);
    expect(options).toEqual([
      {
        id: 'z1',
        typeKey: null,
        text: 'Zone Alpha',
        subtitle: null,
        statusKey: null,
        statusSeverity: null,
        searchText: 'Zone Alpha',
      },
      {
        id: 'z2',
        typeKey: null,
        text: '—',
        subtitle: null,
        statusKey: null,
        statusSeverity: null,
        searchText: '—',
      },
      {
        id: 'z3',
        typeKey: null,
        text: 'Zone Gamma',
        subtitle: null,
        statusKey: null,
        statusSeverity: null,
        searchText: 'Zone Gamma',
      },
      {
        id: 'z4',
        typeKey: null,
        text: '—',
        subtitle: null,
        statusKey: null,
        statusSeverity: null,
        searchText: '—',
      },
    ]);
  });

  it('toCropSeasonOptions skips seasons without an id and maps Active and Closed status tags', () => {
    const seasons: CropSeasonSummaryDto[] = [
      { id: 's1', seasonName: 'Season 2026', zoneName: 'Zone A', status: 'Active' },
      { id: 's2', seasonName: 'Season 2025', zoneName: 'Zone B', status: 'Closed' },
      { id: 's3', seasonName: 'Season 2027', status: 'Planned' },
      { id: 's4' },
      { id: '' },
      { seasonName: 'No ID' },
    ];

    const options = toCropSeasonOptions(seasons);
    expect(options).toEqual([
      {
        id: 's1',
        typeKey: null,
        text: 'Season 2026',
        subtitle: 'Zone A',
        statusKey: 'Season in progress',
        statusSeverity: 'success',
        searchText: 'Season 2026 Zone A',
      },
      {
        id: 's2',
        typeKey: null,
        text: 'Season 2025',
        subtitle: 'Zone B',
        statusKey: 'Season ended',
        statusSeverity: 'secondary',
        searchText: 'Season 2025 Zone B',
      },
      {
        id: 's3',
        typeKey: null,
        text: 'Season 2027',
        subtitle: null,
        statusKey: null,
        statusSeverity: null,
        searchText: 'Season 2027',
      },
      {
        id: 's4',
        typeKey: null,
        text: '—',
        subtitle: null,
        statusKey: null,
        statusSeverity: null,
        searchText: '—',
      },
    ]);
  });

  it('toCareTaskOptions excludes cancelled tasks and builds type, date, description and status', () => {
    const tasks: CareTaskSummaryDto[] = [
      makeTask({ id: 't1', status: 'Cancelled' }),
      makeTask({
        id: 't2',
        taskType: 'RoutineCare',
        executionDate: '2026-11-12',
        targetDescription: 'Row 1 · Zone A',
        status: 'Completed',
      }),
      makeTask({
        id: 't3',
        taskType: 'Corrective',
        executionDate: '2026-11-15',
        targetDescription: 'Row 2 · Zone B',
        status: 'Verified',
      }),
      makeTask({
        id: 't4',
        status: 'PendingScheduling',
        expectedDate: '2026-11-20',
        executionDate: null,
        targetDescription: null,
      }),
    ];

    const options = toCareTaskOptions(tasks);
    expect(options).toEqual([
      {
        id: 't2',
        typeKey: 'Routine care',
        text: '12/11/2026',
        subtitle: 'Row 1 · Zone A',
        statusKey: 'Awaiting verification',
        statusSeverity: 'warn',
        searchText: '12/11/2026 Row 1 · Zone A',
      },
      {
        id: 't3',
        typeKey: 'Corrective',
        text: '15/11/2026',
        subtitle: 'Row 2 · Zone B',
        statusKey: 'Verified',
        statusSeverity: 'success',
        searchText: '15/11/2026 Row 2 · Zone B',
      },
      {
        id: 't4',
        typeKey: 'Routine care',
        text: '—',
        subtitle: null,
        statusKey: 'Awaiting scheduling',
        statusSeverity: 'warn',
        searchText: '—',
      },
    ]);
  });

  it('expenseLinkLabel returns null without a link and prefers task, then zone, then crop season', () => {
    expect(expenseLinkLabel(makeExpense())).toBeNull();

    const allLinked = makeExpense({
      relatedCareTaskId: 't1',
      relatedCareTaskType: 'RoutineCare',
      relatedCareTaskExecutionDate: '2026-11-12',
      relatedZoneId: 'z1',
      relatedZoneName: 'Zone A',
      relatedCropSeasonId: 's1',
      relatedCropSeasonName: 'Season 2026',
    });
    expect(expenseLinkLabel(allLinked)).toEqual({
      kind: 'CareTask',
      kindKey: 'Task',
      typeKey: 'Routine care',
      text: '12/11/2026',
    });

    const zoneAndSeason = makeExpense({
      relatedZoneId: 'z1',
      relatedZoneName: 'Zone A',
      relatedCropSeasonId: 's1',
      relatedCropSeasonName: 'Season 2026',
    });
    expect(expenseLinkLabel(zoneAndSeason)).toEqual({
      kind: 'Zone',
      kindKey: 'Zone',
      typeKey: null,
      text: 'Zone A',
    });

    const seasonOnly = makeExpense({
      relatedCropSeasonId: 's1',
      relatedCropSeasonName: 'Season 2026',
    });
    expect(expenseLinkLabel(seasonOnly)).toEqual({
      kind: 'CropSeason',
      kindKey: 'Crop season',
      typeKey: null,
      text: 'Season 2026',
    });
  });

  it('expenseLinkLabel falls back to a dash when names or dates are missing', () => {
    const taskNoDate = makeExpense({
      relatedCareTaskId: 't1',
      relatedCareTaskExecutionDate: null,
    });
    expect(expenseLinkLabel(taskNoDate)).toEqual({
      kind: 'CareTask',
      kindKey: 'Task',
      typeKey: null,
      text: '—',
    });

    const zoneNoName = makeExpense({
      relatedZoneId: 'z1',
      relatedZoneName: null,
    });
    expect(expenseLinkLabel(zoneNoName)).toEqual({
      kind: 'Zone',
      kindKey: 'Zone',
      typeKey: null,
      text: '—',
    });

    const seasonNoName = makeExpense({
      relatedCropSeasonId: 's1',
      relatedCropSeasonName: null,
    });
    expect(expenseLinkLabel(seasonNoName)).toEqual({
      kind: 'CropSeason',
      kindKey: 'Crop season',
      typeKey: null,
      text: '—',
    });
  });
});
