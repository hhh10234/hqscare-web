import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Type } from '@angular/core';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import {
  BuyerShipmentResponse as BuyerShipmentDto,
  OutputContractItemResponse as OutputContractItemDto,
  ShipmentProposalResponse as ShipmentProposalDto,
} from '@api/models';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { EMPTY_LOOKUPS } from '@app/features/supplies/output-contracts/models/contract-lookups.model';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { DeliveryScheduleDialog } from './delivery-schedule-dialog';
import { RecordReturnDialog } from './record-return-dialog';
import { RecordShipmentDialog } from './record-shipment-dialog';
import { ShipmentPanel } from './shipment-panel';

const item: OutputContractItemDto = {
  id: 'item',
  fruitTypeId: 'fruit',
  varietyId: null,
  unitId: 'unit',
  qualityCriteria: 'Brix 12',
  requiredQuantity: 1000,
  agreedUnitPrice: 50000,
  deliveryDeadline: '2027-02-28',
  quantityDeliveredToBuyer: 0,
  tolerancePercent: 5,
  deliveryTranches: [],
};
const context: ContractContext = {
  contractId: 'contract',
  open: true,
  items: [item],
  lookups: {
    ...EMPTY_LOOKUPS,
    fruitTypes: [{ id: 'fruit', label: 'Mango', active: true }],
    units: [{ id: 'unit', label: 'Kilogram (KG)', shortLabel: 'KG', active: true }],
  },
};
const proposal: ShipmentProposalDto = {
  items: [
    {
      contractItemId: 'item',
      requiredQuantity: 1000,
      tolerancePercent: 5,
      netShippedQuantity: 200,
      remainingQuantity: 800,
      lines: [
        {
          deliveryLotId: 'lot-1',
          lotCode: 'LG-01',
          orchardName: 'Orchard A',
          deliveryDate: '2026-12-01',
          arrivedOn: '2020-12-01',
          unshippedQuantity: 500,
          proposedQuantity: 500,
        },
        {
          deliveryLotId: 'lot-2',
          lotCode: 'LG-02',
          orchardName: 'Orchard B',
          deliveryDate: '2026-12-05',
          arrivedOn: '2020-12-04',
          unshippedQuantity: 600,
          proposedQuantity: 300,
        },
      ],
    },
  ],
};
const shipment: BuyerShipmentDto = {
  id: 'shipment',
  shipmentCode: 'CG-01',
  shipmentDate: '2026-12-10',
  note: null,
  createdAt: '2026-12-10T03:00:00Z',
  documents: [],
  returns: [],
  lines: [
    {
      id: 'line-1',
      deliveryLotId: 'lot-1',
      lotCode: 'LG-01',
      contractItemId: 'item',
      memberOrchardId: 'orchard',
      orchardName: 'Orchard A',
      quantity: 500,
      returnedQuantity: 100,
    },
    {
      id: 'line-2',
      deliveryLotId: 'lot-2',
      lotCode: 'LG-02',
      contractItemId: 'item',
      memberOrchardId: 'orchard-2',
      orchardName: 'Orchard B',
      quantity: 300,
      returnedQuantity: 300,
    },
  ],
};

describe('Shipments to the buyer', () => {
  const toast = vi.fn();
  const service = {
    listShipments: vi.fn<OutputContractsService['listShipments']>(),
    shipmentProposal: vi.fn<OutputContractsService['shipmentProposal']>(),
    recordShipment: vi.fn<OutputContractsService['recordShipment']>(),
    recordReturn: vi.fn<OutputContractsService['recordReturn']>(),
    setDeliverySchedule: vi.fn<OutputContractsService['setDeliverySchedule']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.listShipments.mockResolvedValue([shipment]);
    service.shipmentProposal.mockResolvedValue(proposal);
    service.recordShipment.mockResolvedValue({ id: 'shipment' });
    service.recordReturn.mockResolvedValue({ id: 'shipment' });
    service.setDeliverySchedule.mockResolvedValue({
      id: 'contract',
      contractCode: 'HD-01',
      status: 'Open',
      items: [item],
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputContractsService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: toast } },
      ],
    });
  });

  /**
   * Creates a component with its inputs and waits for the first render.
   * @param type - Component class.
   * @param inputs - Input values.
   * @returns {Promise<ComponentFixture<T>>} Stable fixture.
   */
  async function render<T>(
    type: Type<T>,
    inputs: Record<string, unknown>,
  ): Promise<ComponentFixture<T>> {
    const fixture = TestBed.createComponent(type);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    return fixture;
  }

  it('lists shipments with their lots and offers a return only while something is left', async () => {
    const fixture = await render(ShipmentPanel, { context, rowVersion: 'RV' });
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('CG-01');
    expect(root.textContent).toContain('LG-02');
    expect(root.textContent).toContain('Record returned goods');
    service.listShipments.mockResolvedValue([
      { ...shipment, lines: shipment.lines.map((l) => ({ ...l, returnedQuantity: l.quantity })) },
    ]);
    await fixture.componentInstance['load']();
    await fixture.whenStable();
    expect(root.textContent).not.toContain('Record returned goods');
  });

  it('hides recording on an ended contract but still accepts returns', async () => {
    const fixture = await render(ShipmentPanel, {
      context: { ...context, open: false, ended: true },
      rowVersion: 'RV',
    });
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).not.toContain('Record shipment');
    expect(root.textContent).not.toContain('Split into deliveries');
    expect(root.textContent).toContain('Record returned goods');
  });

  it('flags a tranche past its deadline and marks one shipped in full', async () => {
    const scheduled = {
      ...item,
      deliveryTranches: [
        { sequence: 1, quantity: 400, deadline: '2026-01-05', shippedQuantity: 400 },
        { sequence: 2, quantity: 600, deadline: '2026-01-20', shippedQuantity: 100 },
      ],
    };
    const fixture = await render(ShipmentPanel, {
      context: { ...context, items: [scheduled] },
      rowVersion: 'RV',
    });
    const rows = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ol li')).map(
      (row) => row.textContent,
    );
    expect(rows[0]).toContain('Shipped in full');
    expect(rows[1]).toContain('Overdue');
  });

  it('records the proposed lots, leaving out the ones without a quantity', async () => {
    const fixture = await render(RecordShipmentDialog, { context, visible: true });
    const dialog = fixture.componentInstance;
    const recorded = vi.fn();
    dialog.recorded.subscribe(recorded);
    dialog['form'].controls.shipmentCode.setValue(' CG-02 ');
    dialog['form'].controls.quantities.at(1).setValue('');
    await dialog['submit']();
    expect(service.recordShipment).toHaveBeenCalledWith({
      id: 'contract',
      body: {
        shipmentCode: 'CG-02',
        shipmentDate: formatLocalDate(new Date()),
        note: null,
        lines: [{ deliveryLotId: 'lot-1', quantity: 500 }],
        uploadIds: [],
        uploadRowVersions: {},
        confirmAboveTolerance: false,
      },
    });
    expect(recorded).toHaveBeenCalledTimes(1);
    expect(dialog.visible()).toBe(false);
  });

  it('does not send a quantity above the stock of a lot, or no quantity at all', async () => {
    const fixture = await render(RecordShipmentDialog, { context, visible: true });
    const dialog = fixture.componentInstance;
    dialog['form'].controls.shipmentCode.setValue('CG-02');
    dialog['form'].controls.quantities.at(0).setValue('500.5');
    await dialog['submit']();
    await fixture.whenStable();
    expect(document.body.textContent).toContain('Above the stock of this lot.');
    dialog['form'].controls.quantities.at(0).setValue('0');
    dialog['form'].controls.quantities.at(1).setValue('');
    await dialog['submit']();
    expect(dialog['nothingEntered']()).toBe(true);
    expect(service.recordShipment).not.toHaveBeenCalled();
  });

  it('refuses a date before the entered lots reached the cooperative', async () => {
    const fixture = await render(RecordShipmentDialog, { context, visible: true });
    const dialog = fixture.componentInstance;
    dialog['form'].controls.shipmentCode.setValue('CG-02');
    dialog['form'].controls.shipmentDate.setValue(new Date(2020, 11, 3));
    await dialog['submit']();
    await fixture.whenStable();
    expect(document.body.textContent).toContain('the last of these lots reached the cooperative');
    expect(service.recordShipment).not.toHaveBeenCalled();
    // Without the lot of 4 December the same date is fine.
    dialog['form'].controls.quantities.at(1).setValue('');
    await dialog['submit']();
    expect(service.recordShipment).toHaveBeenCalledTimes(1);
  });

  it('asks before going above the tolerance, then sends the confirmation', async () => {
    const fixture = await render(RecordShipmentDialog, { context, visible: true });
    const dialog = fixture.componentInstance;
    dialog['form'].controls.shipmentCode.setValue('CG-02');
    service.recordShipment.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'BuyerShipment.AboveTolerance', status: 409 },
      }),
    );
    await dialog['submit']();
    expect(dialog['confirmAbove']()).toBe(true);
    expect(dialog.visible()).toBe(true);
    expect(toast).not.toHaveBeenCalled();
    await dialog['submit'](true);
    expect(service.recordShipment.mock.lastCall?.[0].body.confirmAboveTolerance).toBe(true);
    expect(dialog.visible()).toBe(false);
  });

  it('returns only what the buyer still keeps', async () => {
    const fixture = await render(RecordReturnDialog, { context, shipment });
    const dialog = fixture.componentInstance;
    expect(dialog['lines']().map((line) => [line.lotCode, line.kept])).toEqual([['LG-01', 400]]);
    dialog['form'].controls.reasonGroup.setValue('Quality');
    dialog['form'].controls.quantities.at(0).setValue('401');
    await dialog['submit']();
    expect(service.recordReturn).not.toHaveBeenCalled();
    dialog['form'].controls.quantities.at(0).setValue('150');
    await dialog['submit']();
    expect(service.recordReturn).toHaveBeenCalledWith({
      id: 'contract',
      shipmentId: 'shipment',
      body: {
        returnDate: formatLocalDate(new Date()),
        reasonGroup: 'Quality',
        note: null,
        lines: [{ shipmentLineId: 'line-1', quantity: 150 }],
      },
    });
    expect(dialog.shipment()).toBeNull();
  });

  it('saves a schedule only when the deliveries add up and follow each other', async () => {
    const fixture = await render(DeliveryScheduleDialog, { context, rowVersion: 'RV', item });
    const dialog = fixture.componentInstance;
    const [first, second] = dialog['rows'].controls;
    if (!first || !second) throw new Error('Missing rows');
    first.setValue({ quantity: '400', deadline: new Date(2027, 1, 28) });
    second.setValue({ quantity: '500', deadline: new Date(2027, 0, 15) });
    await fixture.whenStable();
    expect(dialog['difference']()).toBe(100);
    expect(dialog['ordered']()).toBe(false);
    await dialog['save']();
    expect(service.setDeliverySchedule).not.toHaveBeenCalled();
    first.setValue({ quantity: '400', deadline: new Date(2027, 0, 15) });
    second.setValue({ quantity: '600', deadline: new Date(2027, 1, 28) });
    await dialog['save']();
    expect(service.setDeliverySchedule).toHaveBeenCalledWith({
      id: 'contract',
      itemId: 'item',
      body: {
        rowVersion: 'RV',
        tranches: [
          { quantity: 400, deadline: '2027-01-15' },
          { quantity: 600, deadline: '2027-02-28' },
        ],
      },
    });
  });

  it('keeps Save off and says why until the deliveries match the contract quantity', async () => {
    TestBed.inject(TranslateService).setTranslation('en', {
      'Short by {{qty}} {{unit}}': 'Short by {{qty}} {{unit}}',
      'Over by {{qty}} {{unit}}': 'Over by {{qty}} {{unit}}',
      'All {{qty}} {{unit}} are scheduled': 'All {{qty}} {{unit}} are scheduled',
    });
    const fixture = await render(DeliveryScheduleDialog, { context, rowVersion: 'RV', item });
    const [first, second] = fixture.componentInstance['rows'].controls;
    if (!first || !second) throw new Error('Missing rows');
    const save = (): HTMLButtonElement | undefined =>
      [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save');
    const status = (): string | undefined =>
      document.body.querySelector('[role="status"]')?.textContent?.trim();
    expect(save()?.disabled).toBe(true);
    expect(status()).toBe('Short by 1,000 KG');
    first.setValue({ quantity: '400', deadline: new Date(2027, 0, 15) });
    second.setValue({ quantity: '650', deadline: new Date(2027, 1, 28) });
    await fixture.whenStable();
    expect(save()?.disabled).toBe(true);
    expect(status()).toBe('Over by 50 KG');
    second.setValue({ quantity: '600', deadline: null });
    await fixture.whenStable();
    expect(save()?.disabled).toBe(true);
    expect(status()).toBe('Enter the quantity and deadline of every delivery.');
    second.setValue({ quantity: '600', deadline: new Date(2027, 0, 10) });
    await fixture.whenStable();
    expect(save()?.disabled).toBe(true);
    expect(status()).toBe('Each delivery deadline must be later than the one before it.');
    second.setValue({ quantity: '600', deadline: new Date(2027, 1, 28) });
    await fixture.whenStable();
    expect(save()?.disabled).toBe(false);
    expect(status()).toBe('All 1,000 KG are scheduled');
  });

  it('keeps a delivery shipped in full locked and sends it unchanged', async () => {
    const scheduled: OutputContractItemDto = {
      ...item,
      deliveryTranches: [
        { sequence: 1, quantity: 400, deadline: '2027-01-15', shippedQuantity: 400 },
        { sequence: 2, quantity: 600, deadline: '2027-02-28', shippedQuantity: 0 },
      ],
    };
    const fixture = await render(DeliveryScheduleDialog, {
      context,
      rowVersion: 'RV',
      item: scheduled,
    });
    const dialog = fixture.componentInstance;
    expect(dialog['locked']()).toBe(1);
    dialog['remove'](0);
    expect(dialog['rows']).toHaveLength(2);
    expect(dialog['rows'].at(0).disabled).toBe(true);
    await dialog['save']();
    expect(service.setDeliverySchedule.mock.lastCall?.[0].body.tranches).toEqual([
      { quantity: 400, deadline: '2027-01-15' },
      { quantity: 600, deadline: '2027-02-28' },
    ]);
  });

  it('views and downloads the delivery notes of a shipment', async () => {
    service.listShipments.mockResolvedValue([
      {
        ...shipment,
        documents: [
          { attachmentId: 'note', fileName: 'phieu-giao.pdf', contentType: 'application/pdf' },
          { attachmentId: 'sheet', fileName: 'bang-can.xlsx', contentType: 'application/zip' },
        ],
      },
    ]);
    const fixture = await render(ShipmentPanel, { context, rowVersion: 'RV' });
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('phieu-giao.pdf');
    expect(root.querySelectorAll('button .pi-eye')).toHaveLength(1);
    expect(root.querySelectorAll('li button .pi-download')).toHaveLength(2);
  });

  it('takes out a delivery note only while the contract is open and then shows why', async () => {
    service.listShipments.mockResolvedValue([
      {
        ...shipment,
        documents: [
          { attachmentId: 'note', fileName: 'phieu-giao.pdf', contentType: 'application/pdf' },
          {
            attachmentId: 'gone',
            fileName: 'nham.pdf',
            contentType: 'application/pdf',
            removedAt: '2026-12-24T02:00:00Z',
            removalReason: 'Phiếu của xe khác',
          },
        ],
      },
    ]);
    const fixture = await render(ShipmentPanel, { context, rowVersion: 'RV' });
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Phiếu của xe khác');
    expect(root.querySelectorAll('li button .pi-download')).toHaveLength(1);
    const trash = root.querySelectorAll('li button .pi-trash');
    expect(trash).toHaveLength(1);
    trash[0]?.closest('button')?.click();
    expect(fixture.componentInstance['removing']()).toEqual({
      attachmentId: 'note',
      fileName: 'phieu-giao.pdf',
      kind: 'BuyerShipment',
    });
    fixture.componentRef.setInput('context', { ...context, open: false, ended: true });
    await fixture.whenStable();
    expect(root.querySelectorAll('li button .pi-trash')).toHaveLength(0);
  });
});
