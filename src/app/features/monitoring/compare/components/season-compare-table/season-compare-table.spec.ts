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
    expect(compiled.textContent).toContain('Choose seasons above to see the comparison details.');
  });

  it('renders headers with season names, varieties, and Provisional tag for active season', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const table = compiled.querySelector('app-table table');
    const headings = Array.from(table?.querySelectorAll('thead th[scope="col"]') ?? []);
    expect(headings).toHaveLength(4);
    expect(headings[0]?.textContent?.trim()).toBe('No.');
    expect(headings[1]?.textContent?.trim()).toBe('Comparison item / season');
    expect(headings[2]?.textContent).toContain('Spring 2025');
    expect(headings[3]?.textContent).toContain('Spring 2026');
    const sectionCells = Array.from(table?.querySelectorAll('tbody td[colspan="4"]') ?? []);
    expect(sectionCells.map((cell) => cell.textContent?.trim())).toEqual([
      'Comparison season information',
      'Comparison harvest results',
      'Comparison income and costs',
      'Comparison data to check',
    ]);
    const metricRows = Array.from(
      table?.querySelectorAll<HTMLTableRowElement>('tbody tr:has(td.app-table-ordinal)') ?? [],
    );
    expect(metricRows.map((row) => row.cells[0]?.textContent?.trim())).toEqual(
      Array.from({ length: 11 }, (_, index) => String(index + 1)),
    );
    const yieldRow = metricRows.find(
      (row) => row.cells[1]?.textContent?.trim() === 'Comparison total harvested weight',
    );
    expect(Array.from(yieldRow?.cells ?? [], (cell) => cell.textContent?.trim())).toEqual([
      '3',
      'Comparison total harvested weight',
      '25.000 kg',
      '32.000 kg',
    ]);
    expect(compiled.textContent).toContain('Spring 2025');
    expect(compiled.textContent).toContain('Spring 2026');
    expect(compiled.textContent).toContain('Ri6');
    expect(compiled.textContent).toContain('Monthong');

    const provisionalTag = compiled.querySelector('.data-provisional-tag');
    expect(provisionalTag).toBeTruthy();
    expect(provisionalTag?.textContent).toContain('Comparison figures may change');
  });

  it('renders total actual yield and does not render rejected yield row', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('25.000 kg');
    expect(compiled.textContent).toContain('32.000 kg');
    expect(compiled.textContent).not.toContain('Total Rejected Yield');
  });

  it('indicates inconsistent cost attribution and unrecorded tasks', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Comparison cost allocation has no detected mismatch');
    expect(compiled.textContent).toContain('Comparison cost allocation needs review');
    expect(compiled.textContent).toContain('2 comparison tasks without labor costs');
  });

  it('formats null values gracefully with dash', () => {
    expect(component.formatKg(null)).toBe('—');
    expect(component.formatVnd(null)).toBe('—');
  });
});
