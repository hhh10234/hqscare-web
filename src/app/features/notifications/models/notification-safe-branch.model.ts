import type {
  SafeCareTaskDetailResponse as SafeCareTaskDetailDto,
  SafeCropSeasonDetailResponse as SafeCropSeasonDetailDto,
  SafeExpectedCareDetailResponse as SafeExpectedCareDetailDto,
  SafeFindingDetailResponse as SafeFindingDetailDto,
  SafeInputCampaignDetailResponse as SafeInputCampaignDetailDto,
  SafeInventoryItemDetailResponse as SafeInventoryItemDetailDto,
  SafeOutputContractDetailResponse as SafeOutputContractDetailDto,
  SafeOutputCommitmentDetailResponse,
  SafeProtocolDetailResponse,
  SafeProtocolExceptionDetailResponse,
  SafeProtocolCareObligationDetailResponse,
  SafeSeasonProductionSummaryDetailResponse as SafeSeasonProductionSummaryDetailDto,
  SafeSupplementaryRequestDetailResponse as SafeSupplementaryRequestDetailDto,
} from '@api/models';

/**
 * Projects only authorized contract metadata and typed per-item fulfillment progress.
 * Physical quantities remain attached to their contract item and unit; no aggregate is inferred.
 */
export type SafeOutputContractProjection = Pick<
  SafeOutputContractDetailDto,
  'contractCode' | 'deliveryDeadline' | 'id' | 'status' | 'progress'
>;

/**
 * Strongly typed discriminated union representing the validated safe branch
 * projection corresponding to an authorized notification record.
 */
export type ResolvedSafeBranch =
  | {
      readonly payload: SafeOutputCommitmentDetailResponse;
      readonly recordId: string;
      readonly recordType: 'OutputCommitment';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeProtocolDetailResponse;
      readonly recordId: string;
      readonly recordType: 'VarietyLifecycle';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeProtocolExceptionDetailResponse;
      readonly recordId: string;
      readonly recordType: 'ProtocolException';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeProtocolCareObligationDetailResponse;
      readonly recordId: string;
      readonly recordType: 'ProtocolCareObligation';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeCareTaskDetailDto;
      readonly recordId: string;
      readonly recordType: 'CareTask';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeCropSeasonDetailDto;
      readonly recordId: string;
      readonly recordType: 'CropSeason';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeExpectedCareDetailDto;
      readonly recordId: string;
      readonly recordType: 'ExpectedCare';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeFindingDetailDto;
      readonly recordId: string;
      readonly recordType: 'Finding';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeInputCampaignDetailDto;
      readonly recordId: string;
      readonly recordType: 'InputCampaign';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeInventoryItemDetailDto;
      readonly recordId: string;
      readonly recordType: 'InventoryItem';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeOutputContractProjection;
      readonly recordId: string;
      readonly recordType: 'OutputContract';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeSeasonProductionSummaryDetailDto;
      readonly recordId: string;
      readonly recordType: 'SeasonProductionSummary';
      readonly status: string;
      readonly title: string;
    }
  | {
      readonly payload: SafeSupplementaryRequestDetailDto;
      readonly recordId: string;
      readonly recordType: 'SupplementaryRequest';
      readonly status: string;
      readonly title: string;
    };
