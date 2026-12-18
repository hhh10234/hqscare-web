import type { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models';
import { isBranchAllowedForRole } from './notification-safe-policy.util';

/**
 * Validates the outer safe record envelope gate for a notification detail request.
 *
 * Enforces strict availability checks ('Available'), non-empty/non-whitespace identifier checks,
 * matching outer envelope identity and record type, and role policy authorization.
 *
 * @param targetAvailability - Availability state returned by the server.
 * @param detail - Raw safe record detail envelope DTO returned by the server.
 * @param role - Active authenticated role of the viewing user.
 * @param expectedReferenceType - Canonical expected record type from the selected notification.
 * @param expectedReferenceId - Expected record ID from the selected notification.
 * @returns {boolean} True if envelope passes all security and identity checks, false otherwise.
 */
export function checkSafeEnvelopeGate(
  targetAvailability: string | null | undefined,
  detail: SafeRecordDetailDto | null | undefined,
  role: string | null | undefined,
  expectedReferenceType: string | null | undefined,
  expectedReferenceId: string | null | undefined,
): detail is SafeRecordDetailDto {
  if (targetAvailability !== 'Available') {
    return false;
  }

  if (
    !detail ||
    !role ||
    !expectedReferenceType ||
    !expectedReferenceId ||
    expectedReferenceId.trim() === ''
  ) {
    return false;
  }

  if (detail.recordType !== expectedReferenceType || detail.recordId !== expectedReferenceId) {
    return false;
  }

  return isBranchAllowedForRole(role, detail.recordType);
}
