import { describe, expect, it } from 'vitest';
import {
  COOPERATIVE_CANONICAL_INDICATORS,
  COOPERATIVE_SAFE_RECORD_TYPES,
  isCooperativeCanonicalIndicator,
  isCooperativeSafeRecordType,
  validateCooperativeRecordDetail,
} from './cooperative-record-detail.util';

describe('cooperative-record-detail.util', () => {
  it('validates canonical indicators correctly', () => {
    expect(COOPERATIVE_CANONICAL_INDICATORS).toHaveLength(6);
    expect(isCooperativeCanonicalIndicator('ActiveCampaigns')).toBe(true);
    expect(isCooperativeCanonicalIndicator('OutputContracts')).toBe(true);
    expect(isCooperativeCanonicalIndicator('OpenSupplementaryRequests')).toBe(true);
    expect(isCooperativeCanonicalIndicator('PublishedSummaries')).toBe(true);
    expect(isCooperativeCanonicalIndicator('UnpublishedOrchards')).toBe(true);
    expect(isCooperativeCanonicalIndicator('ItemDemands')).toBe(true);
    expect(isCooperativeCanonicalIndicator('TodayWork')).toBe(false);
    expect(isCooperativeCanonicalIndicator('')).toBe(false);
  });

  it('validates safe record types correctly', () => {
    expect(COOPERATIVE_SAFE_RECORD_TYPES).toHaveLength(4);
    expect(isCooperativeSafeRecordType('InputCampaign')).toBe(true);
    expect(isCooperativeSafeRecordType('OutputContract')).toBe(true);
    expect(isCooperativeSafeRecordType('SupplementaryRequest')).toBe(true);
    expect(isCooperativeSafeRecordType('SeasonProductionSummary')).toBe(true);
    expect(isCooperativeSafeRecordType('CareTask')).toBe(false);
    expect(isCooperativeSafeRecordType('')).toBe(false);
  });

  it('validates InputCampaign record detail correctly', () => {
    const raw = {
      recordType: 'InputCampaign',
      recordId: 'camp-1',
      status: 'Active',
      title: 'Spring Campaign',
      inputCampaign: {
        id: 'camp-1',
        campaignName: 'Spring Fertilizer Campaign',
        status: 'Active',
        itemsCount: 5,
        startDate: '2026-03-01',
        endDate: '2026-06-30',
      },
    };

    const validated = validateCooperativeRecordDetail(raw, 'InputCampaign', 'camp-1');
    expect(validated).not.toBeNull();
    expect(validated?.recordType).toBe('InputCampaign');
    if (validated?.recordType === 'InputCampaign') {
      expect(validated.inputCampaign.campaignName).toBe('Spring Fertilizer Campaign');
    }
  });

  it('validates OutputContract record detail correctly', () => {
    const raw = {
      recordType: 'OutputContract',
      recordId: 'contract-10',
      status: 'InProgress',
      title: 'Contract 10',
      outputContract: {
        id: 'contract-10',
        contractCode: 'CTR-2026-001',
        status: 'InProgress',
        deliveryDeadline: '2026-12-01',
        totalQuantity: 10000,
        acceptedQuantity: 8000,
      },
    };

    const validated = validateCooperativeRecordDetail(raw, 'OutputContract', 'contract-10');
    expect(validated).not.toBeNull();
    expect(validated?.recordType).toBe('OutputContract');
    if (validated?.recordType === 'OutputContract') {
      expect(validated.outputContract.contractCode).toBe('CTR-2026-001');
    }
  });

  it('validates SupplementaryRequest record detail correctly', () => {
    const raw = {
      recordType: 'SupplementaryRequest',
      recordId: 'req-5',
      status: 'Pending',
      title: 'Request 5',
      supplementaryRequest: {
        id: 'req-5',
        requestCode: 'SUP-005',
        status: 'Pending',
        additionalQuantity: 500,
        memberOrchardId: 'orchard-7',
        reason: 'Storm damage shortfall',
      },
    };

    const validated = validateCooperativeRecordDetail(raw, 'SupplementaryRequest', 'req-5');
    expect(validated).not.toBeNull();
    expect(validated?.recordType).toBe('SupplementaryRequest');
    if (validated?.recordType === 'SupplementaryRequest') {
      expect(validated.supplementaryRequest.requestCode).toBe('SUP-005');
    }
  });

  it('validates SeasonProductionSummary record detail correctly', () => {
    const raw = {
      recordType: 'SeasonProductionSummary',
      recordId: 'sum-1',
      status: 'Published',
      title: 'Summary 1',
      seasonProductionSummary: {
        id: 'sum-1',
        cropSeasonId: 'season-1',
        seasonName: 'Durian 2026',
        totalYieldKg: 15000,
        publishedAt: '2026-11-20',
        grades: [],
      },
    };

    const validated = validateCooperativeRecordDetail(raw, 'SeasonProductionSummary', 'sum-1');
    expect(validated).not.toBeNull();
    expect(validated?.recordType).toBe('SeasonProductionSummary');
    if (validated?.recordType === 'SeasonProductionSummary') {
      expect(validated.seasonProductionSummary.totalYieldKg).toBe(15000);
    }
  });

  it('rejects payload with mismatched recordId or null branch', () => {
    const mismatched = {
      recordType: 'InputCampaign',
      recordId: 'camp-1',
      inputCampaign: { id: 'camp-2', campaignName: 'Mismatch' },
    };
    expect(validateCooperativeRecordDetail(mismatched, 'InputCampaign', 'camp-1')).toBeNull();

    const nullBranch = {
      recordType: 'InputCampaign',
      recordId: 'camp-1',
      inputCampaign: null,
    };
    expect(validateCooperativeRecordDetail(nullBranch, 'InputCampaign', 'camp-1')).toBeNull();

    expect(validateCooperativeRecordDetail(null, 'InputCampaign', 'camp-1')).toBeNull();
    expect(validateCooperativeRecordDetail({}, 'InvalidType', 'camp-1')).toBeNull();
  });
});
