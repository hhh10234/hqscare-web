import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '@api/api-configuration';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { InputDemandsService } from './input-demands.service';

const demand: InputDemandDto = {
  id: 'demand',
  campaignItemId: 'item',
  targetOrchardId: 'orchard',
  requestedQuantity: 1.25,
  allocatedQuantity: null,
  version: 'demand-version',
  orchardName: 'Orchard',
  registrationDate: '2026-11-12',
};
const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
  hasPreviousPage: false,
  hasNextPage: false,
};
describe('InputDemandsService wire and exact-pair lookup', () => {
  let service: InputDemandsService, http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
      ],
    });
    service = TestBed.inject(InputDemandsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('filters mine by the exact orchard and item, omitting unsupported query fields', async () => {
    const unsupported = { searchTerm: 'ignored' };
    const pending = service.mine(
      {
        campaignId: 'campaign',
        pageNumber: 1,
        pageSize: 25,
        campaignItemId: 'item',
        targetOrchardId: 'orchard',
        ...unsupported,
      },
      () => true,
    );
    const request = http.expectOne((r) => r.url.endsWith('/my-demands'));
    expect(request.request.params.keys()).toEqual([
      'pageNumber',
      'pageSize',
      'campaignItemId',
      'targetOrchardId',
    ]);
    request.flush({ items: [demand], metadata });
    expect((await pending).items).toEqual([demand]);
  });
  it.each([true, false])(
    'distinguishes verified active demand from absence: %s',
    async (exists) => {
      const pending = service.find('campaign', 'item', 'orchard', () => true);
      http
        .expectOne((r) => r.url.endsWith('/my-demands'))
        .flush({
          items: exists ? [demand] : [],
          metadata: { ...metadata, totalCount: exists ? 1 : 0, totalPages: exists ? 1 : 0 },
        });
      expect(await pending).toEqual(exists ? demand : null);
    },
  );
  it.each(['scope', 'quantity', 'duplicate', 'metadata', 'incomplete', 'page', 'next'])(
    'rejects ambiguous lookup instead of assuming absence: %s',
    async (fault) => {
      const pending = service.find('campaign', 'item', 'orchard', () => true);
      const checked = expect(pending).rejects.toThrow();
      const item = {
        ...demand,
        ...(fault === 'scope' ? { targetOrchardId: 'other' } : {}),
        ...(fault === 'quantity' ? { requestedQuantity: 0 } : {}),
      };
      http
        .expectOne((r) => r.url.endsWith('/my-demands'))
        .flush({
          items: fault === 'duplicate' ? [item, item] : fault === 'incomplete' ? [] : [item],
          metadata: {
            ...metadata,
            ...(fault === 'metadata' ? { totalPages: 2 } : {}),
            ...(fault === 'page' ? { pageNumber: 2 } : {}),
            ...(fault === 'next' ? { hasNextPage: true } : {}),
          },
        });
      await checked;
    },
  );
  it('does not dispatch when ownership has already ended', async () => {
    await expect(service.find('campaign', 'item', 'orchard', () => false)).rejects.toThrow(
      'ownership',
    );
    http.expectNone((r) => r.url.includes('/demands'));
  });
  it('never maps read failure to verified absence', async () => {
    const pending = service.find('campaign', 'item', 'orchard', () => true);
    const checked = expect(pending).rejects.toBeDefined();
    http
      .expectOne((r) => r.url.endsWith('/my-demands'))
      .flush({}, { status: 500, statusText: 'Error' });
    await checked;
  });
  it('registers without version and updates or withdraws using the demand version', async () => {
    const registration = service.register(
      'campaign',
      { campaignItemId: 'item', targetOrchardId: 'orchard', requestedQuantity: 0.0001 },
      () => true,
    );
    const register = http.expectOne('/api/input-campaigns/campaign/demands');
    expect(register.request.method).toBe('POST');
    expect(register.request.body).toEqual({
      campaignItemId: 'item',
      targetOrchardId: 'orchard',
      requestedQuantity: 0.0001,
    });
    register.flush({ id: 'demand' });
    await registration;
    const update = service.update(
      'campaign',
      'demand',
      { expectedVersion: 'demand-version', reason: 'Changed', requestedQuantity: 2 },
      () => true,
    );
    const put = http.expectOne('/api/input-campaigns/campaign/demands/demand');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.expectedVersion).toBe('demand-version');
    put.flush(null);
    await update;
    const withdrawal = service.withdraw(
      'campaign',
      'demand',
      { expectedVersion: 'demand-version', reason: 'Withdraw' },
      () => true,
    );
    const post = http.expectOne('/api/input-campaigns/campaign/demands/demand/withdraw');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ expectedVersion: 'demand-version', reason: 'Withdraw' });
    post.flush(null);
    await withdrawal;
  });
});
