import { CareTaskStatus } from '@api/models/care-task-status';
import { ExecutedCareTaskResponse as ExecutedCareTaskDto } from '@api/models/executed-care-task-response';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import {
  LABOR_COST_DATE_MAX,
  LABOR_COST_DATE_MIN,
  LABOR_COST_DEFAULT_FILTER,
  LABOR_COST_MAX,
} from '../constants/labor-cost.constants';
import { LaborCostFilter, LaborCostFormValue } from '../models/labor-cost.model';
import {
  buildExecutedTasksQuery,
  canRecordLaborCost,
  isCorrection,
  isLaborCostUnchanged,
  isValidLaborCost,
  normalizeOptionalText,
  targetLabel,
  toRecordLaborCostRequest,
  validateLaborCostDateRange,
} from './labor-cost.util';

/**
 * Builds an executed care task fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {ExecutedCareTaskDto} Populated DTO instance.
 */
function makeTask(overrides: Partial<ExecutedCareTaskDto> = {}): ExecutedCareTaskDto {
  return {
    completedAt: null,
    cropSeasonId: null,
    cropSeasonName: null,
    executionDate: '2026-11-12',
    executionMethod: 'Personal',
    plantId: null,
    plantPositionCode: null,
    rowId: null,
    rowName: null,
    status: 'Completed',
    targetPlantCount: null,
    targetScope: 'Zone',
    taskId: 'task-1',
    taskType: 'RoutineCare',
    totalLaborCost: null,
    verifiedAt: null,
    workerCount: 0,
    zoneId: 'zone-1',
    zoneName: 'Vùng A',
    ...overrides,
  };
}

/**
 * Builds a task labor cost detail fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {TaskLaborCostDto} Populated DTO instance.
 */
function makeLaborCost(overrides: Partial<TaskLaborCostDto> = {}): TaskLaborCostDto {
  return {
    completedAt: null,
    executionDate: '2026-11-12',
    executionMethod: 'Personal',
    laborCostNote: null,
    rowVersion: 'AAAAAAAAB9E=',
    startedAt: null,
    status: 'Completed',
    taskId: 'task-1',
    taskType: 'RoutineCare',
    totalLaborCost: null,
    verifiedAt: null,
    workers: [],
    ...overrides,
  };
}

describe('labor-cost.util', () => {
  it('buildExecutedTasksQuery omits null filters and converts the page index', () => {
    const query = buildExecutedTasksQuery('orchard-1', LABOR_COST_DEFAULT_FILTER, 2, 12);

    expect(query).toEqual({
      orchardId: 'orchard-1',
      pageNumber: 3,
      pageSize: 12,
    });
    expect('status' in query).toBe(false);
    expect('laborCostRecorded' in query).toBe(false);
    expect('fromDate' in query).toBe(false);
    expect('toDate' in query).toBe(false);
  });

  it('buildExecutedTasksQuery sends laborCostRecorded false', () => {
    const filter: LaborCostFilter = {
      ...LABOR_COST_DEFAULT_FILTER,
      laborCostRecorded: false,
    };
    const query = buildExecutedTasksQuery('orchard-1', filter, 0, 10);

    expect('laborCostRecorded' in query).toBe(true);
    expect(query.laborCostRecorded).toBe(false);
  });

  it('buildExecutedTasksQuery sends status and both dates', () => {
    const filter: LaborCostFilter = {
      status: 'Verified',
      laborCostRecorded: true,
      fromDate: '2026-01-01',
      toDate: '2026-12-31',
    };
    const query = buildExecutedTasksQuery('orchard-1', filter, 0, 25);

    expect(query).toEqual({
      orchardId: 'orchard-1',
      pageNumber: 1,
      pageSize: 25,
      status: 'Verified',
      laborCostRecorded: true,
      fromDate: '2026-01-01',
      toDate: '2026-12-31',
    });
  });

  it('validateLaborCostDateRange accepts open and equal ranges and the bounds', () => {
    expect(validateLaborCostDateRange(LABOR_COST_DEFAULT_FILTER)).toBeNull();
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        fromDate: LABOR_COST_DATE_MIN,
      }),
    ).toBeNull();
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        toDate: LABOR_COST_DATE_MAX,
      }),
    ).toBeNull();
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        fromDate: '2026-05-01',
        toDate: '2026-05-01',
      }),
    ).toBeNull();
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        fromDate: LABOR_COST_DATE_MIN,
        toDate: LABOR_COST_DATE_MAX,
      }),
    ).toBeNull();
  });

  it('validateLaborCostDateRange rejects out-of-range dates and an end before the start', () => {
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        fromDate: '1999-12-31',
      }),
    ).toBe('The start date must be between 01/01/2000 and 31/12/2100.');
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        fromDate: '2101-01-01',
      }),
    ).toBe('The start date must be between 01/01/2000 and 31/12/2100.');
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        toDate: '1999-12-31',
      }),
    ).toBe('The end date must be between 01/01/2000 and 31/12/2100.');
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        toDate: '2101-01-01',
      }),
    ).toBe('The end date must be between 01/01/2000 and 31/12/2100.');
    expect(
      validateLaborCostDateRange({
        ...LABOR_COST_DEFAULT_FILTER,
        fromDate: '2026-06-01',
        toDate: '2026-05-01',
      }),
    ).toBe('The end date must be on or after the start date.');
  });

  it('targetLabel builds the zone label', () => {
    const task = makeTask({ targetScope: 'Zone', zoneName: 'North Orchard' });
    expect(targetLabel(task)).toEqual({
      key: 'Zone {{zoneName}}',
      params: { zoneName: 'North Orchard' },
    });
  });

  it('targetLabel does not substitute the zone ID when its name is blank', () => {
    const task = makeTask({ targetScope: 'Zone', zoneId: 'zone-1', zoneName: '   ' });
    expect(targetLabel(task)).toEqual({ key: 'Zone {{zoneName}}', params: { zoneName: '—' } });
  });

  it('targetLabel builds row, plant and specific plant labels with and without a row', () => {
    const rowTask = makeTask({
      targetScope: 'Row',
      rowName: 'East Row',
      zoneName: 'North Orchard',
    });
    expect(targetLabel(rowTask)).toEqual({
      key: 'Row {{rowName}} · Zone {{zoneName}}',
      params: { rowName: 'East Row', zoneName: 'North Orchard' },
    });

    const plantWithRow = makeTask({
      targetScope: 'Plant',
      plantPositionCode: 15,
      rowName: 'East Row',
      zoneName: 'North Orchard',
    });
    expect(targetLabel(plantWithRow)).toEqual({
      key: 'Plant at position {{position}} · Row {{rowName}}',
      params: { position: 15, rowName: 'East Row' },
    });

    const plantWithoutRow = makeTask({
      targetScope: 'Plant',
      plantPositionCode: 15,
      rowName: null,
      zoneName: 'North Orchard',
    });
    expect(targetLabel(plantWithoutRow)).toEqual({
      key: 'Plant at position {{position}} · Zone {{zoneName}}',
      params: { position: 15, zoneName: 'North Orchard' },
    });

    const specificWithRow = makeTask({
      targetScope: 'SpecificPlants',
      targetPlantCount: 10,
      rowName: 'East Row',
      zoneName: 'North Orchard',
    });
    expect(targetLabel(specificWithRow)).toEqual({
      key: '{{count}} plants · Zone {{zoneName}} · Row {{rowName}}',
      params: { count: 10, zoneName: 'North Orchard', rowName: 'East Row' },
    });

    const specificWithoutRow = makeTask({
      targetScope: 'SpecificPlants',
      targetPlantCount: 10,
      rowName: null,
      zoneName: 'North Orchard',
    });
    expect(targetLabel(specificWithoutRow)).toEqual({
      key: '{{count}} plants · Zone {{zoneName}}',
      params: { count: 10, zoneName: 'North Orchard' },
    });
  });

  it('targetLabel falls back to the zone label when scope data is missing', () => {
    const rowMissing = makeTask({
      targetScope: 'Row',
      rowName: null,
      zoneName: 'North Orchard',
    });
    expect(targetLabel(rowMissing)).toEqual({
      key: 'Zone {{zoneName}}',
      params: { zoneName: 'North Orchard' },
    });

    const plantMissing = makeTask({
      targetScope: 'Plant',
      plantPositionCode: null,
      zoneName: 'North Orchard',
    });
    expect(targetLabel(plantMissing)).toEqual({
      key: 'Zone {{zoneName}}',
      params: { zoneName: 'North Orchard' },
    });

    const specificMissing = makeTask({
      targetScope: 'SpecificPlants',
      targetPlantCount: null,
      zoneName: 'North Orchard',
    });
    expect(targetLabel(specificMissing)).toEqual({
      key: 'Zone {{zoneName}}',
      params: { zoneName: 'North Orchard' },
    });
  });

  it('isValidLaborCost accepts 0 and the max and rejects negatives, 3 decimals, values above the max and null', () => {
    expect(isValidLaborCost(0)).toBe(true);
    expect(isValidLaborCost(LABOR_COST_MAX)).toBe(true);
    expect(isValidLaborCost(12345.67)).toBe(true);
    expect(isValidLaborCost(-1)).toBe(false);
    expect(isValidLaborCost(10.123)).toBe(false);
    expect(isValidLaborCost(LABOR_COST_MAX + 1)).toBe(false);
    expect(isValidLaborCost(null)).toBe(false);
  });

  it('canRecordLaborCost allows only Completed and Verified', () => {
    const validStatuses: CareTaskStatus[] = ['Completed', 'Verified'];
    const invalidStatuses: CareTaskStatus[] = ['Scheduled', 'InProgress', 'Cancelled'];

    for (const status of validStatuses) {
      expect(canRecordLaborCost(status)).toBe(true);
    }
    for (const status of invalidStatuses) {
      expect(canRecordLaborCost(status)).toBe(false);
    }
  });

  it('isLaborCostUnchanged is false for a first recording', () => {
    const current = makeLaborCost({ totalLaborCost: null });
    expect(isLaborCostUnchanged(100000, 'Some note', current)).toBe(false);
    expect(isLaborCostUnchanged(null, 'Some note', current)).toBe(false);
  });

  it('isLaborCostUnchanged compares cents and the trimmed note', () => {
    const current = makeLaborCost({ totalLaborCost: 1000000.1, laborCostNote: 'a' });

    expect(isLaborCostUnchanged(1000000.1, 'a', current)).toBe(true);
    expect(isLaborCostUnchanged(1000000.1, '  a  ', current)).toBe(true);

    const floatPrecisionCurrent = makeLaborCost({ totalLaborCost: 0.3, laborCostNote: null });
    expect(isLaborCostUnchanged(0.1 + 0.2, '', floatPrecisionCurrent)).toBe(true);

    const nullNoteCurrent = makeLaborCost({ totalLaborCost: 50000, laborCostNote: null });
    expect(isLaborCostUnchanged(50000, '', nullNoteCurrent)).toBe(true);
    expect(isLaborCostUnchanged(50000, '   ', nullNoteCurrent)).toBe(true);

    expect(isLaborCostUnchanged(1000000.11, 'a', current)).toBe(false);
    expect(isLaborCostUnchanged(1000000.1, 'b', current)).toBe(false);
  });

  it('toRecordLaborCostRequest sends no correction reason for a first recording', () => {
    const current = makeLaborCost({ totalLaborCost: null, rowVersion: 'V1' });
    const formValue: LaborCostFormValue = {
      totalLaborCost: 500000,
      laborCostNote: 'Initial note',
      correctionReason: 'Some reason',
    };

    expect(toRecordLaborCostRequest(formValue, current)).toEqual({
      totalLaborCost: 500000,
      laborCostNote: 'Initial note',
      correctionReason: null,
      rowVersion: 'V1',
    });
  });

  it('toRecordLaborCostRequest trims texts and sends the reason for a correction', () => {
    const current = makeLaborCost({ totalLaborCost: 500000, rowVersion: 'V2' });
    const formValue: LaborCostFormValue = {
      totalLaborCost: 0,
      laborCostNote: '   ',
      correctionReason: '  Fixed error  ',
    };

    expect(toRecordLaborCostRequest(formValue, current)).toEqual({
      totalLaborCost: 0,
      laborCostNote: null,
      correctionReason: 'Fixed error',
      rowVersion: 'V2',
    });
  });

  it('normalizeOptionalText trims and turns empty to null', () => {
    expect(normalizeOptionalText('  hello  ')).toBe('hello');
    expect(normalizeOptionalText('   ')).toBeNull();
    expect(normalizeOptionalText('')).toBeNull();
  });

  it('isCorrection checks if totalLaborCost is present', () => {
    expect(isCorrection(makeLaborCost({ totalLaborCost: null }))).toBe(false);
    expect(isCorrection(makeLaborCost({ totalLaborCost: 0 }))).toBe(true);
    expect(isCorrection(makeLaborCost({ totalLaborCost: 120000 }))).toBe(true);
  });
});
