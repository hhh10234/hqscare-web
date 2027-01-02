import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  TranslateService,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CropSeasonComparisonItemDto } from '@core/monitoring/models/season-compare.model';
import { SeasonCompareYieldChart } from './season-compare-yield-chart';

import { firstValueFrom } from 'rxjs';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';

declare const require: (id: 'fs') => { readFileSync: (path: string, encoding: string) => string };

/** Read and validate shipped translations instead of duplicating their values.
 * @returns {Record<string, string>} Real Vietnamese catalog.
 */
function dictionary(): Record<string, string> {
  const raw: unknown = JSON.parse(require('fs').readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') throw new Error('Invalid translation');
    result[key] = value;
  }
  return result;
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
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('en'));
    fixture = TestBed.createComponent(SeasonCompareYieldChart);
    component = fixture.componentInstance;
  });

  it('renders empty message when no seasons provided', () => {
    fixture.componentRef.setInput('seasons', []);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Choose seasons above to compare harvested weight.');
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

  it('shows plain Vietnamese copy and full wrapping legend names with reactive English fallback', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    await firstValueFrom(translate.use('vi'));
    const name = 'A long harvest season name that must remain fully readable in the legend';
    fixture.componentRef.setInput('seasons', [{ ...mockSeasons[1], seasonName: name }]);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('h3')?.textContent).toContain('So sánh sản lượng thu hoạch');
    expect(host.textContent).toContain('Khối lượng đã thu hoạch của từng mùa vụ.');
    expect(host.textContent).toContain('Số liệu còn thay đổi');
    expect(host.textContent).toContain('Đã thu hoạch');
    const label = Array.from(host.querySelectorAll('span')).find(
      (node) => node.textContent?.trim() === name,
    );
    expect(label).toBeDefined();
    expect(label?.classList.contains('whitespace-normal')).toBe(true);
    expect(label?.classList.contains('break-words')).toBe(true);
    expect(label?.classList.contains('truncate')).toBe(false);
    expect(host.querySelector('svg')?.getAttribute('aria-label')).toBe(
      'Biểu đồ sản lượng thu hoạch theo mùa vụ',
    );
    await firstValueFrom(translate.use('en'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('h3')?.textContent).toContain('Compare season harvest weight');
    expect(host.textContent).toContain('Comparison figures may change');
  });

  it('shows all twenty named harvest facts before a closed optional plot without losing zero or provisional status', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    await firstValueFrom(translate.use('vi'));
    const seasons = Array.from({ length: 20 }, (_, index) => ({
      ...mockSeasons[index % 2],
      cropSeasonId: `harvest-${index}`,
      seasonName: `Mùa vụ ${index + 1} với tên dài do người dùng nhập cần được giữ nguyên`,
      yieldMetrics: { totalActualYieldKg: index * 1250, gradeDistributions: [] },
    }));
    fixture.componentRef.setInput('seasons', seasons);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const facts = root.querySelector('[data-yield-facts]');
    const plot = root.querySelector<HTMLDetailsElement>('[data-yield-plot]');
    expect(plot).not.toBeNull();
    expect(plot?.open).toBe(false);
    expect(plot?.querySelector('summary')?.textContent?.trim()).toBe('Xem biểu đồ thu hoạch');
    expect(facts?.compareDocumentPosition(plot ?? root)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(facts?.closest('details')).toBeNull();
    expect(root.querySelectorAll('[data-yield-season]')).toHaveLength(20);
    expect(
      Array.from(root.querySelectorAll('[data-yield-name]'), (node) => node.textContent?.trim()),
    ).toEqual(seasons.map((season) => season.seasonName));
    expect(
      Array.from(root.querySelectorAll('[data-yield-value]'), (node) => node.textContent?.trim()),
    ).toEqual(component.bars().map((bar) => bar.formattedValue));
    expect(root.querySelector('[data-yield-value]')?.textContent?.trim()).toBe('0 kg');
    expect(facts?.querySelectorAll('p-tag')).toHaveLength(10);
    expect(plot?.querySelectorAll('rect')).toHaveLength(20);
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();
    expect(plot?.querySelector('summary')?.textContent?.trim()).toBe('View the harvest chart');
    expect(root.querySelector('[data-yield-name]')?.textContent?.trim()).toBe(
      seasons[0].seasonName,
    );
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
    expect(compiled.textContent).toContain('Comparison figures may change');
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
