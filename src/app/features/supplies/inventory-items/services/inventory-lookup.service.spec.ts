import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { PaginatedListOfInputProductResponse as PaginatedListOfInputProductDto } from '@api/models/paginated-list-of-input-product-response';
import { PaginatedListOfUnitResponse as PaginatedListOfUnitDto } from '@api/models/paginated-list-of-unit-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { AuthService } from '@core/auth/auth.service';
import { InventoryLookupService } from './inventory-lookup.service';

const unit = {
  id: 'unit-1',
  code: 'KG',
  name: 'kg',
  description: null,
  rowVersion: 'AQ==',
  status: 'Active',
} satisfies UnitDto;
const product = {
  id: 'product-1',
  productName: 'Fertilizer',
  category: 'Nutrition',
  purchasePackage: '25 kg',
  brand: null,
  manufacturer: null,
  activeIngredient: null,
  rowVersion: 'AQ==',
  status: 'Active',
} satisfies InputProductDto;

/**
 * Builds an active-unit page fixture.
 * @param totalCount - Total available records.
 * @returns {PaginatedListOfUnitDto} Typed unit lookup response.
 */
function unitsPage(totalCount = 1): PaginatedListOfUnitDto {
  return {
    items: [unit],
    metadata: {
      pageNumber: 1,
      pageSize: 100,
      totalCount,
      totalPages: Math.ceil(totalCount / 100),
      hasPreviousPage: false,
      hasNextPage: totalCount > 100,
    },
  };
}

/**
 * Builds an active-product page fixture.
 * @param totalCount - Total available records.
 * @returns {PaginatedListOfInputProductDto} Typed product lookup response.
 */
function productsPage(totalCount = 1): PaginatedListOfInputProductDto {
  return { ...unitsPage(totalCount), items: [product] };
}

describe('InventoryLookupService', () => {
  let service: InventoryLookupService;
  let http: HttpTestingController;
  const auth = { sessionEpoch: signal(1) };

  beforeEach(() => {
    auth.sessionEpoch.set(1);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: auth },
        InventoryLookupService,
      ],
    });
    service = TestBed.inject(InventoryLookupService);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('loads active units and products once (single flight)', async () => {
    const first = service.ensureLoaded();
    const second = service.ensureLoaded();
    expect(first).toBe(second);
    expect(service.loading()).toBe(true);
    for (const url of ['/api/units', '/api/input-products']) {
      const request = http.expectOne((r) => r.url === url);
      expect(request.request.params.keys().sort()).toEqual(['PageNumber', 'PageSize', 'Status']);
      expect(request.request.params.get('PageNumber')).toBe('1');
      expect(request.request.params.get('PageSize')).toBe('100');
      expect(request.request.params.get('Status')).toBe('Active');
      request.flush(url === '/api/units' ? unitsPage() : productsPage());
    }
    await Promise.all([first, second]);
    expect(service.units()).toEqual([unit]);
    expect(service.products()).toEqual([product]);
    expect(service.loading()).toBe(false);
    expect(service.loadFailed()).toBe(false);
    await service.ensureLoaded();
    http.expectNone(() => true);
  });

  it('loads all pages before publishing complete lookups', async () => {
    const pending = service.ensureLoaded();
    const allUnits = Array.from({ length: 101 }, (_, index) => ({ ...unit, id: 'unit-' + index }));
    const allProducts = Array.from({ length: 102 }, (_, index) => ({
      ...product,
      id: 'product-' + index,
    }));
    const firstUnits = unitsPage(allUnits.length);
    const firstProducts = productsPage(allProducts.length);
    http
      .expectOne((r) => r.url === '/api/units')
      .flush({ ...firstUnits, items: allUnits.slice(0, 100) });
    http
      .expectOne((r) => r.url === '/api/input-products')
      .flush({
        ...firstProducts,
        items: allProducts.slice(0, 100),
      });
    expect(service.units()).toEqual([]);
    expect(service.products()).toEqual([]);
    for (const url of ['/api/units', '/api/input-products']) {
      const request = await vi.waitFor(() =>
        http.expectOne((r) => r.url === url && r.params.get('PageNumber') === '2'),
      );
      const first = url === '/api/units' ? firstUnits : firstProducts;
      const items = url === '/api/units' ? allUnits : allProducts;
      expect(request.request.params.get('PageSize')).toBe('100');
      expect(request.request.params.get('Status')).toBe('Active');
      request.flush({
        items: items.slice(100),
        metadata: { ...first.metadata, pageNumber: 2, hasPreviousPage: true, hasNextPage: false },
      });
    }
    await pending;
    expect(service.units()).toEqual(allUnits);
    expect(service.products()).toEqual(allProducts);
    expect(service.unitsTruncated()).toBe(false);
    expect(service.productsTruncated()).toBe(false);
    http.expectNone(() => true);
    const reload = service.reload();
    http.expectOne((r) => r.url === '/api/units').flush(unitsPage());
    http.expectOne((r) => r.url === '/api/input-products').flush(productsPage());
    await reload;
    expect(service.unitsTruncated()).toBe(false);
    expect(service.productsTruncated()).toBe(false);
  });

  it('reload refetches', async () => {
    const pending = service.ensureLoaded();
    http.expectOne((r) => r.url === '/api/units').flush(unitsPage());
    http.expectOne((r) => r.url === '/api/input-products').flush(productsPage());
    await pending;
    const reload = service.reload();
    expect(service.units()).toEqual([]);
    expect(service.products()).toEqual([]);
    http
      .expectOne((r) => r.url === '/api/units')
      .flush({ ...unitsPage(), items: [{ ...unit, name: 'New unit' }] });
    http.expectOne((r) => r.url === '/api/input-products').flush(productsPage());
    await reload;
    expect(service.units()).toEqual([{ ...unit, name: 'New unit' }]);
  });

  it('drops results from an old session', async () => {
    const pending = service.ensureLoaded();
    const oldUnits = http.expectOne((r) => r.url === '/api/units');
    const oldProducts = http.expectOne((r) => r.url === '/api/input-products');
    auth.sessionEpoch.set(2);
    TestBed.tick();
    expect(service.units()).toEqual([]);
    expect(service.products()).toEqual([]);
    expect(service.loading()).toBe(false);
    expect(service.loadFailed()).toBe(false);
    expect(service.unitsTruncated()).toBe(false);
    expect(service.productsTruncated()).toBe(false);
    const current = service.ensureLoaded();
    const currentUnits = http.expectOne((r) => r.url === '/api/units');
    const currentProducts = http.expectOne((r) => r.url === '/api/input-products');
    oldUnits.flush(unitsPage(101));
    oldProducts.flush(productsPage(102));
    await pending;
    expect(service.loading()).toBe(true);
    expect(service.units()).toEqual([]);
    expect(service.ensureLoaded()).toBe(current);
    currentUnits.flush(unitsPage());
    currentProducts.flush(productsPage());
    await current;
    expect(service.units()).toEqual([unit]);
    expect(service.unitsTruncated()).toBe(false);
  });

  it('drops failures from old generations and keeps the replacement pending', async () => {
    const first = service.ensureLoaded();
    const oldUnits = http.expectOne((r) => r.url === '/api/units');
    const oldProducts = http.expectOne((r) => r.url === '/api/input-products');
    const current = service.reload();
    const currentUnits = http.expectOne((r) => r.url === '/api/units');
    const currentProducts = http.expectOne((r) => r.url === '/api/input-products');
    oldUnits.flush({}, { status: 503, statusText: 'Unavailable' });
    oldProducts.flush(productsPage());
    await first;
    expect(service.loadFailed()).toBe(false);
    expect(service.loading()).toBe(true);
    expect(service.ensureLoaded()).toBe(current);
    currentUnits.flush(unitsPage());
    currentProducts.flush(productsPage());
    await current;
  });

  it('records lookup failures and allows another attempt without caching partial data', async () => {
    const pending = service.ensureLoaded();
    http.expectOne((r) => r.url === '/api/units').flush(unitsPage());
    http
      .expectOne((r) => r.url === '/api/input-products')
      .flush({}, { status: 500, statusText: 'Error' });
    await pending;
    expect(service.loadFailed()).toBe(true);
    expect(service.loading()).toBe(false);
    expect(service.units()).toEqual([]);
    expect(service.products()).toEqual([]);
    const retry = service.ensureLoaded();
    expect(service.loadFailed()).toBe(false);
    http.expectOne((r) => r.url === '/api/units').flush(unitsPage());
    http.expectOne((r) => r.url === '/api/input-products').flush(productsPage());
    await retry;
    expect(service.loadFailed()).toBe(false);
  });
});
