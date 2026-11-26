import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { MemberOrchardsService } from './member-orchards.service';
describe('Member orchard generated transport', () => {
  let service: MemberOrchardsService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MemberOrchardsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  const id = '11111111-1111-4111-8111-111111111111';
  it('encodes availableOnly only for the owner picker and sends account creation without orchardId', async () => {
    const lookup = service.owners({ AvailableOnly: true, PageNumber: 2, PageSize: 20 });
    const request = http.expectOne((req) => req.url === '/api/orchard-owners');
    expect(request.request.params.get('AvailableOnly')).toBe('true');
    expect(request.request.params.get('PageNumber')).toBe('2');
    expect(request.request.params.get('PageSize')).toBe('20');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    request.flush({ items: [], metadata: {} });
    await lookup;
    const all = service.owners({ PageNumber: 1, PageSize: 20 });
    const list = http.expectOne((req) => req.url === '/api/orchard-owners');
    expect(list.request.params.has('AvailableOnly')).toBe(false);
    list.flush({ items: [], metadata: {} });
    await all;
    const body = {
      username: 'owner_01',
      email: 'owner@example.com',
      fullName: 'Example Owner',
      phoneNumber: '0912345678',
      initialPassword: 'Example123!',
    };
    const create = service.createOwner({ body });
    const post = http.expectOne('/api/orchard-owners');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(body);
    expect(post.request.body).not.toHaveProperty('orchardId');
    expect(post.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    post.flush(
      { id, orchardId: null },
      { status: 201, statusText: 'Created', headers: { Location: `/api/orchard-owners/${id}` } },
    );
    await expect(create).resolves.toEqual({ id, orchardId: null });
  });
  it('reads a single orchard page with generated query encoding and form-owned errors', async () => {
    const result = service.list({
      PageNumber: 2,
      PageSize: 25,
      SearchTerm: 'a & b',
      Status: 'Active',
    });
    const request = http.expectOne((req) => req.url === '/api/member-orchards');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('PageNumber')).toBe('2');
    expect(request.request.params.get('SearchTerm')).toBe('a & b');
    expect(request.request.params.get('Status')).toBe('Active');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    const page = {
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    };
    request.flush(page);
    await expect(result).resolves.toEqual(page);
  });
  it('omits absent search and status parameters', async () => {
    const result = service.list({ PageNumber: 1, PageSize: 25 });
    const request = http.expectOne((req) => req.url === '/api/member-orchards');
    expect(request.request.params.has('SearchTerm')).toBe(false);
    expect(request.request.params.has('Status')).toBe(false);
    request.flush({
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
    await result;
  });
  it('calls GET /api/member-orchards/${id} with exact typed payload', async () => {
    const result = service.get({ id });
    const request = http.expectOne(`/api/member-orchards/${id}`);
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    request.flush({
      id,
      orchardCode: 'A',
      orchardName: 'Name',
      address: 'Address',
      approximateArea: null,
      contactInformation: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
    });
    await expect(result).resolves.toEqual({
      id,
      orchardCode: 'A',
      orchardName: 'Name',
      address: 'Address',
      approximateArea: null,
      contactInformation: null,
      status: 'Active',
      rowVersion: 'AAAAAAAAAAE=',
    });
  });
  it('calls POST /api/member-orchards-register with exact typed payload', async () => {
    const body = {
      orchardCode: 'A',
      orchardName: 'Name',
      address: 'Address',
      approximateArea: 12.5,
      contactInformation: null,
      targetOwnerId: id,
    };
    const result = service.register({ body });
    const request = http.expectOne(`/api/member-orchards-register`);
    expect(request.request.method).toBe('POST');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush({
      id,
      orchardCode: 'A',
      orchardName: 'Name',
      address: 'Address',
      approximateArea: 12.5,
      contactInformation: null,
      status: 'Active',
    });
    await expect(result).resolves.toEqual({
      id,
      orchardCode: 'A',
      orchardName: 'Name',
      address: 'Address',
      approximateArea: 12.5,
      contactInformation: null,
      status: 'Active',
    });
  });
  it('calls PUT /api/member-orchards/${id} with exact typed payload', async () => {
    const body = {
      orchardName: 'Updated',
      address: 'Address',
      approximateArea: null,
      contactInformation: null,
      rowVersion: 'AAAAAAAAAAE=',
    };
    const result = service.update({ id, body });
    const request = http.expectOne(`/api/member-orchards/${id}`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
  it('calls PUT /api/member-orchards/${id}/status with exact typed payload', async () => {
    const body = { isActive: false, reason: 'Reason', rowVersion: 'AAAAAAAAAAE=' };
    const result = service.status({ id, body });
    const request = http.expectOne(`/api/member-orchards/${id}/status`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.body).toEqual(body);
    request.flush(null);
    await expect(result).resolves.toEqual(null);
  });
});
