import { convertToParamMap } from '@angular/router';
import { FormControl } from '@angular/forms';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  applyFindingStatusFilterSelection,
  applyFindingUnresolvedFilterToggle,
  buildCreateFindingQueryParamsFromInspection,
  buildFindingsPagedQuery,
  buildInspectionsPagedQuery,
  canModifyFinding,
  canUploadFindingPhoto,
  dateNotInFutureVietnamValidator,
  dateNotInPastVietnamValidator,
  extractCareActionLookupOptions,
  formatInspectionFindingDate,
  formatInspectionTargetHierarchy,
  hasActiveFindingFilters,
  hasActiveInspectionFilters,
  isInspectionFindingDateNotInFutureVietnam,
  isInspectionFindingDateRangeValid,
  isNonZeroUuid,
  maxVietnamTodayDate,
  minVietnamTodayDate,
  normalizeFindingFilterState,
  optionalNonZeroUuidValidator,
  optionalTrimmedMaxLengthValidator,
  parseCreateFindingQueryPrefill,
  remainingFindingPhotoSlots,
  requiredTrimmedMaxLengthValidator,
  resolveFindingStatusDisplay,
  resolveInspectionOutcomeDisplay,
  resolveInspectionScopeLabelKey,
  toAbnormalInspectionOptions,
  toAddFindingObservationRequest,
  toCreateCorrectiveTaskRequest,
  toCreateFindingRequest,
  toCreateInspectionRequest,
  toResolveFindingRequest,
  toShortageWarningDisplayItems,
} from './inspection-finding.util';

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';
const ID_3 = '33333333-3333-4333-8333-333333333333';
const ID_4 = '44444444-4444-4444-8444-444444444444';

describe('inspection-finding.util', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects malformed or zero UUIDs via isNonZeroUuid and optionalNonZeroUuidValidator', () => {
    expect(isNonZeroUuid(ID_1)).toBe(true);
    expect(isNonZeroUuid(` ${ID_1} `)).toBe(true);
    expect(isNonZeroUuid('00000000-0000-0000-0000-000000000000')).toBe(false);
    expect(isNonZeroUuid('not-a-uuid')).toBe(false);
    expect(isNonZeroUuid(null)).toBe(false);

    expect(optionalNonZeroUuidValidator(new FormControl(''))).toBeNull();
    expect(optionalNonZeroUuidValidator(new FormControl(null))).toBeNull();
    expect(optionalNonZeroUuidValidator(new FormControl(ID_1))).toBeNull();
    expect(
      optionalNonZeroUuidValidator(new FormControl('00000000-0000-0000-0000-000000000000')),
    ).toEqual({ invalidUuid: true });
    expect(optionalNonZeroUuidValidator(new FormControl('abc'))).toEqual({ invalidUuid: true });
  });

  it('enforces Vietnam UTC+7 future and past date boundaries cleanly across midnight boundary', () => {
    // 2026-11-26 17:30:00Z = 2026-11-27 00:30:00+07:00 (already 2026-11-27 in Vietnam)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T17:30:00.000Z'));

    const vnToday = new Date(2026, 10, 27);
    const vnTomorrow = new Date(2026, 10, 28);
    const vnYesterday = new Date(2026, 10, 26);

    expect(isInspectionFindingDateNotInFutureVietnam(null)).toBe(true);
    expect(isInspectionFindingDateNotInFutureVietnam(vnToday)).toBe(true);
    expect(isInspectionFindingDateNotInFutureVietnam(vnYesterday)).toBe(true);
    expect(isInspectionFindingDateNotInFutureVietnam(vnTomorrow)).toBe(false);

    expect(maxVietnamTodayDate().getDate()).toBe(27);
    expect(minVietnamTodayDate().getDate()).toBe(27);

    expect(dateNotInFutureVietnamValidator(new FormControl(vnToday))).toBeNull();
    expect(dateNotInFutureVietnamValidator(new FormControl(vnTomorrow))).toEqual({
      futureDate: true,
    });

    expect(dateNotInPastVietnamValidator(new FormControl(vnToday))).toBeNull();
    expect(dateNotInPastVietnamValidator(new FormControl(vnYesterday))).toEqual({ pastDate: true });
  });

  it('validates trimmed text bounds and calendar date formatting/ranges', () => {
    const reqMax10 = requiredTrimmedMaxLengthValidator(10);
    expect(reqMax10(new FormControl('   '))).toEqual({ required: true });
    expect(reqMax10(new FormControl('12345678901'))).toEqual({ maxlength: true });
    expect(reqMax10(new FormControl('  1234567890  '))).toBeNull();

    const optMax5 = optionalTrimmedMaxLengthValidator(5);
    expect(optMax5(new FormControl('   '))).toBeNull();
    expect(optMax5(new FormControl('123456'))).toEqual({ maxlength: true });
    expect(optMax5(new FormControl(' 12345 '))).toBeNull();

    expect(isInspectionFindingDateRangeValid(new Date(2026, 10, 1), new Date(2026, 10, 5))).toBe(
      true,
    );
    expect(isInspectionFindingDateRangeValid(new Date(2026, 10, 6), new Date(2026, 10, 5))).toBe(
      false,
    );
    expect(formatInspectionFindingDate('2026-11-27')).toBe('27/11/2026');
    expect(formatInspectionFindingDate(null)).toBe('—');
  });

  it('builds inspection paged queries cleanly and detects active filters', () => {
    const empty = { scope: null, result: null, fromDate: null, toDate: null };
    expect(hasActiveInspectionFilters(empty)).toBe(false);
    expect(buildInspectionsPagedQuery(empty, 0, 12)).toEqual({ pageNumber: 1, pageSize: 12 });

    const active = {
      scope: 'Plant' as const,
      result: 'AbnormalityFound' as const,
      fromDate: '2026-11-01',
      toDate: '2026-11-27',
    };
    expect(hasActiveInspectionFilters(active)).toBe(true);
    expect(buildInspectionsPagedQuery(active, 2, 24)).toEqual({
      pageNumber: 3,
      pageSize: 24,
      scope: 'Plant',
      result: 'AbnormalityFound',
      fromDate: '2026-11-01',
      toDate: '2026-11-27',
    });
  });

  it('prevents conflicting Resolved + isUnresolved=true filter combinations on findings', () => {
    const conflictState = {
      status: 'Resolved' as const,
      isUnresolved: true,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    };

    expect(normalizeFindingFilterState(conflictState)).toEqual({
      ...conflictState,
      isUnresolved: false,
    });
    expect(buildFindingsPagedQuery(conflictState, 0, 12)).toEqual({
      pageNumber: 1,
      pageSize: 12,
      status: 'Resolved',
    });

    const selectedResolved = applyFindingStatusFilterSelection(
      { ...conflictState, status: 'OpenMonitoring', isUnresolved: true },
      'Resolved',
    );
    expect(selectedResolved.isUnresolved).toBe(false);
    expect(selectedResolved.status).toBe('Resolved');

    const toggledUnresolved = applyFindingUnresolvedFilterToggle(
      { ...conflictState, status: 'Resolved', isUnresolved: false },
      true,
    );
    expect(toggledUnresolved.status).toBeNull();
    expect(toggledUnresolved.isUnresolved).toBe(true);
    expect(hasActiveFindingFilters(toggledUnresolved)).toBe(true);
  });

  it('enforces strict single-target ownership for CreateInspectionRequest and CreateFindingRequest', () => {
    const d = new Date(2026, 10, 27);

    expect(
      toCreateInspectionRequest({
        inspectionDate: d,
        scope: 'Zone',
        targetZoneId: ID_1,
        targetRowId: ID_2,
        targetPlantId: ID_3,
        plannedCareActionId: ID_4,
        result: 'NoAbnormality',
        notes: '  healthy leaves  ',
      }),
    ).toEqual({
      inspectionDate: '2026-11-27',
      scope: 'Zone',
      targetZoneId: ID_1,
      targetRowId: null,
      targetPlantId: null,
      plannedCareActionId: ID_4,
      result: 'NoAbnormality',
      notes: 'healthy leaves',
    });

    expect(
      toCreateInspectionRequest({
        inspectionDate: d,
        scope: 'Row',
        targetZoneId: ID_1,
        targetRowId: ID_2,
        targetPlantId: ID_3,
        plannedCareActionId: ZERO_UUID_FOR_TEST,
        result: 'AbnormalityFound',
        notes: '   ',
      }),
    ).toEqual({
      inspectionDate: '2026-11-27',
      scope: 'Row',
      targetZoneId: null,
      targetRowId: ID_2,
      targetPlantId: null,
      plannedCareActionId: null,
      result: 'AbnormalityFound',
      notes: null,
    });

    expect(
      toCreateFindingRequest({
        recordedDate: d,
        affectedScope: 'Plant',
        affectedZoneId: ID_1,
        affectedRowId: ID_2,
        affectedPlantId: ID_3,
        inspectionResultId: ID_4,
        description: '  Yellowing foliage  ',
        notes: '',
      }),
    ).toEqual({
      recordedDate: '2026-11-27',
      affectedScope: 'Plant',
      affectedZoneId: null,
      affectedRowId: null,
      affectedPlantId: ID_3,
      inspectionResultId: ID_4,
      description: 'Yellowing foliage',
      notes: null,
    });
  });

  it('builds observation, resolve (resolvedDate/concludingObservation), and corrective care task payloads', () => {
    const d = new Date(2026, 10, 27);
    expect(
      toAddFindingObservationRequest({
        observationDate: d,
        observation: '  Leaf curl progressing  ',
        rowVersion: 'rv-obs',
      }),
    ).toEqual({
      observationDate: '2026-11-27',
      observation: 'Leaf curl progressing',
      rowVersion: 'rv-obs',
    });

    expect(
      toResolveFindingRequest({
        resolvedDate: d,
        concludingObservation: '  Recovered fully  ',
        rowVersion: 'rv-res',
      }),
    ).toEqual({
      resolvedDate: '2026-11-27',
      concludingObservation: 'Recovered fully',
      rowVersion: 'rv-res',
    });

    expect(
      toCreateCorrectiveTaskRequest({
        executionDate: new Date(2026, 10, 29),
        chosenTreatment: '  Copper spray  ',
        workInstructions: '  Apply in cool hours ',
        notes: '   ',
        findingRowVersion: 'rv-find',
        plannedResources: [{ inventoryItemId: ID_1, plannedQuantity: 2.5 }],
      }),
    ).toEqual({
      executionDate: '2026-11-29',
      chosenTreatment: 'Copper spray',
      workInstructions: 'Apply in cool hours',
      notes: null,
      findingRowVersion: 'rv-find',
      plannedResources: [{ inventoryItemId: ID_1, plannedQuantity: 2.5 }],
    });
  });

  it('deduplicates care action options and maps abnormal inspections cleanly', () => {
    const careOptions = extractCareActionLookupOptions({
      pagedTimeline: {
        items: [
          { id: '1', careActionId: ID_1, careActionName: 'Foliar Spray' },
          { id: '2', careActionId: ID_1, careActionName: 'Foliar Spray' },
          { id: '3', careActionId: ID_2, careActionName: 'Foliar Spray' },
          { id: '4', careActionId: ID_3, careActionName: 'Pruning' },
          { id: '5', careActionId: null, careActionName: 'Ignored' },
        ],
      },
    });
    expect(careOptions).toHaveLength(3);
    expect(careOptions.find((o) => o.id === ID_1)?.label).toBe(
      `Foliar Spray (${ID_1.slice(0, 8)})`,
    );
    expect(careOptions.find((o) => o.id === ID_3)?.label).toBe('Pruning');

    const abnormal = toAbnormalInspectionOptions([
      {
        id: ID_1,
        inspectionDate: '2026-11-26',
        scope: 'Zone',
        targetZoneId: ID_2,
        targetRowId: null,
        targetPlantId: null,
        targetDisplayName: 'Zone A',
        result: 'AbnormalityFound',
      },
    ]);
    expect(abnormal[0]?.label).toBe('26/11/2026 · Zone A');
  });

  it('parses and builds deep-link query params between InspectionDetail and FindingCreate', () => {
    const params = buildCreateFindingQueryParamsFromInspection({
      id: ID_1,
      scope: 'Row',
      targetZoneId: null,
      targetRowId: ID_2,
      targetPlantId: null,
      result: 'AbnormalityFound',
    });
    expect(params).toEqual({
      inspectionResultId: ID_1,
      scope: 'Row',
      rowId: ID_2,
    });

    const parsed = parseCreateFindingQueryPrefill(
      convertToParamMap({
        inspectionResultId: ID_1,
        scope: 'Row',
        rowId: ID_2,
        zoneId: 'invalid-zone',
      }),
    );
    expect(parsed).toEqual({
      inspectionResultId: ID_1,
      scope: 'Row',
      zoneId: null,
      rowId: ID_2,
      plantId: null,
    });
  });

  it('enforces photo slot/status gates, display helpers, and shortage enrichment', () => {
    expect(canModifyFinding('OpenMonitoring')).toBe(true);
    expect(canModifyFinding('UnderTreatment')).toBe(true);
    expect(canModifyFinding('Resolved')).toBe(false);

    expect(canUploadFindingPhoto('OpenMonitoring', 9)).toBe(true);
    expect(canUploadFindingPhoto('OpenMonitoring', 10)).toBe(false);
    expect(canUploadFindingPhoto('Resolved', 0)).toBe(false);
    expect(remainingFindingPhotoSlots(7, 2)).toBe(1);
    expect(remainingFindingPhotoSlots(8, 3)).toBe(0);

    expect(resolveInspectionScopeLabelKey('Plant')).toBe('Single plant');
    expect(resolveInspectionOutcomeDisplay('AbnormalityFound')).toEqual({
      labelKey: 'Abnormality found',
      severity: 'warn',
    });
    expect(resolveFindingStatusDisplay('UnderTreatment')).toEqual({
      labelKey: 'Under treatment',
      severity: 'info',
    });
    expect(
      formatInspectionTargetHierarchy({
        ancestorZoneName: 'Zone Alpha',
        ancestorRowName: 'Row 1',
        affectedPlantCode: '#14',
      }),
    ).toBe('Zone Alpha · Row 1 · #14');

    const warnings = toShortageWarningDisplayItems(
      [{ inventoryItemId: ID_1, shortageQuantity: 3.5 }],
      [
        {
          id: ID_1,
          name: 'Copper Hydroxide',
          stockUnitName: 'kg',
          label: 'Copper Hydroxide (kg)',
          retired: false,
        },
      ],
    );
    expect(warnings).toEqual([
      {
        inventoryItemId: ID_1,
        itemName: 'Copper Hydroxide',
        unitName: 'kg',
        shortageQuantity: 3.5,
      },
    ]);
    expect(API_ERROR_CODES.Finding_AlreadyResolved).toBe('Finding.AlreadyResolved');
  });
});

const ZERO_UUID_FOR_TEST = '00000000-0000-0000-0000-000000000000';
