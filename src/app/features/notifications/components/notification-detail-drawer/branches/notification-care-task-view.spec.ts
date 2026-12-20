import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import { CareTaskBranchView } from './notification-care-task-view';
import {
  getFieldRowValue,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type CareTaskBranch = Extract<ResolvedSafeBranch, { recordType: 'CareTask' }>;

describe('CareTaskBranchView', () => {
  let fixture: ComponentFixture<CareTaskBranchView> | null = null;

  beforeEach(async () => {
    await setupBranchTestModule(CareTaskBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed CareTask resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: CareTaskBranch): HTMLElement {
    fixture = TestBed.createComponent(CareTaskBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders exact priority in field row when populated with non-null value', () => {
    const branch: CareTaskBranch = {
      recordType: 'CareTask',
      recordId: 'task-101',
      status: 'Completed',
      title: 'Weeding Orchard Row A',
      payload: createCareTaskBranch('task-101', {
        taskName: 'Weeding Orchard Row A',
        executionDate: '2026-11-09T08:00:00Z',
        priority: 'High',
        status: 'Completed',
        materialsCount: 3,
        totalLaborCost: 450000,
      }),
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Task Name')).toBe('Weeding Orchard Row A');
    expect(getFieldRowValue(root, 'Priority')).toBe('High');
    expect(getFieldRowValue(root, 'Execution Date')).toBe('09/11/2026');
    expect(getFieldRowValue(root, 'Materials Count')).toBe('3');
    expect(getFieldRowValue(root, 'Labor Cost')).toBe('450.000');
  });

  it('renders fallback dash in priority field row when priority is null', () => {
    const branch: CareTaskBranch = {
      recordType: 'CareTask',
      recordId: 'task-102',
      status: 'InProgress',
      title: 'Fertilizing Row B',
      payload: createCareTaskBranch('task-102', {
        taskName: 'Fertilizing Row B',
        executionDate: '2026-11-10T10:00:00Z',
        priority: null,
        status: 'InProgress',
        materialsCount: 1,
        totalLaborCost: 200000,
      }),
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Priority')).toBe('—');
    expect(getFieldRowValue(root, 'Task Name')).toBe('Fertilizing Row B');
  });

  it('renders fallback dash in labor cost field row when totalLaborCost is null', () => {
    const branch: CareTaskBranch = {
      recordType: 'CareTask',
      recordId: 'task-103',
      status: 'Pending',
      title: 'Soil Aeration',
      payload: createCareTaskBranch('task-103', {
        taskName: 'Soil Aeration',
        executionDate: '2026-11-12',
        priority: 'Normal',
        status: 'Pending',
        materialsCount: 0,
        totalLaborCost: null,
      }),
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Labor Cost')).toBe('—');
  });

  it('renders target scope, target plant counts, bounded notices, and materials table (UC-083/086 Delta 2)', () => {
    const branch: CareTaskBranch = {
      recordType: 'CareTask',
      recordId: 'task-104',
      status: 'InProgress',
      title: 'Pruning Zone A',
      payload: createCareTaskBranch('task-104', {
        taskName: 'Pruning Zone A',
        targetScope: 'SpecificPlants',
        targetZoneId: 'zone-01',
        targetRowId: 'row-05',
        targetPlantId: 'plant-12',
        targetPlantsCount: 150,
        targetPlantIds: ['plant-12', 'plant-13'],
        workInstructions: 'Prune dry branches only',
        materialsCount: 5,
        materials: [
          {
            id: 'mat-1',
            inventoryItemId: 'inv-1',
            itemName: 'Pruning Shears Blade',
            plannedQuantity: 2,
            reservedQuantity: 2,
            actualQuantityUsed: null,
            returnedQuantity: null,
            damagedQuantity: null,
            lostQuantity: null,
          },
        ],
      }),
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Target Scope')).toBe('SpecificPlants');
    expect(getFieldRowValue(root, 'Zone ID')).toBe('zone-01');
    expect(getFieldRowValue(root, 'Row ID')).toBe('row-05');
    expect(getFieldRowValue(root, 'Plant ID')).toBe('plant-12');
    expect(getFieldRowValue(root, 'Target Plants')).toBe('150');

    // Bounded notice for plants
    const plantNotice = root.querySelector('.data-target-plants-bounded-notice');
    expect(plantNotice).toBeTruthy();
    expect(plantNotice?.textContent).toContain('2 / 150');

    // Rendered target plant ID tokens (at least two distinct IDs asserted in DOM per §7.12)
    const plantTokens = root.querySelectorAll('.data-target-plant-ids span');
    expect(plantTokens.length).toBe(2);
    expect(root.textContent).toContain('plant-12');
    expect(root.textContent).toContain('plant-13');

    // Work instructions
    const workInst = root.querySelector('.data-work-instructions');
    expect(workInst).toBeTruthy();
    expect(workInst?.textContent).toContain('Prune dry branches only');

    // Materials table and bounded notice
    const matNotice = root.querySelector('.data-materials-bounded-notice');
    expect(matNotice).toBeTruthy();
    expect(matNotice?.textContent).toContain('1 / 5');

    const matTable = root.querySelector('app-table.data-materials-table table');
    expect(matTable).toBeTruthy();
    expect(matTable?.textContent).toContain('Pruning Shears Blade');
    expect(matTable?.textContent).toContain('Pending');
  });

  it('renders the materials empty message inside the detail table', () => {
    const branch: CareTaskBranch = {
      recordType: 'CareTask',
      recordId: 'task-empty-materials',
      status: 'InProgress',
      title: 'Pruning',
      payload: createCareTaskBranch('task-empty-materials', { materials: [], materialsCount: 0 }),
    };
    const root = createView(branch);
    const table = root.querySelector('app-table.data-materials-table table');
    expect(table?.querySelector('thead')).not.toBeNull();
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No materials recorded for this task.',
    );
    expect(root.querySelector('.data-materials-bounded-notice')).toBeNull();
  });

  it('renders distinct target plant IDs into the DOM directly from payload (Delta 2 / §7.12)', () => {
    const branch: CareTaskBranch = {
      recordType: 'CareTask',
      recordId: 'task-105',
      status: 'InProgress',
      title: 'Targeted Tree Spraying',
      payload: createCareTaskBranch('task-105', {
        taskName: 'Targeted Tree Spraying',
        targetPlantsCount: 2,
        targetPlantIds: ['plant-alpha-001', 'plant-beta-002'],
      }),
    };

    const root = createView(branch);

    const plantContainer = root.querySelector('.data-target-plant-ids');
    expect(plantContainer).toBeTruthy();
    expect(plantContainer?.textContent).toContain('plant-alpha-001');
    expect(plantContainer?.textContent).toContain('plant-beta-002');
  });
});
