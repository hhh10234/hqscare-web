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
      'campaign-list/campaign-list.html',
      'components/coordination-documents/coordination-documents.html',
      'campaign-create/campaign-create.html',
      'campaign-detail/campaign-detail.html',
      'components/coordination-reference-picker/coordination-reference-picker.html',
      'components/campaign-demand-editor/campaign-demand-editor.html',
    ];
    const keys = [...Object.values(CAMPAIGN_MODE_LABELS), ...Object.values(CAMPAIGN_STATUS_LABELS)];
    for (const file of files) {
      const source = fs.readFileSync('src/app/features/input-coordination/' + file, 'utf8');
      for (const match of source.matchAll(/'([^']+)'\s*\|\s*translate/g)) {
        if (match[1]) keys.push(match[1]);
      }
    }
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
    expect(translate.instant('Registration start date')).toBe('Ngày bắt đầu đăng ký');
    expect(translate.instant('No information available.')).toBe('Chưa có thông tin');
    expect(
      translate.instant('Registration has not started. Opens on {{date}}.', { date: '13/11/2026' }),
    ).toBe('Chưa đến ngày đăng ký. Bắt đầu từ 13/11/2026.');
    await firstValueFrom(translate.use('en'));
    expect(translate.instant('Input purchase rounds')).toBe('Input purchase rounds');
    expect(translate.instant('Material {{number}}', { number: 2 })).toBe('Material 2');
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
