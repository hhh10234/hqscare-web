import { of } from 'rxjs';
import { HttpResponse } from '@angular/common/http';
import { CoordinationFilesService } from '@app/features/supplies/input-campaigns/services/coordination-files.service';
import { registerLocaleData } from '@angular/common';
import viLocale from '@angular/common/locales/vi';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { CooperativeCoordinationService } from '@app/features/supplies/input-campaigns/services/cooperative-coordination.service';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { CampaignCoordination } from './campaign-coordination';
@Component({
  selector: 'app-coordination-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CampaignCoordination {
  readonly t = {
    exportCsv: this.exportCsv.bind(this),
    exporting: this.exporting,
    exportFailure: this.exportFailure,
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
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  mode: 'DemandCollection',
  storedStatus: 'Open',
  effectiveStatus: 'RegistrationClosed',
  registrationDeadline: '2026-11-11',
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
  const campaigns = {
    detail: vi.fn<InputCampaignsService['detail']>(),
    items: vi.fn<InputCampaignsService['items']>(),
  };
  const service = {
    exportSummary: vi.fn<CooperativeCoordinationService['exportSummary']>(),
    summary: vi.fn<CooperativeCoordinationService['summary']>(),
    demands: vi.fn<CooperativeCoordinationService['demands']>(),
    itemLabel: vi.fn<CooperativeCoordinationService['itemLabel']>(),
  };
  const files = { download: vi.fn<CoordinationFilesService['download']>() };
  beforeEach(() => {
    vi.resetAllMocks();
    epoch.set(1);
    role.set('CooperativeRepresentative');
    params.next(convertToParamMap({ id }));
    queries.next(convertToParamMap({}));
    campaigns.detail.mockResolvedValue(campaign);
    campaigns.items.mockResolvedValue({ items: [item], metadata });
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
        {
          provide: LanguageService,
          useValue: {
            currentLang: signal('vi'),
            waitForSettlement: () => of({ status: 'target-success', lang: 'vi', requestId: 1 }),
          },
        },
        { provide: InputCampaignsService, useValue: campaigns },
        { provide: CooperativeCoordinationService, useValue: service },
        { provide: CoordinationFilesService, useValue: files },
      ],
    });
  });
  /** @returns {Promise<Harness>} Mounted coordinator after initial reads. */
  async function mount(): Promise<Harness> {
    const f = TestBed.createComponent(Harness);
    await f.whenStable();
    return f.componentInstance;
  }
  it('exports independently of page and filters, blocks double activation and drops a stale route response', async () => {
    const p = await mount();
    const body = new Blob(['csv'], { type: 'text/csv' });
    const response = Object.assign(new HttpResponse({ body }), { body });
    service.exportSummary.mockResolvedValueOnce(response);
    p.t.summaryQuery.set({ ...p.t.summaryQuery(), pageNumber: 5, campaignItemId: itemId });
    await p.t.exportCsv();
    expect(service.exportSummary).toHaveBeenCalledWith(id, expect.any(Function));
    expect(files.download).toHaveBeenCalledWith(
      response,
      'text/csv',
      'campaign-demand-summary.csv',
      expect.any(Function),
    );
    /** Completes the deferred CSV request. @param value - Generated file response. */
    let resolve: (value: typeof response) => void = () => undefined;
    service.exportSummary.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const pending = p.t.exportCsv();
    await p.t.exportCsv();
    expect(service.exportSummary).toHaveBeenCalledTimes(2);
    expect(p.t.exporting()).toBe(true);
    params.next(convertToParamMap({ id: itemId }));
    resolve(response);
    await pending;
    expect(files.download).toHaveBeenCalledTimes(1);
  });
  it('reports failed CSV requests without creating a download', async () => {
    const p = await mount();
    service.exportSummary.mockRejectedValueOnce(new Error('Network failed'));
    await p.t.exportCsv();
    expect(p.t.exportFailure()).not.toBeNull();
    expect(p.t.exporting()).toBe(false);
    expect(files.download).not.toHaveBeenCalled();
  });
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
        preserveFragment: true,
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
  it('pages and resets through each rendered region with the other query and fragment preserved', async () => {
    queries.next(
      convertToParamMap({
        PageNumber: '4',
        view: 'keep',
        SummaryCampaignItemId: itemId,
        DemandTargetOrchardId: id,
        DemandPageSize: '12',
      }),
    );
    const first = { ...metadata, pageSize: 12, totalCount: 13, totalPages: 2, hasNextPage: true };
    const demandRows = Array.from({ length: first.pageSize }, (_, index) => ({
      ...demand,
      id: '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
    }));
    service.demands.mockResolvedValue({ items: demandRows, metadata: first });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CampaignCoordination);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const summary = root.querySelector('[aria-labelledby="summary-heading"]');
    const demands = root.querySelector('[aria-labelledby="demands-heading"]');
    const demandNext = demands?.querySelector<HTMLButtonElement>(
      'app-pagination .p-paginator-next',
    );
    expect(demandNext?.disabled).toBe(false);
    demandNext?.click();
    expect(navigate).toHaveBeenNthCalledWith(
      1,
      [],
      expect.objectContaining({
        queryParamsHandling: 'merge',
        preserveFragment: true,
        queryParams: {
          DemandPageNumber: '2',
          DemandPageSize: '12',
          DemandCampaignItemId: null,
          DemandTargetOrchardId: id,
        },
      }),
    );
    const summaryReset = Array.from(
      summary?.querySelectorAll<HTMLButtonElement>('app-filter button') ?? [],
    ).find((button) => button.textContent?.trim() === 'Reset');
    expect(summaryReset).toBeDefined();
    summaryReset?.click();
    expect(navigate).toHaveBeenNthCalledWith(
      2,
      [],
      expect.objectContaining({
        queryParamsHandling: 'merge',
        preserveFragment: true,
        queryParams: {
          SummaryPageNumber: null,
          SummaryPageSize: null,
          SummaryCampaignItemId: null,
          SummaryTargetOrchardId: null,
        },
      }),
    );
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('keeps a summary failure separate from the filtered demand empty row and restores summary data on retry', async () => {
    queries.next(convertToParamMap({ DemandTargetOrchardId: id }));
    service.summary.mockRejectedValueOnce(new Error('summary'));
    service.demands.mockResolvedValue({
      items: [],
      metadata: { ...metadata, totalCount: 0, totalPages: 0 },
    });
    const fixture = TestBed.createComponent(CampaignCoordination);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const summary = root.querySelector('[aria-labelledby="summary-heading"]');
    const demands = root.querySelector('[aria-labelledby="demands-heading"]');
    expect(summary?.querySelector('p-message')).not.toBeNull();
    expect(summary?.querySelector('app-table')).toBeNull();
    expect(demands?.querySelector('app-table tbody td[colspan]')?.textContent).toContain(
      'No matching records.',
    );
    expect(demands?.querySelector('app-pagination button')).toBeNull();
    const retry = Array.from(summary?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(summary?.querySelector('p-message')).toBeNull();
    expect(summary?.querySelector('app-table tbody')?.textContent).toContain(balance.productName);
    expect(service.demands).toHaveBeenCalledTimes(1);
  });

  it('waits for campaign context before mounting both tables and applies a picked item only to its region', async () => {
    let resolveContext: (value: typeof campaign) => void = () => undefined;
    let resolveSummary: (value: Awaited<ReturnType<typeof service.summary>>) => void = () =>
      undefined;
    campaigns.detail.mockReturnValueOnce(new Promise((resolve) => (resolveContext = resolve)));
    service.summary.mockReturnValueOnce(new Promise((resolve) => (resolveSummary = resolve)));
    queries.next(convertToParamMap({ DemandTargetOrchardId: id }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CampaignCoordination);
    const root: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();
    expect(root.textContent).toContain('Loading…');
    expect(root.querySelector('app-table')).toBeNull();
    expect(service.summary).not.toHaveBeenCalled();
    expect(service.demands).not.toHaveBeenCalled();

    resolveContext(campaign);
    const table = await vi.waitFor(() => {
      const summaryTable = root.querySelector('[aria-labelledby="summary-heading"] app-table');
      expect(summaryTable?.querySelector('thead')).toBeInstanceOf(HTMLTableSectionElement);
      expect(summaryTable?.querySelector('tbody p-skeleton')).toBeInstanceOf(HTMLElement);
      return summaryTable;
    });
    await vi.waitFor(() =>
      expect(
        root.querySelector('[aria-labelledby="demands-heading"] app-table tbody')?.textContent ??
          '',
      ).toContain(demand.orchardName),
    );
    expect(service.demands).toHaveBeenCalledWith(
      id,
      { pageNumber: 1, pageSize: 25, campaignItemId: '', targetOrchardId: id },
      false,
      expect.any(Function),
    );
    expect(table?.querySelector('tbody p-skeleton')).toBeInstanceOf(HTMLElement);

    resolveSummary({ items: [balance], metadata });
    await vi.waitFor(() =>
      expect(table?.querySelector('tbody')?.textContent ?? '').toContain(balance.productName),
    );
    const summary = root.querySelector('[aria-labelledby="summary-heading"]');
    expect(summary?.querySelector('app-table')).toBe(table);

    vi.stubGlobal('matchMedia', (media: string): MediaQueryList => ({
      media,
      matches: false,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
    try {
      const choose = Array.from(
        summary?.querySelectorAll<HTMLButtonElement>('app-filter button') ?? [],
      ).find((button) => button.textContent?.trim() === 'Choose a campaign item');
      expect(choose).toBeDefined();
      choose?.click();
      const itemRow = await vi.waitFor(() => {
        const row = root.querySelector('app-coordination-scope-picker li');
        expect(row?.textContent ?? '').toContain(item.productName);
        return row;
      });
      const picker = root.querySelector('app-coordination-scope-picker');
      expect(picker?.textContent ?? '').toContain(item.productName);
      expect(picker?.querySelector('app-filter')).toBeNull();
      expect(campaigns.items).toHaveBeenCalledExactlyOnceWith(id, 1, 25, expect.any(Function));
      expect(navigate).not.toHaveBeenCalled();
      const select = Array.from(itemRow?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
        (button) => button.textContent?.trim() === 'Select',
      );
      expect(select).toBeDefined();
      select?.click();
      await vi.waitFor(() =>
        expect(root.querySelector('app-coordination-scope-picker')).toBeNull(),
      );
      expect(navigate).toHaveBeenCalledExactlyOnceWith(
        [],
        expect.objectContaining({
          queryParamsHandling: 'merge',
          preserveFragment: true,
          queryParams: {
            SummaryPageNumber: '1',
            SummaryPageSize: '25',
            SummaryCampaignItemId: itemId,
            SummaryTargetOrchardId: null,
          },
        }),
      );
    } finally {
      fixture.destroy();
      vi.unstubAllGlobals();
    }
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
    expect(element.textContent).not.toContain('Server business date');
    expect(element.textContent).not.toContain('Reviewed version');
    expect(element.textContent).toContain('Demand by material');
    expect(element.textContent).toContain('Member demands');
    expect(element.textContent).toContain('Not recorded');
    const link = element.querySelector('a');
    expect(link?.tabIndex).toBe(0);
    expect(link?.getAttribute('href')).toBe(
      `/supplies/input-campaigns/${id}?PageNumber=1&PageSize=25`,
    );
  });

  it('numbers the summary and demand rows from independent pages and page sizes', async () => {
    queries.next(
      convertToParamMap({
        SummaryPageNumber: '2',
        SummaryPageSize: '12',
        DemandPageNumber: '3',
        DemandPageSize: '25',
      }),
    );
    service.summary.mockResolvedValue({
      items: [balance],
      metadata: {
        ...metadata,
        pageNumber: 2,
        pageSize: 12,
        totalCount: 13,
        totalPages: 2,
        hasPreviousPage: true,
      },
    });
    service.demands.mockResolvedValue({
      items: [demand],
      metadata: {
        ...metadata,
        pageNumber: 3,
        totalCount: 51,
        totalPages: 3,
        hasPreviousPage: true,
      },
    });
    const fixture = TestBed.createComponent(CampaignCoordination);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const summaryFilter = root.querySelector('[aria-labelledby="summary-heading"] app-filter');
    const demandFilter = root.querySelector('[aria-labelledby="demands-heading"] app-filter');
    expect(summaryFilter?.textContent).toContain('Choose a campaign item');
    expect(summaryFilter?.textContent).not.toContain('Choose an orchard');
    expect(demandFilter?.textContent).toContain('Choose an orchard');
    expect(demandFilter?.querySelector('button[type="submit"]')).toBeNull();
    expect(
      root
        .querySelector('[aria-labelledby="summary-heading"] td.app-table-ordinal')
        ?.textContent?.trim(),
    ).toBe('13');
    expect(
      root
        .querySelector('[aria-labelledby="demands-heading"] td.app-table-ordinal')
        ?.textContent?.trim(),
    ).toBe('51');
  });
});
