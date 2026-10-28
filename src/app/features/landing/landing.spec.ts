import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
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
    'View Demo': 'Xem trang mẫu',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Landing],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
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

  it('should have a navigation link targeting ROUTES_REGISTRY.demo.router with single tab stop', async () => {
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const compiled: HTMLElement = fixture.nativeElement;
    const link: HTMLAnchorElement | null = compiled.querySelector('a');
    expect(link).toBeTruthy();
    expect(link?.getAttribute('href')).toBe(ROUTES_REGISTRY.demo.router);
    expect(link?.tabIndex).toBe(0);

    // Assert only 1 tab stop in sequential focus order and it is the link
    const focusable = Array.from(
      compiled.querySelectorAll('a, button, input, select, textarea, [tabindex]'),
    ).filter((el) => el instanceof HTMLElement && el.tabIndex >= 0);
    expect(focusable).toHaveLength(1);
    expect(focusable[0]).toBe(link);
  });
});
