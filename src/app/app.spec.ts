import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LanguageService } from '@core/i18n/language.service';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { App, APP_TOAST_PT } from './app';

describe('App', () => {
  let httpTesting: HttpTestingController;

  const mockTranslations = {
    common: {
      brand: { name: 'HQSCare' },
      theme: { label: 'Giao diện', light: 'Sáng', dark: 'Tối', system: 'Hệ thống' },
      language: {
        label: 'Ngôn ngữ',
        vi: 'Tiếng Việt',
        en: 'English',
        viShort: 'VI',
        enShort: 'EN',
      },
    },
    nav: {
      home: 'Trang chủ',
      demo: 'Trang mẫu',
      notFound: 'Không tìm thấy trang',
    },
  };

  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.lang = 'vi';

    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        providePrimeNG({
          theme: {
            preset: AppPreset,
            options: {
              darkModeSelector: '.app-dark',
              cssLayer: {
                name: 'primeng',
                order: 'theme, base, primeng',
              },
            },
          },
        }),
        MessageService,
        LanguageService,
        ThemeService,
        provideTranslateService({
          fallbackLang: 'vi',
          loader: provideTranslateHttpLoader({
            prefix: '/i18n/',
            suffix: '.json',
            failOnError: true,
          }),
        }),
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.inject(LanguageService).init();
    TestBed.inject(ThemeService).init();

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('should create the app and render root router-outlet and global p-toast', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
    expect(compiled.querySelector('p-toast')).toBeTruthy();
    expect(compiled.querySelector('app-layout')).toBeNull();
  });

  it('connects the deferred scrollbar enhancement after render and disconnects on destruction', async () => {
    const scrollingElement = Object.getOwnPropertyDescriptor(document, 'scrollingElement');
    Object.defineProperty(document, 'scrollingElement', {
      configurable: true,
      value: document.documentElement,
    });
    const listener = vi.spyOn(window, 'addEventListener');
    const fixture = TestBed.createComponent(App);
    try {
      fixture.detectChanges();
      await expect.poll(() => listener.mock.calls.some(([type]) => type === 'wheel')).toBe(true);
      document.dispatchEvent(new Event('scroll', { bubbles: true }));
      expect(document.documentElement.hasAttribute('data-app-scrollbar-visible')).toBe(true);
      fixture.destroy();
      expect(document.documentElement.hasAttribute('data-app-scrollbar-visible')).toBe(false);
      document.dispatchEvent(new Event('scroll', { bubbles: true }));
      expect(document.documentElement.hasAttribute('data-app-scrollbar-visible')).toBe(false);
    } finally {
      fixture.destroy();
      if (scrollingElement) Object.defineProperty(document, 'scrollingElement', scrollingElement);
      else Reflect.deleteProperty(document, 'scrollingElement');
    }
  });

  it('does not connect the deferred scrollbar enhancement after the app is destroyed', async () => {
    const scrollingElement = Object.getOwnPropertyDescriptor(document, 'scrollingElement');
    Object.defineProperty(document, 'scrollingElement', {
      configurable: true,
      value: document.documentElement,
    });
    const listener = vi.spyOn(window, 'addEventListener');
    const fixture = TestBed.createComponent(App);
    try {
      fixture.detectChanges();
      fixture.destroy();
      await fixture.whenStable();
      await import('@core/theme/native-scrollbar-fade');
      expect(listener.mock.calls.filter(([type]) => type === 'wheel')).toHaveLength(0);
    } finally {
      fixture.destroy();
      if (scrollingElement) Object.defineProperty(document, 'scrollingElement', scrollingElement);
      else Reflect.deleteProperty(document, 'scrollingElement');
    }
  });

  it('should export APP_TOAST_PT with items-start on messageContent and shrink-0 overflow-visible mt-1 on messageIcon', () => {
    expect(APP_TOAST_PT.messageContent).toEqual({ class: 'items-start' });
    expect(APP_TOAST_PT.messageIcon).toEqual({ class: 'shrink-0 overflow-visible mt-1' });
  });

  it('should apply PassThrough classes to native severity SVG and messageContent across all 4 severities', async () => {
    const fixture = TestBed.createComponent(App);
    const messageService = TestBed.inject(MessageService);
    await fixture.whenStable();

    const severities: ('success' | 'info' | 'warn' | 'error')[] = [
      'success',
      'info',
      'warn',
      'error',
    ];

    for (const severity of severities) {
      messageService.add({
        severity,
        summary: `${severity} summary`,
        detail: `${severity} detail`,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const compiled: HTMLElement = fixture.nativeElement;
      const contentEl = compiled.querySelector<HTMLElement>('.p-toast-message-content');
      expect(contentEl).toBeTruthy();
      expect(contentEl?.classList.contains('items-start')).toBe(true);

      const svgIconEl = compiled.querySelector<SVGElement>('svg.p-toast-message-icon');
      expect(svgIconEl).toBeTruthy();
      expect(svgIconEl?.classList.contains('shrink-0')).toBe(true);
      expect(svgIconEl?.classList.contains('overflow-visible')).toBe(true);
      expect(svgIconEl?.classList.contains('mt-1')).toBe(true);

      messageService.clear();
      fixture.detectChanges();
      await fixture.whenStable();
    }
  });
});
