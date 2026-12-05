import { registerLocaleData } from '@angular/common';
import viLocale from '@angular/common/locales/vi';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { CooperativeCoordinationService } from '../services/cooperative-coordination.service';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { CampaignCoordination } from './campaign-coordination';
@Component({
  selector: 'app-coordination-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CampaignCoordination {
  readonly t = {
    campaign: this.campaign,
    summary: this.summary,
    demands: this.demands,
    labels: this.labels,
    summaryFailure: this.summaryFailure,
    demandFailure: this.demandFailure,
    labelFailure: this.labelFailure,
    failure: this.failure,
    invalid: this.invalidQuery,
    summaryQuery: this.summaryQuery,
    demandQuery: this.demandQuery,
    canPurchase: this.canPurchase,
    canAllocate: this.canAllocate,
    picker: this.picker,
    valid: this.sessionValid,
    columns: this.translatedSummaryColumns,
    load: this.load.bind(this),
    loadSummary: this.loadSummary.bind(this),
    loadDemands: this.loadDemands.bind(this),
    paginate: this.paginate.bind(this),
    select: this.selectScope.bind(this),
    reset: this.reset.bind(this),
  };
}
const id = '11111111-1111-4111-8111-111111111111',
  itemId = '22222222-2222-4222-8222-222222222222';
const campaign = {
  id,
  campaignCode: 'CMP-001',
  campaignName: 'Round',
  mode: 'DemandCollection',
  storedStatus: 'Open',
  effectiveStatus: 'RegistrationClosed',
  registrationStartDate: null,
  registrationDeadline: '2026-11-11',
  expectedDeliveryDate: null,
  serverBusinessDate: '2026-11-12',
  version: 'v',
  supplierArrangement: 'S',
  notes: null,
  deliveryWindowNote: null,
} satisfies Awaited<ReturnType<InputCampaignsService['detail']>>;
const balance = {
  id: itemId,
  unitId: id,
  unitName: 'kg',
  productName: 'NPK',
  requestedTotal: 10,
  purchasedQuantity: null,
  allocatedTotal: 0,
  unallocatedQuantity: null,
  supplierReceivedTotal: 0,
  handedOverTotal: 0,
  confirmedReceivedTotal: 0,
  remainingSupplierStock: 0,
} satisfies Awaited<ReturnType<CooperativeCoordinationService['itemLabel']>>;
const demand = {
  id: '33333333-3333-4333-8333-333333333333',
  campaignItemId: itemId,
  targetOrchardId: id,
  orchardName: 'Orchard',
  requestedQuantity: 10,
  allocatedQuantity: null,
  registrationDate: '2026-11-10',
  version: 'd',
} satisfies Awaited<ReturnType<CooperativeCoordinationService['demands']>>['items'][number];
const item = {
  id: itemId,
  inputProductId: id,
  unitId: id,
  unitName: 'kg',
  unitCode: 'KG',
  productName: 'NPK',
  estimatedUnitPrice: 0,
  offeredQuantity: null,
  purchasedQuantity: null,
  unitPrice: null,
  supplierReference: null,
  expectedDeliveryDate: null,
} satisfies Awaited<ReturnType<InputCampaignsService['items']>>['items'][number];
const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
  hasPreviousPage: false,
  hasNextPage: false,
};
registerLocaleData(viLocale);
describe('independent cooperative demand regions', () => {
  const params = new BehaviorSubject(convertToParamMap({ id })),
    queries = new BehaviorSubject(convertToParamMap({}));
  const epoch = signal(1),
    role = signal<string | null>('CooperativeRepresentative');
  const campaigns = { detail: vi.fn<InputCampaignsService['detail']>() };
  const service = {
    summary: vi.fn<CooperativeCoordinationService['summary']>(),
    demands: vi.fn<CooperativeCoordinationService['demands']>(),
    itemLabel: vi.fn<CooperativeCoordinationService['itemLabel']>(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    epoch.set(1);
    role.set('CooperativeRepresentative');
    params.next(convertToParamMap({ id }));
    queries.next(convertToParamMap({}));
    campaigns.detail.mockResolvedValue(campaign);
    service.summary.mockResolvedValue({ items: [balance], metadata });
    service.demands.mockResolvedValue({ items: [demand], metadata });
    service.itemLabel.mockResolvedValue(balance);
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: queries } },
        {
          provide: AuthService,
          useValue: { sessionEpoch: epoch, role, sessionState: signal('authenticated') },
        },
        { provide: LanguageService, useValue: { currentLang: signal('vi') } },
        { provide: InputCampaignsService, useValue: campaigns },
        { provide: CooperativeCoordinationService, useValue: service },
      ],
    });
  });
  /** @returns {Promise<Harness>} Mounted coordinator after initial reads. */
  async function mount(): Promise<Harness> {
    const f = TestBed.createComponent(Harness);
    await f.whenStable();
    return f.componentInstance;
  }
  it('reads authoritative context and independent regions, joining labels by campaign item ID', async () => {
    const p = await mount();
    expect(p.t.summary()[0]?.purchasedQuantity).toBeNull();
    expect(p.t.demands()[0]?.id).toBe(demand.id);
    expect(p.t.labels().get(itemId)?.productName).toBe('NPK');
    expect(p.t.canPurchase()).toBe(true);
    expect(p.t.canAllocate()).toBe(false);
    expect(service.summary).toHaveBeenCalledWith(
      id,
      expect.objectContaining({ pageNumber: 1, pageSize: 25 }),
      expect.any(Function),
    );
  });
  it('keeps summary failure separate from readable demands and vice versa', async () => {
    service.summary.mockRejectedValueOnce(new Error('failed'));
    const p = await mount();
    expect(p.t.summaryFailure()).not.toBeNull();
    expect(p.t.demands()).toHaveLength(1);
    service.demands.mockRejectedValueOnce(new Error('failed'));
    await p.t.loadDemands();
    expect(p.t.demandFailure()).not.toBeNull();
    await p.t.loadSummary();
    expect(p.t.summary()).toHaveLength(1);
  });
  it('rejects incoherent metadata instead of claiming a complete page', async () => {
    service.summary.mockResolvedValue({
      items: [balance],
      metadata: { ...metadata, totalCount: 2 },
    });
    service.demands.mockResolvedValue({
      items: [demand],
      metadata: { ...metadata, totalCount: 2 },
    });
    const p = await mount();
    expect(p.t.summaryFailure()).not.toBeNull();
    expect(p.t.demandFailure()).not.toBeNull();
    expect(p.t.summary()).toEqual([]);
  });
  it('retains raw demands when label lookup fails and permits explicit retry', async () => {
    service.itemLabel.mockRejectedValueOnce(new Error('label'));
    const p = await mount();
    expect(p.t.labelFailure()).not.toBeNull();
    expect(p.t.demands()).toHaveLength(1);
    await p.t.loadDemands();
    expect(p.t.labelFailure()).toBeNull();
    expect(p.t.labels().get(itemId)?.unitName).toBe('kg');
  });
  it('applies namespaced region queries without changing list context or the other region', async () => {
    const p = await mount();
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    p.t.paginate({ pageIndex: 2, pageSize: 25, first: 50 }, 'Demand');
    expect(nav).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParamsHandling: 'merge',
        queryParams: expect.objectContaining({ DemandPageNumber: '3' }),
      }),
    );
    p.t.paginate({ pageIndex: 2, pageSize: 12, first: 24 }, 'Summary');
    expect(nav).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: expect.objectContaining({ SummaryPageNumber: '1' }) }),
    );
    p.t.paginate({ pageIndex: -1, pageSize: 12, first: -12 }, 'Summary');
    expect(nav).toHaveBeenCalledTimes(2);
    p.t.picker.set({ kind: 'campaignItem', region: 'Summary' });
    p.t.select({ kind: 'campaignItem', value: item });
    expect(nav).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ SummaryCampaignItemId: itemId }),
      }),
    );
    p.t.reset('Demand');
    p.t.reset('all');
    expect(nav).toHaveBeenCalledTimes(5);
  });
  it('rejects invalid query and resumes only after explicit validated reset', async () => {
    const p = await mount();
    queries.next(convertToParamMap({ SummaryPageNumber: 'bad' }));
    expect(p.t.invalid()).toBe(true);
    const count = service.summary.mock.calls.length;
    await p.t.loadSummary();
    expect(service.summary).toHaveBeenCalledTimes(count);
    queries.next(convertToParamMap({ DemandCampaignItemId: itemId }));
    await p.t.loadDemands();
    expect(p.t.invalid()).toBe(false);
    expect(p.t.demandQuery().campaignItemId).toBe(itemId);
  });
  it('reacts to dictionary updates without requiring language to change', async () => {
    const p = await mount();
    const translate = TestBed.inject(TranslateService);
    await translate.use('vi').toPromise();
    translate.setTranslation('vi', { 'Requested quantity': 'Nhu cầu' }, true);
    expect(p.t.columns().find((c) => c.name === 'Nhu cầu')).toBeDefined();
  });
  it('ignores obsolete context after record or session change', async () => {
    let resolve: ((value: typeof campaign) => void) | undefined;
    campaigns.detail.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const f = TestBed.createComponent(Harness);
    epoch.set(2);
    resolve?.(campaign);
    await f.whenStable();
    expect(f.componentInstance.t.campaign()).toBeNull();
    expect(service.summary).not.toHaveBeenCalled();
  });
  it('blocks wrong-role work and reports invalid record identifiers', async () => {
    role.set('Admin');
    const p = await mount();
    expect(campaigns.detail).not.toHaveBeenCalled();
    role.set('CooperativeRepresentative');
    params.next(convertToParamMap({ id: 'bad' }));
    await p.t.load();
    expect(p.t.failure()).not.toBeNull();
  });
  it('renders actual table regions, null versus zero, and native registry links', async () => {
    const fixture = TestBed.createComponent(CampaignCoordination);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Demand by material');
    expect(element.textContent).toContain('Member demands');
    expect(element.textContent).toContain('Not recorded');
    const link = element.querySelector('a');
    expect(link?.tabIndex).toBe(0);
    expect(link?.getAttribute('href')).toBe(`/input-campaigns/${id}?PageNumber=1&PageSize=25`);
  });
});
