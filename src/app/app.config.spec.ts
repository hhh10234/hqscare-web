import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ROUTER_CONFIGURATION, TitleStrategy } from '@angular/router';
import { ApiConfiguration } from '@api/api-configuration';
import { AuthService } from '@core/auth/auth.service';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { AppTitleStrategy } from '@core/i18n/app-title-strategy';
import { ORCHARD_WRITE_STATE } from '@core/orchard-context/orchard-write-state';
import {
  ORCHARD_MAP_CONTEXT,
  ORCHARD_MAP_SOURCE_CONTEXT,
} from '@core/orchard-context/orchard-map-context';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { SelectedOrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { environment } from '@env/environment';
import {
  MissingTranslationHandler,
  TranslateLoader,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';
import { TRANSLATE_HTTP_LOADER_CONFIG, TranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { PRIME_NG_CONFIG } from 'primeng/config';

import { appConfig } from './app.config';

describe('AppConfig', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [appConfig.providers, provideHttpClientTesting()],
    });

    httpTesting = TestBed.inject(HttpTestingController);
    const initReqs = httpTesting.match('/i18n/vi.json');
    for (const r of initReqs) {
      r.flush({});
    }
  });

  afterEach(() => {
    try {
      const reqs = httpTesting.match('/i18n/vi.json');
      for (const r of reqs) {
        r.flush({});
      }
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('binds the map target to selection and the originating workspace to the fixed legacy context', () => {
    const legacy = TestBed.inject(OrchardContextService);
    const selected = TestBed.inject(SelectedOrchardContextService);
    expect(selected).not.toBe(legacy);
    expect(TestBed.inject(ORCHARD_MAP_CONTEXT)).toBe(selected);
    expect(TestBed.inject(ORCHARD_MAP_SOURCE_CONTEXT)).toBe(legacy);
  });

  it('should provide ApiConfiguration matching environment.apiBaseUrl', () => {
    expect(environment.apiBaseUrl).not.toBe('');
    const apiConfig = TestBed.inject(ApiConfiguration);
    expect(apiConfig.rootUrl).toBe(environment.apiBaseUrl);
  });

  it('should wire provideHttpClient properly with HttpTestingController', () => {
    const http = TestBed.inject(HttpClient);
    let response: unknown = null;

    http.get('/test-endpoint').subscribe((data) => {
      response = data;
    });

    const req = httpTesting.expectOne('/test-endpoint');
    expect(req.request.method).toBe('GET');
    req.flush({ status: 'ok' });

    expect(response).toEqual({ status: 'ok' });
  });

  it('should provide AuthService with callable bootstrap method', () => {
    const authService = TestBed.inject(AuthService);
    expect(authService).toBeTruthy();
    expect(typeof authService.bootstrap).toBe('function');
  });

  it('should wire refreshInterceptor in appConfig so 401 on API request triggers token refresh (N13)', async () => {
    const http = TestBed.inject(HttpClient);
    const authService = TestBed.inject(AuthService);
    const refreshTokenSpy = vi.spyOn(authService, 'refreshToken').mockResolvedValue('NEW_AT');

    let response: unknown = null;
    http.get(`${environment.apiBaseUrl}/api/account/me`).subscribe({
      next: (val) => {
        response = val;
      },
      error: () => undefined,
    });

    const req = httpTesting.expectOne(`${environment.apiBaseUrl}/api/account/me`);
    req.flush(
      { errorCode: 'Auth.Unauthorized', status: 401 },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(refreshTokenSpy).toHaveBeenCalled();

    // Await promise resolution from refreshToken mock to allow switchMap replay
    await Promise.resolve();
    await Promise.resolve();

    const replayReq = httpTesting.expectOne(`${environment.apiBaseUrl}/api/account/me`);
    expect(replayReq.request.headers.get('Authorization')).toBe('Bearer NEW_AT');
    replayReq.flush({ status: 'ok' });

    await Promise.resolve();
    expect(response).toEqual({ status: 'ok' });
  });

  it('holds the original orchard write through refresh and replays the same target with real providers', async () => {
    const auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'sessionState').mockReturnValue('authenticated');
    vi.spyOn(auth, 'currentRole').mockReturnValue('OrchardOwner');
    vi.spyOn(auth, 'sessionEpoch').mockReturnValue(7);
    const refresh = vi.spyOn(auth, 'refreshToken').mockResolvedValue('NEW_AT');
    const state = TestBed.inject(ORCHARD_WRITE_STATE);
    const http = TestBed.inject(HttpClient);
    const url = `${environment.apiBaseUrl}/api/member-orchards/11111111-1111-1111-1111-111111111111/boundary`;
    const body = { boundary: 'original A payload' };
    let result: unknown;
    http.put(url, body).subscribe({
      next: (value) => {
        result = value;
      },
      error: () => undefined,
    });
    expect(state.pending().get(7)).toBe(1);
    httpTesting.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(state.pending().get(7)).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    const replay = httpTesting.expectOne(url);
    expect(replay.request.body).toEqual(body);
    expect(replay.request.headers.get('Authorization')).toBe('Bearer NEW_AT');
    expect(state.pending().get(7)).toBe(1);
    replay.flush({ saved: true });
    expect(result).toEqual({ saved: true });
    expect(state.pending().size).toBe(0);
  });

  it('should provide MessageService', () => {
    const messageService = TestBed.inject(MessageService);
    expect(messageService).toBeTruthy();
  });

  it('should provide DATE_PIPE_DEFAULT_OPTIONS with +0700 timezone and dd/MM/yyyy HH:mm format', () => {
    const datePipeConfig = TestBed.inject(DATE_PIPE_DEFAULT_OPTIONS);
    expect(datePipeConfig).toEqual({
      timezone: '+0700',
      dateFormat: 'dd/MM/yyyy HH:mm',
    });
  });

  it('should provide TranslateService with AppMissingTranslationHandler and no fallbackLang per ADR-FE-008', () => {
    const translateService = TestBed.inject(TranslateService);
    expect(translateService).toBeTruthy();
    expect(translateService.getFallbackLang()).toBeNull();

    const missingTranslationHandler = TestBed.inject(MissingTranslationHandler);
    expect(missingTranslationHandler).toBeInstanceOf(AppMissingTranslationHandler);

    const translateLoader = TestBed.inject(TranslateLoader);
    expect(translateLoader).toBeInstanceOf(TranslateHttpLoader);

    const loaderConfig = TestBed.inject(TRANSLATE_HTTP_LOADER_CONFIG);
    const resource = loaderConfig?.resources?.[0];
    const prefix = typeof resource === 'string' ? resource : resource?.prefix;
    const suffix = typeof resource === 'object' ? resource?.suffix : undefined;
    expect(prefix).toBe('/i18n/');
    expect(suffix).toBe('.json');
    expect(loaderConfig?.failOnError).toBe(true);
  });

  it('should not leak cached Vietnamese translation when resolving English key in en locale with real appConfig providers', () => {
    const translate = TestBed.inject(TranslateService);

    // Populate cached VI dictionary and empty EN dictionary
    translate.setTranslation('vi', {
      Close: 'Đóng',
      'Toggle navigation sidebar': 'Thu gọn hoặc mở thanh điều hướng',
    });
    translate.setTranslation('en', {});

    // Activate en locale
    translate.use('en');

    // With appConfig providers (no fallbackLang), resolving 'Close' in 'en' must return 'Close', NOT 'Đóng'!
    expect(translate.instant('Close')).toBe('Close');

    let getResult = '';
    translate.get('Close').subscribe((val) => {
      getResult = val;
    });
    expect(getResult).toBe('Close');
  });

  it('should bypass bearer, refresh, and API error interceptors for i18n translation assets even when authenticated and asset fails', () => {
    const tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.setAccessToken('TEST_ACCESS_TOKEN');
    tokenStorage.setSharedEpoch(1);

    const messageService = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(messageService, 'add');

    const authService = TestBed.inject(AuthService);
    const refreshSpy = vi.spyOn(authService, 'refreshToken');

    const http = TestBed.inject(HttpClient);
    let errorReceived: unknown = null;

    http.get('/i18n/en.json').subscribe({
      next: () => undefined,
      error: (err) => {
        errorReceived = err;
      },
    });

    const req = httpTesting.expectOne('/i18n/en.json');
    expect(req.request.headers.has('Authorization')).toBe(false);

    req.flush('Not Found', { status: 404, statusText: 'Not Found' });

    expect(errorReceived).toBeTruthy();
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it('should provide PRIME_NG_CONFIG with darkModeSelector and cssLayer', () => {
    const primeNgConfig = TestBed.inject(PRIME_NG_CONFIG);
    const theme =
      typeof primeNgConfig.theme === 'object' && primeNgConfig.theme !== null
        ? primeNgConfig.theme
        : null;
    expect(theme?.options?.darkModeSelector).toBe('.app-dark');
    expect(theme?.options?.cssLayer).toEqual({
      name: 'primeng',
      order: 'theme, base, primeng',
    });
  });

  it('should provide TitleStrategy as instance of AppTitleStrategy', () => {
    const strategy = TestBed.inject(TitleStrategy);
    expect(strategy).toBeInstanceOf(AppTitleStrategy);
  });

  it('should configure router with canceledNavigationResolution computed via public ROUTER_CONFIGURATION token', () => {
    const config = TestBed.inject(ROUTER_CONFIGURATION);
    expect(config.canceledNavigationResolution).toBe('computed');
  });
});

describe('AppConfig Initializer (N14)', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should execute AuthService.bootstrap() during application initialization (N14)', () => {
    const bootstrapSpy = vi.spyOn(AuthService.prototype, 'bootstrap').mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [appConfig.providers, provideHttpClientTesting()],
    });

    const httpTesting = TestBed.inject(HttpTestingController);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush({});
    }

    TestBed.inject(AuthService);
    expect(bootstrapSpy).toHaveBeenCalled();
    bootstrapSpy.mockRestore();
  });
});

@Component({
  standalone: true,
  imports: [TranslatePipe],
  template: `<span>{{ key | translate: params }}</span>`,
})
class TestPipeHostComponent {
  key = '';
  params?: Record<string, unknown>;
}

describe('AppConfig i18n Runtime Integration (R2-A)', () => {
  let httpTesting: HttpTestingController;
  let translate: TranslateService;

  const viFixture: Record<string, string> = {
    Close: 'Đóng',
    'Showing {{from}} to {{to}} of {{total}} items':
      'Đang hiển thị {{from}} đến {{to}} trong tổng số {{total}} mục',
  };

  const enFixture: Record<string, string> = {};

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TestPipeHostComponent],
      providers: [appConfig.providers, provideHttpClientTesting()],
    });

    httpTesting = TestBed.inject(HttpTestingController);
    translate = TestBed.inject(TranslateService);
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('coordinates cold & delayed HTTP loader flush before and after settlement', () => {
    translate.use('vi');

    // Before HTTP flush, request is pending
    const req = httpTesting.expectOne('/i18n/vi.json');
    expect(req.request.method).toBe('GET');

    // Flush dictionary fixture to settle
    req.flush(viFixture);

    // After settlement, instant and get return translated Vietnamese
    expect(translate.instant('Close')).toBe('Đóng');
    let getResult = '';
    translate.get('Close').subscribe((val: string) => {
      getResult = val;
    });
    expect(getResult).toBe('Đóng');
  });

  it('guarantees no cached-VI leak in EN across instant, get, stream, and TranslatePipe', () => {
    // 1. Warm cache with Vietnamese
    translate.use('vi');
    const viReq = httpTesting.expectOne('/i18n/vi.json');
    viReq.flush(viFixture);
    expect(translate.instant('Close')).toBe('Đóng');

    // 2. Switch to English with empty dictionary {}
    translate.use('en');
    const enReq = httpTesting.expectOne('/i18n/en.json');
    enReq.flush(enFixture);

    // Verify instant: must return English key 'Close', NOT cached Vietnamese 'Đóng'
    expect(translate.instant('Close')).toBe('Close');
    expect(translate.instant('Close')).not.toBe('Đóng');

    // Verify get
    let getResult = '';
    translate.get('Close').subscribe((val: string) => {
      getResult = val;
    });
    expect(getResult).toBe('Close');
    expect(getResult).not.toBe('Đóng');

    // Verify stream
    let streamResult = '';
    const streamSub = translate.stream('Close').subscribe((val: string) => {
      streamResult = val;
    });
    expect(streamResult).toBe('Close');
    expect(streamResult).not.toBe('Đóng');
    streamSub.unsubscribe();

    // Verify TranslatePipe in real view component
    const fixture = TestBed.createComponent(TestPipeHostComponent);
    fixture.componentInstance.key = 'Close';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('Close');
    expect(fixture.nativeElement.textContent.trim()).not.toBe('Đóng');
  });

  it('interpolates parameters via real parser and TranslatePipe in both locales', () => {
    // Warm VI and switch to EN
    translate.use('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viFixture);

    translate.use('en');
    httpTesting.expectOne('/i18n/en.json').flush(enFixture);

    const key = 'Showing {{from}} to {{to}} of {{total}} items';
    const params = { from: 1, to: 10, total: 100 };

    // In EN via instant
    expect(translate.instant(key, params)).toBe('Showing 1 to 10 of 100 items');

    // In EN via TranslatePipe
    const fixture = TestBed.createComponent(TestPipeHostComponent);
    fixture.componentInstance.key = key;
    fixture.componentInstance.params = params;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('Showing 1 to 10 of 100 items');

    // Switch back to VI via TranslatePipe
    translate.use('vi');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe(
      'Đang hiển thị 1 đến 10 trong tổng số 100 mục',
    );
  });

  it('logs console.warn for missing semantic HTML keys and missing keys in VI, but suppresses warnings for regular keys in EN', () => {
    translate.use('vi');
    httpTesting.expectOne('/i18n/vi.json').flush(viFixture);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    // 1. Missing semantic HTML in VI -> warning logged, returns empty string
    const htmlVi = translate.instant('html.missing.terms');
    expect(htmlVi).toBe('');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Missing semantic HTML translation for key "html.missing.terms"'),
    );
    warnSpy.mockClear();

    // 2. Missing text key in VI -> warning logged, returns key text
    const textVi = translate.instant('Unregistered sentence in Vietnamese.');
    expect(textVi).toBe('Unregistered sentence in Vietnamese.');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Missing Vietnamese translation for key "Unregistered sentence in Vietnamese."',
      ),
    );
    warnSpy.mockClear();

    // 3. Switch to EN
    translate.use('en');
    httpTesting.expectOne('/i18n/en.json').flush(enFixture);

    // 4. Missing semantic HTML in EN -> warning logged, returns empty string
    const htmlEn = translate.instant('html.missing.terms');
    expect(htmlEn).toBe('');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Missing semantic HTML translation for key "html.missing.terms"'),
    );
    warnSpy.mockClear();

    // 5. Regular English text in EN (with empty en.json catalog) -> NO warning logged!
    const textEn = translate.instant('Close');
    expect(textEn).toBe('Close');
    const unregEn = translate.instant('Unregistered sentence in English.');
    expect(unregEn).toBe('Unregistered sentence in English.');
    expect(warnSpy).not.toHaveBeenCalled();

    warnSpy.mockRestore();
  });
});
