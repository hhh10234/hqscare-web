import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, TitleStrategy } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { PrimeNG } from 'primeng/config';
import { config } from 'rxjs';

import { AppMissingTranslationHandler } from './app-missing-translation.handler';
import { AppTitleStrategy } from './app-title-strategy';
import { LanguageService } from './language.service';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';

@Component({
  selector: 'app-test-page-a',
  template: '<p>Page A</p>',
})
class PageAComponent {}

@Component({
  selector: 'app-test-page-b',
  template: '<p>Page B</p>',
})
class PageBComponent {}

@Component({
  selector: 'app-test-no-title',
  template: '<p>No Title Page</p>',
})
class NoTitleComponent {}

const VI_DICT = {
  HQSCare: 'HQSCare',
  '{{page}} - {{brand}}': '{{page}} - {{brand}}',
  Home: 'Trang chủ',
  Demo: 'Trang mẫu',
};

const EN_DICT = {};

describe('AppTitleStrategy', () => {
  let httpTesting: HttpTestingController;
  let titleService: Title;
  let languageService: LanguageService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: PageAComponent, title: 'Home' },
          { path: 'demo', component: PageBComponent, title: 'Demo' },
          { path: 'no-title', component: NoTitleComponent },
        ]),
        { provide: TitleStrategy, useClass: AppTitleStrategy },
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
        LanguageService,
        MessageService,
        PrimeNG,
      ],
    });

    httpTesting = TestBed.inject(HttpTestingController);
    titleService = TestBed.inject(Title);
    languageService = TestBed.inject(LanguageService);
    languageService.init();
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.removeItem('app.lang');
    TestBed.resetTestingModule();
  });

  it('should update title accurately after dictionary flushes with zero warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn');
    const harness = await RouterTestingHarness.create();

    // Navigate before flush
    await harness.navigateByUrl('/');

    // Flush vi dictionary
    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(VI_DICT);

    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('should cancel previous navigation flow and set title of latest route', async () => {
    const harness = await RouterTestingHarness.create();
    const setTitleSpy = vi.spyOn(titleService, 'setTitle');

    // Trigger demo then quickly navigate back to home before dictionary flushes
    await harness.navigateByUrl('/demo');
    await harness.navigateByUrl('/');

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(VI_DICT);

    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');
    expect(setTitleSpy).toHaveBeenCalledTimes(1);
    expect(setTitleSpy).toHaveBeenCalledWith('Trang chủ - HQSCare');
    expect(setTitleSpy).not.toHaveBeenCalledWith('Trang mẫu - HQSCare');
  });

  it('should update title when language changes without navigation', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');

    const viReq = httpTesting.expectOne('/i18n/vi.json');
    viReq.flush(VI_DICT);

    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');

    // Switch to English
    languageService.setLanguage('en');

    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush(EN_DICT);

    expect(titleService.getTitle()).toBe('Home - HQSCare');
  });

  it('should set title to brand name only when route has no title', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/no-title');

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(VI_DICT);

    expect(titleService.getTitle()).toBe(SITE_IDENTITY.title);
    expect(titleService.getTitle()).toBe('HQSCare');
  });

  it('should survive target en failure, update title on vi fallback, and continue updating on subsequent navigation', async () => {
    const unhandledErrors: unknown[] = [];
    const oldHandler = config.onUnhandledError;
    config.onUnhandledError = (e) => unhandledErrors.push(e);

    try {
      // Flush initial vi from init()
      httpTesting.expectOne('/i18n/vi.json').flush(VI_DICT);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/');
      expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');

      // User switches to en, but en fails with 500
      languageService.setLanguage('en');
      const enReq = httpTesting.expectOne('/i18n/en.json');
      enReq.flush('Server Error', { status: 500, statusText: 'Server Error' });

      // Fallback to vi completes
      expect(unhandledErrors.length).toBe(0);
      expect(languageService.currentLang()).toBe('vi');
      expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');

      // Subsequent navigation to /demo must update title without issues
      await harness.navigateByUrl('/demo');
      expect(titleService.getTitle()).toBe('Trang mẫu - HQSCare');
      expect(unhandledErrors.length).toBe(0);
    } finally {
      config.onUnhandledError = oldHandler;
    }
  });

  it('should cancel in-flight title resolution on rapid language switch so late arrival does not overwrite latest title', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');

    // Initial vi flushes
    const viReq = httpTesting.expectOne('/i18n/vi.json');
    viReq.flush(VI_DICT);
    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');

    // Rapid switch: user selects en
    languageService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');

    // Before en resolves, user switches back to vi
    languageService.setLanguage('vi');

    // Stale en response flushes late
    enReq.flush(EN_DICT);

    // The late en response MUST NOT overwrite the latest chosen language's title
    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');
  });

  it('keeps latest vi title when cold en completes late', async () => {
    // Flush initial vi from beforeEach
    httpTesting.expectOne('/i18n/vi.json').flush(VI_DICT);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');

    languageService.setLanguage('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');

    languageService.setLanguage('vi');

    enReq.flush(EN_DICT);
    expect(languageService.currentLang()).toBe('vi');
    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');
    httpTesting.verify();
  });
});
