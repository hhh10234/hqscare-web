import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '@api/api-configuration';
import { InputProductsService } from './input-products.service';

describe('InputProductsService generated HTTP contract', () => {
  let http: HttpTestingController;
  let service: InputProductsService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: 'https://api.example.test' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(InputProductsService);
  });
  afterEach(() => http.verify());
  it('uses generated query names and preserves server metadata', async () => {
    const pending = service.list({
      PageNumber: 3,
      PageSize: 25,
      SearchTerm: 'NPK',
      Category: 'Fertilizer',
      Status: 'Active',
    });
    const request = http.expectOne((r) => r.url === 'https://api.example.test/api/input-products');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys()).toEqual([
      'PageNumber',
      'PageSize',
      'SearchTerm',
      'Status',
      'Category',
    ]);
    expect(request.request.params.get('PageNumber')).toBe('3');
    expect(request.request.params.get('PageSize')).toBe('25');
    expect(request.request.params.get('SearchTerm')).toBe('NPK');
    expect(request.request.params.get('Category')).toBe('Fertilizer');
    expect(request.request.params.get('Status')).toBe('Active');
    const response = {
      items: [],
      metadata: {
        pageNumber: 3,
        pageSize: 25,
        totalCount: 76,
        totalPages: 4,
        hasPreviousPage: true,
        hasNextPage: true,
      },
    };
    request.flush(response);
    expect(await pending).toEqual(response);
  });
  it('omits absent filters and requests fresh details through the generated route', async () => {
    const list = service.list({ PageNumber: 1, PageSize: 25 });
    const listRequest = http.expectOne((r) => r.url.endsWith('/api/input-products'));
    expect(listRequest.request.params.keys()).toEqual(['PageNumber', 'PageSize']);
    listRequest.flush({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await list;
    const id = '11111111-1111-4111-8111-111111111111';
    const pending = service.detail(id);
    const request = http.expectOne('https://api.example.test/api/input-products/' + id);
    expect(request.request.method).toBe('GET');
    const product = {
      id,
      productName: 'NPK',
      category: 'Fertilizer',
      purchasePackage: '25 kg bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      status: 'Active',
    };
    request.flush(product);
    expect(await pending).toEqual(product);
  });
  it('attaches opt-in ownership for product detail references without changing legacy callers', async () => {
    /** @returns {boolean} Whether the reference detail still belongs to its caller. */
    const owns = () => true;
    const pending = service.detail('reference', owns);
    const request = http.expectOne('https://api.example.test/api/input-products/reference');
    expect(request.request.context.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    request.flush({ id: 'reference' });
    expect(await pending).toEqual({ id: 'reference' });
  });
});
