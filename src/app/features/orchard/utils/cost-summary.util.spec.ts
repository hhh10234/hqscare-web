import { CostBreakdownDto } from '@api/models/cost-breakdown-dto';
import { CostSummaryRowDto } from '@api/models/cost-summary-row-dto';
import { OperationalCostSummaryDto } from '@api/models/operational-cost-summary-dto';
import {
  COST_FLAG_ROW_LABELS,
  COST_FLAG_SUMMARY_MESSAGES,
  COST_FLAG_TOOLTIPS,
  ESTIMATE_REASON_GENERIC,
  ESTIMATE_REASON_INCONSISTENT,
  ESTIMATE_REASON_UNKNOWN_COST,
} from '../constants/cost-summary.constants';
import { CostSummaryFilter } from '../models/cost-summary.model';
import {
  buildCostSummaryQuery,
  cropSeasonStatusTag,
  currentMonthRange,
  estimateView,
  rowFlags,
  seasonPeriodLabel,
  summaryFlags,
  toolPurchaseView,
  validateCostSummaryRange,
  zoneLabel,
} from './cost-summary.util';

/**
 * Creates a complete breakdown fixture with optional overrides.
 * @param overrides - Values to replace in the fixture.
 * @returns {CostBreakdownDto} Generated DTO fixture.
 */
function makeBreakdown(overrides: Partial<CostBreakdownDto> = {}): CostBreakdownDto {
  return {
    consumableCost: 0,
    directExpenses: 0,
    estimatedOperationalCost: 0,
    hasInconsistentAttribution: false,
    hasUnknownConsumableCost: false,
    hasUnrecordedLaborCost: false,
    laborCost: 0,
    taskCount: 0,
    unrecordedLaborTaskCount: 0,
    ...overrides,
  };
}

/**
 * Creates a complete summary row fixture with optional overrides.
 * @param overrides - Values to replace in the fixture.
 * @returns {CostSummaryRowDto} Generated row DTO fixture.
 */
function makeRow(overrides: Partial<CostSummaryRowDto> = {}): CostSummaryRowDto {
  return {
    ...makeBreakdown(),
    cropSeasonId: null,
    cropSeasonName: null,
    cropSeasonStatus: null,
    endDate: null,
    executionDate: null,
    startDate: null,
    targetId: 'target',
    taskStatus: null,
    taskType: null,
    zoneCode: null,
    zoneId: null,
    zoneName: null,
    ...overrides,
  };
}

/**
 * Creates a complete summary fixture with optional overrides.
 * @param overrides - Values to replace in the fixture.
 * @returns {OperationalCostSummaryDto} Generated summary DTO fixture.
 */
function makeSummary(
  overrides: Partial<OperationalCostSummaryDto> = {},
): OperationalCostSummaryDto {
  return {
    allocated: makeBreakdown(),
    unallocated: makeBreakdown(),
    directExpensesByCategory: [],
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
    hasCostData: true,
    hasUnknownToolPurchaseAmount: false,
    rows: {
      items: [],
      metadata: {
        hasNextPage: false,
        hasPreviousPage: false,
        pageNumber: 1,
        pageSize: 12,
        totalCount: 0,
        totalPages: 0,
      },
    },
    scope: 'Zone',
    targetId: null,
    toolPurchaseCount: 0,
    toolPurchaseSpending: 0,
    ...overrides,
  };
}

const filter: CostSummaryFilter = {
  scope: 'Zone',
  fromDate: '2026-11-01',
  toDate: '2026-11-30',
  targetId: null,
};

describe('cost summary utilities', () => {
  it('currentMonthRange returns the first and last day of the local month', () => {
    expect(currentMonthRange(new Date(2026, 10, 13))).toEqual({
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
    });
  });
  it('currentMonthRange handles February in a leap year and December', () => {
    expect(currentMonthRange(new Date(2028, 1, 10))).toEqual({
      fromDate: '2028-02-01',
      toDate: '2028-02-29',
    });
    expect(currentMonthRange(new Date(2026, 11, 31))).toEqual({
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    });
  });
  it('currentMonthRange throws for an invalid date', () => {
    expect(() => currentMonthRange(new Date(Number.NaN))).toThrow(RangeError);
  });
  it('buildCostSummaryQuery always sends scope and dates and omits a null target', () => {
    const query = buildCostSummaryQuery('orchard', filter, 0, 12);
    expect(query).toEqual({
      orchardId: 'orchard',
      scope: 'Zone',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      pageNumber: 1,
      pageSize: 12,
    });
    expect(query).not.toHaveProperty('targetId');
    expect(
      buildCostSummaryQuery('orchard', { ...filter, fromDate: null, toDate: null }, 0, 12),
    ).toEqual({ orchardId: 'orchard', scope: 'Zone', pageNumber: 1, pageSize: 12 });
  });
  it('buildCostSummaryQuery sends the target and converts the page index', () => {
    expect(buildCostSummaryQuery('orchard', { ...filter, targetId: 'zone' }, 2, 25)).toMatchObject({
      targetId: 'zone',
      pageNumber: 3,
      pageSize: 25,
    });
  });
  it('validateCostSummaryRange requires both dates', () => {
    expect(validateCostSummaryRange({ ...filter, fromDate: null, toDate: null })).toBe(
      'The start date is required.',
    );
    expect(validateCostSummaryRange({ ...filter, toDate: null })).toBe('The end date is required.');
  });
  it('validateCostSummaryRange rejects out-of-range dates and an end before the start', () => {
    for (const fromDate of ['1999-12-31', '2101-01-01'])
      expect(validateCostSummaryRange({ ...filter, fromDate })).toBe(
        'The start date must be between 01/01/2000 and 31/12/2100.',
      );
    for (const toDate of ['1999-12-31', '2101-01-01'])
      expect(validateCostSummaryRange({ ...filter, toDate })).toBe(
        'The end date must be between 01/01/2000 and 31/12/2100.',
      );
    expect(
      validateCostSummaryRange({ ...filter, fromDate: '2026-11-02', toDate: '2026-11-01' }),
    ).toBe('The end date must be on or after the start date.');
  });
  it('validateCostSummaryRange accepts equal dates and the bounds', () => {
    expect(
      validateCostSummaryRange({ ...filter, fromDate: '2000-01-01', toDate: '2100-12-31' }),
    ).toBeNull();
    expect(
      validateCostSummaryRange({ ...filter, fromDate: '2026-11-01', toDate: '2026-11-01' }),
    ).toBeNull();
  });
  it('estimateView keeps the backend value without a reason', () => {
    expect(
      estimateView(
        makeRow({ estimatedOperationalCost: 1234.567, hasInconsistentAttribution: true }),
      ),
    ).toEqual({ value: 1234.567, reasonKey: null });
    expect(estimateView(makeBreakdown())).toEqual({ value: 0, reasonKey: null });
  });
  it('estimateView explains a null estimate by inconsistent links before unknown unit cost', () => {
    for (const hasUnknownConsumableCost of [false, true])
      expect(
        estimateView(
          makeBreakdown({
            estimatedOperationalCost: null,
            hasInconsistentAttribution: true,
            hasUnknownConsumableCost,
          }),
        ),
      ).toEqual({ value: null, reasonKey: ESTIMATE_REASON_INCONSISTENT });
  });
  it('estimateView explains a null estimate by unknown unit cost and falls back to a generic reason', () => {
    expect(
      estimateView(
        makeBreakdown({ estimatedOperationalCost: null, hasUnknownConsumableCost: true }),
      ),
    ).toEqual({ value: null, reasonKey: ESTIMATE_REASON_UNKNOWN_COST });
    expect(estimateView(makeBreakdown({ estimatedOperationalCost: null }))).toEqual({
      value: null,
      reasonKey: ESTIMATE_REASON_GENERIC,
    });
  });
  it('rowFlags returns flags in a fixed order with the unrecorded task count', () => {
    const row = makeRow({
      hasUnknownConsumableCost: true,
      hasUnrecordedLaborCost: true,
      hasInconsistentAttribution: true,
      unrecordedLaborTaskCount: 3,
    });
    expect(rowFlags(row)).toEqual([
      {
        flag: 'unknownConsumableCost',
        labelKey: COST_FLAG_ROW_LABELS.unknownConsumableCost,
        tooltipKey: COST_FLAG_TOOLTIPS.unknownConsumableCost,
        params: {},
      },
      {
        flag: 'unrecordedLabor',
        labelKey: COST_FLAG_ROW_LABELS.unrecordedLabor,
        tooltipKey: COST_FLAG_TOOLTIPS.unrecordedLabor,
        params: { count: '3' },
      },
      {
        flag: 'inconsistentAttribution',
        labelKey: COST_FLAG_ROW_LABELS.inconsistentAttribution,
        tooltipKey: COST_FLAG_TOOLTIPS.inconsistentAttribution,
        params: {},
      },
    ]);
    expect(rowFlags(makeBreakdown({ hasUnknownConsumableCost: true })).map((f) => f.flag)).toEqual([
      'unknownConsumableCost',
    ]);
    expect(rowFlags(makeBreakdown({ hasUnrecordedLaborCost: true })).map((f) => f.flag)).toEqual([
      'unrecordedLabor',
    ]);
    expect(
      rowFlags(makeBreakdown({ hasInconsistentAttribution: true })).map((f) => f.flag),
    ).toEqual(['inconsistentAttribution']);
  });
  it('rowFlags returns no flags when the row is complete', () =>
    expect(rowFlags(makeRow())).toEqual([]));
  it('summaryFlags combines allocated and unallocated flags and sums unrecorded tasks', () => {
    const dto = makeSummary({
      allocated: makeBreakdown({ hasUnrecordedLaborCost: true, unrecordedLaborTaskCount: 2 }),
      unallocated: makeBreakdown({
        hasUnknownConsumableCost: true,
        hasUnrecordedLaborCost: true,
        hasInconsistentAttribution: true,
        unrecordedLaborTaskCount: 4,
      }),
    });
    expect(summaryFlags(dto)).toEqual([
      {
        flag: 'unknownConsumableCost',
        labelKey: COST_FLAG_SUMMARY_MESSAGES.unknownConsumableCost,
        tooltipKey: COST_FLAG_TOOLTIPS.unknownConsumableCost,
        params: {},
      },
      {
        flag: 'unrecordedLabor',
        labelKey: COST_FLAG_SUMMARY_MESSAGES.unrecordedLabor,
        tooltipKey: COST_FLAG_TOOLTIPS.unrecordedLabor,
        params: { count: '6' },
      },
      {
        flag: 'inconsistentAttribution',
        labelKey: COST_FLAG_SUMMARY_MESSAGES.inconsistentAttribution,
        tooltipKey: COST_FLAG_TOOLTIPS.inconsistentAttribution,
        params: {},
      },
    ]);
  });
  it('summaryFlags reads only allocated when unallocated is null', () => {
    expect(
      summaryFlags(
        makeSummary({
          allocated: makeBreakdown({ hasUnrecordedLaborCost: true, unrecordedLaborTaskCount: 2 }),
          unallocated: null,
        }),
      ),
    ).toEqual([
      {
        flag: 'unrecordedLabor',
        labelKey: COST_FLAG_SUMMARY_MESSAGES.unrecordedLabor,
        tooltipKey: COST_FLAG_TOOLTIPS.unrecordedLabor,
        params: { count: '2' },
      },
    ]);
  });
  it('toolPurchaseView marks a null amount or an unknown purchase as unknown', () => {
    expect(
      toolPurchaseView(makeSummary({ toolPurchaseSpending: null, toolPurchaseCount: 2 })),
    ).toEqual({ amount: null, unknown: true, count: 2 });
    expect(
      toolPurchaseView(
        makeSummary({ toolPurchaseSpending: 2.345, hasUnknownToolPurchaseAmount: true }),
      ),
    ).toEqual({ amount: 2.345, unknown: true, count: 0 });
    expect(toolPurchaseView(makeSummary())).toEqual({ amount: 0, unknown: false, count: 0 });
  });
  it('zoneLabel joins code and name and falls back to a dash', () => {
    expect(zoneLabel({ zoneCode: 'Z1', zoneName: 'North' })).toBe('Z1 · North');
    expect(zoneLabel({ zoneCode: 'Z1', zoneName: null })).toBe('Z1');
    expect(zoneLabel({ zoneCode: '', zoneName: 'North' })).toBe('North');
    expect(zoneLabel({ zoneCode: null, zoneName: '' })).toBe('—');
  });
  it('seasonPeriodLabel formats both ends and marks a missing end', () => {
    expect(seasonPeriodLabel({ startDate: '2026-01-02', endDate: '2026-03-04' })).toBe(
      '02/01/2026 – 04/03/2026',
    );
    expect(seasonPeriodLabel({ startDate: null, endDate: '2026-03-04' })).toBe('… – 04/03/2026');
    expect(seasonPeriodLabel({ startDate: '2026-01-02', endDate: null })).toBe('02/01/2026 – …');
    expect(seasonPeriodLabel({ startDate: null, endDate: null })).toBe('—');
  });
  it('cropSeasonStatusTag maps Active and Closed and returns null for no status', () => {
    expect(cropSeasonStatusTag('Active')).toEqual({
      labelKey: 'Season in progress',
      severity: 'success',
    });
    expect(cropSeasonStatusTag('Closed')).toEqual({
      labelKey: 'Season ended',
      severity: 'secondary',
    });
    expect(cropSeasonStatusTag(null)).toBeNull();
  });
});
