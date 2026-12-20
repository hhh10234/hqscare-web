import type { SafeCareTaskDetailResponse as SafeCareTaskDetailDto } from '@api/models';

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
    detailCollectionLimit: 100,
    executionDate: '2026-11-10T08:00:00Z',
    id,
    materials: [],
    materialsCount: 3,
    priority: 'High',
    status: 'Scheduled',
    targetPlantId: null,
    targetPlantIds: [],
    targetPlantsCount: 0,
    targetRowId: null,
    targetScope: 'WholeOrchard',
    targetZoneId: null,
    taskName: 'Pruning Apple Trees',
    totalLaborCost: 150000,
    workInstructions: null,
    ...overrides,
  };
}
