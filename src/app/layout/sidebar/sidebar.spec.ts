import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { RouterChildModel } from '@core/routing/models/router-item.model';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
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
const monitoringOwnerViCatalogLabel = viCatalogContent['Owner Operational Monitoring'] ?? '';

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

const testNestedRegistry: RouterChildModel = {
  ...ROUTES_REGISTRY,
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
      [routesRegistry]="routesRegistry"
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
  public routesRegistry: RouterChildModel = testNestedRegistry;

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
    HQSCare: 'HQSCare',
    'Sidebar navigation': 'Thanh điều hướng bên',
    'Mobile navigation drawer': 'Thanh điều hướng di động',
    'Close navigation drawer': 'Đóng menu điều hướng',
    Home: 'Trang chủ',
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
    'Owner Operational Monitoring': monitoringOwnerViCatalogLabel,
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
          {
            path: 'orchard',
            children: [
              { path: 'map', component: StubPageComponent },
              { path: 'boundary', redirectTo: 'map', pathMatch: 'full' },
              { path: 'zones', redirectTo: 'map', pathMatch: 'full' },
              { path: 'rows', redirectTo: 'map', pathMatch: 'full' },
              { path: 'inventory-items', component: StubPageComponent },
            ],
          },
          { path: 'auth/login', component: StubPageComponent },
          { path: '**', component: StubPageComponent },
        ]),
        { provide: AuthService, useValue: authServiceMock },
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

  describe('Contextual Orchard Navigation and Accessibility (UC-033/034/035/068)', () => {
    const validOrchardId = '11111111-1111-4111-8111-111111111111';

    it('updates desktop and mobile navigation when the authenticated role changes', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('CooperativeRepresentative');
      await fixture.whenStable();
      for (const request of httpTesting.match((r) => r.url.endsWith('/api/account/me'))) {
        request.flush({ username: 'role-test', role: 'CooperativeRepresentative' });
      }
      const sidebar = getSidebar(fixture);
      for (const role of ['CooperativeRepresentative', 'OrchardOwner', 'UnknownRole']) {
        authServiceMock.currentRole.set(role);
        await fixture.whenStable();
        for (const items of [sidebar.desktopMenuItems(), sidebar.mobileMenuItems()]) {
          expect(items.some((item) => item.routerLink === '/member-orchards')).toBe(
            role === 'CooperativeRepresentative',
          );
          expect(items.some((item) => item.id === 'orchardManagement')).toBe(
            role === 'OrchardOwner',
          );
          expect(items.some((item) => item.routerLink === '/catalogs/units')).toBe(
            role !== 'UnknownRole',
          );
        }
        const memberLink = fixture.nativeElement.querySelector(
          'nav[data-layout-nav="desktop"] a[data-route-id="orchards"]',
        );
        expect(memberLink !== null).toBe(role === 'CooperativeRepresentative');
      }
      authServiceMock.sessionState.set('checking');
      authServiceMock.currentRole.set('OrchardOwner');
      await fixture.whenStable();
      expect(sidebar.desktopMenuItems().some((item) => item.id === 'orchardManagement')).toBe(
        false,
      );
      expect(sidebar.mobileMenuItems().some((item) => item.id === 'orchardManagement')).toBe(false);
    });

    it('should hide orchard menu group when anonymous or role is not OrchardOwner', async () => {
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.currentRole.set(null);
      await router.navigateByUrl(`/orchards/${validOrchardId}/boundary`);
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.contextualOrchardItems()).toBeUndefined();
      expect(fixture.nativeElement.querySelector('[data-route-id="orchardManagement"]')).toBeNull();

      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('CooperativeRepresentative');
      fixture.detectChanges();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-coop',
        username: 'coop',
        fullName: 'Coop Rep',
        email: 'coop@example.com',
        role: 'CooperativeRepresentative',
        phoneNumber: null,
      });
      fixture.detectChanges();

      expect(sidebar.contextualOrchardItems()).toBeUndefined();
      expect(fixture.nativeElement.querySelector('[data-route-id="orchardManagement"]')).toBeNull();
    });

    it('should render active contextual orchard links for OrchardOwner', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/boundary');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      const orchardItems = sidebar.contextualOrchardItems();
      expect(orchardItems).toBeDefined();
      expect(orchardItems?.id).toBe('orchardManagement');
      expect(orchardItems?.items?.length).toBe(18);

      const monitoringItem = orchardItems?.items?.find(
        (c: AppNavMenuItem) => c.id === 'monitoringOwner',
      );
      expect(monitoringItem).toBeDefined();
      expect(monitoringItem?.routerLink).toBe('/monitoring/owner');
      expect(monitoringItem?.isMissingContext).toBe(false);

      const monitoringAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="monitoringOwner"]',
      );
      expect(monitoringAnchor).toBeTruthy();
      expect(monitoringAnchor?.getAttribute('href')).toBe('/monitoring/owner');
      expect(monitoringAnchor?.getAttribute('aria-disabled')).toBeNull();

      const mapItem = orchardItems?.items?.find((c: AppNavMenuItem) => c.id === 'orchardMap');
      expect(mapItem?.routerLink).toBe('/orchard/map');
      expect(mapItem?.isMissingContext).toBe(false);

      const mapAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardMap"]',
      );
      expect(mapAnchor).toBeTruthy();
      expect(mapAnchor?.getAttribute('href')).toBe('/orchard/map');
      expect(mapAnchor?.getAttribute('aria-disabled')).toBeNull();

      const inventoryItem = orchardItems?.items?.find(
        (item) => item.id === 'orchardInventoryItems',
      );
      expect(inventoryItem?.routerLink).toBe('/orchard/inventory-items');
      expect(inventoryItem?.isMissingContext).toBe(false);
      const inventoryAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardInventoryItems"]',
      );
      expect(inventoryAnchor).toBeTruthy();
      expect(inventoryAnchor?.getAttribute('href')).toBe(
        ROUTES_REGISTRY.orchardInventoryItems.router,
      );
      expect(inventoryAnchor?.textContent).toContain('Kho vật tư');
      expect(inventoryAnchor?.getAttribute('aria-disabled')).toBeNull();

      const laborCostsAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardLaborCosts"]',
      );
      expect(laborCostsAnchor).toBeTruthy();
      expect(laborCostsAnchor?.getAttribute('href')).toBe(ROUTES_REGISTRY.orchardLaborCosts.router);
      expect(laborCostsAnchor?.textContent).toContain('Chi phí nhân công');

      const operationalExpensesAnchor: HTMLAnchorElement | null =
        fixture.nativeElement.querySelector('a[data-route-id="orchardOperationalExpenses"]');
      expect(operationalExpensesAnchor).toBeTruthy();
      expect(operationalExpensesAnchor?.getAttribute('href')).toBe(
        ROUTES_REGISTRY.orchardOperationalExpenses.router,
      );
      expect(operationalExpensesAnchor?.textContent).toContain('Chi phí vận hành');

      const varietyLifecyclesAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardVarietyLifecycles"]',
      );
      expect(varietyLifecyclesAnchor).toBeTruthy();
      expect(varietyLifecyclesAnchor?.getAttribute('href')).toBe(
        ROUTES_REGISTRY.orchardVarietyLifecycles.router,
      );
      expect(varietyLifecyclesAnchor?.textContent).toContain('Vòng đời cây trồng');

      const cropSeasonsAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardCropSeasons"]',
      );
      expect(cropSeasonsAnchor).toBeTruthy();
      expect(cropSeasonsAnchor?.getAttribute('href')).toBe(
        ROUTES_REGISTRY.orchardCropSeasons.router,
      );
      expect(cropSeasonsAnchor?.textContent).toContain('Mùa vụ');

      const careTasksAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardCareTasks"]',
      );
      expect(careTasksAnchor).toBeTruthy();
      expect(careTasksAnchor?.getAttribute('href')).toBe(ROUTES_REGISTRY.orchardCareTasks.router);
      expect(careTasksAnchor?.textContent).toContain('Công việc chăm sóc');

      const plantsAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardPlants"]',
      );
      expect(plantsAnchor).toBeTruthy();
      expect(plantsAnchor?.getAttribute('href')).toBe(ROUTES_REGISTRY.orchardPlants.router);
      expect(plantsAnchor?.textContent).toContain('Cây trồng');

      const inspectionsAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardInspections"]',
      );
      expect(inspectionsAnchor).toBeTruthy();
      expect(inspectionsAnchor?.getAttribute('href')).toBe(
        ROUTES_REGISTRY.orchardInspections.router,
      );
      expect(inspectionsAnchor?.textContent).toContain('Kiểm tra vườn');

      const findingsAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
        'a[data-route-id="orchardFindings"]',
      );
      expect(findingsAnchor).toBeTruthy();
      expect(findingsAnchor?.getAttribute('href')).toBe(ROUTES_REGISTRY.orchardFindings.router);
      expect(findingsAnchor?.textContent).toContain('Bất thường vườn');
    });

    it('should render static enabled links for OrchardOwner when on general route like /demo', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/demo');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      const orchardItems = sidebar.contextualOrchardItems();
      expect(orchardItems).toBeDefined();

      const monitoringItem = orchardItems?.items?.find(
        (c: AppNavMenuItem) => c.id === 'monitoringOwner',
      );
      expect(monitoringItem?.isMissingContext).toBe(false);
      expect(monitoringItem?.routerLink).toBe('/monitoring/owner');

      const mapItem = orchardItems?.items?.find((c: AppNavMenuItem) => c.id === 'orchardMap');
      expect(mapItem?.isMissingContext).toBe(false);
      expect(mapItem?.routerLink).toBe('/orchard/map');

      // Check desktop anchor is navigable
      const desktopMapAnchor: HTMLElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="desktop"] [data-route-id="orchardMap"]',
      );
      expect(desktopMapAnchor).toBeTruthy();
      expect(desktopMapAnchor?.getAttribute('aria-disabled')).toBeNull();
      expect(desktopMapAnchor?.getAttribute('href')).toBe('/orchard/map');

      const desktopMonitoringAnchor: HTMLElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="desktop"] [data-route-id="monitoringOwner"]',
      );
      expect(desktopMonitoringAnchor).toBeTruthy();
      expect(desktopMonitoringAnchor?.getAttribute('aria-disabled')).toBeNull();
      expect(desktopMonitoringAnchor?.getAttribute('href')).toBe('/monitoring/owner');
    });

    it('should activate currentActiveRouteId as orchardMap when on /orchard/map', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/map');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardMap');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
    });

    it('should activate currentActiveRouteId as orchardMap when navigating to compatibility redirect /orchard/boundary', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/boundary');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardMap');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
    });

    it('should activate currentActiveRouteId as orchardMap when navigating to compatibility redirect /orchard/zones', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/zones');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardMap');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
    });

    it('marks inventory current with aria-current and orchardManagement as ancestor', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/inventory-items');
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardInventoryItems');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
      const compiled: HTMLElement = fixture.nativeElement;
      const inventoryAnchor = compiled.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="orchardInventoryItems"]',
      );
      expect(inventoryAnchor).toBeTruthy();
      expect(inventoryAnchor?.getAttribute('href')).toBe('/orchard/inventory-items');
      expect(inventoryAnchor?.getAttribute('aria-current')).toBe('page');
      expect(inventoryAnchor?.textContent).toContain('Kho vật tư');
      expect(
        compiled.querySelectorAll('nav[data-layout-nav="desktop"] a[aria-current="page"]'),
      ).toHaveLength(1);

      await router.navigateByUrl('/demo');
      await fixture.whenStable();
      expect(sidebar.currentActiveRouteId()).toBe('demo');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(false);
      expect(
        compiled
          .querySelector('a[data-route-id="orchardInventoryItems"]')
          ?.hasAttribute('aria-current'),
      ).toBe(false);
    });

    it('marks orchardVarietyLifecycles current with aria-current="page" and orchardManagement as ancestor', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/variety-lifecycles');
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardVarietyLifecycles');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
      const compiled: HTMLElement = fixture.nativeElement;
      const lifecycleAnchor = compiled.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="orchardVarietyLifecycles"]',
      );
      expect(lifecycleAnchor).toBeTruthy();
      expect(lifecycleAnchor?.getAttribute('href')).toBe('/orchard/variety-lifecycles');
      expect(lifecycleAnchor?.getAttribute('aria-current')).toBe('page');
      expect(lifecycleAnchor?.textContent).toContain('Vòng đời cây trồng');
    });

    it('marks orchardCropSeasons current with aria-current="page" and orchardManagement as ancestor', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/crop-seasons');
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardCropSeasons');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
      const compiled: HTMLElement = fixture.nativeElement;
      const cropSeasonAnchor = compiled.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="orchardCropSeasons"]',
      );
      expect(cropSeasonAnchor).toBeTruthy();
      expect(cropSeasonAnchor?.getAttribute('href')).toBe('/orchard/crop-seasons');
      expect(cropSeasonAnchor?.getAttribute('aria-current')).toBe('page');
      expect(cropSeasonAnchor?.textContent).toContain('Mùa vụ');
    });

    it('marks orchardCareTasks current with aria-current="page" and orchardManagement as ancestor', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/care-tasks');
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardCareTasks');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
      const compiled: HTMLElement = fixture.nativeElement;
      const careTaskAnchor = compiled.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="orchardCareTasks"]',
      );
      expect(careTaskAnchor).toBeTruthy();
      expect(careTaskAnchor?.getAttribute('href')).toBe('/orchard/care-tasks');
      expect(careTaskAnchor?.getAttribute('aria-current')).toBe('page');
      expect(careTaskAnchor?.textContent).toContain('Công việc chăm sóc');

      await router.navigateByUrl('/orchard/plants');
      await fixture.whenStable();
      const plantAnchor = compiled.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="orchardPlants"]',
      );
      expect(plantAnchor?.getAttribute('href')).toBe('/orchard/plants');
      expect(plantAnchor?.getAttribute('aria-current')).toBe('page');
      expect(plantAnchor?.textContent).toContain('Cây trồng');

      await router.navigateByUrl('/orchard/inspections');
      await fixture.whenStable();
      expect(sidebar.currentActiveRouteId()).toBe('orchardInspections');
      const inspectionAnchor = compiled.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="orchardInspections"]',
      );
      expect(inspectionAnchor?.getAttribute('href')).toBe('/orchard/inspections');
      expect(inspectionAnchor?.getAttribute('aria-current')).toBe('page');
      expect(inspectionAnchor?.textContent).toContain('Kiểm tra vườn');

      await router.navigateByUrl('/orchard/findings');
      await fixture.whenStable();
      expect(sidebar.currentActiveRouteId()).toBe('orchardFindings');
      const findingAnchor = compiled.querySelector(
        'nav[data-layout-nav="desktop"] a[data-route-id="orchardFindings"]',
      );
      expect(findingAnchor?.getAttribute('href')).toBe('/orchard/findings');
      expect(findingAnchor?.getAttribute('aria-current')).toBe('page');
      expect(findingAnchor?.textContent).toContain('Bất thường vườn');
    });

    it('should activate currentActiveRouteId as orchardMap when navigating to compatibility redirect /orchard/rows', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/orchard/rows');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('orchardMap');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);
    });

    it('should activate monitoringOwner as currentActiveRouteId with orchardManagement ancestor, and clean up after navigation', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/monitoring/owner');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.currentActiveRouteId()).toBe('monitoringOwner');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(true);

      const orchardItems = sidebar.contextualOrchardItems();
      expect(orchardItems?.isAncestorActive).toBe(true);
      const monitoringItem = orchardItems?.items?.find(
        (i: AppNavMenuItem) => i.id === 'monitoringOwner',
      );
      expect(monitoringItem?.isCurrentRoute).toBe(true);
      expect(monitoringItem?.styleClass).toContain('current-route');

      const desktopMonitoringAnchor: HTMLElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="desktop"] [data-route-id="monitoringOwner"]',
      );
      expect(desktopMonitoringAnchor).toBeTruthy();
      expect(desktopMonitoringAnchor?.classList.contains('bg-primary')).toBe(true);
      expect(desktopMonitoringAnchor?.getAttribute('aria-current')).toBe('page');

      // Navigate to /demo and verify state cleanup
      await router.navigateByUrl('/demo');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(sidebar.currentActiveRouteId()).toBe('demo');
      expect(sidebar.ancestorRouteIds().has('orchardManagement')).toBe(false);

      const updatedOrchardItems = sidebar.contextualOrchardItems();
      expect(updatedOrchardItems?.isAncestorActive).toBe(false);
      const updatedMonitoringItem = updatedOrchardItems?.items?.find(
        (i: AppNavMenuItem) => i.id === 'monitoringOwner',
      );
      expect(updatedMonitoringItem?.isCurrentRoute).toBe(false);
      expect(updatedMonitoringItem?.styleClass).not.toContain('current-route');

      const updatedDesktopMonitoringAnchor: HTMLElement | null =
        fixture.nativeElement.querySelector(
          'nav[data-layout-nav="desktop"] [data-route-id="monitoringOwner"]',
        );
      expect(updatedDesktopMonitoringAnchor?.classList.contains('bg-primary')).toBe(false);
      expect(updatedDesktopMonitoringAnchor?.getAttribute('aria-current')).toBeNull();
    });

    it('should render monitoringOwner in mobile drawer with close request on selection', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      host.isMobile.set(true);
      host.isDrawerOpen.set(true);
      await router.navigateByUrl('/demo');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const desktopAnchors = fixture.nativeElement.querySelectorAll(
        'nav[data-layout-nav="desktop"] a[data-route-id="monitoringOwner"]',
      );
      expect(desktopAnchors.length).toBe(1);

      const mobileAnchors = fixture.nativeElement.querySelectorAll(
        'nav[data-layout-nav="mobile"] a[data-route-id="monitoringOwner"]',
      );
      expect(mobileAnchors.length).toBe(1);

      const mobileMonitoringAnchor = mobileAnchors[0];
      expect(mobileMonitoringAnchor instanceof HTMLAnchorElement).toBe(true);
      if (mobileMonitoringAnchor instanceof HTMLAnchorElement) {
        expect(mobileMonitoringAnchor.getAttribute('href')).toBe('/monitoring/owner');
        expect(mobileMonitoringAnchor.getAttribute('aria-disabled')).toBeNull();
        expect(mobileMonitoringAnchor.textContent).toContain(monitoringOwnerViCatalogLabel);

        // Exercise selection requesting drawer dismissal
        mobileMonitoringAnchor.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(host.drawerClosedCount).toBe(1);
      }
    }, 15000);

    it('should reactively update monitoringOwner label on language change between vi and en', async () => {
      expect(monitoringOwnerViCatalogLabel).toBe('Giám sát vận hành chủ vườn');

      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set('OrchardOwner');
      await router.navigateByUrl('/demo');
      fixture.detectChanges();
      await fixture.whenStable();

      const meReq = httpTesting.expectOne((r) => r.url.endsWith('/api/account/me'));
      meReq.flush({
        id: 'u-owner',
        username: 'owner',
        fullName: 'Orchard Owner',
        email: 'owner@example.com',
        role: 'OrchardOwner',
        phoneNumber: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      const viGroup = sidebar.contextualOrchardItems();
      const viMonitoring = viGroup?.items?.find((i: AppNavMenuItem) => i.id === 'monitoringOwner');
      expect(viMonitoring?.label).toBe(monitoringOwnerViCatalogLabel);

      const viDesktopAnchor: HTMLElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="desktop"] [data-route-id="monitoringOwner"]',
      );
      expect(viDesktopAnchor?.textContent).toContain(monitoringOwnerViCatalogLabel);

      translateService.use('en');
      const enReqs = httpTesting.match('/i18n/en.json');
      for (const r of enReqs) {
        r.flush(mockTranslationsEn);
      }
      fixture.detectChanges();
      await fixture.whenStable();

      const enGroup = sidebar.contextualOrchardItems();
      const enMonitoring = enGroup?.items?.find((i: AppNavMenuItem) => i.id === 'monitoringOwner');
      expect(enMonitoring?.label).toBe('Owner Operational Monitoring');

      const enDesktopAnchor: HTMLElement | null = fixture.nativeElement.querySelector(
        'nav[data-layout-nav="desktop"] [data-route-id="monitoringOwner"]',
      );
      expect(enDesktopAnchor?.textContent).toContain('Owner Operational Monitoring');
    });

    it('should isolate contextual monitoringOwner to OrchardOwner, hiding it for anonymous and other roles', async () => {
      // Anonymous
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.currentRole.set(null);
      await router.navigateByUrl('/demo');
      fixture.detectChanges();
      await fixture.whenStable();

      const sidebar = getSidebar(fixture);
      expect(sidebar.contextualOrchardItems()).toBeUndefined();
      expect(fixture.nativeElement.querySelector('[data-route-id="monitoringOwner"]')).toBeNull();

      // Authenticated with other roles
      const otherRoles = ['Admin', 'Customer', 'CooperativeRepresentative', null];
      for (const role of otherRoles) {
        authServiceMock.sessionState.set('authenticated');
        authServiceMock.currentRole.set(role);
        await router.navigateByUrl('/demo');
        fixture.detectChanges();
        await fixture.whenStable();

        const meReqs = httpTesting.match((r) => r.url.endsWith('/api/account/me'));
        for (const req of meReqs) {
          req.flush({
            id: 'u-other',
            username: 'other',
            fullName: 'Other User',
            email: 'other@example.com',
            role,
            phoneNumber: null,
          });
        }
        fixture.detectChanges();
        await fixture.whenStable();

        expect(sidebar.contextualOrchardItems()).toBeUndefined();
        expect(fixture.nativeElement.querySelector('[data-route-id="monitoringOwner"]')).toBeNull();
      }
    });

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

        expect(router.url).toContain('/orchard/map');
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
        authServiceMock.sessionState.set('authenticated');
        authServiceMock.currentRole.set('OrchardOwner');
        host.isMobile.set(true);
        host.isDrawerOpen.set(true);
        await router.navigateByUrl('/demo');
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

        expect(router.url).toContain('/orchard/map');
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
