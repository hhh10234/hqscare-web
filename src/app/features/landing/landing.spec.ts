import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';

import { Landing } from './landing';

describe('Landing', () => {
  let httpTesting: HttpTestingController;

  const mockTranslations = {
    HQSCare: 'HQSCare',
    'Welcome to {{brand}}': 'Chào mừng bạn đến với {{brand}}',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Landing],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
          loader: provideTranslateHttpLoader({
            prefix: '/i18n/',
            suffix: '.json',
            failOnError: true,
          }),
        }),
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.inject(TranslateService).use('vi');
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('should create the landing component and render brand welcome text', async () => {
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const compiled: HTMLElement = fixture.nativeElement;
    const heading = compiled.querySelector('h1');
    expect(heading?.textContent?.trim()).toBe('Chào mừng bạn đến với HQSCare');
  });

  it('should not render a link to /demo', async () => {
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.querySelector('a[href="/demo"]')).toBeNull();
  });
});
