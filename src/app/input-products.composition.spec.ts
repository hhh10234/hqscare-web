import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { authGuard } from '@core/routing/auth.guard';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routePrefix } from '@core/routing/route-prefix';
import {
  CATALOG_INPUT_PRODUCTS_ROUTE,
  OWNER_INPUT_PRODUCTS_ROUTE,
} from './input-products.composition';
import { InputProductList } from '@features/catalogs/input-products/input-product-list';
import { InputProductService } from '@features/catalogs/input-products/services/input-product.service';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class ForbiddenStub {}

describe('INPUT_PRODUCTS_ROUTES', () => {
  it.each([
    [CATALOG_INPUT_PRODUCTS_ROUTE, ROUTE_LINKS.inputProducts],
    [OWNER_INPUT_PRODUCTS_ROUTE, ROUTE_LINKS.ownerInputProducts],
  ] as const)('loads the guarded shared component from each registry page', async (route, item) => {
    expect(item.protected).toBe(true);
    expect(route.path).toBe('input-products');
    expect(route.title).toBe('Input Product Catalog');
    expect(route.data?.['routeItem']).toBe(item);
    expect(route.data?.['roles']).toBe(item.role);
    expect(route.data?.['roles']).toEqual(['CooperativeRepresentative', 'OrchardOwner']);
    expect(route.canActivate).toEqual([authGuard]);
    expect(route.canDeactivate).toBeUndefined();
    if (!route.loadComponent)
      throw new Error('Input product route must define a lazy component loader.');
    expect(await route.loadComponent()).toBe(InputProductList);
  });

  describe('real Router role navigation', () => {
    const currentRole = signal<string | null>(null);

    beforeEach(() => {
      currentRole.set(null);
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTranslateService(),
          provideRouter([
            routePrefix(ROUTES_REGISTRY.catalogs, [CATALOG_INPUT_PRODUCTS_ROUTE]),
            routePrefix(ROUTES_REGISTRY.supplies, [OWNER_INPUT_PRODUCTS_ROUTE]),
            {
              path: ROUTE_LINKS.forbidden.path,
              component: ForbiddenStub,
            },
          ]),
          Api,
          MessageService,
          {
            provide: AuthService,
            useValue: {
              sessionState: signal('authenticated'),
              sessionEpoch: signal(1),
              currentRole,
              role: currentRole,
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
        ],
      });
      const products = TestBed.inject(InputProductService);
      vi.spyOn(products, 'setFilter').mockResolvedValue(undefined);
    });

    afterEach(() => {
      try {
        TestBed.inject(HttpTestingController).verify();
      } finally {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
      }
    });

    it.each([
      ['CooperativeRepresentative', '/catalogs/input-products'],
      ['OrchardOwner', '/supplies/input-products'],
    ])('allows %s on %s', async (role, url) => {
      currentRole.set(role);
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl(url, InputProductList);
      TestBed.inject(HttpTestingController)
        .expectOne({
          method: 'GET',
          url: '/api/input-products/categories',
        })
        .flush([]);
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(InputProductList);
      expect(TestBed.inject(Router).url).toBe(url);
      expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
        'Input Product Catalog',
      );
    });

    it.each([
      ['Worker', '/catalogs/input-products'],
      ['UnknownRole', '/supplies/input-products'],
    ])('redirects authenticated %s from %s to forbidden', async (role, url) => {
      currentRole.set(role);
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl(url, ForbiddenStub);

      expect(TestBed.inject(Router).url).toBe('/403');
      expect(component).toBeInstanceOf(ForbiddenStub);
      expect(TestBed.inject(InputProductService).setFilter).not.toHaveBeenCalled();
    });
  });
});
