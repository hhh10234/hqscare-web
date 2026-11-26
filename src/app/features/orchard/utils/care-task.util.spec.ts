import { FormBuilder } from '@angular/forms';
import { CropSeasonDetailDto } from '@api/models/crop-season-detail-dto';
import { MapSearchPlantDto } from '@api/models/map-search-plant-dto';
import { ResourceDto } from '@api/models/resource-dto';
import {
  buildCareTasksPagedQuery,
  buildCreateTaskQueryFromExpectedCare,
  buildCropSeasonCareScheduleQuery,
  buildOrchardCareScheduleQuery,
  buildPlannedResourcesFormArray,
  canCancelCareTask,
  canEditCareTaskDetails,
  canRescheduleCareTask,
  canUpdateCareTaskNotes,
  extractCropSeasonStageOptions,
  extractExpectedCareOptions,
  extractPlannedResourcesAndSnapshot,
  findDuplicateInventoryItemIds,
  formatCareTaskCalendarDate,
  hasActiveCareScheduleFilters,
  isCalendarDateNotInPastVietnam,
  isExpectedCareScheduleItem,
  isFromDateOnOrBeforeToDate,
  isValidPlannedQuantity,
  mergeSelectedPlantOptions,
  mergeTaskInventoryItemOptions,
  nonEmptyUniquePlantIdsValidator,
  plannedQuantityValidator,
  resolveCareScheduleStatusDisplay,
  resolveCareTaskStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveOperationalStateDisplay,
  toCancelCareTaskRequest,
  toCreateRoutineCareTaskRequest,
  todayVietnamCalendarDate,
  toPlantingRowLookupOptions,
  toPlantLookupOptions,
  toRescheduleCareTaskRequest,
  toUpdateCareTaskDetailsRequest,
  toUpdateCareTaskNotesRequest,
} from './care-task.util';

describe('care-task.util', () => {
  const orchardId = '11111111-1111-4111-8111-111111111111';
  const seasonId = '22222222-2222-4222-8222-222222222222';
  const stage1Id = '33333333-3333-4333-8333-333333333331';
  const stage2Id = '33333333-3333-4333-8333-333333333332';
  const care1Id = '44444444-4444-4444-8444-444444444441';
  const care2Id = '44444444-4444-4444-8444-444444444442';
  const zoneId = '55555555-5555-4555-8555-555555555555';
  const rowId = '66666666-6666-4666-8666-666666666666';
  const plant1Id = '77777777-7777-4777-8777-777777777771';
  const plant2Id = '77777777-7777-4777-8777-777777777772';
  const item1Id = '88888888-8888-4888-8888-888888888881';
  const item2Id = '88888888-8888-4888-8888-888888888882';

  it('computes Vietnam UTC+7 calendar date and guards past execution dates', () => {
    // 2026-11-26T17:30:00Z is already 2026-11-27 00:30 in Vietnam (UTC+7)
    const lateUtcInstant = new Date('2026-11-26T17:30:00Z');
    expect(todayVietnamCalendarDate(lateUtcInstant)).toBe('2026-11-27');

    expect(isCalendarDateNotInPastVietnam(new Date(2026, 10, 26), lateUtcInstant)).toBe(false);
    expect(isCalendarDateNotInPastVietnam(new Date(2026, 10, 27), lateUtcInstant)).toBe(true);
    expect(isCalendarDateNotInPastVietnam(new Date(2026, 10, 28), lateUtcInstant)).toBe(true);
    expect(isCalendarDateNotInPastVietnam(null, lateUtcInstant)).toBe(true);
  });

  it('validates filter date ranges and formats calendar dates safely', () => {
    expect(isFromDateOnOrBeforeToDate(new Date(2026, 10, 10), new Date(2026, 10, 10))).toBe(true);
    expect(isFromDateOnOrBeforeToDate(new Date(2026, 10, 12), new Date(2026, 10, 10))).toBe(false);
    expect(isFromDateOnOrBeforeToDate(null, new Date(2026, 10, 10))).toBe(true);

    expect(formatCareTaskCalendarDate('2026-11-26')).toBe('26/11/2026');
    expect(formatCareTaskCalendarDate('invalid-date')).toBe('—');
    expect(formatCareTaskCalendarDate(null)).toBe('—');
  });

  it('builds careTasksGetPaged query omitting null filters and omitting false isOverdueOnly', () => {
    const cleanQuery = buildCareTasksPagedQuery(
      orchardId,
      {
        status: null,
        taskType: null,
        zoneId: null,
        cropSeasonId: null,
        fromDate: null,
        toDate: null,
        isOverdueOnly: false,
      },
      0,
      12,
    );
    expect(cleanQuery).toEqual({
      memberOrchardId: orchardId,
      pageNumber: 1,
      pageSize: 12,
    });

    const filteredQuery = buildCareTasksPagedQuery(
      orchardId,
      {
        status: 'Scheduled',
        taskType: 'RoutineCare',
        zoneId,
        cropSeasonId: seasonId,
        fromDate: '2026-11-01',
        toDate: '2026-11-30',
        isOverdueOnly: true,
      },
      2,
      25,
    );
    expect(filteredQuery).toEqual({
      memberOrchardId: orchardId,
      pageNumber: 3,
      pageSize: 25,
      status: 'Scheduled',
      taskType: 'RoutineCare',
      zoneId,
      cropSeasonId: seasonId,
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      isOverdueOnly: true,
    });
  });

  it('extracts sorted stages and stage-scoped expectedCares from CropSeasonDetailDto', () => {
    const season: CropSeasonDetailDto = {
      id: seasonId,
      stages: [
        {
          stageId: stage2Id,
          stageOrder: 2,
          stageName: 'Flowering',
          status: 'NotStarted',
          expectedCares: [
            {
              expectedCareId: care2Id,
              careType: 'Foliar spray',
              recurrence: 'OneTime',
              expectedDate: '2026-12-10',
            },
          ],
        },
        {
          stageId: stage1Id,
          stageOrder: 1,
          stageName: 'Vegetative',
          status: 'Active',
          expectedCares: [
            {
              expectedCareId: care1Id,
              careType: 'Fertilization',
              recurrence: 'Recurring',
              expectedDate: '2026-11-28',
            },
          ],
        },
      ],
    };

    const stages = extractCropSeasonStageOptions(season);
    expect(stages.map((s) => s.id)).toEqual([stage1Id, stage2Id]);
    expect(stages[0]?.label).toContain('1. Vegetative');

    const stage1Cares = extractExpectedCareOptions(season, stage1Id);
    expect(stage1Cares.map((c) => c.id)).toEqual([care1Id]);

    const stage2Cares = extractExpectedCareOptions(season, stage2Id);
    expect(stage2Cares.map((c) => c.id)).toEqual([care2Id]);
    expect(extractExpectedCareOptions(season, '99999999-9999-4999-8999-999999999999')).toEqual([]);
  });

  it('enforces strict status permission matrix for UpdateDetails, UpdateNotes, Reschedule, and Cancel', () => {
    expect(canEditCareTaskDetails('Scheduled')).toBe(true);
    expect(canEditCareTaskDetails('InProgress')).toBe(false);
    expect(canEditCareTaskDetails('Completed')).toBe(false);
    expect(canEditCareTaskDetails('Verified')).toBe(false);
    expect(canEditCareTaskDetails('Cancelled')).toBe(false);

    // Reschedule is strictly permitted only in Scheduled status per BE CareTask.Reschedule
    expect(canRescheduleCareTask('Scheduled')).toBe(true);
    expect(canRescheduleCareTask('InProgress')).toBe(false);
    expect(canRescheduleCareTask('Completed')).toBe(false);
    expect(canRescheduleCareTask('Verified')).toBe(false);
    expect(canRescheduleCareTask('Cancelled')).toBe(false);

    expect(canCancelCareTask('Scheduled')).toBe(true);
    expect(canCancelCareTask('InProgress')).toBe(true);
    expect(canCancelCareTask('Completed')).toBe(false);
    expect(canCancelCareTask('Verified')).toBe(false);
    expect(canCancelCareTask('Cancelled')).toBe(false);

    expect(canUpdateCareTaskNotes('Scheduled')).toBe(true);
    expect(canUpdateCareTaskNotes('InProgress')).toBe(true);
    expect(canUpdateCareTaskNotes('Completed')).toBe(true);
    expect(canUpdateCareTaskNotes('Verified')).toBe(false);
    expect(canUpdateCareTaskNotes('Cancelled')).toBe(false);
  });

  it('validates planned quantities (4 decimals max, > 0) and rejects duplicate inventory items', () => {
    expect(isValidPlannedQuantity(1.2345)).toBe(true);
    expect(isValidPlannedQuantity(0)).toBe(false);
    expect(isValidPlannedQuantity(-1)).toBe(false);
    expect(isValidPlannedQuantity(1.23456)).toBe(false);
    expect(isValidPlannedQuantity(1e14)).toBe(false);

    const dupes = findDuplicateInventoryItemIds([item1Id, item2Id, item1Id]);
    expect(dupes.has(item1Id)).toBe(true);
    expect(dupes.has(item2Id)).toBe(false);

    const fb = new FormBuilder().nonNullable;
    let seq = 0;
    const array = buildPlannedResourcesFormArray(
      fb,
      [
        { uid: 'r1', inventoryItemId: item1Id, plannedQuantity: 2.5 },
        { uid: 'r2', inventoryItemId: item1Id, plannedQuantity: 1.12345 },
      ],
      () => `r-${++seq}`,
    );

    expect(array.at(0).controls.inventoryItemId.hasError('duplicateInventoryItem')).toBe(true);
    expect(array.at(1).controls.inventoryItemId.hasError('duplicateInventoryItem')).toBe(true);
    expect(array.at(1).controls.plannedQuantity.hasError('invalidQuantity')).toBe(true);
    expect(plannedQuantityValidator(array.at(0).controls.plannedQuantity)).toBeNull();

    const extracted = extractPlannedResourcesAndSnapshot(array);
    expect(extracted.snapshot).toEqual([{ uid: 'r1' }, { uid: 'r2' }]);
    expect(extracted.items).toHaveLength(2);
  });

  it('clears inactive targetScope fields in CreateRoutineCareTaskRequestDto and validates SpecificPlants', () => {
    const fb = new FormBuilder().nonNullable;
    const plantCtrl = fb.control<string[]>([], [nonEmptyUniquePlantIdsValidator]);
    expect(plantCtrl.hasError('required')).toBe(true);

    plantCtrl.setValue([plant1Id, plant1Id]);
    expect(plantCtrl.hasError('duplicatePlantIds')).toBe(true);

    plantCtrl.setValue([plant1Id, plant2Id]);
    expect(plantCtrl.valid).toBe(true);

    const zonePayload = toCreateRoutineCareTaskRequest({
      cropSeasonId: seasonId,
      cropSeasonStageId: stage1Id,
      expectedCareId: care1Id,
      targetScope: 'Zone',
      targetZoneId: zoneId,
      targetRowId: rowId,
      targetPlantId: plant1Id,
      specificPlantIds: [plant1Id],
      executionDate: new Date(2026, 10, 28),
      executionMethod: 'Personal',
      workInstructions: '  Water thoroughly  ',
      notes: '   ',
      plannedResources: [],
    });
    expect(zonePayload.targetZoneId).toBe(zoneId);
    expect(zonePayload.targetRowId).toBeNull();
    expect(zonePayload.targetPlantId).toBeNull();
    expect(zonePayload.specificPlantIds).toBeNull();
    expect(zonePayload.executionDate).toBe('2026-11-28');
    expect(zonePayload.workInstructions).toBe('Water thoroughly');
    expect(zonePayload.notes).toBeNull();

    const rowPayload = toCreateRoutineCareTaskRequest({
      cropSeasonId: seasonId,
      cropSeasonStageId: stage1Id,
      expectedCareId: null,
      targetScope: 'Row',
      targetZoneId: zoneId,
      targetRowId: rowId,
      targetPlantId: plant1Id,
      specificPlantIds: [plant1Id],
      executionDate: new Date(2026, 10, 28),
      executionMethod: 'Worker',
      workInstructions: '',
      notes: 'Note',
      plannedResources: [{ inventoryItemId: item1Id, plannedQuantity: 3 }],
    });
    expect(rowPayload.targetZoneId).toBeNull();
    expect(rowPayload.targetRowId).toBe(rowId);
    expect(rowPayload.targetPlantId).toBeNull();
    expect(rowPayload.specificPlantIds).toBeNull();

    const specificPayload = toCreateRoutineCareTaskRequest({
      cropSeasonId: seasonId,
      cropSeasonStageId: stage1Id,
      expectedCareId: null,
      targetScope: 'SpecificPlants',
      targetZoneId: zoneId,
      targetRowId: rowId,
      targetPlantId: plant1Id,
      specificPlantIds: [plant1Id, plant2Id, plant1Id],
      executionDate: new Date(2026, 10, 28),
      executionMethod: 'Personal',
      workInstructions: '',
      notes: '',
      plannedResources: [],
    });
    expect(specificPayload.targetZoneId).toBe(zoneId);
    expect(specificPayload.targetRowId).toBeNull();
    expect(specificPayload.targetPlantId).toBeNull();
    expect(specificPayload.specificPlantIds).toEqual([plant1Id, plant2Id]);
  });

  it('maps row/plant lookups, merges retired inventory/selected plants, and builds mutation payloads', () => {
    const rows = toPlantingRowLookupOptions([
      { id: rowId, zoneId, rowCode: 'R01', rowName: 'Row 1' },
    ]);
    expect(rows[0]?.label).toBe('R01 · Row 1');

    const plantDto: MapSearchPlantDto = {
      id: plant1Id,
      zoneId,
      rowId,
      positionId: '99999999-9999-4999-8999-999999999999',
      positionCode: 12,
      varietyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      varietyCode: 'RI6',
      varietyName: 'Ri6 Durian',
      rowCode: 'R01',
      zoneCode: 'Z1',
      lifecycleStatus: 'Active',
      plantingDate: '2025-01-01',
      statusEffectiveDate: '2025-01-01',
      location: { type: 'Point', coordinates: [106, 10] },
    };
    const plantOpts = toPlantLookupOptions([plantDto]);
    expect(plantOpts[0]?.label).toBe('#12 · Ri6 Durian (R01 / Z1)');

    const mergedPlants = mergeSelectedPlantOptions([], plantOpts, zoneId);
    expect(mergedPlants).toHaveLength(1);
    expect(mergeSelectedPlantOptions([], plantOpts, 'other-zone')).toEqual([]);

    const retiredRes: ResourceDto = {
      inventoryItemId: item2Id,
      inventoryItemName: 'Old Fertilizer',
      itemType: 'ConsumableMaterial',
      plannedQuantity: 5,
      reservedQuantity: 5,
      isShortage: false,
      shortageQuantity: 0,
      unitName: 'kg',
    };
    const mergedInv = mergeTaskInventoryItemOptions(
      [{ id: item1Id, name: 'NPK', stockUnitName: 'kg', label: 'NPK (kg)' }],
      [retiredRes],
    );
    expect(mergedInv).toHaveLength(2);
    expect(mergedInv[1]?.retired).toBe(true);

    expect(
      toUpdateCareTaskDetailsRequest({
        executionMethod: 'Worker',
        workInstructions: '  Check leaves  ',
        notes: '  ',
        plannedResources: [],
        rowVersion: 'rv-1',
      }),
    ).toEqual({
      executionMethod: 'Worker',
      workInstructions: 'Check leaves',
      notes: null,
      plannedResources: [],
      rowVersion: 'rv-1',
    });

    expect(toUpdateCareTaskNotesRequest('  Updated  ', 'rv-2')).toEqual({
      notes: 'Updated',
      rowVersion: 'rv-2',
    });

    expect(toRescheduleCareTaskRequest(new Date(2026, 11, 5), '  Rain  ', 'rv-3')).toEqual({
      newExecutionDate: '2026-12-05',
      reason: 'Rain',
      rowVersion: 'rv-3',
    });

    expect(toCancelCareTaskRequest('  Weather issue  ', 'rv-4')).toEqual({
      cancellationReason: 'Weather issue',
      rowVersion: 'rv-4',
    });

    expect(resolveCareTaskStatusDisplay('Completed').severity).toBe('warn');
    expect(resolveCareTaskTypeDisplay('Corrective').severity).toBe('warn');
  });

  it('builds CareSchedule timeline queries, multi-token lists, and ExpectedCare deep-link query params (UC-051)', () => {
    const emptyFilters = {
      cropSeasonId: null,
      zoneId: null,
      stageId: null,
      careType: null,
      statuses: [],
      operationalStates: [],
      fromDate: null,
      toDate: null,
    } as const;
    expect(hasActiveCareScheduleFilters(emptyFilters)).toBe(false);
    expect(buildOrchardCareScheduleQuery('orch-1', emptyFilters, 0, 12)).toEqual({
      orchardId: 'orch-1',
      pageNumber: 1,
      pageSize: 12,
    });

    const activeFilters = {
      cropSeasonId: seasonId,
      zoneId,
      stageId: stage1Id,
      careType: 'Recurring',
      statuses: ['Scheduled', 'Planned'],
      operationalStates: ['Overdue', 'Due'],
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    } as const;
    expect(hasActiveCareScheduleFilters(activeFilters)).toBe(true);
    expect(buildCropSeasonCareScheduleQuery(seasonId, activeFilters, 1, 25)).toEqual({
      cropSeasonId: seasonId,
      zoneId,
      stageId: stage1Id,
      careType: 'Recurring',
      status: 'Scheduled,Planned',
      operationalState: 'Overdue,Due',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
      pageNumber: 2,
      pageSize: 25,
    });

    expect(isExpectedCareScheduleItem({ itemKind: 'ExpectedCare', status: 'Planned' })).toBe(true);
    expect(isExpectedCareScheduleItem({ itemKind: 'CareTask', status: 'Scheduled' })).toBe(false);

    expect(
      buildCreateTaskQueryFromExpectedCare({
        id: 'exp-1',
        itemKind: 'ExpectedCare',
        status: 'Planned',
        cropSeasonId: seasonId,
        cropSeasonStageId: stage1Id,
        expectedCareId: 'exp-1',
      }),
    ).toEqual({
      cropSeasonId: seasonId,
      cropSeasonStageId: stage1Id,
      expectedCareId: 'exp-1',
    });

    expect(resolveCareScheduleStatusDisplay('Planned')).toEqual({
      labelKey: 'Planned',
      severity: 'secondary',
    });
    expect(resolveOperationalStateDisplay('Overdue')).toEqual({
      labelKey: 'Overdue',
      severity: 'danger',
    });
    expect(resolveOperationalStateDisplay('WaitingVerification')).toEqual({
      labelKey: 'Waiting verification',
      severity: 'warn',
    });
  });
});
