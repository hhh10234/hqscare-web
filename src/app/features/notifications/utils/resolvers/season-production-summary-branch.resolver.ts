import type { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { checkSafeEnvelopeGate } from '../notification-safe-gate.util';

/**
 * Resolves a SeasonProductionSummary safe branch from raw envelope detail.
 *
 * Verifies full envelope security gate, confirms canonical SeasonProductionSummary record type,
 * validates inner ID matching, and preserves full payload metrics and grades.
 *
 * @param targetAvailability - Availability state returned by the server.
 * @param detail - Raw safe record detail envelope DTO returned by the server.
 * @param role - Active authenticated role of the viewing user.
 * @param expectedReferenceType - Canonical expected record type from the selected notification.
 * @param expectedReferenceId - Expected record ID from the selected notification.
 * @returns {Extract<ResolvedSafeBranch, { recordType: 'SeasonProductionSummary' }> | null} SeasonProductionSummary branch or null.
 */
export function resolveSeasonProductionSummaryBranch(
  targetAvailability: string | null | undefined,
  detail: SafeRecordDetailDto | null | undefined,
  role: string | null | undefined,
  expectedReferenceType: string | null | undefined,
  expectedReferenceId: string | null | undefined,
): Extract<ResolvedSafeBranch, { recordType: 'SeasonProductionSummary' }> | null {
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

  if (detail.recordType !== 'SeasonProductionSummary') {
    return null;
  }

  const branch = detail.seasonProductionSummary;
  if (!branch || branch.id !== expectedReferenceId) {
    return null;
  }

  return {
    payload: branch,
    recordId: detail.recordId,
    recordType: 'SeasonProductionSummary',
    status: detail.status,
    title: detail.title,
  };
}
