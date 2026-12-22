import type { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { checkSafeEnvelopeGate } from '../notification-safe-gate.util';

/**
 * Resolves an InventoryItem safe branch from raw envelope detail.
 *
 * Verifies full envelope security gate, confirms canonical InventoryItem record type,
 * and validates that inner payload identity matches expected reference ID.
 *
 * @param targetAvailability - Availability state returned by the server.
 * @param detail - Raw safe record detail envelope DTO returned by the server.
 * @param role - Active authenticated role of the viewing user.
 * @param expectedReferenceType - Canonical expected record type from the selected notification.
 * @param expectedReferenceId - Expected record ID from the selected notification.
 * @returns {Extract<ResolvedSafeBranch, { recordType: 'InventoryItem' }> | null} InventoryItem branch projection or null.
 */
export function resolveInventoryItemBranch(
  targetAvailability: string | null | undefined,
  detail: SafeRecordDetailDto | null | undefined,
  role: string | null | undefined,
  expectedReferenceType: string | null | undefined,
  expectedReferenceId: string | null | undefined,
): Extract<ResolvedSafeBranch, { recordType: 'InventoryItem' }> | null {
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

  if (detail.recordType !== 'InventoryItem') {
    return null;
  }

  const branch = detail.inventoryItem;
  if (!branch || branch.id !== expectedReferenceId) {
    return null;
  }

  return {
    payload: branch,
    recordId: detail.recordId,
    recordType: 'InventoryItem',
    status: detail.status,
    title: detail.title,
  };
}
