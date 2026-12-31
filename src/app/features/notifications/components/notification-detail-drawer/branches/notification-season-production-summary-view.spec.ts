import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { SeasonProductionSummaryBranchView } from './notification-season-production-summary-view';
import {
  getFieldRowValue,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type SeasonProductionSummaryBranch = Extract<
  ResolvedSafeBranch,
  { recordType: 'SeasonProductionSummary' }
>;

describe('SeasonProductionSummaryBranchView', () => {
  let fixture: ComponentFixture<SeasonProductionSummaryBranchView> | null = null;

  beforeEach(async () => {
    await setupBranchTestModule(SeasonProductionSummaryBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed SeasonProductionSummary resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: SeasonProductionSummaryBranch): HTMLElement {
    fixture = TestBed.createComponent(SeasonProductionSummaryBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders the season name and total yield', () => {
    const branch: SeasonProductionSummaryBranch = {
      recordType: 'SeasonProductionSummary',
      recordId: 'summary-602',
      status: 'Published',
      title: 'Preliminary Harvest Summary',
      payload: {
        id: 'summary-602',
        cropSeasonId: 'season-11',
        seasonName: 'Preliminary Harvest 2026',
        publishedAt: '2026-11-01T09:00:00Z',
        totalYieldKg: 0,
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Season Name')).toBe('Preliminary Harvest 2026');
    expect(getFieldRowValue(root, 'Total Yield')).toBe('0 kg');
  });
});
