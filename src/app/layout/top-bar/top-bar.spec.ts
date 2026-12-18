import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { providePrimeNG } from 'primeng/config';

import { TopBar } from './top-bar';

@Component({
  imports: [TopBar],
  template: `
    <app-top-bar
      [isMobileViewport]="isMobile()"
      [isMobileDrawerOpen]="isDrawerOpen()"
      [isDesktopSidebarCollapsed]="isCollapsed()"
      [currentRouteTitle]="routeTitle()"
      (toggleSidebar)="onToggle()"
    />
  `,
})
class TopBarTestHost {
  public isMobile = signal(false);
  public isDrawerOpen = signal(false);
  public isCollapsed = signal(false);
  public routeTitle = signal('Trang mẫu');
  public toggleCount = 0;

  public onToggle(): void {
    this.toggleCount++;
  }
}

describe('TopBar', () => {
  let fixture: ComponentFixture<TopBarTestHost>;
  let host: TopBarTestHost;
  let httpTesting: HttpTestingController;
  let themeService: ThemeService;

  const mockTranslations = {
    HQSCare: 'HQSCare',
    Theme: 'Giao diện',
    'Toggle dark mode': 'Bật/tắt chế độ tối',
    'Toggle navigation sidebar': 'Thu gọn hoặc mở thanh điều hướng',
    'Trang mẫu': 'Trang mẫu',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TopBarTestHost],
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
        providePrimeNG({
          theme: {
            preset: AppPreset,
            options: {
              darkModeSelector: '.app-dark',
            },
          },
        }),
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    themeService = TestBed.inject(ThemeService);
    const translateService = TestBed.inject(TranslateService);
    translateService.use('vi');

    fixture = TestBed.createComponent(TopBarTestHost);
    host = fixture.componentInstance;
    fixture.detectChanges();

    const req = httpTesting.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should render brand text, current route title, and align header height', () => {
    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.textContent).toContain('HQSCare');
    expect(compiled.textContent).toContain('Trang mẫu');

    const header = compiled.querySelector('header');
    expect(header).toBeTruthy();
    expect(header?.classList.contains('h-20')).toBe(true);
    expect(header?.classList.contains('shrink-0')).toBe(true);

    const titleH1 = compiled.querySelector('h1');
    expect(titleH1).toBeTruthy();
    expect(titleH1?.classList.contains('truncate')).toBe(true);
    expect(titleH1?.getAttribute('title')).toBe('Trang mẫu');
  });

  it('should not render hamburger toggle button on desktop viewport', () => {
    host.isMobile.set(false);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const toggleBtn: HTMLButtonElement | null = compiled.querySelector('button[aria-label]');
    expect(toggleBtn).toBeNull();
  });

  it('should configure correct aria-controls and aria-expanded on mobile', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(false);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const toggleBtn: HTMLButtonElement | null = compiled.querySelector('button[aria-label]');
    expect(toggleBtn).toBeTruthy();
    expect(toggleBtn?.getAttribute('aria-controls')).toBe('app-mobile-drawer');
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false');

    host.isDrawerOpen.set(true);
    fixture.detectChanges();
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('true');
  });

  it('should emit toggleSidebar when mobile toggle button is clicked', () => {
    host.isMobile.set(true);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const toggleBtn: HTMLButtonElement | null = compiled.querySelector('button[aria-label]');
    expect(toggleBtn).toBeTruthy();

    toggleBtn?.click();
    expect(host.toggleCount).toBe(1);
  });

  it('should focus toggle button via focusToggleButton() API on mobile, and return false on desktop', () => {
    const topBar = fixture.debugElement.children[0]?.componentInstance;
    expect(topBar instanceof TopBar).toBe(true);

    if (topBar instanceof TopBar) {
      // Desktop: toggle button is not rendered
      host.isMobile.set(false);
      fixture.detectChanges();
      expect(topBar.focusToggleButton()).toBe(false);

      // Mobile: toggle button is rendered and focused
      host.isMobile.set(true);
      fixture.detectChanges();
      const compiled: HTMLElement = fixture.nativeElement;
      const toggleBtn: HTMLButtonElement | null = compiled.querySelector('button[aria-label]');
      expect(toggleBtn).toBeTruthy();

      const focused = topBar.focusToggleButton();
      expect(focused).toBe(true);
      expect(document.activeElement).toBe(toggleBtn);
    }
  });

  it('should render ToggleSwitch with authoritative aria-label matching ThemeService.isDark()', () => {
    const compiled: HTMLElement = fixture.nativeElement;
    const toggleSwitch = compiled.querySelector('p-toggleswitch');
    expect(toggleSwitch).toBeTruthy();

    const input = compiled.querySelector<HTMLInputElement>('#topbar-theme-toggle');
    expect(input).toBeTruthy();
    expect(input?.getAttribute('type')).toBe('checkbox');
    expect(input?.getAttribute('role')).toBe('switch');
    expect(input?.getAttribute('aria-label')).toBe('Bật/tắt chế độ tối');
    expect(input?.getAttribute('aria-labelledby')).toBeNull();
    expect(input?.checked).toBe(themeService.isDark());
  });

  it('should call themeService.setTheme and update DOM when toggle switch is toggled', () => {
    const setThemeSpy = vi.spyOn(themeService, 'setTheme');
    const compiled: HTMLElement = fixture.nativeElement;
    const input = compiled.querySelector<HTMLInputElement>('#topbar-theme-toggle');
    expect(input).toBeTruthy();

    // Currently light mode (isDark = false)
    expect(themeService.isDark()).toBe(false);
    expect(input?.checked).toBe(false);
    expect(compiled.querySelector('.pi-sun')).toBeTruthy();

    // Toggle to checked (dark)
    input?.click();
    fixture.detectChanges();

    expect(setThemeSpy).toHaveBeenCalledWith('dark');
  });

  it('should reflect themeService.isDark changes into toggle switch view state and handle icons', async () => {
    themeService.setTheme('dark');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const input = compiled.querySelector<HTMLInputElement>('#topbar-theme-toggle');
    expect(input?.checked).toBe(true);
    expect(compiled.querySelector('.pi-moon')).toBeTruthy();
    expect(compiled.querySelector('.pi-sun')).toBeNull();

    themeService.setTheme('light');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(input?.checked).toBe(false);
    expect(compiled.querySelector('.pi-sun')).toBeTruthy();
    expect(compiled.querySelector('.pi-moon')).toBeNull();
  });

  it('should integrate with ThemeService to toggle dark class on document root and persist in localStorage', () => {
    const compiled: HTMLElement = fixture.nativeElement;
    const input = compiled.querySelector<HTMLInputElement>('#topbar-theme-toggle');
    expect(input).toBeTruthy();

    // Toggle to dark
    input?.click();
    fixture.detectChanges();

    expect(document.documentElement.classList.contains('app-dark')).toBe(true);
    expect(localStorage.getItem('app.theme')).toBe('dark');

    // Toggle back to light
    input?.click();
    fixture.detectChanges();

    expect(document.documentElement.classList.contains('app-dark')).toBe(false);
    expect(localStorage.getItem('app.theme')).toBe('light');
  });

  it('should render exactly 1 button on mobile for sidebar toggle, 0 buttons on desktop, and no legacy buttons', () => {
    // Mobile: exactly 1 button (sidebar toggle button)
    host.isMobile.set(true);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const buttons: NodeListOf<HTMLButtonElement> = compiled.querySelectorAll('button');

    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Thu gọn hoặc mở thanh điều hướng');

    let hasViOrEn = false;
    for (const btn of buttons) {
      const text = btn.textContent?.trim();
      const ariaLabel = btn.getAttribute('aria-label');
      if (text === 'VI' || text === 'EN' || ariaLabel === 'Tiếng Việt' || ariaLabel === 'English') {
        hasViOrEn = true;
      }
    }
    expect(hasViOrEn).toBe(false);

    // Desktop: 0 buttons because hamburger toggle is omitted and theme is a ToggleSwitch
    host.isMobile.set(false);
    fixture.detectChanges();
    const desktopButtons: NodeListOf<HTMLButtonElement> = compiled.querySelectorAll('button');
    expect(desktopButtons).toHaveLength(0);
  });
});
