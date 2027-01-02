import type { SafeExpectedCareDetailResponse as SafeExpectedCareDetailDto } from '@api/models';

/**
 * Creates a valid SafeExpectedCareDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the ExpectedCare payload.
 * @returns {SafeExpectedCareDetailDto} Fully formed ExpectedCare detail DTO fixture.
 */
export function createExpectedCareBranch(
  id: string,
  overrides?: Partial<SafeExpectedCareDetailDto>,
): SafeExpectedCareDetailDto {
  return {
    careType: 'PestControl',
    complianceStatus: 'Planned',
    dueWindowStart: '2026-11-14',
    dueWindowEnd: '2026-11-16',
    enforcementLevel: 'Mandatory',
    occurrenceNumber: 1,
    linkedCareTaskId: null,
    linkedCareTaskStatus: null,
    cropSeasonId: 'season-101',
    expectedDate: '2026-11-15T00:00:00Z',
    id,
    stageName: 'Flowering',
    ...overrides,
  };
}
