import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CurrentSeasonZoneSummaryResponse as CurrentSeasonZoneSummaryDto } from '@api/models/current-season-zone-summary-response';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { LanguageService } from '@core/i18n/language.service';
import { OwnerSeasonTable } from './owner-season-table';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    let result = params.key;
    if (params.interpolateParams) {
      for (const [k, v] of Object.entries(params.interpolateParams)) {
        result = result.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
      }
    }
    return result;
  }
}

function makeMockSeason(
  overrides: Partial<CurrentSeasonZoneSummaryDto> = {},
): CurrentSeasonZoneSummaryDto {
  return {
    cropSeasonId: 'season-1',
    seasonName: 'Durian Season 2026',
    zoneId: 'zone-1',
    zoneName: 'Zone Alpha',
    currentStageName: 'Flowering',
    startDate: '2026-05-01',
    endDate: '2026-11-30',
    status: 'Active',
    totalRecordedRevenue: 100000000,
    estimatedOperationalCost: 60000000,
    estimatedMargin: 40000000,
    hasUnknownCost: false,
    hasUnrecordedLaborCost: false,
    costAttributionStatus: 'Attributed',
    totalActualYieldKg: 5000,
    totalDirectExpenses: 20000000,
    totalRecordedLaborCost: 40000000,
    totalVerifiedConsumableCost: 0,
    unrecordedLaborTasksCount: 0,
    ...overrides,
  };
}

@Component({
  standalone: true,
  imports: [OwnerSeasonTable],
  template: `
    <app-owner-season-table
      [seasons]="seasons()"
      [loading]="loading()"
      (selectSeason)="onSelectSeason($event)"
    />
  `,
})
class TestHostComponent {
  readonly seasons = signal<CurrentSeasonZoneSummaryDto[]>([]);
  readonly loading = signal<boolean>(false);

  selectedSeason: CurrentSeasonZoneSummaryDto | null = null;

  onSelectSeason(season: CurrentSeasonZoneSummaryDto): void {
    this.selectedSeason = season;
  }
}

describe('OwnerSeasonTable', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let translate: TranslateService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: TestMissingTranslationHandler,
          },
        }),
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      Negative: 'Negative',
      '(Negative)': '(Negative)',
      Undetermined: 'Undetermined',
      'Recorded Revenue (VND)': 'Recorded Revenue (VND)',
      'Estimated Cost (Provisional) (VND)': 'Estimated Cost (Provisional) (VND)',
      'Estimated Margin (Provisional) (VND)': 'Estimated Margin (Provisional) (VND)',
    });
    translate.setTranslation('vi', {
      Negative: 'Âm',
      '(Negative)': '(Âm)',
      Undetermined: 'Chưa xác định',
      'Recorded Revenue (VND)': 'Doanh thu ghi nhận (VND)',
      'Estimated Cost (Provisional) (VND)': 'Chi phí ước tính (Tạm tính) (VND)',
      'Estimated Margin (Provisional) (VND)': 'Lợi nhuận ước tính (Tạm tính) (VND)',
    });
    translate.use('en');

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders empty message when seasons is empty', () => {
    host.seasons.set([]);
    fixture.detectChanges();

    const emptyCell = fixture.nativeElement.querySelector('.data-season-empty');
    expect(emptyCell).toBeTruthy();
    expect(emptyCell.textContent).toContain('No active seasons currently recorded.');
  });

  it('M1: displays Undetermined when hasUnknownCost is true or cost/margin is null', () => {
    const unknownSeason = makeMockSeason({
      hasUnknownCost: true,
      estimatedOperationalCost: null,
      estimatedMargin: null,
    });
    host.seasons.set([unknownSeason]);
    fixture.detectChanges();

    const costCell = fixture.nativeElement.querySelector('.data-cost-cell');
    expect(costCell.textContent).toContain('Undetermined');

    const marginCell = fixture.nativeElement.querySelector('.data-margin-cell');
    expect(marginCell.textContent).toContain('Undetermined');
  });

  it('M2: preserves and displays recorded revenue and actual yield kg reactively in active locale', () => {
    const langService = TestBed.inject(LanguageService);
    langService.currentLang.set('vi');

    const unknownCostSeason = makeMockSeason({
      totalRecordedRevenue: 100000000,
      totalActualYieldKg: 7500,
      hasUnknownCost: true,
      estimatedOperationalCost: null,
    });
    host.seasons.set([unknownCostSeason]);
    fixture.detectChanges();

    const revenueCell = fixture.nativeElement.querySelector('.data-revenue-cell');
    expect(revenueCell.textContent).toContain('100.000.000');

    const yieldCell = fixture.nativeElement.querySelector('.data-yield-cell');
    expect(yieldCell.textContent).toContain('7.500 kg');

    // Reactively change language to en
    langService.currentLang.set('en');
    fixture.detectChanges();

    expect(revenueCell.textContent).toContain('100,000,000');
    expect(yieldCell.textContent).toContain('7,500 kg');

    // Test zero yield formatting
    const zeroYieldSeason = makeMockSeason({
      totalActualYieldKg: 0,
    });
    host.seasons.set([zeroYieldSeason]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.data-yield-cell').textContent).toContain('0 kg');
  });

  it('renders VND visible in financial table headers localized across en and vi', () => {
    const langService = TestBed.inject(LanguageService);
    translate.use('en');
    langService.currentLang.set('en');
    fixture.detectChanges();

    const headersEn = Array.from(
      fixture.nativeElement.querySelectorAll('th'),
      (th: HTMLTableCellElement) => th.textContent?.trim() ?? '',
    );
    expect(headersEn).toContain('Recorded Revenue (VND)');
    expect(headersEn).toContain('Estimated Cost (Provisional) (VND)');
    expect(headersEn).toContain('Estimated Margin (Provisional) (VND)');

    translate.use('vi');
    langService.currentLang.set('vi');
    fixture.detectChanges();

    const headersVi = Array.from(
      fixture.nativeElement.querySelectorAll('th'),
      (th: HTMLTableCellElement) => th.textContent?.trim() ?? '',
    );
    expect(headersVi).toContain('Doanh thu ghi nhận (VND)');
    expect(headersVi).toContain('Chi phí ước tính (Tạm tính) (VND)');
    expect(headersVi).toContain('Lợi nhuận ước tính (Tạm tính) (VND)');
  });

  it('renders valid known 0 cost and known 0 margin as formatted 0 rather than Undetermined in both vi and en', () => {
    const langService = TestBed.inject(LanguageService);
    translate.use('vi');
    langService.currentLang.set('vi');

    const zeroFinancialSeason = makeMockSeason({
      estimatedOperationalCost: 0,
      estimatedMargin: 0,
      hasUnknownCost: false,
    });
    host.seasons.set([zeroFinancialSeason]);
    fixture.detectChanges();

    const costCell = fixture.nativeElement.querySelector('.data-cost-cell');
    expect(costCell.textContent.trim()).toBe('0');
    expect(costCell.textContent).not.toContain('Undetermined');
    expect(costCell.textContent).not.toContain('Chưa xác định');

    const marginCell = fixture.nativeElement.querySelector('.data-margin-cell');
    expect(marginCell.textContent.trim()).toBe('0');
    expect(marginCell.textContent).not.toContain('Undetermined');
    expect(marginCell.textContent).not.toContain('Chưa xác định');
    expect(marginCell.textContent).not.toContain('Negative');
    expect(marginCell.textContent).not.toContain('Âm');

    // Reactively change language to en
    translate.use('en');
    langService.currentLang.set('en');
    fixture.detectChanges();

    expect(costCell.textContent.trim()).toBe('0');
    expect(costCell.textContent).not.toContain('Undetermined');
    expect(marginCell.textContent.trim()).toBe('0');
    expect(marginCell.textContent).not.toContain('Undetermined');
  });

  it('renders known null cost and null margin independent of hasUnknownCost flag as Undetermined in both vi and en', () => {
    const langService = TestBed.inject(LanguageService);
    translate.use('en');
    langService.currentLang.set('en');

    const nullFinancialSeason = makeMockSeason({
      estimatedOperationalCost: null,
      estimatedMargin: null,
      hasUnknownCost: false,
    });
    host.seasons.set([nullFinancialSeason]);
    fixture.detectChanges();

    const costCell = fixture.nativeElement.querySelector('.data-cost-cell');
    expect(costCell.textContent).toContain('Undetermined');

    const marginCell = fixture.nativeElement.querySelector('.data-margin-cell');
    expect(marginCell.textContent).toContain('Undetermined');

    translate.use('vi');
    langService.currentLang.set('vi');
    fixture.detectChanges();

    expect(costCell.textContent).toContain('Chưa xác định');
    expect(marginCell.textContent).toContain('Chưa xác định');
  });

  it('renders positive margin with green styling and without negative indicator across locales', () => {
    const langService = TestBed.inject(LanguageService);
    translate.use('vi');
    langService.currentLang.set('vi');

    const positiveMarginSeason = makeMockSeason({
      estimatedMargin: 40000000,
      hasUnknownCost: false,
    });
    host.seasons.set([positiveMarginSeason]);
    fixture.detectChanges();

    const marginCell = fixture.nativeElement.querySelector('.data-margin-cell');
    expect(marginCell.textContent).toContain('40.000.000');
    expect(marginCell.querySelector('.text-green-600')).toBeTruthy();
    expect(marginCell.textContent).not.toContain('Âm');
    expect(marginCell.textContent).not.toContain('Negative');

    translate.use('en');
    langService.currentLang.set('en');
    fixture.detectChanges();

    expect(marginCell.textContent).toContain('40,000,000');
    expect(marginCell.querySelector('.text-green-600')).toBeTruthy();
    expect(marginCell.textContent).not.toContain('Âm');
    expect(marginCell.textContent).not.toContain('Negative');
  });

  it('formats negative margin with leading minus sign and localized (Negative)/(Âm) indicator reactively across locales', () => {
    const langService = TestBed.inject(LanguageService);
    translate.use('vi');
    langService.currentLang.set('vi');

    const negativeMarginSeason = makeMockSeason({
      estimatedMargin: -15000000,
      hasUnknownCost: false,
    });
    host.seasons.set([negativeMarginSeason]);
    fixture.detectChanges();

    const marginCell = fixture.nativeElement.querySelector('.data-margin-cell');
    expect(marginCell.textContent).toContain('-15.000.000');
    expect(marginCell.textContent).toContain('(Âm)');
    expect(marginCell.querySelector('.text-red-600')).toBeTruthy();

    // Reactively change language to en
    translate.use('en');
    langService.currentLang.set('en');
    fixture.detectChanges();

    expect(marginCell.textContent).toContain('-15,000,000');
    expect(marginCell.textContent).toContain('(Negative)');
  });

  it('displays per-row data quality alerts for inconsistent attribution and unrecorded labor', () => {
    const alertedSeason = makeMockSeason({
      costAttributionStatus: 'InconsistentAttribution',
      hasUnrecordedLaborCost: true,
      unrecordedLaborTasksCount: 4,
    });
    host.seasons.set([alertedSeason]);
    fixture.detectChanges();

    const tableText = fixture.nativeElement.textContent;
    expect(tableText).toContain('Inconsistent Attribution');
    expect(tableText).toContain('Unrecorded labor tasks: 4');
  });

  it('emits selectSeason when a row is clicked or action button is activated', () => {
    const season = makeMockSeason();
    host.seasons.set([season]);
    fixture.detectChanges();

    const onSelectSeason = vi.spyOn(host, 'onSelectSeason');
    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector<HTMLTableRowElement>('app-table tbody tr');
    const button = row?.querySelector<HTMLButtonElement>('button[aria-label="View"]');
    expect(button?.querySelector('.p-button-icon.pi-eye')).not.toBeNull();
    expect(button?.textContent?.trim()).toBe('');
    expect(row?.tabIndex).toBe(0);
    row?.cells[1].click();
    expect(host.selectedSeason).toEqual(season);
    expect(onSelectSeason).toHaveBeenCalledTimes(1);

    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    row?.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(onSelectSeason).toHaveBeenCalledTimes(2);

    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    row?.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    expect(onSelectSeason).toHaveBeenCalledTimes(3);

    host.selectedSeason = null;
    button?.closest('td')?.click();
    expect(onSelectSeason).toHaveBeenCalledTimes(3);

    const buttonEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    button?.dispatchEvent(buttonEnter);
    expect(buttonEnter.defaultPrevented).toBe(false);
    expect(onSelectSeason).toHaveBeenCalledTimes(3);

    button?.click();
    expect(host.selectedSeason).toEqual(season);
    expect(onSelectSeason).toHaveBeenCalledTimes(4);
  });
});
