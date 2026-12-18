import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { CooperativeCoordinationService } from '@app/features/supplies/input-campaigns/services/cooperative-coordination.service';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { CoordinationScopePicker } from './coordination-scope-picker';
@Component({
  selector: 'app-scope-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Harness extends CoordinationScopePicker {
  readonly t = {
    page: this.page,
    size: this.size,
    items: this.items,
    orchards: this.orchards,
    metadata: this.metadata,
    failure: this.failure,
    loading: this.loading,
    load: this.load.bind(this),
    filter: this.filter.bind(this),
    paginate: this.paginate.bind(this),
    item: this.chooseItem.bind(this),
    orchard: this.chooseOrchard.bind(this),
    close: this.close.bind(this),
  };
}
const id = '11111111-1111-4111-8111-111111111111';
const item = {
  id,
  inputProductId: id,
  unitId: id,
  productName: 'NPK',
  unitName: 'kg',
  unitCode: 'KG',
  estimatedUnitPrice: 0,
  offeredQuantity: null,
  purchasedQuantity: null,
  unitPrice: null,
  supplierReference: null,
  expectedDeliveryDate: null,
} satisfies Awaited<ReturnType<InputCampaignsService['items']>>['items'][number];
const orchard = {
  id,
  orchardName: 'Orchard',
  status: 'Inactive',
  rowVersion: 'v',
  address: 'Test address',
  approximateArea: null,
  contactInformation: null,
} satisfies Awaited<ReturnType<CooperativeCoordinationService['orchards']>>['items'][number];
const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 1,
  totalPages: 1,
  hasPreviousPage: false,
  hasNextPage: false,
};
describe('campaign item and historical orchard picker', () => {
  const campaigns = { items: vi.fn<InputCampaignsService['items']>() },
    service = { orchards: vi.fn<CooperativeCoordinationService['orchards']>() };
  beforeEach(() => {
    vi.resetAllMocks();
    campaigns.items.mockResolvedValue({ items: [item], metadata });
    service.orchards.mockResolvedValue({ items: [orchard], metadata });
    TestBed.configureTestingModule({
      imports: [Harness],
      providers: [
        provideTranslateService(),
        { provide: InputCampaignsService, useValue: campaigns },
        { provide: CooperativeCoordinationService, useValue: service },
      ],
    });
  });
  /**
   * Mounts a picker with explicit required inputs.
   * @param kind - Reference source.
   * @param owner - Request ownership callback.
   * @returns {Promise<ReturnType<typeof TestBed.createComponent<Harness>>>} Stable picker fixture.
   */
  async function mount(kind: 'campaignItem' | 'orchard' = 'campaignItem', owner = () => true) {
    const f = TestBed.createComponent(Harness);
    f.componentRef.setInput('kind', kind);
    f.componentRef.setInput('campaignId', id);
    f.componentRef.setInput('owner', owner);
    await f.whenStable();
    return f;
  }
  it('browses campaign items without unsupported search and selects exact visible records', async () => {
    const f = await mount();
    const p = f.componentInstance,
      selected = vi.spyOn(p.selected, 'emit');
    expect(campaigns.items).toHaveBeenCalledWith(id, 1, 25, expect.any(Function));
    p.t.item({ ...item });
    expect(selected).not.toHaveBeenCalled();
    p.t.item(p.t.items()[0] ?? item);
    expect(selected).toHaveBeenCalledWith({ kind: 'campaignItem', value: item });
    await p.t.filter({ values: { searchTerm: 'ignored' }, sort: null });
    expect(campaigns.items).toHaveBeenCalledTimes(1);
  });
  it('searches orchards including inactive historical data and validates text length', async () => {
    const f = await mount('orchard');
    const p = f.componentInstance,
      selected = vi.spyOn(p.selected, 'emit');
    p.t.orchard(p.t.orchards()[0] ?? orchard);
    expect(selected).toHaveBeenCalledWith({ kind: 'orchard', value: orchard });
    await p.t.filter({ values: { searchTerm: ' Name ' }, sort: null });
    expect(service.orchards).toHaveBeenLastCalledWith(
      { PageNumber: 1, PageSize: 25, SearchTerm: 'Name' },
      expect.any(Function),
    );
    await p.t.filter({ values: { searchTerm: 'x'.repeat(101) }, sort: null });
    expect(service.orchards).toHaveBeenCalledTimes(2);
  });
  it('supports paging/size reset and rejects malformed paging events', async () => {
    const p = (await mount()).componentInstance;
    campaigns.items.mockResolvedValue({
      items: [],
      metadata: { ...metadata, pageSize: 12, totalCount: 0, totalPages: 0 },
    });
    await p.t.paginate({ pageIndex: 3, pageSize: 12, first: 36 });
    expect(p.t.page()).toBe(1);
    expect(p.t.size()).toBe(12);
    await p.t.paginate({ pageIndex: -1, pageSize: 12, first: -12 });
    expect(campaigns.items).toHaveBeenCalledTimes(2);
  });
  it('reports read and metadata failures without treating them as empty success', async () => {
    campaigns.items.mockRejectedValueOnce(new Error('read'));
    const p = (await mount()).componentInstance;
    expect(p.t.failure()).not.toBeNull();
    campaigns.items.mockResolvedValue({ items: [item], metadata: { ...metadata, totalCount: 2 } });
    await p.t.load();
    expect(p.t.failure()).not.toBeNull();
    service.orchards.mockResolvedValue({
      items: [orchard],
      metadata: { ...metadata, totalCount: 2 },
    });
    const o = (await mount('orchard')).componentInstance;
    expect(o.t.failure()).not.toBeNull();
  });
  it('invalidates pending reads and selection after close or owner loss', async () => {
    let owns = true;
    const p = (await mount('campaignItem', () => owns)).componentInstance;
    const selected = vi.spyOn(p.selected, 'emit'),
      closed = vi.spyOn(p.closed, 'emit');
    owns = false;
    p.t.item(item);
    await p.t.load();
    expect(selected).not.toHaveBeenCalled();
    p.t.close();
    expect(closed).toHaveBeenCalledOnce();
    expect(campaigns.items).toHaveBeenCalledTimes(1);
  });
  it('renders the real picker with visible reference labels', async () => {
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
    const f = TestBed.createComponent(CoordinationScopePicker);
    try {
      f.componentRef.setInput('kind', 'campaignItem');
      f.componentRef.setInput('campaignId', id);
      f.componentRef.setInput('owner', () => true);
      await f.whenStable();
      const element: HTMLElement = f.nativeElement;
      expect(element.textContent).toContain('NPK');
      expect(element.textContent).toContain('Browse all campaign item pages');
    } finally {
      f.destroy();
      vi.unstubAllGlobals();
    }
  });
});
