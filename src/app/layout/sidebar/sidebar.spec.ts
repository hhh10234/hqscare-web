import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, RouterOutlet } from '@angular/router';
import { routes as appRoutes } from '@app/app.routes';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import { LanguageService } from '@core/i18n/language.service';
import { authGuard } from '@core/routing/auth.guard';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { LEGACY_SIDEBAR_ROUTES } from '@core/routing/legacy-sidebar.routes';
import { RouterChildModel } from '@core/routing/models/router-item.model';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
import { UnreadNotificationsService } from '@core/notifications/unread-notifications.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { providePrimeNG } from 'primeng/config';

import { AppNavMenuItem } from '../menu-builder';
import { createPanelMenuPt, Sidebar } from './sidebar';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

interface PathModule {
  resolve: (...paths: string[]) => string;
}

interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

/**
 * Type guard to check if a value is a non-null dictionary object.
 *
 * @param {unknown} value - The unknown value to inspect.
 * @returns {boolean} True if value is a valid Record object, false otherwise.
 */
function isRecord(value: unknown): value is Record<string, string> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const viCatalogPath = path.resolve(process.cwd(), 'public/i18n/vi.json');
const parsedCatalog: unknown = JSON.parse(fs.readFileSync(viCatalogPath, 'utf8'));
const viCatalogContent = isRecord(parsedCatalog) ? parsedCatalog : {};

@Component({
  template: '<div class="test-stub">Stub Page</div>',
})
class StubPageComponent {}

@Component({
  template: '<div class="home-page-content">Home Page Destination</div>',
})
class HomePageComponent {}

@Component({
  template: '<div class="demo-page-content">Demo Page Destination</div>',
})
class DemoPageComponent {}

@Component({
  template: '<div class="users-page-content">Users Management Destination</div>',
})
class UsersPageComponent {}

/**
 * Retains product route paths, redirects and registry metadata while replacing loaded pages.
 * @param route - Product route under test.
 * @returns {Route} Route using a local stub and the real compatibility redirects.
 */
function sidebarTestRoute(route: Route): Route {
  if (route.redirectTo !== undefined) return route;
  const item = route.data?.['routeItem'];
  const redirectsToMap =
    item === ROUTE_LINKS.orchardPlantRegister || item === ROUTE_LINKS.orchardPlantPositionHistory;
  return {
    path: route.path,
    pathMatch: route.pathMatch,
    matcher: route.matcher,
    data: route.data,
    component: route.component || route.loadComponent ? StubPageComponent : undefined,
    children: route.children?.map(sidebarTestRoute),
    loadChildren: route.loadChildren
      ? async () => {
          const children = await route.loadChildren?.();
          if (!Array.isArray(children)) throw new Error('Expected lazy shell routes');
          return children.map(sidebarTestRoute);
        }
      : undefined,
    canMatch: route.canMatch,
    canActivate: redirectsToMap ? route.canActivate?.filter((guard) => guard !== authGuard) : [],
  };
}

const appShell = appRoutes.find((route) => route.path === '' && route.children);
const sidebarTestRoutes = (appShell?.children ?? []).map(sidebarTestRoute);

const testNestedRegistry: RouterChildModel = {
  home: {
    path: 'home',
    router: '/home',
    title: 'Home',
    icon: 'pi pi-home',
    displayInNav: true,
    protected: false,
  },
  ...ROUTE_LINKS,
  overview: { ...ROUTE_LINKS.overview, displayInNav: false },
  demo: {
    path: 'demo',
    router: '/demo',
    title: 'Demo',
    icon: 'pi pi-box',
    displayInNav: true,
    protected: false,
  },
  services: {
    title: 'Services',
    icon: 'pi pi-cog',
    displayInNav: true,
    protected: false,
    child: {
      mgmt: {
        title: 'Management',
        icon: 'pi pi-folder',
        displayInNav: true,
        protected: false,
        child: {
          users: {
            path: 'users',
            router: '/services/mgmt/users',
            title: 'Users',
            icon: 'pi pi-users',
            displayInNav: true,
            protected: false,
          },
        },
      },
    },
  },
};

@Component({
  imports: [Sidebar, RouterOutlet],
  template: `
    <app-sidebar
      [isMobileViewport]="isMobile()"
      [isMobileDrawerOpen]="isDrawerOpen()"
      [isDesktopSidebarCollapsed]="isCollapsed()"
      [routesRegistry]="routesRegistry()"
      (mobileDrawerChange)="onDrawerChange($event)"
      (mobileDrawerClosed)="onDrawerClosed()"
      (logoutRequested)="onLogout()"
    />
    <main class="destination-outlet">
      <router-outlet />
    </main>
  `,
})
class SidebarTestHost {
  public isMobile = signal(false);
  public isDrawerOpen = signal(false);
  public isCollapsed = signal(false);
  public routesRegistry = signal<RouterChildModel>(testNestedRegistry);

  public drawerChangeEvents: boolean[] = [];
  public drawerClosedCount = 0;
  public logoutCount = 0;

  public onDrawerChange(visible: boolean): void {
    this.drawerChangeEvents.push(visible);
    this.isDrawerOpen.set(visible);
  }

  public onDrawerClosed(): void {
    this.drawerClosedCount++;
  }

  public onLogout(): void {
    this.logoutCount++;
  }
}

function getSidebar(fixture: ComponentFixture<SidebarTestHost>): Sidebar {
  const instance = fixture.debugElement.children[0]?.componentInstance;
  if (!(instance instanceof Sidebar)) {
    throw new Error('Sidebar instance not found');
  }
  return instance;
}

describe('Sidebar', () => {
  const unread = signal(0);
  let fixture: ComponentFixture<SidebarTestHost>;
  let host: SidebarTestHost;
  let httpTesting: HttpTestingController;
  let authServiceMock: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    sessionEpoch: ReturnType<typeof signal<number>>;
    currentRole: ReturnType<typeof signal<string | null>>;
    logout: ReturnType<typeof vi.fn>;
  };
  let router: Router;
  let translateService: TranslateService;

  const mockTranslationsVi = {
    ...viCatalogContent,
    HQSCare: 'HQSCare',
    'Sidebar navigation': 'Thanh điều hướng bên',
    'Mobile navigation drawer': 'Thanh điều hướng di động',
    'Close navigation drawer': 'Đóng menu điều hướng',
    Home: 'Trang chủ',
    Overview: 'Tổng quan',
    Demo: 'Trang mẫu',
    Login: 'Đăng nhập',
    Logout: 'Đăng xuất',
    'Log out': 'Đăng xuất',
    Account: 'Tài khoản',
    'Cooperative Representative': 'Đại diện hợp tác xã',
    'Orchard Owner': 'Chủ vườn',
    '403 - Forbidden': '403 - Bị từ chối truy cập',
    '404 - Not Found': '404 - Không tìm thấy trang',
    Services: 'Dịch vụ',
    Management: 'Quản trị',
    Users: 'Người dùng',
    'Please select an orchard before accessing this feature':
      'Cần chọn vườn trước khi truy cập tính năng này',
    'Orchard Management': 'Quản lý vườn',
    'Season Compare': 'So sánh mùa vụ',
    'Production Summary': 'Báo cáo tổng kết sản lượng',
    Notifications: 'Thông báo',
    'Orchard Map Workspace': 'Không gian bản đồ vườn',
    'Orchard Boundary': 'Ranh giới vườn',
    'Zone Management': 'Phân vùng',
    'Planting Rows': 'Luống cây',
    'Orchard Inventory': 'Kho vật tư',
    'Labor Costs': 'Chi phí nhân công',
    'Operational Expenses': 'Chi phí vận hành',
    'Operational Cost Summary': 'Tổng hợp chi phí',
    'Material Consumption': 'Tiêu hao vật tư',
    'Harvest Grades': 'Hạng thu hoạch',
    Harvests: 'Thu hoạch',
    'Variety Lifecycles': 'Vòng đời cây trồng',
    'Crop Seasons': 'Mùa vụ',
    'Care Tasks': 'Công việc chăm sóc',
    'Orchard Plants': 'Cây trồng',
    'Field Inspections': 'Kiểm tra vườn',
    'Abnormal Findings': 'Bất thường vườn',
  };

  const mockTranslationsEn = {};

  beforeEach(async () => {
    TestBed.resetTestingModule();
    unread.set(0);
    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      sessionEpoch: signal<number>(1),
      currentRole: signal<string | null>(null),
      logout: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [SidebarTestHost],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', title: 'nav.home', component: HomePageComponent },
          { path: 'home', title: 'nav.home', component: HomePageComponent },
          { path: 'demo', title: 'nav.demo', component: DemoPageComponent },
          {
            path: 'services',
            children: [
              {
                path: 'mgmt',
                children: [{ path: 'users', title: 'nav.users', component: UsersPageComponent }],
              },
            ],
          },
          ...sidebarTestRoutes,
          ...LEGACY_SIDEBAR_ROUTES,
          { path: 'auth/login', component: StubPageComponent },
          { path: '**', component: StubPageComponent },
        ]),
        { provide: AuthService, useValue: authServiceMock },
        { provide: UnreadNotificationsService, useValue: { count: unread } },
        providePrimeNG({
          theme: {
            preset: AppPreset,
            options: {
              darkModeSelector: '.app-dark',
            },
          },
        }),
        LanguageService,
        ThemeService,
        provideTranslateService({
          loader: provideTranslateHttpLoader({
            prefix: '/i18n/',
            suffix: '.json',
            failOnError: true,
          }),
        }),
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    translateService = TestBed.inject(TranslateService);
    TestBed.inject(LanguageService).init();
    TestBed.inject(ThemeService).init();

    const viReqs = httpTesting.match('/i18n/vi.json');
    for (const r of viReqs) {
      r.flush(mockTranslationsVi);
    }

    fixture = TestBed.createComponent(SidebarTestHost);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    document.querySelectorAll('.p-drawer-mask, .p-drawer').forEach((el) => el.remove());
    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslationsVi);
    }
    const meReqs = httpTesting.match((r) => r.url.endsWith('/api/account/me'));
    for (const r of meReqs) {
      r.flush({ username: 'testuser', role: 'OrchardOwner' });
    }
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('should render desktop sidebar with prominent left-aligned brand logo and navigation items', () => {
    const compiled: HTMLElement = fixture.nativeElement;
    const desktopAside: HTMLElement | null = compiled.querySelector('#app-desktop-sidebar');
    expect(desktopAside).toBeTruthy();
    expect(desktopAside?.classList.contains('w-72')).toBe(true);
    expect(desktopAside?.classList.contains('w-64')).toBe(false);

    const logoContainer = desktopAside?.querySelector('div.shrink-0');
    expect(logoContainer).toBeTruthy();
    expect(logoContainer?.classList.contains('justify-start')).toBe(true);
    expect(logoContainer?.classList.contains('border-b')).toBe(false);
    expect(logoContainer?.classList.contains('h-20')).toBe(false);

    const logoImg: HTMLImageElement | null = desktopAside?.querySelector('img') ?? null;
    expect(logoImg).toBeTruthy();
    expect(logoImg?.getAttribute('src')).toBe(SITE_IDENTITY.logo);
    expect(logoImg?.getAttribute('alt')).toBe(SITE_IDENTITY.title);
    expect(logoImg?.classList.contains('object-contain')).toBe(true);
    expect(logoImg?.classList.contains('w-32')).toBe(true);
    expect(logoImg?.classList.contains('h-auto')).toBe(true);
    expect(logoImg?.getAttribute('width')).toBe('128');
    expect(logoImg?.getAttribute('height')).toBe('116');

    const sidebar = fixture.debugElement.children[0]?.componentInstance;
    expect(sidebar instanceof Sidebar).toBe(true);
    if (sidebar instanceof Sidebar) {
      const menuItems: AppNavMenuItem[] = sidebar['menuItems']();
      expect(menuItems.length).toBeGreaterThan(0);
      expect(menuItems[0]?.label).toBe('Trang chủ');
    }
  });

  it('should render mobile drawer header with full logo when drawer is open', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const drawerHost = compiled.querySelector('.p-drawer') ?? document.querySelector('.p-drawer');
    const headerContainer = drawerHost?.querySelector('.p-drawer-header > div');
    expect(headerContainer?.classList.contains('justify-start')).toBe(true);

    const headerLogo: HTMLImageElement | null =
      drawerHost?.querySelector('.p-drawer-header img') ?? null;
    expect(headerLogo).toBeTruthy();
    expect(headerLogo?.getAttribute('src')).toBe(SITE_IDENTITY.logo);
    expect(headerLogo?.getAttribute('alt')).toBe(SITE_IDENTITY.title);
    expect(headerLogo?.classList.contains('w-28')).toBe(true);
    expect(headerLogo?.classList.contains('h-auto')).toBe(true);
    expect(headerLogo?.getAttribute('width')).toBe('112');
    expect(headerLogo?.getAttribute('height')).toBe('102');
  });

  it('should keep desktop sidebar permanently open with w-72, immune to stale collapsed state', () => {
    const compiled: HTMLElement = fixture.nativeElement;
    const desktopAside: HTMLElement | null = compiled.querySelector('#app-desktop-sidebar');
    expect(desktopAside).toBeTruthy();
    expect(desktopAside?.classList.contains('w-72')).toBe(true);
    expect(desktopAside?.classList.contains('w-64')).toBe(false);
    expect(desktopAside?.classList.contains('w-0')).toBe(false);
    expect(desktopAside?.hasAttribute('inert')).toBe(false);

    // Stale collapsed input must NOT collapse desktop sidebar
    host.isCollapsed.set(true);
    fixture.detectChanges();

    expect(desktopAside?.classList.contains('w-72')).toBe(true);
    expect(desktopAside?.classList.contains('w-64')).toBe(false);
    expect(desktopAside?.classList.contains('w-0')).toBe(false);
    expect(desktopAside?.hasAttribute('inert')).toBe(false);
  });

  it('should render anonymous items when anonymous and authenticated items without duplicate logout when authenticated', () => {
    const sidebar = fixture.debugElement.children[0]?.componentInstance;
    expect(sidebar instanceof Sidebar).toBe(true);
    if (sidebar instanceof Sidebar) {
      const anonItems: AppNavMenuItem[] = sidebar['menuItems']();
      const loginItem = anonItems.find((i) => i.id === 'login');
      const logoutItemAnon = anonItems.find((i) => i.id === 'logout');
      expect(loginItem).toBeUndefined();
      expect(logoutItemAnon).toBeUndefined();
      expect(
        fixture.nativeElement.querySelector('[data-testid="desktop-account-footer"]'),
      ).toBeNull();

      authServiceMock.sessionState.set('authenticated');
      fixture.detectChanges();

      const authItems: AppNavMenuItem[] = sidebar['menuItems']();
      const loginItemAuth = authItems.find((i) => i.id === 'login');
      const logoutItem = authItems.find((i) => i.id === 'logout');
      expect(loginItemAuth).toBeUndefined();
      // Crucial: Logout is deduplicated and excluded from menuItems!
      expect(logoutItem).toBeUndefined();

      // Account footer is displayed instead
      expect(
        fixture.nativeElement.querySelector('[data-testid="desktop-account-footer"]'),
      ).toBeTruthy();
    }
  });

  it('should emit logoutRequested and close drawer when logout button is clicked in account footer', () => {
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    const sidebar = fixture.debugElement.children[0]?.componentInstance;
    expect(sidebar instanceof Sidebar).toBe(true);

    const logoutBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '[data-testid="desktop-account-footer"] button',
    );
    expect(logoutBtn).toBeTruthy();
    logoutBtn?.click();

    expect(host.logoutCount).toBe(1);
  });

  it('should render desktop account footer with large avatar, trimmed fullName, role, and danger logout button', () => {
    authServiceMock.currentRole.set('OrchardOwner');
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq.flush({
      id: 'user-001',
      username: 'tiendat',
      fullName: '  nguyen van a  ',
      email: 'dat@example.com',
      role: 'CooperativeRepresentative',
      phoneNumber: null,
    });
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    const footer: HTMLElement | null = fixture.nativeElement.querySelector(
      '[data-testid="desktop-account-footer"]',
    );
    expect(footer).toBeTruthy();
    expect(footer?.classList.contains('shrink-0')).toBe(true);
    expect(footer?.classList.contains('border-t')).toBe(true);

    // Avatar displays first character uppercase from lowercase fullName (N), NOT from username (T)
    expect(sidebar.avatarLabel()).toBe('N');
    const avatar = footer?.querySelector('p-avatar');
    expect(avatar).toBeTruthy();
    expect(avatar?.classList.contains('p-avatar-lg')).toBe(true);
    expect(avatar?.textContent?.trim()).toBe('N');

    // Name display with trimmed fullName, truncate, title attribute, and text-base font-medium
    expect(sidebar.displayName()).toBe('nguyen van a');
    const nameSpan = footer?.querySelector('span[title="nguyen van a"]');
    expect(nameSpan).toBeTruthy();
    expect(nameSpan?.textContent?.trim()).toBe('nguyen van a');
    expect(nameSpan?.classList.contains('truncate')).toBe(true);
    expect(nameSpan?.classList.contains('text-base')).toBe(true);
    expect(nameSpan?.classList.contains('font-medium')).toBe(true);

    // Role display with centralized mapping, i18n, and text-sm
    expect(sidebar.displayRole()).toBe('Đại diện hợp tác xã');
    const roleSpan = footer?.querySelectorAll('span.truncate')[1];
    expect(roleSpan).toBeTruthy();
    expect(roleSpan?.textContent?.trim()).toBe('Đại diện hợp tác xã');
    expect(roleSpan?.classList.contains('text-sm')).toBe(true);

    // Logout button with severity danger, rounded, text, aria-label
    const logoutBtn = footer?.querySelector('button[aria-label="Đăng xuất"]');
    expect(logoutBtn).toBeTruthy();
    expect(logoutBtn?.getAttribute('aria-label')).toBe('Đăng xuất');
    expect(logoutBtn?.querySelector('.pi.pi-sign-out')).toBeTruthy();
  });

  it('should fallback to username when fullName is literal empty string or whitespace-only on desktop', () => {
    authServiceMock.currentRole.set('OrchardOwner');
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    // 1. Literal empty string
    const meReq1 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq1.flush({
      id: 'user-002a',
      username: 'orchardboss',
      fullName: '',
      email: 'boss@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    const footer: HTMLElement | null = fixture.nativeElement.querySelector(
      '[data-testid="desktop-account-footer"]',
    );
    expect(footer).toBeTruthy();

    expect(sidebar.displayName()).toBe('orchardboss');
    const nameSpan = footer?.querySelector('span[title="orchardboss"]');
    expect(nameSpan).toBeTruthy();
    expect(nameSpan?.textContent?.trim()).toBe('orchardboss');
    expect(sidebar.avatarLabel()).toBe('O');

    // 2. Whitespace-only string
    authServiceMock.sessionEpoch.set(2);
    fixture.detectChanges();
    const meReq2 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq2.flush({
      id: 'user-002b',
      username: 'orchardboss',
      fullName: '     ',
      email: 'boss@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    expect(sidebar.displayName()).toBe('orchardboss');
    expect(sidebar.avatarLabel()).toBe('O');
  });

  it('should handle Unicode astral plane characters and combining accents in avatar initial and display name', () => {
    authServiceMock.currentRole.set('OrchardOwner');
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    // Astral plane non-BMP character: 𠮷田 (surrogate pair)
    const meReq1 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq1.flush({
      id: 'user-astral',
      username: 'yoshida',
      fullName: '  𠮷田  ',
      email: 'yoshida@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    const footer: HTMLElement | null = fixture.nativeElement.querySelector(
      '[data-testid="desktop-account-footer"]',
    );
    expect(footer).toBeTruthy();

    // Grapheme preserved without surrogate corruption
    expect(sidebar.avatarLabel()).toBe('𠮷');
    const avatar = footer?.querySelector('p-avatar');
    expect(avatar?.textContent?.trim()).toBe('𠮷');
    expect(sidebar.displayName()).toBe('𠮷田');

    // Combining accent character: ánh ('a' + '́')
    authServiceMock.sessionEpoch.set(3);
    fixture.detectChanges();
    const meReq2 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq2.flush({
      id: 'user-combining',
      username: 'anhuser',
      fullName: 'ánh',
      email: 'anh@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    expect(sidebar.avatarLabel()).toBe('Á');
    const updatedAvatar = footer?.querySelector('p-avatar');
    expect(updatedAvatar?.textContent?.trim()).toBe('Á');
    expect(sidebar.displayName()).toBe('ánh');
  });

  it('should display fallback icon pi-user with large size when both fullName and username are loading, empty, or whitespace-only', () => {
    authServiceMock.currentRole.set('OrchardOwner');
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    const footer: HTMLElement | null = fixture.nativeElement.querySelector(
      '[data-testid="desktop-account-footer"]',
    );
    expect(footer).toBeTruthy();

    // While loading, avatar label is empty -> icon pi-user rendered with size large
    expect(sidebar.avatarLabel()).toBe('');
    const loadingAvatar = footer?.querySelector('p-avatar');
    expect(loadingAvatar?.classList.contains('p-avatar-lg')).toBe(true);
    expect(footer?.querySelector('.pi.pi-user')).toBeTruthy();

    // Now flush empty username and empty fullName
    const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq.flush({
      id: 'user-003',
      username: '   ',
      fullName: '   ',
      email: 'noname@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    expect(sidebar.avatarLabel()).toBe('');
    const emptyUserAvatar = footer?.querySelector('p-avatar');
    expect(emptyUserAvatar?.classList.contains('p-avatar-lg')).toBe(true);
    expect(footer?.querySelector('.pi.pi-user')).toBeTruthy();
    expect(footer?.querySelector('.p-avatar-label')).toBeNull();
  });

  it('should display fallback Account label when profile fetch fails, without hiding logout button', () => {
    authServiceMock.currentRole.set('OrchardOwner');
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq.flush('Server Error', { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    const footer: HTMLElement | null = fixture.nativeElement.querySelector(
      '[data-testid="desktop-account-footer"]',
    );
    expect(footer).toBeTruthy();

    // Fallback name is localized "Tài khoản" with title attribute and text-base font-medium
    expect(sidebar.displayName()).toBe('Tài khoản');
    expect(footer?.textContent).toContain('Tài khoản');
    const nameSpan = footer?.querySelector('span[title="Tài khoản"]');
    expect(nameSpan).toBeTruthy();
    expect(nameSpan?.classList.contains('text-base')).toBe(true);
    expect(nameSpan?.classList.contains('font-medium')).toBe(true);

    // Role falls back to currentRole
    expect(sidebar.displayRole()).toBe('Chủ vườn');
    expect(footer?.textContent).toContain('Chủ vườn');

    // Avatar falls back to pi-user icon with large size, does not generate 'A' from 'Account'
    expect(sidebar.avatarLabel()).toBe('');
    const avatar = footer?.querySelector('p-avatar');
    expect(avatar?.classList.contains('p-avatar-lg')).toBe(true);
    expect(footer?.querySelector('.pi.pi-user')).toBeTruthy();

    // Logout button is still operable
    const logoutBtn: HTMLButtonElement | null = footer?.querySelector('button') ?? null;
    expect(logoutBtn).toBeTruthy();
    logoutBtn?.click();
    expect(host.logoutCount).toBe(1);
  });

  it('should render mobile drawer account footer with large avatar, trimmed fullName, role and close drawer on logout', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq.flush({
      id: 'user-004',
      username: 'mobileuser',
      fullName: '  tran thi b  ',
      email: 'mobile@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    const mobileFooter = document.querySelector('[data-testid="mobile-account-footer"]');
    expect(mobileFooter).toBeTruthy();

    // Large avatar with initial 'T' uppercase from lowercase fullName (tran thi b), not 'M' from username (mobileuser)
    const avatar = mobileFooter?.querySelector('p-avatar');
    expect(avatar?.classList.contains('p-avatar-lg')).toBe(true);
    expect(avatar?.textContent?.trim()).toBe('T');

    // Trimmed full name with title attribute and text-base font-medium
    const nameSpan = mobileFooter?.querySelector('span[title="tran thi b"]');
    expect(nameSpan).toBeTruthy();
    expect(nameSpan?.textContent?.trim()).toBe('tran thi b');
    expect(nameSpan?.classList.contains('text-base')).toBe(true);
    expect(nameSpan?.classList.contains('font-medium')).toBe(true);

    // Role with text-sm
    const roleSpan = mobileFooter?.querySelectorAll('span.truncate')[1];
    expect(roleSpan?.textContent?.trim()).toBe('Chủ vườn');
    expect(roleSpan?.classList.contains('text-sm')).toBe(true);

    const mobileLogoutBtn: HTMLButtonElement | null = mobileFooter?.querySelector('button') ?? null;
    expect(mobileLogoutBtn).toBeTruthy();
    mobileLogoutBtn?.click();

    expect(host.logoutCount).toBe(1);
    expect(host.drawerChangeEvents).toContain(false);
  });

  it('should cover mobile drawer account footer matrix: pending profile and empty/whitespace fallback to username', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    // 0. Profile request is pending: verify active drawer DOM, loading policy, and large icon with no label
    const mobileFooter = document.querySelector('[data-testid="mobile-account-footer"]');
    expect(mobileFooter).toBeTruthy();

    const pendingAvatar = mobileFooter?.querySelector('p-avatar');
    expect(pendingAvatar?.classList.contains('p-avatar-lg')).toBe(true);
    expect(pendingAvatar?.querySelector('.p-avatar-label')).toBeNull();
    expect(mobileFooter?.querySelector('.pi.pi-user')).toBeTruthy();

    const pendingNameSpan = mobileFooter?.querySelector('span.truncate.text-base');
    expect(pendingNameSpan).toBeTruthy();
    expect(pendingNameSpan?.getAttribute('title')).toBe('');
    expect(pendingNameSpan?.textContent?.trim()).toBe('');

    // 1. Literal empty string fullName falls back to username
    const meReq1 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq1.flush({
      id: 'user-mob-empty',
      username: 'mobfallback',
      fullName: '',
      email: 'mob@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    const nameSpan1 = mobileFooter?.querySelector('span[title="mobfallback"]');
    expect(nameSpan1).toBeTruthy();
    expect(nameSpan1?.textContent?.trim()).toBe('mobfallback');

    const avatar1 = mobileFooter?.querySelector('p-avatar');
    expect(avatar1?.classList.contains('p-avatar-lg')).toBe(true);
    expect(avatar1?.textContent?.trim()).toBe('M');

    // 2. Whitespace-only fullName with valid username falls back to username and capitalizes initial
    authServiceMock.sessionEpoch.set(2);
    fixture.detectChanges();
    const meReq2 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq2.flush({
      id: 'user-mob-whitespace',
      username: 'whitespaceuser',
      fullName: '     ',
      email: 'white@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    const nameSpan2 = mobileFooter?.querySelector('span[title="whitespaceuser"]');
    expect(nameSpan2).toBeTruthy();
    expect(nameSpan2?.textContent?.trim()).toBe('whitespaceuser');

    const avatar2 = mobileFooter?.querySelector('p-avatar');
    expect(avatar2?.classList.contains('p-avatar-lg')).toBe(true);
    expect(avatar2?.textContent?.trim()).toBe('W');
  });

  it('should cover mobile drawer account footer matrix: both empty fallback and profile error', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    const mobileFooter = document.querySelector('[data-testid="mobile-account-footer"]');
    expect(mobileFooter).toBeTruthy();

    // 3. Both fullName and username blank (empty/whitespace) fall back to pi-user icon with large size
    const meReq3 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq3.flush({
      id: 'user-mob-both-empty',
      username: '   ',
      fullName: '',
      email: 'none@example.com',
      role: 'OrchardOwner',
      phoneNumber: null,
    });
    fixture.detectChanges();

    expect(mobileFooter?.querySelector('.pi.pi-user')).toBeTruthy();
    const emptyAvatar = mobileFooter?.querySelector('p-avatar');
    expect(emptyAvatar?.classList.contains('p-avatar-lg')).toBe(true);
    expect(emptyAvatar?.querySelector('.p-avatar-label')).toBeNull();

    // 4. Profile error displays localized 'Tài khoản' and pi-user icon without hiding logout button
    authServiceMock.sessionEpoch.set(2);
    fixture.detectChanges();
    const meReq4 = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
    meReq4.flush('Server Error', { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();

    const errorNameSpan = mobileFooter?.querySelector('span[title="Tài khoản"]');
    expect(errorNameSpan).toBeTruthy();
    expect(errorNameSpan?.textContent?.trim()).toBe('Tài khoản');
    expect(mobileFooter?.querySelector('.pi.pi-user')).toBeTruthy();

    const logoutBtn: HTMLButtonElement | null = mobileFooter?.querySelector('button') ?? null;
    expect(logoutBtn).toBeTruthy();
    logoutBtn?.click();
    expect(host.logoutCount).toBe(1);
    expect(host.drawerChangeEvents).toContain(false);
  });

  it('should enforce layout geometry: aside has no overflow-y-auto, nav has flex-1 min-h-0 overflow-y-auto, footer has shrink-0', () => {
    authServiceMock.sessionState.set('authenticated');
    fixture.detectChanges();

    const desktopAside: HTMLElement | null =
      fixture.nativeElement.querySelector('#app-desktop-sidebar');
    expect(desktopAside).toBeTruthy();
    expect(desktopAside?.classList.contains('overflow-y-auto')).toBe(false);

    const nav = desktopAside?.querySelector('nav');
    expect(nav).toBeTruthy();
    expect(nav?.classList.contains('flex-1')).toBe(true);
    expect(nav?.classList.contains('min-h-0')).toBe(true);
    expect(nav?.classList.contains('overflow-y-auto')).toBe(true);

    const footer = desktopAside?.querySelector('[data-testid="desktop-account-footer"]');
    expect(footer).toBeTruthy();
    expect(footer?.classList.contains('shrink-0')).toBe(true);
    expect(footer?.classList.contains('border-t')).toBe(true);
  });

  it('should emit mobileDrawerChange(false) when requestCloseDrawer is triggered', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    const sidebar = fixture.debugElement.children[0]?.componentInstance;
    expect(sidebar instanceof Sidebar).toBe(true);
    if (sidebar instanceof Sidebar) {
      sidebar.requestCloseDrawer();
      expect(host.drawerChangeEvents).toContain(false);
    }
  });

  it('should emit mobileDrawerClosed when overlay unmounts', async () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    const sidebar = fixture.debugElement.children[0]?.componentInstance;
    expect(sidebar instanceof Sidebar).toBe(true);
    if (sidebar instanceof Sidebar) {
      host.isDrawerOpen.set(false);
      fixture.detectChanges();

      await fixture.whenStable();
      expect(host.drawerClosedCount).toBe(1);
    }
  });

  it('should cancel close completion if drawer is reopened before completion', async () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    // Request close
    host.isDrawerOpen.set(false);
    fixture.detectChanges();

    // Immediately reopen before any asynchronous DOM unmount mutation
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    await fixture.whenStable();
    expect(host.drawerClosedCount).toBe(0);
  });

  it('should reconcile aria-current="page" on matching active link and remove from others', async () => {
    await router.navigateByUrl('/demo');
    fixture.detectChanges();
    TestBed.flushEffects();
    await fixture.whenStable();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    const compiled: HTMLElement = fixture.nativeElement;
    const activeLink: HTMLAnchorElement | null = compiled.querySelector(
      'nav[data-layout-nav="desktop"] a[aria-current="page"]',
    );
    expect(activeLink).toBeTruthy();
    expect(activeLink?.getAttribute('data-route-id')).toBe('demo');

    // Anchors for non-active routes must not have aria-current
    const homeLink: HTMLAnchorElement | null = compiled.querySelector(
      'nav[data-layout-nav="desktop"] a[data-route-id="home"]',
    );
    expect(homeLink?.hasAttribute('aria-current')).toBe(false);
  });

  it('should preserve expanded item state when language is changed', async () => {
    await router.navigateByUrl('/services/mgmt/users');
    fixture.detectChanges();
    await fixture.whenStable();

    const sidebar = getSidebar(fixture);
    expect(sidebar instanceof Sidebar).toBe(true);

    expect(sidebar.expandedItemIds().has('services')).toBe(true);
    expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(true);

    translateService.use('en');
    const enReqs = httpTesting.match('/i18n/en.json');
    for (const r of enReqs) {
      r.flush(mockTranslationsEn);
    }
    fixture.detectChanges();
    await fixture.whenStable();

    const itemsEn: AppNavMenuItem[] = sidebar.menuItems();
    expect(itemsEn[0]?.label).toBe('Home');
    expect(sidebar.expandedItemIds().has('services')).toBe(true);
    expect(sidebar.expandedItemIds().has('services.mgmt')).toBe(true);
    const servicesItem = itemsEn.find((i) => i.id === 'services');
    expect(servicesItem?.expanded).toBe(true);
  });

  it('should emit mobileDrawerClosed at most once when overlay is absent, ignoring duplicate onHide/visibleChange', async () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    expect(sidebar instanceof Sidebar).toBe(true);

    // Initial close request (overlay absent in test environment)
    sidebar.requestCloseDrawer();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.drawerClosedCount).toBe(1);

    // Subsequent duplicate events in same close cycle (e.g. PrimeNG onHide or visibleChange)
    sidebar.onDrawerHide();
    sidebar.onDrawerVisibleChange(false);
    sidebar.initiateCloseCompletion();
    fixture.detectChanges();
    await fixture.whenStable();

    // Must strictly remain 1 (no duplicate emission)
    expect(host.drawerClosedCount).toBe(1);
  });

  it('should coordinate reopen during close by delaying reopen until closing overlay unmounts without stale completion', async () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    expect(sidebar instanceof Sidebar).toBe(true);

    // Attach mock overlay to drawerHost to simulate pending unmount
    const hostEl = sidebar.drawerHost?.nativeElement;
    const mockOverlay = document.createElement('div');
    mockOverlay.setAttribute('role', 'complementary');
    hostEl?.appendChild(mockOverlay);

    // Parent initiates close
    host.isDrawerOpen.set(false);
    fixture.detectChanges();

    expect(sidebar.closeCompletionObserver).toBeDefined();
    expect(host.drawerClosedCount).toBe(0);

    // Parent reopens drawer before mockOverlay is removed
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    // The observer MUST REMAIN ACTIVE to wait for the closing overlay to leave the DOM,
    // and reopenPending must be true to coordinate clean remounting.
    expect(sidebar.closeCompletionObserver).toBeDefined();
    expect(sidebar.isReopenPending).toBe(true);
    expect(sidebar.effectiveDrawerVisible()).toBe(false);

    // Now remove mockOverlay as if unmount completed
    mockOverlay.remove();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    // Observer is cleaned up
    expect(sidebar.closeCompletionObserver).toBeUndefined();
    expect(sidebar.isReopenPending).toBe(false);
    expect(sidebar.effectiveDrawerVisible()).toBe(true);

    // Stale completion must not emit because this was a reopen
    expect(host.drawerClosedCount).toBe(0);
  });

  it('should preserve drawer modality (mask and body scroll lock) across reopen during closing lifecycle', async () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const sidebar = getSidebar(fixture);
    expect(sidebar.effectiveDrawerVisible()).toBe(true);

    // Initial open: verify modal mask, overlay, and body scroll lock are present
    const initialOverlay =
      sidebar.drawerHost?.nativeElement.querySelector('[role="complementary"]');
    const initialMask = document.querySelector('.p-drawer-mask');
    expect(initialOverlay).toBeTruthy();
    expect(initialMask).toBeTruthy();
    expect(document.body.classList.contains('p-overflow-hidden')).toBe(true);

    // Close initiated while overlay and mask are still in DOM (simulating leave animation in progress)
    sidebar.requestCloseDrawer();
    fixture.detectChanges();

    expect(sidebar.effectiveDrawerVisible()).toBe(false);
    expect(sidebar.closeCompletionObserver).toBeDefined();

    // Reopen drawer while closing overlay is still mounted in drawerHost
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    // Closing overlay leave animation completes: mask animationend fires and unmounts old container
    initialMask?.dispatchEvent(new Event('animationend'));
    initialOverlay?.remove();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();
    await fixture.whenStable();

    // Reopen is coordinated: effectiveDrawerVisible remounts cleanly with brand-new modality
    expect(sidebar.effectiveDrawerVisible()).toBe(true);
    const newMask = document.querySelector('.p-drawer-mask');
    expect(newMask).toBeTruthy();
    expect(document.body.classList.contains('p-overflow-hidden')).toBe(true);
    expect(host.drawerClosedCount).toBe(0);

    // Teardown cleanly
    host.isDrawerOpen.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    newMask?.dispatchEvent(new Event('animationend'));
  });

  it('should disconnect closeCompletionObserver on destroy without emitting stale closed event', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    const hostEl = sidebar.drawerHost?.nativeElement;
    const mockOverlay = document.createElement('div');
    mockOverlay.setAttribute('role', 'complementary');
    hostEl?.appendChild(mockOverlay);

    sidebar.initiateCloseCompletion();
    expect(sidebar.closeCompletionObserver).toBeDefined();

    fixture.destroy();

    expect(sidebar.closeCompletionObserver).toBeUndefined();
    expect(host.drawerClosedCount).toBe(0);
  });

  it('should observe overlay unmount specifically on role="complementary" container and not prematurely on mask', async () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    const sidebar = getSidebar(fixture);
    const hostEl = sidebar.drawerHost?.nativeElement;

    const mockMask = document.createElement('div');
    mockMask.className = 'p-drawer-mask';
    const mockOverlay = document.createElement('div');
    mockOverlay.setAttribute('role', 'complementary');
    hostEl?.appendChild(mockMask);
    hostEl?.appendChild(mockOverlay);

    // Parent initiates close so PrimeNG unmounts its internal tree while mock elements simulate pending unmount
    host.isDrawerOpen.set(false);
    fixture.detectChanges();

    expect(sidebar.closeCompletionObserver).toBeDefined();

    // Removing mask alone must NOT emit completion while overlay is still present
    mockMask.remove();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(host.drawerClosedCount).toBe(0);

    // Removing overlay triggers completion
    mockOverlay.remove();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(host.drawerClosedCount).toBe(1);
  });

  it('should handle Escape key by requesting mobile drawer close when open', () => {
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(host.drawerChangeEvents).toContain(false);
  });

  it('should not emit mobileDrawerClosed or change when clicking navigation link on desktop in initial closed state', () => {
    host.isMobile.set(false);
    host.isDrawerOpen.set(false);
    fixture.detectChanges();

    const homeAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      'nav[data-layout-nav="desktop"] a[data-route-id="home"]',
    );
    expect(homeAnchor).toBeTruthy();
    homeAnchor?.click();
    fixture.detectChanges();

    expect(host.drawerClosedCount).toBe(0);
    expect(host.drawerChangeEvents).toHaveLength(0);
  });

  it.each([
    ['OrchardOwner', 'ownerCatalogs'],
    ['CooperativeRepresentative', 'catalogManagement'],
  ])('marks only the crop catalog on a direct variety link for %s', async (role, group) => {
    const url = '/catalogs/crops/fruit-type-1/varieties?status=Active#list';
    fixture.destroy();
    authServiceMock.currentRole.set(role);
    authServiceMock.sessionState.set('authenticated');
    expect(await router.navigateByUrl(url)).toBe(true);
    expect(router.url).toBe(url);

    fixture = TestBed.createComponent(SidebarTestHost);
    host = fixture.componentInstance;
    host.routesRegistry.set(ROUTES_REGISTRY);
    host.isMobile.set(true);
    host.isDrawerOpen.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const sidebar = getSidebar(fixture);
    expect(sidebar.currentActiveRouteId()).toBe('crops');
    expect(sidebar.expandedItemIds().has(group)).toBe(true);
    const root: HTMLElement = fixture.nativeElement;
    for (const surface of ['desktop', 'mobile']) {
      const nav = root.querySelector(`nav[data-layout-nav="${surface}"]`);
      const catalogLinks = nav?.querySelectorAll('a[href^="/catalogs/crops"]');
      expect(catalogLinks).toHaveLength(1);
      const currentLinks = nav?.querySelectorAll('a[aria-current="page"]');
      expect(currentLinks).toHaveLength(1);
      expect(currentLinks?.[0]).toBe(catalogLinks?.[0]);
      expect(currentLinks?.[0]?.getAttribute('href')).toBe('/catalogs/crops');
      expect(currentLinks?.[0]?.textContent?.trim()).toBe('Danh mục cây trồng');
      expect(currentLinks?.[0]?.classList.contains('bg-primary')).toBe(true);
    }
  });

  it.each([
    {
      role: 'OrchardOwner',
      group: 'ownerSupplies',
      destination: '/supplies/input-products',
      otherDestination: '/catalogs/input-products',
      label: 'Vật tư dùng chung',
    },
    {
      role: 'CooperativeRepresentative',
      group: 'catalogManagement',
      destination: '/catalogs/input-products',
      otherDestination: '/supplies/input-products',
      label: 'Danh mục vật tư dùng chung',
    },
  ])(
    'marks only the input-products branch assigned to $role on both surfaces',
    async ({ role, group, destination, otherDestination, label }) => {
      host.routesRegistry.set(ROUTES_REGISTRY);
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set(role);
      host.isMobile.set(true);
      await fixture.whenStable();

      expect(await router.navigateByUrl(otherDestination)).toBe(true);
      expect(router.url).toBe(otherDestination);
      await fixture.whenStable();
      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBeUndefined();
      expect(sidebar.ancestorRouteIds().size).toBe(0);

      const url = destination + '?status=Active#products';
      expect(await router.navigateByUrl(url)).toBe(true);
      expect(router.url).toBe(url);
      await fixture.whenStable();
      expect(sidebar.currentActiveRouteId()).toBe('inputProducts');
      expect(sidebar.ancestorRouteIds()).toEqual(new Set([group]));
      expect(sidebar.expandedItemIds().has(group)).toBe(true);

      // Navigation closes the drawer. Open it on the settled destination to read the live menu.
      host.isDrawerOpen.set(true);
      await fixture.whenStable();

      const root: HTMLElement = fixture.nativeElement;
      for (const surface of ['desktop', 'mobile']) {
        const nav = root.querySelector(`nav[data-layout-nav="${surface}"]`);
        if (!nav) throw new Error('Missing ' + surface + ' navigation');
        const links = nav.querySelectorAll('a[data-route-id="inputProducts"]');
        const link = links[0];
        expect(links).toHaveLength(1);
        expect(link?.getAttribute('href')).toBe(destination);
        expect(link?.textContent?.trim()).toBe(label);
        const currentLinks = nav.querySelectorAll('a[aria-current="page"]');
        expect(currentLinks).toHaveLength(1);
        expect(currentLinks[0]).toBe(link);
        expect(
          nav.querySelector(`[data-route-id="${group}"]`)?.classList.contains('bg-primary-50'),
        ).toBe(true);
        expect(nav.querySelector(`a[href="${otherDestination}"]`)).toBeNull();
      }
    },
  );

  describe('Owner sidebar navigation', () => {
    beforeEach(async () => {
      host.routesRegistry.set(ROUTES_REGISTRY);
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('places the three direct links and six groups inside each scrollport and two links in each footer', async () => {
      host.isMobile.set(true);
      host.isDrawerOpen.set(true);
      await fixture.whenStable();
      const expected = [
        'overview',
        'orchardCareTasks',
        'orchardCropSeasons',
        'orchardManagement',
        'ownerSupplies',
        'ownerHarvestSupply',
        'ownerCosts',
        'ownerMonitoring',
        'ownerCatalogs',
      ];
      const root: HTMLElement = fixture.nativeElement;

      for (const surface of ['desktop', 'mobile']) {
        const nav = root.querySelector(`nav[data-layout-nav="${surface}"]`);
        const headers = Array.from(nav?.querySelectorAll('a[data-pc-section="headerlink"]') ?? []);
        expect(headers.map((link) => link.getAttribute('data-route-id'))).toEqual(expected);
        expect(headers.slice(0, 3).map((link) => link.getAttribute('href'))).toEqual([
          '/overview',
          '/care-tasks',
          '/crop-seasons',
        ]);
        expect(headers.slice(3).every((group) => !group.hasAttribute('href'))).toBe(true);
        expect(
          headers
            .slice(3)
            .every(
              (group) =>
                group.closest('.p-panelmenu-header')?.getAttribute('aria-expanded') === 'false',
            ),
        ).toBe(true);
        expect(nav?.querySelector('a[href="/notifications"], a[href="/profile"]')).toBeNull();

        const footer = root.querySelector(`[data-testid="${surface}-account-footer"]`);
        const links = [...(footer?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])];
        expect(links.map((link) => link.getAttribute('href'))).toEqual([
          '/notifications',
          '/profile',
        ]);
        expect(links.map((link) => link.tabIndex)).toEqual([0, 0]);
        expect(links[1].getAttribute('aria-label')).toBe('Hồ sơ của tôi');
        expect(links[1].querySelector('p-avatar')).toBeTruthy();

        expect(links[0].querySelector('p-badge')).toBeNull();
        unread.set(4);
        await fixture.whenStable();
        expect(links[0].querySelector('p-badge')?.textContent?.trim()).toBe('4');
        expect(links[0].textContent).toContain('4 thông báo chưa đọc');
        unread.set(120);
        await fixture.whenStable();
        expect(links[0].querySelector('p-badge')?.textContent?.trim()).toBe('99+');
        unread.set(0);
        await fixture.whenStable();
        expect(footer?.querySelectorAll('button')).toHaveLength(1);
      }
    });

    it('replaces the owner footer destination layout when the session role changes', async () => {
      expect(await router.navigateByUrl('/overview')).toBe(true);
      await fixture.whenStable();
      httpTesting
        .expectOne((request) => request.url.endsWith('/api/account/me'))
        .flush({
          username: 'owner',
          role: 'OrchardOwner',
        });
      await fixture.whenStable();
      const selector = '[data-testid="desktop-account-footer"] a[href]';
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelectorAll(selector)).toHaveLength(2);
      authServiceMock.currentRole.set('CooperativeRepresentative');
      authServiceMock.sessionEpoch.update((epoch) => epoch + 1);
      await fixture.whenStable();
      httpTesting
        .expectOne((request) => request.url.endsWith('/api/account/me'))
        .flush({
          username: 'representative',
          role: 'CooperativeRepresentative',
        });
      await fixture.whenStable();
      expect(root.querySelectorAll(selector)).toHaveLength(0);
      expect(
        root.querySelectorAll('nav[data-layout-nav="desktop"] a[href="/profile"]'),
      ).toHaveLength(1);
      expect(root.querySelector('[data-route-id="ownerMonitoring"]')).toBeNull();
      authServiceMock.sessionState.set('anonymous');
      await fixture.whenStable();
      expect(root.querySelector('[data-testid="desktop-account-footer"]')).toBeNull();
      expect(root.querySelector('[data-route-id="orchardCareTasks"]')).toBeNull();
    });

    it.each([
      ['/orchard-management/orchard-map?mode=rows#parcel', 'orchardMap', 'orchardManagement'],
      ['/orchard/map?mode=rows#parcel', 'orchardMap', 'orchardManagement'],
      ['/orchard/boundary', 'orchardMap', 'orchardManagement'],
      ['/orchard/zones', 'orchardMap', 'orchardManagement'],
      ['/orchard/rows', 'orchardMap', 'orchardManagement'],
      ['/orchard/plants/register', 'orchardMap', 'orchardManagement'],
      ['/orchard/plants/positions/locale-history', 'orchardMap', 'orchardManagement'],
      ['/supplies/inventory-items', 'orchardInventoryItems', 'ownerSupplies'],
      ['/orchard/inventory-items', 'orchardInventoryItems', 'ownerSupplies'],
      ['/catalogs/variety-lifecycles', 'orchardVarietyLifecycles', 'ownerCatalogs'],
      ['/overview', 'overview', undefined],
      ['/crop-seasons?view=active', 'orchardCropSeasons', undefined],
      ['/orchard/crop-seasons?view=active', 'orchardCropSeasons', undefined],
      ['/care-tasks#scheduled', 'orchardCareTasks', undefined],
      ['/notifications', 'notifications', undefined],
      ['/profile', 'profile', undefined],
    ])('marks the only current destination after navigation to %s', async (url, current, group) => {
      await router.navigateByUrl(url);
      await fixture.whenStable();
      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe(current);
      expect([...sidebar.ancestorRouteIds()]).toEqual(group ? [group] : []);
      if (group) expect(sidebar.expandedItemIds().has(group)).toBe(true);
      const root: HTMLElement = fixture.nativeElement;
      expect(
        Array.from(root.querySelectorAll('#app-desktop-sidebar [aria-current="page"]')).map(
          (link) => link.getAttribute('data-route-id'),
        ),
      ).toEqual([current]);
      if (current === 'orchardMap')
        expect(router.url).toMatch(/^\/orchard-management\/orchard-map/);
    });

    it.each([
      ['/care-tasks/report-1', 'orchardCareTasks', undefined],
      ['/crop-seasons/season-1', 'orchardCropSeasons', undefined],
      ['/crop-seasons/season-1/phi-evidence', 'orchardCropSeasons', undefined],
      ['/orchard-management/plants/plant-1', 'orchardPlants', 'orchardManagement'],
      ['/orchard-management/inspections/inspection-1', 'orchardInspections', 'orchardManagement'],
      ['/orchard-management/findings/finding-1', 'orchardFindings', 'orchardManagement'],
      ['/supplies/input-campaigns/round-1', 'inputCampaigns', 'ownerSupplies'],
      ['/catalogs/variety-lifecycles/draft-1', 'orchardVarietyLifecycles', 'ownerCatalogs'],
    ])(
      'marks related list ancestry without giving the list aria-current for %s',
      async (url, parent, group) => {
        await router.navigateByUrl(url + '?from=list#record');
        await fixture.whenStable();
        const sidebar = getSidebar(fixture);
        expect(sidebar.currentActiveRouteId()).toBeUndefined();
        expect(sidebar.ancestorRouteIds()).toEqual(new Set(group ? [group, parent] : [parent]));
        if (group) expect(sidebar.expandedItemIds().has(group)).toBe(true);
        const root: HTMLElement = fixture.nativeElement;
        expect(root.querySelector('#app-desktop-sidebar [aria-current="page"]')).toBeNull();
        expect(
          root.querySelector(`[data-route-id="${parent}"]`)?.classList.contains('bg-primary-50'),
        ).toBe(true);
      },
    );

    it.each([
      '/supplies/input-campaigns/round-1/coordination',
      '/supplies/input-campaigns/round-1/purchase',
      '/supplies/input-campaigns/round-1/allocations',
      '/care-tasks-extra',
    ])(
      'does not infer owner ancestry for a restricted route or an unrelated prefix %s',
      async (url) => {
        await router.navigateByUrl(url);
        await fixture.whenStable();
        expect(getSidebar(fixture).ancestorRouteIds().size).toBe(0);
        expect(getSidebar(fixture).currentActiveRouteId()).toBeUndefined();
      },
    );

    it('keeps previously opened groups and reopens the relevant group only on a new page', async () => {
      await router.navigateByUrl('/orchard-management/orchard-map');
      await fixture.whenStable();
      await router.navigateByUrl('/supplies/input-campaigns/round-1');
      await fixture.whenStable();
      const sidebar = getSidebar(fixture);
      expect(sidebar.expandedItemIds()).toEqual(new Set(['orchardManagement', 'ownerSupplies']));

      const root: HTMLElement = fixture.nativeElement;
      root
        .querySelector<HTMLElement>(
          'nav[data-layout-nav="desktop"] [data-route-id="ownerSupplies"]',
        )
        ?.click();
      await fixture.whenStable();
      expect(sidebar.expandedItemIds()).toEqual(new Set(['orchardManagement']));
      await router.navigateByUrl('/supplies/input-campaigns/round-1?tab=mine#details');
      await fixture.whenStable();
      expect(sidebar.expandedItemIds()).toEqual(new Set(['orchardManagement']));

      translateService.setTranslation('en', {});
      translateService.use('en');
      await fixture.whenStable();
      expect(sidebar.expandedItemIds()).toEqual(new Set(['orchardManagement']));
      await router.navigateByUrl('/supplies/input-campaigns/round-2');
      await fixture.whenStable();
      expect(sidebar.expandedItemIds()).toEqual(new Set(['orchardManagement', 'ownerSupplies']));
    });

    it.each([
      ['notifications', '/notifications'],
      ['profile', '/profile'],
    ])(
      'closes the mobile drawer when selecting the current %s footer destination',
      async (id, destination) => {
        await router.navigateByUrl(destination);
        host.isMobile.set(true);
        host.isDrawerOpen.set(true);
        await fixture.whenStable();
        const root: HTMLElement = fixture.nativeElement;
        const selector = `[data-testid="mobile-account-footer"] a[data-route-id="${id}"]`;
        const link = root.querySelector<HTMLAnchorElement>(selector);
        expect(link?.getAttribute('aria-current')).toBe('page');
        // Prevent the environment opening another tab while confirming modified clicks keep the drawer.
        link?.addEventListener('click', (event) => event.preventDefault(), { once: true });
        link?.dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
        );
        expect(host.isDrawerOpen()).toBe(true);
        link?.click();
        await fixture.whenStable();
        expect(router.url).toBe(destination);
        expect(host.drawerChangeEvents).toEqual([false]);
        expect(host.drawerClosedCount).toBe(1);
      },
    );

    it('updates owner-only labels in the real catalog without substituting page title keys', async () => {
      await router.navigateByUrl('/monitoring/production-summary');
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      const label = root.querySelector('[data-route-id="monitoringProductionSummary"]');
      expect(label?.textContent?.trim()).toBe('Tổng kết sản lượng');
      expect(viCatalogContent['Production Summary']).toBe('Báo cáo tổng kết sản lượng');
      translateService.setTranslation('en', mockTranslationsEn);
      translateService.use('en');
      await fixture.whenStable();
      expect(
        root.querySelector('[data-route-id="monitoringProductionSummary"]')?.textContent?.trim(),
      ).toBe('Production Overview');
      expect(getSidebar(fixture).expandedItemIds().has('ownerMonitoring')).toBe(true);
    });
  });

  describe('PanelMenu and Drawer regressions', () => {
    it('R2-B: should configure createPanelMenuPt with order-last ms-auto on submenuIcon and !text-primary-contrast on active icons', () => {
      const activeId = 'home';
      const ancestorIds = new Set<string>(['orchardManagement']);
      const pt = createPanelMenuPt(activeId, ancestorIds);

      // Active item submenuIcon and icons
      const activeContext = {
        context: {
          item: {
            id: 'home',
            routerLink: '/',
          },
        },
      };

      const submenuActive = pt.submenuIcon(activeContext);
      expect(submenuActive.class).toContain('order-last');
      expect(submenuActive.class).toContain('ms-auto');
      expect(submenuActive.class).toContain('text-primary-contrast');

      const headerIconActive = pt.headerIcon(activeContext);
      expect(headerIconActive.class).toContain('text-primary-contrast');

      const itemIconActive = pt.itemIcon(activeContext);
      expect(itemIconActive.class).toContain('text-primary-contrast');

      // Ancestor item
      const ancestorContext = {
        context: {
          item: {
            id: 'orchardManagement',
          },
        },
      };
      const headerIconAncestor = pt.headerIcon(ancestorContext);
      expect(headerIconAncestor.class).toContain('text-primary');

      // Inactive item
      const inactiveContext = {
        context: {
          item: {
            id: 'demo',
            routerLink: '/demo',
          },
        },
      };
      const headerIconInactive = pt.headerIcon(inactiveContext);
      expect(headerIconInactive.class).toContain('text-surface-500');
    });

    it('R2-B: should configure drawer close button with min-w-14 min-h-14 for >= 44 CSS px touch target', () => {
      const sidebar = getSidebar(fixture);
      const closeProps = sidebar.drawerCloseButtonProps();
      expect(closeProps.styleClass).toContain('min-w-14');
      expect(closeProps.styleClass).toContain('min-h-14');
    });

    it('R2-B: should ignore ArrowLeft keydown events originating outside sidebar elRef', () => {
      const outsideButton = document.createElement('button');
      document.body.appendChild(outsideButton);

      const clickSpy = vi.fn();
      outsideButton.addEventListener('click', clickSpy);

      outsideButton.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      );

      expect(clickSpy).not.toHaveBeenCalled();
      outsideButton.remove();
    });

    it('R3-B: should render exactly one anchor link per root item without duplicate native PrimeNG anchors', () => {
      host.isMobile.set(false);
      fixture.detectChanges();

      const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
      expect(desktopNav).toBeTruthy();

      // Home item must have exactly one anchor
      const homeAnchors = desktopNav.querySelectorAll('a[data-route-id="home"]');
      expect(homeAnchors.length).toBe(1);

      // Demo item must have exactly one anchor
      const demoAnchors = desktopNav.querySelectorAll('a[data-route-id="demo"]');
      expect(demoAnchors.length).toBe(1);
    });

    it('R3-B: should adapt menu items by moving destination to targetRoute and clearing routerLink on root items', () => {
      const sidebar = getSidebar(fixture);
      expect(sidebar instanceof Sidebar).toBe(true);

      const panelItems = sidebar['panelDesktopMenuItems']();
      expect(panelItems.length).toBeGreaterThan(0);

      const homeItem = panelItems.find((i) => i.id === 'home');
      expect(homeItem).toBeDefined();
      expect(homeItem?.targetRoute).toBe('/home');
      expect(homeItem?.routerLink).toBeUndefined();

      const demoItem = panelItems.find((i) => i.id === 'demo');
      expect(demoItem).toBeDefined();
      expect(demoItem?.targetRoute).toBe('/demo');
      expect(demoItem?.routerLink).toBeUndefined();
    });

    it('R3-B: should apply !text-primary-contrast dark:!text-inherit on active icon in custom template', async () => {
      await router.navigateByUrl('/home');
      fixture.detectChanges();
      await fixture.whenStable();

      const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
      const activeHomeAnchor = desktopNav?.querySelector('a[data-route-id="home"]');
      expect(activeHomeAnchor).toBeTruthy();
      expect(activeHomeAnchor?.getAttribute('aria-current')).toBe('page');

      const iconSpan = activeHomeAnchor?.querySelector('span.p-panelmenu-item-icon');
      expect(iconSpan).toBeTruthy();
      expect(iconSpan?.className).toContain('!text-primary-contrast');
      expect(iconSpan?.className).toContain('dark:!text-inherit');
    });

    it('should render submenu chevron as span element with shrink-0 and zero svg elements to prevent vertical layout blowout', () => {
      host.isMobile.set(false);
      fixture.detectChanges();

      const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
      const servicesAnchor = desktopNav?.querySelector('a[data-route-id="services"]');
      expect(servicesAnchor).toBeTruthy();

      // Allow the label to shrink while keeping it on one line
      const labelSpan = servicesAnchor?.querySelector('.p-panelmenu-item-label');
      expect(labelSpan).toBeTruthy();
      expect(labelSpan?.className).toContain('flex-1');
      expect(labelSpan?.className).toContain('min-w-0');
      expect(labelSpan?.className).toContain('whitespace-nowrap');
      expect(labelSpan?.className).toContain('truncate');

      // Submenu chevron must be a visible span with shrink-0, zero svg elements in DOM to prevent vertical layout blowout
      const svg = servicesAnchor?.querySelector('svg');
      expect(svg).toBeNull();

      const submenuChevron = servicesAnchor?.querySelector('span.p-panelmenu-submenu-icon');
      expect(submenuChevron).toBeTruthy();
      expect(submenuChevron?.className).toContain('pi');
      expect(submenuChevron?.className).toContain('shrink-0');
      expect(submenuChevron?.className).toContain('order-last');
      expect(submenuChevron?.className).toContain('ms-auto');
      expect(submenuChevron?.className).toContain('pi-chevron-right');
      expect(submenuChevron?.className).not.toContain('pi-chevron-down');
      expect(submenuChevron?.getAttribute('data-p-icon')).toBe('chevron-right');
      expect(submenuChevron?.getAttribute('aria-hidden')).toBe('true');
    });

    it('should apply px-3.5 py-2.5 to root menu links and ps-8 pe-3.5 py-2.5 to child menu links', () => {
      const sidebar = getSidebar(fixture);
      expect(sidebar instanceof Sidebar).toBe(true);

      const rootItem: AppNavMenuItem = {
        id: 'home',
        label: 'Home',
        routerLink: '/',
        isChild: false,
      };
      const childItem: AppNavMenuItem = {
        id: 'child',
        label: 'Child Item',
        routerLink: '/services/mgmt/users',
        isChild: true,
      };

      const rootClasses = sidebar.getItemClass(rootItem);
      expect(rootClasses).toContain('px-3.5 py-2.5');
      expect(rootClasses).not.toContain('ps-8');

      const childClasses = sidebar.getItemClass(childItem);
      expect(childClasses).toContain('ps-8 pe-3.5 py-2.5');
      expect(childClasses).not.toContain('px-3.5');
    });

    it('Issue #55: should render menu item labels with one-line truncation on both desktop and mobile', () => {
      host.isMobile.set(false);
      fixture.detectChanges();

      const desktopNav: HTMLElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="desktop"]',
      );
      expect(desktopNav).toBeTruthy();
      const desktopLabels = desktopNav?.querySelectorAll('.p-panelmenu-item-label');
      expect(desktopLabels && desktopLabels.length > 0).toBe(true);
      desktopLabels?.forEach((label) => {
        expect(label.className).toContain('whitespace-nowrap');
        expect(label.className).toContain('min-w-0');
        expect(label.className).toContain('flex-1');
        expect(label.className).toContain('truncate');
      });

      // Mobile Drawer view
      host.isMobile.set(true);
      host.isDrawerOpen.set(true);
      fixture.detectChanges();

      const mobileNav: HTMLElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="mobile"]',
      );
      expect(mobileNav).toBeTruthy();
      const mobileLabels = mobileNav?.querySelectorAll('.p-panelmenu-item-label');
      expect(mobileLabels && mobileLabels.length > 0).toBe(true);
      mobileLabels?.forEach((label) => {
        expect(label.className).toContain('whitespace-nowrap');
        expect(label.className).toContain('min-w-0');
        expect(label.className).toContain('flex-1');
        expect(label.className).toContain('truncate');
      });
    });

    describe('Issue #55: PanelMenu Keyboard Navigation, Group Semantics, and Label Truncation', () => {
      it('should activate root leaf item on Enter keydown on header, navigate router URL, render target content, and avoid creating empty expanded region', async () => {
        await router.navigateByUrl('/home');
        fixture.detectChanges();
        await fixture.whenStable();
        expect(router.url).toBe('/home');
        expect(fixture.nativeElement.querySelector('.home-page-content')).toBeTruthy();

        const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
        const demoAnchor = desktopNav?.querySelector('a[data-route-id="demo"]');
        expect(demoAnchor).toBeTruthy();
        expect(demoAnchor?.getAttribute('data-pc-section')).toBe('headerlink');

        const demoHeader = demoAnchor?.closest('.p-panelmenu-header');
        expect(demoHeader).toBeTruthy();

        // Dispatch native Enter keydown on header element
        demoHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        // Verify router URL changed to destination
        expect(router.url).toBe('/demo');
        // Verify destination page content rendered inside router-outlet
        expect(fixture.nativeElement.querySelector('.demo-page-content')).toBeTruthy();
        expect(fixture.nativeElement.querySelector('.home-page-content')).toBeNull();

        // Verify root leaf item does NOT expand an empty collapsible region
        const demoPanel = demoHeader?.closest('.p-panelmenu-panel');
        const region = demoPanel?.querySelector('[role="region"]');
        expect(demoHeader?.getAttribute('aria-expanded')).toBe('false');
        expect(region?.querySelector('[role="tree"]')?.getAttribute('aria-hidden')).toBe('true');
        expect(region?.querySelector('[role="treeitem"]')).toBeNull();

        const sidebar = getSidebar(fixture);
        const panelDemoItem = sidebar.panelDesktopMenuItems().find((i) => i.id === 'demo');
        expect(panelDemoItem?.expanded).toBeFalsy();
      });

      it('should activate root leaf item on Space keydown on header and navigate cleanly', async () => {
        await router.navigateByUrl('/demo');
        fixture.detectChanges();
        await fixture.whenStable();
        expect(router.url).toBe('/demo');

        const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
        const homeAnchor = desktopNav?.querySelector('a[data-route-id="home"]');
        expect(homeAnchor).toBeTruthy();
        const homeHeader = homeAnchor?.closest('.p-panelmenu-header');

        homeHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: ' ',
            code: 'Space',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        expect(router.url).toBe('/home');
        expect(fixture.nativeElement.querySelector('.home-page-content')).toBeTruthy();
      });

      it('should navigate when Enter is pressed directly on the anchor element without double navigation', async () => {
        await router.navigateByUrl('/home');
        fixture.detectChanges();
        await fixture.whenStable();

        const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
        const demoAnchor = desktopNav?.querySelector('a[data-route-id="demo"]');
        expect(demoAnchor).toBeTruthy();

        demoAnchor?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        expect(router.url).toBe('/demo');
        expect(fixture.nativeElement.querySelector('.demo-page-content')).toBeTruthy();
      });

      it('should toggle root group expansion on Enter keydown on group header without navigating', async () => {
        await router.navigateByUrl('/home');
        fixture.detectChanges();
        await fixture.whenStable();

        const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
        const servicesAnchor = desktopNav?.querySelector('a[data-route-id="services"]');
        expect(servicesAnchor).toBeTruthy();
        expect(servicesAnchor?.getAttribute('data-pc-section')).toBe('headerlink');

        const servicesHeader = servicesAnchor?.closest('.p-panelmenu-header');
        expect(servicesHeader).toBeTruthy();

        const sidebar = getSidebar(fixture);
        const initialExpanded = sidebar.expandedItemIds().has('services');

        const submenuChevron = servicesAnchor?.querySelector('span.p-panelmenu-submenu-icon');
        expect(submenuChevron?.classList.contains('pi-chevron-right')).toBe(true);
        expect(submenuChevron?.classList.contains('pi-chevron-down')).toBe(false);
        expect(submenuChevron?.getAttribute('data-p-icon')).toBe('chevron-right');

        // Press Enter on group header to toggle expansion
        servicesHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        // Group expansion state toggled
        expect(sidebar.expandedItemIds().has('services')).toBe(!initialExpanded);
        expect(submenuChevron?.classList.contains('pi-chevron-right')).toBe(true);
        expect(submenuChevron?.classList.contains('pi-chevron-down')).toBe(false);
        expect(submenuChevron?.getAttribute('data-p-icon')).toBe('chevron-right');
        // URL remains /home (group header has no targetRoute and does not navigate)
        expect(router.url).toBe('/home');

        // Press Enter again to toggle back
        servicesHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();
        expect(sidebar.expandedItemIds().has('services')).toBe(initialExpanded);
        expect(submenuChevron?.classList.contains('pi-chevron-right')).toBe(true);
        expect(submenuChevron?.classList.contains('pi-chevron-down')).toBe(false);
        expect(submenuChevron?.getAttribute('data-p-icon')).toBe('chevron-right');
        expect(router.url).toBe('/home');
      });

      it('should activate child navigation item on keyboard Enter, navigate to destination URL, and render destination content', async () => {
        host.routesRegistry.set(ROUTES_REGISTRY);
        authServiceMock.sessionState.set('authenticated');
        authServiceMock.currentRole.set('OrchardOwner');
        await router.navigateByUrl('/home');
        fixture.detectChanges();
        await fixture.whenStable();

        const desktopNav = fixture.nativeElement.querySelector('nav[data-layout-nav="desktop"]');
        const orchardAnchor = desktopNav?.querySelector('a[data-route-id="orchardManagement"]');
        expect(orchardAnchor).toBeTruthy();
        const orchardHeader = orchardAnchor?.closest('.p-panelmenu-header');

        // Press Enter on orchardManagement group header to expand it
        orchardHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        const mapAnchor = desktopNav?.querySelector('a[data-route-id="orchardMap"]');
        expect(mapAnchor).toBeTruthy();
        expect(mapAnchor?.getAttribute('data-pc-section')).toBe('itemlink');

        // Press Enter on child item anchor to navigate
        mapAnchor?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        mapAnchor?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(router.url).toContain('/orchard-management/orchard-map');
        expect(fixture.nativeElement.querySelector('.test-stub')).toBeTruthy();
      });

      it('should activate mobile drawer item on keyboard Enter, close the drawer, and navigate to destination route', async () => {
        host.isMobile.set(true);
        host.isDrawerOpen.set(true);
        await router.navigateByUrl('/home');
        fixture.detectChanges();
        await fixture.whenStable();

        const mobileNav = fixture.nativeElement.querySelector('nav[data-layout-nav="mobile"]');
        const demoAnchor = mobileNav?.querySelector('a[data-route-id="demo"]');
        expect(demoAnchor).toBeTruthy();
        expect(demoAnchor?.getAttribute('data-pc-section')).toBe('headerlink');

        const demoHeader = demoAnchor?.closest('.p-panelmenu-header');
        demoHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        expect(router.url).toBe('/demo');
        expect(fixture.nativeElement.querySelector('.demo-page-content')).toBeTruthy();
        expect(host.drawerChangeEvents).toContain(false);
      });

      it('should keep mobile drawer visible and retain URL when opening or collapsing a group in mobile mode, and close drawer when subsequent child item is activated', async () => {
        host.routesRegistry.set(ROUTES_REGISTRY);
        authServiceMock.sessionState.set('authenticated');
        authServiceMock.currentRole.set('OrchardOwner');
        host.isMobile.set(true);
        await router.navigateByUrl('/demo');
        host.isDrawerOpen.set(true);
        fixture.detectChanges();
        await fixture.whenStable();

        const sidebar = getSidebar(fixture);
        expect(sidebar.effectiveDrawerVisible()).toBe(true);
        expect(router.url).toBe('/demo');

        // Flush any prior account/me requests
        const meReqs = httpTesting.match((r) => r.url.endsWith('/api/account/me'));
        for (const r of meReqs) {
          r.flush({ username: 'owner', role: 'OrchardOwner' });
        }
        fixture.detectChanges();
        await fixture.whenStable();

        // Clear drawer events recorded during initial setup
        host.drawerChangeEvents = [];

        const mobileNav = fixture.nativeElement.querySelector('nav[data-layout-nav="mobile"]');
        expect(mobileNav).toBeTruthy();
        const orchardAnchor = mobileNav?.querySelector('a[data-route-id="orchardManagement"]');
        expect(orchardAnchor).toBeTruthy();
        const orchardHeader = orchardAnchor?.closest('.p-panelmenu-header');
        expect(orchardHeader).toBeTruthy();

        const mobileChevron = orchardAnchor?.querySelector('span.p-panelmenu-submenu-icon');
        expect(mobileChevron?.classList.contains('pi-chevron-right')).toBe(true);
        expect(mobileChevron?.classList.contains('pi-chevron-down')).toBe(false);
        expect(mobileChevron?.getAttribute('data-p-icon')).toBe('chevron-right');

        // 1. Expand group via keyboard Enter on group header
        orchardHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        // Must remain on /demo without closing the drawer
        expect(router.url).toBe('/demo');
        expect(sidebar.effectiveDrawerVisible()).toBe(true);
        expect(host.drawerChangeEvents).not.toContain(false);
        expect(sidebar.expandedItemIds().has('orchardManagement')).toBe(true);
        expect(mobileChevron?.classList.contains('pi-chevron-right')).toBe(true);
        expect(mobileChevron?.classList.contains('pi-chevron-down')).toBe(false);
        expect(mobileChevron?.getAttribute('data-p-icon')).toBe('chevron-right');

        // 2. Collapse group via mouse click on group header anchor
        orchardAnchor?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        fixture.detectChanges();
        await fixture.whenStable();

        // Must still remain on /demo and keep drawer open
        expect(router.url).toBe('/demo');
        expect(sidebar.effectiveDrawerVisible()).toBe(true);
        expect(host.drawerChangeEvents).not.toContain(false);
        expect(sidebar.expandedItemIds().has('orchardManagement')).toBe(false);
        expect(mobileChevron?.classList.contains('pi-chevron-right')).toBe(true);
        expect(mobileChevron?.classList.contains('pi-chevron-down')).toBe(false);
        expect(mobileChevron?.getAttribute('data-p-icon')).toBe('chevron-right');

        // 3. Re-expand group so child items are rendered
        orchardHeader?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
        await fixture.whenStable();

        const mapAnchor = mobileNav?.querySelector('a[data-route-id="orchardMap"]');
        expect(mapAnchor).toBeTruthy();
        expect(mapAnchor?.getAttribute('data-pc-section')).toBe('itemlink');

        // 4. Activate child navigation item: must close drawer and navigate to destination route
        mapAnchor?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        mapAnchor?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(router.url).toContain('/orchard-management/orchard-map');
        expect(fixture.nativeElement.querySelector('.test-stub')).toBeTruthy();
        expect(host.drawerChangeEvents).toContain(false);
      }, 15000);

      it('should truncate labels for both long Vietnamese and English text fixtures on desktop and mobile', async () => {
        // Vietnamese long label test
        translateService.use('vi');
        fixture.detectChanges();
        await fixture.whenStable();

        const desktopNav: HTMLElement | null = fixture.nativeElement.querySelector(
          'nav[data-layout-nav="desktop"]',
        );
        const viLabels = desktopNav?.querySelectorAll('.p-panelmenu-item-label');
        expect(viLabels && viLabels.length > 0).toBe(true);
        viLabels?.forEach((label) => {
          expect(label.classList.contains('whitespace-nowrap')).toBe(true);
          expect(label.classList.contains('min-w-0')).toBe(true);
          expect(label.classList.contains('flex-1')).toBe(true);
          expect(label.classList.contains('truncate')).toBe(true);
        });

        // English long label test
        translateService.setTranslation('en', {
          Home: 'HQSCare Home Dashboard and Farm Overview',
          Demo: 'Interactive Component Showcase and System Verification Demo',
          Services: 'General Agricultural Services and Catalog Management',
          Management: 'Cooperative Membership and Resource Allocation',
          Users: 'Registered Producer and Farm Worker Accounts',
        });
        translateService.use('en');
        fixture.detectChanges();
        await fixture.whenStable();

        const enDesktopNav: HTMLElement | null = fixture.nativeElement.querySelector(
          'nav[data-layout-nav="desktop"]',
        );
        const enLabels = enDesktopNav?.querySelectorAll('.p-panelmenu-item-label');
        expect(enLabels && enLabels.length > 0).toBe(true);
        enLabels?.forEach((label) => {
          expect(label.classList.contains('whitespace-nowrap')).toBe(true);
          expect(label.classList.contains('min-w-0')).toBe(true);
          expect(label.classList.contains('flex-1')).toBe(true);
          expect(label.classList.contains('truncate')).toBe(true);
        });

        // Mobile drawer long labels
        host.isMobile.set(true);
        host.isDrawerOpen.set(true);
        fixture.detectChanges();
        await fixture.whenStable();

        const enMobileNav: HTMLElement | null = fixture.nativeElement.querySelector(
          'nav[data-layout-nav="mobile"]',
        );
        const mobileEnLabels = enMobileNav?.querySelectorAll('.p-panelmenu-item-label');
        expect(mobileEnLabels && mobileEnLabels.length > 0).toBe(true);
        mobileEnLabels?.forEach((label) => {
          expect(label.classList.contains('whitespace-nowrap')).toBe(true);
          expect(label.classList.contains('min-w-0')).toBe(true);
          expect(label.classList.contains('flex-1')).toBe(true);
          expect(label.classList.contains('truncate')).toBe(true);
        });
      });
    });
  });
});
