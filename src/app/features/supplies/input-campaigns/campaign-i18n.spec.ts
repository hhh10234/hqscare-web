import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  CAMPAIGN_MODE_LABELS,
  CAMPAIGN_STATUS_LABELS,
} from './constants/coordination-ui.constants';
interface FileReader {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => FileReader;
const fs = require('fs');
/**
 * Reads the actual flat translation dictionary with runtime narrowing.
 * @returns {Record<string,string>} Flat Vietnamese text resources.
 */
function dictionary(): Record<string, string> {
  const raw: unknown = JSON.parse(fs.readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}
describe('campaign Vietnamese resources and English parser fallback', () => {
  const catalog = dictionary();
  it('covers literal templates and dynamic mode/status labels with placeholder parity', () => {
    const files = [
      'campaign-list.html',
      'components/coordination-documents/coordination-documents.html',
      'components/campaign-create.html',
      'detail/campaign-detail.html',
      'components/coordination-reference-picker/coordination-reference-picker.html',
      'components/campaign-demand-editor/campaign-demand-editor.html',
    ];
    const keys = [...Object.values(CAMPAIGN_MODE_LABELS), ...Object.values(CAMPAIGN_STATUS_LABELS)];
    for (const file of files) {
      const source = fs.readFileSync('src/app/features/supplies/input-campaigns/' + file, 'utf8');
      for (const match of source.matchAll(/'([^']+)'\s*\|\s*translate/g)) {
        if (match[1]) keys.push(match[1]);
      }
    }
    keys.push(
      'Please choose an input product.',
      'Choose an active input product again.',
      'This input product was already selected in row {{number}}.',
      'Please choose a unit of measure.',
      'Choose an active unit of measure again.',
      'Please enter an estimated unit price.',
      'Please enter a round name.',
      'Please enter the supplier arrangement.',
      'Enter a round name with at most 200 characters.',
      'Enter supplier arrangements with at most 250 characters.',
      'Enter a delivery window note with at most 500 characters.',
      'Enter notes with at most 1000 characters.',
      'Use a comma for decimals, without grouping separators.',
      'Use a dot for decimals, without grouping separators.',
    );
    for (const key of keys) {
      expect(catalog[key], key).toBeTruthy();
      expect((catalog[key]?.match(/{{\w+}}/g) ?? []).sort()).toEqual(
        (key.match(/{{\w+}}/g) ?? []).sort(),
      );
    }
  });
  it('renders vi then en with cached vi and an empty successful English dictionary', async () => {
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
    translate.setTranslation('vi', catalog);
    translate.setTranslation('en', {});
    await firstValueFrom(translate.use('vi'));
    expect(translate.instant('Input purchase rounds')).toBe('Đợt mua vật tư');
    expect(translate.instant('Material {{number}}', { number: 2 })).toBe('Vật tư 2');
    expect(
      translate.instant('This input product was already selected in row {{number}}.', {
        number: 3,
      }),
    ).toBe('Vật tư này đã được chọn ở dòng 3.');
    expect(translate.instant('Please choose an input product.')).toBe('Vui lòng chọn vật tư');
    expect(translate.instant('Please choose a unit of measure.')).toBe('Vui lòng chọn đơn vị tính');
    expect(translate.instant('Please enter an estimated unit price.')).toBe(
      'Vui lòng nhập đơn giá',
    );
    expect(translate.instant('Registration start date')).toBe('Ngày bắt đầu đăng ký');
    expect(translate.instant('No information available.')).toBe('Chưa có thông tin');
    expect(
      translate.instant('Registration has not started. Opens on {{date}}.', { date: '13/11/2026' }),
    ).toBe('Chưa đến ngày đăng ký. Bắt đầu từ 13/11/2026.');
    await firstValueFrom(translate.use('en'));
    expect(translate.instant('Input purchase rounds')).toBe('Input purchase rounds');
    expect(translate.instant('Material {{number}}', { number: 2 })).toBe('Material 2');
    expect(
      translate.instant('This input product was already selected in row {{number}}.', {
        number: 3,
      }),
    ).toBe('This input product was already selected in row 3.');
    expect(
      translate.instant('Registration has not started. Opens on {{date}}.', { date: '13/11/2026' }),
    ).toBe('Registration has not started. Opens on 13/11/2026.');
    expect(
      translate.instant(
        'This value cannot be sent without losing precision. Enter a smaller exact value.',
      ),
    ).toBe('This value cannot be sent without losing precision. Enter a smaller exact value.');
  });
});
