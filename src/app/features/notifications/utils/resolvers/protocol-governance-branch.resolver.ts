import type { SafeRecordDetailResponse } from '@api/models';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { checkSafeEnvelopeGate } from '../notification-safe-gate.util';

/** The three server-authorized, read-only technical notification projections. */
export type GovernanceSafeBranch = Extract<
  ResolvedSafeBranch,
  { recordType: 'VarietyLifecycle' | 'ProtocolException' | 'ProtocolCareObligation' }
>;

/**
 * Resolves a technical projection only after outer and inner identities agree.
 * @param availability - Server availability; only Available permits projection.
 * @param detail - Generated safe detail envelope.
 * @param role - Current authenticated role, independently restricted by FE policy.
 * @param referenceType - Selected notification's canonical resource type.
 * @param referenceId - Selected notification's exact resource identity.
 * @returns {GovernanceSafeBranch | null} Matching read-only projection or no detail.
 */
export function resolveProtocolGovernanceBranch(
  availability: string | null | undefined,
  detail: SafeRecordDetailResponse | null | undefined,
  role: string | null | undefined,
  referenceType: string | null | undefined,
  referenceId: string | null | undefined,
): GovernanceSafeBranch | null {
  if (!checkSafeEnvelopeGate(availability, detail, role, referenceType, referenceId)) {
    return null;
  }
  const envelope = { recordId: detail.recordId, status: detail.status, title: detail.title };
  switch (detail.recordType) {
    case 'VarietyLifecycle':
      return detail.varietyLifecycle && detail.varietyLifecycle.id === referenceId
        ? { ...envelope, recordType: 'VarietyLifecycle', payload: detail.varietyLifecycle }
        : null;
    case 'ProtocolException':
      return detail.protocolException && detail.protocolException.id === referenceId
        ? { ...envelope, recordType: 'ProtocolException', payload: detail.protocolException }
        : null;
    case 'ProtocolCareObligation':
      return detail.protocolCareObligation && detail.protocolCareObligation.id === referenceId
        ? {
            ...envelope,
            recordType: 'ProtocolCareObligation',
            payload: detail.protocolCareObligation,
          }
        : null;
    default:
      return null;
  }
}
