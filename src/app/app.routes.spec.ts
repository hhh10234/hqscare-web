import { Location, registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  NavigationEnd,
  provideRouter,
  Route,
  Router,
  Routes,
  withRouterConfig,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  CooperativeCoordinationDashboardResponse,
  PaginatedListOfCropCatalogFruitTypeResponse,
  OrchardOperationalDashboardResponse,
  PaginatedListOfUnitResponse,
} from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { UnreadNotificationsService } from '@core/notifications/unread-notifications.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { SelectedOrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { ZoneMapSnapshotLoaderService } from '@core/orchard-map/zone-map-snapshot-loader.service';
import { ZONE_MAP_SNAPSHOT_LOADER } from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import { SessionState } from '@core/auth/models/auth.model';
import { LanguageService } from '@core/i18n/language.service';
import { authGuard } from '@core/routing/auth.guard';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { guestGuard } from '@core/routing/guest.guard';
import { RouterChildModel, RouterItemModel } from '@core/routing/models/router-item.model';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { requiresChildSegment } from '@core/routing/route-prefix';
import { guardOverviewAlias, redirectToOverview } from '@core/routing/overview-redirect';
import { ThemeService } from '@core/theme/theme.service';
import { CATALOGS_ROUTES } from '@features/catalogs/catalogs.routes';
import { AUTH_ROUTES } from '@features/auth/auth.routes';
import { LEGACY_SIDEBAR_ROUTES } from '@core/routing/legacy-sidebar.routes';
import { WORKER_PORTAL_ROUTES } from '@features/worker-portal/worker-portal.routes';
import { WorkerPortalShell } from '@features/worker-portal/worker-portal-shell';
import { Login } from '@features/auth/login/login';
import { Forbidden } from '@features/forbidden/forbidden';
import { NotFound } from '@features/not-found/not-found';
import { OrchardMapWorkspaceComponent } from '@features/orchard-management/orchard-map/orchard-map-workspace';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { filter, firstValueFrom } from 'rxjs';

import { APP_SIDEBAR_ROUTES } from './app-sidebar.routes';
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
  type: 'shell-layout' | 'lazy-delegate' | 'wildcard' | 'redirect' | 'registry-branch';
  path: string | undefined;
  canonicalUrl?: string;
  route: Route;
}

const SIDEBAR_ALIAS_CASES = [
  ['orchard/boundary', 'orchard-management/orchard-map', 'boundary'],
  ['orchard/zones', 'orchard-management/orchard-map', 'zones'],
  ['orchard/rows', 'orchard-management/orchard-map', 'rows'],
  ['orchard/map', 'orchard-management/orchard-map'],
  ['orchard/plants', 'orchard-management/plants'],
  ['orchard/plants/register', 'orchard-management/plants/register'],
  ['orchard/plants/positions/:positionId', 'orchard-management/plants/positions/:positionId'],
  ['orchard/plants/:id', 'orchard-management/plants/:id'],
  ['orchard/inspections', 'orchard-management/inspections'],
  ['orchard/inspections/:id', 'orchard-management/inspections/:id'],
  ['orchard/findings', 'orchard-management/findings'],
  ['orchard/findings/:id', 'orchard-management/findings/:id'],
  ['orchard/inventory-items', 'supplies/inventory-items'],
  ['orchard/labor-costs', 'cost-management/labor-costs'],
  ['orchard/operational-expenses', 'cost-management/operational-expenses'],
  ['orchard/cost-summary', 'cost-management/cost-summary'],
  ['orchard/material-consumption', 'supplies/material-consumption'],
  ['orchard/harvest-grades', 'harvest-supply/harvests'],
  ['orchard/harvests', 'harvest-supply/harvests'],
  ['orchard/season-results', 'monitoring/season-results'],
  ['orchard/variety-lifecycles', 'catalogs/variety-lifecycles'],
  ['orchard/crop-seasons', 'crop-seasons'],
  ['orchard/care-tasks', 'care-tasks'],
  ['reports/protocol-compliance', 'vietgap-governance/protocol-compliance'],
  ['variety-lifecycles/exceptions', 'vietgap-governance/exceptions'],
  ['member-orchards', 'member-management/member-orchards'],
  ['orchard-owners', 'member-management/orchard-owners'],
  ['input-products', 'catalogs/input-products'],
  ['input-campaigns', 'supplies/input-campaigns'],
  ['output-contracts', 'supplies/output-contracts'],
  ['supply-requests', 'harvest-supply/supply-requests'],
  ['my-delivery-lots', 'harvest-supply/my-delivery-lots'],
  ['my-supply-contributions', 'harvest-supply/my-supply-contributions'],
  ['orchard/variety-lifecycles/:id', 'catalogs/variety-lifecycles/:id'],
  ['orchard/crop-seasons/:id', 'crop-seasons/:id'],
  ['orchard/crop-seasons/:id/phi-evidence', 'crop-seasons/:id/phi-evidence'],
  ['orchard/care-tasks/:id', 'care-tasks/:id'],
  ['variety-lifecycles', 'vietgap-governance/variety-lifecycles'],
  ['variety-lifecycles/create', 'vietgap-governance/variety-lifecycles'],
  ['variety-lifecycles/:id', 'vietgap-governance/variety-lifecycles/:id'],
  [
    'reports/protocol-compliance/orchards/:orchardId',
    'vietgap-governance/protocol-compliance/orchards/:orchardId',
  ],
  ['member-orchards/:id', 'member-management/member-orchards/:id'],
  ['orchard-owners/:id', 'member-management/orchard-owners/:id'],
  ['input-campaigns/:id', 'supplies/input-campaigns/:id'],
  ['input-campaigns/:id/coordination', 'supplies/input-campaigns/:id/coordination'],
  ['input-campaigns/:id/purchase', 'supplies/input-campaigns/:id/purchase'],
  ['input-campaigns/:id/allocations', 'supplies/input-campaigns/:id/allocations'],
  ['output-contracts/:id', 'supplies/output-contracts/:id'],
] as const;

const ALLOWED_REDIRECT_PATHS = new Set([
  '',
  'home',
  'auth',
  'login',
  'catalogs/fruit-types',
  'catalogs/varieties',
  ...SIDEBAR_ALIAS_CASES.map(([source]) => source),
]);
const ALLOWED_REDIRECT_KEYS = new Set(['path', 'pathMatch', 'redirectTo']);
const ALLOWED_SHELL_KEYS = new Set(['path', 'loadComponent', 'children']);

const RETIRED_FORM_ROUTES = [
  {
    path: '/member-orchards/register',
    key: 'orchardRegister',
    host: 'orchards',
    detail: 'orchardDetail',
    role: 'CooperativeRepresentative',
  },
  {
    path: '/orchard-owners/create',
    key: 'orchardOwnerCreate',
    host: 'orchardOwners',
    detail: 'orchardOwnerDetail',
    role: 'CooperativeRepresentative',
  },
  {
    path: '/input-campaigns/create',
    key: 'inputCampaignCreate',
    host: 'inputCampaigns',
    detail: 'inputCampaignDetail',
    role: 'CooperativeRepresentative',
  },
  {
    path: '/output-contracts/create',
    key: 'outputContractCreate',
    host: 'outputContracts',
    detail: 'outputContractDetail',
    role: 'CooperativeRepresentative',
  },
  {
    path: '/orchard/crop-seasons/create',
    key: 'orchardCropSeasonCreate',
    host: 'orchardCropSeasons',
    detail: 'orchardCropSeasonDetail',
    role: 'OrchardOwner',
  },
  {
    path: '/orchard/care-tasks/create',
    key: 'orchardCareTaskCreate',
    host: 'orchardCareTasks',
    detail: 'orchardCareTaskDetail',
    role: 'OrchardOwner',
  },
  {
    path: '/orchard-management/inspections/create',
    key: 'orchardInspectionCreate',
    host: 'orchardInspections',
    detail: 'orchardInspectionDetail',
    role: 'OrchardOwner',
  },
  {
    path: '/orchard-management/findings/create',
    key: 'orchardFindingCreate',
    host: 'orchardFindings',
    detail: 'orchardFindingDetail',
    role: 'OrchardOwner',
  },
] as const;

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

/**
 * Indexes the registry branches by their path within the router configuration.
 * @param tree - Registry to traverse.
 * @param parent - Path of the parent branch.
 * @returns {Map<string, RouterItemModel>} Expected componentless routes.
 */
function registryBranches(tree: RouterChildModel, parent = ''): Map<string, RouterItemModel> {
  const branches = new Map<string, RouterItemModel>();
  for (const item of Object.values(tree)) {
    if (!item.child) continue;
    const pathname = parent ? parent + '/' + item.path : (item.path ?? '');
    branches.set(pathname, item);
    for (const [path, child] of registryBranches(item.child, pathname)) {
      branches.set(path, child);
    }
  }
  return branches;
}

const EXPECTED_BRANCHES = registryBranches(ROUTES_REGISTRY);
const BRANCHES_WITH_RETIRED_FORM = new Set(['supplies/input-campaigns/:id', 'crop-seasons/:id']);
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
    const segs = r.path ? [...parentSegments, r.path] : parentSegments;
    const fullPath = segs.join('/');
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

    if (r.children && r.path && !r.component && !r.loadComponent) {
      const item = EXPECTED_BRANCHES.get(fullPath);
      const branchKeys =
        fullPath === 'monitoring'
          ? ['path', 'children', 'canMatch', 'providers']
          : ['path', 'children', 'canMatch'];
      if (fullPath === 'monitoring') {
        expect(r.providers).toEqual([
          { provide: OrchardContextService, useExisting: SelectedOrchardContextService },
          ZoneMapSnapshotLoaderService,
          { provide: ZONE_MAP_SNAPSHOT_LOADER, useExisting: ZoneMapSnapshotLoaderService },
        ]);
      }
      if (!item || Object.keys(r).some((key) => !branchKeys.includes(key))) {
        throw new Error('Unauthorized route with children: ' + fullPath);
      }
      if (!item.title && fullPath !== 'auth') {
        if (r.canMatch?.length !== 1 || r.canMatch[0] !== requiresChildSegment) {
          throw new Error('Missing child segment guard: ' + fullPath);
        }
      } else if (BRANCHES_WITH_RETIRED_FORM.has(fullPath)) {
        if (r.canMatch?.length !== 1) throw new Error('Missing retired form guard: ' + fullPath);
      } else if (r.canMatch !== undefined) {
        throw new Error('Unauthorized branch guard: ' + fullPath);
      }
      technicalRoutes.push({ type: 'registry-branch', path: fullPath, route: r });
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
      const isAuthAlias =
        (fullPath === 'login' && structuralDepth === 1 && routeList === AUTH_ROUTES) ||
        (fullPath === 'auth' && structuralDepth === 2 && routeList === AUTH_ROUTES[0].children);
      const isSidebarAlias = structuralDepth === 1 && routeList === LEGACY_SIDEBAR_ROUTES;
      const isCatalogAlias =
        structuralDepth === 3 &&
        fullPath.startsWith('catalogs/') &&
        routeList === APP_SIDEBAR_ROUTES.find(({ path }) => path === 'catalogs')?.children;

      if (
        (parentSegments.length > 0 || structuralDepth > 0) &&
        !isAuthAlias &&
        !isSidebarAlias &&
        !isCatalogAlias
      ) {
        throw new Error('Unauthorized nested redirect route: path=' + JSON.stringify(fullPath));
      }
      if (r.path === undefined || !ALLOWED_REDIRECT_PATHS.has(fullPath)) {
        throw new Error(
          "Unauthorized redirect route: path='" +
            fullPath +
            "' is not in ALLOWED_REDIRECT_PATHS whitelist",
        );
      }
      if (seenRedirectPaths.has(fullPath)) {
        throw new Error("Duplicate redirect route: path='" + fullPath + "' appears more than once");
      }
      seenRedirectPaths.add(fullPath);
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
        path: fullPath,
        canonicalUrl: '/' + fullPath,
        route: r,
      });
      continue;
    }

    if (r.loadComponent) {
      if (r.children || r.loadChildren || r.component || r.redirectTo) {
        throw new Error('Leaf route carries unauthorized children, component, or redirectTo');
      }
      const canonicalUrl = '/' + fullPath;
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
        { provide: UnreadNotificationsService, useValue: { count: signal(0) } },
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

  /**
   * Completes the owned-list bootstrap and asserts the selected map target.
   * @returns {Promise<TestRequest>} Selected orchard boundary request.
   */
  async function selectedMap(): Promise<TestRequest> {
    const orchardId = '11111111-1111-4111-8111-111111111111';
    const lists = httpTesting.match((request) => request.url.endsWith('/api/member-orchards/mine'));
    expect(lists.length).toBeLessThanOrEqual(1);
    for (const list of lists)
      list.flush({ items: [{ id: orchardId }], metadata: { totalCount: 1 } });
    await Promise.resolve();
    await Promise.resolve();
    const map = httpTesting.expectOne((request) => request.url.endsWith('/api/orchardmap'));
    const currentPath = TestBed.inject(Router).url.split(/[?#;]/)[0];
    const selectable =
      currentPath === ROUTE_LINKS.overview.router ||
      currentPath === ROUTE_LINKS.orchardMap.router ||
      currentPath.startsWith('/monitoring/');
    expect(map.request.params.get('OrchardId')).toBe(selectable ? orchardId : null);
    expect(map.request.params.get('Layers')).toBe('Boundary');
    return map;
  }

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
        for (const list of httpTesting.match((request) =>
          request.url.endsWith('/api/member-orchards/mine'),
        )) {
          list.flush({ items: [], metadata: { totalCount: 0 } });
        }
        httpTesting.verify();
      }
    } finally {
      httpTestingInitialized = false;
      TestBed.resetTestingModule();
    }
  });

  it('has no retired form key, leaf, redirect or alias and protects every modal host', async () => {
    const { leaves, technicalRoutes } = await resolveRouteTree(routes);
    const configuredUrls = [
      ...leaves.map((leaf) => leaf.canonicalUrl),
      ...technicalRoutes
        .filter(({ type }) => type === 'redirect')
        .map((route) => route.canonicalUrl),
    ];
    for (const { path, key, host } of RETIRED_FORM_ROUTES) {
      expect(ROUTE_LINKS).not.toHaveProperty(key);
      expect(configuredUrls).not.toContain(path);
      const hostRoute = leaves.find((leaf) => leaf.data?.['routeItem'] === ROUTE_LINKS[host]);
      expect(hostRoute?.route.canDeactivate).toContain(dirtyNavigationGuard);
    }
    const inspectionDetail = leaves.find(
      (leaf) => leaf.data?.['routeItem'] === ROUTE_LINKS.orchardInspectionDetail,
    );
    expect(inspectionDetail?.route.canDeactivate).toContain(dirtyNavigationGuard);
    expect(
      leaves
        .filter(
          (leaf) =>
            leaf.route.canMatch?.length ||
            technicalRoutes.some(
              (tech) =>
                tech.type === 'registry-branch' &&
                '/' + tech.path === leaf.canonicalUrl &&
                tech.route.canMatch?.length,
            ),
        )
        .map((leaf) => leaf.canonicalUrl)
        .sort(),
    ).toEqual(
      [
        ...RETIRED_FORM_ROUTES.map(({ detail }) => ROUTE_LINKS[detail].router),
        ROUTE_LINKS.cooperativeVarietyLifecycleDetail.router,
      ].sort(),
    );
  });

  it.each(RETIRED_FORM_ROUTES)(
    'sends retired form $path to /404 for both roles and anonymous, including deep links',
    async ({ path: retiredPath, role }) => {
      const harness = await RouterTestingHarness.create();
      const router = TestBed.inject(Router);
      const otherRole = role === 'OrchardOwner' ? 'CooperativeRepresentative' : 'OrchardOwner';
      for (const currentRole of [null, role, otherRole]) {
        authServiceMock.sessionState.set(currentRole ? 'authenticated' : 'anonymous');
        authServiceMock.role.set(currentRole);
        for (const url of [retiredPath, retiredPath + '?page=2#draft']) {
          expect(await harness.navigateByUrl(url, NotFound)).toBeInstanceOf(NotFound);
          expect(router.url).toBe('/404');
          await harness.fixture.whenStable();
          httpTesting.expectNone((request) => request.url.includes('/api/'));
        }
      }
    },
  );

  it.each(RETIRED_FORM_ROUTES)(
    'retains authentication and role checks for $path sibling routes',
    async ({ host, detail }) => {
      const harness = await RouterTestingHarness.create();
      const router = TestBed.inject(Router);
      const urls = [
        ROUTE_LINKS[host].router,
        ROUTE_LINKS[detail].router.replace(':id', '11111111-1111-4111-8111-111111111111'),
      ];
      for (const url of urls) {
        authServiceMock.sessionState.set('anonymous');
        authServiceMock.role.set(null);
        expect(await harness.navigateByUrl(url, Login)).toBeInstanceOf(Login);
        expect(router.parseUrl(router.url).queryParamMap.get('returnUrl')).toBe(url);
        authServiceMock.sessionState.set('authenticated');
        authServiceMock.role.set('Admin');
        expect(await harness.navigateByUrl(url, Forbidden)).toBeInstanceOf(Forbidden);
        expect(router.url).toBe('/403');
        httpTesting.expectNone((request) => request.url.includes('/api/'));
      }
    },
  );

  it.each([
    [ROUTE_LINKS.orchardDetail.router, 'app-orchard-detail', '/api/member-orchards'],
    [ROUTE_LINKS.orchardOwnerDetail.router, 'app-owner-detail', '/api/orchard-owners'],
    [ROUTE_LINKS.inputCampaignDetail.router, 'app-campaign-detail', '/api/input-campaigns'],
    [ROUTE_LINKS.outputContractDetail.router, 'app-contract-detail', '/api/output-contracts'],
  ])(
    'requests the selected record at %s for the cooperative role',
    async (pattern, detailSelector, endpoint) => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('CooperativeRepresentative');
      const detailId = '11111111-1111-4111-8111-111111111111';
      const url = pattern.replace(':id', detailId);
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl(url, AppLayout);
      expect(TestBed.inject(Router).url).toBe(url);
      expect(harness.routeNativeElement?.querySelector(detailSelector)).toBeTruthy();
      const apiUrl = endpoint + '/' + detailId;
      const detailRequests = httpTesting.match(
        (request) => request.url === apiUrl || request.url === apiUrl + '/fulfillment/summary',
      );
      expect(detailRequests.map(({ request }) => request.url).sort()).toEqual(
        pattern === ROUTE_LINKS.outputContractDetail.router
          ? [apiUrl, apiUrl + '/fulfillment/summary']
          : [apiUrl],
      );
      for (const request of detailRequests) {
        expect(request.request.method).toBe('GET');
        request.flush({}, { status: 404, statusText: 'Not Found' });
      }
      if (pattern === ROUTE_LINKS.outputContractDetail.router) {
        const emptyLookupPage = {
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 100,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        } satisfies PaginatedListOfUnitResponse;
        for (const lookup of ['units', 'fruit-types', 'varieties', 'member-orchards']) {
          const request = httpTesting.expectOne('/api/' + lookup + '?PageNumber=1&PageSize=100');
          expect(request.request.method).toBe('GET');
          request.flush(emptyLookupPage);
        }
        const amendmentsReq = httpTesting.expectOne(apiUrl + '/amendments?pageNumber=1&pageSize=1');
        expect(amendmentsReq.request.method).toBe('GET');
        amendmentsReq.flush(emptyLookupPage);
      }
      await harness.fixture.whenStable();
    },
  );

  it.each([
    ['OrchardOwner', '/catalogs/crops', {}, null],
    ['CooperativeRepresentative', '/catalogs/crops', {}, null],
    ['OrchardOwner', '/catalogs/fruit-types', {}, null],
    ['CooperativeRepresentative', '/catalogs/fruit-types', {}, null],
    ['OrchardOwner', '/catalogs/varieties', {}, null],
    ['CooperativeRepresentative', '/catalogs/varieties', {}, null],
    [
      'CooperativeRepresentative',
      '/catalogs/fruit-types?SearchTerm=%20Mango%20&Status=Active&PageNumber=2&PageSize=25#types',
      {
        SearchTerm: 'Mango',
        FilterScope: 'FruitType',
        PageNumber: '2',
        PageSize: '25',
      },
      'types',
    ],
    [
      'OrchardOwner',
      '/catalogs/varieties?SearchTerm=Sweet&Status=Inactive&FruitTypeId=11111111-1111-4111-8111-111111111111&PageNumber=8&PageSize=50&Cursor=ignored#varieties',
      {
        SearchTerm: 'Sweet',
        FilterScope: 'Variety',
      },
      'varieties',
    ],
    [
      'CooperativeRepresentative',
      '/catalogs/varieties?FruitTypeId=invalid&SearchTerm=one&SearchTerm=two&FilterScope=bad',
      {},
      null,
    ],
  ])('loads the guarded crop catalog for %s from %s', async (role, source, query, fragment) => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set(role);
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);

    await harness.navigateByUrl(source, AppLayout);
    const target = router.parseUrl(router.url);
    expect(router.url.split(/[?#]/)[0]).toBe('/catalogs/crops');
    expect(target.queryParams).toEqual(query);
    expect(target.fragment).toBe(fragment);
    expect(harness.routeNativeElement?.querySelector('app-crops')).toBeTruthy();

    const request = httpTesting.expectOne((entry) => entry.url === '/api/crop-catalog/fruit-types');
    const pageNumber = Number(target.queryParamMap.get('PageNumber') ?? '1');
    const pageSize = Number(target.queryParamMap.get('PageSize') ?? '12');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('PageNumber')).toBe(String(pageNumber));
    expect(request.request.params.get('PageSize')).toBe(String(pageSize));
    for (const key of ['SearchTerm', 'Status', 'FilterScope', 'FruitTypeId']) {
      expect(request.request.params.get(key)).toBe(target.queryParamMap.get(key));
    }
    expect(request.request.params.has('Cursor')).toBe(false);
    request.flush({
      items: [],
      metadata: {
        pageNumber,
        pageSize,
        totalCount: 54,
        totalPages: Math.ceil(54 / pageSize),
        hasPreviousPage: pageNumber > 1,
        hasNextPage: true,
      },
    } satisfies PaginatedListOfCropCatalogFruitTypeResponse);
    await harness.fixture.whenStable();
    httpTesting.expectNone((entry) => entry.url === '/api/crop-catalog/varieties');
  });

  it('applies the canonical catalog guard to both aliases and preserves 404 on unknown catalog URLs', async () => {
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const links = ['/catalogs/crops', '/catalogs/fruit-types', '/catalogs/varieties'];
    for (const link of links) {
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.role.set(null);
      await harness.navigateByUrl(link + '?SearchTerm=Mango&unknown=bad#catalog', Login);
      const returnUrl = router.parseUrl(router.url).queryParamMap.get('returnUrl');
      expect(returnUrl?.split(/[?#]/)[0]).toBe('/catalogs/crops');
      if (link !== links[0]) expect(returnUrl).not.toContain('Status');
      expect(returnUrl).toContain('#catalog');
      if (link !== links[0]) expect(returnUrl).not.toContain('unknown');
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('Admin');
      await harness.navigateByUrl(link, Forbidden);
      expect(router.url).toBe('/403');
    }
    for (const unknown of [
      '/catalogs',
      '/catalogs/varieties/unknown',
      '/catalogs/crops/unknown',
      '/orchard-management',
    ]) {
      await harness.navigateByUrl(unknown, NotFound);
      expect(router.url).toBe('/404');
    }
    httpTesting.expectNone((entry) => entry.url.startsWith('/api/crop-catalog/'));
  });

  it('preserves IDs, repeated query values and fragments through every sidebar alias', async () => {
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const id = '11111111-1111-4111-8111-111111111111';
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);
    for (const [source, target, mode] of SIDEBAR_ALIAS_CASES) {
      const legacy = '/' + source.replace(/:\w+/, id) + '?filter=first&filter=second#section';
      await harness.navigateByUrl(legacy, Login);
      const returnUrl = router.parseUrl(router.url).queryParamMap.get('returnUrl');
      if (!returnUrl) throw new Error('Missing return URL for ' + legacy);
      const destination = router.parseUrl(returnUrl);
      expect(returnUrl.split('?')[0], source).toBe('/' + target.replace(/:\w+/, id));
      expect(destination.queryParamMap.getAll('filter'), source).toEqual(['first', 'second']);
      expect(destination.queryParamMap.get('mode'), source).toBe(mode ?? null);
      expect(destination.fragment, source).toBe('section');
      httpTesting.expectNone((request) => request.url.includes('/api/'));
    }
  });

  it('keeps prefix-only and unsupported URLs out of page routing', async () => {
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    for (const url of [
      '/supplies',
      '/member-management',
      '/cost-management',
      '/harvest-supply',
      '/monitoring',
      '/vietgap-governance',
      '/reports',
      '/orchard',
      '/vietgap-governance/variety-lifecycles/create',
      '/vietgap-governance/variety-lifecycles/exceptions',
      '/input-campaigns/example/unknown',
    ]) {
      await harness.navigateByUrl(url, NotFound);
      expect(router.url, url).toBe('/404');
    }
  });

  it.each(['/catalogs/fruit-types', '/catalogs/varieties'])(
    'waits for bootstrap before denying the anonymous catalog alias %s',
    async (source) => {
      const harness = await RouterTestingHarness.create();
      const router = TestBed.inject(Router);
      let settleBootstrap: () => void = () => undefined;
      let markBootstrapCalled: () => void = () => undefined;
      const bootstrapCalled = new Promise<void>((resolve) => {
        markBootstrapCalled = resolve;
      });
      const pendingBootstrap = new Promise<void>((resolve) => {
        settleBootstrap = resolve;
      });
      authServiceMock.sessionState.set('checking');
      authServiceMock.bootstrap.mockImplementation(() => {
        markBootstrapCalled();
        return pendingBootstrap;
      });
      let settled = false;
      const navigation = router.navigateByUrl(source + '#catalog').then(() => {
        settled = true;
      });

      await bootstrapCalled;
      expect(settled).toBe(false);
      expect(harness.routeNativeElement?.querySelector('app-crops')).toBeFalsy();
      httpTesting.expectNone((entry) => entry.url.startsWith('/api/crop-catalog/'));

      authServiceMock.sessionState.set('anonymous');
      settleBootstrap();
      await navigation;
      expect(settled).toBe(true);
      const target = router.parseUrl(router.url);
      expect(router.url.split('?')[0]).toBe('/auth/login');
      expect(target.queryParamMap.get('returnUrl')).toBe('/catalogs/crops#catalog');
      httpTesting.expectNone((entry) => entry.url.startsWith('/api/crop-catalog/'));
    },
  );

  it.each(['catalogs/fruit-types', 'catalogs/varieties'])(
    'rejects nested, prefixed, duplicate and metadata-bearing copies of %s',
    async (path) => {
      const nestedAlias = CATALOGS_ROUTES.find((route) => path === 'catalogs/' + route.path);
      if (!nestedAlias) throw new Error('Missing catalog alias: ' + path);
      const alias = { ...nestedAlias, path };
      expect(Object.keys(alias).sort()).toEqual(['path', 'pathMatch', 'redirectTo']);
      expect(alias.pathMatch).toBe('full');
      expect(alias.redirectTo).toBeTypeOf('function');

      await expect(resolveRouteTree([{ ...alias }], [], new Set(), 1)).rejects.toThrow(
        /Unauthorized nested redirect route/,
      );
      await expect(resolveRouteTree([{ ...alias }], ['prefix'])).rejects.toThrow(
        /Unauthorized nested redirect route/,
      );
      await expect(resolveRouteTree([{ ...alias }, { ...alias }])).rejects.toThrow(
        /Duplicate redirect route/,
      );
      await expect(resolveRouteTree([{ ...alias, pathMatch: 'prefix' }])).rejects.toThrow(
        /must specify pathMatch: 'full'/,
      );
      await expect(resolveRouteTree([{ ...alias, canMatch: [() => true] }])).rejects.toThrow(
        /carries unauthorized properties or executable metadata: canMatch/,
      );
    },
  );

  it('should recursively resolve route tree and wire every registry page exactly once with matching metadata, canonical URL, and identity', async () => {
    const registryItems: RouterItemModel[] = Object.values(ROUTE_LINKS);
    const { leaves, technicalRoutes } = await resolveRouteTree(routes);
    expect(
      technicalRoutes
        .filter(({ type }) => type === 'registry-branch')
        .map(({ path }) => path)
        .sort(),
    ).toEqual([...EXPECTED_BRANCHES.keys()].sort());

    // 1. Coverage 1-1: Exact count of leaves must match registry
    expect(leaves).toHaveLength(registryItems.length);

    // 2. Invariants for each registry item
    for (const item of registryItems) {
      const matchedLeaves = leaves.filter((l) => l.data?.['routeItem'] === item);
      expect(matchedLeaves).toHaveLength(1);

      const leaf = matchedLeaves[0];
      // Canonical URL matched
      expect(leaf.canonicalUrl).toBe(item.router);
      if (item === ROUTE_LINKS.overview) {
        expect(leaf.canonicalUrl).toBe('/overview');
      }
      if (item === ROUTE_LINKS.inputProducts || item === ROUTE_LINKS.ownerInputProducts) {
        const { InputProductList } =
          await import('@features/catalogs/input-products/input-product-list');
        const load = leaf.route.loadComponent;
        if (!load) throw new Error('Missing shared product catalog loader');
        expect(await TestBed.runInInjectionContext(() => load())).toBe(InputProductList);
      }
      // Identity preservation (exact reference)
      expect(leaf.data?.['routeItem']).toBe(item);
      // Title concordance
      expect(leaf.title).toBe(item.title);
      const hasChild = item.child !== undefined;
      expect(leaf.path).toBe(hasChild ? '' : item.path);
      if (hasChild) expect(leaf.route.pathMatch).toBe('full');

      // Guard concordance
      if (item.protected) {
        const isOverviewAlias =
          item === ROUTE_LINKS.monitoringOwner || item === ROUTE_LINKS.monitoringCooperative;
        if (isOverviewAlias) {
          expect(leaf.canActivate).toEqual([guardOverviewAlias]);
          expect(leaf.route.pathMatch).toBe('full');
          expect(item.displayInNav).toBe(false);
        } else {
          expect(leaf.canActivate).toContain(authGuard);
        }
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
      // Technical routes carry no implicit auth or titles; only monitoring scopes its context.
      expect(tech.route.title).toBeUndefined();
      expect(tech.route.canActivate).toBeUndefined();
      expect(tech.route.data).toBeUndefined();
      if (tech.type === 'registry-branch' && tech.path === 'monitoring') {
        expect(tech.route.providers).toEqual([
          { provide: OrchardContextService, useExisting: SelectedOrchardContextService },
          ZoneMapSnapshotLoaderService,
          { provide: ZONE_MAP_SNAPSHOT_LOADER, useExisting: ZoneMapSnapshotLoaderService },
        ]);
      } else {
        expect(tech.route.providers).toBeUndefined();
      }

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
        expect(tech.route.redirectTo).toBe(ROUTE_LINKS.notFound.router);
      } else if (tech.type === 'redirect') {
        expect(tech.canonicalUrl).toBe(tech.path ? '/' + tech.path : '/');
        expect(tech.route.pathMatch).toBe('full');
        expect(tech.route.children).toBeUndefined();
        expect(Object.keys(tech.route).sort()).toEqual(['path', 'pathMatch', 'redirectTo'].sort());
        expect(
          typeof tech.route.redirectTo === 'string' || typeof tech.route.redirectTo === 'function',
        ).toBe(true);
        if (tech.path === '' || tech.path === 'home') {
          expect(tech.route.redirectTo).toBe(redirectToOverview);
        }
        if (tech.path?.startsWith('catalogs/')) {
          expect(tech.route.redirectTo).toBeTypeOf('function');
        }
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
      /Unauthorized nested redirect route: path="nested\/login"/,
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
      /Unauthorized nested redirect route: path="auth"/,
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
      /Unauthorized nested redirect route: path="auth"/,
    );

    // 7e. URL-prefixed AUTH_ROUTES delegate rejected (parentSegments not empty)
    const urlPrefixedAuthDelegateRoute: Routes = [
      {
        path: 'auth-prefix',
        loadChildren: () => Promise.resolve(AUTH_ROUTES),
      },
    ];
    await expect(resolveRouteTree(urlPrefixedAuthDelegateRoute)).rejects.toThrow(
      /Unauthorized route with children: auth-prefix\/auth/,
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

  it('should send an anonymous visitor at the root to Login with the overview as returnUrl', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/', Login);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(Login);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/auth/login?returnUrl=%2Foverview');
  });

  it.each(['/', '/home'])('opens the overview from %s inside AppLayout', async (entry) => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(`${entry}?ref=summary&ref=cards#top`);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-overview')).toBeTruthy();
    expect(harness.routeNativeElement?.querySelector('app-owner-dashboard')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('app-cooperative-dashboard')).toBeNull();
    httpTesting.expectNone((request) => request.url.includes('/api/dashboards/'));
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/overview?ref=summary&ref=cards#top');
  });

  it('preserves the landing alias query and fragment through the anonymous login redirect', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/home?ref=first&ref=second#top', Login);
    const router = TestBed.inject(Router);
    expect(router.parseUrl(router.url).queryParams['returnUrl']).toBe(
      '/overview?ref=first&ref=second#top',
    );
    httpTesting.expectNone((request) => request.url.includes('/api/dashboards/'));
  });

  it('keeps the canonical overview in router history after opening a legacy URL', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();

    const canonical = '/overview?ref=previous#section';
    await harness.navigateByUrl('/home?ref=previous#section', AppLayout);
    expect(router.url).toBe(canonical);
    await harness.navigateByUrl('/404', NotFound);

    const navigationEnd = router.events.pipe(filter((event) => event instanceof NavigationEnd));
    const back = firstValueFrom(navigationEnd);
    location.back();
    expect((await back).urlAfterRedirects).toBe(canonical);
    expect(location.path(true)).toBe(canonical);

    const forward = firstValueFrom(navigationEnd);
    location.forward();
    expect((await forward).urlAfterRedirects).toBe('/404');
  });

  it('should fall through to NotFound when navigating to /demo', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/demo', NotFound);

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }

    expect(component).toBeInstanceOf(NotFound);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/404');
  });

  it.each(['/home/extra', '/monitoring/owner/extra', '/monitoring/cooperative/extra'])(
    'leaves an invalid legacy subpath at 404 (%s)',
    async (entry) => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(entry, NotFound);
      expect(TestBed.inject(Router).url).toBe('/404');
    },
  );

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
    expect(link?.getAttribute('href')).toBe(ROUTE_LINKS.overview.router);
  });

  it.each([
    ['/orchard/map?mode=zones#map', '/orchard-management/orchard-map?mode=zones#map'],
    [
      '/orchard/plants/register?zoneId=11111111-1111-4111-8111-111111111111#pick',
      '/orchard-management/plants/register?zoneId=11111111-1111-4111-8111-111111111111#pick',
    ],
    [
      '/orchard/plants/positions/11111111-1111-4111-8111-111111111111#history',
      '/orchard-management/plants/positions/11111111-1111-4111-8111-111111111111#history',
    ],
    [
      '/orchard/plants/11111111-1111-4111-8111-111111111111?tab=history#plant',
      '/orchard-management/plants/11111111-1111-4111-8111-111111111111?tab=history#plant',
    ],
    [
      '/orchard/inspections/11111111-1111-4111-8111-111111111111?view=photos&view=notes#record',
      '/orchard-management/inspections/11111111-1111-4111-8111-111111111111?view=photos&view=notes#record',
    ],
    ['/orchard/findings?PageNumber=2#results', '/orchard-management/findings?PageNumber=2#results'],
  ])(
    'preserves parameters in legacy orchard link %s under the canonical guard',
    async (legacyUrl, target) => {
      const harness = await RouterTestingHarness.create();
      const router = TestBed.inject(Router);
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.role.set(null);
      await harness.navigateByUrl(legacyUrl, Login);
      expect(router.parseUrl(router.url).queryParamMap.get('returnUrl')).toBe(target);
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('CooperativeRepresentative');
      await harness.navigateByUrl(legacyUrl, Forbidden);
      expect(router.url).toBe('/403');
      httpTesting.expectNone((entry) => entry.url.startsWith('/api/'));
    },
  );

  it('retains the guarded variety deep link and lazy-loads its own page', async () => {
    const target =
      '/catalogs/crops/11111111-1111-4111-8111-111111111111/varieties?PageNumber=2#catalog';
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);
    await harness.navigateByUrl(target, Login);
    expect(router.parseUrl(router.url).queryParamMap.get('returnUrl')).toBe(target);
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    await harness.navigateByUrl(target, Forbidden);
    expect(router.url).toBe('/403');
    httpTesting.expectNone((entry) => entry.url.startsWith('/api/crop-catalog/'));
    const { leaves } = await resolveRouteTree(routes);
    const leaf = leaves.find((entry) => entry.data?.['routeItem'] === ROUTE_LINKS.cropVarieties);
    const loader = leaf?.route.loadComponent;
    if (!loader) throw new Error('Missing variety page loader');
    const { CropVarieties } = await import('@features/catalogs/crops/varieties/crop-varieties');
    expect(await TestBed.runInInjectionContext(() => loader())).toBe(CropVarieties);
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
    expect(router.url).toBe(
      '/auth/login?returnUrl=%2Forchard-management%2Forchard-map%3Fmode%3Dboundary',
    );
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

  it('should permit OrchardOwner navigating to legacy orchard boundary redirecting to /orchard-management/orchard-map?mode=boundary', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/boundary');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = await selectedMap();
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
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
    expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
  });

  it('should permit OrchardOwner navigating to legacy orchard zones redirecting to /orchard-management/orchard-map?mode=zones', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/zones');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = await selectedMap();
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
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
    expect(router.url).toBe('/orchard-management/orchard-map?mode=zones');
  });

  it('should permit OrchardOwner navigating to legacy orchard rows redirecting to /orchard-management/orchard-map?mode=rows', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard/rows');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = await selectedMap();
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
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
    expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
  });

  it('should permit OrchardOwner navigating directly to canonical /orchard-management/orchard-map with default mode=boundary', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/orchard-management/orchard-map');

    const reqs = httpTesting.match('/i18n/vi.json');
    for (const r of reqs) {
      r.flush(mockTranslations);
    }
    const mapReq = await selectedMap();
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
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
    expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
  });

  it('should redirect anonymous user navigating to /variety-lifecycles/create to /auth/login and Admin to /403', async () => {
    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);

    const harness = await RouterTestingHarness.create();
    const loginCmp = await harness.navigateByUrl('/variety-lifecycles/create', Login);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(loginCmp).toBeInstanceOf(Login);
    expect(TestBed.inject(Router).url).toBe(
      '/auth/login?returnUrl=%2Fvietgap-governance%2Fvariety-lifecycles',
    );

    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    const forbiddenCmp = await harness.navigateByUrl('/variety-lifecycles/create', Forbidden);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(forbiddenCmp).toBeInstanceOf(Forbidden);
    expect(TestBed.inject(Router).url).toBe('/403');
  });

  it('keeps cooperative protocol writes out of the owner portal and sends orchard context for reads', async () => {
    const detailId = '77777777-7777-4777-8777-777777777777';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const layoutComp = await harness.navigateByUrl('/catalogs/variety-lifecycles');

    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    const mapReq = await selectedMap();
    mapReq.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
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
    expect(TestBed.inject(Router).url).toBe('/catalogs/variety-lifecycles');

    await harness.navigateByUrl('/variety-lifecycles/create', Forbidden);
    expect(TestBed.inject(Router).url).toBe('/403');

    await harness.navigateByUrl(`/catalogs/variety-lifecycles/${detailId}`);
    await harness.fixture.whenStable();
    const detailRequests = httpTesting.match(
      (req) => req.url === `/api/variety-lifecycles/${detailId}`,
    );
    expect(detailRequests).toHaveLength(1);
    for (const r of detailRequests) {
      expect(r.request.params.get('orchardId')).toBe('11111111-1111-4111-8111-111111111111');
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
    const versions = httpTesting.match(
      (req) => req.url === `/api/variety-lifecycles/${detailId}/versions`,
    );
    expect(versions).toHaveLength(1);
    for (const r of versions) {
      expect(r.request.params.get('orchardId')).toBe('11111111-1111-4111-8111-111111111111');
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
    expect(TestBed.inject(Router).url).toBe(`/catalogs/variety-lifecycles/${detailId}`);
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

    const map = await selectedMap();
    map.flush({
      orchardId: '11111111-1111-4111-8111-111111111111',
      orchardName: 'Test orchard',
      hasBoundary: false,
    });
    await harness.fixture.whenStable();
    const emptySection = { items: [], totalCount: 0 };
    const dashboard: OrchardOperationalDashboardResponse = {
      orchardId: '11111111-1111-4111-8111-111111111111',
      orchardName: 'Test orchard',
      asOfDate: '2026-12-14',
      activeStages: [],
      currentSeasons: emptySection,
      dueCare: emptySection,
      inventoryShortages: emptySection,
      overdueCare: emptySection,
      overdueWork: emptySection,
      pendingVerification: emptySection,
      todayWork: emptySection,
      unresolvedFindings: emptySection,
      upcomingWork: emptySection,
      financialKpis: {
        estimatedMargin: null,
        estimatedOperationalCost: null,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        orchardToolPurchaseSpending: null,
        totalDirectExpenses: 0,
        totalRecordedLaborCost: 0,
        totalRecordedRevenue: 0,
        totalVerifiedConsumableCost: 0,
        unrecordedLaborTasksCount: 0,
      },
    };
    httpTesting
      .expectOne((r) => r.url.endsWith('/api/dashboards/orchard-operational'))
      .flush(dashboard);
    httpTesting.expectNone((r) => r.url.startsWith('/api/dashboards/cooperative-coordination'));

    expect(component).toBeInstanceOf(AppLayout);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/overview');
    expect(harness.routeNativeElement?.querySelector('app-owner-dashboard')).toBeTruthy();
    expect(harness.routeNativeElement?.querySelector('app-cooperative-dashboard')).toBeNull();
  }, 30_000);

  it('requests only cooperative dashboard data when the representative opens the overview', async () => {
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('CooperativeRepresentative');
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/overview', AppLayout);
    const emptySection = { items: [], totalCount: 0 };
    const dashboard: CooperativeCoordinationDashboardResponse = {
      asOfDate: '2026-12-14',
      activeCampaigns: emptySection,
      openSupplementaryRequests: emptySection,
      outputContracts: emptySection,
      publishedSummaries: emptySection,
      unpublishedOrchards: emptySection,
      inputDemandSummary: {
        itemDemands: [],
        totalCampaignsCount: 0,
        totalItemsCount: 0,
        totalParticipatingOrchardsCount: 0,
      },
    };
    httpTesting
      .expectOne((r) => r.url.endsWith('/api/dashboards/cooperative-coordination'))
      .flush(dashboard);
    httpTesting.expectNone((r) => r.url.includes('/api/dashboards/orchard-operational'));

    expect(component).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-cooperative-dashboard')).toBeTruthy();
    expect(harness.routeNativeElement?.querySelector('app-owner-dashboard')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/overview');
  }, 30_000);

  it('should permit OrchardOwner navigating to /crop-seasons and /:id inside AppLayout', async () => {
    const orchardId = '11111111-1111-4111-8111-111111111111';
    const detailId = '88888888-8888-4888-8888-888888888888';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const layoutComp = await harness.navigateByUrl('/crop-seasons');

    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    const mapReq = await selectedMap();
    mapReq.flush({
      orchardId,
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
    expect(TestBed.inject(Router).url).toBe('/crop-seasons');

    await harness.navigateByUrl(`/crop-seasons/${detailId}`);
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
      });
    }
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`/crop-seasons/${detailId}`);
  }, 30_000);

  it('should allow OrchardOwner to navigate to /care-tasks and /:id inside AppLayout', async () => {
    const orchardId = '11111111-1111-4111-8111-111111111111';
    const detailId = '77777777-7777-4777-8777-777777777777';
    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('OrchardOwner');

    const harness = await RouterTestingHarness.create();
    const layout = await harness.navigateByUrl('/care-tasks', AppLayout);
    expect(layout).toBeInstanceOf(AppLayout);

    const mapReq = await selectedMap();
    mapReq.flush({
      orchardId,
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
    expect(TestBed.inject(Router).url).toBe('/care-tasks');

    await harness.navigateByUrl(`/care-tasks/${detailId}`);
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
    expect(TestBed.inject(Router).url).toBe(`/care-tasks/${detailId}`);
  }, 30_000);

  it('should enforce role guards and lazy-load orchard plants routes (/orchard-management/plants, register, positions/:positionId, :id)', async () => {
    const positionId = '77777777-7777-4777-8777-777777777771';
    const plantId = '77777777-7777-4777-8777-777777777772';

    authServiceMock.sessionState.set('anonymous');
    authServiceMock.role.set(null);
    const harness = await RouterTestingHarness.create();

    const loginCmp = await harness.navigateByUrl('/orchard-management/plants', Login);
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(loginCmp).toBeInstanceOf(Login);
    expect(TestBed.inject(Router).url).toBe('/auth/login?returnUrl=%2Forchard-management%2Fplants');

    authServiceMock.sessionState.set('authenticated');
    authServiceMock.role.set('Admin');
    const forbiddenCmp = await harness.navigateByUrl(
      '/orchard-management/plants/register',
      Forbidden,
    );
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    expect(forbiddenCmp).toBeInstanceOf(Forbidden);
    expect(TestBed.inject(Router).url).toBe('/403');

    authServiceMock.role.set('OrchardOwner');
    const wsCmp = await harness.navigateByUrl('/orchard-management/plants');
    for (const list of httpTesting.match((request) =>
      request.url.endsWith('/api/member-orchards/mine'),
    )) {
      list.flush({ items: [], metadata: { totalCount: 0 } });
    }
    await harness.fixture.whenStable();
    for (const r of httpTesting.match('/i18n/vi.json')) {
      r.flush(mockTranslations);
    }
    for (const list of httpTesting.match((request) =>
      request.url.endsWith('/api/member-orchards/mine'),
    )) {
      list.flush({ items: [], metadata: { totalCount: 0 } });
    }
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    expect(wsCmp).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-plant-workspace')).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/orchard-management/plants');

    const regCmp = await harness.navigateByUrl('/orchard-management/plants/register');
    for (const list of httpTesting.match((request) =>
      request.url.endsWith('/api/member-orchards/mine'),
    )) {
      list.flush({ items: [], metadata: { totalCount: 0 } });
    }
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    await harness.fixture.whenStable();
    expect(regCmp).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-orchard-map-workspace')).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/orchard-management/orchard-map?mode=positions');

    const posCmp = await harness.navigateByUrl(
      `/orchard-management/plants/positions/${positionId}`,
    );
    for (const list of httpTesting.match((request) =>
      request.url.endsWith('/api/member-orchards/mine'),
    )) {
      list.flush({ items: [], metadata: { totalCount: 0 } });
    }
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    await harness.fixture.whenStable();
    expect(posCmp).toBeInstanceOf(AppLayout);
    expect(harness.routeNativeElement?.querySelector('app-orchard-map-workspace')).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/orchard-management/orchard-map?mode=positions');

    const detailCmp = await harness.navigateByUrl(`/orchard-management/plants/${plantId}`);
    await harness.fixture.whenStable();
    for (const list of httpTesting.match((request) =>
      request.url.endsWith('/api/member-orchards/mine'),
    )) {
      list.flush({ items: [], metadata: { totalCount: 0 } });
    }
    for (const r of httpTesting.match('/api/orchardmap?Layers=Boundary')) {
      r.flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    }
    await harness.fixture.whenStable();
    expect(detailCmp).toBeInstanceOf(AppLayout);
    expect(TestBed.inject(Router).url).toBe(`/orchard-management/plants/${plantId}`);
    expect(harness.routeNativeElement?.querySelector('app-plant-detail')).toBeTruthy();

    for (const req of httpTesting.match(() => true)) {
      if (!req.cancelled) {
        req.flush({});
      }
    }
  }, 30_000);

  it('should enforce role guards and lazy-load orchard inspections routes (/orchard-management/inspections and :id)', async () => {
    const inspectionId = '88888888-8888-4888-8888-888888888881';

    try {
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.role.set(null);
      const harness = await RouterTestingHarness.create();

      const loginCmp = await harness.navigateByUrl('/orchard-management/inspections', Login);
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(loginCmp).toBeInstanceOf(Login);
      expect(TestBed.inject(Router).url).toBe(
        '/auth/login?returnUrl=%2Forchard-management%2Finspections',
      );

      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('Admin');
      const forbiddenCmp = await harness.navigateByUrl(
        '/orchard-management/inspections',
        Forbidden,
      );
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(forbiddenCmp).toBeInstanceOf(Forbidden);
      expect(TestBed.inject(Router).url).toBe('/403');

      authServiceMock.role.set('OrchardOwner');
      const inspListCmp = await harness.navigateByUrl('/orchard-management/inspections');
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(inspListCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-inspection-list')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe('/orchard-management/inspections');

      const inspDetailCmp = await harness.navigateByUrl(
        `/orchard-management/inspections/${inspectionId}`,
      );
      expect(inspDetailCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-inspection-detail')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe(`/orchard-management/inspections/${inspectionId}`);
    } finally {
      for (const req of httpTesting.match(() => true)) {
        if (!req.cancelled) {
          req.flush({});
        }
      }
    }
  }, 30_000);

  it('should enforce role guards and lazy-load orchard findings routes (/orchard-management/findings and :id)', async () => {
    const findingId = '88888888-8888-4888-8888-888888888882';

    try {
      authServiceMock.sessionState.set('anonymous');
      authServiceMock.role.set(null);
      const harness = await RouterTestingHarness.create();

      const loginCmp = await harness.navigateByUrl('/orchard-management/findings', Login);
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(loginCmp).toBeInstanceOf(Login);
      expect(TestBed.inject(Router).url).toBe(
        '/auth/login?returnUrl=%2Forchard-management%2Ffindings',
      );

      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('Admin');
      const forbiddenCmp = await harness.navigateByUrl('/orchard-management/findings', Forbidden);
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(forbiddenCmp).toBeInstanceOf(Forbidden);
      expect(TestBed.inject(Router).url).toBe('/403');

      authServiceMock.role.set('OrchardOwner');
      const findListCmp = await harness.navigateByUrl('/orchard-management/findings');
      for (const r of httpTesting.match('/i18n/vi.json')) {
        r.flush(mockTranslations);
      }
      expect(findListCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-finding-list')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe('/orchard-management/findings');

      const findDetailCmp = await harness.navigateByUrl(
        `/orchard-management/findings/${findingId}`,
      );
      expect(findDetailCmp).toBeInstanceOf(AppLayout);
      expect(harness.routeNativeElement?.querySelector('app-finding-detail')).toBeTruthy();
      expect(TestBed.inject(Router).url).toBe(`/orchard-management/findings/${findingId}`);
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
