import { CooperativeCoordinationDashboardDto } from '@api/models/cooperative-coordination-dashboard-dto';
import { PaginatedListOfCooperativeIndicatorItemDto } from '@api/models/paginated-list-of-cooperative-indicator-item-dto';
import { SafeInputCampaignDetailDto } from '@api/models/safe-input-campaign-detail-dto';
import { SafeOutputContractDetailDto } from '@api/models/safe-output-contract-detail-dto';
import { SafeSeasonProductionSummaryDetailDto } from '@api/models/safe-season-production-summary-detail-dto';
import { SafeSupplementaryRequestDetailDto } from '@api/models/safe-supplementary-request-detail-dto';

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
}
