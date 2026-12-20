import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { ExpectedCareBranchView } from './notification-expected-care-view';
import {
  getFieldRowValue,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type ExpectedCareBranch = Extract<ResolvedSafeBranch, { recordType: 'ExpectedCare' }>;

describe('ExpectedCareBranchView', () => {
  let fixture: ComponentFixture<ExpectedCareBranchView> | null = null;

  beforeEach(async () => {
    await setupBranchTestModule(ExpectedCareBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed ExpectedCare resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: ExpectedCareBranch): HTMLElement {
    fixture = TestBed.createComponent(ExpectedCareBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders exact stageName in field row when populated with non-null value', () => {
    const branch: ExpectedCareBranch = {
      recordType: 'ExpectedCare',
      recordId: 'care-201',
      status: 'Scheduled',
      title: 'Pruning Apple Trees',
      payload: {
        id: 'care-201',
        careType: 'Pruning',
        cropSeasonId: 'season-1',
        expectedDate: '2026-12-01',
        stageName: 'Fruit Set Stage',
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Care Type')).toBe('Pruning');
    expect(getFieldRowValue(root, 'Stage')).toBe('Fruit Set Stage');
    expect(getFieldRowValue(root, 'Expected Date')).toBe('01/12/2026');
  });

  it('renders fallback dash in stage field row when stageName is null', () => {
    const branch: ExpectedCareBranch = {
      recordType: 'ExpectedCare',
      recordId: 'care-202',
      status: 'Pending',
      title: 'Pest Inspection',
      payload: {
        id: 'care-202',
        careType: 'PestInspection',
        cropSeasonId: 'season-2',
        expectedDate: '2026-12-15T00:00:00Z',
        stageName: null,
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Stage')).toBe('—');
    expect(getFieldRowValue(root, 'Care Type')).toBe('PestInspection');
    expect(getFieldRowValue(root, 'Expected Date')).toBe('15/12/2026');
  });
});
