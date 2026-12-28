import { TestBed } from '@angular/core/testing';
import { LanguageService } from '@core/i18n/language.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { CampaignFulfillmentService } from '@app/features/supplies/input-campaigns/services/campaign-fulfillment.service';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { CampaignFulfillment } from './campaign-fulfillment';

describe('CampaignFulfillment', () => {
  const material = {
    id: 'item',
    unitId: 'unit',
    inputProductId: 'product',
    purchasedQuantity: 10,
    unitCode: 'kg',
    unitName: 'kilogram',
  };
  const ticket = {
    id: 'ticket',
    campaignId: 'campaign',
    targetOrchardId: 'orchard',
    status: 'WaitingForConfirmation',
    handoverCode: 'H',
    lineCount: 1,
    version: 't1',
  };
  const line = { id: 'line', campaignItemId: 'item', handoverQuantity: 2, unitId: 'unit' };
  const stock = {
    id: 'stock',
    orchardId: 'orchard',
    status: 'Active',
    itemType: 'ConsumableMaterial',
    inputProductId: 'product',
    rowVersion: 'i1',
    stockUnitId: 'unit',
  };

  async function setup(cooperative = false, supplier = false) {
    const api = {
      collect: async (load: (p: number) => Promise<unknown>) => load(1),
      inputHandoversGetPaged: vi
        .fn()
        .mockResolvedValue({ items: [ticket], metadata: { totalCount: 1 } }),
      supplierDeliveriesGetPaged: vi
        .fn()
        .mockResolvedValue({ items: [], metadata: { totalCount: 0 } }),
      inputHandoversGetById: vi.fn().mockResolvedValue(ticket),
      inputHandoversGetLinesPaged: vi.fn().mockResolvedValue([line]),
      inventoryItemsGetItems: vi.fn().mockResolvedValue([stock]),
      inputCampaignsGetDemandSummaryPaged: vi
        .fn()
        .mockResolvedValue([{ ...material, supplierReceivedTotal: 8, remainingSupplierStock: 5 }]),
      inputDemandsGetAllocationsPaged: vi
        .fn()
        .mockResolvedValue([
          { targetOrchardId: 'orchard', campaignItemId: 'item', allocatedQuantity: 6 },
        ]),
      inputHandoversConfirm: vi.fn(),
      inputHandoversCreate: vi.fn(),
      supplierDeliveriesCreate: vi.fn(),
    };
    const items = vi.fn().mockResolvedValue([material]);
    TestBed.configureTestingModule({
      providers: [
        { provide: CampaignFulfillmentService, useValue: api },
        { provide: InputCampaignsService, useValue: { items } },
        { provide: LanguageService, useValue: { currentLang: () => 'en' } },
        { provide: ModalActionToastService, useValue: { show: vi.fn() } },
      ],
    }).overrideComponent(CampaignFulfillment, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(CampaignFulfillment);
    const vm = fixture.componentInstance;
    const set = (name: string, value: unknown) => fixture.componentRef.setInput(name, value);
    set('round', {
      id: 'campaign',
      version: 'v1',
      effectiveStatus: 'Purchased',
      serverBusinessDate: '2026-12-23',
    });
    set('cooperative', cooperative);
    set('initialSupplier', supplier);
    set('orchard', { orchardId: 'orchard', status: 'Active' });
    set('active', () => true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(vm['busy']()).toBe(false));
    return { vm, api, items, set };
  }

  it('requires a discrepancy reason and a matching inventory version', async () => {
    const { vm, api } = await setup();
    const selected = vm['tickets']()[0];
    if (!selected) throw new Error('Expected a handover');
    await vm['open'](selected);
    expect(vm['canConfirm']()).toBe(true);
    api.inventoryItemsGetItems.mockResolvedValue([
      stock,
      { ...stock, id: 'other', orchardId: 'other' },
    ]);
    await vm['begin']();
    const row = vm['visibleRows']()[0];
    if (!row) throw new Error('Expected a material row');
    expect(row.stock).toEqual([stock]);
    row.quantity.setValue('1');
    vm['review']();
    expect(row.note.invalid && row.inventory.invalid).toBe(true);
    row.note.setValue(' damaged ');
    row.inventory.setValue('stock');
    vm['review']();
    await vm['save']();
    expect(api.inputHandoversConfirm).toHaveBeenCalledWith(
      {
        id: 'ticket',
        body: {
          expectedVersion: 't1',
          lines: [
            {
              handoverLineId: 'line',
              receivedQuantity: 1,
              discrepancyReason: 'damaged',
              inventoryItemId: 'stock',
              expectedInventoryVersion: 'i1',
            },
          ],
        },
      },
      expect.any(Function),
    );
    expect(vm.editing()).toBe(false);
  });

  it.each([
    { campaignItemId: 'other' },
    { handoverQuantity: 0 },
    { stockUnitIdAtPublication: 'kg' },
    { unitId: 'other' },
  ])('blocks invalid receipt %o', async (delta) => {
    const { vm, api } = await setup();
    api.inputHandoversGetLinesPaged.mockResolvedValue([{ ...line, ...delta }]);
    const selected = vm['tickets']()[0];
    if (!selected) throw new Error('Expected a handover');
    await vm['open'](selected);
    await vm['begin']();
    expect(vm['blocked']()).toBe(true);
    expect(vm.editing()).toBe(false);
  });

  it('discards late history when the orchard changes', async () => {
    const { vm, api, set } = await setup();
    api.inputHandoversGetPaged.mockResolvedValue({
      items: [{ ...ticket, targetOrchardId: 'next' }],
      metadata: { totalCount: 1 },
    });
    const pending = vm['history'](false);
    set('orchard', { orchardId: 'next', status: 'Active' });
    await pending;
    expect(vm['tickets']()).toEqual([]);
    await vm['history'](true);
    expect(api.supplierDeliveriesGetPaged).not.toHaveBeenCalled();
  });

  it('rejects a page containing a foreign campaign', async () => {
    const { vm, api } = await setup();
    api.inputHandoversGetPaged.mockResolvedValue({
      items: [{ ...ticket, campaignId: 'wrong' }],
      metadata: { totalCount: 1 },
    });
    await vm['history'](false);
    expect(vm['blocked']()).toBe(true);
    expect(vm['count']()).toBe(0);
  });

  it('requires explicit confirmation of excess before recording a delivery', async () => {
    const { vm, api } = await setup(true, true);
    await vm['begin']();
    const row = vm['rows']()[0];
    if (!row) throw new Error('Expected a material row');
    vm['code'].setValue(' D ');
    row.quantity.setValue('3');
    vm['review']();
    expect(row.note.invalid).toBe(true);
    row.note.setValue('extra');
    vm['review']();
    await vm['save']();
    expect(api.supplierDeliveriesCreate).not.toHaveBeenCalled();
    vm['approved'].set(true);
    vm['revise']();
    expect(vm['approved']()).toBe(false);
    vm['review']();
    vm['approved'].set(true);
    await vm['save']();
    expect(api.supplierDeliveriesCreate).toHaveBeenCalledWith(
      {
        campaignId: 'campaign',
        body: {
          expectedVersion: 'v1',
          deliveryReference: 'D',
          deliveryDate: '2026-12-23',
          note: null,
          confirmedExcess: true,
          lines: [{ campaignItemId: 'item', receivedQuantity: 3, note: 'extra' }],
        },
      },
      expect.any(Function),
    );
  });

  it('subtracts prior handovers from allocations before submitting', async () => {
    const { vm, api } = await setup(true);
    await vm['begin']();
    api.inputHandoversGetPaged.mockResolvedValue([ticket]);
    vm['target'].setValue('orchard');
    await vm['choose']('orchard');
    expect(vm['handed']('item')).toBe(2);
    const row = vm['rows']()[0];
    if (!row) throw new Error('Expected a material row');
    vm['code'].setValue('H2');
    row.quantity.setValue('5');
    vm['review']();
    expect(row.quantity.invalid).toBe(true);
    row.quantity.setValue('4');
    vm['review']();
    await vm['save']();
    expect(api.inputHandoversCreate).toHaveBeenCalledWith(
      {
        campaignId: 'campaign',
        body: {
          expectedVersion: 'v1',
          handoverCode: 'H2',
          handoverDate: '2026-12-23',
          targetOrchardId: 'orchard',
          notes: null,
          lines: [{ campaignItemId: 'item', handoverQuantity: 4 }],
        },
      },
      expect.any(Function),
    );
  });
});
