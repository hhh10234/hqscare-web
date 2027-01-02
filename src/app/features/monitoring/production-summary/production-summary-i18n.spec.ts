import { TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';

interface FileReader {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => FileReader;
const fs = require('fs');
/** Read the shipped Vietnamese dictionary without assuming the JSON shape.
 * @returns {Record<string, string>} Validated flat translations.
 */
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

describe('production summary user-facing language', () => {
  it('covers the page and details template text with shipped Vietnamese translations', () => {
    const catalog = dictionary();
    const files = [
      'production-summary/production-summary.html',
      'production-summary/components/production-summary-details/production-summary-details.html',
    ];
    for (const file of files) {
      const source = fs.readFileSync('src/app/features/monitoring/' + file, 'utf8');
      for (const match of source.matchAll(/'([^']+)'\s*\|\s*translate/g)) {
        expect(catalog[match[1]], match[1]).toBeTruthy();
      }
    }
  });

  it('renders clear Vietnamese report actions and English fallback through the real translation engine', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', dictionary());
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('vi'));
    expect(translate.instant('View production report')).toBe('Xem báo cáo');
    expect(translate.instant('Production report preview')).toBe('Bản xem trước');
    expect(translate.instant('Published production report')).toBe('Đã công bố');
    expect(translate.instant('Publish production report')).toBe('Công bố báo cáo');
    expect(translate.instant('Confirm production report publication')).toBe('Xác nhận công bố');
    expect(translate.instant('Production summary published successfully.')).toBe(
      'Đã công bố báo cáo sản lượng thành công.',
    );
    expect(translate.instant('This season has no harvest data yet')).toBe(
      'Mùa vụ này chưa có dữ liệu thu hoạch',
    );
    expect(translate.instant('Harvest count not provided')).toBe('Chưa có thông tin');
    expect(translate.instant('Harvest production by fruit grade')).toBe('Sản lượng theo loại quả');
    expect(translate.instant('Total harvested production')).toBe('Tổng sản lượng đã thu hoạch');
    expect(translate.instant('Weight and share of each fruit grade in the total harvest.')).toBe(
      'Khối lượng và tỷ lệ của từng loại quả trong tổng thu hoạch.',
    );
    await firstValueFrom(translate.use('en'));
    expect(translate.instant('This season has no harvest data yet')).toBe(
      'This season has no harvest data yet',
    );
    expect(translate.instant('View production report')).toBe('View production report');
    expect(translate.instant('Publish production report')).toBe('Publish production report');
  });
});
