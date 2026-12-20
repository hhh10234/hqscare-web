import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DeliveryLotDetailDto, HarvestRecordDto } from '@api/models';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import { MyDeliveryLots } from './my-delivery-lots';

@Component({
  selector: 'app-my-delivery-lots-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MyDeliveryLotsHarness extends MyDeliveryLots {
  readonly testing = {
    form: this.form,
    open: this.create.bind(this),
    save: this.save.bind(this),
    harvests: this.harvests,
    harvestOptions: this.harvestOptions,
    detail: this.detail,
    noOrchard: this.noOrchard,
    error: this.error,
    dialogError: this.dialogError,
    harvestError: this.harvestError,
    toggle: this.toggle.bind(this),
    close: this.close.bind(this),
    load: this.load.bind(this),
    loadHarvests: this.loadHarvests.bind(this),
    itemLabel: this.itemLabel.bind(this),
    notice: this.notice,
    disputing: this.disputing,
    disputeReason: this.disputeReason,
    acknowledgeReceipt: this.acknowledgeReceipt.bind(this),
    openDispute: this.openDispute.bind(this),
    disputeReceipt: this.disputeReceipt.bind(this),
  };
}

const record: HarvestRecordDto = {
  id: 'harvest-1',
  cropSeasonId: 'season-1',
  zoneId: 'zone-1',
  harvestDate: '2026-11-25',
  enteredQuantity: 10,
  totalHarvestedQuantityKg: 10,
  gradedQuantityKg: 10,
  gradeQuantities: [],
  measurementUnitId: 'unit',
  measurementUnitCode: 'kg',
  measurementUnitName: 'kg',
  isCorrected: false,
  rowVersion: 'detail-token',
  estimatedDiscardedQuantityKg: null,
  correctionReason: null,
  phiAssessment: {
    status: 'Compliant',
    harvestDate: '2026-11-25',
    earliestSafeHarvestDate: '2026-11-25',
    permitsAcceptance: true,
    permitsDelivery: true,
    reasonCodes: [],
    applications: [],
  },
};

const received: DeliveryLotDetailDto = {
  id: 'lot-1',
  lotCode: 'LOT-01',
  memberOrchardId: 'orchard',
  supplyRequestItemId: 'item',
  cropSeasonId: 'season-1',
  zoneId: 'zone-1',
  harvestRecordId: null,
  supplementaryRequestId: null,
  deliveryDate: '2026-11-20',
  deliveredQuantity: 10,
  deliveryInformation: 'Truck 1',
  deliveryTripReference: null,
  deliveredAt: '2026-11-20T02:00:00Z',
  status: 'Received',
  receivedQuantity: 9,
  acceptedQuantity: null,
  rejectedQuantity: null,
  qualityResult: null,
  grade: null,
  rejectionReason: null,
  inspectedAt: null,
  inspectedBy: null,
  cancelledAt: null,
  cancellationReason: null,
  rowVersion: 'token',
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

describe('MyDeliveryLots PHI delivery', () => {
  const service = {
    orchardId: vi.fn().mockResolvedValue('orchard'),
    deliveryLots: vi.fn().mockResolvedValue([]),
    deliveryLot: vi.fn(),
    visibleRequests: vi.fn().mockResolvedValue([]),
    cropSeasons: vi.fn().mockResolvedValue([
      { id: 'season-1', zoneId: 'zone-1' },
      { id: 'season-2', zoneId: 'zone-2' },
    ]),
    supplementaryRequests: vi.fn().mockResolvedValue([]),
    harvests: vi.fn(),
    createDeliveryLot: vi.fn().mockResolvedValue({ lotCode: 'LOT-01' }),
    respondToReceipt: vi.fn().mockResolvedValue({ id: 'lot-1' }),
  };

  beforeEach(() => {
    service.harvests.mockReset();
    service.deliveryLot.mockReset();
    service.orchardId.mockReset().mockResolvedValue('orchard');
    service.createDeliveryLot.mockReset().mockResolvedValue({ lotCode: 'LOT-01' });
    service.createDeliveryLot.mockClear();
    TestBed.configureTestingModule({
      providers: [{ provide: OutputSupplyService, useValue: service }, provideTranslateService()],
    });
  });

  it('agrees with a weighing or disputes it with a reason', async () => {
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    await page.acknowledgeReceipt(received);
    expect(service.respondToReceipt).toHaveBeenCalledWith('lot-1', {
      action: 'Acknowledge',
      rowVersion: 'token',
    });
    expect(page.notice()).toBe('You agreed with the weighing.');
    service.respondToReceipt.mockClear();
    page.openDispute(received);
    page.disputeReason.setValue('   ');
    await page.disputeReceipt();
    expect(service.respondToReceipt).not.toHaveBeenCalled();
    page.disputeReason.setValue(' Scale was wrong ');
    await page.disputeReceipt();
    expect(service.respondToReceipt).toHaveBeenCalledWith('lot-1', {
      action: 'Dispute',
      reason: 'Scale was wrong',
      rowVersion: 'token',
    });
    expect(page.disputing()).toBeNull();
  });

  it('shows harvest dates as day/month/year in the harvest selector', async () => {
    service.harvests.mockResolvedValue([]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.harvests.set([record]);
    expect(page.harvestOptions()).toEqual([
      { id: record.id, label: '25/11/2026 · 10 kg', disabled: false },
    ]);
  });

  it('requires permission from a harvest in the selected zone before submitting its identifier', async () => {
    service.harvests
      .mockResolvedValueOnce([{ ...record, phiAssessment: undefined }])
      .mockResolvedValueOnce([record]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.open();
    page.form.patchValue({
      cropSeasonId: 'season-1',
      lotCode: 'LOT-01',
      supplyRequestItemId: 'item',
      deliveryInformation: 'Carrier',
      deliveredQuantity: '10',
    });
    await fixture.whenStable();
    page.form.controls.harvestRecordId.setValue(record.id);
    await page.save();
    expect(service.createDeliveryLot).not.toHaveBeenCalled();
    page.form.controls.cropSeasonId.setValue('season-1');
    await fixture.whenStable();
    page.form.controls.harvestRecordId.setValue(record.id);
    await page.save();
    expect(service.createDeliveryLot).toHaveBeenCalledWith(
      'orchard',
      expect.objectContaining({
        harvestRecordId: record.id,
        cropSeasonId: record.cropSeasonId,
        zoneId: record.zoneId,
      }),
    );
  });

  it.each([
    'DeliveryLot.PhiViolation',
    'DeliveryLot.PhiEvidenceInsufficient',
    'Common.ConcurrencyConflict',
  ])('rechecks the selection without resending the draft on %s', async (errorCode) => {
    service.harvests
      .mockResolvedValueOnce([record])
      .mockResolvedValueOnce([{ ...record, phiAssessment: undefined }]);
    service.createDeliveryLot.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { errorCode } }),
    );
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.open();
    page.form.patchValue({
      cropSeasonId: 'season-1',
      lotCode: 'LOT-01',
      supplyRequestItemId: 'item',
      deliveryInformation: 'Carrier',
      deliveredQuantity: '10',
    });
    await fixture.whenStable();
    page.form.controls.harvestRecordId.setValue(record.id);
    await page.save();
    expect(page.dialogError()).not.toBeNull();
    expect(page.form.controls.harvestRecordId.value).toBe(record.id);
    expect(page.form.controls.deliveryInformation.value).toBe('Carrier');
    await page.save();
    expect(service.createDeliveryLot).toHaveBeenCalledTimes(1);
  });

  it('handles missing orchard, retryable harvest failures, and lot lookups', async () => {
    service.orchardId.mockRejectedValueOnce(new NoOrchardError());
    service.harvests
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValueOnce([]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    expect(page.noOrchard()).toBe(true);
    await page.save();
    await page.load();
    expect(page.noOrchard()).toBe(false);
    expect(page.itemLabel('missing')).toBe('—');
    page.open();
    await page.save();
    page.form.controls.cropSeasonId.setValue('season-1');
    await fixture.whenStable();
    expect(page.harvestError()).toBe(true);
    await page.loadHarvests(true);
    expect(page.harvestError()).toBe(false);
    page.close(true);
    page.close(false);

    service.deliveryLot.mockResolvedValueOnce({ id: 'lot-1', phiAssessment: record.phiAssessment });
    await page.toggle('lot-1');
    expect(page.detail()?.phiAssessment).toEqual(record.phiAssessment);
    await page.toggle('lot-1');
    expect(page.detail()).toBeNull();
    service.deliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    await page.toggle('lot-2');
    expect(page.error()?.key).toBe('Requested resource not found.');
  });

  it('discards an older season response after the selected zone changes', async () => {
    let completeOldRead: (records: HarvestRecordDto[]) => void = () => undefined;
    service.harvests.mockReturnValueOnce(
      new Promise<HarvestRecordDto[]>((resolve) => {
        completeOldRead = resolve;
      }),
    );
    service.harvests.mockResolvedValueOnce([]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.open();
    page.form.controls.cropSeasonId.setValue('season-1');
    page.form.controls.harvestRecordId.setValue(record.id);
    page.form.controls.cropSeasonId.setValue('season-2');
    completeOldRead([record]);
    await fixture.whenStable();
    expect(page.form.controls.harvestRecordId.value).toBeNull();
    expect(page.harvests()).toEqual([]);
  });
});
