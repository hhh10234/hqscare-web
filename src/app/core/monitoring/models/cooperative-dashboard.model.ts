import { CooperativeCoordinationDashboardResponse as CooperativeCoordinationDashboardDto } from '@api/models/cooperative-coordination-dashboard-response';
import { PaginatedListOfCooperativeIndicatorItemResponse as PaginatedListOfCooperativeIndicatorItemDto } from '@api/models/paginated-list-of-cooperative-indicator-item-response';
import { SafeInputCampaignDetailResponse as SafeInputCampaignDetailDto } from '@api/models/safe-input-campaign-detail-response';
import { SafeOutputContractDetailResponse as SafeOutputContractDetailDto } from '@api/models/safe-output-contract-detail-response';
import { SafeSeasonProductionSummaryDetailResponse as SafeSeasonProductionSummaryDetailDto } from '@api/models/safe-season-production-summary-detail-response';
import { SafeSupplementaryRequestDetailResponse as SafeSupplementaryRequestDetailDto } from '@api/models/safe-supplementary-request-detail-response';
import { FulfillmentItemSummaryResponse } from '@api/models/fulfillment-item-summary-response';

/** Per-item, unit-preserving fulfillment projection without financial fields. */
export type CooperativeContractProgressItem = FulfillmentItemSummaryResponse & {
  fruitName: string;
  varietyName: string | null;
  qualityCriteria: string;
  unitName: string;
};

/** Validated read-only progress for exactly one contract. */
export interface CooperativeContractProgress {
  contractId: string;
  items: CooperativeContractProgressItem[];
}

/**
 * Whitelisted canonical indicator identifiers for Cooperative Coordination Monitoring (UC-084).
 */
export type CooperativeCanonicalIndicator =
  | 'ActiveCampaigns'
  | 'OutputContracts'
  | 'OpenSupplementaryRequests'
  | 'PublishedSummaries'
  | 'UnpublishedOrchards'
  | 'ItemDemands';

/**
 * Whitelisted safe record types permitted for cooperative detail queries.
 */
export type CooperativeSafeRecordType =
  'InputCampaign' | 'OutputContract' | 'SupplementaryRequest' | 'SeasonProductionSummary';

/**
 * Sanitized operational error object for cooperative dashboard boundaries.
 */
export interface CooperativeError {
  kind: 'http' | 'client' | 'auth';
  status?: number;
  errorCode?: string;
  message?: string;
}

/**
 * Strongly typed validated record detail union for cooperative domain.
 */
export type ValidatedCooperativeRecordDetail =
  | {
      recordType: 'InputCampaign';
      recordId: string;
      status: string;
      title: string;
      inputCampaign: SafeInputCampaignDetailDto;
    }
  | {
      recordType: 'OutputContract';
      recordId: string;
      status: string;
      title: string;
      outputContract: SafeOutputContractDetailDto;
    }
  | {
      recordType: 'SupplementaryRequest';
      recordId: string;
      status: string;
      title: string;
      supplementaryRequest: SafeSupplementaryRequestDetailDto;
    }
  | {
      recordType: 'SeasonProductionSummary';
      recordId: string;
      status: string;
      title: string;
      seasonProductionSummary: SafeSeasonProductionSummaryDetailDto;
    };

/**
 * Immutable reactive snapshot for cooperative dashboard overview.
 */
export interface CooperativeDashboardSnapshot {
  contextToken: object;
  data: CooperativeCoordinationDashboardDto | null;
  loading: boolean;
  error: CooperativeError | null;
  state: 'idle' | 'loading' | 'success' | 'error';
}

/**
 * Immutable reactive snapshot for cooperative indicator pagination and record details.
 */
export interface CooperativeIndicatorSnapshot {
  contextToken: object;
  indicatorPage: PaginatedListOfCooperativeIndicatorItemDto | null;
  loadingIndicator: boolean;
  indicatorError: CooperativeError | null;
  selectedIndicator: CooperativeCanonicalIndicator | null;
  recordDetail: ValidatedCooperativeRecordDetail | null;
  loadingDetail: boolean;
  detailError: CooperativeError | null;
  contractProgress: CooperativeContractProgress | null;
  loadingContractProgress: boolean;
  contractProgressError: CooperativeError | null;
}
