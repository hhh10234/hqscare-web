import {
  careObligationLevelLabel,
  careObligationStatusLabel,
} from '@core/monitoring/utils/care-obligation-presentation.util';
import {
  formatDrawerDateOnly,
  formatDrawerDateTime,
} from '@core/monitoring/utils/notification-drawer-formatting.util';
import type { ResolvedSafeBranch } from '../models/notification-safe-branch.model';

/** A read-only fact; only explicitly mapped values pass through translation. */
export interface GovernanceDetailField {
  readonly label: string;
  readonly value: string;
  readonly translateValue: boolean;
}

/**
 * Maps contextual server enums without exposing unknown values or implying success.
 * @param value - Wire enum value.
 * @param context - Enum namespace, keeping identical wire values independent.
 * @returns {string} Known English translation key or neutral fallback.
 */
export function governanceEnumLabel(
  value: string,
  context: 'protocol' | 'approval' | 'adjustment',
): string {
  const labels: Record<string, Readonly<Record<string, string>>> = {
    protocol: {
      Draft: 'Protocol draft',
      Published: 'Protocol published',
      Superseded: 'Protocol superseded',
      Retired: 'Protocol retired',
    },
    approval: {
      AutoApproved: 'Exception automatically approved',
      PendingExceptionReview: 'Exception awaiting review',
      ApprovedException: 'Exception approved, not verified',
      Rejected: 'Exception rejected',
    },
    adjustment: {
      Pending: 'Adjustment pending',
      Applied: 'Adjustment applied',
      Superseded: 'Adjustment superseded',
      Failed: 'Adjustment failed',
    },
  };
  const group = labels[context];
  return group && Object.hasOwn(group, value) ? group[value] : 'Technical status unavailable';
}

/**
 * Chooses the payload's contextual status rather than trusting a generic outer status.
 * @param branch - Validated projection selected by the existing open store.
 * @returns {string} Safe status translation key, preserving old branch behavior.
 */
export function notificationDetailStatus(branch: ResolvedSafeBranch): string {
  switch (branch.recordType) {
    case 'OutputCommitment':
      if (branch.status === 'Withdrawn' && branch.payload.deletedAt)
        return 'Commitment withdrawn; shown for history only.';
      if (branch.status === 'Active' && !branch.payload.deletedAt)
        return 'Active supply commitment';
      return 'Commitment status unavailable';
    case 'ExpectedCare':
    case 'ProtocolCareObligation':
      return careObligationStatusLabel(branch.payload.complianceStatus);
    case 'VarietyLifecycle':
      return governanceEnumLabel(branch.payload.status, 'protocol');
    case 'ProtocolException':
      return governanceEnumLabel(branch.payload.approvalStatus, 'approval');
    default:
      return branch.status;
  }
}

/**
 * Preserves missing facts instead of coercing them to zero or an empty label.
 * @param label - English field-label translation key.
 * @param value - Safe text, formatted date or numeric fact from the generated payload.
 * @param translateValue - Whether this value is an explicitly mapped translation key.
 * @returns {GovernanceDetailField} Escaped-text presentation metadata.
 */
function fact(
  label: string,
  value: string | number | null | undefined,
  translateValue = false,
): GovernanceDetailField {
  const missing = value === null || value === undefined || value === '' || value === '—';
  return {
    label,
    value: missing ? 'Technical detail not recorded' : String(value),
    translateValue: missing || translateValue,
  };
}

/**
 * Projects only approved technical fields, never identities, routes or workflow actions.
 * @param branch - Current validated notification detail, or no detail while changing context.
 * @returns {readonly GovernanceDetailField[]} Read-only rows, empty for the nine existing branches.
 */
export function governanceDetailFields(
  branch: ResolvedSafeBranch | null,
): readonly GovernanceDetailField[] {
  if (!branch) return [];
  switch (branch.recordType) {
    case 'VarietyLifecycle': {
      const p = branch.payload;
      return [
        fact('Protocol code', p.protocolCode),
        fact('Protocol name', p.protocolName),
        fact('Protocol version', p.version),
        fact('Effective date', formatDrawerDateOnly(p.effectiveDate)),
        fact('Standard code', p.standardCode),
        fact('Standard version', p.standardVersion),
        fact('Technical reference', p.technicalReference),
        fact('Change summary', p.changeSummary),
      ];
    }
    case 'ProtocolException': {
      const p = branch.payload;
      return [
        fact('Orchard', p.orchardName),
        fact('Season', p.seasonName),
        fact('Care activity', p.careType),
        fact('Baseline rule', p.baselineRuleSnapshot),
        fact('Original rule', p.originalRule),
        fact('Proposed rule', p.adjustedRule),
        fact('Reason', p.reason),
        fact('Effective date', formatDrawerDateOnly(p.effectiveDate)),
        fact('Exception decision', governanceEnumLabel(p.approvalStatus, 'approval'), true),
        fact('Adjustment status', governanceEnumLabel(p.adjustmentStatus, 'adjustment'), true),
        fact('Review note', p.reviewDecisionNote),
        fact('Reviewed at', formatDrawerDateTime(p.reviewedAt)),
        fact('Reviewer credential reference', p.reviewerCredentialRef),
      ];
    }
    case 'ProtocolCareObligation': {
      const p = branch.payload;
      return [
        fact('Orchard', p.orchardName),
        fact('Season', p.seasonName),
        fact('Growth stage', p.stageName),
        fact('Care activity', p.careType),
        fact('Care occurrence', p.occurrenceNumber),
        fact('Care window starts', formatDrawerDateOnly(p.dueWindowStart)),
        fact('Care window ends', formatDrawerDateOnly(p.dueWindowEnd)),
        fact('Care requirement level', careObligationLevelLabel(p.enforcementLevel), true),
        fact('Care compliance', careObligationStatusLabel(p.complianceStatus), true),
        fact('VietGAP criterion', p.vietGapCriterionCode),
      ];
    }
    default:
      return [];
  }
}
