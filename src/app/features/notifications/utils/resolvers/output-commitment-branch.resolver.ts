import type { SafeRecordDetailResponse } from '@api/models';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { checkSafeEnvelopeGate } from '../notification-safe-gate.util';

/** Resolves a server-authorized cooperative commitment without granting resource actions.
 * @param availability - Exact target availability returned by notification open.
 * @param detail - Generated safe record envelope.
 * @param role - Current authenticated role.
 * @param referenceType - Expected notification reference type.
 * @param referenceId - Expected notification reference identity.
 * @returns Matched read-only commitment or null when any authorization or identity gate fails.
 */
export function resolveOutputCommitmentBranch(
  availability: string | null | undefined,
  detail: SafeRecordDetailResponse | null | undefined,
  role: string | null | undefined,
  referenceType: string | null | undefined,
  referenceId: string | null | undefined,
): Extract<ResolvedSafeBranch, { recordType: 'OutputCommitment' }> | null {
  if (!checkSafeEnvelopeGate(availability, detail, role, referenceType, referenceId)) {
    return null;
  }
  const payload = detail.outputCommitment;
  if (
    role !== 'CooperativeRepresentative' ||
    detail.recordType !== 'OutputCommitment' ||
    !payload ||
    payload.id !== referenceId
  ) {
    return null;
  }
  return {
    payload,
    recordId: detail.recordId,
    recordType: 'OutputCommitment',
    status: detail.status,
    title: detail.title,
  };
}
