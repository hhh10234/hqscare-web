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
    cropSeasonId: 'season-101',
    expectedDate: '2026-11-15T00:00:00Z',
    id,
    stageName: 'Flowering',
    ...overrides,
  };
}
