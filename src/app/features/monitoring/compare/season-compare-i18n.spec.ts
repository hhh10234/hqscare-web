import { TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { SeasonCompareSelector } from '@app/features/monitoring/compare/components/season-compare-selector/season-compare-selector';

interface FileReader {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => FileReader;
const fs = require('fs');

/** Validate the shipped flat dictionary before exercising real translations. */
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

describe('season comparison user-facing language', () => {
  it('renders Vietnamese count, known and unknown statuses, then switches to English', async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonCompareSelector],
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
    const fixture = TestBed.createComponent(SeasonCompareSelector);
    fixture.componentRef.setInput('selectedSeasonIds', ['s-0', 's-1']);
    fixture.componentRef.setInput(
      'seasons',
      ['Active', 'Closed', 'Completed', 'FutureStatus'].map((status, i) => ({
        id: `s-${i}`,
        name: `Season ${i}`,
        status,
        startDate: '2026-01-01',
        endDate: null,
        variety: 'Ri6',
      })),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.data-selection-count')?.textContent?.trim()).toBe(
      'Đã chọn 2/20 mùa vụ',
    );
    expect(root.querySelector('.data-compare-button')?.textContent).toContain('Xem so sánh');
    expect(Array.from(root.querySelectorAll('p-tag')).map((tag) => tag.textContent)).toEqual([
      'Đang diễn ra',
      'Đã kết thúc',
      'Đã kết thúc',
      'Chưa rõ trạng thái',
    ]);
    await firstValueFrom(translate.use('en'));
    fixture.detectChanges();
    expect(root.querySelector('.data-selection-count')?.textContent?.trim()).toBe(
      'Selected 2 of 20 comparison seasons',
    );
    expect(root.querySelector('.data-compare-button')?.textContent).toContain(
      'View season comparison',
    );
  });

  it('keeps full selector names, calendar dates and readable dark secondary text', async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonCompareSelector],
      providers: [provideTranslateService()],
    }).compileComponents();
    const fixture = TestBed.createComponent(SeasonCompareSelector);
    const name = 'A long season name that must remain fully readable in the selection card';
    fixture.componentRef.setInput('seasons', [
      {
        id: 's-1',
        name,
        status: 'Active',
        variety: 'Ri6',
        startDate: '2026-11-28',
        endDate: '2027-01-02',
      },
      {
        id: 's-2',
        name: 'Open season',
        status: 'Active',
        variety: 'Ri6',
        startDate: '2026-12-01',
        endDate: null,
      },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const label = Array.from(root.querySelectorAll('span')).find(
      (el) => el.textContent?.trim() === name,
    );
    expect(label?.classList.contains('whitespace-normal')).toBe(true);
    expect(label?.classList.contains('break-words')).toBe(true);
    expect(label?.classList.contains('truncate')).toBe(false);
    expect(label?.parentElement?.classList.contains('flex-col')).toBe(true);
    expect(root.textContent).toContain('28/11/2026');
    expect(root.textContent).toContain('02/01/2027');
    expect(root.textContent).toContain('01/12/2026');
    expect(root.textContent).not.toContain('2026-11-28');
    expect(fixture.componentInstance.formatDate(null)).toBe('—');
    const dates = root.querySelector('.font-mono');
    expect(dates?.classList.contains('dark:text-surface-300')).toBe(true);
    expect(
      root.querySelector('.data-selection-count')?.classList.contains('dark:text-surface-300'),
    ).toBe(true);
  });

  it('ships Vietnamese text for the page and selector literals', () => {
    const catalog = dictionary();
    for (const file of [
      'compare/season-compare.html',
      'compare/components/season-compare-selector/season-compare-selector.html',
    ]) {
      const source = fs.readFileSync('src/app/features/monitoring/' + file, 'utf8');
      for (const match of source.matchAll(/'([^']+)'\s*\|\s*translate/g)) {
        expect(catalog[match[1]], match[1]).toBeTruthy();
      }
    }
    for (const key of [
      'Choose a zone to see its seasons.',
      'No seasons in this zone yet. Choose another zone if available.',
    ]) {
      expect(catalog[key], key).toBeTruthy();
    }
  });
});
