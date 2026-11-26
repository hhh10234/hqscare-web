import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CropSeasonComparisonItemDto } from '@app/features/monitoring/models/season-compare.model';
import { SeasonCompareFinancialChart } from './season-compare-financial-chart';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('SeasonCompareFinancialChart', () => {
  let fixture: ComponentFixture<SeasonCompareFinancialChart>;
  let component: SeasonCompareFinancialChart;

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
        gradeDistributions: [],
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
      variety: 'Ri6',
      startDate: '2026-01-01',
      endDate: null,
      status: 'Active',
      yieldMetrics: {
        totalActualYieldKg: 32000,
        gradeDistributions: [],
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
        unrecordedLaborTasksCount: 0,
      },
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonCompareFinancialChart],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SeasonCompareFinancialChart);
    component = fixture.componentInstance;
  });

  it('renders empty message when no seasons provided', () => {
    fixture.componentRef.setInput('seasons', []);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Select seasons to visualize financial comparison.');
  });

  it('renders SVG grouped bars for Revenue, Operational Cost, and Margin', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    expect(component.metricGroups().length).toBe(3);
    const rects = fixture.nativeElement.querySelectorAll('rect');
    // 3 groups * 2 seasons = 6 bars
    expect(rects.length).toBe(6);
  });

  it('renders fail-closed warning banner when hasInconsistentAttribution is true', () => {
    const seasonsWithInconsistent = [
      mockSeasons[0],
      {
        ...mockSeasons[1],
        financialMetrics: {
          ...mockSeasons[1].financialMetrics,
          hasInconsistentAttribution: true,
        },
      },
    ];

    fixture.componentRef.setInput('seasons', seasonsWithInconsistent);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.data-inconsistent-attribution-warning');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain(
      'Cost breakdown cannot be reliably displayed due to inconsistent cost attribution.',
    );
  });

  it('formats compact and full VND currency accurately', () => {
    expect(component.formatCompactVnd(50000000)).toBe('50 tr');
    expect(component.formatCompactVnd(1500000000)).toBe('1.5 tỷ');
    expect(component.formatVnd(20000000)).toContain('20.000.000 đ');
  });
});
