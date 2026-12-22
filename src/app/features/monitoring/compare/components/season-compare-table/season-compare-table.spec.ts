import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CropSeasonComparisonItemDto } from '@core/monitoring/models/season-compare.model';
import { SeasonCompareTable } from './season-compare-table';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('SeasonCompareTable', () => {
  let fixture: ComponentFixture<SeasonCompareTable>;
  let component: SeasonCompareTable;

  const mockSeasons: CropSeasonComparisonItemDto[] = [
    {
      cropSeasonId: 's-1',
      seasonName: 'Spring 2025',
      variety: 'Ri6',
      startDate: '2025-01-01',
      endDate: '2025-06-30',
      status: 'Completed',
      yieldMetrics: {
        totalActualYieldKg: 25000,
        gradeDistributions: [
          { gradeId: 'g-1', gradeName: 'Grade Premium', totalKg: 15000, percentage: 60 },
          { gradeId: 'g-2', gradeName: 'Grade Standard', totalKg: 10000, percentage: 40 },
        ],
      },
      financialMetrics: {
        totalRecordedLaborCost: 20000000,
        totalVerifiedConsumableCost: 15000000,
        totalDirectExpenses: 5000000,
        totalRecordedRevenue: 80000000,
        estimatedOperationalCost: 40000000,
        estimatedMargin: 40000000,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        unrecordedLaborTasksCount: 0,
      },
    },
    {
      cropSeasonId: 's-2',
      seasonName: 'Spring 2026',
      variety: 'Monthong',
      startDate: '2026-01-01',
      endDate: null,
      status: 'Active',
      yieldMetrics: {
        totalActualYieldKg: 32000,
        gradeDistributions: [
          { gradeId: 'g-3', gradeName: 'Grade Premium', totalKg: 20000, percentage: 62.5 },
          { gradeId: 'g-4', gradeName: 'Export Grade', totalKg: 12000, percentage: 37.5 },
        ],
      },
      financialMetrics: {
        totalRecordedLaborCost: 22000000,
        totalVerifiedConsumableCost: 18000000,
        totalDirectExpenses: 6000000,
        totalRecordedRevenue: 95000000,
        estimatedOperationalCost: 46000000,
        estimatedMargin: 49000000,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        unrecordedLaborTasksCount: 2,
        hasInconsistentAttribution: true,
      },
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonCompareTable],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SeasonCompareTable);
    component = fixture.componentInstance;
  });

  it('renders empty message when no seasons provided', () => {
    fixture.componentRef.setInput('seasons', []);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain(
      'Select seasons to inspect detailed comparative metrics.',
    );
  });

  it('renders headers with season names, varieties, and Provisional tag for active season', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const table = compiled.querySelector('app-table table');
    const headings = Array.from(table?.querySelectorAll('thead th[scope="col"]') ?? []);
    expect(headings).toHaveLength(4);
    expect(headings[0]?.textContent?.trim()).toBe('No.');
    expect(headings[1]?.textContent?.trim()).toBe('Metric / Season');
    expect(headings[2]?.textContent).toContain('Spring 2025');
    expect(headings[3]?.textContent).toContain('Spring 2026');
    const sectionCells = Array.from(table?.querySelectorAll('tbody td[colspan="4"]') ?? []);
    expect(sectionCells.map((cell) => cell.textContent?.trim())).toEqual([
      'General Information',
      'Harvest & Yield Performance',
      'Financial Overview',
      'Data Quality & Integrity',
    ]);
    const metricRows = Array.from(
      table?.querySelectorAll<HTMLTableRowElement>('tbody tr:has(td.app-table-ordinal)') ?? [],
    );
    expect(metricRows.map((row) => row.cells[0]?.textContent?.trim())).toEqual(
      Array.from({ length: 15 }, (_, index) => String(index + 1)),
    );
    const yieldRow = metricRows.find(
      (row) => row.cells[1]?.textContent?.trim() === 'Total Actual Yield',
    );
    expect(Array.from(yieldRow?.cells ?? [], (cell) => cell.textContent?.trim())).toEqual([
      '3',
      'Total Actual Yield',
      '25.000 kg',
      '32.000 kg',
    ]);
    expect(compiled.textContent).toContain('Spring 2025');
    expect(compiled.textContent).toContain('Spring 2026');
    expect(compiled.textContent).toContain('Ri6');
    expect(compiled.textContent).toContain('Monthong');

    const provisionalTag = compiled.querySelector('.data-provisional-tag');
    expect(provisionalTag).toBeTruthy();
    expect(provisionalTag?.textContent).toContain('Provisional');
  });

  it('collects dynamic grades by gradeId without collapsing duplicate gradeName across different gradeIds', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const grades = component.allGrades();
    expect(grades.length).toBe(4);
    expect(grades.map((g) => g.gradeId)).toEqual(['g-1', 'g-2', 'g-3', 'g-4']);

    // Two distinct rows with name 'Grade Premium' exist due to different gradeIds
    const premiumGrades = grades.filter((g) => g.gradeName === 'Grade Premium');
    expect(premiumGrades.length).toBe(2);
    expect(premiumGrades[0].gradeId).toBe('g-1');
    expect(premiumGrades[1].gradeId).toBe('g-3');
  });

  it('renders total actual yield and does not render rejected yield row', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('25.000 kg');
    expect(compiled.textContent).toContain('32.000 kg');
    expect(compiled.textContent).not.toContain('Total Rejected Yield');
  });

  it('renders dynamic grade row for grades containing special names like Rejected or Grade A without bucket inference', () => {
    const specialSeason: CropSeasonComparisonItemDto = {
      ...mockSeasons[0],
      yieldMetrics: {
        totalActualYieldKg: 10000,
        gradeDistributions: [
          {
            gradeId: 'spec-1',
            gradeName: 'Loại thải (QC Rejected)',
            totalKg: 1000,
            percentage: 10,
          },
          { gradeId: 'spec-2', gradeName: 'Grade A Export', totalKg: 9000, percentage: 90 },
        ],
      },
    };

    fixture.componentRef.setInput('seasons', [specialSeason]);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Loại thải (QC Rejected)');
    expect(compiled.textContent).toContain('Grade A Export');
    expect(compiled.textContent).not.toContain('Total Rejected Yield');
  });

  it('indicates inconsistent cost attribution and unrecorded tasks', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Consistent');
    expect(compiled.textContent).toContain('Inconsistent');
    expect(compiled.textContent).toContain('2 tasks missing cost');
  });

  it('formats null values gracefully with dash', () => {
    expect(component.formatKg(null)).toBe('—');
    expect(component.formatVnd(null)).toBe('—');
  });
});
