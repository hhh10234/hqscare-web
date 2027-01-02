import type { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models';
import type {
  ResolvedSafeBranch,
  SafeOutputContractProjection,
} from '../models/notification-safe-branch.model';
import { checkSafeEnvelopeGate } from './notification-safe-gate.util';
import { isBranchAllowedForRole } from './notification-safe-policy.util';
import { resolveCareTaskBranch } from './resolvers/care-task-branch.resolver';
import { resolveCropSeasonBranch } from './resolvers/crop-season-branch.resolver';
import { resolveExpectedCareBranch } from './resolvers/expected-care-branch.resolver';
import { resolveFindingBranch } from './resolvers/finding-branch.resolver';
import { resolveInputCampaignBranch } from './resolvers/input-campaign-branch.resolver';
import { resolveInventoryItemBranch } from './resolvers/inventory-item-branch.resolver';
import { resolveOutputContractBranch } from './resolvers/output-contract-branch.resolver';
import { resolveOutputCommitmentBranch } from './resolvers/output-commitment-branch.resolver';
import { resolveProtocolGovernanceBranch } from './resolvers/protocol-governance-branch.resolver';
import { resolveSeasonProductionSummaryBranch } from './resolvers/season-production-summary-branch.resolver';
import { resolveSupplementaryRequestBranch } from './resolvers/supplementary-request-branch.resolver';

export type { ResolvedSafeBranch, SafeOutputContractProjection };
export { checkSafeEnvelopeGate, isBranchAllowedForRole };
export {
  resolveCareTaskBranch,
  resolveCropSeasonBranch,
  resolveExpectedCareBranch,
  resolveFindingBranch,
  resolveInputCampaignBranch,
  resolveInventoryItemBranch,
  resolveOutputContractBranch,
  resolveSeasonProductionSummaryBranch,
  resolveSupplementaryRequestBranch,
};

/**
 * Resolves and validates a safe branch projection from a raw notification target detail.
 *
 * Enforces strict availability checks, identity matching, role authorization, and branch validation.
 * Returns null on any validation failure, preserving privacy and preventing oracle information leakage.
 *
 * @param targetAvailability - Availability state returned by the server (must be exact 'Available').
 * @param detail - Raw safe record detail envelope DTO returned by the server.
 * @param role - Active authenticated role of the viewing user.
 * @param expectedReferenceType - Canonical expected record type from the selected notification.
 * @param expectedReferenceId - Expected record ID from the selected notification.
 * @returns {ResolvedSafeBranch | null} Validated safe branch projection, or null if unavailable or unauthorized.
 */
export function resolveSafeRecordBranch(
  targetAvailability: string | null | undefined,
  detail: SafeRecordDetailDto | null | undefined,
  role: string | null | undefined,
  expectedReferenceType: string | null | undefined,
  expectedReferenceId: string | null | undefined,
): ResolvedSafeBranch | null {
  if (
    !checkSafeEnvelopeGate(
      targetAvailability,
      detail,
      role,
      expectedReferenceType,
      expectedReferenceId,
    )
  ) {
    return null;
  }

  switch (detail.recordType) {
    case 'OutputCommitment':
      return resolveOutputCommitmentBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'VarietyLifecycle':
    case 'ProtocolException':
    case 'ProtocolCareObligation':
      return resolveProtocolGovernanceBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'CareTask':
      return resolveCareTaskBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'CropSeason':
      return resolveCropSeasonBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'ExpectedCare':
      return resolveExpectedCareBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'Finding':
      return resolveFindingBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'InputCampaign':
      return resolveInputCampaignBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'InventoryItem':
      return resolveInventoryItemBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'OutputContract':
      return resolveOutputContractBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'SeasonProductionSummary':
      return resolveSeasonProductionSummaryBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    case 'SupplementaryRequest':
      return resolveSupplementaryRequestBranch(
        targetAvailability,
        detail,
        role,
        expectedReferenceType,
        expectedReferenceId,
      );
    default:
      return null;
  }
}
