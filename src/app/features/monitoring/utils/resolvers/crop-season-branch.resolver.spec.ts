import { describe, expect, it } from 'vitest';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createCropSeasonBranch } from '../testing/notification-crop-season.test-support';
import { resolveCropSeasonBranch } from './crop-season-branch.resolver';

describe('crop-season-branch.resolver', () => {
  describe('positive CropSeason resolution with deep payload equality for OrchardOwner', () => {
    it('resolves CropSeason branch with deep payload equality', () => {
      const branch = createCropSeasonBranch('season-100');
      const detail = createDetailEnvelope(
        'CropSeason',
        'season-100',
        'InHarvest',
        'Spring Season',
        { cropSeason: branch },
      );
      const result = resolveCropSeasonBranch(
        'Available',
        detail,
        'OrchardOwner',
        'CropSeason',
        'season-100',
      );

      expect(result).not.toBeNull();
      expect(result?.recordType).toBe('CropSeason');
      expect(result?.recordId).toBe('season-100');
      expect(result?.status).toBe('InHarvest');
      expect(result?.title).toBe('Spring Season');
      expect(result?.payload).toEqual(branch);
    });
  });

  describe('role denial integration (HTX denial for CropSeason)', () => {
    it('denies CropSeason resolution when requested by CooperativeRepresentative', () => {
      const branch = createCropSeasonBranch('season-100');
      const detail = createDetailEnvelope(
        'CropSeason',
        'season-100',
        'InHarvest',
        'Spring Season',
        { cropSeason: branch },
      );
      expect(
        resolveCropSeasonBranch(
          'Available',
          detail,
          'CooperativeRepresentative',
          'CropSeason',
          'season-100',
        ),
      ).toBeNull();
    });
  });

  describe('inner branch missing, null, and ID mismatch for CropSeason', () => {
    it('returns null when CropSeason property is null or undefined', () => {
      const detailNull = createDetailEnvelope('CropSeason', 'season-100', 'InHarvest', 'Title', {
        cropSeason: null,
      });
      const detailUndefined = createDetailEnvelope(
        'CropSeason',
        'season-100',
        'InHarvest',
        'Title',
        {},
      );

      expect(
        resolveCropSeasonBranch(
          'Available',
          detailNull,
          'OrchardOwner',
          'CropSeason',
          'season-100',
        ),
      ).toBeNull();
      expect(
        resolveCropSeasonBranch(
          'Available',
          detailUndefined,
          'OrchardOwner',
          'CropSeason',
          'season-100',
        ),
      ).toBeNull();
    });

    it('returns null when CropSeason inner branch id does not match expectedReferenceId', () => {
      const branch = createCropSeasonBranch('season-inner-diff');
      const detail = createDetailEnvelope('CropSeason', 'season-100', 'InHarvest', 'Title', {
        cropSeason: branch,
      });
      expect(
        resolveCropSeasonBranch('Available', detail, 'OrchardOwner', 'CropSeason', 'season-100'),
      ).toBeNull();
    });
  });

  describe('isolated outer identity guard for CropSeason', () => {
    it('returns null when outer recordId differs for CropSeason even with matching inner id', () => {
      const branch = createCropSeasonBranch('season-100');
      const detail = createDetailEnvelope('CropSeason', 'season-outer-diff', 'InHarvest', 'Title', {
        cropSeason: branch,
      });
      expect(
        resolveCropSeasonBranch('Available', detail, 'OrchardOwner', 'CropSeason', 'season-100'),
      ).toBeNull();
    });
  });

  describe('zero, null, false, and absent field preservation on CropSeason DTO', () => {
    it('preserves minimal CropSeason fixture with optional fields absent and nullable fields null', () => {
      const branch = createCropSeasonBranch('season-min-100');
      const detail = createDetailEnvelope('CropSeason', 'season-min-100', 'InHarvest', 'Title', {
        cropSeason: branch,
      });
      const result = resolveCropSeasonBranch(
        'Available',
        detail,
        'OrchardOwner',
        'CropSeason',
        'season-min-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'CropSeason') {
        expect(result.payload.endDate).toBeNull();
        expect(result.payload.zoneName).toBe('North Zone');
        expect('totalActualYieldKg' in result.payload).toBe(false);
        expect('hasUnknownCost' in result.payload).toBe(false);
        expect('costAttributionStatus' in result.payload).toBe(false);
        expect(result.payload.totalActualYieldKg).toBeUndefined();
        expect(result.payload.hasUnknownCost).toBeUndefined();
        expect(result.payload.costAttributionStatus).toBeUndefined();
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });

    it('preserves rich CropSeason fixture with numeric zeros, explicit nulls, and booleans', () => {
      const branch = createCropSeasonBranch('season-rich-100', {
        costAttributionStatus: null,
        endDate: null,
        estimatedMargin: null,
        estimatedOperationalCost: null,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        totalActualYieldKg: 0,
        totalDirectExpenses: 0,
        totalRecordedLaborCost: 0,
        totalRecordedRevenue: 0,
        totalVerifiedConsumableCost: 0,
        unrecordedLaborTasksCount: 0,
        zoneName: null,
      });
      const detail = createDetailEnvelope('CropSeason', 'season-rich-100', 'InHarvest', 'Title', {
        cropSeason: branch,
      });
      const result = resolveCropSeasonBranch(
        'Available',
        detail,
        'OrchardOwner',
        'CropSeason',
        'season-rich-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'CropSeason') {
        expect(result.payload).toEqual(branch);
        expect(result.payload.totalActualYieldKg).toBe(0);
        expect(result.payload.totalDirectExpenses).toBe(0);
        expect(result.payload.totalRecordedLaborCost).toBe(0);
        expect(result.payload.totalRecordedRevenue).toBe(0);
        expect(result.payload.totalVerifiedConsumableCost).toBe(0);
        expect(result.payload.unrecordedLaborTasksCount).toBe(0);
        expect(result.payload.hasUnknownCost).toBe(false);
        expect(result.payload.hasUnrecordedLaborCost).toBe(false);
        expect(result.payload.costAttributionStatus).toBeNull();
        expect(result.payload.estimatedMargin).toBeNull();
        expect(result.payload.estimatedOperationalCost).toBeNull();
        expect(result.payload.endDate).toBeNull();
        expect(result.payload.zoneName).toBeNull();
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });
});
