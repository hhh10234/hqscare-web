import type { SafeFindingDetailResponse as SafeFindingDetailDto } from '@api/models';

/**
 * Creates a valid SafeFindingDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the Finding payload.
 * @returns {SafeFindingDetailDto} Fully formed Finding detail DTO fixture.
 */
export function createFindingBranch(
  id: string,
  overrides?: Partial<SafeFindingDetailDto>,
): SafeFindingDetailDto {
  return {
    affectedScope: 'Zone A - Row 3',
    description: 'Aphid infestation detected on leaves',
    id,
    notes: 'Requires targeted spraying',
    observationDate: '2026-11-05T09:30:00Z',
    status: 'Investigating',
    ...overrides,
  };
}
