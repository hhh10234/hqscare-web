import { FormBuilder } from '@angular/forms';
import { HttpHeaders } from '@angular/common/http';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { MapSearchPlantResponse as MapSearchPlantDto } from '@api/models/map-search-plant-response';
import { ResourceResponse as ResourceDto } from '@api/models/resource-response';
import {
  buildCareTasksPagedQuery,
  buildCreateTaskQueryFromExpectedCare,
  buildCropSeasonCareScheduleQuery,
  buildOrchardCareScheduleQuery,
  buildPlannedResourcesFormArray,
  buildVerifyResourceFormGroup,
  canCancelCareTask,
  canCompleteCareTask,
  canEditCareTaskDetails,
  canManageWorkerInvitation,
  canRequestCareTaskRework,
  canRescheduleCareTask,
  canStartCareTask,
  canUpdateCareTaskNotes,
  canUploadCareTaskPhoto,
  canVerifyCareTask,
  consumableActualQuantityValidator,
  extractCropSeasonStageOptions,
  extractExpectedCareOptions,
  extractPlannedResourcesAndSnapshot,
  extractTaskRowVersionFromRejoinResponse,
  findDuplicateInventoryItemIds,
  formatCareTaskCalendarDate,
  formatFileSizeBytes,
  generatePhotoIdempotencyKey,
  hasActiveCareScheduleFilters,
  isCalendarDateNotFutureVietnam,
  isCalendarDateNotInPastVietnam,
  isExpectedCareScheduleItem,
  isFromDateOnOrBeforeToDate,
  isPendingWorkerRejoinRequest,
  isPlannedQuantityOverAvailable,
  isValidPlannedQuantity,
  isValidVerificationLaborCost,
  mergeSelectedPlantOptions,
  mergeTaskInventoryItemOptions,
  nonEmptyUniquePlantIdsValidator,
  plannedQuantityValidator,
  reconcileToolQuantitiesValidator,
  resolveCareScheduleStatusDisplay,
  resolveCareTaskStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveEffectiveAvailableQuantity,
  resolveOperationalStateDisplay,
  resolvePhotoAcceptContentType,
  resolveRejoinSeatClassLabelKey,
  resolveRejoinStatusDisplay,
  resolveReservationStatusLabelKey,
  toCancelCareTaskRequest,
  toCompleteCareTaskRequest,
  toCreateRoutineCareTaskRequest,
  todayVietnamCalendarDate,
  toPlantingRowLookupOptions,
  toPlantLookupOptions,
  toRequestReworkRequest,
  toRescheduleCareTaskRequest,
  toReservedQuantityByItem,
  toUpdateCareTaskDetailsRequest,
  toUpdateCareTaskNotesRequest,
  toVerifyCareTaskRequest,
  toWorkerCandidateOptions,
  validatePhotoUploadFile,
  verificationLaborCostValidator,
  wholeNonNegativeToolQuantityValidator,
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
    const rows = toPlantingRowLookupOptions([{ id: rowId, zoneId, rowName: 'Row 1' }]);
    expect(rows[0]?.label).toBe('Row 1');

    const plantDto: MapSearchPlantDto = {
      id: plant1Id,
      zoneId,
      rowId,
      positionId: '99999999-9999-4999-8999-999999999999',
      positionCode: 12,
      varietyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      varietyName: 'Ri6 Durian',
      rowName: 'Row 1',
      zoneName: 'Zone A',
      lifecycleStatus: 'Active',
      plantingDate: '2025-01-01',
      statusEffectiveDate: '2025-01-01',
      location: { type: 'Point', coordinates: [106, 10] },
    };
    const plantOpts = toPlantLookupOptions([plantDto]);
    expect(plantOpts[0]?.label).toBe('#12 · Ri6 Durian (Row 1 / Zone A)');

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

  it('evaluates execution, rework, verify, and worker invitation permissions by status and method', () => {
    expect(canStartCareTask('Scheduled')).toBe(true);
    expect(canStartCareTask('InProgress')).toBe(false);
    expect(canUploadCareTaskPhoto('InProgress')).toBe(true);
    expect(canUploadCareTaskPhoto('Scheduled')).toBe(false);
    expect(canCompleteCareTask('InProgress')).toBe(true);
    expect(canCompleteCareTask('Completed')).toBe(false);
    expect(canRequestCareTaskRework('Completed')).toBe(true);
    expect(canRequestCareTaskRework('InProgress')).toBe(false);
    expect(canVerifyCareTask('Completed')).toBe(true);
    expect(canVerifyCareTask('Verified')).toBe(false);
    expect(canManageWorkerInvitation('Scheduled', 'Worker')).toBe(true);
    expect(canManageWorkerInvitation('InProgress', 'Worker')).toBe(true);
    expect(canManageWorkerInvitation('Completed', 'Worker')).toBe(false);
    expect(canManageWorkerInvitation('Scheduled', 'Personal')).toBe(false);
  });

  it('validates completion photo MIME type, empty files, 10MB cap, and idempotency keys (UC-057)', () => {
    const validJpeg = new File([new Uint8Array(1024)], 'photo.jpg', { type: 'image/jpeg' });
    expect(validatePhotoUploadFile(validJpeg)).toEqual({
      valid: true,
      contentType: 'image/jpeg',
    });

    const fallbackWebp = new File([new Uint8Array(512)], 'photo.WEBP', { type: '' });
    expect(validatePhotoUploadFile(fallbackWebp)).toEqual({
      valid: true,
      contentType: 'image/webp',
    });

    const emptyFile = new File([], 'empty.png', { type: 'image/png' });
    expect(validatePhotoUploadFile(emptyFile)).toEqual({
      valid: false,
      reason: 'empty',
      errorKey: 'The selected photo file is empty.',
    });

    const gifFile = new File([new Uint8Array(256)], 'anim.gif', { type: 'image/gif' });
    expect(validatePhotoUploadFile(gifFile)).toEqual({
      valid: false,
      reason: 'unsupportedType',
      errorKey: 'Only static JPEG, PNG, and WEBP photos are supported.',
    });

    const oversized = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(oversized, 'size', { value: 10_000_001 });
    expect(validatePhotoUploadFile(oversized)).toEqual({
      valid: false,
      reason: 'tooLarge',
      errorKey: 'Selected photo exceeds the maximum allowed size of 10 MB.',
    });

    expect(resolvePhotoAcceptContentType('image/png')).toBe('image/png');
    expect(resolvePhotoAcceptContentType('image/webp')).toBe('image/webp');
    expect(resolvePhotoAcceptContentType('application/octet-stream')).toBe('image/jpeg');
    expect(formatFileSizeBytes(512)).toBe('512 B');
    expect(formatFileSizeBytes(2048)).toBe('2 KB');
    expect(formatFileSizeBytes(2 * 1024 * 1024)).toBe('2.0 MB');

    const key1 = generatePhotoIdempotencyKey();
    const key2 = generatePhotoIdempotencyKey();
    expect(key1).toMatch(/^[0-9a-f-]{36}$/i);
    expect(key2).not.toBe(key1);
  });

  it('builds complete/rework/verify payloads and reconciles tool & consumable quantities (UC-057, UC-058)', () => {
    expect(toCompleteCareTaskRequest(['p1', 'p1', 'p2'], '  Done cleanly  ', 'rv-1')).toEqual({
      photoAttachmentIds: ['p1', 'p2'],
      completionNotes: 'Done cleanly',
      rowVersion: 'rv-1',
    });
    expect(toRequestReworkRequest('  Retake photo  ', 'rv-2')).toEqual({
      reworkReason: 'Retake photo',
      rowVersion: 'rv-2',
    });

    // Vietnam UTC+7 boundary: 2026-11-26T18:00:00Z is 2026-11-27 01:00+07
    const vnNow = new Date('2026-11-26T18:00:00.000Z');
    expect(isCalendarDateNotFutureVietnam(new Date(2026, 10, 27), vnNow)).toBe(true);
    expect(isCalendarDateNotFutureVietnam(new Date(2026, 10, 28), vnNow)).toBe(false);

    expect(isValidVerificationLaborCost(0)).toBe(true);
    expect(isValidVerificationLaborCost(150000.25)).toBe(true);
    expect(isValidVerificationLaborCost(-1)).toBe(false);
    expect(isValidVerificationLaborCost(12.345)).toBe(false);

    const nnfb = new FormBuilder().nonNullable;
    const laborCtrl = nnfb.control<number | null>(10.123, [verificationLaborCostValidator]);
    expect(laborCtrl.errors).toEqual({ invalidLaborCost: true });
    laborCtrl.setValue(10.12);
    expect(laborCtrl.errors).toBeNull();

    const matCtrl = nnfb.control<number | null>(1.12345, [consumableActualQuantityValidator]);
    expect(matCtrl.errors).toEqual({ invalidQuantity: true });
    matCtrl.setValue(0);
    expect(matCtrl.errors).toBeNull();

    const toolCountCtrl = nnfb.control<number | null>(1.5, [wholeNonNegativeToolQuantityValidator]);
    expect(toolCountCtrl.errors).toEqual({ invalidToolQuantity: true });

    const materialGroup = buildVerifyResourceFormGroup(nnfb, {
      inventoryItemId: item1Id,
      inventoryItemName: 'Fertilizer',
      itemType: 'ConsumableMaterial',
      unitName: 'kg',
      plannedQuantity: 5,
      reservedQuantity: 5,
      isShortage: false,
      shortageQuantity: 0,
    });
    expect(materialGroup.valid).toBe(true);

    const toolGroup = buildVerifyResourceFormGroup(nnfb, {
      inventoryItemId: item2Id,
      inventoryItemName: 'Pruning Shears',
      itemType: 'ReusableTool',
      unitName: 'pcs',
      plannedQuantity: 4,
      reservedQuantity: 4,
      isShortage: false,
      shortageQuantity: 0,
    });
    expect(toolGroup.valid).toBe(true);
    toolGroup.controls.returnedQuantity.setValue(2);
    toolGroup.controls.damagedQuantity.setValue(1);
    toolGroup.controls.lostQuantity.setValue(0);
    expect(toolGroup.hasError('toolQuantityMismatch')).toBe(true);
    toolGroup.controls.lostQuantity.setValue(1);
    expect(toolGroup.hasError('toolQuantityMismatch')).toBe(false);

    const standaloneGroup = nnfb.group(
      {
        returnedQuantity: [1],
        damagedQuantity: [1],
        lostQuantity: [0],
      },
      { validators: [reconcileToolQuantitiesValidator(3)] },
    );
    expect(standaloneGroup.hasError('toolQuantityMismatch')).toBe(true);

    const verifyPayload = toVerifyCareTaskRequest({
      actualVerifiedDate: new Date(2026, 10, 27),
      totalLaborCost: 250000,
      rows: [materialGroup.getRawValue(), toolGroup.getRawValue()],
      rowVersion: 'rv-5',
    });
    expect(verifyPayload).toEqual({
      actualVerifiedDate: '2026-11-27',
      totalLaborCost: 250000,
      rowVersion: 'rv-5',
      resourceVerifications: [
        {
          inventoryItemId: item1Id,
          actualQuantityUsed: 5,
          returnedQuantity: null,
          damagedQuantity: null,
          lostQuantity: null,
        },
        {
          inventoryItemId: item2Id,
          actualQuantityUsed: null,
          returnedQuantity: 2,
          damagedQuantity: 1,
          lostQuantity: 1,
        },
      ],
    });
  });

  it('extracts X-Task-RowVersion header even when rejoin items are empty and maps worker options (UC-056)', () => {
    const emptyItemsHeaders = new HttpHeaders({ 'X-Task-RowVersion': 'rv-hdr-99' });
    expect(extractTaskRowVersionFromRejoinResponse(emptyItemsHeaders, [], 'rv-fallback')).toBe(
      'rv-hdr-99',
    );
    expect(
      extractTaskRowVersionFromRejoinResponse(
        new HttpHeaders(),
        [
          {
            requestId: 'req-1',
            requestedName: 'Lan',
            requestedPhone: '0901234567',
            status: 'Pending',
            seatClass: 'Standard',
            createdAt: '2026-11-27T01:00:00Z',
            expiresAt: '2026-11-27T01:15:00Z',
            requestRowVersion: 'rrv-1',
            taskRowVersion: 'rv-item-2',
          },
        ],
        'rv-fallback',
      ),
    ).toBe('rv-item-2');
    expect(extractTaskRowVersionFromRejoinResponse(new HttpHeaders(), [], 'rv-fallback')).toBe(
      'rv-fallback',
    );

    expect(
      isPendingWorkerRejoinRequest({
        requestId: 'req-1',
        requestedName: 'Lan',
        requestedPhone: '0901234567',
        status: 'Pending',
        seatClass: 'OwnerReserved',
        createdAt: '2026-11-27T01:00:00Z',
        expiresAt: '2026-11-27T01:15:00Z',
        requestRowVersion: 'rrv-1',
        taskRowVersion: 'rv-1',
      }),
    ).toBe(true);
    expect(resolveRejoinStatusDisplay('Pending')).toEqual({
      labelKey: 'Pending approval',
      severity: 'warn',
    });
    expect(resolveRejoinSeatClassLabelKey('OwnerReserved')).toBe('Owner-reserved seat');
    expect(resolveReservationStatusLabelKey('Reserved')).toBe('Active reservation');

    const candidates = toWorkerCandidateOptions({
      taskId: seasonId,
      taskType: 'RoutineCare',
      status: 'InProgress',
      executionMethod: 'Worker',
      executionDate: '2026-11-27',
      startedAt: '2026-11-27T01:00:00Z',
      completedAt: null,
      verifiedAt: null,
      totalLaborCost: 120000,
      laborCostNote: null,
      rowVersion: 'rv-1',
      workers: [
        {
          workerId: plant1Id,
          name: 'Nguyen Van An',
          joinedAt: '2026-11-27T01:00:00Z',
          completedAt: null,
        },
        {
          workerId: plant1Id,
          name: 'Nguyen Van An',
          joinedAt: '2026-11-27T01:00:00Z',
          completedAt: null,
        },
      ],
    });
    expect(candidates).toHaveLength(1);
    expect(candidates[0].label).toContain('Nguyen Van An');
  });

  describe('toReservedQuantityByItem', () => {
    it('indexes reserved quantity by inventory item id for materials and tools', () => {
      const material: ResourceDto = {
        inventoryItemId: 'mat-1',
        inventoryItemName: 'NPK',
        itemType: 'ConsumableMaterial',
        plannedQuantity: 5,
        reservedQuantity: 5,
        isShortage: false,
        shortageQuantity: 0,
        unitName: 'kg',
      };
      const tool: ResourceDto = {
        inventoryItemId: 'tool-1',
        inventoryItemName: 'Sprayer',
        itemType: 'ReusableTool',
        plannedQuantity: 3,
        reservedQuantity: 2,
        isShortage: true,
        shortageQuantity: 1,
        unitName: 'pcs',
      };

      const map = toReservedQuantityByItem([material, tool]);
      expect(map.size).toBe(2);
      expect(map.get('mat-1')).toBe(5);
      expect(map.get('tool-1')).toBe(2);
    });

    it('returns an empty map when resources are not loaded', () => {
      expect(toReservedQuantityByItem(undefined).size).toBe(0);
    });
  });

  describe('resolveEffectiveAvailableQuantity', () => {
    it('returns the available quantity when creating a task', () => {
      expect(
        resolveEffectiveAvailableQuantity(
          {
            id: 'mat-1',
            name: 'NPK',
            stockUnitName: 'kg',
            label: 'NPK (kg)',
            availableQuantity: 12.5,
          },
          0,
        ),
      ).toBe(12.5);
    });

    it('adds the quantity reserved by this task when editing', () => {
      expect(
        resolveEffectiveAvailableQuantity(
          {
            id: 'mat-1',
            name: 'NPK',
            stockUnitName: 'kg',
            label: 'NPK (kg)',
            availableQuantity: 2,
          },
          3,
        ),
      ).toBe(5);
    });

    it('rounds to 4 decimal places', () => {
      expect(
        resolveEffectiveAvailableQuantity(
          {
            id: 'mat-1',
            name: 'NPK',
            stockUnitName: 'kg',
            label: 'NPK (kg)',
            availableQuantity: 0.1,
          },
          0.2,
        ),
      ).toBe(0.3);
    });

    it('keeps negative availability in the sum', () => {
      expect(
        resolveEffectiveAvailableQuantity(
          {
            id: 'mat-1',
            name: 'NPK',
            stockUnitName: 'kg',
            label: 'NPK (kg)',
            availableQuantity: -1,
          },
          3,
        ),
      ).toBe(2);
    });

    it('returns null when the option or its available quantity is unknown', () => {
      expect(resolveEffectiveAvailableQuantity(undefined, 3)).toBeNull();
      expect(
        resolveEffectiveAvailableQuantity(
          {
            id: 'mat-1',
            name: 'NPK',
            stockUnitName: 'kg',
            label: 'NPK (kg)',
          },
          3,
        ),
      ).toBeNull();
    });
  });

  describe('isPlannedQuantityOverAvailable', () => {
    it('warns when the planned quantity is greater than available', () => {
      expect(isPlannedQuantityOverAvailable(5, 4)).toBe(true);
    });

    it('does not warn when the planned quantity equals available', () => {
      expect(isPlannedQuantityOverAvailable(4, 4)).toBe(false);
    });

    it('does not warn when either value is unknown or not finite', () => {
      expect(isPlannedQuantityOverAvailable(null, 4)).toBe(false);
      expect(isPlannedQuantityOverAvailable(5, null)).toBe(false);
      expect(isPlannedQuantityOverAvailable(Number.NaN, 4)).toBe(false);
    });
  });
});
