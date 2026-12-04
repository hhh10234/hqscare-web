import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { BACKEND_ERROR_MESSAGES } from '@core/http/constants/http-error.constants';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
interface FileReader {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => FileReader;
const fs = require('fs');
/** @returns {Record<string,string>} Runtime-validated flat catalog. */
function dictionary(): Record<string, string> {
  const raw: unknown = JSON.parse(fs.readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw))
    if (typeof value === 'string') result[key] = value;
  return result;
}
describe('purchase coordination catalog and English fallback', () => {
  const catalog = dictionary();
  const dynamic = [
    'The campaign changed. Your original draft and version have been retained.',
    'The write outcome is unknown. Do not resend automatically. Matching values alone do not prove this request succeeded.',
    'Choose a campaign item',
    'Choose an orchard',
    'Orchards',
    'Campaign items',
    'Selected for editing',
    'Edit allocation',
    'Input product',
    'Unit',
    'Requested quantity',
    'Purchased quantity',
    'Allocated quantity',
    'Unallocated quantity',
    'Supplier received',
    'Handed over',
    'Confirmed received',
    'Remaining supplier stock',
    'Orchard',
    'Orchard code',
    'Enter a nonnegative quantity with at most four decimal places.',
    'Complete every purchase row before reviewing.',
    'Select one to 100 rows, enter exact nonnegative quantities and provide a reason of at most 500 characters.',
  ];
  it('covers actual templates, dynamic table/error labels, registry titles and placeholder parity', () => {
    const keys = [
      ...dynamic,
      ROUTES_REGISTRY.inputCampaignCoordination.title,
      ROUTES_REGISTRY.inputCampaignPurchase.title,
      ROUTES_REGISTRY.inputCampaignAllocations.title,
      ...Object.entries(BACKEND_ERROR_MESSAGES)
        .filter(([code]) =>
          /^(InputCampaign|InputDemand|CampaignItem|CoordinationDocument)\./.test(code),
        )
        .map(([, value]) => value),
    ];
    for (const file of [
      'campaign-coordination/campaign-coordination',
      'campaign-purchase/campaign-purchase',
      'campaign-allocations/campaign-allocations',
      'components/coordination-scope-picker/coordination-scope-picker',
      'components/coordination-documents/coordination-documents',
    ]) {
      const html = fs.readFileSync('src/app/features/input-coordination/' + file + '.html', 'utf8');
      for (const match of html.matchAll(/'([^']+)'\s*\|\s*translate/g))
        if (match[1]) keys.push(match[1]);
    }
    for (const key of keys) {
      if (!key) throw new Error('Missing translation key');
      expect(catalog[key], key).toBeTruthy();
      expect((catalog[key]?.match(/{{\w+}}/g) ?? []).sort()).toEqual(
        (key.match(/{{\w+}}/g) ?? []).sort(),
      );
    }
    expect(JSON.parse(fs.readFileSync('public/i18n/en.json', 'utf8'))).toEqual({});
  });
  it('uses the real missing handler for en{} interpolation after vi has been cached', async () => {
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
    expect(translate.instant('Confirm purchase')).toBe('Chốt mua');
    expect(translate.instant('Selected edits: {{count}}', { count: 2 })).toBe(
      'Dòng chỉnh sửa đã chọn: 2',
    );
    await firstValueFrom(translate.use('en'));
    expect(translate.instant('Confirm purchase')).toBe('Confirm purchase');
    expect(translate.instant('Selected edits: {{count}}', { count: 2 })).toBe('Selected edits: 2');
    expect(translate.instant('Final unit price (VND)')).toBe('Final unit price (VND)');
  });
});
