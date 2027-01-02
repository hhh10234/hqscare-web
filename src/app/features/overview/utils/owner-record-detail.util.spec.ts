import { describe, expect, it } from 'vitest';
import { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models/safe-record-detail-response';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import {
  CANONICAL_INDICATORS,
  SAFE_RECORD_TYPES,
  validateSafeRecordDetail,
} from './owner-record-detail.util';

describe('owner-record-detail.util', () => {
  describe('constants', () => {
    it('defines 9 canonical indicators', () => {
      expect(CANONICAL_INDICATORS).toHaveLength(9);
      expect(CANONICAL_INDICATORS).toContain('TodayWork');
      expect(CANONICAL_INDICATORS).toContain('ActiveSeasons');
    });

    it('defines 5 safe record types', () => {
      expect(SAFE_RECORD_TYPES).toHaveLength(5);
      expect(SAFE_RECORD_TYPES).toEqual([
        'CareTask',
        'ExpectedCare',
        'Finding',
        'InventoryItem',
        'CropSeason',
      ]);
    });
  });

  describe('validateSafeRecordDetail', () => {
    it('returns null when detail is null, undefined, or not an object', () => {
      expect(validateSafeRecordDetail(null, 'CareTask', 'task-1')).toBeNull();
      expect(validateSafeRecordDetail(undefined, 'CareTask', 'task-1')).toBeNull();
      expect(validateSafeRecordDetail('not-an-object', 'CareTask', 'task-1')).toBeNull();
    });

    it('returns null when expectedType or expectedId is invalid', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Pruning Task',
        careTask: createCareTaskBranch('task-1', {
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: 'High',
          status: 'Scheduled',
          taskName: 'Pruning Task',
          totalLaborCost: 100000,
        }),
      };

      expect(validateSafeRecordDetail(dto, '', 'task-1')).toBeNull();
      expect(validateSafeRecordDetail(dto, 'InvalidType', 'task-1')).toBeNull();
      expect(validateSafeRecordDetail(dto, 'CareTask', '')).toBeNull();
      expect(validateSafeRecordDetail(dto, 'CareTask', '   ')).toBeNull();
    });

    it('rejects wrong but self-consistent payload (wrongbutselfconsistent)', () => {
      // Client expects CareTask / task-1, but payload is fully self-consistent ExpectedCare / care-2
      const selfConsistentOther: SafeRecordDetailDto = {
        recordId: 'care-2',
        recordType: 'ExpectedCare',
        status: 'Due',
        title: 'Seasonal Irrigation',
        expectedCare: {
          complianceStatus: 'Planned',
          dueWindowStart: '2026-11-08',
          dueWindowEnd: '2026-11-10',
          enforcementLevel: 'Mandatory',
          occurrenceNumber: 1,
          linkedCareTaskId: null,
          linkedCareTaskStatus: null,
          id: 'care-2',
          careType: 'Irrigation',
          cropSeasonId: 'season-1',
          expectedDate: '2026-11-09',
          stageName: 'Flowering',
        },
      };

      const result = validateSafeRecordDetail(selfConsistentOther, 'CareTask', 'task-1');
      expect(result).toBeNull();
    });

    it('rejects when outer recordType does not match expectedType', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'item-1',
        recordType: 'Finding',
        status: 'Open',
        title: 'Mite Finding',
        careTask: createCareTaskBranch('item-1', {
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: null,
          status: 'Scheduled',
          taskName: 'Task',
          totalLaborCost: null,
        }),
      };

      expect(validateSafeRecordDetail(dto, 'CareTask', 'item-1')).toBeNull();
    });

    it('rejects when outer recordId does not match expectedId', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'task-2',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Task',
        careTask: createCareTaskBranch('task-2', {
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: null,
          status: 'Scheduled',
          taskName: 'Task',
          totalLaborCost: null,
        }),
      };

      expect(validateSafeRecordDetail(dto, 'CareTask', 'task-1')).toBeNull();
    });

    it('rejects when inner branch id does not match expectedId', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Task',
        careTask: createCareTaskBranch('mismatched-inner-id', {
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: null,
          status: 'Scheduled',
          taskName: 'Task',
          totalLaborCost: null,
        }),
      };

      expect(validateSafeRecordDetail(dto, 'CareTask', 'task-1')).toBeNull();
    });

    it('rejects when branch object is missing or null (missingbranch)', () => {
      const dtoMissingBranch: SafeRecordDetailDto = {
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Task',
        careTask: null,
      };

      expect(validateSafeRecordDetail(dtoMissingBranch, 'CareTask', 'task-1')).toBeNull();
    });

    it('validates CareTask correctly', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Scheduled',
        title: 'Weeding',
        careTask: createCareTaskBranch('task-1', {
          executionDate: '2026-11-10',
          materialsCount: 2,
          priority: 'High',
          status: 'Scheduled',
          taskName: 'Weeding',
          totalLaborCost: 200000,
        }),
      };

      const result = validateSafeRecordDetail(dto, 'CareTask', 'task-1');
      expect(result).not.toBeNull();
      if (result && result.recordType === 'CareTask') {
        expect(result.recordType).toBe('CareTask');
        expect(result.recordId).toBe('task-1');
        expect(result.careTask.taskName).toBe('Weeding');
        expect(result.status).toBe('Scheduled');
        expect(result.title).toBe('Weeding');
      }
    });

    it('validates ExpectedCare correctly and handles missing branch', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'care-1',
        recordType: 'ExpectedCare',
        status: 'Due',
        title: 'Fertilization',
        expectedCare: {
          complianceStatus: 'Planned',
          dueWindowStart: '2026-11-11',
          dueWindowEnd: '2026-11-13',
          enforcementLevel: 'Mandatory',
          occurrenceNumber: 1,
          linkedCareTaskId: null,
          linkedCareTaskStatus: null,
          id: 'care-1',
          careType: 'Fertilization',
          cropSeasonId: 'season-1',
          expectedDate: '2026-11-12',
          stageName: 'Vegetative',
        },
      };

      const result = validateSafeRecordDetail(dto, 'ExpectedCare', 'care-1');
      expect(result).not.toBeNull();
      if (result && result.recordType === 'ExpectedCare') {
        expect(result.recordType).toBe('ExpectedCare');
        expect(result.expectedCare.careType).toBe('Fertilization');
      }

      // Branch null
      expect(
        validateSafeRecordDetail({ ...dto, expectedCare: null }, 'ExpectedCare', 'care-1'),
      ).toBeNull();
      // Branch id mismatch
      if (dto.expectedCare) {
        expect(
          validateSafeRecordDetail(
            { ...dto, expectedCare: { ...dto.expectedCare, id: 'wrong-id' } },
            'ExpectedCare',
            'care-1',
          ),
        ).toBeNull();
      }
    });

    it('validates Finding correctly and handles missing branch / id mismatch', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'find-1',
        recordType: 'Finding',
        status: 'Open',
        title: 'Stem borer detected',
        finding: {
          id: 'find-1',
          affectedScope: 'Zone A',
          description: 'Stem borer found on row 3',
          notes: 'Urgent treatment needed',
          observationDate: '2026-11-08',
          status: 'Open',
        },
      };

      const result = validateSafeRecordDetail(dto, 'Finding', 'find-1');
      expect(result).not.toBeNull();
      if (result && result.recordType === 'Finding') {
        expect(result.recordType).toBe('Finding');
        expect(result.finding.description).toBe('Stem borer found on row 3');
      }

      expect(validateSafeRecordDetail({ ...dto, finding: null }, 'Finding', 'find-1')).toBeNull();
      if (dto.finding) {
        expect(
          validateSafeRecordDetail(
            { ...dto, finding: { ...dto.finding, id: 'wrong-id' } },
            'Finding',
            'find-1',
          ),
        ).toBeNull();
      }
    });

    it('validates InventoryItem correctly and handles missing branch / id mismatch', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'inv-1',
        recordType: 'InventoryItem',
        status: 'InStock',
        title: 'NPK Fertilizer',
        inventoryItem: {
          id: 'inv-1',
          availableQuantity: 50,
          itemName: 'NPK Fertilizer',
          itemType: 'Consumable',
          onHandQuantity: 50,
          reservedQuantity: 0,
          unitName: 'kg',
        },
      };

      const result = validateSafeRecordDetail(dto, 'InventoryItem', 'inv-1');
      expect(result).not.toBeNull();
      if (result && result.recordType === 'InventoryItem') {
        expect(result.recordType).toBe('InventoryItem');
        expect(result.inventoryItem.itemName).toBe('NPK Fertilizer');
      }

      expect(
        validateSafeRecordDetail({ ...dto, inventoryItem: null }, 'InventoryItem', 'inv-1'),
      ).toBeNull();
      if (dto.inventoryItem) {
        expect(
          validateSafeRecordDetail(
            { ...dto, inventoryItem: { ...dto.inventoryItem, id: 'wrong-id' } },
            'InventoryItem',
            'inv-1',
          ),
        ).toBeNull();
      }
    });

    it('validates CropSeason correctly and handles missing branch / id mismatch', () => {
      const dto: SafeRecordDetailDto = {
        recordId: 'season-1',
        recordType: 'CropSeason',
        status: 'Active',
        title: 'Durian Season 2026',
        cropSeason: {
          id: 'season-1',
          seasonName: 'Durian Season 2026',
          startDate: '2026-05-01',
          endDate: '2026-11-30',
          status: 'Active',
          zoneId: 'zone-1',
          zoneName: 'Zone Alpha',
          costAttributionStatus: 'Consistent',
        },
      };

      const result = validateSafeRecordDetail(dto, 'CropSeason', 'season-1');
      expect(result).not.toBeNull();
      if (result && result.recordType === 'CropSeason') {
        expect(result.recordType).toBe('CropSeason');
        expect(result.cropSeason.seasonName).toBe('Durian Season 2026');
      }

      expect(
        validateSafeRecordDetail({ ...dto, cropSeason: null }, 'CropSeason', 'season-1'),
      ).toBeNull();
      if (dto.cropSeason) {
        expect(
          validateSafeRecordDetail(
            { ...dto, cropSeason: { ...dto.cropSeason, id: 'wrong-id' } },
            'CropSeason',
            'season-1',
          ),
        ).toBeNull();
      }
    });

    it('falls back to empty strings when status or title is not a string', () => {
      const dto = {
        recordId: 'task-1',
        recordType: 'CareTask',
        status: null,
        title: undefined,
        careTask: {
          id: 'task-1',
          executionDate: '2026-11-08',
          materialsCount: 0,
          priority: null,
          status: 'Scheduled',
          taskName: 'Task',
          totalLaborCost: null,
        },
      };

      const result = validateSafeRecordDetail(dto, 'CareTask', 'task-1');
      expect(result).not.toBeNull();
      expect(result?.status).toBe('');
      expect(result?.title).toBe('');
    });
  });
});
