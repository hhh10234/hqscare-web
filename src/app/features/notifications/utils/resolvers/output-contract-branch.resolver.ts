import type { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { checkSafeEnvelopeGate } from '../notification-safe-gate.util';

/**
 * Resolves an OutputContract safe branch from raw envelope detail with privacy projection B2.
 *
 * Verifies full envelope security gate, confirms canonical OutputContract record type,
 * validates inner ID matching, and constructs a fresh allowlisted payload including
 * backend per-item progress without introducing cross-unit quantity aggregates.
 *
 * @param targetAvailability - Availability state returned by the server.
 * @param detail - Raw safe record detail envelope DTO returned by the server.
 * @param role - Active authenticated role of the viewing user.
 * @param expectedReferenceType - Canonical expected record type from the selected notification.
 * @param expectedReferenceId - Expected record ID from the selected notification.
 * @returns {Extract<ResolvedSafeBranch, { recordType: 'OutputContract' }> | null} Projected OutputContract branch or null.
 */
export function resolveOutputContractBranch(
  targetAvailability: string | null | undefined,
  detail: SafeRecordDetailDto | null | undefined,
  role: string | null | undefined,
  expectedReferenceType: string | null | undefined,
  expectedReferenceId: string | null | undefined,
): Extract<ResolvedSafeBranch, { recordType: 'OutputContract' }> | null {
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

  if (detail.recordType !== 'OutputContract') {
    return null;
  }

  const branch = detail.outputContract;
  if (!branch || branch.id !== expectedReferenceId) {
    return null;
  }

  return {
    payload: {
      contractCode: branch.contractCode,
      deliveryDeadline: branch.deliveryDeadline,
      id: branch.id,
      status: branch.status,
      progress: branch.progress,
    },
    recordId: detail.recordId,
    recordType: 'OutputContract',
    status: detail.status,
    title: detail.title,
  };
}
