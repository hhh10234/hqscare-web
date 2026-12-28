import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { PaginatedListOfInputProductResponse as PaginatedListOfInputProductDto } from '@api/models/paginated-list-of-input-product-response';
import { AuthService } from '@core/auth/auth.service';
import { INPUT_PRODUCT_DEFAULT_FILTER } from '../constants/input-product.constants';
import { InputProductFormValue } from '../models/input-product.model';
import { InputProductService } from './input-product.service';

const product = {
  id: 'product-1',
  productName: 'Fertilizer',
  category: 'Nutrition',
  purchasePackage: '25 kg',
  brand: null,
  manufacturer: null,
  activeIngredient: null,
  rowVersion: '+/AQ==',
  status: 'Active',
} satisfies InputProductDto;

const draft: InputProductFormValue = {
  productName: ' Fertilizer ',
  category: ' Nutrition ',
  purchasePackage: ' 25 kg ',
  brand: '',
  manufacturer: '',
  activeIngredient: '',
};

/**
 * Creates a typed paginated response fixture.
 * @param items - Products returned on this page.
 * @param totalCount - Total products matching the query.
 * @returns {PaginatedListOfInputProductDto} Generated response fixture.
 */
function page(
  items: InputProductDto[] = [product],
  totalCount = items.length,
): PaginatedListOfInputProductDto {
  return {
    items,
    metadata: {
      pageNumber: 1,
      pageSize: 12,
      totalCount,
      totalPages: Math.ceil(totalCount / 12),
      hasPreviousPage: false,
      hasNextPage: totalCount > 12,
    },
  };
}

describe('InputProductService', () => {
  let service: InputProductService;
  let http: HttpTestingController;
  const auth = {
    currentRole: signal<string | null>('CooperativeRepresentative'),
    sessionEpoch: signal(1),
    sessionState: signal('authenticated'),
  };

  beforeEach(() => {
    auth.currentRole.set('CooperativeRepresentative');
    auth.sessionEpoch.set(1);
    auth.sessionState.set('authenticated');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: auth },
        InputProductService,
      ],
    });
    service = TestBed.inject(InputProductService);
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

  /**
   * Lets generated Promise invocations settle before their refresh requests are answered.
   * @returns {Promise<void>} Completes once the refresh requests have been sent.
   */
  async function settle(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }

  /**
   * Answers the list refresh of a write.
   * @returns {Promise<void>} Completes after flushing the refresh response.
   */
  async function flushReload(): Promise<void> {
    await settle();
    http.expectOne((request) => request.url === '/api/input-products').flush(page());
  }

  /** Answers the separate category refresh expected after a catalogue mutation. */
  function flushCategories(): void {
    http.expectOne({ method: 'GET', url: '/api/input-products/categories' }).flush(['Nutrition']);
  }

  it('loads the first page with filter query params', async () => {
    const pending = service.setFilter({
      searchTerm: ' Fertilizer ',
      category: ' Nutrition ',
      status: 'Active',
    });
    expect(service.loading()).toBe(true);
    expect(service.loadError()).toBeNull();
    const request = http.expectOne(
      (r) =>
        r.url === '/api/input-products' &&
        r.params.get('PageNumber') === '1' &&
        r.params.get('PageSize') === '12' &&
        r.params.get('SearchTerm') === 'Fertilizer' &&
        r.params.get('Category') === 'Nutrition' &&
        r.params.get('Status') === 'Active',
    );
    expect(request.request.method).toBe('GET');
    request.flush(page([product], 19));
    await pending;
    expect(service.items()).toEqual([product]);
    expect(service.totalCount()).toBe(19);
    expect(service.loading()).toBe(false);
  });

  it('setFilter resets pageIndex to 0', async () => {
    const paged = service.setPage({ pageIndex: 2, pageSize: 25, first: 50 });
    http
      .expectOne((r) => r.params.get('PageNumber') === '3' && r.params.get('PageSize') === '25')
      .flush(page());
    await paged;
    expect(service.pageIndex()).toBe(2);
    const filtered = service.setFilter({ ...INPUT_PRODUCT_DEFAULT_FILTER, searchTerm: 'updated' });
    expect(service.pageIndex()).toBe(0);
    expect(service.pageSize()).toBe(25);
    http
      .expectOne(
        (r) => r.params.get('PageNumber') === '1' && r.params.get('SearchTerm') === 'updated',
      )
      .flush(page());
    await filtered;
  });

  it('accepts supported page sizes and retains the last size for invalid events', async () => {
    for (const size of [12, 25, 50, 100]) {
      const pending = service.setPage({ pageIndex: 0, pageSize: size, first: 0 });
      const expectedSize = size === 100 ? 50 : size;
      http.expectOne((r) => r.params.get('PageSize') === String(expectedSize)).flush(page());
      await pending;
      expect(service.pageSize()).toBe(expectedSize);
    }
  });

  it('ignores a stale list response', async () => {
    const first = service.load();
    const oldRequest = http.expectOne((r) => r.url === '/api/input-products');
    const second = service.setFilter({ ...INPUT_PRODUCT_DEFAULT_FILTER, searchTerm: 'new' });
    const newRequest = http.expectOne((r) => r.params.get('SearchTerm') === 'new');
    const latest = { ...product, productName: 'Latest' };
    newRequest.flush(page([latest], 22));
    await second;
    oldRequest.flush(page([product], 1));
    await first;
    expect(service.items()).toEqual([latest]);
    expect(service.totalCount()).toBe(22);
    expect(service.loading()).toBe(false);
  });

  it('does not end loading or expose errors for superseded list requests', async () => {
    const first = service.load();
    const oldRequest = http.expectOne((r) => r.url === '/api/input-products');
    const second = service.load();
    const latestRequest = http.expectOne((r) => r.url === '/api/input-products');
    oldRequest.flush({}, { status: 503, statusText: 'Unavailable' });
    await first;
    expect(service.loading()).toBe(true);
    expect(service.loadError()).toBeNull();
    latestRequest.flush(page());
    await second;
  });

  it('canManage is true only for CooperativeRepresentative', () => {
    expect(service.canManage()).toBe(true);
    for (const role of ['OrchardOwner', 'Worker', 'Admin', null]) {
      auth.currentRole.set(role);
      expect(service.canManage()).toBe(false);
    }
  });

  it('gets product detail and returns parsed detail failures', async () => {
    const pending = service.getById(product.id);
    http.expectOne('/api/input-products/product-1').flush(product);
    expect(await pending).toEqual({ ok: true, value: product });
    expect(service.selected()).toEqual(product);
    const missing = service.getById('missing');
    http
      .expectOne('/api/input-products/missing')
      .flush(
        { errorCode: 'InputProduct.NotFound', traceId: 'trace-get' },
        { status: 404, statusText: 'Not Found' },
      );
    expect(await missing).toMatchObject({
      ok: false,
      error: { kind: 'notFound', traceId: 'trace-get' },
    });
  });

  it('creates normalized product data and reloads the catalogue', async () => {
    const pending = service.create(draft);
    expect(service.saving()).toBe(true);
    const request = http.expectOne('/api/input-products');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      productName: 'Fertilizer',
      category: 'Nutrition',
      purchasePackage: '25 kg',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
    });
    request.flush({ id: 'created-id' });
    await flushReload();
    flushCategories();
    expect(await pending).toEqual({ ok: true, value: 'created-id' });
    expect(service.saving()).toBe(false);
  });

  it('sends rowVersion in update, status and delete requests', async () => {
    const update = service.update(product.id, draft, product.rowVersion);
    const put = http.expectOne('/api/input-products/product-1');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({
      productName: 'Fertilizer',
      category: 'Nutrition',
      purchasePackage: '25 kg',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: '+/AQ==',
    });
    put.flush(null);
    await flushReload();
    flushCategories();
    expect(await update).toEqual({ ok: true, value: undefined });

    for (const isActive of [false, true]) {
      const status = service.setStatus(product.id, isActive, product.rowVersion);
      const request = http.expectOne('/api/input-products/product-1/status');
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({ isActive, rowVersion: '+/AQ==' });
      request.flush(null);
      await flushReload();
      http.expectNone('/api/input-products/categories');
      expect(await status).toEqual({ ok: true, value: undefined });
    }

    const remove = service.remove(product.id, product.rowVersion);
    const request = http.expectOne(
      (r) => r.url === '/api/input-products/product-1' && r.params.get('rowVersion') === '+/AQ==',
    );
    expect(request.request.method).toBe('DELETE');
    request.flush(null);
    await flushReload();
    flushCategories();
    expect(await remove).toEqual({ ok: true, value: undefined });
  });

  it('returns ok:false with parsed error and resets saving on failure', async () => {
    const pending = service.create(draft);
    http
      .expectOne('/api/input-products')
      .flush(
        { errorCode: 'InputProduct.NameAlreadyExists', traceId: 'trace-save' },
        { status: 409, statusText: 'Conflict' },
      );
    expect(await pending).toMatchObject({
      ok: false,
      error: { kind: 'duplicate', traceId: 'trace-save' },
    });
    expect(service.saving()).toBe(false);
    http.expectNone((r) => r.url === '/api/input-products');
  });

  it('steps back one page after deleting the last item of a page', async () => {
    const paged = service.setPage({ pageIndex: 1, pageSize: 12, first: 12 });
    http.expectOne((r) => r.params.get('PageNumber') === '2').flush(page([product], 13));
    await paged;
    const selected = service.getById(product.id);
    http.expectOne('/api/input-products/product-1').flush(product);
    await selected;
    const remove = service.remove(product.id, product.rowVersion);
    http.expectOne((r) => r.method === 'DELETE').flush(null);
    await settle();
    flushCategories();
    http
      .expectOne((r) => r.url === '/api/input-products' && r.params.get('PageNumber') === '1')
      .flush(page([], 12));
    expect(await remove).toEqual({ ok: true, value: undefined });
    expect(service.pageIndex()).toBe(0);
    expect(service.selected()).toBeNull();
  });

  it('moves back to the last page when a status filter empties the current page', async () => {
    const paged = service.setPage({ pageIndex: 1, pageSize: 12, first: 12 });
    http
      .expectOne((r) => r.url === '/api/input-products' && r.params.get('PageNumber') === '2')
      .flush(page([], 5));
    for (let i = 0; i < 6; i++) await Promise.resolve();
    http
      .expectOne((r) => r.url === '/api/input-products' && r.params.get('PageNumber') === '1')
      .flush(page([product], 5));
    await paged;
    expect(service.pageIndex()).toBe(0);
    expect(service.items()).toEqual([product]);
  });

  it('keeps the current page when deleting from a page with multiple products', async () => {
    const pending = service.setPage({ pageIndex: 1, pageSize: 12, first: 12 });
    http
      .expectOne((r) => r.url === '/api/input-products')
      .flush(page([product, { ...product, id: 'product-2' }], 14));
    await pending;
    const remove = service.remove(product.id, product.rowVersion);
    http.expectOne((r) => r.method === 'DELETE').flush(null);
    await settle();
    flushCategories();
    http.expectOne((r) => r.params.get('PageNumber') === '2').flush(page());
    await remove;
    expect(service.pageIndex()).toBe(1);
  });

  it('preserves successful mutation outcomes when the list refresh fails', async () => {
    const pending = service.update(product.id, draft, product.rowVersion);
    http.expectOne('/api/input-products/product-1').flush(null);
    await settle();
    flushCategories();
    http
      .expectOne((r) => r.url === '/api/input-products')
      .flush({}, { status: 503, statusText: 'Unavailable' });
    expect(await pending).toEqual({ ok: true, value: undefined });
    expect(service.loadError()?.kind).toBe('network');
    expect(service.saving()).toBe(false);
  });

  it('records list failures and clears errors on retry', async () => {
    const pending = service.load();
    http
      .expectOne((r) => r.url === '/api/input-products')
      .flush({ traceId: 'trace-load' }, { status: 500, statusText: 'Error' });
    await pending;
    expect(service.loadError()).toMatchObject({ kind: 'network', traceId: 'trace-load' });
    expect(service.loading()).toBe(false);
    const retry = service.load();
    expect(service.loadError()).toBeNull();
    http.expectOne((r) => r.url === '/api/input-products').flush(page());
    await retry;
  });

  it('ignores session-discarded list failures', async () => {
    const pending = service.load();
    const error = Object.assign(new ProgressEvent('error'), { name: 'SessionDiscardedError' });
    http.expectOne((r) => r.url === '/api/input-products').error(error);
    await pending;
    expect(service.loadError()).toBeNull();
    expect(service.loading()).toBe(false);
  });

  it('resets state when the session epoch changes', async () => {
    const pending = service.setPage({ pageIndex: 2, pageSize: 50, first: 100 });
    http.expectOne((r) => r.url === '/api/input-products').flush(page());
    await pending;
    const detail = service.getById(product.id);
    http.expectOne('/api/input-products/product-1').flush(product);
    await detail;
    const filtered = service.setFilter({
      searchTerm: 'name',
      category: 'type',
      status: 'Inactive',
    });
    const oldList = http.expectOne((r) => r.url === '/api/input-products');
    const mutation = service.create(draft);
    const oldCreate = http.expectOne('/api/input-products');
    auth.sessionEpoch.set(2);
    TestBed.tick();
    expect(service.items()).toEqual([]);
    expect(service.totalCount()).toBe(0);
    expect(service.pageIndex()).toBe(0);
    expect(service.pageSize()).toBe(12);
    expect(service.filter()).toEqual(INPUT_PRODUCT_DEFAULT_FILTER);
    expect(service.selected()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.saving()).toBe(false);
    expect(service.loadError()).toBeNull();
    oldList.flush(page());
    oldCreate.flush({ id: 'old-id' });
    await filtered;
    expect(await mutation).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(service.items()).toEqual([]);
    http.expectNone((r) => r.url === '/api/input-products');
  });

  it('discards old detail successes and failures after session changes', async () => {
    const first = service.getById(product.id);
    const request = http.expectOne('/api/input-products/product-1');
    auth.sessionEpoch.set(2);
    TestBed.tick();
    request.flush(product);
    expect(await first).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(service.selected()).toBeNull();
    const second = service.getById(product.id);
    const failed = http.expectOne('/api/input-products/product-1');
    auth.sessionEpoch.set(3);
    TestBed.tick();
    failed.flush({}, { status: 404, statusText: 'Not Found' });
    expect(await second).toMatchObject({ ok: false, error: { kind: 'discarded' } });
  });

  it('keeps saving true until overlapping mutations in the current session settle', async () => {
    const first = service.create(draft);
    const firstRequest = http.expectOne('/api/input-products');
    const second = service.update(product.id, draft, product.rowVersion);
    const secondRequest = http.expectOne('/api/input-products/product-1');
    firstRequest.flush({}, { status: 400, statusText: 'Bad Request' });
    await first;
    expect(service.saving()).toBe(true);
    secondRequest.flush({}, { status: 409, statusText: 'Conflict' });
    await second;
    expect(service.saving()).toBe(false);
  });

  it('does not let old mutation failures clear the new session saving flag', async () => {
    const first = service.create(draft);
    const oldRequest = http.expectOne('/api/input-products');
    auth.sessionEpoch.set(2);
    const second = service.create(draft);
    const newRequest = http.expectOne('/api/input-products');
    TestBed.tick();
    oldRequest.flush({}, { status: 409, statusText: 'Conflict' });
    expect(await first).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(service.saving()).toBe(true);
    newRequest.flush({}, { status: 400, statusText: 'Bad Request' });
    await second;
    expect(service.saving()).toBe(false);
  });
});
