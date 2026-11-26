import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import {
  buildCropSeasonsPagedQuery,
  extractApplyCarePlanPrompts,
  extractGrowthStageOptions,
  extractNextStageOneTimePrompts,
  extractSeasonalStageOptions,
  findNextCropSeasonStage,
  formatCropSeasonCalendarDate,
  isCalendarDateNotInFutureVietnam,
  isCarePlanActionRecurring,
  isDateStrictlyAfter,
  isDateWithinSeasonBounds,
  isEndDateOnOrAfterStart,
  isPositiveInteger,
  resolveAdjustmentStatusDisplay,
  resolveCropSeasonStatusDisplay,
  resolveStageStatusDisplay,
  sortCropSeasonStages,
  toAdjustCarePlanRequest,
  toApplySeasonalCarePlanRequest,
  toCreateCropSeasonCommand,
  toReviewStageRequest,
  toZoneLookupOptions,
} from './crop-season.util';

describe('crop-season.util', () => {
  const lifecycleFixture: VarietyLifecycleDetailDto = {
    id: 'lc-1',
    varietyId: 'var-1',
    stages: [
      {
        id: 'gs-2',
        stageOrder: 2,
        stageName: 'Fruiting',
        seasonalStages: [
          {
            id: 'ss-2b',
            stageOrder: 2,
            stageName: 'Ripening',
            careActions: [
              { id: 'ca-other', recurrence: 'OneTime', careType: 'Harvest prep', milestone: 'M2' },
            ],
          },
          {
            id: 'ss-2a',
            stageOrder: 1,
            stageName: 'Fruit Set',
            careActions: [
              {
                id: 'ca-rec',
                recurrence: 'Recurring',
                careType: 'Irrigation',
                cycleIntervalDays: 5,
              },
              {
                id: 'ca-one-1',
                recurrence: 'OneTime',
                careType: 'Potassium boost',
                milestone: 'After fruit set',
                instructions: 'Apply around canopy',
              },
            ],
          },
        ],
      },
      {
        id: 'gs-1',
        stageOrder: 1,
        stageName: 'Flowering',
        seasonalStages: [
          {
            id: 'ss-1a',
            stageOrder: 1,
            stageName: 'Pre-bloom',
            careActions: [
              { id: 'ca-1a', recurrence: 'OneTime', careType: 'Pruning', milestone: 'M1' },
            ],
          },
        ],
      },
    ],
  };

  it('builds paged query strictly including memberOrchardId and omitting empty filters', () => {
    expect(buildCropSeasonsPagedQuery('orch-1', null, '', null, 2, 25)).toEqual({
      memberOrchardId: 'orch-1',
      pageNumber: 3,
      pageSize: 25,
    });

    expect(buildCropSeasonsPagedQuery('orch-1', 'zone-1', 'var-1', 'Active', 0, 12)).toEqual({
      memberOrchardId: 'orch-1',
      zoneId: 'zone-1',
      varietyId: 'var-1',
      status: 'Active',
      pageNumber: 1,
      pageSize: 12,
    });
  });

  it('converts zones into lookup options and sorts growth & seasonal stages strictly within selected growth stage', () => {
    expect(
      toZoneLookupOptions([
        { id: 'z1', zoneCode: 'Z-01', zoneName: 'North Hill' },
        { id: '', zoneCode: 'INVALID', zoneName: 'Skip' },
        { id: 'z2', zoneName: 'South Plot' },
      ]),
    ).toEqual([
      { id: 'z1', code: 'Z-01', name: 'North Hill', label: 'Z-01 · North Hill' },
      { id: 'z2', code: '', name: 'South Plot', label: 'South Plot' },
    ]);

    const growthOptions = extractGrowthStageOptions(lifecycleFixture);
    expect(growthOptions.map((g) => g.id)).toEqual(['gs-1', 'gs-2']);
    expect(growthOptions.map((g) => g.label)).toEqual(['1. Flowering', '2. Fruiting']);

    const seasonalOptionsForGs2 = extractSeasonalStageOptions(lifecycleFixture, 'gs-2');
    expect(seasonalOptionsForGs2.map((s) => s.id)).toEqual(['ss-2a', 'ss-2b']);
    expect(seasonalOptionsForGs2.some((s) => s.id === 'ss-1a')).toBe(false);
    expect(extractSeasonalStageOptions(lifecycleFixture, null)).toEqual([]);
  });

  it('extracts oneTimeActions strictly from initialSeasonalStage and expectedReview stages strictly from currentLifecycleStage', () => {
    const result = extractApplyCarePlanPrompts(lifecycleFixture, 'gs-2', 'ss-2a');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error('Expected prompt extraction to succeed.');
    }

    expect(result.value.oneTimeActions).toEqual([
      {
        id: 'ca-one-1',
        careType: 'Potassium boost',
        milestone: 'After fruit set',
        instructions: 'Apply around canopy',
      },
    ]);
    expect(result.value.seasonalStages.map((s) => s.id)).toEqual(['ss-2a', 'ss-2b']);

    expect(extractApplyCarePlanPrompts(lifecycleFixture, 'missing', 'ss-2a').ok).toBe(false);
    expect(extractApplyCarePlanPrompts(lifecycleFixture, 'gs-2', 'ss-1a').ok).toBe(false);
  });

  it('enforces CalendarDate comparison without timezone shift for endDate and season date bounds', () => {
    expect(formatCropSeasonCalendarDate('2026-11-26')).toBe('26/11/2026');
    expect(formatCropSeasonCalendarDate(null)).toBe('—');

    expect(isEndDateOnOrAfterStart(new Date(2026, 10, 10), new Date(2026, 10, 10))).toBe(true);
    expect(isEndDateOnOrAfterStart(new Date(2026, 10, 10), new Date(2026, 10, 9))).toBe(false);
    expect(isEndDateOnOrAfterStart(new Date(2026, 10, 10), null)).toBe(true);

    expect(isDateWithinSeasonBounds(new Date(2026, 10, 15), '2026-11-10', '2026-11-20')).toBe(true);
    expect(isDateWithinSeasonBounds(new Date(2026, 10, 9), '2026-11-10', '2026-11-20')).toBe(false);
    expect(isDateWithinSeasonBounds(new Date(2026, 10, 21), '2026-11-10', '2026-11-20')).toBe(
      false,
    );
    expect(isDateWithinSeasonBounds(new Date(2026, 11, 25), '2026-11-10', null)).toBe(true);
  });

  it('builds CreateCropSeasonCommand and ApplySeasonalCarePlanRequestDto payloads using local CalendarDate strings', () => {
    const cmd = toCreateCropSeasonCommand(
      'orch-1',
      'z-1',
      'v-1',
      'lc-1',
      'gs-1',
      'ss-1',
      '  Winter-Spring 2026  ',
      new Date(2026, 10, 1),
      new Date(2027, 2, 15),
    );
    expect(cmd).toEqual({
      memberOrchardId: 'orch-1',
      zoneId: 'z-1',
      varietyId: 'v-1',
      baselineLifecycleId: 'lc-1',
      currentLifecycleStageId: 'gs-1',
      initialSeasonalStageId: 'ss-1',
      seasonName: 'Winter-Spring 2026',
      startDate: '2026-11-01',
      endDate: '2027-03-15',
    });

    const careReq = toApplySeasonalCarePlanRequest(
      'rv-1',
      { 'ca-1': new Date(2026, 10, 5) },
      { 'ss-1': new Date(2026, 11, 1), 'ss-2': null },
    );
    expect(careReq).toEqual({
      rowVersion: 'rv-1',
      oneTimeDates: { 'ca-1': '2026-11-05' },
      expectedReviewDates: { 'ss-1': '2026-12-01' },
    });
  });

  it('sorts crop season stages and resolves season/stage status tags safely', () => {
    const sorted = sortCropSeasonStages([
      { stageId: 's2', stageOrder: 3, stageName: 'Late' },
      { stageId: 's1', stageOrder: 1, stageName: 'Early' },
    ]);
    expect(sorted.map((s) => s.stageId)).toEqual(['s1', 's2']);

    expect(resolveCropSeasonStatusDisplay('Active')).toEqual({
      labelKey: 'Season in progress',
      severity: 'success',
    });
    expect(resolveCropSeasonStatusDisplay('Closed')).toEqual({
      labelKey: 'Season ended',
      severity: 'secondary',
    });
    expect(resolveStageStatusDisplay('NotStarted')).toEqual({
      labelKey: 'Not started',
      severity: 'secondary',
    });
    expect(resolveStageStatusDisplay('Active')).toEqual({
      labelKey: 'Active',
      severity: 'success',
    });
  });

  it('builds all 3 AdjustCarePlanRequestDto modes with strict null mutual exclusivity (UC-049)', () => {
    expect(isCarePlanActionRecurring({ actionType: 'Recurring', cycleIntervalDays: null })).toBe(
      true,
    );
    expect(isCarePlanActionRecurring({ actionType: 'OneTime', cycleIntervalDays: 7 })).toBe(false);
    expect(isCarePlanActionRecurring({ cycleIntervalDays: 5 })).toBe(true);
    expect(isPositiveInteger(7)).toBe(true);
    expect(isPositiveInteger(0)).toBe(false);
    expect(isPositiveInteger(2.5)).toBe(false);

    expect(
      toAdjustCarePlanRequest({
        careActionId: 'ca-1',
        mode: 'recurringInterval',
        adjustedRule: '  Water every 3 days  ',
        reason: '  Dry weather  ',
        effectiveDate: new Date(2026, 10, 10),
        newCycleIntervalDays: 3,
        newOneTimeDate: new Date(2026, 10, 12),
        rowVersion: 'rv-1',
      }),
    ).toEqual({
      careActionId: 'ca-1',
      adjustedRule: 'Water every 3 days',
      reason: 'Dry weather',
      effectiveDate: '2026-11-10',
      newCycleIntervalDays: 3,
      newOneTimeDate: null,
      rowVersion: 'rv-1',
    });

    expect(
      toAdjustCarePlanRequest({
        careActionId: 'ca-2',
        mode: 'oneTimeDate',
        adjustedRule: '  Delay fertilization  ',
        reason: '  Heavy rain  ',
        effectiveDate: new Date(2026, 10, 11),
        newCycleIntervalDays: 9,
        newOneTimeDate: new Date(2026, 10, 20),
        rowVersion: 'rv-2',
      }),
    ).toEqual({
      careActionId: 'ca-2',
      adjustedRule: 'Delay fertilization',
      reason: 'Heavy rain',
      effectiveDate: '2026-11-11',
      newCycleIntervalDays: null,
      newOneTimeDate: '2026-11-20',
      rowVersion: 'rv-2',
    });

    expect(
      toAdjustCarePlanRequest({
        careActionId: 'ca-1',
        mode: 'instructionsOnly',
        adjustedRule: '  Reduce water volume by 20%  ',
        reason: '  High humidity  ',
        effectiveDate: new Date(2026, 10, 12),
        newCycleIntervalDays: 5,
        newOneTimeDate: new Date(2026, 10, 25),
        rowVersion: 'rv-3',
      }),
    ).toEqual({
      careActionId: 'ca-1',
      adjustedRule: 'Reduce water volume by 20%',
      reason: 'High humidity',
      effectiveDate: '2026-11-12',
      newCycleIntervalDays: null,
      newOneTimeDate: null,
      rowVersion: 'rv-3',
    });

    expect(resolveAdjustmentStatusDisplay('Pending')).toEqual({
      labelKey: 'Pending application',
      severity: 'warn',
    });
    expect(resolveAdjustmentStatusDisplay('Applied').severity).toBe('success');
  });

  it('validates VN UTC+7 stage review dates, next stage OneTime extraction, and Keep vs Transition payloads (UC-050)', () => {
    const fixedNow = new Date('2026-11-26T20:00:00Z'); // 2026-11-27 03:00 +07:00 in VN
    expect(isCalendarDateNotInFutureVietnam(new Date(2026, 10, 27), fixedNow)).toBe(true);
    expect(isCalendarDateNotInFutureVietnam(new Date(2026, 10, 28), fixedNow)).toBe(false);

    expect(isDateStrictlyAfter(new Date(2026, 10, 28), new Date(2026, 10, 27))).toBe(true);
    expect(isDateStrictlyAfter(new Date(2026, 10, 27), new Date(2026, 10, 27))).toBe(false);

    const nextStage = findNextCropSeasonStage(
      [
        { stageId: 'stage-1', stageOrder: 1, stageName: 'Fruit Set', status: 'Active' },
        { stageId: 'stage-2', stageOrder: 2, stageName: 'Ripening', status: 'NotStarted' },
      ],
      'stage-1',
    );
    expect(nextStage?.stageId).toBe('stage-2');
    expect(
      findNextCropSeasonStage(
        [{ stageId: 'stage-2', stageOrder: 2, stageName: 'Ripening', status: 'Active' }],
        'stage-2',
      ),
    ).toBeNull();

    const prompts = extractNextStageOneTimePrompts(lifecycleFixture, 'gs-2', nextStage);
    expect(prompts.ok).toBe(true);
    if (!prompts.ok || !prompts.value) {
      throw new Error('Expected next stage prompts.');
    }
    expect(prompts.value.nextStageName).toBe('Ripening');
    expect(prompts.value.oneTimeActions.map((a) => a.id)).toEqual(['ca-other']);

    expect(
      toReviewStageRequest({
        reviewDate: new Date(2026, 10, 27),
        fieldObservations: '  Fruits still developing  ',
        decision: 'Keep',
        reason: '  Need 7 more days  ',
        nextReviewDate: new Date(2026, 11, 4),
        nextStageOneTimeDates: { 'ca-other': new Date(2026, 11, 10) },
        rowVersion: 'rv-1',
      }),
    ).toEqual({
      reviewDate: '2026-11-27',
      fieldObservations: 'Fruits still developing',
      decision: 'Keep',
      reason: 'Need 7 more days',
      nextReviewDate: '2026-12-04',
      nextStageOneTimeDates: {},
      rowVersion: 'rv-1',
    });

    expect(
      toReviewStageRequest({
        reviewDate: new Date(2026, 10, 27),
        fieldObservations: '  Ready to ripen  ',
        decision: 'Transition',
        reason: '   ',
        nextReviewDate: new Date(2026, 11, 4),
        nextStageOneTimeDates: { 'ca-other': new Date(2026, 11, 10) },
        rowVersion: 'rv-1',
      }),
    ).toEqual({
      reviewDate: '2026-11-27',
      fieldObservations: 'Ready to ripen',
      decision: 'Transition',
      reason: null,
      nextReviewDate: null,
      nextStageOneTimeDates: { 'ca-other': '2026-12-10' },
      rowVersion: 'rv-1',
    });
  });
});
