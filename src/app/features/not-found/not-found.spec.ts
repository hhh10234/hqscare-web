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

import { NotFound } from './not-found';

describe('NotFound', () => {
  let httpTesting: HttpTestingController;

  const mockTranslations = {
    '404 - Page Not Found': '404 - Không tìm thấy trang',
    'The requested page does not exist or has been moved.':
      'Đường dẫn bạn yêu cầu không tồn tại hoặc đã được di chuyển.',
    'Back to Home': 'Về trang chủ',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NotFound],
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

  it('should create the not-found component and render 404 title and message', async () => {
    const fixture = TestBed.createComponent(NotFound);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const compiled: HTMLElement = fixture.nativeElement;
    const heading = compiled.querySelector('h1');
    expect(heading?.textContent?.trim()).toBe('404 - Không tìm thấy trang');

    const message = compiled.querySelector('p');
    expect(message?.textContent?.trim()).toBe(
      'Đường dẫn bạn yêu cầu không tồn tại hoặc đã được di chuyển.',
    );
  });

  it('should have a navigation link targeting ROUTES_REGISTRY.home.router with single tab stop', async () => {
    const fixture = TestBed.createComponent(NotFound);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const compiled: HTMLElement = fixture.nativeElement;
    const link: HTMLAnchorElement | null = compiled.querySelector('a#back-home-button');
    expect(link).toBeTruthy();
    expect(link?.getAttribute('href')).toBe(ROUTES_REGISTRY.home.router);
    expect(link?.tabIndex).toBe(0);

    // Assert only 1 tab stop in sequential focus order and it is the link
    const focusable = Array.from(
      compiled.querySelectorAll('a, button, input, select, textarea, [tabindex]'),
    ).filter((el) => el instanceof HTMLElement && el.tabIndex >= 0);
    expect(focusable).toHaveLength(1);
    expect(focusable[0]).toBe(link);
  });
});
