import { TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { CropSeasonComparisonItemDto } from '@core/monitoring/models/season-compare.model';
import { SeasonCompareTable } from './season-compare-table';

interface FileReader {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => FileReader;
const fs = require('fs');
/** Validate the shipped flat catalog rather than duplicating translations in tests. */
function dictionary(): Record<string, string> {
  const raw: unknown = JSON.parse(fs.readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') throw new Error('Invalid translation');
    result[key] = value;
  }
  return result;
}
/** Create typed comparison inputs while leaving production calculations untouched. */
function season(status: string, index: number): CropSeasonComparisonItemDto {
  return {
    cropSeasonId: `s-${index}`,
    seasonName: `Season ${index}`,
    variety: 'Ri6',
    status,
    startDate: '2026-01-01',
    endDate: null,
    yieldMetrics: { totalActualYieldKg: 395 },
    financialMetrics: {
      totalRecordedRevenue: 1000,
      totalRecordedLaborCost: 100,
      totalVerifiedConsumableCost: 200,
      totalDirectExpenses: 300,
      estimatedOperationalCost: index === 6 ? null : 600,
      estimatedMargin: index === 6 ? null : index === 0 ? -400 : 400,
      hasUnknownCost: index === 6,
      hasUnrecordedLaborCost: index === 1,
      unrecordedLaborTasksCount: index === 1 ? 2 : 0,
      hasInconsistentAttribution: index === 1,
    },
  };
}

describe('season comparison table plain language', () => {
  it('renders calendar dates without changing dates or yield and omits removed grade data', async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonCompareTable],
      providers: [provideTranslateService()],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    translate.setTranslation('en', {});
    const language = TestBed.inject(LanguageService);
    language.setLanguage('vi');
    const fixture = TestBed.createComponent(SeasonCompareTable);
    const input: CropSeasonComparisonItemDto = {
      ...season('Active', 0),
      startDate: '2026-11-28',
      endDate: '2027-01-02',
      yieldMetrics: { totalActualYieldKg: 395 },
    };
    fixture.componentRef.setInput('seasons', [input, { ...season('Closed', 1), startDate: null }]);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('28/11/2026');
    expect(root.textContent).toContain('02/01/2027');
    expect(root.textContent).not.toContain('2026-11-28');
    expect(root.textContent).toContain('395 kg');
    expect(root.textContent).not.toContain('Grade A');
    expect(root.textContent).not.toContain('%');
    expect(fixture.componentInstance.formatDate(null)).toBe('—');
    const dateRow = Array.from(root.querySelectorAll('tbody tr')).find((row) =>
      row.textContent?.includes('28/11/2026'),
    );
    expect(dateRow?.textContent).toContain('—');
    expect(dateRow?.textContent).toContain(translate.instant('Present'));
    expect(
      root.querySelector('h3')?.nextElementSibling?.classList.contains('dark:text-surface-300'),
    ).toBe(true);
    language.setLanguage('en');
    fixture.detectChanges();
    expect(root.textContent).toContain('395 kg');
    expect(root.textContent).not.toContain('%');
    expect(input.yieldMetrics.totalActualYieldKg).toBe(395);
    expect(input.startDate).toBe('2026-11-28');
  });

  it('renders translated statuses, clear recorded and estimated labels, and honest data warnings', async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonCompareTable],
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
    translate.setTranslation('vi', dictionary());
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('vi'));
    const fixture = TestBed.createComponent(SeasonCompareTable);
    fixture.componentRef.setInput(
      'seasons',
      ['Active', 'active', 'Closed', 'closed', 'Completed', 'completed', 'FutureStatus'].map(
        season,
      ),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const rows = Array.from(root.querySelectorAll('tbody tr'));
    const status = rows.find(
      (row) => row.querySelectorAll('td')[1]?.textContent?.trim() === 'Trạng thái',
    );
    expect(
      Array.from(status?.querySelectorAll('td') ?? [])
        .slice(2)
        .map((cell) => cell.textContent?.trim()),
    ).toEqual([
      'Đang diễn ra',
      'Đang diễn ra',
      'Đã kết thúc',
      'Đã kết thúc',
      'Đã kết thúc',
      'Đã kết thúc',
      'Chưa rõ trạng thái',
    ]);
    expect(root.querySelector('.data-provisional-tag')?.textContent).toBe('Số liệu còn thay đổi');
    for (const text of [
      'So sánh chi tiết các mùa vụ',
      'Kết quả thu hoạch',
      'Tiền thu đã ghi nhận',
      'Tiền công đã ghi nhận',
      'Chi phí vật tư đã xác nhận',
      'Tổng chi phí ước tính',
      'Chênh lệch thu – chi ước tính',
      'Cần kiểm tra lại',
      'Chưa phát hiện sai lệch',
      '2 công việc chưa ghi tiền công',
      'Đây chưa phải lợi nhuận kế toán cuối cùng.',
      'không có nghĩa là đã ghi đủ chi phí',
    ]) {
      expect(root.textContent).toContain(text);
    }
    const margin = rows.find(
      (row) =>
        row.querySelectorAll('td')[1]?.textContent?.trim() === 'Chênh lệch thu – chi ước tính',
    );
    expect(
      Array.from(margin?.querySelectorAll('td') ?? [])
        .slice(2)
        .map((cell) => cell.textContent?.trim()),
    ).toEqual(['-400 ₫', '400 ₫', '400 ₫', '400 ₫', '400 ₫', '400 ₫', '—']);
    expect(root.textContent).toContain('395 kg');
    expect(root.textContent).not.toContain('FutureStatus');
    await firstValueFrom(translate.use('en'));
    fixture.detectChanges();
    expect(root.querySelector('h3')?.textContent).toContain('Season comparison details');
    expect(root.querySelector('.data-provisional-tag')?.textContent).toBe(
      'Comparison figures may change',
    );
  });
});
