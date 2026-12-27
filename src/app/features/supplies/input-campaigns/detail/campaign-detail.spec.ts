import { of } from 'rxjs';
import { InputCampaignStatus } from '@api/models/input-campaign-status';
import { CoordinationDocumentsService } from '../services/coordination-documents.service';
import { registerLocaleData } from '@angular/common';
import viLocale from '@angular/common/locales/vi';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router, UrlTree } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { InputDemandsService } from '../services/input-demands.service';
import { CoordinationReferencesService } from '../services/coordination-references.service';
import { CampaignDetail } from './campaign-detail';
@Component({
  selector: 'app-detail-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CampaignDetail {
  readonly t = {
    campaign: this.campaign,
    items: this.items,
    itemMetadata: this.itemMetadata,
    loading: this.loading,
    failure: this.failure,
    itemsFailure: this.itemsFailure,
    ownerFailure: this.ownerFailure,
    noOrchard: this.noOrchard,
    orchard: this.orchard,
    mine: this.mine,
    mineMetadata: this.mineMetadata,
    mineFailure: this.mineFailure,
    state: this.state,
    snapshot: this.publishSnapshot,
    latest: this.latestPublish,
    canPublish: this.canPublish,
    canDemand: this.canDemand,
    selected: this.selectedItem,
    valid: this.sessionValid,
    load: this.load.bind(this),
    loadItems: this.loadItems.bind(this),
    loadOwner: this.loadOwner.bind(this),
    loadMine: this.loadMine.bind(this),
    paginate: this.paginate.bind(this),
    prepare: this.preparePublish.bind(this),
    closeReview: this.closePublishReview.bind(this),
    publish: this.publish.bind(this),
    compare: this.comparePublish.bind(this),
    accept: this.acceptPublish.bind(this),
    edit: this.editDemand.bind(this),
    discard: this.discard.bind(this),
  };
}
const id = '11111111-1111-4111-8111-111111111111';
const campaign = {
  id,
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  mode: 'DemandCollection',
  storedStatus: 'Draft',
  effectiveStatus: 'Draft',
  registrationDeadline: '2026-11-13',
  serverBusinessDate: '2026-11-12',
  supplierArrangement: 'Supplier',
  notes: null,
  deliveryWindowNote: null,
  version: 'old-version',
} satisfies Awaited<ReturnType<InputCampaignsService['detail']>>;
const item = {
  id: 'item',
  productName: 'NPK',
  inputProductId: 'p',
  unitId: 'u',
  unitCode: 'KG',
  unitName: 'Kilogram',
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
const orchard = {
  orchardId: 'orchard',
  orchardName: 'Orchard',
  status: 'Active',
  hasBoundary: false,
  boundary: null,
  positions: [],
  rows: [],
  zones: [],
  truncatedLayers: [],
} satisfies Awaited<ReturnType<CoordinationReferencesService['owner']>>;
registerLocaleData(viLocale);
describe('CampaignDetail scoped reads and versioned publication', () => {
  const params = new BehaviorSubject(convertToParamMap({ id }));
  const queries = new BehaviorSubject(convertToParamMap({ SearchTerm: 'NPK' }));
  const epoch = signal(1),
    role = signal<string | null>('CooperativeRepresentative');
  const campaigns = {
    detail: vi.fn<InputCampaignsService['detail']>(),
    items: vi.fn<InputCampaignsService['items']>(),
    publish: vi.fn<InputCampaignsService['publish']>(),
  };
  const demands = { mine: vi.fn<InputDemandsService['mine']>() };
  const references = { owner: vi.fn<CoordinationReferencesService['owner']>() };
  const documents = { list: vi.fn<CoordinationDocumentsService['list']>() };
  beforeEach(() => {
    queries.next(convertToParamMap({ SearchTerm: 'NPK' }));
    vi.resetAllMocks();
    documents.list.mockResolvedValue({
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
    params.next(convertToParamMap({ id }));
    epoch.set(1);
    role.set('CooperativeRepresentative');
    campaigns.detail.mockResolvedValue(campaign);
    campaigns.items.mockResolvedValue({ items: [item], metadata });
    campaigns.publish.mockResolvedValue(undefined);
    demands.mine.mockResolvedValue({
      items: [],
      metadata: { ...metadata, totalCount: 0, totalPages: 0 },
    });
    references.owner.mockResolvedValue(orchard);
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        provideRouter([]),
        { provide: CoordinationDocumentsService, useValue: documents },
        provideTranslateService({
          lang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params,
            queryParamMap: queries,
            snapshot: { queryParamMap: queries.value, paramMap: params.value },
          },
        },
        {
          provide: AuthService,
          useValue: { sessionState: signal('authenticated'), sessionEpoch: epoch, role },
        },
        {
          provide: LanguageService,
          useValue: {
            currentLang: signal('vi'),
            waitForSettlement: () => of({ status: 'target-success', lang: 'vi', requestId: 1 }),
          },
        },
        { provide: InputCampaignsService, useValue: campaigns },
        { provide: InputDemandsService, useValue: demands },
        { provide: CoordinationReferencesService, useValue: references },
      ],
    });
  });
  /** Completes simulated query-only navigation through the mounted route stream. */
  function followQueryNavigation(): void {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockImplementation((url) => {
      if (url instanceof UrlTree) queries.next(url.queryParamMap);
      return Promise.resolve(true);
    });
  }

  /** @returns {Promise<Harness>} Mounted page after initial reads settle. */
  async function mount(): Promise<Harness> {
    const fixture = TestBed.createComponent(Harness);
    await fixture.whenStable();
    return fixture.componentInstance;
  }
  it('restores item and own-demand page queries independently, including history emissions', async () => {
    role.set('OrchardOwner');
    queries.next(
      convertToParamMap({ ItemPageNumber: '2', ItemPageSize: '12', MinePageNumber: '3' }),
    );
    await mount();
    expect(campaigns.items).toHaveBeenCalledWith(id, 2, 12, expect.any(Function));
    expect(demands.mine).toHaveBeenCalledWith(
      expect.objectContaining({ pageNumber: 3, pageSize: 25 }),
      expect.any(Function),
    );
    campaigns.items.mockClear();
    queries.next(
      convertToParamMap({
        ItemPageNumber: '2',
        ItemPageSize: '12',
        MinePageNumber: '1',
        unrelated: 'keep',
      }),
    );
    expect(campaigns.items).not.toHaveBeenCalled();
    expect(demands.mine).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageNumber: 1 }),
      expect.any(Function),
    );
  });

  it('uses fresh snapshots, metadata and empty publication response followed by GET', async () => {
    const page = await mount(),
      v = page.t;
    expect(v.canPublish()).toBe(true);
    await v.publish();
    expect(campaigns.publish).not.toHaveBeenCalled();
    await v.prepare();
    expect(v.snapshot()?.version).toBe('old-version');
    campaigns.detail.mockResolvedValue({
      ...campaign,
      storedStatus: 'Open',
      effectiveStatus: 'Open',
    });
    await v.publish();
    expect(campaigns.publish).toHaveBeenCalledWith(id, 'old-version', expect.any(Function));
    expect(v.state()).toBe('synchronized');
    expect(v.campaign()?.effectiveStatus).toBe('Open');
    expect(v.canPublish()).toBe(false);
  });
  it('keeps independent item failures distinct from empty content', async () => {
    campaigns.items.mockRejectedValue(new Error('Offline'));
    const v = (await mount()).t;
    expect(v.campaign()?.id).toBe(id);
    expect(v.itemsFailure()).not.toBeNull();
    expect(v.canPublish()).toBe(false);
    campaigns.items.mockResolvedValue({
      items: [],
      metadata: { ...metadata, totalCount: 0, totalPages: 0 },
    });
    await v.loadItems();
    expect(v.itemsFailure()).toBeNull();
    expect(v.canPublish()).toBe(false);
  });
  it('offers a read-only recovery after a failed detail load and a failed publication readback', async () => {
    campaigns.detail.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 503, error: { traceId: 'trace-detail' } }),
    );
    const fixture = TestBed.createComponent(CampaignDetail);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(campaigns.detail).toHaveBeenCalledTimes(2);
    expect(campaigns.detail).toHaveBeenLastCalledWith(id, expect.any(Function));
    expect(campaigns.publish).not.toHaveBeenCalled();
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(
      expect.stringMatching(/^(?:Refresh|Reload latest state|Reload saved state|Retry)$/i),
    );
    await fixture.componentInstance['preparePublish']();
    campaigns.detail.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await fixture.componentInstance['publish']();
    await fixture.whenStable();
    const check = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Reload saved state',
    );
    expect(check).toBeDefined();
    expect(fixture.componentInstance['canPublish']()).toBe(false);
    const reads = campaigns.detail.mock.calls.length;
    check?.click();
    await fixture.whenStable();
    expect(campaigns.detail).toHaveBeenCalledTimes(reads + 1);
    expect(campaigns.publish).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('The purchase round is up to date.');
    expect(root.textContent).not.toContain('Reload saved state');
  });

  it('reports successful publication even if its refresh fails and only retries GET', async () => {
    const v = (await mount()).t;
    await v.prepare();
    campaigns.detail.mockRejectedValueOnce(new Error('Offline'));
    await v.publish();
    expect(v.state()).toBe('saved-awaiting-refresh');
    await v.publish();
    expect(campaigns.publish).toHaveBeenCalledTimes(1);
    await v.load();
    expect(v.state()).toBe('synchronized');
  });
  it('preserves original version after 409 until explicit comparison acceptance', async () => {
    const v = (await mount()).t;
    await v.prepare();
    campaigns.publish.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await v.publish();
    expect(v.state()).toBe('conflict');
    expect(v.snapshot()?.version).toBe('old-version');
    expect(campaigns.publish).toHaveBeenNthCalledWith(1, id, 'old-version', expect.any(Function));
    await v.publish();
    expect(campaigns.publish).toHaveBeenCalledTimes(1);
    v.closeReview();
    expect(v.snapshot()?.version).toBe('old-version');
    campaigns.detail.mockResolvedValue({ ...campaign, version: 'new-version' });
    await v.compare();
    expect(v.snapshot()?.version).toBe('old-version');
    expect(v.latest()?.version).toBe('new-version');
    expect(campaigns.publish).toHaveBeenCalledTimes(1);
    v.accept();
    expect(v.snapshot()).toBeNull();
    expect(campaigns.publish).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(v.canPublish()).toBe(true));
    await v.prepare();
    expect(v.snapshot()?.version).toBe('new-version');
    await v.publish();
    expect(campaigns.publish).toHaveBeenCalledTimes(2);
    expect(campaigns.publish).toHaveBeenNthCalledWith(2, id, 'new-version', expect.any(Function));
  });
  it('blocks auto replay after an uncertain publication and warns before leaving', async () => {
    const page = await mount(),
      v = page.t;
    await v.prepare();
    campaigns.publish.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await v.publish();
    await v.publish();
    expect(campaigns.publish).toHaveBeenCalledTimes(1);
    expect(page.hasUnsavedChanges()).toBe(true);
    const pending = page.confirmDiscardChanges();
    v.discard(false);
    expect(await pending).toBe(false);
  });
  it('reads owner metadata without requiring a boundary and scopes mine to that orchard', async () => {
    role.set('OrchardOwner');
    campaigns.detail.mockResolvedValue({
      ...campaign,
      storedStatus: 'Open',
      effectiveStatus: 'Open',
    });
    const v = (await mount()).t;
    expect(v.canDemand()).toBe(true);
    expect(v.canPublish()).toBe(false);
    expect(demands.mine).toHaveBeenCalledWith(
      { campaignId: id, pageNumber: 1, pageSize: 25, targetOrchardId: 'orchard' },
      expect.any(Function),
    );
    v.edit(item);
    expect(v.selected()).toEqual(item);
    followQueryNavigation();
    v.paginate({ pageIndex: 2, pageSize: 12, first: 24 }, 'mine');
    expect(demands.mine).toHaveBeenLastCalledWith(
      { campaignId: id, pageNumber: 1, pageSize: 12, targetOrchardId: 'orchard' },
      expect.any(Function),
    );
  });
  it('blocks an owner opening a demand before start and displays the authoritative start date', async () => {
    role.set('OrchardOwner');
    campaigns.detail.mockResolvedValue({
      ...campaign,
      storedStatus: 'Open',
      effectiveStatus: 'Open',
      registrationStartDate: '2026-11-13',
    });
    const v = (await mount()).t;
    expect(v.canDemand()).toBe(false);
    v.edit(item);
    expect(v.selected()).toBeNull();
    const fixture = TestBed.createComponent(CampaignDetail);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).not.toContain('Server business date');
    expect(element.textContent).not.toContain('Reviewed version');
    expect(element.textContent).toContain('Registration has not started. Opens on 13/11/2026.');
    expect(element.textContent).toContain(campaign.campaignCode);
    const materials = element.querySelector('table[aria-label="Materials in this round"]');
    const demandButton = materials?.querySelector<HTMLButtonElement>(
      'tbody button[aria-label="Manage my demand"]',
    );
    expect(demandButton?.querySelector('.pi-pencil')).not.toBeNull();
    expect(demandButton?.disabled).toBe(true);
  });
  it('distinguishes missing owner orchard from unrelated failures and inactive orchards', async () => {
    role.set('OrchardOwner');
    references.owner.mockRejectedValue(
      new HttpErrorResponse({
        status: 404,
        error: { errorCode: 'MemberOrchard.NotFoundForOwner' },
      }),
    );
    const v = (await mount()).t;
    expect(v.noOrchard()).toBe(true);
    expect(demands.mine).not.toHaveBeenCalled();
    references.owner.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 404, error: { errorCode: 'Other.NotFound' } }),
    );
    await v.loadOwner();
    expect(v.noOrchard()).toBe(false);
    references.owner.mockResolvedValue({ ...orchard, status: 'Inactive' });
    await v.loadOwner();
    expect(v.canDemand()).toBe(false);
  });
  it('shows own-demand failure without pretending no demand exists', async () => {
    role.set('OrchardOwner');
    demands.mine.mockRejectedValue(new Error('Offline'));
    const v = (await mount()).t;
    expect(v.mineFailure()).not.toBeNull();
    expect(v.mineMetadata()).toBeNull();
  });
  it('rejects malformed IDs and ignores results after a session change', async () => {
    params.next(convertToParamMap({ id: 'invalid' }));
    const v = (await mount()).t;
    expect(campaigns.detail).not.toHaveBeenCalled();
    expect(v.failure()?.key).toContain('record ID');
    params.next(convertToParamMap({ id }));
    await campaigns.detail.mock.results[0]?.value;
    epoch.set(2);
    expect(v.valid()).toBe(false);
    await v.load();
    expect(campaigns.detail).toHaveBeenCalledTimes(1);
  });
  it('paginates only validated region queries', async () => {
    const v = (await mount()).t;
    followQueryNavigation();
    v.paginate({ pageIndex: 2, pageSize: 25, first: 50 }, 'items');
    expect(campaigns.items).toHaveBeenLastCalledWith(id, 3, 25, expect.any(Function));
    v.paginate({ pageIndex: -1, pageSize: 25, first: -25 }, 'items');
    expect(campaigns.items).toHaveBeenCalledTimes(2);
  });
  it('provides one native cooperative coordination link with list context, hidden for orchard owners', async () => {
    const fixture = TestBed.createComponent(CampaignDetail);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).not.toContain('Server business date');
    expect(element.textContent).not.toContain('Reviewed version');
    const materials = element.querySelector('table[aria-label="Materials in this round"]');
    const rowHeaders = materials?.querySelectorAll('tbody th[scope="row"]');
    expect(rowHeaders).toHaveLength(1);
    expect(rowHeaders?.[0]?.textContent?.trim()).toBe(item.productName);
    expect(materials?.querySelector('tbody button[aria-label="Manage my demand"]')).toBeNull();
    const link = [...element.querySelectorAll('a')].find((anchor) =>
      anchor.textContent?.includes('Cooperative coordination'),
    );
    expect(link?.getAttribute('href')).toBe(
      `/supplies/input-campaigns/${id}/coordination?PageNumber=1&PageSize=25&SearchTerm=NPK`,
    );
    expect(link?.tabIndex).toBe(0);
    expect(link?.querySelectorAll('button,[tabindex]').length).toBe(0);
    fixture.destroy();
    role.set('OrchardOwner');
    const owner = TestBed.createComponent(CampaignDetail);
    await owner.whenStable();
    const ownerElement: HTMLElement = owner.nativeElement;
    const ownerMaterials = ownerElement.querySelector(
      'table[aria-label="Materials in this round"]',
    );
    expect(ownerMaterials?.querySelector('tbody th[scope="row"]')?.textContent?.trim()).toBe(
      item.productName,
    );
    expect(ownerMaterials?.querySelector('thead')?.textContent).toContain('My demand');
    expect(
      ownerMaterials?.querySelector('tbody button[aria-label="Manage my demand"]'),
    ).not.toBeNull();
    expect(
      [...ownerElement.querySelectorAll('a')].some((anchor) =>
        anchor.textContent?.includes('Cooperative coordination'),
      ),
    ).toBe(false);
  });
  it.each(['Draft', 'Open', 'Purchased'] satisfies InputCampaignStatus[])(
    'shows campaign documents only for cooperative Purchased context (%s)',
    async (status) => {
      campaigns.detail.mockResolvedValue({
        ...campaign,
        storedStatus: status,
        effectiveStatus: status,
      });
      const fixture = TestBed.createComponent(CampaignDetail);
      await fixture.whenStable();
      const element: HTMLElement = fixture.nativeElement;
      expect(element.textContent).not.toContain('Server business date');
      expect(element.textContent).not.toContain('Reviewed version');
      expect(element.querySelector('app-coordination-documents') !== null).toBe(
        status === 'Purchased',
      );
      expect(documents.list).toHaveBeenCalledTimes(status === 'Purchased' ? 1 : 0);
      fixture.destroy();
      role.set('OrchardOwner');
      const owner = TestBed.createComponent(CampaignDetail);
      await owner.whenStable();
      const ownerElement: HTMLElement = owner.nativeElement;
      expect(ownerElement.querySelector('app-coordination-documents')).toBeNull();
    },
  );
});
