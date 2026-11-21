import type { SafeCareTaskDetailDto } from '@api/models';

/**
 * Creates a valid SafeCareTaskDetailDto branch fixture with exact generated fields.
 *
 * @param id - Unique identifier matching the expected reference.
 * @param overrides - Optional property overrides for the CareTask payload.
 * @returns {SafeCareTaskDetailDto} Fully formed CareTask detail DTO fixture.
 */
export function createCareTaskBranch(
  id: string,
  overrides?: Partial<SafeCareTaskDetailDto>,
): SafeCareTaskDetailDto {
  return {
    executionDate: '2026-11-10T08:00:00Z',
    id,
    materialsCount: 3,
    priority: 'High',
    status: 'Scheduled',
    taskName: 'Pruning Apple Trees',
    totalLaborCost: 150000,
    ...overrides,
  };
}
