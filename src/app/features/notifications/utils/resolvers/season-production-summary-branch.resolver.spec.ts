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
    } else {
      throw new Error('Unexpected branch variant in test assertion');
    }
  });

  it('preserves zero metrics without coercion to falsy or null', () => {
    const branch = createSeasonProductionSummaryBranch('sps-zero-metrics', {
      totalYieldKg: 0,
    });
    const expectedSnapshot: SafeSeasonProductionSummaryDetailDto = {
      cropSeasonId: 'crop-season-sps-2026',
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
