import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { PrimeNG } from 'primeng/config';
import { en as primeEn } from 'primelocale/js/en.js';
import { vi as primeVi } from 'primelocale/js/vi.js';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from './language.service';

describe('LanguageService', () => {
  let service: LanguageService;
  let httpTesting: HttpTestingController;
  let primeNg: PrimeNG;
  let messageService: MessageService;

  const mockVi = {
    HQSCare: 'HQSCare',
    'Language Loading Warning': 'Cảnh báo tải ngôn ngữ',
    'Could not load target language dictionary. Falling back to Vietnamese.':
      'Không thể tải tệp ngôn ngữ đích. Đang chuyển về Tiếng Việt.',
  };

  const mockEn = {};

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'vi';

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({
          loader: provideTranslateHttpLoader({
            prefix: '/i18n/',
            suffix: '.json',
            failOnError: true,
          }),
        }),
        PrimeNG,
        MessageService,
        LanguageService,
      ],
    });

    service = TestBed.inject(LanguageService);
    httpTesting = TestBed.inject(HttpTestingController);
    primeNg = TestBed.inject(PrimeNG);
    messageService = TestBed.inject(MessageService);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
    document.documentElement.lang = 'vi';
    TestBed.resetTestingModule();
  });

  it('should initialize and load default language vi when storage is empty', async () => {
    const settlementPromise = firstValueFrom(service.waitForSettlement());
    service.init();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockVi);

    const settlement = await settlementPromise;
    expect(settlement.status).toBe('target-success');
    expect(settlement.lang).toBe('vi');
    expect(service.currentLang()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
  });

  it('should initialize and load default language vi even when localStorage contains en', () => {
    localStorage.setItem('app.lang', 'en');
    service.init();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockVi);

    expect(service.currentLang()).toBe('vi');
  });

  it('should fallback to vi when localStorage contains an invalid language code', () => {
    localStorage.setItem('app.lang', 'fr');
    service.init();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockVi);

    expect(service.currentLang()).toBe('vi');
  });

  it('should successfully switch to en and synchronize HTML lang, PrimeNG locale, and storage', async () => {
    service.init();
    const reqInit = httpTesting.expectOne('/i18n/vi.json');
    reqInit.flush(mockVi);

    const primeSpy = vi.spyOn(primeNg, 'setTranslation');
    service.setLanguage('en');
    const settlementPromise = firstValueFrom(service.waitForSettlement());

    const req = httpTesting.expectOne('/i18n/en.json');
    req.flush(mockEn);

    const settlement = await settlementPromise;
    expect(settlement.status).toBe('target-success');
    expect(settlement.lang).toBe('en');
    expect(service.currentLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('app.lang')).toBe('en');
    expect(primeSpy).toHaveBeenCalledWith(primeEn);
  });

  it('should call primeNg.setTranslation with vi when switching to vi', () => {
    const primeSpy = vi.spyOn(primeNg, 'setTranslation');

    service.setLanguage('vi');

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockVi);

    expect(service.currentLang()).toBe('vi');
    expect(primeSpy).toHaveBeenCalledWith(primeVi);
  });

  it('should prevent race condition when language is switched rapidly', () => {
    service.setLanguage('en'); // Request 1
    service.setLanguage('vi'); // Request 2

    // Resolve Request 2 (vi) first
    const reqVi = httpTesting.expectOne('/i18n/vi.json');
    reqVi.flush(mockVi);

    expect(service.currentLang()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');

    // Late arrival of Request 1 (en)
    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush(mockEn);

    // Stale en response must be ignored
    expect(service.currentLang()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
    expect(localStorage.getItem('app.lang')).toBe('vi');
  });

  it('should drop stale target error callback and prevent stale fallback', () => {
    const toastSpy = vi.spyOn(messageService, 'add');

    // 1. Initial settled vi
    service.setLanguage('vi');
    const reqInit = httpTesting.expectOne('/i18n/vi.json');
    reqInit.flush(mockVi);
    expect(service.currentLang()).toBe('vi');

    // 2. Request 1: switch en
    service.setLanguage('en');
    const reqEn = httpTesting.expectOne('/i18n/en.json');

    // 3. User immediately switches to vi before en resolves
    service.setLanguage('vi');

    // 4. Now Request 1 (en) errors out with HTTP 500
    reqEn.flush('Server Error', { status: 500, statusText: 'Server Error' });

    // Stale guard should drop the error callback: no new fallback call, no toast
    expect(toastSpy).not.toHaveBeenCalled();
    expect(service.currentLang()).toBe('vi');
    expect(localStorage.getItem('app.lang')).toBe('vi');
  });

  it('should accept empty dictionary en.json = {} as valid target-success for English locale', async () => {
    service.init();
    const reqInit = httpTesting.expectOne('/i18n/vi.json');
    reqInit.flush(mockVi);

    service.setLanguage('en');
    const settlementPromise = firstValueFrom(service.waitForSettlement());
    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush({});

    const settlement = await settlementPromise;
    expect(settlement.status).toBe('target-success');
    expect(settlement.lang).toBe('en');
    expect(service.currentLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('should fallback to vi on COLD cache when en fails, not save en to storage, and show warning toast', async () => {
    const toastSpy = vi.spyOn(messageService, 'add');
    const primeSpy = vi.spyOn(primeNg, 'setTranslation');
    document.documentElement.lang = 'en';

    const settlementPromise = firstValueFrom(service.waitForSettlement());

    service.setLanguage('en');

    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush('Not Found', { status: 404, statusText: 'Not Found' });

    // Cold cache fallback: loads vi
    const reqVi = httpTesting.expectOne('/i18n/vi.json');
    reqVi.flush(mockVi);

    const settlement = await settlementPromise;
    expect(settlement.status).toBe('fallback-success');
    expect(settlement.lang).toBe('vi');
    expect(service.currentLang()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
    expect(primeSpy).toHaveBeenCalledWith(primeVi);
    expect(localStorage.getItem('app.lang')).toBe('vi');
    expect(toastSpy).toHaveBeenCalledWith({
      severity: 'warn',
      summary: 'Cảnh báo tải ngôn ngữ',
      detail: 'Không thể tải tệp ngôn ngữ đích. Đang chuyển về Tiếng Việt.',
    });
  });

  it('should fallback to vi on WARM cache when en fails, not save en to storage, and show warning toast', async () => {
    // 1. Warm the cache by loading vi at start
    service.init();
    const reqInit = httpTesting.expectOne('/i18n/vi.json');
    reqInit.flush(mockVi);
    expect(service.currentLang()).toBe('vi');

    const toastSpy = vi.spyOn(messageService, 'add');
    const primeSpy = vi.spyOn(primeNg, 'setTranslation');
    document.documentElement.lang = 'en';

    // 2. Request en
    service.setLanguage('en');
    const settlementPromise = firstValueFrom(service.waitForSettlement());

    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush('Not Found', { status: 404, statusText: 'Not Found' });

    // Warm cache: vi already in memory store, use('vi') completes synchronously without new HTTP request
    const settlement = await settlementPromise;
    expect(settlement.status).toBe('fallback-success');
    expect(settlement.lang).toBe('vi');
    expect(service.currentLang()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
    expect(primeSpy).toHaveBeenCalledWith(primeVi);
    expect(localStorage.getItem('app.lang')).toBe('vi');
    expect(toastSpy).toHaveBeenCalledWith({
      severity: 'warn',
      summary: 'Cảnh báo tải ngôn ngữ',
      detail: 'Không thể tải tệp ngôn ngữ đích. Đang chuyển về Tiếng Việt.',
    });
  });

  it('should handle all failed gracefully when both en and vi fail, showing error toast and keeping vi', async () => {
    const toastSpy = vi.spyOn(messageService, 'add');
    const settlementPromise = firstValueFrom(service.waitForSettlement());

    service.setLanguage('en');

    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush('Not Found', { status: 404, statusText: 'Not Found' });

    // Cold cache fallback vi also fails
    const reqVi = httpTesting.expectOne('/i18n/vi.json');
    reqVi.flush('Server Error', { status: 500, statusText: 'Server Error' });

    const settlement = await settlementPromise;
    expect(settlement.status).toBe('all-failed');
    expect(settlement.lang).toBe('vi');
    expect(service.currentLang()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
      }),
    );
  });

  it('should safely handle localStorage throwing an exception without crashing', () => {
    service.init();
    const reqInit = httpTesting.expectOne('/i18n/vi.json');
    reqInit.flush(mockVi);

    const originalSetItem = localStorage.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });

    expect(() => service.setLanguage('en')).not.toThrow();

    const req = httpTesting.expectOne('/i18n/en.json');
    req.flush(mockEn);

    expect(service.currentLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');

    Storage.prototype.setItem = originalSetItem;
  });

  it('should reject empty dictionary {} for vi and trigger all-failed when target is vi', async () => {
    const settlementPromise = firstValueFrom(service.waitForSettlement());
    service.setLanguage('vi');

    const reqVi = httpTesting.expectOne('/i18n/vi.json');
    reqVi.flush({});

    const settlement = await settlementPromise;
    expect(settlement.status).toBe('all-failed');
    expect(settlement.lang).toBe('vi');
    expect(service.currentLang()).toBe('vi');
  });

  it('should reset lastSettlement to null while a new language request is pending', () => {
    service.setLanguage('vi');
    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockVi);
    expect(service.lastSettlement()?.status).toBe('target-success');

    // Start a new request
    service.setLanguage('en');
    expect(service.lastSettlement()).toBeNull();

    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush({});
    expect(service.lastSettlement()?.status).toBe('target-success');
  });
});
