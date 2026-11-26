import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CropSeasonComparisonItemDto } from '@app/features/monitoring/models/season-compare.model';
import { SeasonCompareYieldChart } from './season-compare-yield-chart';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

describe('SeasonCompareYieldChart', () => {
  let fixture: ComponentFixture<SeasonCompareYieldChart>;
  let component: SeasonCompareYieldChart;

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
      imports: [SeasonCompareYieldChart],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SeasonCompareYieldChart);
    component = fixture.componentInstance;
  });

  it('renders empty message when no seasons provided', () => {
    fixture.componentRef.setInput('seasons', []);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Select seasons to visualize yield comparison.');
  });

  it('renders SVG bars with calculated coordinates and dimensions', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    expect(component.bars().length).toBe(2);
    expect(component.bars()[0].value).toBe(25000);
    expect(component.bars()[1].value).toBe(32000);

    const svgBars = fixture.nativeElement.querySelectorAll('rect');
    expect(svgBars.length).toBe(2);
  });

  it('formats kilograms with standard grouping', () => {
    expect(component.formatKg(25000)).toContain('25.000 kg');
    expect(component.formatKg(1200)).toContain('1.200 kg');
  });

  it('marks active season with isProvisional and renders Provisional badge', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    expect(component.bars()[0].isProvisional).toBe(false);
    expect(component.bars()[1].isProvisional).toBe(true);

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Provisional');
  });

  it('renders total actual yield and does not render rejected yield metrics', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('25.000 kg');
    expect(compiled.textContent).toContain('32.000 kg');
    expect(compiled.textContent).not.toContain('Rejected');
  });

  it('maintains stable entity badges across reordering and subsetting (R4)', () => {
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();

    const originalBars = component.bars();
    const badgeS1 = originalBars.find((b) => b.seasonId === 's-1')?.badge;
    const badgeS2 = originalBars.find((b) => b.seasonId === 's-2')?.badge;
    expect(badgeS1).toBe('S1');
    expect(badgeS2).toBe('S2');

    // Reorder: [s-2, s-1]
    fixture.componentRef.setInput('seasons', [mockSeasons[1], mockSeasons[0]]);
    fixture.detectChanges();

    const reorderedBars = component.bars();
    expect(reorderedBars.find((b) => b.seasonId === 's-1')?.badge).toBe(badgeS1);
    expect(reorderedBars.find((b) => b.seasonId === 's-2')?.badge).toBe(badgeS2);

    // Subset: [s-2]
    fixture.componentRef.setInput('seasons', [mockSeasons[1]]);
    fixture.detectChanges();

    const subsetBars = component.bars();
    expect(subsetBars.find((b) => b.seasonId === 's-2')?.badge).toBe(badgeS2);
  });

  it('assigns distinct secondary badges to UUIDs sharing identical trailing chunks and maintains them under reorder/subsetting', () => {
    const uuid1 = '00000001-0000-4000-8000-000000000001';
    const uuid2 = '00000009-0000-4000-8000-000000000001';

    const collidingSeasons: CropSeasonComparisonItemDto[] = [
      {
        ...mockSeasons[0],
        cropSeasonId: uuid1,
        seasonName: 'Season Alpha',
      },
      {
        ...mockSeasons[1],
        cropSeasonId: uuid2,
        seasonName: 'Season Beta',
      },
    ];

    fixture.componentRef.setInput('seasons', collidingSeasons);
    fixture.detectChanges();

    const bars = component.bars();
    const bar1 = bars.find((b) => b.seasonId === uuid1);
    const bar2 = bars.find((b) => b.seasonId === uuid2);

    expect(bar1).toBeTruthy();
    expect(bar2).toBeTruthy();
    expect(bar1?.badge).toBe('S1');
    expect(bar2?.badge).toBe('S2');
    expect(bar1?.badge).not.toBe(bar2?.badge);

    // Reorder: [uuid2, uuid1]
    fixture.componentRef.setInput('seasons', [collidingSeasons[1], collidingSeasons[0]]);
    fixture.detectChanges();

    const reorderedBars = component.bars();
    expect(reorderedBars.find((b) => b.seasonId === uuid1)?.badge).toBe('S1');
    expect(reorderedBars.find((b) => b.seasonId === uuid2)?.badge).toBe('S2');

    // Subset: [uuid2]
    fixture.componentRef.setInput('seasons', [collidingSeasons[1]]);
    fixture.detectChanges();

    const subsetBars = component.bars();
    expect(subsetBars.find((b) => b.seasonId === uuid2)?.badge).toBe('S2');
  });
});
