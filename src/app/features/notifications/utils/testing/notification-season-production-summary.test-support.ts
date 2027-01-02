import type { SafeSeasonProductionSummaryDetailResponse as SafeSeasonProductionSummaryDetailDto } from '@api/models';

/**
 * Creates a valid SafeSeasonProductionSummaryDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the SeasonProductionSummary payload.
 * @returns {SafeSeasonProductionSummaryDetailDto} Fully formed SeasonProductionSummary detail DTO fixture.
 */
export function createSeasonProductionSummaryBranch(
  id: string,
  overrides?: Partial<SafeSeasonProductionSummaryDetailDto>,
): SafeSeasonProductionSummaryDetailDto {
  return {
    cropSeasonId: 'crop-season-sps-2026',
    id,
    publishedAt: '2026-06-30T10:00:00Z',
    seasonName: 'Export Durian Season 2026',
    totalYieldKg: 20000,
    ...overrides,
  };
}
