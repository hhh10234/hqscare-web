import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  DefaultUrlSerializer,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import {
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
  PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY,
} from '@core/http/constants/http-error.constants';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { authGuard } from './auth.guard';
import { ROUTES_REGISTRY } from './constants/routes.constants';
import { sanitizeReturnUrl, validateReturnUrl } from './utils/return-url.util';

describe('authGuard', () => {
  let authServiceMock: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    role: ReturnType<typeof signal<string | null>>;
    mustChangePassword: ReturnType<typeof signal<boolean>>;
    bootstrap: ReturnType<typeof vi.fn>;
  };
  let messageServiceMock: { add: ReturnType<typeof vi.fn> };
  let router: Router;

  beforeEach(() => {
    authServiceMock = {
      sessionState: signal<SessionState>('authenticated'),
      role: signal<string | null>('OrchardOwner'),
      mustChangePassword: signal<boolean>(false),
      bootstrap: vi.fn().mockResolvedValue(undefined),
    };
    messageServiceMock = { add: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authServiceMock },
        { provide: MessageService, useValue: messageServiceMock },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key },
        },
      ],
    });

    router = TestBed.inject(Router);
  });

  describe('validateReturnUrl (15-case matrix & DefaultUrlSerializer validation)', () => {
    const serializer = new DefaultUrlSerializer();

    const cases: { input: string; expected: string; description: string }[] = [
      { input: '//evil.com', expected: '/', description: '1. scheme relative' },
      { input: '/%252F%252Fevil.com', expected: '/', description: '2. nested slash' },
      { input: '/%255Cevil.com', expected: '/', description: '3. nested backslash' },
      { input: '/%C0%AF', expected: '/', description: '4. malformed UTF-8 in path' },
      {
        input: '/demo?tab=1&sort=name#section2',
        expected: '/demo?tab=1&sort=name#section2',
        description: '5. safe query fragment',
      },
      {
        input: '/demo?filter=%2Ftest&page=2',
        expected: '/demo?filter=%2Ftest&page=2',
        description: '6. safe encoded query',
      },
      { input: '/%0Aevil', expected: '/', description: '7. encoded control char newline' },
      { input: '/%2509evil', expected: '/', description: '8. nested control char tab' },
      {
        input: '/demo?filter=a%26role%3DAdmin',
        expected: '/demo?filter=a%26role%3DAdmin',
        description: '9. query delimiter data preserved',
      },
      {
        input: '/%252525252F%252525252Fevil.com',
        expected: '/',
        description: '10. unresolved deep encoding exceeding 3 cycles',
      },
      {
        input: '/login;source=header',
        expected: '/',
        description: '11. auth route with matrix parameter',
      },
      {
        input: '/register;step=1',
        expected: '/',
        description: '12. register route with matrix parameter',
      },
      {
        input: '/demo?filter=%C0%AF',
        expected: '/',
        description: '13. malformed percent encoding in query string',
      },
      {
        input: '/(login)',
        expected: '/',
        description: '14. secondary outlet / grouped parens route bypass',
      },
      {
        input: '/(register)',
        expected: '/',
        description: '15. secondary outlet / grouped parens route bypass',
      },
      {
        input: '/auth',
        expected: '/',
        description: '16. auth prefix root',
      },
      {
        input: '/auth/login',
        expected: '/',
        description: '17. auth login subpath',
      },
      {
        input: '/auth/register',
        expected: '/',
        description: '18. auth register subpath',
      },
      {
        input: '/auth;source=header',
        expected: '/',
        description: '19. auth prefix with matrix parameter',
      },
      {
        input: '/(auth/login)',
        expected: '/',
        description: '20. grouped parens auth route bypass',
      },
    ];

    for (const testCase of cases) {
      it(`Case ${testCase.description}: validateReturnUrl("${testCase.input}") -> "${testCase.expected}"`, () => {
        const validated = validateReturnUrl(testCase.input);
        expect(validated).toBe(testCase.expected);

        // Verify that the validated URL parses safely with DefaultUrlSerializer without throwing URIError
        expect(() => {
          const parsed = serializer.parse(validated);
          expect(parsed).toBeInstanceOf(UrlTree);
        }).not.toThrow();
      });
    }
  });

  describe('sanitizeReturnUrl', () => {
    it('should allow valid relative paths', () => {
      expect(sanitizeReturnUrl('/account/profile')).toBe('/account/profile');
    });

    it('should preserve valid query parameters and fragments', () => {
      expect(sanitizeReturnUrl('/orders?page=2&sort=asc#summary')).toBe(
        '/orders?page=2&sort=asc#summary',
      );
    });

    it('should reject protocol-relative and external URLs', () => {
      expect(sanitizeReturnUrl('//evil.com')).toBeNull();
      expect(sanitizeReturnUrl('https://evil.com/phishing')).toBeNull();
      expect(sanitizeReturnUrl('http://evil.com')).toBeNull();
      expect(sanitizeReturnUrl('javascript:alert(1)')).toBeNull();
    });

    it('should reject URLs containing matrix parameters (semicolons)', () => {
      expect(sanitizeReturnUrl('/login;source=header')).toBeNull();
      expect(sanitizeReturnUrl('/account;id=10')).toBeNull();
    });

    it('should reject URLs containing router outlet parentheses', () => {
      expect(sanitizeReturnUrl('/(login)')).toBeNull();
      expect(sanitizeReturnUrl('/dashboard/(aux:modal)')).toBeNull();
    });

    it('should reject URLs containing backslashes', () => {
      expect(sanitizeReturnUrl('/\\evil.com')).toBeNull();
    });

    it('should reject URLs with consecutive slashes in path', () => {
      expect(sanitizeReturnUrl('/account//details')).toBeNull();
    });

    it('should reject malformed URI encodings that trigger URIError', () => {
      expect(sanitizeReturnUrl('/malformed/%E0%A4%A')).toBeNull();
    });

    it('should return null for auth pages and root to prevent redirect loops', () => {
      expect(sanitizeReturnUrl('/auth')).toBeNull();
      expect(sanitizeReturnUrl('/auth/login')).toBeNull();
      expect(sanitizeReturnUrl('/auth/register')).toBeNull();
      expect(sanitizeReturnUrl('/login')).toBeNull();
      expect(sanitizeReturnUrl('/register')).toBeNull();
      expect(sanitizeReturnUrl('/403')).toBeNull();
      expect(sanitizeReturnUrl('/')).toBeNull();
    });

    it('should return null for null, undefined, empty, or whitespace strings', () => {
      expect(sanitizeReturnUrl(null)).toBeNull();
      expect(sanitizeReturnUrl(undefined)).toBeNull();
      expect(sanitizeReturnUrl('')).toBeNull();
      expect(sanitizeReturnUrl('   ')).toBeNull();
    });
  });

  describe('guard execution', () => {
    function createRouteSnapshot(data: Record<string, unknown> = {}): ActivatedRouteSnapshot {
      const route = new ActivatedRouteSnapshot();
      route.data = data;
      return route;
    }

    function createStateSnapshot(url: string): RouterStateSnapshot {
      const state = router.routerState.snapshot;
      state.url = url;
      return state;
    }

    it.each([
      [ROUTES_REGISTRY.orchards, ['CooperativeRepresentative']],
      [ROUTES_REGISTRY.orchardRegister, ['CooperativeRepresentative']],
      [ROUTES_REGISTRY.orchardDetail, ['CooperativeRepresentative']],
      [ROUTES_REGISTRY.fruitTypes, ['CooperativeRepresentative', 'OrchardOwner']],
      [ROUTES_REGISTRY.varieties, ['CooperativeRepresentative', 'OrchardOwner']],
      [ROUTES_REGISTRY.units, ['CooperativeRepresentative', 'OrchardOwner']],
      [ROUTES_REGISTRY.inputProducts, ['CooperativeRepresentative', 'OrchardOwner']],
      [ROUTES_REGISTRY.inputCampaigns, ['CooperativeRepresentative', 'OrchardOwner']],
      [ROUTES_REGISTRY.inputCampaignDetail, ['CooperativeRepresentative', 'OrchardOwner']],
      [ROUTES_REGISTRY.inputCampaignCreate, ['CooperativeRepresentative']],
      [ROUTES_REGISTRY.inputCampaignCoordination, ['CooperativeRepresentative']],
      [ROUTES_REGISTRY.inputCampaignPurchase, ['CooperativeRepresentative']],
      [ROUTES_REGISTRY.inputCampaignAllocations, ['CooperativeRepresentative']],
      [ROUTES_REGISTRY.orchardMap, ['OrchardOwner']],
      [ROUTES_REGISTRY.orchardInventoryItems, ['OrchardOwner']],
      [ROUTES_REGISTRY.orchardLaborCosts, ['OrchardOwner']],
      [ROUTES_REGISTRY.orchardOperationalExpenses, ['OrchardOwner']],
      [ROUTES_REGISTRY.orchardCostSummary, ['OrchardOwner']],
      [ROUTES_REGISTRY.orchardMaterialConsumption, ['OrchardOwner']],
    ])('enforces the production screen role matrix, case %#', async (item, permittedRoles) => {
      const target = item.router.replace(':id', '11111111-1111-4111-8111-111111111111');
      for (const role of [
        'CooperativeRepresentative',
        'OrchardOwner',
        'Admin',
        'UnknownRole',
        null,
      ]) {
        authServiceMock.role.set(role);
        authServiceMock.sessionState.set(role ? 'authenticated' : 'anonymous');
        const result = await TestBed.runInInjectionContext(() =>
          authGuard(createRouteSnapshot({ roles: item.role }), createStateSnapshot(target)),
        );
        if (role && permittedRoles.includes(role)) {
          expect(result).toBe(true);
        } else {
          expect(result).toBeInstanceOf(UrlTree);
          if (result instanceof UrlTree) {
            expect(result.toString()).toBe(
              role ? '/403' : '/auth/login?returnUrl=' + encodeURIComponent(target),
            );
          }
        }
      }
    });

    it('should await bootstrap if sessionState is checking', async () => {
      let resolveBootstrap!: () => void;
      const deferred = new Promise<void>((resolve) => {
        resolveBootstrap = resolve;
      });
      authServiceMock.sessionState.set('checking');
      authServiceMock.bootstrap.mockImplementation(() => deferred);

      const route = createRouteSnapshot();
      const state = createStateSnapshot('/account/profile');

      let guardFinished = false;
      const guardPromise = Promise.resolve(
        TestBed.runInInjectionContext(() => authGuard(route, state)),
      ).then((res: unknown) => {
        guardFinished = true;
        return res;
      });

      expect(authServiceMock.bootstrap).toHaveBeenCalledTimes(1);
      expect(guardFinished).toBe(false);

      authServiceMock.sessionState.set('authenticated');
      resolveBootstrap();

      const result = await guardPromise;
      expect(guardFinished).toBe(true);
      expect(result).toBe(true);
    });

    it('should allow access when user is authenticated and route has no role requirement', async () => {
      authServiceMock.sessionState.set('authenticated');

      const route = createRouteSnapshot();
      const state = createStateSnapshot('/account/profile');

      const result = await TestBed.runInInjectionContext(() => authGuard(route, state));

      expect(result).toBe(true);
    });

    it('should allow access when user is authenticated and has required role', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('CooperativeRepresentative');

      const route = createRouteSnapshot({ roles: ['CooperativeRepresentative'] });
      const state = createStateSnapshot('/cooperative/members');

      const result = await TestBed.runInInjectionContext(() => authGuard(route, state));

      expect(result).toBe(true);
    });

    it('should redirect to /403 UrlTree when user is authenticated but lacks required role', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.role.set('OrchardOwner');

      const route = createRouteSnapshot({ roles: ['CooperativeRepresentative'] });
      const state = createStateSnapshot('/cooperative/members');

      const result = await TestBed.runInInjectionContext(() => authGuard(route, state));

      expect(result).toBeInstanceOf(UrlTree);
      if (result instanceof UrlTree) {
        expect(result.toString()).toBe('/403');
      }
    });

    it('should redirect to /auth/login UrlTree with returnUrl when user is anonymous and URL is safe', async () => {
      authServiceMock.sessionState.set('anonymous');

      const route = createRouteSnapshot();
      const state = createStateSnapshot('/account/orders?page=1');

      const result = await TestBed.runInInjectionContext(() => authGuard(route, state));

      expect(result).toBeInstanceOf(UrlTree);
      if (result instanceof UrlTree) {
        expect(result.queryParams['returnUrl']).toBe('/account/orders?page=1');
        expect(router.serializeUrl(result)).toContain('/auth/login?returnUrl=');
      }
    });

    it('should redirect to bare /auth/login without returnUrl when user is anonymous and URL is unsafe', async () => {
      authServiceMock.sessionState.set('anonymous');

      const route = createRouteSnapshot();
      const state = createStateSnapshot('//evil.com');

      const result = await TestBed.runInInjectionContext(() => authGuard(route, state));

      expect(result).toBeInstanceOf(UrlTree);
      if (result instanceof UrlTree) {
        expect(result.toString()).toBe('/auth/login');
      }
    });

    it('redirects authenticated temporary-password user from /orchard/map to /profile with warning toast', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.mustChangePassword.set(true);

      const route = createRouteSnapshot({ roles: ['OrchardOwner'] });
      const state = createStateSnapshot('/orchard/map?mode=boundary');

      const result = await TestBed.runInInjectionContext(() => authGuard(route, state));

      expect(result).toBeInstanceOf(UrlTree);
      if (result instanceof UrlTree) {
        expect(result.toString()).toBe(ROUTES_REGISTRY.profile.router);
      }
      expect(messageServiceMock.add).toHaveBeenCalledWith({
        severity: 'warn',
        summary: PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY,
        detail: PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
      });
    });

    it('allows authenticated temporary-password user to access /profile without warning toast', async () => {
      authServiceMock.sessionState.set('authenticated');
      authServiceMock.mustChangePassword.set(true);

      const route = createRouteSnapshot();
      const state = createStateSnapshot(`${ROUTES_REGISTRY.profile.router}?tab=security`);

      const result = await TestBed.runInInjectionContext(() => authGuard(route, state));

      expect(result).toBe(true);
      expect(messageServiceMock.add).not.toHaveBeenCalled();
    });
  });
});
