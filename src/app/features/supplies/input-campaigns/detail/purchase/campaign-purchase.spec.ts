import { of } from 'rxjs';
import { CoordinationDocumentsService } from '@app/features/supplies/input-campaigns/services/coordination-documents.service';
import { registerLocaleData } from '@angular/common';
import viLocale from '@angular/common/locales/vi';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService } from '@ngx-translate/core';
import { CooperativeCoordinationService } from '@app/features/supplies/input-campaigns/services/cooperative-coordination.service';
import { PurchaseSnapshot } from '@app/features/supplies/input-campaigns/models/purchase-coordination.model';
import { CampaignPurchase } from './campaign-purchase';
@Component({
  selector: 'app-purchase-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CampaignPurchase {
  readonly t = {
    form: this.form,
    snapshot: this.snapshot,
    latest: this.latest,
    review: this.review,
    state: this.state,
    failure: this.failure,
    loading: this.loading,
    valid: this.sessionValid,
    locked: this.locked,
    discardVisible: this.discardVisible,
    load: this.load.bind(this),
    prepare: this.prepareReview.bind(this),
    submit: this.submit.bind(this),
    refresh: this.refreshSaved.bind(this),
    compare: this.compare.bind(this),
    accept: this.acceptLatest.bind(this),
    close: this.closeReview.bind(this),
    error: this.fieldError.bind(this),
    discard: this.discard.bind(this),
  };
}
const id = '11111111-1111-4111-8111-111111111111',
  itemId = '22222222-2222-4222-8222-222222222222';
const snapshot: PurchaseSnapshot = {
  campaign: {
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
    version: 'original-campaign-token',
    supplierArrangement: 'S',
    notes: null,
    deliveryWindowNote: null,
  },
  items: [
    {
      id: itemId,
      inputProductId: id,
      unitId: id,
      unitName: 'kg',
      unitCode: 'KG',
      productName: 'NPK',
      estimatedUnitPrice: 1.25,
      offeredQuantity: null,
      purchasedQuantity: null,
      unitPrice: null,
      supplierReference: null,
      expectedDeliveryDate: null,
    },
  ],
  summary: [
    {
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
    },
  ],
};
const purchased: PurchaseSnapshot = {
  ...snapshot,
  campaign: {
    ...snapshot.campaign,
    storedStatus: 'Purchased',
    effectiveStatus: 'Purchased',
    version: 'saved-campaign-token',
  },
  items: [
    {
      ...snapshot.items[0],
      ...snapshot.items.find((row) => row.id === itemId),
      id: itemId,
      inputProductId: id,
      unitId: id,
      unitName: 'kg',
      unitCode: 'KG',
      productName: 'NPK',
      estimatedUnitPrice: 1.25,
      offeredQuantity: null,
      purchasedQuantity: 0,
      unitPrice: 0,
      supplierReference: 'S',
      expectedDeliveryDate: '2026-01-02',
    },
  ],
};
registerLocaleData(viLocale);
describe('CampaignPurchase reviewed command lifecycle', () => {
  const params = new BehaviorSubject(convertToParamMap({ id }));
  const epoch = signal(1),
    role = signal<string | null>('CooperativeRepresentative');
  const service = {
    loadPurchaseSnapshot: vi.fn<CooperativeCoordinationService['loadPurchaseSnapshot']>(),
    confirmPurchase: vi.fn<CooperativeCoordinationService['confirmPurchase']>(),
    demands: vi.fn<CooperativeCoordinationService['demands']>(),
  };
  const documents = { list: vi.fn<CoordinationDocumentsService['list']>() };
  beforeEach(() => {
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
    epoch.set(1);
    role.set('CooperativeRepresentative');
    params.next(convertToParamMap({ id }));
    service.loadPurchaseSnapshot.mockResolvedValue(snapshot);
    service.confirmPurchase.mockResolvedValue(undefined);
    service.demands.mockResolvedValue({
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
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        provideRouter([]),
        { provide: CoordinationDocumentsService, useValue: documents },
        provideTranslateService(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params, snapshot: { queryParamMap: convertToParamMap({}) } },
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
        { provide: CooperativeCoordinationService, useValue: service },
      ],
    });
  });
  /** @returns {Promise<Harness>} Mounted component with initial snapshot settled. */
  async function mount(): Promise<Harness> {
    const fixture = TestBed.createComponent(Harness);
    await fixture.whenStable();
    return fixture.componentInstance;
  }
  /**
   * Enters explicit purchase values without defaulting from the estimate.
   * @param page - Mounted test page.
   */
  function fill(page: Harness): void {
    page.t.form.controls.items.at(0).patchValue({
      purchasedQuantity: '0',
      unitPrice: '0',
      supplierReference: ' S ',
      expectedDeliveryDate: new Date(2026, 0, 2),
    });
    page.t.form.markAsDirty();
  }
  it('starts blank, validates all fields and freezes an exact zero-valued review', async () => {
    const p = await mount(),
      v = p.t;
    expect(v.form.getRawValue().items[0]?.unitPrice).toBe('');
    await v.submit();
    expect(service.confirmPurchase).not.toHaveBeenCalled();
    await v.prepare();
    expect(v.review()).toBeNull();
    expect(v.failure()).not.toBeNull();
    const row = v.form.controls.items.at(0);
    expect(v.error(row, 'purchasedQuantity')).toBeDefined();
    expect(v.error(row, 'unitPrice')).toBeDefined();
    expect(v.error(row, 'supplierReference')).toBe('This field is required.');
    expect(v.error(row, 'expectedDeliveryDate')).toBe('This field is required.');
    fill(p);
    await v.prepare();
    expect(v.review()?.items?.[0]).toEqual({
      campaignItemId: itemId,
      purchasedQuantity: 0,
      unitPrice: 0,
      supplierReference: 'S',
      expectedDeliveryDate: '2026-01-02',
    });
    expect(v.review()?.expectedVersion).toBe('original-campaign-token');
    expect(v.error(row, 'unitPrice')).toBeNull();
    v.form.controls.items.at(0).controls.unitPrice.setValue('1,25');
    expect(v.review()).toBeNull();
    v.close();
  });
  it('keeps the item delivery date independent from the campaign delivery date', async () => {
    service.loadPurchaseSnapshot.mockResolvedValue({
      ...snapshot,
      campaign: { ...snapshot.campaign, expectedDeliveryDate: '2026-12-25' },
    });
    const page = await mount();
    fill(page);
    await page.t.prepare();
    expect(page.t.review()?.items?.[0]?.expectedDeliveryDate).toBe('2026-01-02');
    expect(page.t.snapshot()?.campaign.expectedDeliveryDate).toBe('2026-12-25');
  });
  it('submits once and reloads server allocations after empty 200', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    service.loadPurchaseSnapshot.mockResolvedValue(purchased);
    await p.t.submit();
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
    expect(p.t.state()).toBe('synchronized');
    expect(service.demands).toHaveBeenCalledWith(
      id,
      { campaignItemId: '', pageNumber: 1, pageSize: 25, targetOrchardId: '' },
      true,
      expect.any(Function),
      expect.any(Function),
    );
    await p.t.submit();
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
    expect(p.hasUnsavedChanges()).toBe(false);
  });
  it('retries only GET after successful write with failed synchronization', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    service.loadPurchaseSnapshot.mockRejectedValueOnce(new Error('read failed'));
    await p.t.submit();
    expect(p.t.state()).toBe('saved-awaiting-refresh');
    await p.t.submit();
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
    service.loadPurchaseSnapshot.mockResolvedValue(purchased);
    await p.t.refresh();
    expect(p.t.state()).toBe('synchronized');
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
  });
  it('retains original token and draft after 409 until explicit comparison acceptance and another review', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    service.confirmPurchase.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await p.t.submit();
    expect(p.t.state()).toBe('conflict');
    expect(p.t.snapshot()?.campaign.version).toBe('original-campaign-token');
    expect(p.t.form.getRawValue().items[0]?.supplierReference).toBe(' S ');
    const latest = { ...snapshot, campaign: { ...snapshot.campaign, version: 'latest' } };
    service.loadPurchaseSnapshot.mockResolvedValue(latest);
    await p.t.compare();
    expect(p.t.latest()?.campaign.version).toBe('latest');
    expect(p.t.snapshot()?.campaign.version).toBe('original-campaign-token');
    await p.t.submit();
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
    p.t.accept();
    expect(p.t.snapshot()?.campaign.version).toBe('latest');
    expect(p.t.review()).toBeNull();
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
    await p.t.prepare();
    expect(p.t.review()?.expectedVersion).toBe('latest');
  });
  it.each([0, 500])(
    'keeps outcome unknown for HTTP %i, even after matching read values',
    async (status) => {
      const p = await mount();
      fill(p);
      await p.t.prepare();
      service.confirmPurchase.mockRejectedValueOnce(new HttpErrorResponse({ status }));
      await p.t.submit();
      expect(p.t.state()).toBe('outcome-unknown');
      service.loadPurchaseSnapshot.mockResolvedValue(purchased);
      await p.t.compare();
      expect(p.t.state()).toBe('outcome-unknown');
      p.t.accept();
      expect(p.t.state()).toBe('outcome-unknown');
      await p.t.submit();
      expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
      expect(p.hasUnsavedChanges()).toBe(true);
    },
  );
  it('maps indexed errors by submitted IDs and treats malformed version 400 as validation', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    service.confirmPurchase.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          validationErrors: [
            { field: 'items[0].unitPrice', code: 'InputCampaign.UnitPrice.OutOfRange' },
          ],
        },
      }),
    );
    await p.t.submit();
    expect(p.t.state()).toBe('idle');
    expect(p.t.error(p.t.form.controls.items.at(0), 'unitPrice')).toBe(
      'Enter a nonnegative VND price with at most two decimal places.',
    );
  });
  it('compares changes found before review without silently replacing the original token', async () => {
    const p = await mount();
    fill(p);
    service.loadPurchaseSnapshot.mockResolvedValue({
      ...snapshot,
      campaign: { ...snapshot.campaign, version: 'new' },
    });
    await p.t.prepare();
    expect(p.t.state()).toBe('conflict');
    expect(p.t.review()).toBeNull();
    expect(p.t.snapshot()?.campaign.version).toBe('original-campaign-token');
  });
  it('handles read failures, overlong supplier and prevents loading over an edited draft', async () => {
    const p = await mount();
    fill(p);
    p.t.form.controls.items.at(0).controls.supplierReference.setValue('a'.repeat(101));
    await p.t.prepare();
    expect(p.t.error(p.t.form.controls.items.at(0), 'supplierReference')).toBe(
      'This value is too long.',
    );
    const count = service.loadPurchaseSnapshot.mock.calls.length;
    await p.t.load();
    expect(service.loadPurchaseSnapshot).toHaveBeenCalledTimes(count);
    p.t.form.controls.items.at(0).controls.supplierReference.setValue('S');
    service.loadPurchaseSnapshot.mockRejectedValueOnce(new Error('failed'));
    await p.t.prepare();
    expect(p.t.failure()).not.toBeNull();
  });
  it('guards double submission and ignores a pending write after a session change', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    let resolve: (() => void) | undefined;
    service.confirmPurchase.mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    const pending = p.t.submit();
    await p.t.submit();
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
    expect(await p.confirmDiscardChanges()).toBe(false);
    epoch.set(2);
    resolve?.();
    await pending;
    expect(p.t.valid()).toBe(false);
    expect(p.t.state()).toBe('saving');
    expect(service.loadPurchaseSnapshot).toHaveBeenCalledTimes(2);
  });
  it('supports native unload and translated route discard with teardown', async () => {
    const p = await mount();
    fill(p);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const pending = p.confirmDiscardChanges();
    expect(p.t.discardVisible()).toBe(true);
    p.t.discard(false);
    expect(await pending).toBe(false);
    const accepted = p.confirmDiscardChanges();
    p.t.discard(true);
    expect(await accepted).toBe(true);
    TestBed.resetTestingModule();
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
  it('hides and ignores reads after role or mounted campaign changes', async () => {
    role.set('OrchardOwner');
    const p = await mount();
    expect(service.loadPurchaseSnapshot).not.toHaveBeenCalled();
    expect(p.t.valid()).toBe(false);
  });
  it('renders the actual template, translated labels and a single native back link', async () => {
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
    const fixture = TestBed.createComponent(CampaignPurchase);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).not.toContain('Server business date');
    expect(element.textContent).not.toContain('Reviewed version');
    expect(element.textContent).toContain('Confirm purchase');
    const link = element.querySelector('a');
    expect(link?.getAttribute('href')).toBe(
      `/supplies/input-campaigns/${id}/coordination?PageNumber=1&PageSize=25`,
    );
    expect(link?.tabIndex).toBe(0);
    expect(element.querySelector('label[for="unitPrice-0"]')).not.toBeNull();
    fixture.destroy();
    vi.unstubAllGlobals();
  });
  it('restarts initial reads on a new mounted record and ignores the obsolete result', async () => {
    let resolve: ((value: PurchaseSnapshot) => void) | undefined;
    service.loadPurchaseSnapshot.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const fixture = TestBed.createComponent(Harness);
    const other = '55555555-5555-4555-8555-555555555555';
    service.loadPurchaseSnapshot.mockResolvedValue({
      ...snapshot,
      campaign: { ...snapshot.campaign, id: other },
    });
    params.next(convertToParamMap({ id: other }));
    resolve?.(snapshot);
    await fixture.whenStable();
    expect(fixture.componentInstance.t.snapshot()?.campaign.id).toBe(other);
  });
  it('keeps saved-awaiting-refresh for non-Purchased or malformed allocation projections', async () => {
    const p = await mount();
    fill(p);
    await p.t.prepare();
    await p.t.submit();
    expect(p.t.state()).toBe('saved-awaiting-refresh');
    service.loadPurchaseSnapshot.mockResolvedValue(purchased);
    service.demands.mockResolvedValue({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 25,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await p.t.refresh();
    expect(p.t.state()).toBe('saved-awaiting-refresh');
    expect(service.confirmPurchase).toHaveBeenCalledTimes(1);
  });
  it('opens the document panel only after a Purchased snapshot and keeps the purchase when document loading fails', async () => {
    service.loadPurchaseSnapshot.mockResolvedValue(purchased);
    documents.list.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    const fixture = TestBed.createComponent(CampaignPurchase);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).not.toContain('Server business date');
    expect(element.textContent).not.toContain('Reviewed version');
    expect(element.querySelector('app-coordination-documents')).not.toBeNull();
    expect(element.textContent).toContain('Supporting documents');
    expect(service.confirmPurchase).not.toHaveBeenCalled();
    expect(documents.list).toHaveBeenCalledWith('InputCampaign', id, 1, 25, expect.any(Function));
  });
});
