import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { CatalogsService } from './catalogs.service';
describe('Catalog generated transport', () => {
  let service: CatalogsService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CatalogsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  const id = '11111111-1111-4111-8111-111111111111';
  it('fruitTypesGetPaged: uses the correct route, query and write contract', async () => {
    const result = service.fruitTypesGetPaged({
      PageNumber: 2,
      PageSize: 25,
      SearchTerm: 'a & b',
      Status: 'Active',
    });
    const request = http.expectOne((request) => request.url === `/api/fruit-types`);
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.params.get('PageNumber')).toBe('2');
    expect(request.request.params.get('PageSize')).toBe('25');
    expect(request.request.params.get('SearchTerm')).toBe('a & b');
    expect(request.request.params.get('Status')).toBe('Active');
    request.flush({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
    await expect(result).resolves.toEqual({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
  });
  it('fruitTypesGetById: uses the correct route, query and write contract', async () => {
    const result = service.fruitTypesGetById({ id });
    const request = http.expectOne(`/api/fruit-types/${id}`);
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    request.flush({
      id,
      name: 'Name',
      description: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
    });
    await expect(result).resolves.toEqual({
      id,
      name: 'Name',
      description: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
    });
  });
  it('fruitTypesCreate: uses the correct route, query and write contract', async () => {
    const body = { name: 'Name', description: null };
    const result = service.fruitTypesCreate({ body });
    const request = http.expectOne(`/api/fruit-types`);
    expect(request.request.method).toBe('POST');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush({ id });
    await expect(result).resolves.toEqual({ id });
  });
  it('fruitTypesUpdate: uses the correct route, query and write contract', async () => {
    const body = { name: 'Updated', description: null, rowVersion: 'AAAAAAAAAAE=' };
    const result = service.fruitTypesUpdate({ id, body });
    const request = http.expectOne(`/api/fruit-types/${id}`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
  it('fruitTypesUpdateStatus: uses the correct route, query and write contract', async () => {
    const body = { isActive: false, rowVersion: 'AAAAAAAAAAE=' };
    const result = service.fruitTypesUpdateStatus({ id, body });
    const request = http.expectOne(`/api/fruit-types/${id}/status`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
  it('varietiesGetPaged: uses the correct route, query and write contract', async () => {
    const result = service.varietiesGetPaged({
      PageNumber: 2,
      PageSize: 25,
      SearchTerm: 'a & b',
      Status: 'Active',
      FruitTypeId: id,
    });
    const request = http.expectOne((request) => request.url === `/api/varieties`);
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.params.get('PageNumber')).toBe('2');
    expect(request.request.params.get('PageSize')).toBe('25');
    expect(request.request.params.get('SearchTerm')).toBe('a & b');
    expect(request.request.params.get('Status')).toBe('Active');
    expect(request.request.params.get('FruitTypeId')).toBe(id);
    request.flush({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
    await expect(result).resolves.toEqual({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
  });
  it('varietiesGetById: uses the correct route, query and write contract', async () => {
    const result = service.varietiesGetById({ id });
    const request = http.expectOne(`/api/varieties/${id}`);
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    request.flush({
      id,
      name: 'Name',
      description: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
      fruitTypeId: id,
      fruitTypeName: 'Fruit',
    });
    await expect(result).resolves.toEqual({
      id,
      name: 'Name',
      description: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
      fruitTypeId: id,
      fruitTypeName: 'Fruit',
    });
  });
  it('varietiesCreate: uses the correct route, query and write contract', async () => {
    const body = { name: 'Name', description: null, fruitTypeId: id };
    const result = service.varietiesCreate({ body });
    const request = http.expectOne(`/api/varieties`);
    expect(request.request.method).toBe('POST');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush({ id });
    await expect(result).resolves.toEqual({ id });
  });
  it('varietiesUpdate: uses the correct route, query and write contract', async () => {
    const body = { name: 'Updated', description: null, rowVersion: 'AAAAAAAAAAE=' };
    const result = service.varietiesUpdate({ id, body });
    const request = http.expectOne(`/api/varieties/${id}`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
  it('varietiesUpdateStatus: uses the correct route, query and write contract', async () => {
    const body = { isActive: false, rowVersion: 'AAAAAAAAAAE=' };
    const result = service.varietiesUpdateStatus({ id, body });
    const request = http.expectOne(`/api/varieties/${id}/status`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
  it('unitsGetPaged: uses the correct route, query and write contract', async () => {
    const result = service.unitsGetPaged({
      PageNumber: 2,
      PageSize: 25,
      SearchTerm: 'a & b',
      Status: 'Active',
    });
    const request = http.expectOne((request) => request.url === `/api/units`);
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.params.get('PageNumber')).toBe('2');
    expect(request.request.params.get('PageSize')).toBe('25');
    expect(request.request.params.get('SearchTerm')).toBe('a & b');
    expect(request.request.params.get('Status')).toBe('Active');
    request.flush({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
    await expect(result).resolves.toEqual({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });
  });
  it('unitsGetById: uses the correct route, query and write contract', async () => {
    const result = service.unitsGetById({ id });
    const request = http.expectOne(`/api/units/${id}`);
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    request.flush({
      id,
      code: 'A',
      name: 'Name',
      description: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
    });
    await expect(result).resolves.toEqual({
      id,
      code: 'A',
      name: 'Name',
      description: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
    });
  });
  it('unitsCreate: uses the correct route, query and write contract', async () => {
    const body = { code: 'A', name: 'Name', description: null };
    const result = service.unitsCreate({ body });
    const request = http.expectOne(`/api/units`);
    expect(request.request.method).toBe('POST');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush({ id });
    await expect(result).resolves.toEqual({ id });
  });
  it('unitsCreateByName: uses the correct route, query and write contract', async () => {
    const body = { name: 'Kilogram', description: null };
    const result = service.unitsCreateByName({ body });
    const request = http.expectOne(`/api/units/by-name`);
    expect(request.request.method).toBe('POST');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush({ id });
    await expect(result).resolves.toEqual({ id });
  });
  it('unitsUpdate: uses the correct route, query and write contract', async () => {
    const body = { name: 'Updated', description: null, rowVersion: 'AAAAAAAAAAE=' };
    const result = service.unitsUpdate({ id, body });
    const request = http.expectOne(`/api/units/${id}`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
  it('unitsUpdateStatus: uses the correct route, query and write contract', async () => {
    const body = { isActive: false, rowVersion: 'AAAAAAAAAAE=' };
    const result = service.unitsUpdateStatus({ id, body });
    const request = http.expectOne(`/api/units/${id}/status`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
});
