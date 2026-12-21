import { of } from 'rxjs';
import { registerLocaleData } from '@angular/common';
import viLocale from '@angular/common/locales/vi';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService } from '@ngx-translate/core';
import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { CampaignItemBalanceResponse as CampaignItemBalanceDto } from '@api/models/campaign-item-balance-response';
import { CooperativeCoordinationService } from '@app/features/supplies/input-campaigns/services/cooperative-coordination.service';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { CampaignAllocations } from './campaign-allocations';
@Component({
  selector: 'app-allocations-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CampaignAllocations {
  readonly t = {
    campaign: this.campaign,
    demands: this.demands,
    drafts: this.drafts,
    values: this.values,
    reason: this.reason,
    review: this.review,
    state: this.state,
    latest: this.latest,
    failure: this.failure,
    pageFailure: this.pageFailure,
    labelFailure: this.labelFailure,
    query: this.query,
    invalid: this.invalidQuery,
    picker: this.picker,
    removeTarget: this.removeTarget,
    valid: this.sessionValid,
    metadata: this.metadata,
    load: this.load.bind(this),
    loadPage: this.loadPage.bind(this),
    edit: this.edit.bind(this),
    remove: this.remove.bind(this),
    error: this.numberError.bind(this),
    prepare: this.prepareReview.bind(this),
    submit: this.submit.bind(this),
    refresh: this.refreshSaved.bind(this),
    compare: this.compare.bind(this),
    accept: this.acceptLatest.bind(this),
    close: this.closeReview.bind(this),
    paginate: this.paginate.bind(this),
    select: this.selectScope.bind(this),
    reset: this.reset.bind(this),
    discard: this.discard.bind(this),
  };
}
const id = '11111111-1111-4111-8111-111111111111',
  itemId = '22222222-2222-4222-8222-222222222222';
const campaign: CampaignDetailDto = {
  id,
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  mode: 'DemandCollection',
  storedStatus: 'Purchased',
  effectiveStatus: 'Purchased',
  registrationDeadline: '2026-11-11',
  serverBusinessDate: '2026-11-12',
  version: 'campaign-token',
  supplierArrangement: 'S',
  notes: null,
  deliveryWindowNote: null,
};
const demand: InputDemandDto = {
  id: '33333333-3333-4333-8333-333333333333',
  campaignItemId: itemId,
  targetOrchardId: id,
  orchardName: 'Orchard',
  requestedQuantity: 10,
  allocatedQuantity: null,
  registrationDate: '2026-11-10',
  version: 'demand-token',
};
const label: CampaignItemBalanceDto = {
  id: itemId,
  unitId: id,
  unitName: 'kg',
  productName: 'NPK',
  requestedTotal: 10,
  purchasedQuantity: 20,
  allocatedTotal: 0,
  unallocatedQuantity: 20,
  supplierReceivedTotal: 0,
  handedOverTotal: 0,
  confirmedReceivedTotal: 0,
  remainingSupplierStock: 0,
};
const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
  hasPreviousPage: false,
  hasNextPage: false,
};
registerLocaleData(viLocale);
describe('CampaignAllocations selected patch lifecycle', () => {
  const params = new BehaviorSubject(convertToParamMap({ id })),
    queries = new BehaviorSubject(convertToParamMap({}));
  const epoch = signal(1),
    role = signal<string | null>('CooperativeRepresentative');
  const campaigns = { detail: vi.fn<InputCampaignsService['detail']>() };
  const service = {
    demands: vi.fn<CooperativeCoordinationService['demands']>(),
    itemLabel: vi.fn<CooperativeCoordinationService['itemLabel']>(),
    loadAllocationReview: vi.fn<CooperativeCoordinationService['loadAllocationReview']>(),
    setAllocations: vi.fn<CooperativeCoordinationService['setAllocations']>(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    epoch.set(1);
    role.set('CooperativeRepresentative');
    params.next(convertToParamMap({ id }));
    queries.next(convertToParamMap({}));
    campaigns.detail.mockResolvedValue(campaign);
    service.demands.mockResolvedValue({ items: [demand], metadata });
    service.itemLabel.mockResolvedValue(label);
    service.loadAllocationReview.mockResolvedValue({ campaign, demands: [demand] });
    service.setAllocations.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params,
            queryParamMap: queries,
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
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
      ],
    });
  });
  /** @returns {Promise<Harness>} Mounted page with initial reads complete. */
  async function mount(): Promise<Harness> {
    const f = TestBed.createComponent(Harness);
    await f.whenStable();
    return f.componentInstance;
  }
  /**
   * Explicitly selects a visible record and enters the allocation patch values.
   * @param page - Mounted page.
   * @param quantity - Raw locale quantity.
   */
  function fill(page: Harness, quantity = '0'): void {
    page.t.edit(demand);
    page.t.values.controls[demand.id]?.setValue(quantity);
    page.t.reason.setValue(' Reason ');
  }
  it('selects blank controls by demand ID and does not send until explicit review', async () => {
    const p = await mount();
    p.t.edit(demand);
    expect(p.t.values.controls[demand.id]?.value).toBe('');
    await p.t.prepare();
    expect(p.t.review()).toBeNull();
    expect(p.t.error(demand.id)).toBeDefined();
    p.t.values.controls[demand.id]?.setValue('0');
    p.t.reason.setValue(' Reason ');
    await p.t.prepare();
    expect(p.t.review()).toEqual({
      expectedVersion: 'campaign-token',
      reason: null,
      allocations: [{ demandId: demand.id, allocatedQuantity: 0 }],
    });
    expect(service.setAllocations).not.toHaveBeenCalled();
    p.t.values.controls[demand.id]?.setValue('1');
    expect(p.t.review()).toBeNull();
  });
  it.each([0, 5])(
    'requires a trimmed reason when changing a recorded allocation of %i',
    async (allocatedQuantity) => {
      const recorded = { ...demand, allocatedQuantity };
      service.demands.mockResolvedValue({ items: [recorded], metadata });
      service.loadAllocationReview.mockResolvedValue({ campaign, demands: [recorded] });
      const p = await mount();
      p.t.edit(recorded);
      p.t.values.controls[recorded.id]?.setValue('2');
      for (const reason of ['', ' ', 'a'.repeat(501)]) {
        p.t.reason.setValue(reason);
        await p.t.prepare();
        expect(p.t.review()).toBeNull();
      }
      expect(service.loadAllocationReview).not.toHaveBeenCalled();
      p.t.reason.setValue(' Reviewed change ');
      await p.t.prepare();
      expect(p.t.review()).toEqual({
        expectedVersion: 'campaign-token',
        reason: 'Reviewed change',
        allocations: [{ demandId: recorded.id, allocatedQuantity: 2 }],
      });
      expect(service.setAllocations).not.toHaveBeenCalled();
    },
  );
  it('requires a reason for a mixed selection containing an already allocated demand', async () => {
    const recorded = {
      ...demand,
      id: '44444444-4444-4444-8444-444444444444',
      allocatedQuantity: 0,
    };
    const p = await mount();
    p.t.edit(demand);
    p.t.values.controls[demand.id]?.setValue('1');
    service.demands.mockResolvedValue({ items: [recorded], metadata });
    await p.t.loadPage();
    p.t.edit(recorded);
    p.t.values.controls[recorded.id]?.setValue('2');
    await p.t.prepare();
    expect(p.t.review()).toBeNull();
    expect(service.loadAllocationReview).not.toHaveBeenCalled();
    p.t.reason.setValue(' Mixed patch ');
    service.loadAllocationReview.mockResolvedValue({ campaign, demands: [demand, recorded] });
    await p.t.prepare();
    expect(p.t.review()).toEqual({
      expectedVersion: 'campaign-token',
      reason: 'Mixed patch',
      allocations: [
        { demandId: demand.id, allocatedQuantity: 1 },
        { demandId: recorded.id, allocatedQuantity: 2 },
      ],
    });
  });
  it('keeps offscreen edits across filter/pages and reviews all selected IDs without capping by requested', async () => {
    const p = await mount();
    fill(p, '999');
    const second = { ...demand, id: '44444444-4444-4444-8444-444444444444' };
    service.demands.mockResolvedValue({ items: [second], metadata });
    queries.next(convertToParamMap({ AllocationCampaignItemId: itemId }));
    await p.t.loadPage();
    p.t.edit(second);
    p.t.values.controls[second.id]?.setValue('0');
    service.loadAllocationReview.mockResolvedValue({ campaign, demands: [demand, second] });
    await p.t.prepare();
    expect(p.t.review()?.allocations).toEqual([
      { demandId: demand.id, allocatedQuantity: 999 },
      { demandId: second.id, allocatedQuantity: 0 },
    ]);
    expect(p.t.drafts().size).toBe(2);
    expect(p.t.values.controls[demand.id]?.value).toBe('999');
  });
  it('sends once then GETs exact rows and summaries, preserving a successful write after GET failure', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    service.loadAllocationReview.mockRejectedValueOnce(new Error('read failure'));
    await p.t.submit();
    expect(p.t.state()).toBe('saved-awaiting-refresh');
    expect(p.t.drafts().size).toBe(1);
    await p.t.submit();
    expect(service.setAllocations).toHaveBeenCalledTimes(1);
    service.loadAllocationReview.mockResolvedValue({
      campaign: { ...campaign, version: 'saved' },
      demands: [{ ...demand, allocatedQuantity: 0 }],
    });
    await p.t.refresh();
    expect(p.t.state()).toBe('synchronized');
    expect(p.t.drafts().size).toBe(0);
    expect(p.t.reason.value).toBe('');
    expect(service.setAllocations).toHaveBeenCalledTimes(1);
    expect(p.hasUnsavedChanges()).toBe(false);
  });
  it('preserves original campaign/demand and reason after 409, requiring explicit accept and a new review', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    service.setAllocations.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await p.t.submit();
    expect(p.t.state()).toBe('conflict');
    const latest = {
      campaign: { ...campaign, version: 'latest-campaign' },
      demands: [{ ...demand, allocatedQuantity: 5, version: 'latest-demand' }],
    };
    service.loadAllocationReview.mockResolvedValue(latest);
    await p.t.compare();
    expect(p.t.campaign()?.version).toBe('campaign-token');
    expect(p.t.drafts().get(demand.id)?.original.version).toBe('demand-token');
    expect(p.t.reason.value).toBe(' Reason ');
    await p.t.submit();
    expect(service.setAllocations).toHaveBeenCalledTimes(1);
    p.t.accept();
    expect(p.t.campaign()?.version).toBe('latest-campaign');
    expect(p.t.values.controls[demand.id]?.value).toBe('0');
    await p.t.prepare();
    expect(p.t.review()?.expectedVersion).toBe('latest-campaign');
  });
  it('detects record changes before review without silently adopting new originals', async () => {
    const p = await mount();
    fill(p);
    service.loadAllocationReview.mockResolvedValue({
      campaign,
      demands: [{ ...demand, allocatedQuantity: 1 }],
    });
    await p.t.prepare();
    expect(p.t.state()).toBe('conflict');
    expect(p.t.drafts().get(demand.id)?.original.allocatedQuantity).toBeNull();
    expect(p.t.review()).toBeNull();
  });
  it.each([0, 503])(
    'keeps unknown outcome for HTTP %i without inferring success from matching GET',
    async (status) => {
      const p = await mount();
      fill(p);
      await p.t.prepare();
      service.setAllocations.mockRejectedValueOnce(new HttpErrorResponse({ status }));
      await p.t.submit();
      expect(p.t.state()).toBe('outcome-unknown');
      await p.t.compare();
      expect(p.t.state()).toBe('outcome-unknown');
      expect(service.setAllocations).toHaveBeenCalledTimes(1);
      p.t.accept();
      expect(p.t.state()).toBe('idle');
      expect(p.t.review()).toBeNull();
      expect(service.setAllocations).toHaveBeenCalledTimes(1);
    },
  );
  it('maps floor and indexed errors safely while keeping draft values after 400', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    service.setAllocations.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: 'InputDemand.AllocationBelowHandedOverQuantity',
          traceId: 'safe',
          validationErrors: [
            {
              field: 'allocations[0].allocatedQuantity',
              code: 'InputDemand.AllocatedQuantity.OutOfRange',
            },
          ],
        },
      }),
    );
    await p.t.submit();
    expect(p.t.state()).toBe('idle');
    expect(p.t.error(demand.id)).toBe(
      'Enter a nonnegative quantity with at most four decimal places.',
    );
    expect(p.t.failure()?.modalPresented).toBe(true);
    expect(p.t.values.controls[demand.id]?.value).toBe('0');
  });
  it('removes selected edits only after confirmation and never calls a write', async () => {
    const p = await mount();
    fill(p);
    p.t.removeTarget.set(demand.id);
    p.t.remove(false);
    expect(p.t.drafts().size).toBe(1);
    p.t.removeTarget.set(demand.id);
    p.t.remove(true);
    expect(p.t.drafts().size).toBe(0);
    fill(p);
    p.t.removeTarget.set('all');
    p.t.remove(true);
    expect(p.t.drafts().size).toBe(0);
    expect(service.setAllocations).not.toHaveBeenCalled();
  });
  it('keeps page failures and label failures distinct from an empty page', async () => {
    service.itemLabel.mockRejectedValueOnce(new Error('label failed'));
    const p = await mount();
    expect(p.t.labelFailure()).not.toBeNull();
    p.t.edit(demand);
    expect(p.t.drafts().size).toBe(0);
    service.demands.mockRejectedValueOnce(new Error('read failed'));
    await p.t.loadPage();
    expect(p.t.pageFailure()).not.toBeNull();
    service.demands.mockResolvedValue({
      items: [],
      metadata: { ...metadata, totalCount: 0, totalPages: 0 },
    });
    await p.t.loadPage();
    expect(p.t.pageFailure()).toBeNull();
    expect(p.t.demands()).toEqual([]);
  });
  it('validates query changes and merges paging without writing or losing selected drafts', async () => {
    const p = await mount();
    fill(p);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    p.t.paginate({ pageIndex: 1, pageSize: 12, first: 12 });
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParamsHandling: 'merge',
        queryParams: expect.objectContaining({
          AllocationPageNumber: '1',
          AllocationPageSize: '12',
        }),
      }),
    );
    p.t.paginate({ pageIndex: -1, pageSize: 12, first: -12 });
    expect(navigate).toHaveBeenCalledTimes(1);
    p.t.reset();
    expect(p.t.drafts().size).toBe(1);
    queries.next(convertToParamMap({ AllocationPageNumber: 'bad' }));
    expect(p.t.invalid()).toBe(true);
  });
  it('handles review/read failures without deleting drafts and disallows wrong-role actions', async () => {
    const p = await mount();
    fill(p);
    service.loadAllocationReview.mockRejectedValueOnce(new Error('missing row'));
    await p.t.prepare();
    expect(p.t.failure()).not.toBeNull();
    expect(p.t.drafts().size).toBe(1);
    role.set('Admin');
    await p.t.submit();
    p.t.edit(demand);
    expect(service.setAllocations).not.toHaveBeenCalled();
    expect(p.t.valid()).toBe(false);
  });
  it('guards pending writes and ignores obsolete completion after epoch change', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    let resolve: (() => void) | undefined;
    service.setAllocations.mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const pending = p.t.submit();
    await p.t.submit();
    expect(service.setAllocations).toHaveBeenCalledTimes(1);
    expect(await p.confirmDiscardChanges()).toBe(false);
    epoch.set(2);
    resolve?.();
    await pending;
    expect(p.t.state()).toBe('saving');
    expect(p.t.valid()).toBe(false);
  });
  it('confirms navigation and installs/removes native unload protection', async () => {
    const p = await mount();
    fill(p);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const pending = p.confirmDiscardChanges();
    p.t.discard(true);
    expect(await pending).toBe(true);
    TestBed.resetTestingModule();
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
  it('renders the real template with a native single-tab-stop back link', async () => {
    const fixture = TestBed.createComponent(CampaignAllocations);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Manage allocations');
    const filters = element.querySelector(
      '[aria-labelledby="allocation-table-heading"] app-filter',
    );
    expect(filters?.textContent).toContain('Choose a campaign item');
    expect(filters?.textContent).toContain('Choose an orchard');
    expect(filters?.querySelector('button[type="submit"]')).toBeNull();
    const link = element.querySelector('a');
    expect(link?.getAttribute('href')).toBe(
      `/supplies/input-campaigns/${id}/coordination?PageNumber=1&PageSize=25`,
    );
    expect(link?.tabIndex).toBe(0);
  });
  it('applies exact item and orchard filter references and rejects stale picker selections', async () => {
    const p = await mount();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    p.t.picker.set('campaignItem');
    p.t.select({
      kind: 'campaignItem',
      value: {
        id: itemId,
        inputProductId: id,
        unitId: id,
        unitName: 'kg',
        unitCode: 'KG',
        productName: 'NPK',
        estimatedUnitPrice: 0,
        offeredQuantity: null,
        purchasedQuantity: 20,
        unitPrice: 1,
        supplierReference: 'S',
        expectedDeliveryDate: '2026-11-12',
      },
    });
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({
          AllocationCampaignItemId: itemId,
          AllocationPageNumber: '1',
        }),
      }),
    );
    p.t.picker.set('orchard');
    p.t.select({
      kind: 'orchard',
      value: {
        id,
        orchardName: 'Orchard',
        address: 'Address',
        approximateArea: null,
        contactInformation: null,
        status: 'Inactive',
        rowVersion: 'v',
      },
    });
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ AllocationTargetOrchardId: id }),
      }),
    );
    p.t.select({
      kind: 'orchard',
      value: {
        id,
        orchardName: 'Orchard',
        address: 'Address',
        approximateArea: null,
        contactInformation: null,
        status: 'Active',
        rowVersion: 'v',
      },
    });
    expect(navigate).toHaveBeenCalledTimes(2);
    p.t.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ AllocationPageNumber: '3' }),
      }),
    );
  });
  it('retains conflict and original data if comparison fails, and closes only unsent reviews', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    p.t.close();
    expect(p.t.review()).toBeNull();
    await p.t.prepare();
    service.setAllocations.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await p.t.submit();
    service.loadAllocationReview.mockRejectedValueOnce(new Error('compare failed'));
    await p.t.compare();
    expect(p.t.state()).toBe('conflict');
    expect(p.t.failure()).not.toBeNull();
    p.t.accept();
    expect(p.t.campaign()?.version).toBe('campaign-token');
    expect(p.t.drafts().size).toBe(1);
  });
  it('reloads a different campaign while old initial context is pending and ignores the old response', async () => {
    let resolve: ((value: CampaignDetailDto) => void) | undefined;
    campaigns.detail.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const fixture = TestBed.createComponent(Harness);
    const other = '55555555-5555-4555-8555-555555555555';
    campaigns.detail.mockResolvedValue({ ...campaign, id: other });
    params.next(convertToParamMap({ id: other }));
    resolve?.(campaign);
    await fixture.whenStable();
    expect(fixture.componentInstance.t.campaign()?.id).toBe(other);
    expect(campaigns.detail).toHaveBeenCalledTimes(2);
  });
  it('reports initial context failure and prevents review without Purchased authority', async () => {
    campaigns.detail.mockRejectedValueOnce(new Error('detail failed'));
    const p = await mount();
    expect(p.t.failure()).not.toBeNull();
    await p.t.prepare();
    expect(service.loadAllocationReview).not.toHaveBeenCalled();
    campaigns.detail.mockResolvedValue({
      ...campaign,
      storedStatus: 'Open',
      effectiveStatus: 'Open',
    });
    await p.t.load();
    p.t.edit(demand);
    expect(p.t.drafts().size).toBe(0);
  });
});
