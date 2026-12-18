import type { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models';

/**
 * Creates a raw safe record detail envelope fixture for testing.
 *
 * @param recordType - Canonical record type identifier.
 * @param recordId - Unique identifier of the target record.
 * @param status - Lifecycle status string.
 * @param title - Display title string.
 * @param overrides - Optional property overrides for the detail envelope.
 * @returns {SafeRecordDetailDto} Fully formed detail envelope DTO fixture.
 */
export function createDetailEnvelope(
  recordType: string,
  recordId: string,
  status: string,
  title: string,
  overrides?: Partial<SafeRecordDetailDto>,
): SafeRecordDetailDto {
  return {
    recordId,
    recordType,
    status,
    title,
    ...overrides,
  };
}
