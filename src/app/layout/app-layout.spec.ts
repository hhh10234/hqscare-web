import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { LanguageService } from '@core/i18n/language.service';
import { RouterChildModel } from '@core/routing/models/router-item.model';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
import { UnreadNotificationsService } from '@core/notifications/unread-notifications.service';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { AppLayout, APP_ROUTES_REGISTRY } from './app-layout';
import { createPanelMenuPt, Sidebar } from './sidebar/sidebar';
import { TopBar } from './top-bar/top-bar';

function getSidebar(fixture: ComponentFixture<AppLayout>): Sidebar {
  const instance = fixture.debugElement.query(By.directive(Sidebar))?.componentInstance;
  if (!(instance instanceof Sidebar)) {
    throw new Error('Sidebar instance not found');
  }
  return instance;
}

function getTopBar(fixture: ComponentFixture<AppLayout>): TopBar {
  const instance = fixture.debugElement.query(By.directive(TopBar))?.componentInstance;
  if (!(instance instanceof TopBar)) {
    throw new Error('TopBar instance not found');
  }
  return instance;
}

function getNativeToggleButton(fixture: ComponentFixture<AppLayout>): HTMLButtonElement | null {
  return fixture.nativeElement.querySelector(
    'header button[aria-label="Thu gọn hoặc mở thanh điều hướng"]',
  );
}

@Component({
  template: '<div class="test-stub">Stub Page</div>',
})
class StubPageComponent {
  static created = 0;
  static destroyed = 0;
  static decision = true;
  static confirm = vi.fn(() => Promise.resolve(StubPageComponent.decision));
  readonly instance = ++StubPageComponent.created;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      StubPageComponent.destroyed++;
    });
  }

  /**
   * Models an active workspace's asynchronous discard decision.
   * @returns {Promise<boolean>} Whether the workspace allows replacement.
   */
  canTransition(): Promise<boolean> {
    return StubPageComponent.confirm();
  }
}

@Component({ template: '<router-outlet />', imports: [RouterOutlet] })
class NestedWorkspaceComponent {}

@Component({ template: '<input [value]="draft" />' })
class DirtyFormComponent {
  readonly draft = 'Unsaved orchard A draft';

  /**
   * Models a dirty form without a custom confirmation dialog.
   * @returns {boolean} Whether the form contains unsaved changes.
   */
  hasUnsavedChanges(): boolean {
    return true;
  }
}

describe('AppLayout', () => {
  let httpTesting: HttpTestingController;
  let authServiceMock: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    sessionEpoch: ReturnType<typeof signal<number>>;
    currentRole: ReturnType<typeof signal<string | null>>;
    logout: ReturnType<typeof vi.fn>;
  };
  let matchMediaMock: ReturnType<typeof vi.fn>;
  let mediaQueryListener: ((e: { matches: boolean }) => void) | null = null;

  const mockTranslations = {
    HQSCare: 'HQSCare',
    Theme: 'Giao diện',
    'Toggle dark mode': 'Bật/tắt chế độ tối',
    Light: 'Sáng',
    Dark: 'Tối',
    System: 'Hệ thống',
    'Toggle navigation sidebar': 'Thu gọn hoặc mở thanh điều hướng',
    'Sidebar navigation': 'Thanh điều hướng bên',
    'Mobile navigation drawer': 'Thanh điều hướng di động',
    'Close navigation drawer': 'Đóng menu điều hướng',
    Overview: 'Tổng quan',
    Demo: 'Trang mẫu',
    'Orchard owner accounts': 'Tài khoản chủ vườn',
    Login: 'Đăng nhập',
    Logout: 'Đăng xuất',
    'Log out': 'Đăng xuất',
    Account: 'Tài khoản',
    'Cooperative Representative': 'Đại diện hợp tác xã',
    'Orchard Owner': 'Chủ vườn',
    'You have unsaved changes. Discard them and switch orchards?':
      'Bạn có thay đổi chưa lưu. Bạn có muốn hủy các thay đổi đó và chuyển sang vườn khác không?',
    '403 - Forbidden': '403 - Bị từ chối truy cập',
    '404 - Not Found': '404 - Không tìm thấy trang',
  };

  const mockTranslationsEn = {};

  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.lang = 'vi';
    document.documentElement.classList.remove('app-dark');
    document.querySelectorAll('.p-drawer-mask, .p-drawer').forEach((el) => el.remove());
    mediaQueryListener = null;

    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      sessionEpoch: signal<number>(1),
      currentRole: signal<string | null>(null),
      logout: vi.fn().mockResolvedValue(undefined),
    };

    matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(min-width: 48rem)', // Default to desktop
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi
        .fn()
        .mockImplementation((_event: string, listener: (e: { matches: boolean }) => void) => {
          mediaQueryListener = listener;
        }),
      removeEventListener: vi.fn().mockImplementation((_event: string, listener: unknown) => {
        if (mediaQueryListener === listener) {
          mediaQueryListener = null;
        }
      }),
      dispatchEvent: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMediaMock);

    await TestBed.configureTestingModule({
      imports: [AppLayout],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'overview', title: 'Overview', component: StubPageComponent },
          {
            path: 'monitoring/dirty-workspace',
            component: NestedWorkspaceComponent,
            children: [{ path: '', component: DirtyFormComponent }],
          },
          {
            path: 'services',
            children: [
              {
                path: 'mgmt',
                children: [{ path: 'users', title: 'Users', component: StubPageComponent }],
              },
            ],
          },
          { path: 'auth/login', title: 'Login', component: StubPageComponent },
          { path: '**', component: StubPageComponent },
        ]),
        { provide: AuthService, useValue: authServiceMock },
        { provide: UnreadNotificationsService, useValue: { count: signal(0) } },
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
    TestBed.inject(LanguageService).init();
    TestBed.inject(ThemeService).init();

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.querySelectorAll('.p-drawer-mask, .p-drawer').forEach((el) => el.remove());
    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const meReqs = httpTesting.match((r) => r.url.endsWith('/api/account/me'));
    for (const r of meReqs) {
      r.flush({ username: 'testuser', role: 'OrchardOwner' });
    }
    try {
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('should render desktop sidebar, topbar header with brand, theme controls, and outlet without toast', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;

    // Desktop sidebar: permanently open w-72
    const sidebar = compiled.querySelector('aside#app-desktop-sidebar');
    expect(sidebar).toBeTruthy();
    expect(sidebar?.classList.contains('w-72')).toBe(true);
    expect(sidebar?.classList.contains('w-64')).toBe(false);
    expect(sidebar?.hasAttribute('inert')).toBe(false);

    const sidebarNav = sidebar?.querySelector('nav');
    expect(sidebarNav?.getAttribute('aria-label')).toBe('Thanh điều hướng bên');
    expect(sidebar?.querySelector('p-panelmenu')).toBeTruthy();

    // Topbar header
    const header = compiled.querySelector('header.layout-header.layout-topbar');
    expect(header).toBeTruthy();
    expect(getTopBar(fixture)).toBeInstanceOf(TopBar);

    // Desktop viewport: hamburger toggle button is omitted
    const toggleBtn = header?.querySelector(
      'button[aria-label="Thu gọn hoặc mở thanh điều hướng"]',
    );
    expect(toggleBtn).toBeNull();

    const brand = header?.querySelector('span.text-primary');
    expect(brand?.textContent?.trim()).toBe('HQSCare');

    const themeLabel = header?.querySelector('#topbar-theme-label');
    expect(themeLabel).toBeTruthy();
    expect(header?.textContent).toContain('Giao diện:');
    expect(header?.textContent).not.toContain('Ngôn ngữ:');

    // No toast inside AppLayout
    const toast = compiled.querySelector('p-toast');
    expect(toast).toBeNull();

    // Outlet present
    const outlet = compiled.querySelector('router-outlet');
    expect(outlet).toBeTruthy();
  });

  it('should keep desktop sidebar permanently open with w-72 and without toggle button on desktop', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;

    const sidebar = compiled.querySelector('aside#app-desktop-sidebar');
    expect(sidebar).toBeTruthy();
    expect(sidebar?.hasAttribute('inert')).toBe(false);
    expect(sidebar?.classList.contains('w-72')).toBe(true);
    expect(sidebar?.classList.contains('w-64')).toBe(false);

    const toggleBtn: HTMLButtonElement | null = compiled.querySelector(
      'header button[aria-label="Thu gọn hoặc mở thanh điều hướng"]',
    );
    expect(toggleBtn).toBeNull();
  });

  it('should open mobile drawer and configure aria-controls/expanded on mobile viewport', async () => {
    matchMediaMock.mockImplementation((query: string) => ({
      matches: false, // mobile viewport (< 48rem)
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi
        .fn()
        .mockImplementation((_event: string, listener: (e: { matches: boolean }) => void) => {
          mediaQueryListener = listener;
        }),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['isMobileViewport']()).toBe(true);

    const compiled: HTMLElement = fixture.nativeElement;
    const toggleBtn: HTMLButtonElement | null = compiled.querySelector(
      'header button[aria-label="Thu gọn hoặc mở thanh điều hướng"]',
    );
    expect(toggleBtn).toBeTruthy();
    expect(toggleBtn?.getAttribute('aria-controls')).toBe('app-mobile-drawer');
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false');

    // Click toggle button on mobile to open drawer
    toggleBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(true);
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('true');
  });

  it('should close mobile drawer via onItemSelect callback when a menu item is clicked (same route)', async () => {
    authServiceMock.sessionState.set('authenticated');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();

    // Open drawer
    fixture.componentInstance['isMobileDrawerOpen'].set(true);
    fixture.detectChanges();
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(true);

    // Click same-route menu item
    const menuItems = getSidebar(fixture).menuItems();
    const homeItem = menuItems.find((i) => i.routerLink === '/overview');
    expect(homeItem).toBeDefined();

    homeItem?.command?.({ item: homeItem });
    fixture.detectChanges();

    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
  });

  it('should close mobile drawer when router NavigationEnd event occurs', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    const router = TestBed.inject(Router);
    await fixture.whenStable();

    // Open drawer
    fixture.componentInstance['isMobileDrawerOpen'].set(true);
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(true);

    // Navigate to /auth/login
    await router.navigateByUrl('/auth/login');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
  });

  it('should close mobile drawer on drawer hide event', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();

    fixture.componentInstance['isMobileDrawerOpen'].set(true);
    fixture.detectChanges();
    getSidebar(fixture).onDrawerHide();
    fixture.detectChanges();

    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
  });

  it('should automatically close mobile drawer when viewport resizes from mobile to desktop and remain closed on return', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();

    // Switch to mobile
    mediaQueryListener?.({ matches: false });
    fixture.detectChanges();
    expect(fixture.componentInstance['isMobileViewport']()).toBe(true);

    // Open drawer on mobile
    fixture.componentInstance['isMobileDrawerOpen'].set(true);
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(true);

    // Resize viewport to desktop
    mediaQueryListener?.({ matches: true });
    fixture.detectChanges();

    expect(fixture.componentInstance['isMobileViewport']()).toBe(false);
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);

    // Resize back to mobile: drawer must NOT automatically reopen
    mediaQueryListener?.({ matches: false });
    fixture.detectChanges();

    expect(fixture.componentInstance['isMobileViewport']()).toBe(true);
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
  });

  it('should return focus to native toggle button when mobile drawer overlay is removed and trigger is connected', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    fixture.detectChanges();

    // Switch to mobile viewport
    mediaQueryListener?.({ matches: false });
    fixture.detectChanges();

    const nativeBtn = getNativeToggleButton(fixture);
    expect(nativeBtn).toBeTruthy();

    // Open mobile drawer
    nativeBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(true);

    // Focus an outside element to verify focus is NOT on toggle button prior to close
    const dummyInput = document.createElement('input');
    document.body.appendChild(dummyInput);
    dummyInput.focus();
    expect(document.activeElement).toBe(dummyInput);
    expect(document.activeElement).not.toBe(nativeBtn);

    // Close mobile drawer through sidebar
    const sidebar = getSidebar(fixture);
    sidebar.requestCloseDrawer();
    fixture.detectChanges();
    await fixture.whenStable();

    // Focus must now return to native toggle button
    expect(document.activeElement).toBe(nativeBtn);

    document.body.removeChild(dummyInput);
  });

  it('should NOT call focus if toggle button is detached from DOM', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    fixture.detectChanges();

    // Switch to mobile viewport
    mediaQueryListener?.({ matches: false });
    fixture.detectChanges();

    const nativeBtn = getNativeToggleButton(fixture);
    expect(nativeBtn).toBeTruthy();
    if (!nativeBtn) {
      throw new Error('Expected native button to be mounted');
    }

    // Detach the button from DOM
    nativeBtn.remove();
    expect(nativeBtn.isConnected).toBe(false);

    const sidebar = getSidebar(fixture);
    sidebar.requestCloseDrawer();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).not.toBe(nativeBtn);
  });

  it('should extract dynamic route title from router metadata and update when route or language changes', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    const router = TestBed.inject(Router);
    const languageService = TestBed.inject(LanguageService);
    await router.navigateByUrl('/overview');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance['currentRouteTitle']()).toBe('Tổng quan');

    // Navigate to /auth/login
    await router.navigateByUrl('/auth/login');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance['currentRouteTitle']()).toBe('Đăng nhập');

    // Switch to English
    languageService.setLanguage('en');
    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush(mockTranslationsEn);
    await fixture.whenStable();

    expect(fixture.componentInstance['currentRouteTitle']()).toBe('Login');
  });

  it('hides the overview and login from the anonymous navigation menu', async () => {
    authServiceMock.sessionState.set('anonymous');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();

    const menuItems = getSidebar(fixture).menuItems();
    expect(menuItems).toHaveLength(0);
    expect(menuItems.some((item) => item.id === 'overview')).toBe(false);
    expect(menuItems.some((item) => item.id === 'login')).toBe(false);
  });

  it('does not initialize the picker or remount a legacy route when selection changes', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.currentRole.set('OrchardOwner');
    await TestBed.inject(Router).navigateByUrl('/services/mgmt/users');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    const page = fixture.debugElement.query(By.directive(StubPageComponent)).componentInstance;
    expect(fixture.nativeElement.querySelector('app-orchard-picker')).toBeNull();
    httpTesting.expectNone((request) => request.url.endsWith('/api/member-orchards/mine'));
    const pending = TestBed.inject(OrchardContextService).selectOrchard(
      '22222222-2222-2222-2222-222222222222',
    );
    await Promise.resolve();
    await Promise.resolve();
    await fixture.whenStable();
    httpTesting
      .expectOne((request) => request.url.endsWith('/api/orchardmap'))
      .flush({
        orchardId: '22222222-2222-2222-2222-222222222222',
        orchardName: 'B',
        hasBoundary: true,
      });
    expect(await pending).toBe(true);
    await fixture.whenStable();
    expect(fixture.debugElement.query(By.directive(StubPageComponent)).componentInstance).toBe(
      page,
    );
    expect(fixture.nativeElement.querySelector('app-orchard-picker')).toBeNull();
  });

  it('keeps a rejected workspace mounted and recreates the active route only after accepting an orchard switch', async () => {
    const firstId = '11111111-1111-1111-1111-111111111111';
    const secondId = '22222222-2222-2222-2222-222222222222';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.currentRole.set('OrchardOwner');
    StubPageComponent.created = 0;
    StubPageComponent.destroyed = 0;
    StubPageComponent.decision = false;
    StubPageComponent.confirm.mockClear();
    await TestBed.inject(Router).navigateByUrl('/overview');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    httpTesting
      .expectOne((request) => request.url.endsWith('/api/member-orchards/mine'))
      .flush({
        items: [{ id: firstId }],
        metadata: { totalCount: 2 },
      });
    await Promise.resolve();
    await Promise.resolve();
    httpTesting
      .expectOne((request) => request.url.endsWith('/api/orchardmap'))
      .flush({
        orchardId: firstId,
        orchardName: 'A',
        hasBoundary: false,
      });
    await fixture.whenStable();
    await TestBed.inject(Router).navigateByUrl('/overview');
    await fixture.whenStable();
    expect(fixture.debugElement.query(By.directive(StubPageComponent))).toBeTruthy();
    const context = TestBed.inject(OrchardContextService);
    expect(await context.selectOrchard(secondId)).toBe(false);
    expect(StubPageComponent.confirm).toHaveBeenCalledTimes(1);
    expect(StubPageComponent.created).toBe(1);
    expect(StubPageComponent.destroyed).toBe(0);
    expect(context.orchardId()).toBe(firstId);
    StubPageComponent.decision = true;
    const pending = context.selectOrchard(secondId);
    await fixture.whenStable();
    httpTesting
      .expectOne((request) => request.url.endsWith('/api/orchardmap'))
      .flush({
        orchardId: secondId,
        orchardName: 'B',
        hasBoundary: false,
      });
    expect(await pending).toBe(true);
    await fixture.whenStable();
    expect(StubPageComponent.destroyed).toBe(1);
    expect(StubPageComponent.created).toBe(2);
    expect(fixture.debugElement.query(By.directive(StubPageComponent))).toBeTruthy();
    expect(context.orchardId()).toBe(secondId);
  });

  it('confirms nested dirty forms in Vietnamese and preserves the draft when switching is rejected', async () => {
    const firstId = '11111111-1111-4111-8111-111111111111';
    const secondId = '22222222-2222-4222-8222-222222222222';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.currentRole.set('OrchardOwner');
    await TestBed.inject(Router).navigateByUrl('/overview');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    httpTesting
      .expectOne((request) => request.url.endsWith('/api/member-orchards/mine'))
      .flush({
        items: [{ id: firstId }],
        metadata: { totalCount: 2 },
      });
    await Promise.resolve();
    await Promise.resolve();
    httpTesting
      .expectOne((request) => request.url.endsWith('/api/orchardmap'))
      .flush({
        orchardId: firstId,
        orchardName: 'A',
        hasBoundary: false,
      });
    await fixture.whenStable();
    await TestBed.inject(Router).navigateByUrl('/monitoring/dirty-workspace');
    await fixture.whenStable();
    const original = fixture.debugElement.query(By.directive(DirtyFormComponent));
    expect(original).toBeTruthy();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      const context = TestBed.inject(OrchardContextService);
      expect(await context.selectOrchard(secondId)).toBe(false);
      expect(confirm).toHaveBeenCalledWith(
        mockTranslations['You have unsaved changes. Discard them and switch orchards?'],
      );
      expect(context.orchardId()).toBe(firstId);
      expect(fixture.debugElement.query(By.directive(DirtyFormComponent)).componentInstance).toBe(
        original.componentInstance,
      );
      expect(original.nativeElement.querySelector('input').value).toBe('Unsaved orchard A draft');
      httpTesting.expectNone((request) => request.url.endsWith('/api/orchardmap'));
      confirm.mockReturnValue(true);
      const switched = context.selectOrchard(secondId);
      await fixture.whenStable();
      const map = httpTesting.expectOne((request) => request.url.endsWith('/api/orchardmap'));
      expect(map.request.params.get('OrchardId')).toBe(secondId);
      map.flush({ orchardId: secondId, orchardName: 'B', hasBoundary: false });
      expect(await switched).toBe(true);
      await fixture.whenStable();
      expect(context.orchardId()).toBe(secondId);
      expect(
        fixture.debugElement.query(By.directive(DirtyFormComponent)).componentInstance,
      ).not.toBe(original.componentInstance);
    } finally {
      confirm.mockRestore();
    }
  });

  it('renders direct owner destinations and the account links through the application layout', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.currentRole.set('OrchardOwner');
    await TestBed.inject(Router).navigateByUrl('/overview');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    httpTesting
      .expectOne((request) => request.url.endsWith('/api/member-orchards/mine'))
      .flush({
        items: [],
        metadata: { totalCount: 0 },
      });

    const root: HTMLElement = fixture.nativeElement;
    const nav = root.querySelector('nav[data-layout-nav="desktop"]');
    const directLinks = [...(nav?.querySelectorAll('a[data-pc-section="headerlink"][href]') ?? [])];
    expect(directLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/overview',
      '/care-tasks',
      '/crop-seasons',
    ]);

    const footer = root.querySelector('[data-testid="desktop-account-footer"]');
    const accountLinks = [...(footer?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])];
    expect(accountLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/notifications',
      '/profile',
    ]);
    expect(accountLinks.map((link) => link.tabIndex)).toEqual([0, 0]);
    expect(footer?.querySelectorAll('button')).toHaveLength(1);
  });

  it('should render navigation menu dynamically for authenticated user and call logout and close drawer via account footer native buttons', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.currentRole.set('CooperativeRepresentative');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();

    const meReqs = httpTesting.match((r) => r.url.endsWith('/api/account/me'));
    for (const r of meReqs) {
      r.flush({
        id: '1',
        username: 'testuser',
        fullName: 'Test User',
        email: 'test@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
    }

    fixture.detectChanges();

    const menuItems = getSidebar(fixture).menuItems();
    const flattenedLinks = menuItems
      .flatMap((item) => (item.items ? item.items : [item]))
      .map((item) => item.routerLink);
    // Cooperative navigation groups domain items cleanly; logout stays in the account footer.
    expect(menuItems.map((item) => item.id)).toEqual([
      'overview',
      'vietgapGovernance',
      'memberManagement',
      'supplyAndOutput',
      'catalogManagement',
      'profile',
      'notifications',
    ]);
    expect(flattenedLinks).toEqual([
      '/overview',
      '/vietgap-governance/variety-lifecycles',
      '/vietgap-governance/exceptions',
      '/vietgap-governance/protocol-compliance',
      '/member-management/member-orchards',
      '/member-management/orchard-owners',
      '/supplies/input-campaigns',
      '/supplies/supply-capacity',
      '/supplies/output-contracts',
      '/catalogs/crops',
      '/catalogs/units',
      '/catalogs/input-products',
      '/profile',
      '/notifications',
    ]);
    // All cooperative links appear once inside top-level and domain groups; logout remains in the account footer.
    expect(menuItems).toHaveLength(7);
    expect(menuItems[0]?.label).toBe('Tổng quan');
    expect(flattenedLinks.filter((link) => link === '/catalogs/input-products')).toHaveLength(1);
    expect(menuItems.find((i) => i.id === 'logout')).toBeUndefined();

    // 1. Trigger logout via desktop account footer native button
    const desktopLogoutBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '[data-testid="desktop-account-footer"] button',
    );
    expect(desktopLogoutBtn).toBeTruthy();
    desktopLogoutBtn?.click();
    expect(authServiceMock.logout).toHaveBeenCalledTimes(1);

    // 2. Open mobile drawer and trigger logout via mobile account footer native button
    fixture.componentInstance['isMobileDrawerOpen'].set(true);
    fixture.detectChanges();
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(true);

    const mobileLogoutBtn: HTMLButtonElement | null =
      document.querySelector('[data-testid="mobile-account-footer"] button') ??
      fixture.nativeElement.querySelector('[data-testid="mobile-account-footer"] button');
    expect(mobileLogoutBtn).toBeTruthy();
    mobileLogoutBtn?.click();
    fixture.detectChanges();

    expect(authServiceMock.logout).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
  });

  it('should update header and menu texts, lang attribute, and active items when language changes', async () => {
    authServiceMock.sessionState.set('authenticated');
    const fixture = TestBed.createComponent(AppLayout);
    await fixture.whenStable();
    const compiled: HTMLElement = fixture.nativeElement;
    const languageService = TestBed.inject(LanguageService);

    // Initial Vietnamese state
    expect(compiled.querySelector('header')?.textContent).toContain('Giao diện:');
    expect(compiled.querySelector('header')?.textContent).not.toContain('Ngôn ngữ:');
    expect(document.documentElement.lang).toBe('vi');

    const menuItems = getSidebar(fixture).menuItems();
    expect(menuItems[0]?.label).toBe('Tổng quan');
    expect(menuItems.some((item) => item.id === 'login')).toBe(false);

    // Switch to English
    languageService.setLanguage('en');
    const reqEn = httpTesting.expectOne('/i18n/en.json');
    reqEn.flush(mockTranslationsEn);
    await fixture.whenStable();

    // English state
    expect(compiled.querySelector('header')?.textContent).toContain('Theme:');
    expect(compiled.querySelector('header')?.textContent).not.toContain('Language:');
    expect(document.documentElement.lang).toBe('en');

    const menuItemsEn = getSidebar(fixture).menuItems();
    expect(menuItemsEn[0]?.label).toBe('Overview');
    expect(menuItemsEn.some((item) => item.id === 'login')).toBe(false);

    // Switch back to Vietnamese
    languageService.setLanguage('vi');
    await fixture.whenStable();

    expect(compiled.querySelector('header')?.textContent).toContain('Giao diện:');
    expect(document.documentElement.lang).toBe('vi');
  });

  it('should toggle dark mode class on html and update theme state when theme toggle switch is toggled in DOM', async () => {
    const fixture = TestBed.createComponent(AppLayout);
    fixture.detectChanges();
    await fixture.whenStable();

    const themeService = TestBed.inject(ThemeService);
    const compiled: HTMLElement = fixture.nativeElement;

    const themeToggle: HTMLInputElement | null =
      compiled.querySelector<HTMLInputElement>('#topbar-theme-toggle');

    expect(themeToggle).toBeTruthy();

    // Currently light mode (isDark = false)
    expect(themeService.isDark()).toBe(false);
    expect(document.documentElement.classList.contains('app-dark')).toBe(false);

    // Toggle switch in DOM
    themeToggle?.click();
    fixture.detectChanges();

    expect(document.documentElement.classList.contains('app-dark')).toBe(true);
    expect(themeService.isDark()).toBe(true);

    // Toggle back
    themeToggle?.click();
    fixture.detectChanges();

    expect(document.documentElement.classList.contains('app-dark')).toBe(false);
    expect(themeService.isDark()).toBe(false);
  });

  it('should render router-outlet in DOM before translations flush', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppLayout],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: authServiceMock },
        { provide: UnreadNotificationsService, useValue: { count: signal(0) } },
        providePrimeNG(),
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
    });

    const http = TestBed.inject(HttpTestingController);
    httpTesting = http;
    TestBed.inject(ThemeService).init();
    TestBed.inject(LanguageService).init();

    // Create AppLayout and detectChanges BEFORE flushing vi.json
    const fixture = TestBed.createComponent(AppLayout);
    fixture.detectChanges();

    const toast = fixture.nativeElement.querySelector('p-toast');
    const outlet = fixture.nativeElement.querySelector('router-outlet');
    expect(toast).toBeNull();
    expect(outlet).toBeTruthy();

    const req = http.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
  });

  it('should not emit missing translation warnings on initial load while translations are pending', async () => {
    TestBed.resetTestingModule();
    localStorage.clear();
    const warnSpy = vi.spyOn(console, 'warn');

    await TestBed.configureTestingModule({
      imports: [AppLayout],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: authServiceMock },
        { provide: UnreadNotificationsService, useValue: { count: signal(0) } },
        providePrimeNG(),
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

    const http = TestBed.inject(HttpTestingController);
    httpTesting = http;
    TestBed.inject(ThemeService).init();
    TestBed.inject(LanguageService).init();

    const fixture = TestBed.createComponent(AppLayout);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('p-toast')).toBeNull();
    expect(fixture.nativeElement.querySelector('router-outlet')).toBeTruthy();

    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();
    const menuItemsInitial = getSidebar(fixture).menuItems();
    expect(menuItemsInitial[0]?.label).toBe('Overview');

    const req = http.expectOne('/i18n/vi.json');
    req.flush(mockTranslations);
    await fixture.whenStable();

    const menuItemsLoaded = getSidebar(fixture).menuItems();
    expect(menuItemsLoaded[0]?.label).toBe('Tổng quan');

    const missingTranslationCalls = warnSpy.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === 'string' && arg.includes('Missing translation')),
    );
    expect(missingTranslationCalls).toHaveLength(0);
    warnSpy.mockRestore();
  });

  describe('D2 & D3 — PassThrough aria-current, Design Tokens borderless, and Mobile focus', () => {
    it('should configure authoritative borderless Design Tokens on panelMenuDt', () => {
      const fixture = TestBed.createComponent(AppLayout);
      const dt = getSidebar(fixture).panelMenuDt();

      expect(dt.panel.borderWidth).toBe('0');
      expect(dt.panel.borderColor).toBe('transparent');
      expect(dt.panel.borderRadius).toBe('0.375rem');
      expect(dt.panel.padding).toBe('0');
    });

    it('should configure visible focus indicators on root header and submenu item link via PT', () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.detectChanges();
      const pt = getSidebar(fixture).panelMenuPt();

      expect(pt.header.class).toContain('focus-visible:ring-2');
      expect(pt.header.class).toContain('focus-visible:ring-primary');

      const itemLinkPt = pt.itemLink({
        context: { item: { id: 'login', routerLink: '/auth/login' } },
      });
      expect(itemLinkPt.class).toContain('focus-visible:ring-2');
      expect(itemLinkPt.class).toContain('focus-visible:ring-primary');
    });

    it('should set aria-current="page" on matching link and null on non-matching link via PT callbacks', async () => {
      authServiceMock.sessionState.set('authenticated');
      const fixture = TestBed.createComponent(AppLayout);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/overview');
      fixture.detectChanges();
      await fixture.whenStable();

      const pt = getSidebar(fixture).panelMenuPt();

      // At route '/overview', home item is active
      const homeLinkResult = pt.headerLink({
        context: { item: { id: 'overview', routerLink: '/overview' } },
      });
      expect(homeLinkResult['aria-current']).toBe('page');

      const loginLinkResult = pt.headerLink({
        context: { item: { id: 'login', routerLink: '/auth/login' } },
      });
      expect(loginLinkResult['aria-current']).toBeNull();

      // Group without routerLink must return null (never 'page')
      const groupLinkResult = pt.headerLink({
        context: { item: { id: 'groupWithoutRouter' } },
      });
      expect(groupLinkResult['aria-current']).toBeNull();

      // Undefined context must return null
      const undefinedResult = pt.headerLink(undefined);
      expect(undefinedResult['aria-current']).toBeNull();

      // Navigate to /auth/login
      await router.navigateByUrl('/auth/login');
      fixture.detectChanges();
      await fixture.whenStable();

      const ptAfterNav = getSidebar(fixture).panelMenuPt();
      expect(
        ptAfterNav.headerLink({ context: { item: { id: 'overview', routerLink: '/overview' } } })[
          'aria-current'
        ],
      ).toBeNull();
      expect(
        ptAfterNav.headerLink({ context: { item: { id: 'login', routerLink: '/auth/login' } } })[
          'aria-current'
        ],
      ).toBeNull();
    });

    it('should assert native DOM anchor adds aria-current="page" on active route and completely removes it after navigation', async () => {
      authServiceMock.sessionState.set('authenticated');
      const fixture = TestBed.createComponent(AppLayout);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/auth/login');
      fixture.detectChanges();
      await fixture.whenStable();

      await router.navigateByUrl('/overview');
      fixture.detectChanges();
      TestBed.flushEffects();
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      const homeAnchor = fixture.nativeElement.querySelector('a[href="/overview"]');
      expect(homeAnchor).toBeTruthy();
      expect(homeAnchor?.getAttribute('aria-current')).toBe('page');

      const loginAnchor = fixture.nativeElement.querySelector('a[href="/auth/login"]');
      expect(loginAnchor).toBeNull();

      // Navigate to /auth/login
      await router.navigateByUrl('/auth/login');
      fixture.detectChanges();
      TestBed.flushEffects();
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      const homeAnchorAfter = fixture.nativeElement.querySelector('a[href="/overview"]');
      const loginAnchorAfter = fixture.nativeElement.querySelector('a[href="/auth/login"]');

      // Home anchor must now completely remove aria-current (not aria-current="null")
      expect(homeAnchorAfter?.hasAttribute('aria-current')).toBe(false);
      expect(loginAnchorAfter).toBeNull();
    });

    it('should configure submenuIcon PT with distinct colors for current, ancestor, and idle', () => {
      const pt = createPanelMenuPt('services.subA', new Set(['services']));

      const currentIcon = pt.submenuIcon({
        context: { item: { id: 'services.subA', routerLink: '/services/sub-a' } },
      });
      expect(currentIcon.class).toContain('text-primary-contrast');

      const ancestorIcon = pt.submenuIcon({
        context: { item: { id: 'services' } },
      });
      expect(ancestorIcon.class).toContain('text-primary');

      const idleIcon = pt.submenuIcon({
        context: { item: { id: 'other' } },
      });
      expect(idleIcon.class).toContain('text-surface-500');
    });

    it('should configure localized close button label and props on mobile drawer', () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.detectChanges();

      const sidebar = getSidebar(fixture);
      const label = sidebar.drawerCloseAriaLabel();
      expect(label).toBe('Đóng menu điều hướng');

      const closeProps = sidebar.drawerCloseButtonProps();
      expect(closeProps.ariaLabel).toBe('Đóng menu điều hướng');
      expect(closeProps.severity).toBe('secondary');
      expect(closeProps.rounded).toBe(true);
    });

    it('should configure localized close button label on native Drawer close button in DOM', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const closeHost =
        fixture.nativeElement.querySelector('.p-drawer-close-button') ||
        document.body.querySelector('.p-drawer-close-button');
      expect(closeHost).toBeTruthy();

      const nativeCloseBtn = closeHost?.querySelector('button') || closeHost;
      expect(nativeCloseBtn?.getAttribute('aria-label')).toBe('Đóng menu điều hướng');
    });

    it('focuses the mobile drawer shell on open', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const toggle = getNativeToggleButton(fixture);
      if (!toggle) throw new Error('Expected mobile toggle button');
      toggle.focus();
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const shell = document.getElementById('app-mobile-drawer');
      expect(shell?.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(shell);
    });

    it('should observe DOM removal of overlay and return focus to native toggle button via MutationObserver', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const nativeBtn = getNativeToggleButton(fixture);
      expect(nativeBtn).toBeTruthy();
      if (!nativeBtn) {
        throw new Error('Expected native button to be mounted');
      }
      const focusSpy = vi.spyOn(nativeBtn, 'focus');

      const sidebar = getSidebar(fixture);
      const drawerHostEl = sidebar.drawerHost?.nativeElement;
      expect(drawerHostEl).toBeTruthy();
      const mockOverlay = document.createElement('div');
      mockOverlay.setAttribute('role', 'complementary');
      drawerHostEl?.appendChild(mockOverlay);

      sidebar.requestCloseDrawer();
      fixture.detectChanges();
      expect(focusSpy).not.toHaveBeenCalled();

      // Remove overlay to trigger MutationObserver callback
      mockOverlay.remove();

      // Wait for MutationObserver callback
      await new Promise<void>((resolve) => setTimeout(resolve, 20));

      expect(focusSpy).toHaveBeenCalledTimes(1);
    });

    it('should disconnect pending focusReturnObserver when component is destroyed', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      const drawerHostEl = sidebar.drawerHost?.nativeElement;
      const mockOverlay = document.createElement('div');
      mockOverlay.setAttribute('role', 'complementary');
      drawerHostEl?.appendChild(mockOverlay);

      sidebar.requestCloseDrawer();
      fixture.detectChanges();
      expect(sidebar.closeCompletionObserver).toBeDefined();

      fixture.destroy();
      expect(sidebar.closeCompletionObserver).toBeUndefined();
    });

    it('should coordinate reopen during close without stealing focus to toggle button', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      const drawerHostEl = sidebar.drawerHost?.nativeElement;
      const mockOverlay = document.createElement('div');
      mockOverlay.setAttribute('role', 'complementary');
      drawerHostEl?.appendChild(mockOverlay);

      sidebar.requestCloseDrawer();
      fixture.detectChanges();
      expect(sidebar.closeCompletionObserver).toBeDefined();

      // Reopen drawer via toggle button
      const toggleBtn = getNativeToggleButton(fixture);
      toggleBtn?.click();
      fixture.detectChanges();

      // Observer remains active waiting for closing overlay to finish leaving
      expect(sidebar.closeCompletionObserver).toBeDefined();
      expect(sidebar.isReopenPending).toBe(true);

      // Closing overlay finishes unmounting
      mockOverlay.remove();
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      fixture.detectChanges();

      expect(sidebar.closeCompletionObserver).toBeUndefined();
      expect(sidebar.effectiveDrawerVisible()).toBe(true);

      // Focus must NOT have been stolen to toggle button on reopen
      // (AppLayout's onMobileDrawerClosed was not called)
      expect(document.activeElement).not.toBe(toggleBtn);
    });

    it('should not invoke focus if native button is disconnected from DOM while observer is pending', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const nativeBtn = getNativeToggleButton(fixture);
      expect(nativeBtn).toBeTruthy();
      if (!nativeBtn) {
        throw new Error('Expected native button to be mounted');
      }
      const focusSpy = vi.spyOn(nativeBtn, 'focus');

      const sidebar = getSidebar(fixture);
      const drawerHostEl = sidebar.drawerHost?.nativeElement;
      expect(drawerHostEl).toBeTruthy();
      const mockOverlay = document.createElement('div');
      mockOverlay.setAttribute('role', 'complementary');
      drawerHostEl?.appendChild(mockOverlay);

      sidebar.requestCloseDrawer();
      fixture.detectChanges();
      expect(sidebar.closeCompletionObserver).toBeDefined();

      // Detach the button from DOM while observer is already pending
      nativeBtn.remove();
      expect(nativeBtn.isConnected).toBe(false);

      // Remove overlay to trigger MutationObserver callback
      mockOverlay.remove();
      await new Promise<void>((resolve) => setTimeout(resolve, 20));

      expect(focusSpy).not.toHaveBeenCalled();
      expect(sidebar.closeCompletionObserver).toBeUndefined();
    });

    it('should close mobile drawer when route navigation occurs', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      const router = TestBed.inject(Router);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();

      await router.navigateByUrl('/auth/login');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
    });

    it('should close mobile drawer when clicking the active route anchor in drawer (same-route navigation)', async () => {
      authServiceMock.sessionState.set('authenticated');
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const compiled: HTMLElement = fixture.nativeElement;
      const mobileNav: HTMLElement | null = compiled.querySelector('nav[data-layout-nav="mobile"]');
      expect(mobileNav).toBeTruthy();
      const activeAnchor = mobileNav?.querySelector<HTMLAnchorElement>(
        'a[data-route-id="overview"]',
      );
      expect(activeAnchor).toBeTruthy();

      activeAnchor?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
    });

    it('should close mobile drawer when pressing Escape on document', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
    });

    it('should close mobile drawer when clicking backdrop mask', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      const drawerCmp = sidebar.drawerComponent;
      if (drawerCmp) {
        drawerCmp.enableModality();
      }

      const maskEl = document.querySelector<HTMLElement>('.p-drawer-mask');
      expect(maskEl).toBeTruthy();
      maskEl?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
    });

    it('should cleanly cancel pending focus return observer when navigating out of shell', async () => {
      const fixture = TestBed.createComponent(AppLayout);
      const router = TestBed.inject(Router);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      const drawerHostEl = sidebar.drawerHost?.nativeElement;
      const mockOverlay = document.createElement('div');
      mockOverlay.setAttribute('role', 'complementary');
      drawerHostEl?.appendChild(mockOverlay);

      sidebar.requestCloseDrawer();
      fixture.detectChanges();
      expect(sidebar.closeCompletionObserver).toBeDefined();

      await router.navigateByUrl('/auth/login');
      fixture.destroy();

      expect(sidebar.closeCompletionObserver).toBeUndefined();
    });

    it('should not emit close completion or steal focus when clicking desktop menu item in initial closed state', () => {
      authServiceMock.sessionState.set('authenticated');
      const fixture = TestBed.createComponent(AppLayout);
      fixture.detectChanges();

      const homeAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="overview"]',
      );
      expect(homeAnchor).toBeTruthy();
      homeAnchor?.click();
      fixture.detectChanges();

      expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
    });

    it('should strictly scope aria-current to layout nav and preserve aria-current attributes on page links in main', async () => {
      authServiceMock.sessionState.set('authenticated');
      const fixture = TestBed.createComponent(AppLayout);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/overview');
      fixture.detectChanges();
      await fixture.whenStable();

      const mainEl = fixture.nativeElement.querySelector('main');
      expect(mainEl).toBeTruthy();

      const pageLocationLink = document.createElement('a');
      pageLocationLink.setAttribute('href', '/breadcrumb-location');
      pageLocationLink.setAttribute('aria-current', 'location');
      pageLocationLink.textContent = 'Current Location';
      mainEl.appendChild(pageLocationLink);

      const pageHomeLink = document.createElement('a');
      pageHomeLink.setAttribute('href', '/overview');
      pageHomeLink.textContent = 'Page Home Link';
      mainEl.appendChild(pageHomeLink);

      const pageOtherLink = document.createElement('a');
      pageOtherLink.setAttribute('href', '/other-page');
      pageOtherLink.setAttribute('aria-current', 'step');
      pageOtherLink.textContent = 'Step 2';
      mainEl.appendChild(pageOtherLink);

      // Trigger syncAriaCurrent directly on Sidebar
      const sidebar = getSidebar(fixture);
      sidebar.syncAriaCurrent();

      // Verify page links inside main were NOT modified or stripped
      expect(pageLocationLink.getAttribute('aria-current')).toBe('location');
      expect(pageHomeLink.hasAttribute('aria-current')).toBe(false);
      expect(pageOtherLink.getAttribute('aria-current')).toBe('step');

      // Mutate attribute on page link to verify MutationObserver does not touch it
      pageLocationLink.setAttribute('data-test', 'updated');
      await new Promise<void>((resolve) => setTimeout(resolve, 20));

      expect(pageLocationLink.getAttribute('aria-current')).toBe('location');
      expect(pageHomeLink.hasAttribute('aria-current')).toBe(false);

      // Layout nav menus must strictly have one aria-current="page" matching the active route
      const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
      const desktopCurrentAnchors = desktopNav.querySelectorAll('a[aria-current="page"]');
      expect(desktopCurrentAnchors).toHaveLength(1);
      expect(desktopCurrentAnchors[0].getAttribute('data-route-id')).toBe('overview');

      // Open mobile drawer to verify mobile navigation menu
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      const mobileNav =
        fixture.nativeElement.querySelector('nav[data-layout-nav="mobile"]') ||
        document.querySelector('nav[data-layout-nav="mobile"]');
      expect(mobileNav).toBeTruthy();
      if (mobileNav) {
        const mobileCurrentAnchors = mobileNav.querySelectorAll('a[aria-current="page"]');
        expect(mobileCurrentAnchors).toHaveLength(1);
        expect(mobileCurrentAnchors[0].getAttribute('data-route-id')).toBe('overview');
      }
    });

    it('should close mobile drawer and schedule focus return on onDrawerHide', () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['isMobileDrawerOpen'].set(true);
      fixture.detectChanges();

      const sidebar = getSidebar(fixture);
      sidebar.onDrawerHide();
      fixture.detectChanges();
      expect(fixture.componentInstance['isMobileDrawerOpen']()).toBe(false);
    });

    it('should handle real Router navigation with query, fragment, and matrix params correctly and reject near-prefix paths', async () => {
      authServiceMock.sessionState.set('authenticated');
      const fixture = TestBed.createComponent(AppLayout);
      const router = TestBed.inject(Router);
      await fixture.whenStable();

      // Navigate to /overview with matrix param (;param=value), query (?tab=active&page=2), and fragment (#section)
      await router.navigateByUrl('/overview;param=value?tab=active&page=2#section');
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      const sidebar = getSidebar(fixture);

      // The visible Home link remains active despite matrix, query, and fragment state.
      expect(sidebar.isRouteActive('/overview')).toBe(true);
      expect(sidebar.isRouteActive('/auth/login')).toBe(false);

      const items = sidebar.menuItems();
      const currentItems = items.filter((i) => i.isCurrentRoute);
      expect(currentItems).toHaveLength(1);
      expect(currentItems[0].routerLink).toBe('/overview');

      const homeAnchor = fixture.nativeElement.querySelector('a[href="/overview"]');
      const loginAnchor = fixture.nativeElement.querySelector('a[href="/auth/login"]');
      expect(loginAnchor).toBeNull();
      expect(homeAnchor?.getAttribute('aria-current')).toBe('page');

      // Navigate to /overview with query and fragment
      await router.navigateByUrl('/overview?ref=banner#intro');
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(sidebar.isRouteActive('/overview')).toBe(true);
      expect(sidebar.isRouteActive('/auth/login')).toBe(false);

      const homeAnchorAfter = fixture.nativeElement.querySelector('a[href="/overview"]');
      const loginAnchorAfter = fixture.nativeElement.querySelector('a[href="/auth/login"]');
      expect(homeAnchorAfter?.getAttribute('aria-current')).toBe('page');
      expect(loginAnchorAfter).toBeNull();

      // Navigate to near-prefix path /overview-extra (which does not exist in registry)
      await router.navigateByUrl('/overview-extra');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(sidebar.isRouteActive('/auth/login')).toBe(false);
      expect(sidebar.isRouteActive('/overview')).toBe(false);

      const itemsAfterPrefix = sidebar.menuItems();
      expect(itemsAfterPrefix.filter((i) => i.isCurrentRoute)).toHaveLength(0);
    });

    it('should render multi-level nested menu with AppLayout, toggle expansion via events, handle keyboard navigation, and preserve manual collapse across i18n change', async () => {
      const testNestedRegistry: RouterChildModel = {
        home: {
          path: '',
          router: '/',
          title: 'nav.home',
          icon: 'pi pi-home',
          displayInNav: true,
          protected: false,
        },
        services: {
          title: 'nav.services',
          icon: 'pi pi-cog',
          displayInNav: true,
          protected: false,
          child: {
            mgmt: {
              title: 'nav.mgmt',
              icon: 'pi pi-folder',
              displayInNav: true,
              protected: false,
              child: {
                users: {
                  path: 'users',
                  router: '/services/mgmt/users',
                  title: 'nav.users',
                  icon: 'pi pi-users',
                  displayInNav: true,
                  protected: false,
                },
              },
            },
          },
        },
      };

      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [AppLayout],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideRouter([
            { path: '', title: 'nav.home', component: StubPageComponent },
            {
              path: 'services',
              children: [
                {
                  path: 'mgmt',
                  children: [{ path: 'users', title: 'nav.users', component: StubPageComponent }],
                },
              ],
            },
            { path: 'auth/login', component: StubPageComponent },
            { path: '**', component: StubPageComponent },
          ]),
          { provide: AuthService, useValue: authServiceMock },
          { provide: UnreadNotificationsService, useValue: { count: signal(0) } },
          { provide: APP_ROUTES_REGISTRY, useValue: testNestedRegistry },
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

      const initReqs = httpTesting.match('/i18n/vi.json');
      for (const r of initReqs) {
        r.flush(mockTranslations);
      }

      const fixture = TestBed.createComponent(AppLayout);
      const router = TestBed.inject(Router);
      const languageService = TestBed.inject(LanguageService);
      fixture.detectChanges();
      await fixture.whenStable();

      const compiled: HTMLElement = fixture.nativeElement;
      const desktopNav: HTMLElement | null = compiled.querySelector(
        'nav[data-layout-nav="desktop"]',
      );
      expect(desktopNav).toBeTruthy();
      if (!desktopNav) {
        throw new Error('Expected desktopNav to be found');
      }

      // Parent header in DOM
      const parentHeaders = desktopNav.querySelectorAll<HTMLElement>('.p-panelmenu-header');
      let servicesHeader: HTMLElement | null = null;
      for (const h of parentHeaders) {
        if (h.querySelector('.p-panelmenu-submenu-icon[data-p-icon^="chevron"]')) {
          servicesHeader = h;
          break;
        }
      }
      expect(servicesHeader).toBeTruthy();
      if (!servicesHeader) {
        throw new Error('Expected services header to be found');
      }

      // Initially collapsed: parent header has aria-expanded="false"
      expect(servicesHeader.getAttribute('aria-expanded')).toBe('false');

      // Click parent header via DOM event to expand
      servicesHeader.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.expandedItemIds().has('services')).toBe(true);
      const expandedHeader = desktopNav.querySelector<HTMLElement>(
        '.p-panelmenu-header[aria-expanded="true"]',
      );
      expect(expandedHeader).toBeTruthy();

      // Subgroup "mgmt" is now rendered inside the expanded panel
      const subItems = desktopNav.querySelectorAll<HTMLElement>('li.p-panelmenu-item');
      let mgmtItem: HTMLElement | null = null;
      for (const item of subItems) {
        if (item.querySelector('.p-panelmenu-submenu-icon[data-p-icon^="chevron"]')) {
          mgmtItem = item;
          break;
        }
      }
      expect(mgmtItem).toBeTruthy();

      // Toggle collapse via keyboard Enter on parent header
      expandedHeader?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();

      expect(sidebar.expandedItemIds().has('services')).toBe(false);

      // Re-expand services via click
      const collapsedServicesHeader =
        desktopNav.querySelectorAll<HTMLElement>('.p-panelmenu-header')[1];
      expect(collapsedServicesHeader).toBeTruthy();
      collapsedServicesHeader?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(sidebar.expandedItemIds().has('services')).toBe(true);

      // Subgroup "mgmt": test ArrowRight and ArrowLeft keyboard events on native keyboard owner
      const updatedSubItems = desktopNav.querySelectorAll<HTMLElement>('li.p-panelmenu-item');
      let currentMgmtItem: HTMLElement | null = null;
      for (const item of updatedSubItems) {
        if (item.querySelector('.p-panelmenu-submenu-icon[data-p-icon^="chevron"]')) {
          currentMgmtItem = item;
          break;
        }
      }
      expect(currentMgmtItem).toBeTruthy();
      if (!currentMgmtItem) {
        throw new Error('Expected currentMgmtItem to be found');
      }

      const mgmtAnchor = currentMgmtItem.querySelector<HTMLAnchorElement>('a');
      expect(mgmtAnchor).toBeTruthy();
      mgmtAnchor?.dispatchEvent(
        new FocusEvent('focusin', { bubbles: true, relatedTarget: collapsedServicesHeader }),
      );
      mgmtAnchor?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();

      // ArrowRight expands the DOM: aria-expanded is "true"
      expect(currentMgmtItem.getAttribute('aria-expanded')).toBe('true');

      // 1. Keyboard-only open -> actual language change -> still open (proves syncExpandedStateFromDom)
      languageService.setLanguage('en');
      const enReqs1 = httpTesting.match('/i18n/en.json');
      for (const r of enReqs1) {
        r.flush(mockTranslationsEn);
      }
      fixture.detectChanges();
      await fixture.whenStable();

      // syncExpandedStateFromDom populated expandedItemIds and kept DOM aria-expanded="true"
      expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(true);
      const mgmtAfterEnKeyOpen = desktopNav
        .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
        ?.closest('li');
      expect(mgmtAfterEnKeyOpen?.getAttribute('aria-expanded')).toBe('true');

      // Keyboard ArrowLeft collapses the subgroup
      const enMgmtAnchor1 = mgmtAfterEnKeyOpen?.querySelector<HTMLAnchorElement>('a');
      enMgmtAnchor1?.dispatchEvent(
        new FocusEvent('focusin', { bubbles: true, relatedTarget: collapsedServicesHeader }),
      );
      enMgmtAnchor1?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft', bubbles: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();

      // ArrowLeft collapses the DOM: aria-expanded is "false" and expandedItemIds removes services.mgmt
      const mgmtCollapsedLeft = desktopNav
        .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
        ?.closest('li');
      expect(mgmtCollapsedLeft?.getAttribute('aria-expanded')).toBe('false');
      expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(false);

      // 2. Re-expand with ArrowRight (keyboard-only) before pointer collapse
      const enMgmtAnchor2 = mgmtCollapsedLeft?.querySelector<HTMLAnchorElement>('a');
      enMgmtAnchor2?.dispatchEvent(
        new FocusEvent('focusin', { bubbles: true, relatedTarget: collapsedServicesHeader }),
      );
      enMgmtAnchor2?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();

      const mgmtReopenedKey = desktopNav
        .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
        ?.closest('li');
      expect(mgmtReopenedKey?.getAttribute('aria-expanded')).toBe('true');
      // Subgroup was expanded by ArrowRight: DOM is true but expandedItemIds does NOT contain it yet
      expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(false);

      // 3. Pointer click collapses the keyboard-expanded subgroup (R1 regression test)
      // Native click immediately without language switch in between
      const enMgmtAnchor3 = mgmtReopenedKey?.querySelector<HTMLAnchorElement>('a');
      enMgmtAnchor3?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const mgmtCollapsedPointer = desktopNav
        .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
        ?.closest('li');
      expect(mgmtCollapsedPointer?.getAttribute('aria-expanded')).toBe('false');
      expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(false);

      // 4. Language change (en -> vi): verify collapsed state is preserved across language switch
      languageService.setLanguage('vi');
      const viReqs1 = httpTesting.match('/i18n/vi.json');
      for (const r of viReqs1) {
        r.flush(mockTranslations);
      }
      fixture.detectChanges();
      await fixture.whenStable();

      // Remains collapsed across language change
      expect(sidebar.expandedItemIds().has('services')).toBe(true);
      expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(false);

      const mgmtAfterViCollapsed = desktopNav
        .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
        ?.closest('li');
      expect(mgmtAfterViCollapsed?.getAttribute('aria-expanded')).toBe('false');

      // 5. Route change to leaf route /services/mgmt/users: auto-open ancestors via production updateRouteState
      await router.navigateByUrl('/services/mgmt/users');
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise<void>((resolve) => setTimeout(resolve, 20));

      // Ancestors 'services' and 'services.mgmt' are both automatically added to expandedItemIds
      expect(sidebar.expandedItemIds().has('services')).toBe(true);
      expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(true);

      // Active child anchor has aria-current="page" and parent li has current-route class
      const leafAnchor = desktopNav.querySelector<HTMLAnchorElement>(
        'a[data-route-id="services.mgmt.users"]',
      );
      expect(leafAnchor).toBeTruthy();
      expect(leafAnchor?.getAttribute('aria-current')).toBe('page');
      expect(leafAnchor?.closest('li')?.className).toContain('current-route');

      // 6. Manually collapse active ancestor 'services'
      const activeServicesHeader = desktopNav
        .querySelector<HTMLElement>('a[data-route-id="services"]')
        ?.closest<HTMLElement>('.p-panelmenu-header');
      expect(activeServicesHeader).toBeTruthy();
      activeServicesHeader?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(sidebar.expandedItemIds().has('services')).toBe(false);
      const headerAfterCollapse = desktopNav
        .querySelector<HTMLElement>('a[data-route-id="services"]')
        ?.closest<HTMLElement>('.p-panelmenu-header');
      expect(headerAfterCollapse?.getAttribute('aria-expanded')).toBe('false');

      // 7. Switch language from 'vi' to 'en' (actual language transition!)
      // Verify manual collapse of active ancestor is preserved and NOT re-opened
      languageService.setLanguage('en');
      const enReqs2 = httpTesting.match('/i18n/en.json');
      for (const r of enReqs2) {
        r.flush(mockTranslationsEn);
      }
      fixture.detectChanges();
      await fixture.whenStable();

      expect(sidebar.expandedItemIds().has('services')).toBe(false);
      const servicesHeaderAfterEn = desktopNav
        .querySelector<HTMLElement>('a[data-route-id="services"]')
        ?.closest<HTMLElement>('.p-panelmenu-header');
      expect(servicesHeaderAfterEn?.getAttribute('aria-expanded')).toBe('false');

      // 8. Mobile drawer parity: open drawer on mobile viewport and verify full keyboard/pointer/i18n parity
      fixture.componentInstance['isMobileViewport'].set(true);
      fixture.componentInstance['onToggleSidebar']();
      fixture.detectChanges();
      await fixture.whenStable();

      const mobileNav: HTMLElement | null = compiled.querySelector('nav[data-layout-nav="mobile"]');
      expect(mobileNav).toBeTruthy();
      if (mobileNav) {
        // Expand root services in mobile drawer
        const mobileServicesHeader = mobileNav
          .querySelector<HTMLElement>('a[data-route-id="services"]')
          ?.closest<HTMLElement>('.p-panelmenu-header');
        expect(mobileServicesHeader).toBeTruthy();
        mobileServicesHeader?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(sidebar.expandedItemIds().has('services')).toBe(true);

        const mobileMgmtAnchor = mobileNav.querySelector<HTMLAnchorElement>(
          'a[data-route-id="services.mgmt"]',
        );
        expect(mobileMgmtAnchor).toBeTruthy();

        // Establish collapsed precondition on mobile via public interaction:
        // Subgroup services.mgmt was active/expanded from previous navigation, click to collapse it first
        mobileMgmtAnchor?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        // Explicitly assert false BEFORE ArrowRight keydown (proven collapsed precondition!)
        const mobileMgmtCollapsedPre = mobileNav
          .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
          ?.closest('li');
        expect(mobileMgmtCollapsedPre?.getAttribute('aria-expanded')).toBe('false');
        expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(false);

        // Subgroup "mgmt" in mobile drawer: keyboard ArrowRight expansion from proven collapsed state
        const mobileMgmtAnchorPre = mobileMgmtCollapsedPre?.querySelector<HTMLAnchorElement>('a');
        mobileMgmtAnchorPre?.dispatchEvent(
          new FocusEvent('focusin', { bubbles: true, relatedTarget: mobileServicesHeader }),
        );
        mobileMgmtAnchorPre?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        // Explicitly assert true AFTER ArrowRight keydown (proven state transition from false to true!)
        const mobileMgmtItemExpanded = mobileNav
          .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
          ?.closest('li');
        expect(mobileMgmtItemExpanded?.getAttribute('aria-expanded')).toBe('true');

        // Pointer click collapse on mobile drawer
        const mobileMgmtAnchorExpanded =
          mobileMgmtItemExpanded?.querySelector<HTMLAnchorElement>('a');
        mobileMgmtAnchorExpanded?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        const mobileMgmtCollapsedPost = mobileNav
          .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
          ?.closest('li');
        expect(mobileMgmtCollapsedPost?.getAttribute('aria-expanded')).toBe('false');
        expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(false);

        // Language change: switch language from 'en' to 'vi' (actual language transition!) while collapsed in mobile drawer
        languageService.setLanguage('vi');
        const mobileViReqs = httpTesting.match('/i18n/vi.json');
        for (const r of mobileViReqs) {
          r.flush(mockTranslations);
        }
        fixture.detectChanges();
        await fixture.whenStable();

        expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(false);
        const mobileMgmtAfterVi = mobileNav
          .querySelector<HTMLAnchorElement>('a[data-route-id="services.mgmt"]')
          ?.closest('li');
        expect(mobileMgmtAfterVi?.getAttribute('aria-expanded')).toBe('false');

        // Leaf route renders correctly
        const mobileLeafAnchor = mobileNav.querySelector('a[data-route-id="services.mgmt.users"]');
        expect(mobileLeafAnchor).toBeTruthy();
      }
    });

    it('should configure responsive single-row topbar layout without wrapping', () => {
      const fixture = TestBed.createComponent(AppLayout);
      fixture.detectChanges();

      const header = fixture.nativeElement.querySelector('.layout-header');
      expect(header).toBeTruthy();
      expect(header?.className).toContain('flex');
      expect(header?.className).toContain('items-center');
      expect(header?.className).toContain('justify-between');
      expect(header?.className).not.toContain('flex-wrap');

      const leftContainer = fixture.nativeElement.querySelector('.layout-header > div:first-child');
      expect(leftContainer).toBeTruthy();
      expect(leftContainer?.className).toContain('flex');
      expect(leftContainer?.className).toContain('items-center');
      expect(leftContainer?.className).toContain('min-w-0');
      expect(leftContainer?.className).toContain('flex-1');
      expect(leftContainer?.className).not.toContain('w-full');

      const controlsContainer = fixture.nativeElement.querySelector(
        '.layout-header > div:last-child',
      );
      expect(controlsContainer).toBeTruthy();
      expect(controlsContainer?.className).toContain('flex');
      expect(controlsContainer?.className).toContain('items-center');
      expect(controlsContainer?.className).toContain('shrink-0');
      expect(controlsContainer?.className).not.toContain('w-full');

      const brandEl = fixture.nativeElement.querySelector('.layout-header span.text-primary');
      expect(brandEl?.className).toContain('whitespace-nowrap');
      expect(brandEl?.className).toContain('shrink-0');

      const titleEl = fixture.nativeElement.querySelector('.layout-header h1');
      if (titleEl) {
        expect(titleEl.className).toContain('flex-1');
        expect(titleEl.className).toContain('min-w-0');
        expect(titleEl.className).toContain('truncate');
      }
    });
  });
});
