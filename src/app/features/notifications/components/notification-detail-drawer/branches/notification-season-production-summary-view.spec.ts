import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { SeasonProductionSummaryBranchView } from './notification-season-production-summary-view';
import {
  getFieldRowValue,
  querySectionHeading,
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

  it('renders exact grade identity, values and row count when grades array is populated', () => {
    const branch: SeasonProductionSummaryBranch = {
      recordType: 'SeasonProductionSummary',
      recordId: 'summary-601',
      status: 'Published',
      title: 'Mango Harvest Summary 2026',
      payload: {
        id: 'summary-601',
        cropSeasonId: 'season-10',
        seasonName: 'Mango Harvest Season 2026',
        publishedAt: '2026-10-31T15:00:00Z',
        totalYieldKg: 25000,
        grades: [
          {
            harvestGradeId: 'grade-1',
            gradeName: 'Export Grade Premium',
            quantityKg: 15000,
            percentage: 60,
          },
          {
            harvestGradeId: 'grade-2',
            gradeName: 'Domestic Standard Grade',
            quantityKg: 10000,
            percentage: 40,
          },
        ],
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Season Name')).toBe('Mango Harvest Season 2026');
    expect(getFieldRowValue(root, 'Published At')).toBe('22:00 31/10/2026');
    expect(getFieldRowValue(root, 'Total Yield')).toBe('25.000 kg');

    const gradesHeading = querySectionHeading(root, 'Grades Summary');
    expect(gradesHeading).not.toBeNull();

    const gradeRows = root.querySelectorAll('div.border-t div.p-2\\.5');
    expect(gradeRows.length).toBe(2);

    const firstGradeText = gradeRows[0]?.textContent ?? '';
    expect(firstGradeText).toContain('Export Grade Premium');
    expect(firstGradeText).toContain('15.000 kg');
    expect(firstGradeText).toContain('(60%)');

    const secondGradeText = gradeRows[1]?.textContent ?? '';
    expect(secondGradeText).toContain('Domestic Standard Grade');
    expect(secondGradeText).toContain('10.000 kg');
    expect(secondGradeText).toContain('(40%)');
  });

  it('hides grades summary section when grades array is empty but retains summary rows', () => {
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
        grades: [],
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Season Name')).toBe('Preliminary Harvest 2026');
    expect(getFieldRowValue(root, 'Total Yield')).toBe('0 kg');
    expect(querySectionHeading(root, 'Grades Summary')).toBeNull();
  });

  it('renders exact single grade identity, 0 kg yield and (0%) percentage when grades array has a single zero-metric item', () => {
    const branch: SeasonProductionSummaryBranch = {
      recordType: 'SeasonProductionSummary',
      recordId: 'summary-603',
      status: 'Published',
      title: 'Zero Metric Harvest Summary',
      payload: {
        id: 'summary-603',
        cropSeasonId: 'season-12',
        seasonName: 'Zero Metric Harvest 2026',
        publishedAt: '2026-11-05T12:00:00Z',
        totalYieldKg: 0,
        grades: [
          {
            harvestGradeId: 'grade-zero',
            gradeName: 'Trial Processing Grade',
            quantityKg: 0,
            percentage: 0,
          },
        ],
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Season Name')).toBe('Zero Metric Harvest 2026');
    expect(getFieldRowValue(root, 'Total Yield')).toBe('0 kg');

    const gradesHeading = querySectionHeading(root, 'Grades Summary');
    expect(gradesHeading).not.toBeNull();

    const gradeRows = root.querySelectorAll('div.border-t div.p-2\\.5');
    expect(gradeRows.length).toBe(1);

    const firstGradeText = gradeRows[0]?.textContent ?? '';
    expect(firstGradeText).toContain('Trial Processing Grade');
    expect(firstGradeText).toContain('0 kg');
    expect(firstGradeText).toContain('(0%)');
  });
});
