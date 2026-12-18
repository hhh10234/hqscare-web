import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';

import { Forbidden } from './forbidden';

describe('Forbidden', () => {
  let httpTesting: HttpTestingController;

  const mockTranslations = {
    '403 - Access Denied': '403 - Bị từ chối truy cập',
    'You do not have permission to access this page. Please contact administrator.':
      'Bạn không có quyền truy cập vào trang này. Vui lòng liên hệ quản trị viên.',
    'Back to Overview': 'Về Tổng quan',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Forbidden],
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

  it('should create forbidden component and render 403 title and message', async () => {
    const fixture = TestBed.createComponent(Forbidden);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const compiled: HTMLElement = fixture.nativeElement;
    const heading = compiled.querySelector('h1');
    expect(heading?.textContent?.trim()).toBe('403 - Bị từ chối truy cập');

    const message = compiled.querySelector('p');
    expect(message?.textContent?.trim()).toBe(
      'Bạn không có quyền truy cập vào trang này. Vui lòng liên hệ quản trị viên.',
    );
  });

  it('should have a navigation link targeting ROUTE_LINKS.overview.router with single tab stop', async () => {
    const fixture = TestBed.createComponent(Forbidden);
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const compiled: HTMLElement = fixture.nativeElement;
    const link: HTMLAnchorElement | null = compiled.querySelector('a#back-home-button');
    expect(link).toBeTruthy();
    expect(link?.getAttribute('href')).toBe(ROUTE_LINKS.overview.router);
    expect(link?.tabIndex).toBe(0);

    const focusable = Array.from(
      compiled.querySelectorAll('a, button, input, select, textarea, [tabindex]'),
    ).filter((el) => el instanceof HTMLElement && el.tabIndex >= 0);
    expect(focusable).toHaveLength(1);
    expect(focusable[0]).toBe(link);
  });
});
