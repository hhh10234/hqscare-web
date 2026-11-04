import { Route } from '@angular/router';
import { appConfig } from '@app/app.config';
import { routes } from '@app/app.routes';
import { AuthService } from '@core/auth/auth.service';
import { ORCHARD_ROUTES } from '@features/orchard/orchard.routes';
import { isRecord } from '@shared/utils/type-guards.util';
import { orchardPreviewHttpInterceptor } from './orchard-preview-http.interceptor';
import { OrchardPreviewHostComponent } from './orchard-preview.host';
import { PreviewAuthService } from './preview-auth.fixture';

/**
 * Type guard checking if an unknown value is an array of Route objects.
 *
 * @param {unknown} val - Target to inspect.
 * @returns {boolean} True if val is an array.
 */
function isRouteArray(val: unknown): val is Route[] {
  return Array.isArray(val);
}

/**
 * Recursively extracts and flattens all nested providers, including EnvironmentProviders
 * and internal ɵproviders arrays.
 *
 * @param {unknown[]} providers - Array of providers to unwrap.
 * @returns {unknown[]} Flattened array of individual provider items.
 */
function flattenProviders(providers: unknown[]): unknown[] {
  const flattened: unknown[] = [];
  for (const p of providers) {
    if (Array.isArray(p)) {
      flattened.push(...flattenProviders(p));
    } else if (isRecord(p) && 'ɵproviders' in p) {
      const nested = p['ɵproviders'];
      if (Array.isArray(nested)) {
        flattened.push(...flattenProviders(nested));
      }
    } else if (p !== undefined) {
      flattened.push(p);
    }
  }
  return flattened;
}

/**
 * Recursively verifies that a Route and all its children/lazy loaders do not reference
 * preview host components or preview files.
 *
 * @param {Route[]} routeList - List of routes to inspect.
 */
async function verifyRouteTree(routeList: Route[]): Promise<void> {
  for (const r of routeList) {
    expect(r.path).not.toContain('preview');
    expect(r.component).not.toBe(OrchardPreviewHostComponent);

    if (typeof r.loadComponent === 'function') {
      const loaded = await r.loadComponent();
      expect(loaded).not.toBe(OrchardPreviewHostComponent);
    }

    if (typeof r.loadChildren === 'function') {
      const children = await r.loadChildren();
      if (isRouteArray(children)) {
        await verifyRouteTree(children);
      }
    }

    if (r.children) {
      await verifyRouteTree(r.children);
    }

    if (r.providers) {
      const flattened = flattenProviders(r.providers);
      for (const p of flattened) {
        verifyProviderEntry(p);
      }
    }
  }
}

/**
 * Asserts that an individual provider entry does not reference PreviewAuthService
 * or orchardPreviewHttpInterceptor under any DI configuration strategy.
 *
 * @param {unknown} p - Provider entry to inspect.
 */
function verifyProviderEntry(p: unknown): void {
  expect(p).not.toBe(PreviewAuthService);
  expect(p).not.toBe(orchardPreviewHttpInterceptor);

  if (isRecord(p)) {
    if ('provide' in p) {
      expect(p['provide']).not.toBe(PreviewAuthService);
    }
    if ('useClass' in p) {
      expect(p['useClass']).not.toBe(PreviewAuthService);
    }
    if ('useValue' in p) {
      expect(p['useValue']).not.toBe(PreviewAuthService);
      expect(p['useValue']).not.toBe(orchardPreviewHttpInterceptor);
    }
    if ('useExisting' in p) {
      expect(p['useExisting']).not.toBe(PreviewAuthService);
    }
    if ('useFactory' in p) {
      expect(p['useFactory']).not.toBe(PreviewAuthService);
    }
  }
}

describe('Preview Tooling Isolation & Production Boundaries', () => {
  it('should deeply verify production app routes and lazy loaders do not reference preview tooling', async () => {
    await verifyRouteTree(routes);
  });

  it('should deeply verify production ORCHARD_ROUTES do not reference preview host or components', async () => {
    await verifyRouteTree(ORCHARD_ROUTES);
  });

  it('should deeply unwrap and verify appConfig providers exclude all preview fixtures and interceptors', () => {
    const rawProviders = appConfig.providers;
    expect(rawProviders).toBeDefined();

    const flattened = flattenProviders(rawProviders);
    expect(flattened.length).toBeGreaterThan(0);

    for (const p of flattened) {
      verifyProviderEntry(p);
    }
  });

  it('should verify production DI wiring does not resolve PreviewAuthService under any provider token', () => {
    const flattened = flattenProviders(appConfig.providers);
    const authProvider = flattened.find((p) => {
      if (isRecord(p) && 'provide' in p) {
        return p['provide'] === AuthService;
      }
      return false;
    });

    if (isRecord(authProvider)) {
      expect(authProvider['useClass']).not.toBe(PreviewAuthService);
      expect(authProvider['useValue']).not.toBe(PreviewAuthService);
    }
  });
});
