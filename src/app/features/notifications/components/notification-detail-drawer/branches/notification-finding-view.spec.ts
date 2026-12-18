import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { FindingBranchView } from './notification-finding-view';
import {
  getFieldRowValue,
  queryFieldRow,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type FindingBranch = Extract<ResolvedSafeBranch, { recordType: 'Finding' }>;

describe('FindingBranchView', () => {
  let fixture: ComponentFixture<FindingBranchView> | null = null;

  beforeEach(async () => {
    await setupBranchTestModule(FindingBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed Finding resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: FindingBranch): HTMLElement {
    fixture = TestBed.createComponent(FindingBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders exact scope and notes when both are populated with non-null values', () => {
    const branch: FindingBranch = {
      recordType: 'Finding',
      recordId: 'find-301',
      status: 'Open',
      title: 'Aphid Infestation on North Plot',
      payload: {
        id: 'find-301',
        description: 'Aphid colonies observed on shoot tips',
        affectedScope: 'North Plot Sector 4',
        observationDate: '2026-10-15',
        notes: 'Immediate application of organic soap recommended',
        status: 'Open',
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Description')).toBe('Aphid colonies observed on shoot tips');
    expect(getFieldRowValue(root, 'Scope')).toBe('North Plot Sector 4');
    expect(getFieldRowValue(root, 'Observation Date')).toBe('15/10/2026');
    expect(getFieldRowValue(root, 'Notes')).toBe(
      'Immediate application of organic soap recommended',
    );
  });

  it('renders fallback dash in scope field row when affectedScope is null', () => {
    const branch: FindingBranch = {
      recordType: 'Finding',
      recordId: 'find-302',
      status: 'Resolved',
      title: 'Minor Leaf Blight',
      payload: {
        id: 'find-302',
        description: 'Early fungal spots on foliage',
        affectedScope: null,
        observationDate: '2026-10-18T14:30:00Z',
        notes: 'Leaves pruned and disposed safely',
        status: 'Resolved',
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Scope')).toBe('—');
    expect(getFieldRowValue(root, 'Description')).toBe('Early fungal spots on foliage');
    expect(getFieldRowValue(root, 'Notes')).toBe('Leaves pruned and disposed safely');
  });

  it('omits notes row entirely when notes is null', () => {
    const branch: FindingBranch = {
      recordType: 'Finding',
      recordId: 'find-303',
      status: 'Pending',
      title: 'Water Leak',
      payload: {
        id: 'find-303',
        description: 'Irrigation pipe drip at zone boundary',
        affectedScope: 'Drip line B',
        observationDate: '2026-10-20',
        notes: null,
        status: 'Pending',
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Description')).toBe('Irrigation pipe drip at zone boundary');
    expect(getFieldRowValue(root, 'Scope')).toBe('Drip line B');
    expect(queryFieldRow(root, 'Notes')).toBeNull();
  });
});
