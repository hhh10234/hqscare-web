import { RouterTestingHarness } from '@angular/router/testing';
import { routeFor } from './route-for';
import { ROUTES_REGISTRY } from './constants/routes.constants';
import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { Component, signal } from '@angular/core';

registerLocaleData(localeVi, 'vi');
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, Routes, TitleStrategy } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { ThemeService } from '@core/theme/theme.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { App } from '@app/app';
import { routes as appRoutes } from '@app/app.routes';
import { AppTitleStrategy } from '../i18n/app-title-strategy';
import { LanguageService } from '../i18n/language.service';
import { authGuard } from './auth.guard';
import { dirtyNavigationGuard } from './dirty-navigation.guard';
import { EXPLICIT_LOGOUT_NAVIGATION } from './utils/logout-navigation.util';

@Component({
  template: '<div class="test-protected">Protected Content</div>',
})
class TestProtectedComponent {}

@Component({ template: '<p>Unsaved form</p>' })
class TestDirtyComponent {
  /**
   * Reports the draft's dirty state to the deactivation guard.
   * @returns {boolean} Whether the fixture has unsaved changes.
   */
  hasUnsavedChanges(): boolean {
    return true;
  }

  /**
   * Rejects ordinary navigation to retain the draft.
   * @returns {boolean} Whether the draft can be discarded.
   */
  confirmDiscardChanges(): boolean {
    return false;
  }
}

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
const viContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/vi.json'), 'utf-8');
const mockTranslations: Record<string, unknown> = JSON.parse(viContent);

describe('Routing Integration & Layout Shell Separation', () => {
  let httpTesting: HttpTestingController;
  let authServiceMock: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    sessionEpoch: ReturnType<typeof signal<number>>;
    currentRole: ReturnType<typeof signal<string | null>>;
    bootstrap: ReturnType<typeof vi.fn>;
    role: ReturnType<typeof signal<string | null>>;
    logout: ReturnType<typeof vi.fn>;
  };
  let resolveBootstrapDeferred!: () => void;
  let bootstrapPromise!: Promise<void>;
  let notifyBootstrapCalled!: () => void;
  let bootstrapCalledPromise!: Promise<void>;

  const wildcardIndex = appRoutes.findIndex((r) => r.path === '**');
  const integrationTestRoutes: Routes = [
    ...(wildcardIndex !== -1 ? appRoutes.slice(0, wildcardIndex) : appRoutes),
    {
      path: 'test-protected',
      component: TestProtectedComponent,
      canActivate: [authGuard],
      data: { routeItem: { protected: true, path: 'test-protected', title: 'Protected' } },
    },
    {
      path: 'test-dirty',
      component: TestDirtyComponent,
      canActivate: [authGuard],
      canDeactivate: [dirtyNavigationGuard],
      data: { routeItem: { protected: true, path: 'test-dirty', title: 'Draft' } },
    },
    ...(wildcardIndex !== -1 ? appRoutes.slice(wildcardIndex) : []),
  ];

  function resetBootstrapDeferred() {
    bootstrapPromise = new Promise<void>((resolve) => {
      resolveBootstrapDeferred = resolve;
    });
    bootstrapCalledPromise = new Promise<void>((resolve) => {
      notifyBootstrapCalled = resolve;
    });
  }

  function flushPendingTranslations() {
    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const meReqs = httpTesting.match((r) => r.url.endsWith('/api/account/me'));
    for (const r of meReqs) {
      r.flush({ username: 'testuser', role: 'OrchardOwner' });
    }
  }

  beforeAll(async () => {
    await import('@features/auth/login/login');
    await import('../../layout/app-layout');
  });

  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.lang = 'vi';

    resetBootstrapDeferred();

    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      sessionEpoch: signal<number>(1),
      currentRole: signal<string | null>(null),
      bootstrap: vi.fn().mockImplementation(() => {
        if (notifyBootstrapCalled) {
          notifyBootstrapCalled();
        }
        return bootstrapPromise;
      }),
      role: signal<string | null>(null),
      logout: vi.fn().mockResolvedValue(undefined),
    };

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
        provideRouter(integrationTestRoutes),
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
        { provide: AuthService, useValue: authServiceMock },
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
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.inject(LanguageService).init();
    TestBed.inject(ThemeService).init();
    flushPendingTranslations();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    flushPendingTranslations();
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it.each(['OrchardOwner', 'CooperativeRepresentative'])(
    'protects ordinary navigation and exits a dirty form on explicit logout for %s',
    async (role) => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.currentRole.set(role);
      authServiceMock.role.set(role);
      const confirmDiscard = vi.spyOn(TestDirtyComponent.prototype, 'confirmDiscardChanges');
      confirmDiscard.mockClear();
      fixture.detectChanges();
      expect(await router.navigateByUrl('/test-dirty')).toBe(true);

      expect(await router.navigateByUrl('/home')).toBe(false);
      expect(confirmDiscard).toHaveBeenCalledTimes(1);
      expect(await router.navigateByUrl('/auth/login', { info: EXPLICIT_LOGOUT_NAVIGATION })).toBe(
        false,
      );
      expect(confirmDiscard).toHaveBeenCalledTimes(2);

      authServiceMock.sessionState.set('anonymous');
      authServiceMock.currentRole.set(null);
      authServiceMock.role.set(null);
      expect(await router.navigateByUrl('/auth/login')).toBe(false);
      expect(confirmDiscard).toHaveBeenCalledTimes(3);
      expect(
        await router.navigateByUrl('/auth/login?returnUrl=%2Fhome', {
          info: EXPLICIT_LOGOUT_NAVIGATION,
        }),
      ).toBe(false);
      expect(confirmDiscard).toHaveBeenCalledTimes(4);

      expect(await router.navigateByUrl('/auth/login', { info: EXPLICIT_LOGOUT_NAVIGATION })).toBe(
        true,
      );
      expect(confirmDiscard).toHaveBeenCalledTimes(4);
      expect(router.url).toBe('/auth/login');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-login form')).not.toBeNull();
    },
  );

  it('should redirect anonymous root "/" navigation to "/auth/login", unmount AppLayout, render Login directly under router-outlet, and maintain singleton p-toast', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    // 1. Single global toast in App root DOM
    const toasts = fixture.nativeElement.querySelectorAll('p-toast');
    expect(toasts).toHaveLength(1);

    // 2. Redirected to /auth/login
    expect(router.url).toBe('/auth/login');

    // 3. AppLayout is NOT mounted
    expect(fixture.nativeElement.querySelector('app-layout')).toBeNull();
    expect(fixture.nativeElement.querySelector('header.layout-header')).toBeNull();

    // 4. Login component is rendered directly under root router-outlet
    const login = fixture.nativeElement.querySelector('app-login');
    expect(login).toBeTruthy();
  });

  it('should maintain exactly one global p-toast and mount AppLayout on "/home" with Landing content inside <main>', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    // 1. Single global toast in App root DOM
    const toasts = fixture.nativeElement.querySelectorAll('p-toast');
    expect(toasts).toHaveLength(1);

    // 2. AppLayout is mounted
    const layout = fixture.nativeElement.querySelector('app-layout');
    expect(layout).toBeTruthy();

    const header = fixture.nativeElement.querySelector('header.layout-header');
    expect(header).toBeTruthy();

    // 3. Landing component is rendered inside <main class="layout-content">
    const mainContent = fixture.nativeElement.querySelector('main.layout-content');
    expect(mainContent).toBeTruthy();

    const landing = mainContent?.querySelector('app-landing');
    expect(landing).toBeTruthy();
  });

  it('should unmount AppLayout on transition to "/auth/login" and display toast in DOM from MessageService outside layout', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const messageService = TestBed.inject(MessageService);

    // Start at Home
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-layout')).toBeTruthy();

    // Navigate to non-layout auth route: /auth/login
    await router.navigateByUrl('/auth/login');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    // 1. AppLayout must be completely unmounted
    expect(fixture.nativeElement.querySelector('app-layout')).toBeNull();
    expect(fixture.nativeElement.querySelector('header.layout-header')).toBeNull();

    // 2. Login component is rendered directly under root router-outlet
    const login = fixture.nativeElement.querySelector('app-login');
    expect(login).toBeTruthy();

    // 3. Exactly one p-toast persists in root App
    const toasts = fixture.nativeElement.querySelectorAll('p-toast');
    expect(toasts).toHaveLength(1);

    // 4. Toast works on non-layout auth route via MessageService
    messageService.add({
      severity: 'success',
      summary: 'Thông báo auth',
      detail: 'Kiểm tra toast ngoài layout',
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const toastMessage = fixture.nativeElement.querySelector('.p-toast-message');
    expect(toastMessage).toBeTruthy();
    expect(toastMessage?.textContent).toContain('Thông báo auth');
  });

  it('should remount AppLayout seamlessly on transition from "/auth/login" to "/home" with single global toast preserved', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    // 1. Go to /auth/login (no layout)
    await router.navigateByUrl('/auth/login');
    fixture.detectChanges();
    flushPendingTranslations();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('app-layout')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-login')).toBeTruthy();

    // 2. Transition to /home (shell layout page)
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    flushPendingTranslations();
    fixture.detectChanges();
    await fixture.whenStable();

    // 3. AppLayout is remounted
    const layout = fixture.nativeElement.querySelector('app-layout');
    expect(layout).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-login')).toBeNull();

    const mainContent = fixture.nativeElement.querySelector('main.layout-content');
    expect(mainContent?.querySelector('app-landing')).toBeTruthy();

    // 4. Exactly one p-toast remains in the entire DOM
    const toasts = fixture.nativeElement.querySelectorAll('p-toast');
    expect(toasts).toHaveLength(1);
  });

  it('should update document title through AppTitleStrategy on route transitions', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const titleService = TestBed.inject(Title);

    // 1. Layout route: Home
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    // Home title matches brand
    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');

    // 2. Non-layout auth route: Login (addresses R3)
    await router.navigateByUrl('/auth/login');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    expect(titleService.getTitle()).toBe('Đăng nhập - HQSCare');

    // 4. Standalone error route: 404 (addresses R3)
    await router.navigateByUrl('/duong-dan-khong-ton-tai');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    expect(titleService.getTitle()).toBe('404 - Không tìm thấy trang - HQSCare');

    // 5. Transition back to layout route: Home (verify title reverts correctly)
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    fixture.detectChanges();

    expect(titleService.getTitle()).toBe('Trang chủ - HQSCare');
  });

  it('should hold guard settlement when sessionState is checking and resolve to /auth/login when anonymous', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    // Initial state: checking (bootstrap in progress)
    authServiceMock.sessionState.set('checking');
    resetBootstrapDeferred();

    // Trigger navigation to /auth/login (protected by guestGuard)
    let navigationFinished = false;
    const navPromise = router.navigateByUrl('/auth/login').then((result) => {
      navigationFinished = true;
      return result;
    });

    fixture.detectChanges();
    await bootstrapCalledPromise;
    await Promise.resolve();

    // Guard must still be awaiting settlement
    expect(authServiceMock.bootstrap).toHaveBeenCalled();
    expect(navigationFinished).toBe(false);
    expect(router.getCurrentNavigation()?.extractedUrl.toString()).toBe('/auth/login');
    expect(router.url).not.toBe('/auth/login');
    expect(fixture.nativeElement.querySelector('app-login')).toBeNull();

    // Settle to anonymous
    authServiceMock.sessionState.set('anonymous');
    resolveBootstrapDeferred();

    const success = await navPromise;
    expect(navigationFinished).toBe(true);
    expect(success).toBe(true);
    expect(router.url).toBe('/auth/login');

    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('app-login')).toBeTruthy();
  });

  it('should redirect authenticated user away from guest-only /auth/login to "/home" after settlement', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    // Establish a non-root starting page so that redirection to '/home' can be definitively proved
    await router.navigateByUrl('/404');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();
    expect(router.url).toBe('/404');

    authServiceMock.sessionState.set('checking');
    resetBootstrapDeferred();

    let navigationFinished = false;
    const navPromise = router.navigateByUrl('/auth/login').then((result) => {
      navigationFinished = true;
      return result;
    });

    fixture.detectChanges();
    await bootstrapCalledPromise;
    await Promise.resolve();

    // Guard must still be awaiting settlement
    expect(authServiceMock.bootstrap).toHaveBeenCalled();
    expect(navigationFinished).toBe(false);
    expect(router.getCurrentNavigation()?.extractedUrl.toString()).toBe('/auth/login');
    expect(router.url).toBe('/404');
    expect(fixture.nativeElement.querySelector('app-login')).toBeNull();

    // Settle to authenticated
    authServiceMock.sessionState.set('authenticated');
    resolveBootstrapDeferred();

    const success = await navPromise;
    expect(navigationFinished).toBe(true);
    expect(success).toBe(true);
    expect(router.url).toBe('/home');

    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('app-layout')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-login')).toBeNull();
  });

  it('should protect /auth/forgot-password and /auth/reset-password with guestGuard, redirecting authenticated users to /home', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    authServiceMock.sessionState.set('authenticated');

    await router.navigateByUrl('/auth/forgot-password');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(router.url).toBe('/home');

    await router.navigateByUrl('/auth/reset-password');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(router.url).toBe('/home');
  });

  it('should redirect anonymous user from protected route to /auth/login with sanitized returnUrl after settlement', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    authServiceMock.sessionState.set('checking');
    resetBootstrapDeferred();

    let navigationFinished = false;
    const navPromise = router.navigateByUrl('/test-protected').then((result) => {
      navigationFinished = true;
      return result;
    });

    fixture.detectChanges();
    await bootstrapCalledPromise;
    await Promise.resolve();

    // Guard must still be awaiting settlement
    expect(authServiceMock.bootstrap).toHaveBeenCalled();
    expect(navigationFinished).toBe(false);
    expect(router.getCurrentNavigation()?.extractedUrl.toString()).toBe('/test-protected');
    expect(router.url).not.toBe('/test-protected');
    expect(fixture.nativeElement.querySelector('.test-protected')).toBeNull();

    // Settle to anonymous
    authServiceMock.sessionState.set('anonymous');
    resolveBootstrapDeferred();

    const success = await navPromise;
    expect(navigationFinished).toBe(true);
    expect(success).toBe(true);
    expect(router.url).toBe('/auth/login?returnUrl=%2Ftest-protected');

    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.test-protected')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-login')).toBeTruthy();
  });

  it('should redirect legacy "/login?returnUrl=%2Fdemo" to "/auth/login?returnUrl=%2Fdemo" with query params preserved and AppLayout unmounted', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/home');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();

    expect(fixture.nativeElement.querySelector('app-layout')).toBeTruthy();

    await router.navigateByUrl('/login?returnUrl=%2Fdemo');
    fixture.detectChanges();
    await fixture.whenStable();
    flushPendingTranslations();

    expect(router.url).toBe('/auth/login?returnUrl=%2Fdemo');
    expect(fixture.nativeElement.querySelector('app-layout')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-login')).toBeTruthy();
  });

  it('should allow authenticated user access to protected route after settlement', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    authServiceMock.sessionState.set('checking');
    resetBootstrapDeferred();

    let navigationFinished = false;
    const navPromise = router.navigateByUrl('/test-protected').then((result) => {
      navigationFinished = true;
      return result;
    });

    fixture.detectChanges();
    await bootstrapCalledPromise;
    await Promise.resolve();

    // Guard must still be awaiting settlement
    expect(authServiceMock.bootstrap).toHaveBeenCalled();
    expect(navigationFinished).toBe(false);
    expect(router.getCurrentNavigation()?.extractedUrl.toString()).toBe('/test-protected');
    expect(fixture.nativeElement.querySelector('.test-protected')).toBeNull();

    // Settle to authenticated
    authServiceMock.sessionState.set('authenticated');
    resolveBootstrapDeferred();

    const success = await navPromise;
    expect(navigationFinished).toBe(true);
    expect(success).toBe(true);
    expect(router.url).toBe('/test-protected');

    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.test-protected')).toBeTruthy();
  });
});

describe('UC-010–013 actual guard metadata', () => {
  it('rejects orchard URLs for owners and allows catalog read routes', async () => {
    const registry = ROUTES_REGISTRY;
    const fixtureRoutes: Routes = [
      registry.orchards,
      registry.orchardRegister,
      registry.orchardDetail,
      registry.fruitTypes,
      registry.varieties,
      registry.units,
      registry.forbidden,
    ].map((item) =>
      routeFor(item, { loadComponent: () => Promise.resolve(TestProtectedComponent) }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter(fixtureRoutes),
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            role: signal('OrchardOwner'),
            bootstrap: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    });
    const harness = await RouterTestingHarness.create('/403');
    const router = TestBed.inject(Router);
    for (const url of [
      '/member-orchards',
      '/member-orchards/register',
      '/member-orchards/11111111-1111-4111-8111-111111111111',
    ]) {
      await harness.navigateByUrl(url);
      expect(router.url).toBe('/403');
    }
    for (const url of ['/catalogs/fruit-types', '/catalogs/varieties', '/catalogs/units']) {
      await harness.navigateByUrl(url);
      expect(router.url).toBe(url);
    }
  });
});

describe('FE-01 actual lazy catalog route', () => {
  it('loads the production page and retains registry identity and actual guards', async () => {
    const { INPUT_PRODUCTS_ROUTES } =
      await import('@features/input-products/input-products.routes');
    const route = INPUT_PRODUCTS_ROUTES.find(
      (item) => item.path === ROUTES_REGISTRY.inputProducts.path,
    );
    expect(INPUT_PRODUCTS_ROUTES).toHaveLength(1);
    expect(route?.path).toBe('input-products');
    expect(route?.data?.['routeItem']).toBe(ROUTES_REGISTRY.inputProducts);
    expect(route?.data?.['roles']).toBe(ROUTES_REGISTRY.inputProducts.role);
    expect(route?.canActivate).toContain(authGuard);
    const { InputProductList } = await import('@features/input-products/list/input-product-list');
    const loader = route?.loadComponent;
    if (!loader) throw new Error('Missing catalog loader');
    expect(await TestBed.runInInjectionContext(() => loader())).toBe(InputProductList);
  });
  it.each(['CooperativeRepresentative', 'OrchardOwner', 'Admin', null])(
    'checks deep-link access for role %s with the real guard',
    async (role) => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            routeFor(ROUTES_REGISTRY.inputProducts, {
              loadComponent: () => Promise.resolve(TestProtectedComponent),
            }),
            routeFor(ROUTES_REGISTRY.forbidden, {
              loadComponent: () => Promise.resolve(TestProtectedComponent),
            }),
            routeFor(ROUTES_REGISTRY.login, {
              loadComponent: () => Promise.resolve(TestProtectedComponent),
            }),
          ]),
          {
            provide: AuthService,
            useValue: {
              sessionState: signal(role ? 'authenticated' : 'anonymous'),
              role: signal(role),
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
        ],
      });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/input-products');
      const url = TestBed.inject(Router).url;
      expect(url).toBe(
        role === 'Admin'
          ? '/403'
          : role
            ? '/input-products'
            : '/auth/login?returnUrl=%2Finput-products',
      );
    },
  );
});

describe.each([
  ROUTES_REGISTRY.inputCampaignCoordination,
  ROUTES_REGISTRY.inputCampaignPurchase,
  ROUTES_REGISTRY.inputCampaignAllocations,
])('FE-01 actual cooperative guard $path', (item) => {
  it.each(['CooperativeRepresentative', 'OrchardOwner', 'Admin', null])(
    'checks cooperative deep-link access for role %s',
    async (role) => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            routeFor(item, {
              loadComponent: () => Promise.resolve(TestProtectedComponent),
            }),
            routeFor(ROUTES_REGISTRY.forbidden, {
              loadComponent: () => Promise.resolve(TestProtectedComponent),
            }),
            routeFor(ROUTES_REGISTRY.login, {
              loadComponent: () => Promise.resolve(TestProtectedComponent),
            }),
          ]),
          {
            provide: AuthService,
            useValue: {
              sessionState: signal(role ? 'authenticated' : 'anonymous'),
              role: signal(role),
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
        ],
      });
      const harness = await RouterTestingHarness.create();
      const target = item.router.replace(':id', '11111111-1111-4111-8111-111111111111');
      await harness.navigateByUrl(target);
      const url = TestBed.inject(Router).url;
      expect(url).toBe(
        role === 'CooperativeRepresentative'
          ? target
          : role
            ? '/403'
            : '/auth/login?returnUrl=' + encodeURIComponent(target),
      );
    },
  );
});
