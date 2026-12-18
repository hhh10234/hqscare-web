import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';

interface FileReader {
  readFileSync: (file: string, encoding: string) => string;
}
declare const require: (id: 'fs') => FileReader;
const fs = require('fs');

/**
 * Loads a flat translation dictionary while rejecting invalid resource shapes.
 * @param file - Translation resource path.
 * @returns {Record<string,string>} Validated flat text dictionary.
 */
function dictionary(file: string): Record<string, string> {
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid dictionary');
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') result[k] = v;
  }
  return result;
}

describe('Input product translation resources', () => {
  const viCatalog = dictionary('public/i18n/vi.json');
  it('translates source template keys and dynamic catalog states with matching placeholders', () => {
    const template = fs.readFileSync(
      'src/app/features/supplies/input-campaigns/components/input-products/input-products.html',
      'utf8',
    );
    const keys = [...template.matchAll(/'([^']+)'\s*\|\s*translate/g)]
      .map((m) => m[1])
      .filter((k): k is string => typeof k === 'string');
    keys.push(
      'No matching input products',
      'No input products yet',
      'Try a different name, category or status.',
      'Products will appear here when the shared catalog is available.',
      'Active',
      'Inactive',
      'This input product is no longer available.',
      'The input product catalog could not be loaded. Please try again.',
    );
    for (const key of keys) {
      expect(viCatalog[key], key).toBeTruthy();
      expect((viCatalog[key]?.match(/\{\{\w+\}\}/g) ?? []).sort()).toEqual(
        (key.match(/\{\{\w+\}\}/g) ?? []).sort(),
      );
    }
  });
  it('renders Vietnamese and English interpolation through the real parser with an empty English catalog', async () => {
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
    const service = TestBed.inject(TranslateService);
    service.setTranslation('vi', viCatalog);
    service.setTranslation('en', {});
    await firstValueFrom(service.use('vi'));
    expect(service.instant('Input products')).toBe('Danh mục vật tư');
    expect(service.instant('{{count}} input products', { count: '1.234' })).toBe('1.234 vật tư');
    await firstValueFrom(service.use('en'));
    expect(service.instant('Input products')).toBe('Input products');
    expect(service.instant('View details for {{name}}', { name: 'NPK' })).toBe(
      'View details for NPK',
    );
    expect(dictionary('public/i18n/en.json')['Input products']).toBeUndefined();
  });
});
