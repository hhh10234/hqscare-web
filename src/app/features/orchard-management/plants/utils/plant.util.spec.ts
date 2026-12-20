import { FormControl } from '@angular/forms';
import { PlantDetailResponse as PlantDetailDto } from '@api/models/plant-detail-response';
import { PlantPositionHistoryResponse as PlantPositionHistoryDto } from '@api/models/plant-position-history-response';
import {
  buildPlantSearchParams,
  findLatestEndedPlant,
  formatPlantZoneRowLabel,
  isCalendarDateNotInFutureVietnam,
  isDateWithinInclusiveBounds,
  isPlantTerminalLocked,
  mergePlantVarietyOptions,
  readOptionalStringField,
  resolvePlantLifecycleDisplay,
  resolvePositionReplaceBranch,
  selectedPositionIdsValidator,
  toChangePlantStatusRequest,
  toPlantPositionOptions,
  toRegisterPlantsRequest,
  toReplacePlantRequest,
  toUpdatePlantInformationRequest,
} from './plant.util';

describe('plant.util', () => {
  const zoneId = '11111111-1111-4111-8111-111111111111';
  const rowId = '22222222-2222-4222-8222-222222222222';
  const pos1Id = '33333333-3333-4333-8333-333333333331';
  const pos2Id = '33333333-3333-4333-8333-333333333332';
  const varietyId = '44444444-4444-4444-8444-444444444444';
  const plantId = '55555555-5555-4555-8555-555555555555';

  it('guards future calendar dates in Vietnam UTC+7 and inclusive date bounds', () => {
    // 2026-11-26T17:30:00Z = 2026-11-27 00:30 UTC+7
    const vnNov27 = new Date('2026-11-26T17:30:00Z');
    expect(isCalendarDateNotInFutureVietnam(new Date(2026, 10, 27), vnNov27)).toBe(true);
    expect(isCalendarDateNotInFutureVietnam(new Date(2026, 10, 28), vnNov27)).toBe(false);
    expect(isCalendarDateNotInFutureVietnam(null, vnNov27)).toBe(true);

    expect(isDateWithinInclusiveBounds(new Date(2026, 10, 15), '2026-11-10', '2026-11-20')).toBe(
      true,
    );
    expect(isDateWithinInclusiveBounds(new Date(2026, 10, 9), '2026-11-10', '2026-11-20')).toBe(
      false,
    );
    expect(isDateWithinInclusiveBounds(new Date(2026, 10, 21), '2026-11-10', '2026-11-20')).toBe(
      false,
    );
  });

  it('builds orchardMapSearch params scoped to Plant and defaults LifecycleStatuses when all criteria are empty', () => {
    expect(
      buildPlantSearchParams({
        zoneId: null,
        rowId: null,
        lifecycleStatuses: [],
        searchTerm: '   ',
      }),
    ).toEqual({
      ObjectTypes: ['Plant'],
      LifecycleStatuses: ['Active', 'Dead', 'Removed', 'Ended'],
    });

    expect(
      buildPlantSearchParams({
        zoneId,
        rowId: null,
        lifecycleStatuses: [],
        searchTerm: '   ',
      }),
    ).toEqual({
      ObjectTypes: ['Plant'],
      ZoneId: zoneId,
    });

    expect(
      buildPlantSearchParams({
        zoneId,
        rowId,
        fruitTypeId: 'ft-1',
        varietyId,
        lifecycleStatuses: ['Active', 'Removed'],
        searchTerm: '  Ri6  ',
      }),
    ).toEqual({
      ObjectTypes: ['Plant'],
      ZoneId: zoneId,
      RowId: rowId,
      FruitTypeId: 'ft-1',
      VarietyId: varietyId,
      LifecycleStatuses: ['Active', 'Removed'],
      SearchTerm: 'Ri6',
    });

    expect(
      buildPlantSearchParams({
        zoneId: null,
        rowId: null,
        fruitTypeId: '  ft-only  ',
        varietyId: null,
        lifecycleStatuses: [],
        searchTerm: '   ',
      }),
    ).toEqual({
      ObjectTypes: ['Plant'],
      FruitTypeId: 'ft-only',
    });
  });

  it('sorts row positions ascending by positionCode and formats occupancy labels', () => {
    const options = toPlantPositionOptions([
      {
        id: pos2Id,
        positionCode: 5,
        hasPlant: true,
        rowVersion: 'rv-2',
        coordinates: { latitude: 10, longitude: 106 },
      },
      {
        id: pos1Id,
        positionCode: 2,
        hasPlant: false,
        rowVersion: 'rv-1',
        coordinates: { latitude: 10, longitude: 106 },
      },
    ]);
    expect(options.map((o) => o.id)).toEqual([pos1Id, pos2Id]);
    expect(options[0]?.hasPlant).toBe(false);
    expect(options[0]?.label).toBe('#2 · Empty');
    expect(options[1]?.hasPlant).toBe(true);
    expect(options[1]?.label).toBe('#5 · Occupied');
  });

  it('validates SelectedPositions non-empty, unique, and max 500 elements', () => {
    const validator = selectedPositionIdsValidator(3);
    const ctrl = new FormControl<string[]>([], { nonNullable: true, validators: [validator] });
    expect(ctrl.errors).toEqual({ required: true });

    ctrl.setValue([pos1Id, pos1Id]);
    expect(ctrl.errors).toEqual({ duplicatePositionIds: true });

    ctrl.setValue([pos1Id, pos2Id, 'a', 'b']);
    expect(ctrl.errors).toEqual({ maxPositionsExceeded: true });

    ctrl.setValue([pos1Id, pos2Id]);
    expect(ctrl.errors).toBeNull();
  });

  it('enforces mutual exclusion in toRegisterPlantsRequest for AllEmptyInRow vs SelectedPositions and Active vs Terminal initialStatus', () => {
    const emptyModePayload = toRegisterPlantsRequest({
      mode: 'AllEmptyInRow',
      zoneId,
      rowId,
      positionIds: [pos1Id],
      varietyId,
      plantingDate: new Date(2026, 10, 10),
      initialStatus: 'Active',
      statusEffectiveDate: new Date(2026, 10, 12),
      statusReason: 'Should be nulled',
      notes: '  Initial batch  ',
      confirmRemaining: true,
      confirmationSnapshotToken: 'stale-token',
    });

    expect(emptyModePayload).toEqual({
      mode: 'AllEmptyInRow',
      zoneId,
      rowId,
      positionIds: null,
      confirmRemaining: false,
      confirmationSnapshotToken: null,
      varietyId,
      plantingDate: '2026-11-10',
      initialStatus: 'Active',
      statusEffectiveDate: null,
      statusReason: null,
      notes: 'Initial batch',
    });

    const selectedModePayload = toRegisterPlantsRequest({
      mode: 'SelectedPositions',
      zoneId,
      rowId,
      positionIds: [pos1Id, pos2Id, pos1Id],
      varietyId,
      plantingDate: new Date(2026, 10, 10),
      initialStatus: 'Dead',
      statusEffectiveDate: new Date(2026, 10, 15),
      statusReason: '  Storm damage  ',
      notes: '   ',
      confirmRemaining: true,
      confirmationSnapshotToken: 'snap-43',
    });

    expect(selectedModePayload).toEqual({
      mode: 'SelectedPositions',
      zoneId: null,
      rowId: null,
      positionIds: [pos1Id, pos2Id],
      confirmRemaining: true,
      confirmationSnapshotToken: 'snap-43',
      varietyId,
      plantingDate: '2026-11-10',
      initialStatus: 'Dead',
      statusEffectiveDate: '2026-11-15',
      statusReason: 'Storm damage',
      notes: null,
    });
  });

  it('merges fallback variety option for retired varieties and locks terminal plants', () => {
    const detail: PlantDetailDto = {
      id: plantId,
      isEnded: true,
      lifecycleStatus: 'Removed',
      plantingDate: '2026-01-10',
      statusEffectiveDate: '2026-06-01',
      statusReason: 'Replaced',
      notes: null,
      replacesPlantId: null,
      rowVersion: 'rv-1',
      varietyId,
      varietyName: 'Old Mango',
      location: {
        location: { type: 'Point', coordinates: [106, 10] },
        positionCode: 1,
        positionId: pos1Id,
        rowId,
        rowName: 'Row 1',
        zoneId,
        zoneName: 'Zone 1',
      },
      positionHistory: [],
      positionHistoryCount: 0,
      statusHistory: [],
      linkedHistory: {
        careTaskCount: 0,
        careTasks: [],
        correctiveTaskCount: 0,
        correctiveTasks: [],
        findingCount: 0,
        findings: [],
        harvestHistoryAvailable: false,
        inspectionCount: 0,
        inspections: [],
      },
    };

    expect(isPlantTerminalLocked(detail)).toBe(true);
    expect(isPlantTerminalLocked({ isEnded: false, lifecycleStatus: 'Active' })).toBe(false);
    expect(isPlantTerminalLocked({ isEnded: false, lifecycleStatus: 'Dead' })).toBe(true);

    const merged = mergePlantVarietyOptions(
      [{ id: 'other', name: 'Ri6', fruitTypeName: 'Durian', label: 'Ri6 (Durian)' }],
      detail,
    );
    expect(merged).toHaveLength(2);
    expect(merged[1]?.id).toBe(varietyId);
    expect(merged[1]?.label).toBe('Old Mango');
  });

  it('enforces Dead|Removed in toChangePlantStatusRequest and null rowVersion/currentPlantId in Branch B of toReplacePlantRequest', () => {
    expect(
      toUpdatePlantInformationRequest({
        varietyId,
        plantingDate: new Date(2026, 10, 5),
        notes: '  ',
        rowVersion: 'rv-1',
      }),
    ).toEqual({
      varietyId,
      plantingDate: '2026-11-05',
      notes: null,
      rowVersion: 'rv-1',
    });

    expect(
      toChangePlantStatusRequest({
        newStatus: 'Removed',
        effectiveDate: new Date(2026, 10, 20),
        reason: '  Fungal infection ',
        rowVersion: 'rv-2',
        confirmedOpenTasksVersion: 'tasks-v1',
      }),
    ).toEqual({
      newStatus: 'Removed',
      effectiveDate: '2026-11-20',
      reason: 'Fungal infection',
      rowVersion: 'rv-2',
      confirmedOpenTasksVersion: 'tasks-v1',
    });

    const branchA = toReplacePlantRequest({
      currentPlantId: plantId,
      rowVersion: 'rv-active',
      varietyId,
      plantingDate: new Date(2026, 10, 25),
      reason: '  Low yield ',
      confirmedOpenTasksVersion: 'ot-v2',
    });
    expect(branchA).toEqual({
      currentPlantId: plantId,
      rowVersion: 'rv-active',
      varietyId,
      plantingDate: '2026-11-25',
      reason: 'Low yield',
      confirmedOpenTasksVersion: 'ot-v2',
    });

    const branchB = toReplacePlantRequest({
      currentPlantId: null,
      rowVersion: 'should-be-ignored',
      varietyId,
      plantingDate: new Date(2026, 10, 25),
      reason: '   ',
      confirmedOpenTasksVersion: 'should-be-ignored',
    });
    expect(branchB).toEqual({
      currentPlantId: null,
      rowVersion: null,
      varietyId,
      plantingDate: '2026-11-25',
      reason: null,
      confirmedOpenTasksVersion: null,
    });
  });

  it('resolves position replace branch and latest ended plant regardless of history array order', () => {
    const emptyHistory: PlantPositionHistoryDto = {
      location: {
        location: { type: 'Point', coordinates: [106, 10] },
        positionCode: 1,
        positionId: pos1Id,
        rowId,
        rowName: 'Row 1',
        zoneId,
        zoneName: 'Zone 1',
      },
      plantCount: 0,
      plants: [],
    };
    expect(resolvePositionReplaceBranch(emptyHistory, null)).toEqual({ kind: 'emptyPosition' });

    const endedHistory: PlantPositionHistoryDto = {
      ...emptyHistory,
      plantCount: 2,
      plants: [
        {
          plantId: 'p-1',
          varietyId,
          varietyName: 'Variety 1',
          lifecycleStatus: 'Dead',
          plantingDate: '2024-01-01',
          statusEffectiveDate: '2025-03-10',
          statusReason: 'Dry',
          replacesPlantId: null,
        },
        {
          plantId: 'p-2',
          varietyId,
          varietyName: 'Variety 2',
          lifecycleStatus: 'Removed',
          plantingDate: '2025-04-01',
          statusEffectiveDate: '2026-08-15',
          statusReason: 'Root rot',
          replacesPlantId: 'p-1',
        },
      ],
    };
    expect(findLatestEndedPlant(endedHistory.plants)?.plantId).toBe('p-2');
    expect(resolvePositionReplaceBranch(endedHistory, null)).toEqual({
      kind: 'endedPosition',
      latestEndedEffectiveDate: '2026-08-15',
    });

    expect(resolvePlantLifecycleDisplay('Active')).toEqual({
      labelKey: 'Active plant',
      severity: 'success',
    });
  });

  it('reads optional string fields safely and formats zone/row name labels without stray separators', () => {
    const record: object = { zoneName: '  Trồng cam  ', empty: '   ', num: 42 };
    expect(readOptionalStringField(record, 'zoneName')).toBe('Trồng cam');
    expect(readOptionalStringField(record, 'empty')).toBe('');
    expect(readOptionalStringField(record, 'num')).toBe('');
    expect(readOptionalStringField(record, 'missing')).toBe('');

    expect(
      formatPlantZoneRowLabel({
        zoneName: 'Trồng cam',
        rowName: 'Cam lọa 1',
      }),
    ).toBe('Trồng cam / Cam lọa 1');
    expect(
      formatPlantZoneRowLabel({
        zoneName: '  Trồng cam  ',
        rowName: '   ',
      }),
    ).toBe('Trồng cam');
    expect(
      formatPlantZoneRowLabel({
        zoneName: null,
        rowName: 'Cam lọa 1',
      }),
    ).toBe('Cam lọa 1');
    expect(formatPlantZoneRowLabel({ zoneName: '', rowName: null })).toBe('');
  });
});
