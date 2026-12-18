import { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models/safe-record-detail-response';
import {
  CooperativeCanonicalIndicator,
  CooperativeSafeRecordType,
  ValidatedCooperativeRecordDetail,
} from '@core/monitoring/models/cooperative-dashboard.model';

/**
 * Array of canonical indicator names for cooperative coordination.
 */
export const COOPERATIVE_CANONICAL_INDICATORS: readonly CooperativeCanonicalIndicator[] = [
  'ActiveCampaigns',
  'OutputContracts',
  'OpenSupplementaryRequests',
  'PublishedSummaries',
  'UnpublishedOrchards',
  'ItemDemands',
] as const;

/**
 * Whitelist array of safe record types permitted for cooperative detail queries.
 */
export const COOPERATIVE_SAFE_RECORD_TYPES: readonly CooperativeSafeRecordType[] = [
  'InputCampaign',
  'OutputContract',
  'SupplementaryRequest',
  'SeasonProductionSummary',
] as const;

/**
 * Type guard verifying if a string matches a supported cooperative canonical indicator.
 *
 * @param {string} val - Candidate indicator identifier.
 * @returns {boolean} True if canonical indicator.
 */
export function isCooperativeCanonicalIndicator(val: string): val is CooperativeCanonicalIndicator {
  return COOPERATIVE_CANONICAL_INDICATORS.some((c) => c === val);
}

/**
 * Type guard verifying if a string matches a whitelisted cooperative safe record type.
 *
 * @param {string} val - Candidate record type.
 * @returns {boolean} True if safe record type.
 */
export function isCooperativeSafeRecordType(val: string): val is CooperativeSafeRecordType {
  return COOPERATIVE_SAFE_RECORD_TYPES.some((t) => t === val);
}

interface SafeRecordCandidate {
  recordType?: unknown;
  recordId?: unknown;
  status?: unknown;
  title?: unknown;
  inputCampaign?: SafeRecordDetailDto['inputCampaign'];
  outputContract?: SafeRecordDetailDto['outputContract'];
  supplementaryRequest?: SafeRecordDetailDto['supplementaryRequest'];
  seasonProductionSummary?: SafeRecordDetailDto['seasonProductionSummary'];
}

/**
 * Type guard verifying if an unknown value is a non-null candidate object for safe record detail.
 *
 * @param {unknown} val - Value to inspect.
 * @returns {boolean} True if value is an object and not null.
 */
function isCandidate(val: unknown): val is SafeRecordCandidate {
  return typeof val === 'object' && val !== null;
}

/**
 * Validates an incoming safe record detail payload against expected type and identifier
 * for cooperative coordination monitoring.
 *
 * @param {unknown} detail - Raw response payload from backend.
 * @param {CooperativeSafeRecordType | string} expectedType - Expected record type.
 * @param {string} expectedId - Expected record identifier.
 * @returns {ValidatedCooperativeRecordDetail | null} Validated discriminated detail, or null if invalid.
 */
export function validateCooperativeRecordDetail(
  detail: unknown,
  expectedType: CooperativeSafeRecordType | string,
  expectedId: string,
): ValidatedCooperativeRecordDetail | null {
  if (!isCandidate(detail)) {
    return null;
  }

  if (
    typeof expectedType !== 'string' ||
    typeof expectedId !== 'string' ||
    expectedId.trim() === ''
  ) {
    return null;
  }

  if (!isCooperativeSafeRecordType(expectedType)) {
    return null;
  }

  if (detail.recordType !== expectedType || detail.recordId !== expectedId) {
    return null;
  }

  const status = typeof detail.status === 'string' ? detail.status : '';
  const title = typeof detail.title === 'string' ? detail.title : '';

  switch (expectedType) {
    case 'InputCampaign': {
      const campaign = detail.inputCampaign;
      if (!campaign || typeof campaign !== 'object' || campaign.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'InputCampaign',
        recordId: expectedId,
        status,
        title,
        inputCampaign: campaign,
      };
    }

    case 'OutputContract': {
      const contract = detail.outputContract;
      if (!contract || typeof contract !== 'object' || contract.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'OutputContract',
        recordId: expectedId,
        status,
        title,
        outputContract: contract,
      };
    }

    case 'SupplementaryRequest': {
      const req = detail.supplementaryRequest;
      if (!req || typeof req !== 'object' || req.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'SupplementaryRequest',
        recordId: expectedId,
        status,
        title,
        supplementaryRequest: req,
      };
    }

    case 'SeasonProductionSummary': {
      const summary = detail.seasonProductionSummary;
      if (!summary || typeof summary !== 'object' || summary.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'SeasonProductionSummary',
        recordId: expectedId,
        status,
        title,
        seasonProductionSummary: summary,
      };
    }

    default:
      return null;
  }
}
