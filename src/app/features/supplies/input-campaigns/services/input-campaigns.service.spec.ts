import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '@api/api-configuration';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { InputCampaignsService } from './input-campaigns.service';

describe('InputCampaignsService wire contract', () => {
  let service: InputCampaignsService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
      ],
    });
    service = TestBed.inject(InputCampaignsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('sends supported list filters only and forwards ownership', async () => {
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => true;
    const unsupported = { campaignId: 'ignored' };
    const pending = service.list(
      {
        pageNumber: 2,
        pageSize: 12,
        searchTerm: 'NPK',
        status: 'Open',
        mode: 'DemandCollection',
        ...unsupported,
      },
      owns,
    );
    const request = http.expectOne((r) => r.url === '/api/input-campaigns');
    expect(request.request.params.keys()).toEqual([
      'pageNumber',
      'pageSize',
      'searchTerm',
      'status',
      'mode',
    ]);
    expect(request.request.params.get('pageNumber')).toBe('2');
    expect(request.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(request.request.context.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
    const response = { items: [], metadata: { totalCount: 72 } };
    request.flush(response);
    expect(await pending).toEqual(response);
  });
  it('reads fresh detail and paginated items through generated paths', async () => {
    const detail = service.detail('campaign', () => true);
    http.expectOne('/api/input-campaigns/campaign').flush({ version: 'opaque' });
    expect(await detail).toEqual({ version: 'opaque' });
    const items = service.items('campaign', 3, 25, () => true);
    const request = http.expectOne('/api/input-campaigns/campaign/items?pageNumber=3&pageSize=25');
    expect(request.request.method).toBe('GET');
    request.flush({ items: [], metadata: { totalCount: 51 } });
    expect(await items).toEqual({ items: [], metadata: { totalCount: 51 } });
  });
  it('preserves zero price, null offer, calendar date and returns the created identifier', async () => {
    const body = {
      campaignName: 'Season',
      registrationStartDate: '2026-11-01',
      expectedDeliveryDate: null,
      mode: 'DemandCollection',
      registrationDeadline: '2026-11-12',
      supplierArrangement: 'Supplier',
      items: [
        { inputProductId: 'product', unitId: 'unit', estimatedUnitPrice: 0, offeredQuantity: null },
      ],
    } satisfies Parameters<InputCampaignsService['create']>[0];
    const created = service.create(body, () => true);
    const request = http.expectOne('/api/input-campaigns');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush({ id: 'new' });
    expect(await created).toEqual({ id: 'new' });
    const published = service.publish('new', 'AAAAAAAAAAE=', () => true);
    const publish = http.expectOne('/api/input-campaigns/new/publish');
    expect(publish.request.method).toBe('POST');
    expect(publish.request.body).toEqual({ expectedVersion: 'AAAAAAAAAAE=' });
    publish.flush(null, { status: 200, statusText: 'OK' });
    await expect(published).resolves.toBeNull();
    http.expectNone('/api/input-campaigns/new');
  });
});
