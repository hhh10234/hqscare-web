import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DeliveryLotDetailDto } from '@api/models';
import { OutputContractsService } from '@app/features/output-contracts/services/output-contracts.service';
import { ContractContext } from '@app/features/output-contracts/models/contract-context.model';
import { DeliveryLotPanel } from './delivery-lot-panel';

@Component({
  selector: 'app-delivery-lot-panel-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DeliveryLotPanelHarness extends DeliveryLotPanel {
  readonly testing = {
    form: this.form,
    lots: this.lots,
    inspecting: this.inspecting,
    balanced: this.balanced,
    detail: this.detail,
    error: this.error,
    dialogError: this.dialogError,
    toggle: this.toggle.bind(this),
    closeInspection: this.closeInspection.bind(this),
    itemLabel: this.itemLabel.bind(this),
    orchardLabel: this.orchardLabel.bind(this),
    unitLabel: this.unitLabel.bind(this),
    load: this.load.bind(this),
    startInspection: this.startInspection.bind(this),
    balanceRejected: this.balanceRejected.bind(this),
    inspect: this.inspect.bind(this),
    startCorrection: this.startCorrection.bind(this),
    correcting: this.correcting,
    statusOptions: this.statusOptions,
    receiptForm: this.receiptForm,
    receiving: this.receiving,
    needsNote: this.needsNote,
    hasDowngradedPrice: this.hasDowngradedPrice,
    startReceipt: this.startReceipt.bind(this),
    receive: this.receive.bind(this),
  };
}

const lot: DeliveryLotDetailDto = {
  id: '11111111-1111-4111-8111-111111111111',
  lotCode: 'LOT-01',
  memberOrchardId: '22222222-2222-4222-8222-222222222222',
  supplyRequestItemId: '33333333-3333-4333-8333-333333333333',
  cropSeasonId: '44444444-4444-4444-8444-444444444444',
  zoneId: '55555555-5555-4555-8555-555555555555',
  harvestRecordId: null,
  supplementaryRequestId: null,
  deliveryDate: '2026-11-20',
  deliveredQuantity: 10,
  deliveryInformation: 'Truck 1',
  deliveryTripReference: null,
  cancelledAt: null,
  cancellationReason: null,
  deliveredAt: '2026-11-20T02:00:00Z',
  status: 'Received',
  receivedQuantity: 10,
  receivedAt: '2026-11-20T03:00:00Z',
  weighingNote: null,
  acceptedQuantity: null,
  rejectedQuantity: null,
  qualityResult: null,
  grade: null,
  rejectionReason: null,
  inspectedAt: null,
  inspectedBy: null,
  rowVersion: 'AAAAAAAAB9E=',
  phiAssessment: {
    status: 'Compliant',
    harvestDate: '2026-11-19',
    earliestSafeHarvestDate: '2026-11-19',
    permitsDelivery: true,
    permitsAcceptance: true,
    applications: [],
    reasonCodes: [],
  },
};

const context: ContractContext = {
  contractId: '66666666-6666-4666-8666-666666666666',
  open: true,
  items: [
    {
      id: '77777777-7777-4777-8777-777777777777',
      fruitTypeId: '88888888-8888-4888-8888-888888888888',
      varietyId: null,
      unitId: '99999999-9999-4999-8999-999999999999',
      qualityCriteria: 'Grade A',
      grade: null,
      requiredQuantity: 100,
      agreedUnitPrice: 15000,
      deliveryDeadline: '2026-12-31',
      quantityDeliveredToBuyer: 0,
    },
  ],
  lookups: { units: [], fruitTypes: [], varieties: [], orchards: [] },
};

describe('DeliveryLotPanel', () => {
  const page = {
    items: [lot],
    metadata: {
      pageNumber: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  };
  let service: {
    listDeliveryLots: ReturnType<typeof vi.fn>;
    getDeliveryLot: ReturnType<typeof vi.fn>;
    inspectDeliveryLot: ReturnType<typeof vi.fn>;
    correctInspection: ReturnType<typeof vi.fn>;
    listSupplyRequests: ReturnType<typeof vi.fn>;
    receiveDeliveryLot: ReturnType<typeof vi.fn>;
    correctReceipt: ReturnType<typeof vi.fn>;
  };

  /**
   * Builds a supply request page whose single item carries the given substandard price.
   * @param price - Substandard purchase price of the lot's item, or null.
   * @returns {object} Page of supply requests.
   */
  function supplyRequests(price: number | null): object {
    return {
      items: [
        {
          outputContractId: context.contractId,
          items: [{ id: lot.supplyRequestItemId, downgradedMemberPrice: price }],
        },
      ],
      metadata: { ...page.metadata },
    };
  }

  beforeEach(() => {
    service = {
      listDeliveryLots: vi.fn().mockResolvedValue(page),
      getDeliveryLot: vi.fn().mockResolvedValue(lot),
      inspectDeliveryLot: vi
        .fn()
        .mockResolvedValue({ id: lot.id, acceptedQuantity: 7.5, rejectedQuantity: 2.5 }),
      correctInspection: vi.fn().mockResolvedValue({ id: lot.id }),
      listSupplyRequests: vi.fn().mockResolvedValue(supplyRequests(null)),
      receiveDeliveryLot: vi.fn().mockResolvedValue({ id: lot.id }),
      correctReceipt: vi.fn().mockResolvedValue({ id: lot.id }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
      ],
    });
  });

  /**
   * Creates the panel with the shared contract context and waits for the first load.
   * @returns {Promise<DeliveryLotPanelHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<DeliveryLotPanelHarness['testing']> {
    const fixture = TestBed.createComponent(DeliveryLotPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await vi.waitFor(() => expect(service.listDeliveryLots).toHaveBeenCalled());
    await fixture.whenStable();
    return fixture.componentInstance.testing;
  }

  it('gives every status option a text label for its accessible name', async () => {
    const panel = await create();
    expect(panel.statusOptions().map((o) => o.label)).toEqual([
      'All statuses',
      'Awaiting receipt',
      'Awaiting inspection',
      'Inspected',
      'Lot cancelled',
    ]);
  });

  it('loads the lots of every contract item', async () => {
    const panel = await create();
    expect(service.listDeliveryLots).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: context.items[0]?.id, pageNumber: 1 }),
    );
    await vi.waitFor(() => expect(panel.lots().map((l) => l.lotCode)).toEqual(['LOT-01']));
  });

  it('keeps only lots awaiting receipt or inspection in the queue', async () => {
    service.listDeliveryLots.mockResolvedValue({
      ...page,
      items: [
        { ...lot, id: 'a', status: 'Delivered' },
        { ...lot, id: 'b', status: 'Received' },
        { ...lot, id: 'c', status: 'Inspected' },
        { ...lot, id: 'd', status: 'Cancelled' },
      ],
    });
    const fixture = TestBed.createComponent(DeliveryLotPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.componentRef.setInput('queue', true);
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(service.listDeliveryLots).toHaveBeenCalledWith(
        expect.objectContaining({ itemId: context.items[0]?.id, status: undefined }),
      ),
    );
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.lots().map((l) => l.id)).toEqual(['a', 'b']));
  });

  it('does not open the inspection of a lot that is not weighed yet', async () => {
    const panel = await create();
    service.getDeliveryLot.mockResolvedValueOnce({ ...lot, status: 'Delivered' });
    await panel.startInspection(lot);
    expect(panel.inspecting()).toBeNull();
  });

  it('weighs a lot and asks for a note only above a 5% difference', async () => {
    const delivered = { ...lot, status: 'Delivered' as const, receivedQuantity: null };
    service.getDeliveryLot.mockResolvedValue(delivered);
    const panel = await create();
    await panel.startReceipt(delivered);
    expect(panel.receiving()).toEqual(delivered);
    expect(panel.receiptForm.controls.receivedQuantity.value).toBe('10');
    panel.receiptForm.patchValue({ receivedQuantity: '9.5' });
    expect(panel.needsNote()).toBe(false);
    panel.receiptForm.patchValue({ receivedQuantity: '9.4' });
    expect(panel.needsNote()).toBe(true);
    await panel.receive();
    expect(service.receiveDeliveryLot).not.toHaveBeenCalled();
    panel.receiptForm.patchValue({ weighingNote: ' Wet crates ' });
    await panel.receive();
    expect(service.receiveDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: { rowVersion: lot.rowVersion, receivedQuantity: 9.4, weighingNote: 'Wet crates' },
    });
    expect(panel.receiving()).toBeNull();
  });

  it('corrects a weighing only with a reason', async () => {
    const panel = await create();
    await panel.startReceipt(lot, true);
    panel.receiptForm.patchValue({ receivedQuantity: '9.8' });
    await panel.receive();
    expect(service.correctReceipt).not.toHaveBeenCalled();
    panel.receiptForm.patchValue({ correctionReason: ' Scale fixed ' });
    await panel.receive();
    expect(service.correctReceipt).toHaveBeenCalledWith({
      id: lot.id,
      body: {
        rowVersion: lot.rowVersion,
        receivedQuantity: 9.8,
        weighingNote: null,
        reason: 'Scale fixed',
      },
    });
  });

  it('inspects the weighed quantity and requires the rejected part to be split', async () => {
    const weighed = { ...lot, receivedQuantity: 9 };
    service.getDeliveryLot.mockResolvedValue(weighed);
    service.listSupplyRequests.mockResolvedValue(supplyRequests(9000));
    const panel = await create();
    await panel.startInspection(weighed);
    expect(panel.hasDowngradedPrice()).toBe(true);
    expect(panel.form.controls.acceptedQuantity.value).toBe('9');
    panel.form.patchValue({
      acceptedQuantity: '6',
      qualityResult: 'Small',
      rejectionReason: 'Size',
    });
    panel.balanceRejected();
    expect(panel.form.controls.returnedQuantity.value).toBe('3');
    panel.form.patchValue({
      downgradedQuantity: '1',
      returnedQuantity: '1',
      destroyedQuantity: '0',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
    panel.form.patchValue({ destroyedQuantity: '1' });
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
    panel.form.patchValue({ destructionReason: ' Rotten ' });
    await panel.inspect();
    expect(service.inspectDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: expect.objectContaining({
        acceptedQuantity: 6,
        rejectedQuantity: 3,
        downgradedQuantity: 1,
        returnedQuantity: 1,
        destroyedQuantity: 1,
        destructionReason: 'Rotten',
      }),
    });
  });

  it('does not submit when accepted plus rejected differs from the delivered quantity', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    panel.form.patchValue({ acceptedQuantity: '7', rejectedQuantity: '2', qualityResult: 'Ok' });
    expect(panel.balanced()).toBe(false);
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
  });

  it('requires a rejection reason when part of the lot is rejected', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    panel.form.patchValue({ acceptedQuantity: '7.5', qualityResult: 'Bruised' });
    panel.balanceRejected();
    expect(panel.form.controls.rejectedQuantity.value).toBe('2.5');
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
  });

  it('gates even partial acceptance when evidence is missing', async () => {
    const panel = await create();
    service.getDeliveryLot.mockResolvedValue({ ...lot, phiAssessment: undefined });
    await panel.startInspection(lot);
    panel.form.patchValue({
      acceptedQuantity: '0.1',
      rejectedQuantity: '9.9',
      qualityResult: 'Held',
      rejectionReason: 'Missing evidence',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
  });

  it('records a full rejection for a held lot', async () => {
    const panel = await create();
    service.getDeliveryLot.mockResolvedValue({ ...lot, phiAssessment: undefined });
    await panel.startInspection(lot);
    panel.form.patchValue({
      acceptedQuantity: '0',
      rejectedQuantity: '10',
      qualityResult: 'Held',
      rejectionReason: 'Missing evidence',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: expect.objectContaining({ acceptedQuantity: 0, rejectedQuantity: 10 }),
    });
  });

  it('reads expanded lot details, handles a failed read, and closes the detail', async () => {
    const panel = await create();
    await panel.toggle(lot.id);
    expect(panel.detail()).toEqual(lot);
    await panel.toggle(lot.id);
    expect(panel.detail()).toBeNull();
    service.getDeliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    await panel.toggle(lot.id);
    expect(panel.error()?.key).toBe('Requested resource not found.');
  });

  it.each([
    'DeliveryLot.PhiViolation',
    'DeliveryLot.PhiEvidenceInsufficient',
    'Common.ConcurrencyConflict',
  ])(
    'reloads the latest assessment and preserves the inspection draft on %s',
    async (errorCode) => {
      const panel = await create();
      await panel.startInspection(lot);
      const latest = { ...lot, rowVersion: 'AAAAAAAAB9I=', phiAssessment: undefined };
      service.getDeliveryLot.mockResolvedValueOnce(latest);
      service.inspectDeliveryLot.mockRejectedValueOnce(
        new HttpErrorResponse({ status: 409, error: { errorCode } }),
      );
      panel.form.patchValue({ qualityResult: 'Bruised skin' });
      await panel.inspect();
      expect(panel.inspecting()).toEqual(latest);
      expect(panel.dialogError()).not.toBeNull();
      expect(panel.form.controls.qualityResult.value).toBe('Bruised skin');
      await panel.inspect();
      expect(service.inspectDeliveryLot).toHaveBeenCalledTimes(1);
    },
  );

  it('invalidates the token when the conflict refresh fails, including for full rejection', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    service.inspectDeliveryLot.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
    );
    service.getDeliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    panel.form.patchValue({ qualityResult: 'Bruised skin' });
    await panel.inspect();
    expect(panel.inspecting()?.rowVersion).toBe('');
    panel.form.patchValue({
      acceptedQuantity: '0',
      rejectedQuantity: '10',
      rejectionReason: 'Bruised skin',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).toHaveBeenCalledTimes(1);
    panel.closeInspection(true);
    expect(panel.inspecting()).not.toBeNull();
    panel.closeInspection(false);
    expect(panel.inspecting()).toBeNull();
  });

  it('ignores lots already inspected and exposes lookup and list failures', async () => {
    const panel = await create();
    expect(panel.itemLabel('unknown')).toBe('—');
    expect(panel.orchardLabel(lot.memberOrchardId)).toBe('—');
    expect(panel.unitLabel('unknown')).toBe('');
    await panel.inspect();
    service.getDeliveryLot.mockResolvedValueOnce({ ...lot, status: 'Inspected' });
    await panel.startInspection(lot);
    expect(panel.inspecting()).toBeNull();
    service.getDeliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    await panel.startInspection(lot);
    expect(panel.error()?.key).toBe('Requested resource not found.');
    service.listDeliveryLots.mockRejectedValueOnce(new Error('private details'));
    await panel.load();
    expect(panel.error()?.key).toBe('The request could not be completed. Please try again.');
  });

  it('submits the inspection with the latest row version', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    panel.form.patchValue({
      acceptedQuantity: '7.5',
      rejectedQuantity: '2.5',
      qualityResult: ' Bruised skin ',
      rejectionReason: ' Bruises ',
      returnedQuantity: '2.5',
    });
    await panel.inspect();
    expect(service.getDeliveryLot).toHaveBeenCalledWith({ id: lot.id });
    expect(service.inspectDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: {
        rowVersion: lot.rowVersion,
        acceptedQuantity: 7.5,
        rejectedQuantity: 2.5,
        qualityResult: 'Bruised skin',
        grade: null,
        rejectionReason: 'Bruises',
        downgradedQuantity: 0,
        returnedQuantity: 2.5,
        destroyedQuantity: 0,
        destructionReason: null,
      },
    });
    expect(panel.inspecting()).toBeNull();
  });

  it('prefills a correction with the current result and requires a reason', async () => {
    const inspected: DeliveryLotDetailDto = {
      ...lot,
      status: 'Inspected',
      acceptedQuantity: 8,
      rejectedQuantity: 2,
      qualityResult: 'Good',
      grade: 'A',
      rejectionReason: 'Small fruit',
    };
    service.getDeliveryLot.mockResolvedValue(inspected);
    const panel = await create();
    await panel.startCorrection(inspected);
    expect(panel.correcting()).toBe(true);
    expect(panel.form.controls.acceptedQuantity.value).toBe('8');
    expect(panel.form.controls.rejectedQuantity.value).toBe('2');
    await panel.inspect();
    expect(service.correctInspection).not.toHaveBeenCalled();
    expect(panel.form.controls.returnedQuantity.value).toBe('2');
    panel.form.patchValue({ acceptedQuantity: '9', rejectedQuantity: '1', returnedQuantity: '1' });
    panel.form.controls.correctionReason.setValue(' Weighing error ');
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
    expect(service.correctInspection).toHaveBeenCalledWith({
      id: lot.id,
      body: {
        rowVersion: lot.rowVersion,
        acceptedQuantity: 9,
        rejectedQuantity: 1,
        qualityResult: 'Good',
        grade: null,
        rejectionReason: 'Small fruit',
        downgradedQuantity: 0,
        returnedQuantity: 1,
        destroyedQuantity: 0,
        destructionReason: null,
        reason: 'Weighing error',
      },
    });
  });
});
