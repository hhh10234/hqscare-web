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
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { InputProductList } from './list/input-product-list';
import { InputProductService } from './services/input-product.service';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class ForbiddenStub {}

describe('INPUT_PRODUCTS_ROUTES', () => {
  it('has exactly one protected leaf from the registry', async () => {
    expect(ROUTES_REGISTRY.inputProducts.protected).toBe(true);

    const { INPUT_PRODUCTS_ROUTES } = await import('./input-products.routes');
    expect(INPUT_PRODUCTS_ROUTES).toHaveLength(1);
    const route = INPUT_PRODUCTS_ROUTES[0];
    expect(route.path).toBe('input-products');
    expect(route.title).toBe('Input Product Catalog');
    expect(route.data?.['routeItem']).toBe(ROUTES_REGISTRY.inputProducts);
    expect(route.data?.['roles']).toBe(ROUTES_REGISTRY.inputProducts.role);
    expect(route.data?.['roles']).toEqual(['CooperativeRepresentative', 'OrchardOwner']);
    expect(route.canActivate).toEqual([authGuard]);
    expect(route.canDeactivate).toBeUndefined();
  });

  it('lazy loads InputProductList', async () => {
    const { INPUT_PRODUCTS_ROUTES } = await import('./input-products.routes');
    const loadComponent = INPUT_PRODUCTS_ROUTES[0].loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Input product route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(InputProductList);
  });

  describe('real Router role navigation', () => {
    const currentRole = signal<string | null>(null);

    beforeEach(async () => {
      currentRole.set(null);
      const { INPUT_PRODUCTS_ROUTES } = await import('./input-products.routes');
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTranslateService(),
          provideRouter([
            ...INPUT_PRODUCTS_ROUTES,
            {
              path: ROUTES_REGISTRY.forbidden.path,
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
      vi.spyOn(TestBed.inject(InputProductService), 'setFilter').mockResolvedValue(undefined);
    });

    afterEach(() => {
      TestBed.inject(HttpTestingController).verify();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    });

    it.each(['CooperativeRepresentative', 'OrchardOwner'])('allows %s', async (role) => {
      currentRole.set(role);
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl('/input-products', InputProductList);
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(InputProductList);
      expect(TestBed.inject(Router).url).toBe('/input-products');
      expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
        'Input Product Catalog',
      );
    });

    it.each(['Worker', 'UnknownRole'])('redirects authenticated %s to forbidden', async (role) => {
      currentRole.set(role);
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl('/input-products', ForbiddenStub);

      expect(TestBed.inject(Router).url).toBe('/403');
      expect(component).toBeInstanceOf(ForbiddenStub);
      expect(TestBed.inject(InputProductService).setFilter).not.toHaveBeenCalled();
    });
  });
});
