import { describe, expect, it } from 'vitest';
import type { SafeSeasonProductionSummaryDetailResponse as SafeSeasonProductionSummaryDetailDto } from '@api/models';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createSeasonProductionSummaryBranch } from '../testing/notification-season-production-summary.test-support';
import { resolveSeasonProductionSummaryBranch } from './season-production-summary-branch.resolver';

describe('season-production-summary-branch.resolver', () => {
  it.each([
    {
      role: 'OrchardOwner',
      id: 'sps-owner-2026',
      cropSeasonId: 'crop-season-sps-2026',
      publishedAt: '2026-06-30T10:00:00Z',
      seasonName: 'Export Durian Season 2026',
      totalYieldKg: 20000,
      status: 'Published',
      title: 'Season Production Summary 2026',
    },
    {
      role: 'CooperativeRepresentative',
      id: 'sps-coop-2026',
      cropSeasonId: 'crop-season-coop-2026',
      publishedAt: '2026-07-15T08:30:00Z',
      seasonName: 'Cooperative Mango Season 2026',
      totalYieldKg: 35000,
      status: 'Active',
      title: 'Cooperative Production Summary',
    },
  ])('resolves SeasonProductionSummary preserving full payload for $role', (testCase) => {
    const branch = createSeasonProductionSummaryBranch(
      testCase.id,
      testCase.role === 'OrchardOwner'
        ? undefined
        : {
            cropSeasonId: testCase.cropSeasonId,
            publishedAt: testCase.publishedAt,
            seasonName: testCase.seasonName,
            totalYieldKg: testCase.totalYieldKg,
          },
    );
    const expectedSnapshot: SafeSeasonProductionSummaryDetailDto = {
      cropSeasonId: testCase.cropSeasonId,
      grades: [
        {
          gradeName: 'Grade 1 Export',
          harvestGradeId: 'grade-01-export',
          percentage: 65,
          quantityKg: 13000,
        },
        {
          gradeName: 'Grade 2 Domestic',
          harvestGradeId: 'grade-02-domestic',
          percentage: 35,
          quantityKg: 7000,
        },
      ],
      id: testCase.id,
      publishedAt: testCase.publishedAt,
      seasonName: testCase.seasonName,
      totalYieldKg: testCase.totalYieldKg,
    };
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      testCase.id,
      testCase.status,
      testCase.title,
    );
    detail.seasonProductionSummary = branch;

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      testCase.role,
      'SeasonProductionSummary',
      testCase.id,
    );

    if (result?.recordType === 'SeasonProductionSummary') {
      expect(result.recordId).toBe(testCase.id);
      expect(result.recordType).toBe('SeasonProductionSummary');
      expect(result.status).toBe(testCase.status);
      expect(result.title).toBe(testCase.title);

      expect(result.payload).toBe(branch);
      expect(result.payload).toEqual(expectedSnapshot);
      expect(branch).toEqual(expectedSnapshot);

      expect(result.payload.id).toBe(testCase.id);
      expect(result.payload.cropSeasonId).toBe(testCase.cropSeasonId);
      expect(result.payload.id).not.toBe(result.payload.cropSeasonId);
      expect(result.payload.publishedAt).toBe(testCase.publishedAt);
      expect(result.payload.seasonName).toBe(testCase.seasonName);
      expect(result.payload.totalYieldKg).toBe(testCase.totalYieldKg);

      expect(result.payload.grades).toHaveLength(2);
      expect(result.payload.grades[0].gradeName).toBe('Grade 1 Export');
      expect(result.payload.grades[0].harvestGradeId).toBe('grade-01-export');
      expect(result.payload.grades[0].quantityKg).toBe(13000);
      expect(result.payload.grades[0].percentage).toBe(65);

      expect(result.payload.grades[1].gradeName).toBe('Grade 2 Domestic');
      expect(result.payload.grades[1].harvestGradeId).toBe('grade-02-domestic');
      expect(result.payload.grades[1].quantityKg).toBe(7000);
      expect(result.payload.grades[1].percentage).toBe(35);
    } else {
      throw new Error('Unexpected branch variant in test assertion');
    }
  });

  it('preserves empty grades array when SeasonProductionSummary has no grade items', () => {
    const branch = createSeasonProductionSummaryBranch('sps-empty-grades', {
      grades: [],
      totalYieldKg: 15000,
    });
    const expectedSnapshot: SafeSeasonProductionSummaryDetailDto = {
      cropSeasonId: 'crop-season-sps-2026',
      grades: [],
      id: 'sps-empty-grades',
      publishedAt: '2026-06-30T10:00:00Z',
      seasonName: 'Export Durian Season 2026',
      totalYieldKg: 15000,
    };
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      'sps-empty-grades',
      'Active',
      'Empty Grades Summary',
    );
    detail.seasonProductionSummary = branch;

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SeasonProductionSummary',
      'sps-empty-grades',
    );

    if (result?.recordType === 'SeasonProductionSummary') {
      expect(result.payload).toBe(branch);
      expect(result.payload).toEqual(expectedSnapshot);
      expect(branch).toEqual(expectedSnapshot);
      expect(result.payload.grades).toEqual([]);
      expect(result.payload.totalYieldKg).toBe(15000);
    } else {
      throw new Error('Unexpected branch variant in test assertion');
    }
  });

  it('preserves zero metrics without coercion to falsy or null', () => {
    const branch = createSeasonProductionSummaryBranch('sps-zero-metrics', {
      grades: [
        {
          gradeName: 'Grade 3 Processing',
          harvestGradeId: 'grade-03-proc',
          percentage: 0,
          quantityKg: 0,
        },
      ],
      totalYieldKg: 0,
    });
    const expectedSnapshot: SafeSeasonProductionSummaryDetailDto = {
      cropSeasonId: 'crop-season-sps-2026',
      grades: [
        {
          gradeName: 'Grade 3 Processing',
          harvestGradeId: 'grade-03-proc',
          percentage: 0,
          quantityKg: 0,
        },
      ],
      id: 'sps-zero-metrics',
      publishedAt: '2026-06-30T10:00:00Z',
      seasonName: 'Export Durian Season 2026',
      totalYieldKg: 0,
    };
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      'sps-zero-metrics',
      'Active',
      'Zero Yield Summary',
    );
    detail.seasonProductionSummary = branch;

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SeasonProductionSummary',
      'sps-zero-metrics',
    );

    if (result?.recordType === 'SeasonProductionSummary') {
      expect(result.payload).toBe(branch);
      expect(result.payload).toEqual(expectedSnapshot);
      expect(branch).toEqual(expectedSnapshot);
      expect(result.payload.totalYieldKg).toBe(0);
      expect(result.payload.grades).toHaveLength(1);
      expect(result.payload.grades[0].percentage).toBe(0);
      expect(result.payload.grades[0].quantityKg).toBe(0);
      expect(result.payload.grades[0].gradeName).toBe('Grade 3 Processing');
    } else {
      throw new Error('Unexpected branch variant in test assertion');
    }
  });

  it('denies resolution for unauthorized role (SystemAdmin) even when available and valid', () => {
    const branch = createSeasonProductionSummaryBranch('sps-admin-denied');
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      'sps-admin-denied',
      'Published',
      'Season Production Summary 2026',
    );
    detail.seasonProductionSummary = branch;

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      'SystemAdmin',
      'SeasonProductionSummary',
      'sps-admin-denied',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) when seasonProductionSummary property is undefined', () => {
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      'sps-missing-branch',
      'Published',
      'Season Production Summary 2026',
    );

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SeasonProductionSummary',
      'sps-missing-branch',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) when seasonProductionSummary property is null', () => {
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      'sps-null-branch',
      'Published',
      'Season Production Summary 2026',
    );
    detail.seasonProductionSummary = null;

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SeasonProductionSummary',
      'sps-null-branch',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) on isolated inner ID mismatch when envelope ID matches expected', () => {
    const branch = createSeasonProductionSummaryBranch('sps-mismatch-inner');
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      'sps-expected-id',
      'Published',
      'Season Production Summary 2026',
    );
    detail.seasonProductionSummary = branch;

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SeasonProductionSummary',
      'sps-expected-id',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) on isolated outer envelope ID mismatch when branch ID matches expected', () => {
    const branch = createSeasonProductionSummaryBranch('sps-expected-id');
    const detail = createDetailEnvelope(
      'SeasonProductionSummary',
      'sps-outer-mismatch',
      'Published',
      'Season Production Summary 2026',
    );
    detail.seasonProductionSummary = branch;

    const result = resolveSeasonProductionSummaryBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SeasonProductionSummary',
      'sps-expected-id',
    );

    expect(result).toBeNull();
  });
});
