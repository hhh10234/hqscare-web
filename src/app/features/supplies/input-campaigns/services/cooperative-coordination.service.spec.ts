import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '@api/api-configuration';
import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { CampaignItemResponse as CampaignItemDto } from '@api/models/campaign-item-response';
import { CampaignItemBalanceResponse as CampaignItemBalanceDto } from '@api/models/campaign-item-balance-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { CooperativeCoordinationService } from './cooperative-coordination.service';
import { InputCampaignsService } from './input-campaigns.service';
const id = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';
const campaign: CampaignDetailDto = {
  id,
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  version: 'campaign-token',
  mode: 'DemandCollection',
  storedStatus: 'Open',
  effectiveStatus: 'RegistrationClosed',
  registrationDeadline: '2026-11-11',
  serverBusinessDate: '2026-11-12',
  supplierArrangement: 'S',
  notes: null,
  deliveryWindowNote: null,
};
const item: CampaignItemDto = {
  id: itemId,
  inputProductId: id,
  unitId: id,
  productName: 'NPK',
  unitName: 'kg',
  unitCode: 'KG',
  estimatedUnitPrice: 3,
  offeredQuantity: null,
  purchasedQuantity: null,
  unitPrice: null,
  supplierReference: null,
  expectedDeliveryDate: null,
};
const balance: CampaignItemBalanceDto = {
  id: itemId,
  productName: 'NPK',
  unitId: id,
  unitName: 'kg',
  requestedTotal: 10,
  purchasedQuantity: null,
  allocatedTotal: 0,
  unallocatedQuantity: null,
  supplierReceivedTotal: 0,
  handedOverTotal: 0,
  confirmedReceivedTotal: 0,
  remainingSupplierStock: 0,
};
const demand: InputDemandDto = {
  id: '33333333-3333-4333-8333-333333333333',
  campaignItemId: itemId,
  targetOrchardId: id,
  orchardName: 'Orchard',
  registrationDate: '2026-11-10',
  requestedQuantity: 10,
  allocatedQuantity: null,
  version: 'demand-token',
};
/**
 * Creates coherent generated-page metadata for deterministic collection tests.
 * @param items - Current page rows.
 * @param pageNumber - One-based page.
 * @param total - Authoritative total.
 * @returns {object} Page envelope.
 */
function page<T>(items: T[], pageNumber = 1, total = items.length) {
  return {
    items,
    metadata: {
      pageNumber,
      pageSize: 50,
      totalCount: total,
      totalPages: Math.ceil(total / 50),
      hasPreviousPage: pageNumber > 1,
      hasNextPage: pageNumber < Math.ceil(total / 50),
    },
  };
}
describe('cooperative generated wire consumers', () => {
  let service: CooperativeCoordinationService, http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
      ],
    });
    service = TestBed.inject(CooperativeCoordinationService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('exports the whole campaign as CSV with response headers and no page or filter query', async () => {
    const pending = service.exportSummary(id, () => true);
    const req = http.expectOne(`/api/input-campaigns/${id}/demand-summary/export`);
    expect(req.request.params.keys()).toEqual([]);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.headers.get('Accept')).toBe('text/csv');
    expect(req.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    const body = new Blob(['\ufeffname,quantity\n"A,B",4'], { type: 'text/csv' });
    req.flush(body, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="summary.csv"',
      },
    });
    const response = await pending;
    expect(response.body).toBe(body);
    expect(response.headers.get('Content-Disposition')).toContain('summary.csv');
    expect(() => service.exportSummary(id, () => false)).toThrow(SessionDiscardedError);
  });
  it('sends summary filter subset and isolated ownership context', async () => {
    /** @returns {boolean} Whether this test caller owns its request. */
    const owns = () => true;
    const pending = service.summary(
      id,
      { pageNumber: 2, pageSize: 12, campaignItemId: itemId, targetOrchardId: 'ignored' },
      owns,
    );
    const req = http.expectOne(
      `/api/input-campaigns/${id}/demand-summary?pageNumber=2&pageSize=12&campaignItemId=${itemId}`,
    );
    expect(req.request.context.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(req.request.context.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
    req.flush({ items: [], metadata: { totalCount: 51 } });
    expect((await pending).metadata.totalCount).toBe(51);
  });
  it.each([false, true])(
    'uses real demands/allocations endpoint %s with supported filters',
    async (allocations) => {
      const pending = service.demands(
        id,
        { pageNumber: 1, pageSize: 25, campaignItemId: itemId, targetOrchardId: id },
        allocations,
        () => true,
      );
      const req = http.expectOne(
        `/api/input-campaigns/${id}/${allocations ? 'allocations' : 'demands'}?pageNumber=1&pageSize=25&campaignItemId=${itemId}&targetOrchardId=${id}`,
      );
      expect(req.request.params.keys()).toEqual([
        'pageNumber',
        'pageSize',
        'campaignItemId',
        'targetOrchardId',
      ]);
      req.flush({ items: [], metadata: { totalCount: 0 } });
      await pending;
    },
  );
  it('omits empty filters and keeps orchard lookup on GetPaged without status/available', async () => {
    const pending = service.demands(
      id,
      { pageNumber: 1, pageSize: 25, campaignItemId: '', targetOrchardId: '' },
      true,
      () => true,
    );
    http
      .expectOne(`/api/input-campaigns/${id}/allocations?pageNumber=1&pageSize=25`)
      .flush({ items: [], metadata: {} });
    await pending;
    const orchards = service.orchards(
      { PageNumber: 1, PageSize: 25, SearchTerm: ' Name ', Status: 'Active' },
      () => true,
    );
    const req = http.expectOne('/api/member-orchards?PageNumber=1&PageSize=25&SearchTerm=Name');
    expect(req.request.params.has('Status')).toBe(false);
    req.flush({ items: [], metadata: {} });
    await orchards;
    const blank = service.orchards({ SearchTerm: ' ' }, () => true);
    http.expectOne('/api/member-orchards').flush({ items: [], metadata: {} });
    await blank;
  });
  it('preserves exact reviewed payloads and accepts empty 200 bodies without implicit GET/write', async () => {
    const purchase = {
      expectedVersion: 'campaign-token',
      items: [
        {
          campaignItemId: itemId,
          purchasedQuantity: 0,
          unitPrice: 0,
          supplierReference: 'S',
          expectedDeliveryDate: '2026-01-02',
        },
      ],
    };
    const pending = service.confirmPurchase(id, purchase, () => true);
    const req = http.expectOne(`/api/input-campaigns/${id}/confirm-purchase`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(purchase);
    req.flush(null);
    await pending;
    const body = {
      expectedVersion: 'campaign-token',
      reason: 'R',
      allocations: [{ demandId: demand.id, allocatedQuantity: 0 }],
    };
    const saved = service.setAllocations(id, body, () => true);
    const patch = http.expectOne(`/api/input-campaigns/${id}/allocations`);
    expect(patch.request.method).toBe('PUT');
    expect(patch.request.body).toEqual(body);
    patch.flush(null);
    await saved;
    http.expectNone(`/api/input-campaigns/${id}`);
  });
  it('does not start network work for a discarded caller', () =>
    expect(() => service.orchards({}, () => false)).toThrow(SessionDiscardedError));
});
describe('complete purchase and exact allocation snapshot loaders', () => {
  let service: CooperativeCoordinationService;
  const campaigns = {
    detail: vi.fn<InputCampaignsService['detail']>(),
    items: vi.fn<InputCampaignsService['items']>(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: InputCampaignsService, useValue: campaigns }],
    });
    service = TestBed.inject(CooperativeCoordinationService);
    campaigns.detail.mockResolvedValue(campaign);
    campaigns.items.mockResolvedValue(page([item]));
    vi.spyOn(service, 'summary').mockResolvedValue(page([balance]));
  });
  it('loads all pages, matches every item/summary ID and checks authority after reads', async () => {
    const items = Array.from({ length: 51 }, (_, i) => ({
      ...item,
      id: `22222222-2222-4222-8222-${String(i).padStart(12, '0')}`,
    }));
    campaigns.items.mockImplementation(async (_id, n) =>
      page(items.slice((n - 1) * 50, n * 50), n, 51),
    );
    vi.mocked(service.summary).mockImplementation(async (_id, q) =>
      page(
        items
          .slice((q.pageNumber - 1) * 50, q.pageNumber * 50)
          .map((row) => ({ ...balance, id: row.id })),
        q.pageNumber,
        51,
      ),
    );
    const result = await service.loadPurchaseSnapshot(id, () => true);
    expect(result.items).toHaveLength(51);
    expect(result.summary).toHaveLength(51);
    expect(campaigns.detail).toHaveBeenCalledTimes(2);
    expect(campaigns.items).toHaveBeenNthCalledWith(2, id, 2, 50, expect.any(Function));
  });
  it.each([
    'empty',
    'duplicate',
    'missing-summary',
    'wrong-unit',
    'over-limit',
    'changed-version',
    'changed-day',
    'ineligible',
    'wrong-id',
  ])('rejects incomplete or changed purchase snapshot %s', async (scenario) => {
    if (scenario === 'empty') campaigns.items.mockResolvedValue(page([]));
    if (scenario === 'duplicate') campaigns.items.mockResolvedValue(page([item, item]));
    if (scenario === 'missing-summary') vi.mocked(service.summary).mockResolvedValue(page([]));
    if (scenario === 'wrong-unit')
      vi.mocked(service.summary).mockResolvedValue(page([{ ...balance, unitId: itemId }]));
    if (scenario === 'over-limit') campaigns.items.mockResolvedValue(page([item], 1, 101));
    if (scenario === 'changed-version')
      campaigns.detail
        .mockResolvedValueOnce(campaign)
        .mockResolvedValue({ ...campaign, version: 'changed' });
    if (scenario === 'changed-day')
      campaigns.detail
        .mockResolvedValueOnce(campaign)
        .mockResolvedValue({ ...campaign, serverBusinessDate: '2026-11-13' });
    if (scenario === 'ineligible')
      campaigns.detail.mockResolvedValue({ ...campaign, registrationDeadline: '2026-11-12' });
    if (scenario === 'wrong-id') campaigns.detail.mockResolvedValue({ ...campaign, id: itemId });
    await expect(service.loadPurchaseSnapshot(id, () => true)).rejects.toThrow();
  });
  it('supports read-only Purchased comparison but never treats it as eligible to submit', async () => {
    campaigns.detail.mockResolvedValue({
      ...campaign,
      storedStatus: 'Purchased',
      effectiveStatus: 'Purchased',
    });
    expect((await service.loadPurchaseSnapshot(id, () => true, false)).campaign.storedStatus).toBe(
      'Purchased',
    );
    await expect(service.loadPurchaseSnapshot(id, () => true)).rejects.toThrow();
  });
  it('stops before later pages or detail reads when ownership is lost', async () => {
    let owned = true;
    campaigns.items.mockImplementation(async () => {
      owned = false;
      return page([item]);
    });
    await expect(service.loadPurchaseSnapshot(id, () => owned)).rejects.toBeInstanceOf(
      SessionDiscardedError,
    );
    expect(service.summary).not.toHaveBeenCalled();
    expect(campaigns.detail).toHaveBeenCalledTimes(1);
    await expect(service.loadPurchaseSnapshot(id, () => false)).rejects.toBeInstanceOf(
      SessionDiscardedError,
    );
  });
  it('propagates read failure without returning a partial review or retrying', async () => {
    campaigns.items.mockRejectedValue(new Error('read failed'));
    await expect(service.loadPurchaseSnapshot(id, () => true)).rejects.toThrow('read failed');
    expect(campaigns.items).toHaveBeenCalledTimes(1);
  });
  it('finds exact selected demand IDs, groups filtered scopes and retains campaign token', async () => {
    campaigns.detail.mockResolvedValue({
      ...campaign,
      storedStatus: 'Purchased',
      effectiveStatus: 'Purchased',
    });
    const read = vi.spyOn(service, 'demands').mockResolvedValue(
      page([
        { ...demand, id: id },
        { ...demand, allocatedQuantity: 0 },
      ]),
    );
    const result = await service.loadAllocationReview(id, [demand], () => true);
    expect(result.demands).toEqual([{ ...demand, allocatedQuantity: 0 }]);
    expect(result.campaign.version).toBe('campaign-token');
    expect(read).toHaveBeenCalledWith(
      id,
      { pageNumber: 1, pageSize: 50, campaignItemId: itemId, targetOrchardId: id },
      false,
      expect.any(Function),
    );
  });
  it.each([
    'empty',
    'too-many',
    'duplicate-selection',
    'not-purchased',
    'missing',
    'wrong-item',
    'wrong-orchard',
    'inactive',
    'changed-version',
  ])('rejects unsafe allocation selection %s', async (scenario) => {
    campaigns.detail.mockResolvedValue({
      ...campaign,
      storedStatus: 'Purchased',
      effectiveStatus: 'Purchased',
    });
    vi.spyOn(service, 'demands').mockResolvedValue(page([demand]));
    let selected = [demand];
    if (scenario === 'empty') selected = [];
    if (scenario === 'too-many')
      selected = Array.from({ length: 101 }, (_, i) => ({ ...demand, id: String(i) }));
    if (scenario === 'duplicate-selection') selected = [demand, demand];
    if (scenario === 'not-purchased') campaigns.detail.mockResolvedValue(campaign);
    if (scenario === 'missing')
      vi.mocked(service.demands).mockResolvedValue(page([{ ...demand, id: id }]));
    if (scenario === 'wrong-item')
      vi.mocked(service.demands).mockResolvedValue(page([{ ...demand, campaignItemId: id }]));
    if (scenario === 'wrong-orchard')
      vi.mocked(service.demands).mockResolvedValue(page([{ ...demand, targetOrchardId: itemId }]));
    if (scenario === 'inactive')
      vi.mocked(service.demands).mockResolvedValue(page([{ ...demand, requestedQuantity: 0 }]));
    if (scenario === 'changed-version')
      campaigns.detail
        .mockResolvedValueOnce({
          ...campaign,
          storedStatus: 'Purchased',
          effectiveStatus: 'Purchased',
        })
        .mockResolvedValue({
          ...campaign,
          storedStatus: 'Purchased',
          effectiveStatus: 'Purchased',
          version: 'changed',
        });
    await expect(service.loadAllocationReview(id, selected, () => true)).rejects.toThrow();
  });
  it('loads one exact item label and rejects malformed/unrelated results', async () => {
    vi.mocked(service.summary).mockResolvedValue({
      ...page([balance]),
      metadata: { ...page([balance]).metadata, pageSize: 25 },
    });
    expect((await service.itemLabel(id, itemId, () => true)).productName).toBe('NPK');
    vi.mocked(service.summary).mockResolvedValue({
      ...page([{ ...balance, id }]),
      metadata: { ...page([balance]).metadata, pageSize: 25 },
    });
    await expect(service.itemLabel(id, itemId, () => true)).rejects.toThrow();
  });
});
