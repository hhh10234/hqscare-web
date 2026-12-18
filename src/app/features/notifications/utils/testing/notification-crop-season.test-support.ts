import type { SafeCropSeasonDetailResponse as SafeCropSeasonDetailDto } from '@api/models';

/**
 * Creates a valid SafeCropSeasonDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the CropSeason payload.
 * @returns {SafeCropSeasonDetailDto} Fully formed CropSeason detail DTO fixture.
 */
export function createCropSeasonBranch(
  id: string,
  overrides?: Partial<SafeCropSeasonDetailDto>,
): SafeCropSeasonDetailDto {
  return {
    endDate: null,
    id,
    seasonName: 'Spring 2026',
    startDate: '2026-03-01T00:00:00Z',
    status: 'InHarvest',
    zoneId: 'zone-101',
    zoneName: 'North Zone',
    ...overrides,
  };
}
