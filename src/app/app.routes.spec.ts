import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, Routes, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { LanguageService } from '@core/i18n/language.service';
import { authGuard } from '@core/routing/auth.guard';
import { guestGuard } from '@core/routing/guest.guard';
import { RouterItemModel } from '@core/routing/models/router-item.model';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { ThemeService } from '@core/theme/theme.service';
import { AUTH_ROUTES } from '@features/auth/auth.routes';
import { ORCHARD_ROUTES } from '@features/orchard/orchard.routes';
import { WORKER_PORTAL_ROUTES } from '@features/worker-portal/worker-portal.routes';
import { WorkerPortalShell } from '@features/worker-portal/worker-portal-shell';
import { Login } from '@features/auth/login/login';
import { Forbidden } from '@features/forbidden/forbidden';
import { NotFound } from '@features/not-found/not-found';
import { Demo } from '@features/demo/demo';
import { OrchardMapWorkspaceComponent } from '@features/orchard/workspace/orchard-map-workspace';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { routes } from './app.routes';
import { AppLayout } from './layout/app-layout';

registerLocaleData(localeVi, 'vi');

interface FlattenedLeafRoute {
  path: string | undefined;
  canonicalUrl: string;
  title: unknown;
  data: Route['data'];
  canActivate: Route['canActivate'];
  loadComponent: unknown;
  route: Route;
}

interface TechnicalRoute {
  type: 'shell-layout' | 'lazy-delegate' | 'wildcard' | 'redirect';
  path: string | undefined;
  canonicalUrl?: string;
  route: Route;
}

const ALLOWED_REDIRECT_PATHS = new Set([
  '',
  'auth',
  'login',
  'orchard/boundary',
  'orchard/zones',
  'orchard/rows',
]);
const ALLOWED_REDIRECT_KEYS = new Set(['path', 'pathMatch', 'redirectTo']);
const ALLOWED_SHELL_KEYS = new Set(['path', 'loadComponent', 'children']);

interface ResolvedRouteTree {
  leaves: FlattenedLeafRoute[];
  technicalRoutes: TechnicalRoute[];
}

interface TraversalSharedState {
  shellCount: number;
}

function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === 'function';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isRoutes(value: unknown): value is Routes {
  return Array.isArray(value);
}

async function resolveRouteTree(
  routeList: Routes,
  parentSegments: string[] = [],
  seenRedirectPaths: Set<string> = new Set<string>(),
  structuralDepth = 0,
  sharedState: TraversalSharedState = { shellCount: 0 },
): Promise<ResolvedRouteTree> {
  const leaves: FlattenedLeafRoute[] = [];
  const technicalRoutes: TechnicalRoute[] = [];

  for (const r of routeList) {
    if (r.path === '**') {
      if (
        r.children ||
        r.loadChildren ||
        r.loadComponent ||
        r.component ||
        r.title ||
        r.data ||
        r.canActivate ||
        r.providers
      ) {
        throw new Error('Wildcard route carries unauthorized metadata, children, or handlers');
      }
      technicalRoutes.push({ type: 'wildcard', path: r.path, route: r });
      continue;
    }

    if (r.children) {
      if (r.component) {
        throw new Error(
          'Eager shell layout route is no longer allowed: shell must use lazy loadComponent',
        );
      }
      if (parentSegments.length > 0) {
        throw new Error(
          `Shell layout route must only be declared at top-level, found parentSegments='${parentSegments.join('/')}'`,
        );
      }
      if (structuralDepth > 0) {
        throw new Error(
          `Shell layout route must only be declared at top-level, found structuralDepth=${structuralDepth}`,
        );
      }
      if (r.path !== '') {
        throw new Error(
          `Unauthorized route with children: only AppLayout shell is allowed to have children, found path='${r.path}'`,
        );
      }
      const shellLoader = r.loadComponent;
      if (!isFunction(shellLoader)) {
        throw new Error(
          `Unauthorized route with children: only AppLayout shell is allowed to have children, found path='${r.path}'`,
        );
      }
      if (sharedState.shellCount > 0 || technicalRoutes.some((t) => t.type === 'shell-layout')) {
        throw new Error('Duplicate shell layout route: only one shell layout route is allowed');
      }
      const unauthorizedShellKeys = Object.keys(r).filter((k) => !ALLOWED_SHELL_KEYS.has(k));
      if (unauthorizedShellKeys.length > 0) {
        throw new Error(
          `Shell layout route carries unauthorized title, data, guards, or loaders: ${unauthorizedShellKeys.join(', ')}`,
        );
      }

      const loadedResult = shellLoader();
      const loaded = loadedResult instanceof Promise ? await loadedResult : loadedResult;
      const resolved = isRecord(loaded) && 'AppLayout' in loaded ? loaded['AppLayout'] : loaded;
      if (resolved !== AppLayout) {
        throw new Error('Shell layout route loadComponent must resolve to AppLayout');
      }

      sharedState.shellCount++;
      technicalRoutes.push({ type: 'shell-layout', path: r.path, route: r });
      const segs = r.path ? [...parentSegments, r.path] : parentSegments;
      const sub = await resolveRouteTree(
        r.children,
        segs,
        seenRedirectPaths,
        structuralDepth + 1,
        sharedState,
      );
      leaves.push(...sub.leaves);
      technicalRoutes.push(...sub.technicalRoutes);
      continue;
    }

    if (r.loadChildren) {
      if (
        r.component ||
        r.children ||
        r.title ||
        r.data ||
        r.canActivate ||
        r.loadComponent ||
        r.providers
      ) {
        throw new Error(
          'Lazy delegate route carries unauthorized component, children, title, data, guards, or loadComponent',
        );
      }
      technicalRoutes.push({ type: 'lazy-delegate', path: r.path, route: r });
      let childRoutes: Routes = [];
      if (isFunction(r.loadChildren)) {
        const loadedResult = r.loadChildren();
        const loaded = loadedResult instanceof Promise ? await loadedResult : loadedResult;
        if (isRoutes(loaded)) {
          childRoutes = loaded;
        } else if (isRecord(loaded)) {
          for (const key of Object.keys(loaded)) {
            const val = loaded[key];
            if (isRoutes(val)) {
              childRoutes = val;
              break;
            }
          }
        }
      }
      const segs = r.path ? [...parentSegments, r.path] : parentSegments;
      const sub = await resolveRouteTree(
        childRoutes,
        segs,
        seenRedirectPaths,
        structuralDepth + 1,
        sharedState,
      );
      leaves.push(...sub.leaves);
      technicalRoutes.push(...sub.technicalRoutes);
      continue;
    }

    if (r.redirectTo !== undefined) {
      if (parentSegments.length > 0) {
        throw new Error(
          `Unauthorized nested redirect route: path='${r.path}' must only be declared at top-level, found parentSegments='${parentSegments.join('/')}'`,
        );
      }
      const isRootAuthAlias =
        structuralDepth === 1 &&
        routeList === AUTH_ROUTES &&
        (r === AUTH_ROUTES[0] || r === AUTH_ROUTES[4]);

      const isOrchardRedirect =
        structuralDepth === 2 &&
        routeList === ORCHARD_ROUTES &&
        ((r.path === 'orchard/boundary' &&
          r.redirectTo === `${ROUTES_REGISTRY.orchardMap.router}?mode=boundary`) ||
          (r.path === 'orchard/zones' &&
            r.redirectTo === `${ROUTES_REGISTRY.orchardMap.router}?mode=zones`) ||
          (r.path === 'orchard/rows' &&
            r.redirectTo === `${ROUTES_REGISTRY.orchardMap.router}?mode=rows`));

      if (structuralDepth > 0 && !isRootAuthAlias && !isOrchardRedirect) {
        throw new Error(
          `Unauthorized nested redirect route: path='${r.path}' must only be declared at top-level, found structuralDepth=${structuralDepth}`,
        );
      }
      if (r.path === undefined || !ALLOWED_REDIRECT_PATHS.has(r.path)) {
        throw new Error(
          `Unauthorized redirect route: path='${r.path}' is not in ALLOWED_REDIRECT_PATHS whitelist`,
        );
      }
      if (seenRedirectPaths.has(r.path)) {
        throw new Error(`Duplicate redirect route: path='${r.path}' appears more than once`);
      }
      seenRedirectPaths.add(r.path);

      if (r.pathMatch !== 'full') {
        throw new Error(`Redirect route '${r.path}' must specify pathMatch: 'full'`);
      }
      const unauthorizedKeys = Object.keys(r).filter((k) => !ALLOWED_REDIRECT_KEYS.has(k));
      if (unauthorizedKeys.length > 0) {
        throw new Error(
          `Redirect route '${r.path}' carries unauthorized properties or executable metadata: ${unauthorizedKeys.join(', ')}`,
        );
      }
      if (typeof r.redirectTo !== 'string' && typeof r.redirectTo !== 'function') {
        throw new Error(`Redirect route '${r.path}' redirectTo must be string or RedirectFunction`);
      }
      technicalRoutes.push({
        type: 'redirect',
        path: r.path,
        canonicalUrl: r.path ? '/' + r.path : '/',
        route: r,
      });
      continue;
    }

    if (r.children) {
      throw new Error(
        `Unauthorized route with children: only AppLayout shell is allowed to have children, found path='${r.path}'`,
      );
    }

    if (r.loadComponent) {
      if (r.children || r.loadChildren || r.component || r.redirectTo) {
        throw new Error('Leaf route carries unauthorized children, component, or redirectTo');
      }
      const fullSegments = r.path ? [...parentSegments, r.path] : parentSegments;
      const canonicalUrl = '/' + fullSegments.filter(Boolean).join('/');
      leaves.push({
        path: r.path,
        canonicalUrl,
        title: r.title,
        data: r.data,
        canActivate: r.canActivate,
        loadComponent: r.loadComponent,
        route: r,
      });
      continue;
    }

    throw new Error(`Unrecognized route in tree: path=${r.path}`);
  }

  return { leaves, technicalRoutes };
}

describe('AppRoutes', () => {
  let httpTesting: HttpTestingController;
  let httpTestingInitialized = false;
  let authServiceMock: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    sessionEpoch: ReturnType<typeof signal<number>>;
    currentRole: ReturnType<typeof signal<string | null>>;
    bootstrap: ReturnType<typeof vi.fn>;
    role: ReturnType<typeof signal<string | null>>;
  };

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
      login: 'Đăng nhập',
      forbidden: '403 - Bị từ chối truy cập',
      notFound: 'Không tìm thấy trang',
    },
    landing: {
      welcome: 'Chào mừng bạn đến với {{brand}}',
      viewDemo: 'Xem trang mẫu',
    },
    notFound: {
      title: '404 - Không tìm thấy trang',
      message: 'Đường dẫn bạn yêu cầu không tồn tại hoặc đã được di chuyển.',
      backHome: 'Về trang chủ',
    },
    forbidden: {
      title: '403 - Bị từ chối truy cập',
      message: 'Bạn không có quyền truy cập vào trang này.',
      backHome: 'Về trang chủ',
    },
    auth: {
      login: {
        title: 'Đăng nhập',
        subtitle: 'Nhập thông tin tài khoản',
        username: 'Tên đăng nhập',
        password: 'Mật khẩu',
        submit: 'Đăng nhập',
        loggingIn: 'Đang đăng nhập...',
        usernameRequired: 'Nhập tên đăng nhập',
        passwordRequired: 'Nhập mật khẩu',
      },
    },
    demo: {
      counter: { label: 'Số lần bấm: {{count}}', increment: 'Tăng' },
      card: { title: 'Trình diễn Component PrimeNG', description: 'Kiểm chứng' },
      select: { placeholder: 'Chọn thành phố' },
      toggle: { label: 'Kích hoạt tính năng' },
      toast: { button: 'Hiển thị', summary: 'Thành công', detail: 'OK' },
      aria: { citySelect: 'Chọn thành phố', featureToggle: 'Bật/tắt' },
      cities: { hn: 'Hà Nội', hcm: 'Hồ Chí Minh', dn: 'Đà Nẵng' },
      layer: { test: 'Kiểm thử Layer', control: 'Đối chứng Layer' },
      date: { sample: 'Hôm nay: {{date}}' },
      number: { sample: 'Số: {{val}}' },
    },
  };

  beforeEach(() => {
    httpTestingInitialized = false;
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

    class MockResizeObserver {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);

    const mockRole = signal<string | null>(null);
    authServiceMock = {
      sessionState: signal<SessionState>('anonymous'),
      sessionEpoch: signal<number>(1),
      currentRole: mockRole,
      bootstrap: vi.fn().mockResolvedValue(undefined),
      role: mockRole,
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes, withRouterConfig({ canceledNavigationResolution: 'computed' })),
        providePrimeNG(),
        MessageService,
        LanguageService,
        ThemeService,
        { provide: AuthService, useValue: authServiceMock },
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

    httpTesting = TestBed.inject(HttpTestingController);
    httpTestingInitialized = true;
    TestBed.inject(LanguageService).init();
    TestBed.inject(ThemeService).init();
    const initReqs = httpTesting.match('/i18n/vi.json');
    for (const r of initReqs) {
      r.flush(mockTranslations);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    try {
      if (httpTestingInitialized) {
        const reqs = httpTesting.match('/i18n/vi.json');
        for (const r of reqs) {
          r.flush(mockTranslations);
        }
        const meReqs = httpTesting.match((r) => r.url.endsWith('/api/account/me'));
        for (const r of meReqs) {
          r.flush({ username: 'testuser', role: 'OrchardOwner' });
        }
        const dashReqs = httpTesting.match((r) => r.url.includes('/api/dashboards/'));
        for (const r of dashReqs) {
          r.flush({});
        }
        httpTesting.verify();
      }
    } finally {
      httpTestingInitialized = false;
      TestBed.resetTestingModule();
    }
  });

  it('should recursively resolve route tree and wire every item in ROUTES_REGISTRY exactly once with matching metadata, canonical URL, and identity', async () => {
    const registryItems: RouterItemModel[] = Object.values(ROUTES_REGISTRY);
    const { leaves, technicalRoutes } = await resolveRouteTree(routes);

    // 1. Coverage 1-1: Exact count of leaves must match registry
    expect(leaves).toHaveLength(registryItems.length);

    // 2. Invariants for each registry item
    for (const item of registryItems) {
      const matchedLeaves = leaves.filter((l) => l.data?.['routeItem'] === item);
      expect(matchedLeaves).toHaveLength(1);

      const leaf = matchedLeaves[0];
      // Canonical URL matched
      expect(leaf.canonicalUrl).toBe(item.router);
      if (item === ROUTES_REGISTRY.home) {
        expect(leaf.canonicalUrl).toBe('/home');
      }
      if (item === ROUTES_REGISTRY.inputProducts) {
        const { InputProductList } =
          await import('@features/input-products/list/input-product-list');
        const load = leaf.route.loadComponent;
        if (!load) throw new Error('Missing shared product catalog loader');
        expect(await TestBed.runInInjectionContext(() => load())).toBe(InputProductList);
      }
      // Identity preservation (exact reference)
      expect(leaf.data?.['routeItem']).toBe(item);
      // Title concordance
      expect(leaf.title).toBe(item.title);

      // Guard concordance
      if (item.protected) {
        expect(leaf.canActivate).toContain(authGuard);
        if (item.role !== undefined) {
          expect(leaf.data?.['roles']).toEqual(item.role);
        }
      } else if (item.guestOnly) {
        expect(leaf.canActivate).toContain(guestGuard);
      } else {
        expect(leaf.canActivate).toBeUndefined();
      }
    }

    // 3. Technical routes: shell layout, lazy delegates, wildcard, and redirects
    expect(technicalRoutes.length).toBeGreaterThan(0);
    const redirectRoutes = technicalRoutes.filter((t) => t.type === 'redirect');
    expect(redirectRoutes).toHaveLength(ALLOWED_REDIRECT_PATHS.size);
    const redirectPaths = redirectRoutes.map((r) => r.path);
    expect(new Set(redirectPaths)).toEqual(ALLOWED_REDIRECT_PATHS);

    // Verify each allowed redirect path appears exactly once
    for (const expectedPath of ALLOWED_REDIRECT_PATHS) {
      const matched = redirectRoutes.filter((r) => r.path === expectedPath);
      expect(matched).toHaveLength(1);
    }

    for (const tech of technicalRoutes) {
      // Must not carry title, auth guard, data, or providers (no implicit auth or titles on shells/mounts)
      expect(tech.route.title).toBeUndefined();
      expect(tech.route.canActivate).toBeUndefined();
      expect(tech.route.data).toBeUndefined();
      expect(tech.route.providers).toBeUndefined();

      if (tech.type === 'shell-layout') {
        expect(tech.route.path).toBe('');
        expect(tech.route.component).toBeUndefined();
        expect(tech.route.loadComponent).toBeDefined();
        const techShellLoader = tech.route.loadComponent;
        if (!isFunction(techShellLoader)) {
          throw new Error('Shell layout route loadComponent must be a function');
        }
        const loadedResult = techShellLoader();
        const loaded = loadedResult instanceof Promise ? await loadedResult : loadedResult;
        const resolved = isRecord(loaded) && 'AppLayout' in loaded ? loaded['AppLayout'] : loaded;
        expect(resolved).toBe(AppLayout);
        expect(Object.keys(tech.route).sort()).toEqual(
          ['path', 'loadComponent', 'children'].sort(),
        );
      } else if (tech.type === 'lazy-delegate') {
        expect(tech.route.path).toBe('');
        expect(tech.route.loadChildren).toBeDefined();
      } else if (tech.type === 'wildcard') {
        expect(tech.route.path).toBe('**');
        expect(tech.route.redirectTo).toBe(ROUTES_REGISTRY.notFound.router);
      } else if (tech.type === 'redirect') {
        expect(tech.canonicalUrl).toBe(tech.path ? '/' + tech.path : '/');
        expect(tech.route.pathMatch).toBe('full');
        expect(tech.route.children).toBeUndefined();
        expect(Object.keys(tech.route).sort()).toEqual(['path', 'pathMatch', 'redirectTo'].sort());
        expect(
          typeof tech.route.redirectTo === 'string' || typeof tech.route.redirectTo === 'function',
        ).toBe(true);
      }
    }
  });

  it('should reject non-whitelisted routes, wrapper routes with children, or unauthorized technical metadata', async () => {
    // 1. Unauthorized wrapper route with children (matching Navigator mutant nav-12)
    const treeWithUnauthorizedWrapper: Routes = [
      {
        path: '',
        title: 'nav.login',
        data: { forbiddenTechnicalMetadata: true },
        children: routes,
      },
    ];
    await expect(resolveRouteTree(treeWithUnauthorizedWrapper)).rejects.toThrow(
      /Unauthorized route with children/,
    );

    // 2. Shell layout carrying unauthorized title or data
    const treeWithShellMetadata: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        title: 'nav.home',
        children: [],
      },
    ];
    await expect(resolveRouteTree(treeWithShellMetadata)).rejects.toThrow(
      /Shell layout route carries unauthorized title, data, guards, or loaders/,
    );

    // 2a. Eager shell layout route is rejected
    const treeWithEagerShell: Routes = [
      {
        path: '',
        component: AppLayout,
        children: [],
      },
    ];
    await expect(resolveRouteTree(treeWithEagerShell)).rejects.toThrow(
      /Eager shell layout route is no longer allowed: shell must use lazy loadComponent/,
    );

    // 2b. Shell layout loadComponent resolves to invalid component
    const treeWithInvalidShellComponent: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(NotFound),
        children: [],
      },
    ];
    await expect(resolveRouteTree(treeWithInvalidShellComponent)).rejects.toThrow(
      /Shell layout route loadComponent must resolve to AppLayout/,
    );

    // 2c. Duplicate shell layout route
    const treeWithDuplicateShell: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        children: [],
      },
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        children: [],
      },
    ];
    await expect(resolveRouteTree(treeWithDuplicateShell)).rejects.toThrow(
      /Duplicate shell layout route: only one shell layout route is allowed/,
    );

    // 2d. Nested shell layout route (not at top-level)
    const nestedShellRoute: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        children: [],
      },
    ];
    await expect(resolveRouteTree(nestedShellRoute, ['nested'])).rejects.toThrow(
      /Shell layout route must only be declared at top-level, found parentSegments='nested'/,
    );

    // 2e. Shell route with unauthorized non-empty path
    const shellWithNonEmptyPath: Routes = [
      {
        path: 'shell',
        loadComponent: () => Promise.resolve(AppLayout),
        children: [],
      },
    ];
    await expect(resolveRouteTree(shellWithNonEmptyPath)).rejects.toThrow(
      /Unauthorized route with children: only AppLayout shell is allowed to have children, found path='shell'/,
    );

    // 2d-1. Actual nested shell layout route with empty path inside children
    const treeWithNestedEmptyShell: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        children: [
          {
            path: '',
            loadComponent: () => Promise.resolve(AppLayout),
            children: [],
          },
        ],
      },
    ];
    await expect(resolveRouteTree(treeWithNestedEmptyShell)).rejects.toThrow(
      /Shell layout route must only be declared at top-level/,
    );

    // 2d-2. Duplicate shell layout across lazy delegate
    const treeWithDuplicateShellInDelegate: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        children: [],
      },
      {
        path: '',
        loadChildren: () =>
          Promise.resolve([
            {
              path: '',
              loadComponent: () => Promise.resolve(AppLayout),
              children: [],
            },
          ]),
      },
    ];
    await expect(resolveRouteTree(treeWithDuplicateShellInDelegate)).rejects.toThrow(
      /Shell layout route must only be declared at top-level|Duplicate shell layout route/,
    );

    // 2f. Shell layout route carrying forbidden empty redirectTo
    const shellWithForbiddenEmptyRedirect: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        redirectTo: '',
        children: [],
      },
    ];
    await expect(resolveRouteTree(shellWithForbiddenEmptyRedirect)).rejects.toThrow(
      /Shell layout route carries unauthorized title, data, guards, or loaders:.*redirectTo/,
    );

    // 2g. Shell layout route carrying forbidden guards (canMatch, canActivateChild)
    const shellWithForbiddenGuards: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        canMatch: [() => true],
        canActivateChild: [() => true],
        children: [],
      },
    ];
    await expect(resolveRouteTree(shellWithForbiddenGuards)).rejects.toThrow(
      /Shell layout route carries unauthorized title, data, guards, or loaders:.*canMatch/,
    );

    // 3. Lazy delegate carrying unauthorized data
    const treeWithLazyMetadata: Routes = [
      {
        path: '',
        data: { test: true },
        loadChildren: () => Promise.resolve([]),
      },
    ];
    await expect(resolveRouteTree(treeWithLazyMetadata)).rejects.toThrow(
      /Lazy delegate route carries unauthorized/,
    );

    // 4. Unauthorized redirect path outside whitelist
    const treeWithUnwhitelistedRedirect: Routes = [
      {
        path: 'extra',
        pathMatch: 'full',
        redirectTo: '/auth/login',
      },
    ];
    await expect(resolveRouteTree(treeWithUnwhitelistedRedirect)).rejects.toThrow(
      /Unauthorized redirect route: path='extra' is not in ALLOWED_REDIRECT_PATHS whitelist/,
    );

    // 5. Redirect route missing pathMatch: 'full'
    const treeWithMissingPathMatch: Routes = [
      {
        path: 'login',
        redirectTo: '/auth/login',
      },
    ];
    await expect(resolveRouteTree(treeWithMissingPathMatch)).rejects.toThrow(
      /must specify pathMatch: 'full'/,
    );

    // 5b. Root redirect route missing pathMatch: 'full'
    const rootRedirectMissingPathMatch: Routes = [
      {
        path: '',
        redirectTo: '/auth/login',
      },
    ];
    await expect(resolveRouteTree(rootRedirectMissingPathMatch)).rejects.toThrow(
      /Redirect route '' must specify pathMatch: 'full'/,
    );

    // 6. Redirect route carrying unauthorized metadata (data/title/guards)
    const treeWithRedirectMetadata: Routes = [
      {
        path: 'login',
        pathMatch: 'full',
        redirectTo: '/auth/login',
        title: 'nav.login',
      },
    ];
    await expect(resolveRouteTree(treeWithRedirectMetadata)).rejects.toThrow(
      /carries unauthorized properties or executable metadata: title/,
    );

    // 6b. Root redirect route carrying unauthorized metadata
    const rootRedirectWithMetadata: Routes = [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: '/auth/login',
        title: 'Root',
      },
    ];
    await expect(resolveRouteTree(rootRedirectWithMetadata)).rejects.toThrow(
      /carries unauthorized properties or executable metadata: title/,
    );

    // 7. Redirect route at nested location (parentSegments not empty)
    const nestedRedirectRoute: Routes = [
      {
        path: 'login',
        pathMatch: 'full',
        redirectTo: '/auth/login',
      },
    ];
    await expect(resolveRouteTree(nestedRedirectRoute, ['nested'])).rejects.toThrow(
      /Unauthorized nested redirect route: path='login' must only be declared at top-level/,
    );

    // 7b. Redirect route at nested empty-path location (structuralDepth > 0)
    const nestedEmptyRedirectRoute: Routes = [
      {
        path: '',
        loadComponent: () => Promise.resolve(AppLayout),
        children: [
          {
            path: '',
            pathMatch: 'full',
            redirectTo: '/auth/login',
          },
        ],
      },
    ];
    await expect(resolveRouteTree(nestedEmptyRedirectRoute)).rejects.toThrow(
      /Unauthorized nested redirect route/,
    );

    // 7c. Arbitrary empty delegate with cloned alias rejected (not exact AUTH_ROUTES identity)
    const arbitraryDelegateWithClonedAlias: Routes = [
      {
        path: '',
        loadChildren: () =>
          Promise.resolve([
            {
              path: 'auth',
              pathMatch: 'full',
              redirectTo: '/auth/login',
            },
          ]),
      },
    ];
    await expect(resolveRouteTree(arbitraryDelegateWithClonedAlias)).rejects.toThrow(
      /Unauthorized nested redirect route: path='auth' must only be declared at top-level, found structuralDepth=1/,
    );

    // 7d. Nested AUTH_ROUTES delegate under non-root empty delegate rejected (structuralDepth > 1)
    const nestedAuthDelegateRoute: Routes = [
      {
        path: '',
        loadChildren: () =>
          Promise.resolve([
            {
              path: '',
              loadChildren: () => Promise.resolve(AUTH_ROUTES),
            },
          ]),
      },
    ];
    await expect(resolveRouteTree(nestedAuthDelegateRoute)).rejects.toThrow(
      /Unauthorized nested redirect route: path='auth' must only be declared at top-level, found structuralDepth=2/,
    );

    // 7e. URL-prefixed AUTH_ROUTES delegate rejected (parentSegments not empty)
    const urlPrefixedAuthDelegateRoute: Routes = [
      {
        path: 'auth-prefix',
        loadChildren: () => Promise.resolve(AUTH_ROUTES),
      },
    ];
    await expect(resolveRouteTree(urlPrefixedAuthDelegateRoute)).rejects.toThrow(
      /Unauthorized nested redirect route: path='auth' must only be declared at top-level, found parentSegments='auth-prefix'/,
    );

    // 8. Redirect route carrying providers or executable metadata
    const redirectWithProviders: Routes = [
      {
        path: 'auth',
        pathMatch: 'full',
        redirectTo: '/auth/login',
        providers: [{ provide: 'UnapprovedRedirectProvider', useValue: true }],
      },
    ];
    await expect(resolveRouteTree(redirectWithProviders)).rejects.toThrow(
      /carries unauthorized properties or executable metadata: providers/,
    );

    // 9. Duplicate redirect route with the same path
    const duplicateRedirectRoutes: Routes = [
      {
        path: 'login',
        pathMatch: 'full',
        redirectTo: '/auth/login',
      },
      {
        path: 'login',
        pathMatch: 'full',
        redirectTo: '/auth/login',
      },
    ];
    await expect(resolveRouteTree(duplicateRedirectRoutes)).rejects.toThrow(
      /Duplicate redirect route: path='login' appears more than once/,
    );

    // 10. Redirect route carrying canMatch or resolve handler
    const redirectWithCanMatch: Routes = [
      {
        path: 'login',
        pathMatch: 'full',
        redirectTo: '/auth/login',
        canMatch: [() => true],
      },
    ];
    await expect(resolveRouteTree(redirectWithCanMatch)).rejects.toThrow(
      /carries unauthorized properties or executable metadata: canMatch/,
    );
  });

  it('should redirect root URL / to /auth/login and render Login component', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/', Login);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Login);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/auth/login');
  });

  it('should navigate to Landing via loadChildren on /home inside AppLayout', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/home');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(AppLayout);
    const landingEl = harness.routeNativeElement?.querySelector('app-landing');
    expect(landingEl).toBeTruthy();
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/home');
  });

  it('should lazy load Demo component inside AppLayout when navigating to /demo', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/demo');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    await harness.fixture.whenStable();

    expect(component).toBeInstanceOf(AppLayout);
    const demoEl = harness.routeNativeElement?.querySelector('app-demo');
    expect(demoEl).toBeTruthy();
    expect(Demo).toBeDefined();
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/demo');
  });

  it('should lazy load Login component when navigating to /auth/login', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/auth/login', Login);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Login);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/auth/login');
  });

  it('should fall through to /404 when navigating to /auth/register', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/auth/register', NotFound);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(NotFound);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/404');
  });

  it('should redirect /auth to /auth/login and preserve query params and fragment', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/auth?returnUrl=%2Fdemo#top', Login);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Login);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/auth/login?returnUrl=%2Fdemo#top');
  });

  it('should redirect backward-compatible /login to /auth/login and preserve query params and fragment', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(
      '/login?returnUrl=%2Fdemo%3Ffoo%3Dbar#section',
      Login,
    );

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Login);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/auth/login?returnUrl=%2Fdemo%3Ffoo%3Dbar#section');
  });

  it('should fall through to /404 when navigating to /register', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/register', NotFound);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(NotFound);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/404');
  });

  it('should not redirect and fall through to /404 for invalid subpath /auth/unknown due to pathMatch full', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/auth/unknown', NotFound);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(NotFound);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/404');
  });

  it('should not redirect and fall through to /404 for invalid subpath /login/extra due to pathMatch full', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/login/extra', NotFound);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(NotFound);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/404');
  });

  it('should not redirect and fall through to /404 for invalid subpath /register/step2 due to pathMatch full', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/register/step2', NotFound);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(NotFound);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/404');
  });

  it('should lazy load Forbidden component when navigating to /403', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/403', Forbidden);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Forbidden);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/403');
  });

  it('should redirect unknown route to /404 and render NotFound component', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/duong-dan-khong-ton-tai', NotFound);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(NotFound);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/404');

    const link: HTMLAnchorElement | null =
      harness.routeNativeElement?.querySelector('a#back-home-button') ?? null;
    expect(link).toBeTruthy();
    expect(link?.getAttribute('href')).toBe(ROUTES_REGISTRY.home.router);
  });

  it('should redirect anonymous user navigating to orchard boundary to /auth/login with canonical returnUrl', async () => {
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/boundary', Login);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Login);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/auth/login?returnUrl=%2Forchard%2Fmap%3Fmode%3Dboundary');
  });

  it('should redirect unauthorized role navigating to orchard boundary to /403', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/boundary', Forbidden);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Forbidden);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/403');
  });

  it('should permit OrchardOwner navigating to legacy orchard boundary redirecting to /orchard/map?mode=boundary', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/boundary');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = httpTesting.expectOne({
      method: 'GET',
      url: '/api/orchardmap?Layers=Boundary',
    });
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
      orchardCode: 'ORCH-01',
      orchardName: 'Orchard One',
      hasBoundary: false,
      boundary: null,
      zones: [],
      rows: [],
      positions: [],
      status: 'Active',
      truncatedLayers: [],
    });

    expect(component).toBeInstanceOf(AppLayout);
    expect(OrchardMapWorkspaceComponent).toBeDefined();
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/orchard/map?mode=boundary');
  });

  it('should permit OrchardOwner navigating to legacy orchard zones redirecting to /orchard/map?mode=zones', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/zones');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = httpTesting.expectOne({
      method: 'GET',
      url: '/api/orchardmap?Layers=Boundary',
    });
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
      orchardCode: 'ORCH-01',
      orchardName: 'Orchard One',
      hasBoundary: false,
      boundary: null,
      zones: [],
      rows: [],
      positions: [],
      status: 'Active',
      truncatedLayers: [],
    });

    expect(component).toBeInstanceOf(AppLayout);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/orchard/map?mode=zones');
  });

  it('should permit OrchardOwner navigating to legacy orchard rows redirecting to /orchard/map?mode=rows', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/rows');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = httpTesting.expectOne({
      method: 'GET',
      url: '/api/orchardmap?Layers=Boundary',
    });
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
      orchardCode: 'ORCH-01',
      orchardName: 'Orchard One',
      hasBoundary: false,
      boundary: null,
      zones: [],
      rows: [],
      positions: [],
      status: 'Active',
      truncatedLayers: [],
    });

    expect(component).toBeInstanceOf(AppLayout);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/orchard/map?mode=rows');
  });

  it('should permit OrchardOwner navigating directly to canonical /orchard/map with default mode=boundary', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/map');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = httpTesting.expectOne({
      method: 'GET',
      url: '/api/orchardmap?Layers=Boundary',
    });
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
      orchardCode: 'ORCH-01',
      orchardName: 'Orchard One',
      hasBoundary: false,
      boundary: null,
      zones: [],
      rows: [],
      positions: [],
      status: 'Active',
      truncatedLayers: [],
    });

    expect(component).toBeInstanceOf(AppLayout);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/orchard/map?mode=boundary');
  });

  it('should redirect anonymous user navigating to /orchard/variety-lifecycles/create to /auth/login and Admin to /403', async () => {
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);

    const harness = await RouterTestingHarness.create();
    const loginCmp = await harness.navigateByUrl('/orchard/variety-lifecycles/create', Login);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(loginCmp).toBeInstanceOf(Login);
    expect(TestBed.inject(Router).url).toBe(
      '/auth/login?returnUrl=%2Forchard%2Fvariety-lifecycles%2Fcreate',
    );

    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    const forbiddenCmp = await harness.navigateByUrl('/orchard/variety-lifecycles', Forbidden);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(forbiddenCmp).toBeInstanceOf(Forbidden);
    expect(TestBed.inject(Router).url).toBe('/403');
  });

  it('should permit OrchardOwner navigating to /orchard/variety-lifecycles, /create, and /:id inside AppLayout', async () => {
    const detailId = '77777777-7777-4777-8777-777777777777';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const layoutComp = await harness.navigateByUrl('/orchard/variety-lifecycles');

    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    const mapReq = httpTesting.expectOne({
      method: 'GET',
      url: '/api/orchardmap?Layers=Boundary',
    });
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
      orchardCode: 'ORCH-01',
      orchardName: 'Orchard One',
      hasBoundary: false,
      boundary: null,
      zones: [],
      rows: [],
      positions: [],
      status: 'Active',
      truncatedLayers: [],
    });
    await harness.fixture.whenStable();
    for (const r of httpTesting.match((req) => req.url.startsWith('/api/varieties'))) {
      r.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    }
    for (const r of httpTesting.match(
      (req) =>
        req.url === '/api/variety-lifecycles' || req.url.startsWith('/api/variety-lifecycles?'),
    )) {
      r.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    }

    expect(layoutComp).toBeInstanceOf(AppLayout);
    expect(TestBed.inject(Router).url).toBe('/orchard/variety-lifecycles');

    await harness.navigateByUrl('/orchard/variety-lifecycles/create');
    await harness.fixture.whenStable();
    for (const r of httpTesting.match((req) => req.url.includes('/inventory-items'))) {
      r.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    }
    expect(TestBed.inject(Router).url).toBe('/orchard/variety-lifecycles/create');

    await harness.navigateByUrl(`/orchard/variety-lifecycles/${detailId}`);
    await harness.fixture.whenStable();
    for (const r of httpTesting.match(`/api/variety-lifecycles/${detailId}`)) {
      r.flush({
        id: detailId,
        varietyId: '11111111-1111-4111-8111-111111111111',
        varietyName: 'Ri6 Durian',
        fruitTypeName: 'Durian',
        version: 1,
        isCurrent: true,
        effectiveDate: '2026-11-26',
        rowVersion: 'rv-1',
        stages: [],
      });
    }
    for (const r of httpTesting.match(`/api/variety-lifecycles/${detailId}/versions`)) {
      r.flush([
        {
          id: detailId,
          version: 1,
          isCurrent: true,
          effectiveDate: '2026-11-26',
          createdAt: '2026-11-26T00:00:00Z',
        },
      ]);
    }
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`/orchard/variety-lifecycles/${detailId}`);
  }, 30_000);

  it('should permit OrchardOwner navigating to monitoring owner inside AppLayout', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/monitoring/owner');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    const dashReqs = httpTesting.match((r) => r.url.includes('/api/dashboards/'));
    for (const r of dashReqs) {
      r.flush({});
    }

    expect(component).toBeInstanceOf(AppLayout);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/monitoring/owner');
  });

  it('should redirect anonymous user navigating to /orchard/crop-seasons/create to /auth/login and Admin to /403', async () => {
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);

    const harness = await RouterTestingHarness.create();
    const loginCmp = await harness.navigateByUrl('/orchard/crop-seasons/create', Login);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(loginCmp).toBeInstanceOf(Login);
    expect(TestBed.inject(Router).url).toBe(
      '/auth/login?returnUrl=%2Forchard%2Fcrop-seasons%2Fcreate',
    );

    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    const forbiddenCmp = await harness.navigateByUrl('/orchard/crop-seasons', Forbidden);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(forbiddenCmp).toBeInstanceOf(Forbidden);
    expect(TestBed.inject(Router).url).toBe('/403');
  });

  it('should permit OrchardOwner navigating to /orchard/crop-seasons, /create, and /:id inside AppLayout', async () => {
    const orchardId = '11111111-1111-4111-8111-111111111111';
    const detailId = '88888888-8888-4888-8888-888888888888';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const layoutComp = await harness.navigateByUrl('/orchard/crop-seasons');

    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    const mapReq = httpTesting.expectOne({
      method: 'GET',
      url: '/api/orchardmap?Layers=Boundary',
    });
    mapReq.flush({
      orchardId,
      orchardCode: 'ORCH-01',
      orchardName: 'Orchard One',
      hasBoundary: false,
      boundary: null,
      zones: [],
      rows: [],
      positions: [],
      status: 'Active',
      truncatedLayers: [],
    });
    await harness.fixture.whenStable();
    for (const r of httpTesting.match(`/api/orchards/${orchardId}/zones/all`)) {
      r.flush({ items: [] });
    }
    for (const r of httpTesting.match((req) => req.url.startsWith('/api/varieties'))) {
      r.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    }
    for (const r of httpTesting.match(
      (req) => req.url === '/api/crop-seasons' || req.url.startsWith('/api/crop-seasons?'),
    )) {
      r.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    }

    expect(layoutComp).toBeInstanceOf(AppLayout);
    expect(TestBed.inject(Router).url).toBe('/orchard/crop-seasons');

    await harness.navigateByUrl('/orchard/crop-seasons/create');
    await harness.fixture.whenStable();
    for (const r of httpTesting.match(`/api/orchards/${orchardId}/zones/all`)) {
      r.flush({ items: [] });
    }
    for (const r of httpTesting.match((req) => req.url.startsWith('/api/varieties'))) {
      r.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    }
    expect(TestBed.inject(Router).url).toBe('/orchard/crop-seasons/create');

    await harness.navigateByUrl(`/orchard/crop-seasons/${detailId}`);
    await harness.fixture.whenStable();
    for (const r of httpTesting.match(`/api/crop-seasons/${detailId}`)) {
      r.flush({
        id: detailId,
        memberOrchardId: orchardId,
        zoneId: '22222222-2222-4222-8222-222222222222',
        zoneName: 'Zone A',
        varietyId: '33333333-3333-4333-8333-333333333333',
        varietyName: 'Ri6 Durian',
        seasonName: '2026 Main Season',
        status: 'Active',
        hasCarePlan: true,
        baselineLifecycleId: '44444444-4444-4444-8444-444444444444',
        currentLifecycleStageId: '55555555-5555-4555-8555-555555555555',
        initialSeasonalStageId: '66666666-6666-4666-8666-666666666666',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        rowVersion: 'rv-1',
        stages: [],
      });
    }
    for (const r of httpTesting.match(`/api/crop-seasons/${detailId}/production-summary`)) {
      r.flush({
        id: '99999999-9999-4999-8999-999999999999',
        cropSeasonId: detailId,
        memberOrchardId: orchardId,
        zoneId: '22222222-2222-4222-8222-222222222222',
        varietyId: '33333333-3333-4333-8333-333333333333',
        seasonName: '2026 Main Season',
        publicationDate: '2026-12-31',
        publishedAt: '2026-12-31T10:00:00Z',
        totalHarvestCount: 1,
        totalYield: 100,
        yieldUnit: 'kg',
        summaryGrades: [],
      });
    }
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`/orchard/crop-seasons/${detailId}`);
  }, 30_000);

  it('should redirect anonymous user navigating to /orchard/care-tasks/create to /auth/login and Admin to /403', async () => {
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);

    const harness = await RouterTestingHarness.create();
    const loginCmp = await harness.navigateByUrl('/orchard/care-tasks/create', Login);
    expect(loginCmp).toBeInstanceOf(Login);
    expect(TestBed.inject(Router).url).toContain('/auth/login');

    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');

    const forbiddenCmp = await harness.navigateByUrl('/orchard/care-tasks/create', Forbidden);
    expect(forbiddenCmp).toBeInstanceOf(Forbidden);
    expect(TestBed.inject(Router).url).toBe('/403');
  });

  it('should allow OrchardOwner to navigate to /orchard/care-tasks, /create, and /:id inside AppLayout', async () => {
    const orchardId = '11111111-1111-4111-8111-111111111111';
    const detailId = '77777777-7777-4777-8777-777777777777';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const layout = await harness.navigateByUrl('/orchard/care-tasks', AppLayout);
    expect(layout).toBeInstanceOf(AppLayout);

    const mapReq = httpTesting.expectOne({
      method: 'GET',
      url: '/api/orchardmap?Layers=Boundary',
    });
    mapReq.flush({
      orchardId,
      orchardCode: 'ORCH-01',
      orchardName: 'Orchard Alpha',
      hasBoundary: false,
    });
    await harness.fixture.whenStable();

    for (const r of httpTesting.match((req) => req.url.endsWith('/api/care-tasks'))) {
      r.flush({
        items: [],
        metadata: { totalCount: 0, pageNumber: 1, pageSize: 12, totalPages: 0 },
      });
    }
    for (const r of httpTesting.match((req) => req.url.includes('/zones'))) {
      r.flush([]);
    }
    for (const r of httpTesting.match((req) => req.url.endsWith('/api/crop-seasons'))) {
      r.flush({
        items: [],
        metadata: { totalCount: 0, pageNumber: 1, pageSize: 100, totalPages: 0 },
      });
    }
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/orchard/care-tasks');

    await harness.navigateByUrl('/orchard/care-tasks/create');
    await harness.fixture.whenStable();
    for (const r of httpTesting.match((req) => req.url.endsWith('/api/crop-seasons'))) {
      r.flush({
        items: [],
        metadata: { totalCount: 0, pageNumber: 1, pageSize: 100, totalPages: 0 },
      });
    }
    for (const r of httpTesting.match((req) => req.url.includes('/zones'))) {
      r.flush([]);
    }
    for (const r of httpTesting.match((req) => req.url.includes('/inventory-items'))) {
      r.flush({
        items: [],
        metadata: { totalCount: 0, pageNumber: 1, pageSize: 100, totalPages: 0 },
      });
    }
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/orchard/care-tasks/create');

    await harness.navigateByUrl(`/orchard/care-tasks/${detailId}`);
    await harness.fixture.whenStable();
    for (const r of httpTesting.match(`/api/care-tasks/${detailId}`)) {
      r.flush({
        id: detailId,
        memberOrchardId: orchardId,
        taskType: 'RoutineCare',
        status: 'Scheduled',
        targetScope: 'Zone',
        targetZoneId: '22222222-2222-4222-8222-222222222222',
        targetRowId: null,
        targetPlantId: null,
        specificPlantIds: [],
        executionDate: '2026-12-10',
        executionMethod: 'Worker',
        workInstructions: 'Check irrigation',
        notes: null,
        cropSeasonId: null,
        cropSeasonStageId: null,
        expectedCareId: null,
        findingId: null,
        chosenTreatment: null,
        cycleIntervalDays: null,
        isOverdue: false,
        resources: [],
        rowVersion: 'rv-1',
      });
    }
    for (const r of httpTesting.match((req) => req.url.includes('/zones'))) {
      r.flush([]);
    }
    for (const r of httpTesting.match((req) => req.url.endsWith('/api/crop-seasons'))) {
      r.flush({
        items: [],
        metadata: { totalCount: 0, pageNumber: 1, pageSize: 100, totalPages: 0 },
      });
    }
    for (const r of httpTesting.match((req) => req.url.includes('/inventory-items'))) {
      r.flush({
        items: [],
        metadata: { totalCount: 0, pageNumber: 1, pageSize: 100, totalPages: 0 },
      });
    }
    await harness.fixture.whenStable();
    for (const r of httpTesting.match(`/api/care-tasks/${detailId}/worker-invitation`)) {
      r.flush(
        { status: 404, errorCode: 'WorkerPortal.InvitationNotFound' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    for (const r of httpTesting.match(
      (req) => req.url === `/api/care-tasks/${detailId}/worker-rejoin-requests`,
    )) {
      r.flush(
        {
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        },
        { headers: { 'X-Task-RowVersion': 'rv-1' } },
      );
    }
    for (const r of httpTesting.match((req) =>
      req.url.endsWith(`/care-tasks/${detailId}/labor-cost`),
    )) {
      r.flush({
        taskId: detailId,
        taskType: 'RoutineCare',
        status: 'Scheduled',
        executionMethod: 'Worker',
        executionDate: '2026-12-10',
        startedAt: null,
        completedAt: null,
        verifiedAt: null,
        totalLaborCost: null,
        laborCostNote: null,
        rowVersion: 'rv-1',
        workers: [],
      });
    }
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`/orchard/care-tasks/${detailId}`);
  }, 30_000);

  it('should enforce role guards and lazy-load orchard plants routes (/orchard/plants, register, positions/:positionId, :id)', async () => {
    const positionId = '77777777-7777-4777-8777-777777777771';
    const plantId = '77777777-7777-4777-8777-777777777772';

    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);
    const harness = await RouterTestingHarness.create();

    const loginCmp = await harness.navigateByUrl('/orchard/plants', Login);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(loginCmp).toBeInstanceOf(Login);
    expect(TestBed.inject(Router).url).toBe('/auth/login?returnUrl=%2Forchard%2Fplants');

    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    const forbiddenCmp = await harness.navigateByUrl('/orchard/plants/register', Forbidden);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(forbiddenCmp).toBeInstanceOf(Forbidden);
    expect(TestBed.inject(Router).url).toBe('/403');

    authServiceMock.role.set('OrchardOwner');
    const wsCmp = await harness.navigateByUrl('/orchard/plants');
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    expect(wsCmp).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-plant-workspace')).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/orchard/plants');

    const regCmp = await harness.navigateByUrl('/orchard/plants/register');
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    await harness.fixture.whenStable();
    expect(regCmp).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-orchard-map-workspace')).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/orchard/map?mode=positions');

    const posCmp = await harness.navigateByUrl(`/orchard/plants/positions/${positionId}`);
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    await harness.fixture.whenStable();
    expect(posCmp).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-orchard-map-workspace')).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/orchard/map?mode=positions');

    const detailCmp = await harness.navigateByUrl(`/orchard/plants/${plantId}`);
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    expect(detailCmp).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-plant-detail')).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe(`/orchard/plants/${plantId}`);

    for (const req of httpTesting.match(() => true)) {
      if (!req.cancelled) {
        req.flush({});
      }
    }
  }, 30_000);

  it('should enforce role guards and lazy-load orchard inspections routes (/orchard/inspections, create, :id)', async () => {
    const inspectionId = '88888888-8888-4888-8888-888888888881';

    try {
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.role.set(null);
      const harness = await RouterTestingHarness.create();

      const loginCmp = await harness.navigateByUrl('/orchard/inspections', Login);
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(loginCmp).toBeInstanceOf(Login);
      expect(TestBed.inject(Router).url).toBe('/auth/login?returnUrl=%2Forchard%2Finspections');

      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('Admin');
      const forbiddenCmp = await harness.navigateByUrl('/orchard/inspections/create', Forbidden);
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(forbiddenCmp).toBeInstanceOf(Forbidden);
      expect(TestBed.inject(Router).url).toBe('/403');

      authServiceMock.role.set('OrchardOwner');
      const inspListCmp = await harness.navigateByUrl('/orchard/inspections');
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(inspListCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-inspection-list')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe('/orchard/inspections');

      const inspCreateCmp = await harness.navigateByUrl('/orchard/inspections/create');
      expect(inspCreateCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-inspection-create')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe('/orchard/inspections/create');

      const inspDetailCmp = await harness.navigateByUrl(`/orchard/inspections/${inspectionId}`);
      expect(inspDetailCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-inspection-detail')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe(`/orchard/inspections/${inspectionId}`);
    } finally {
      for (const req of httpTesting.match(() => true)) {
        if (!req.cancelled) {
          req.flush({});
        }
      }
    }
  }, 30_000);

  it('should enforce role guards and lazy-load orchard findings routes (/orchard/findings, create, :id)', async () => {
    const findingId = '88888888-8888-4888-8888-888888888882';

    try {
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.role.set(null);
      const harness = await RouterTestingHarness.create();

      const loginCmp = await harness.navigateByUrl('/orchard/findings', Login);
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(loginCmp).toBeInstanceOf(Login);
      expect(TestBed.inject(Router).url).toBe('/auth/login?returnUrl=%2Forchard%2Ffindings');

      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('Admin');
      const forbiddenCmp = await harness.navigateByUrl('/orchard/findings/create', Forbidden);
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(forbiddenCmp).toBeInstanceOf(Forbidden);
      expect(TestBed.inject(Router).url).toBe('/403');

      authServiceMock.role.set('OrchardOwner');
      const findListCmp = await harness.navigateByUrl('/orchard/findings');
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(findListCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-finding-list')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe('/orchard/findings');

      const findCreateCmp = await harness.navigateByUrl('/orchard/findings/create');
      expect(findCreateCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-finding-create')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe('/orchard/findings/create');

      const findDetailCmp = await harness.navigateByUrl(`/orchard/findings/${findingId}`);
      expect(findDetailCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-finding-detail')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe(`/orchard/findings/${findingId}`);
    } finally {
      for (const req of httpTesting.match(() => true)) {
        if (!req.cancelled) {
          req.flush({});
        }
      }
    }
  }, 30_000);

  it('should redirect anonymous user navigating to monitoring owner to /auth/login with returnUrl', async () => {
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/monitoring/owner', Login);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Login);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/auth/login?returnUrl=%2Fmonitoring%2Fowner');
  });

  it('should redirect unauthorized role navigating to monitoring owner to /403', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/monitoring/owner', Forbidden);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Forbidden);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/403');
  });

  it('should render standalone WorkerPortalShell outside AppLayout across anonymous, authenticated, and checking User states without blocking', async () => {
    expect(WORKER_PORTAL_ROUTES).toHaveLength(1);
    const workerPortalRoute = WORKER_PORTAL_ROUTES[0];
    expect(workerPortalRoute.canActivate).toBeUndefined();
    expect(workerPortalRoute.path).toBe('worker-portal');

    authServiceMock.bootstrap.mockImplementation(() => new Promise<void>(() => undefined));
    authServiceMock.sessionState.set('checking');
    authServiceMock.role.set(null);

    const harness = await RouterTestingHarness.create();
    const checkingComponent = await harness.navigateByUrl('/worker-portal', WorkerPortalShell);
    for (const req of httpTesting.match('/i18n/vi.json')) {
      req.flush(mockTranslations);
    }
    expect(checkingComponent).toBeInstanceOf(WorkerPortalShell);
    expect(checkingComponent).not.toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('main')).toBeTruthy();
    expect(harness.routeNativeElement?.closest('app-layout')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/worker-portal');

    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');
    const authComponent = await harness.navigateByUrl('/worker-portal', WorkerPortalShell);
    expect(authComponent).toBeInstanceOf(WorkerPortalShell);
    expect(TestBed.inject(Router).url).toBe('/worker-portal');

    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);
    const anonComponent = await harness.navigateByUrl('/worker-portal', WorkerPortalShell);
    expect(anonComponent).toBeInstanceOf(WorkerPortalShell);
    expect(TestBed.inject(Router).url).toBe('/worker-portal');

    const unknownSubComponent = await harness.navigateByUrl('/worker-portal/unknown', NotFound);
    expect(unknownSubComponent).toBeInstanceOf(NotFound);
    expect(TestBed.inject(Router).url).toBe('/404');
  });
});
