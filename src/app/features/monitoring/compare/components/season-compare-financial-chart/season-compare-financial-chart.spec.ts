import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  TranslateService,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { CropSeasonComparisonItemDto } from '@core/monitoring/models/season-compare.model';
import { SeasonCompareFinancialChart } from './season-compare-financial-chart';

import { firstValueFrom } from 'rxjs';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';

declare const require: (id: 'fs') => { readFileSync: (path: string, encoding: string) => string };

/** Load the real flat Vietnamese catalog with runtime validation.
 * @returns {Record<string, string>} Shipped translation entries.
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
      imports: [SeasonCompareFinancialChart],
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
    fixture = TestBed.createComponent(SeasonCompareFinancialChart);
    component = fixture.componentInstance;
  });

  it('keeps a meaningful currency unit with the empty English catalog and shipped Vietnamese', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('h3')?.textContent).toContain('Currency: VND');
    expect(root.querySelector('h3')?.textContent).not.toContain('Comparison chart currency');
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    expect(root.querySelector('h3')?.textContent).toContain('Đơn vị: đồng');
  });

  it('renders empty message when no seasons provided', () => {
    fixture.componentRef.setInput('seasons', []);
    fixture.detectChanges();

    const compiled = fixture.nativeElement;
    expect(compiled.textContent).toContain('Choose seasons above to compare income and costs.');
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
      'Some costs have inconsistent season allocation. The cost comparison cannot be displayed reliably.',
    );
  });

  it.each([-250000, -6000000, 0])(
    'separates signed tick labels while preserving values for margin %s',
    async (margin) => {
      const season = {
        ...mockSeasons[0],
        financialMetrics: {
          ...mockSeasons[0].financialMetrics,
          totalRecordedRevenue: 5000000,
          estimatedOperationalCost: 800000,
          estimatedMargin: margin,
        },
      };
      fixture.componentRef.setInput('seasons', [season]);
      fixture.detectChanges();
      await fixture.whenStable();
      const ticks = component.yGridlines();
      expect(ticks.filter((tick) => tick.isZero)).toHaveLength(1);
      for (let index = 1; index < ticks.length; index++) {
        expect(ticks[index].y - ticks[index - 1].y).toBeGreaterThanOrEqual(24);
      }
      expect(component.minAmount()).toBe(margin < 0 ? Math.floor(margin * 1.15) : 0);
      expect(component.metricGroups().map((group) => group.bars[0].value)).toEqual([
        5000000,
        800000,
        margin,
      ]);
      expect(component.metricGroups()[2].bars[0].y).toBe(
        margin < 0
          ? component.zeroBaselineY()
          : component.zeroBaselineY() - component.metricGroups()[2].bars[0].height,
      );
    },
  );

  it('keeps zero and unavailable figures distinct with readable ticks', async () => {
    fixture.componentRef.setInput('seasons', [
      {
        ...mockSeasons[0],
        financialMetrics: {
          ...mockSeasons[0].financialMetrics,
          totalRecordedRevenue: 0,
          estimatedOperationalCost: null,
          estimatedMargin: null,
        },
      },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.metricGroups().map((group) => group.bars[0].value)).toEqual([0, null, null]);
    expect(component.metricGroups().map((group) => group.bars[0].formattedValue)).toEqual([
      '0 đ',
      '—',
      '—',
    ]);
    expect(component.yGridlines().filter((tick) => tick.isZero)).toHaveLength(1);
  });

  it('translates real chart labels and accessible bars without cached Vietnamese leaking into English', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    await firstValueFrom(translate.use('vi'));
    fixture.componentRef.setInput('seasons', mockSeasons);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('h3')?.textContent).toContain('So sánh tiền thu và chi phí');
    expect(host.querySelector('h3')?.textContent).toContain('đồng');
    expect(host.textContent).toContain('Thu − chi ước tính');
    expect(host.textContent).toContain('Đây chưa phải lợi nhuận cuối cùng.');
    expect(host.querySelector('rect')?.getAttribute('aria-label')).toContain('Tiền thu');
    await firstValueFrom(translate.use('en'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('h3')?.textContent).toContain('Compare season income and costs');
    expect(host.querySelector('rect')?.getAttribute('aria-label')).toContain(
      'Comparison chart income',
    );
  });

  it('shows three readable financial facts for every season before the closed plot and keeps warnings visible', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    await firstValueFrom(translate.use('vi'));
    const seasons = Array.from({ length: 20 }, (_, index) => ({
      ...mockSeasons[index % 2],
      cropSeasonId: `money-${index}`,
      seasonName: `Mùa vụ ${index + 1} với tên dài do người dùng nhập cần được giữ nguyên`,
      financialMetrics: {
        ...mockSeasons[index % 2].financialMetrics,
        totalRecordedRevenue: index === 0 ? 0 : index * 1000000,
        estimatedOperationalCost: index === 0 ? null : index * 500000,
        estimatedMargin: index === 0 ? -42000 : index * 500000,
        hasInconsistentAttribution: index === 19,
      },
    }));
    fixture.componentRef.setInput('seasons', seasons);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const facts = root.querySelector('[data-financial-facts]');
    const plot = root.querySelector<HTMLDetailsElement>('[data-financial-plot]');
    expect(plot).not.toBeNull();
    expect(plot?.open).toBe(false);
    expect(plot?.querySelector('summary')?.textContent?.trim()).toBe('Xem biểu đồ thu và chi');
    expect(facts?.compareDocumentPosition(plot ?? root)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(facts?.closest('details')).toBeNull();
    const cards = root.querySelectorAll('[data-financial-season]');
    expect(cards).toHaveLength(20);
    expect(
      Array.from(root.querySelectorAll('[data-financial-name]'), (node) =>
        node.textContent?.trim(),
      ),
    ).toEqual(seasons.map((season) => season.seasonName));
    for (const [index, card] of Array.from(cards).entries()) {
      expect(Array.from(card.querySelectorAll('dt'), (node) => node.textContent?.trim())).toEqual([
        'Tiền thu',
        'Chi phí ước tính',
        'Thu − chi ước tính',
      ]);
      expect(
        Array.from(card.querySelectorAll('[data-financial-value]'), (node) =>
          node.textContent?.trim(),
        ),
      ).toEqual(
        component
          .metricGroups()
          .map((group) =>
            group.bars[index].value !== null ? group.bars[index].formattedValue : 'Chưa xác định',
          ),
      );
    }
    expect(Array.from(cards[0].querySelectorAll('dd'), (node) => node.textContent?.trim())).toEqual(
      ['0 đ', 'Chưa xác định', '-42.000 đ'],
    );
    const warning = root.querySelector('.data-inconsistent-attribution-warning');
    expect(warning).not.toBeNull();
    expect(warning?.closest('details')).toBeNull();
    const estimate = root.querySelector('[data-financial-estimate-help]');
    expect(estimate?.textContent).toContain('Đây chưa phải lợi nhuận cuối cùng.');
    expect(estimate?.closest('details')).toBeNull();
    expect(plot?.querySelectorAll('rect')).toHaveLength(60);
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();
    expect(plot?.querySelector('summary')?.textContent?.trim()).toBe(
      'View the income and costs chart',
    );
    expect(cards[0].querySelectorAll('dd')[1].textContent?.trim()).toBe('Undetermined');
    expect(root.querySelector('[data-financial-name]')?.textContent?.trim()).toBe(
      seasons[0].seasonName,
    );
  });

  it('formats compact and full VND currency accurately', () => {
    expect(component.formatCompactVnd(50000000)).toBe('50 tr');
    expect(component.formatCompactVnd(1500000000)).toBe('1.5 tỷ');
    expect(component.formatVnd(20000000)).toContain('20.000.000 đ');
  });
});
