import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import {
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  HarvestRecordResponse as HarvestRecordDto,
} from '@api/models';
import { Select } from 'primeng/select';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import { SupplyItemOption } from '../utils/supply-format.util';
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
    detailError: this.detailError,
    noOrchard: this.noOrchard,
    error: this.error,
    dialogError: this.dialogError,
    harvestError: this.harvestError,
    harvestLoading: this.harvestLoading,
    supplementary: this.supplementary,
    items: this.items,
    deliverableItems: this.deliverableItems,
    quotas: this.quotas,
    supplementaryOptions: this.supplementaryOptions,
    toggle: this.toggle.bind(this),
    close: this.close.bind(this),
    load: this.load.bind(this),
    loadHarvests: this.loadHarvests.bind(this),
    itemLabel: this.itemLabel.bind(this),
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
    allocations: vi.fn().mockResolvedValue([]),
    supplementaryRequests: vi.fn().mockResolvedValue([]),
    harvests: vi.fn(),
    createDeliveryLot: vi.fn().mockResolvedValue({ lotCode: 'LOT-01' }),
    respondToReceipt: vi.fn().mockResolvedValue({ id: 'lot-1' }),
  };

  beforeEach(() => {
    service.harvests.mockReset();
    service.deliveryLots.mockReset().mockResolvedValue([]);
    service.deliveryLot.mockReset();
    service.orchardId.mockReset().mockResolvedValue('orchard');
    service.createDeliveryLot.mockReset().mockResolvedValue({ lotCode: 'LOT-01' });
    service.createDeliveryLot.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputSupplyService, useValue: service },
        provideTranslateService(),
        provideRouter([]),
      ],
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

  it('offers only items with an accepted quota or an accepted supplementary request', async () => {
    service.allocations.mockResolvedValueOnce([
      { supplyRequestItemId: 'accepted', acceptedQuantity: 60, contractOpen: true },
      { supplyRequestItemId: 'pending', acceptedQuantity: 0, contractOpen: true },
      { supplyRequestItemId: 'ended', acceptedQuantity: 40, contractOpen: false },
    ]);
    service.supplementaryRequests.mockResolvedValueOnce([
      {
        status: 'Open',
        responseStatus: 'Accepted',
        contractItemId: 'extra-item',
        deliveryDeadline: '2099-12-25',
      },
      {
        status: 'Open',
        responseStatus: 'Pending',
        contractItemId: 'unanswered-item',
        deliveryDeadline: '2099-12-25',
      },
      {
        status: 'Open',
        responseStatus: 'Accepted',
        contractItemId: 'late-item',
        deliveryDeadline: '2026-01-01',
      },
    ]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    const item = (id: string, contractItemId = id): SupplyItemOption => ({
      id,
      contractItemId,
      requestCode: 'TB-01',
      quantityNeeded: 100,
      qualityCriteria: 'Grade A',
      responseDeadline: '2026-12-20',
      deliveryDeadline: '2026-12-31',
      product: id,
      label: id,
      unitCode: 'KG',
    });
    page.items.set([
      item('accepted'),
      item('pending'),
      item('ended'),
      item('extra', 'extra-item'),
      item('unanswered', 'unanswered-item'),
      item('late', 'late-item'),
    ]);
    expect(page.deliverableItems().map((i) => i.id)).toEqual(['accepted', 'extra']);
  });

  it('shows the quota, delivered and accepted quantities of the chosen item', async () => {
    service.allocations.mockResolvedValueOnce([
      {
        supplyRequestItemId: 'accepted',
        acceptedQuantity: 1500,
        deliveredQuantity: 610,
        inspectedAcceptedQuantity: 580,
        contractOpen: true,
      },
    ]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.items.set([
      {
        id: 'accepted',
        contractItemId: 'accepted-item',
        requestCode: 'TB-01',
        quantityNeeded: 2000,
        qualityCriteria: 'Grade A',
        responseDeadline: '2026-12-20',
        deliveryDeadline: '2026-12-31',
        product: 'Pomelo',
        label: 'TB-01 · Pomelo',
        unitCode: 'KG',
      },
    ]);
    expect(page.quotas().get('accepted')).toEqual({ quota: 1500, delivered: 610, accepted: 580 });
    page.open();
    await fixture.whenStable();
    expect(document.querySelector('#lot-item-quota')).toBeNull();
    page.form.controls.supplyRequestItemId.setValue('accepted');
    await fixture.whenStable();
    expect(document.querySelector('#lot-item-quota')?.textContent?.trim()).not.toBe('');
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

  it('keeps the selected lot detail directly below its numbered row after refresh and collapses it on a second click', async () => {
    const firstLot = {
      id: 'lot-1',
      lotCode: 'LOT-01',
      cropSeasonId: 'season-1',
      status: 'Inspected',
      deliveredAt: '2026-11-25T10:00:00Z',
      deliveryInformation: 'Truck 1',
      qualityResult: 'Initial inspection',
      phiAssessment: record.phiAssessment,
    };
    const secondLot = { ...firstLot, id: 'lot-2', lotCode: 'LOT-02' };
    service.deliveryLots.mockResolvedValueOnce([firstLot, secondLot]);
    service.deliveryLot.mockResolvedValue(firstLot);
    const fixture = TestBed.createComponent(MyDeliveryLots);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const toggle = root.querySelector<HTMLButtonElement>('app-table button[aria-label="Details"]');
    const activeRow = toggle?.closest('tr');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    toggle?.click();
    await fixture.whenStable();

    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(activeRow?.nextElementSibling?.textContent).toContain('Initial inspection');
    expect(activeRow?.nextElementSibling?.querySelector('td')?.colSpan).toBe(10);
    expect(root.querySelector('app-table [role="dialog"]')).toBeNull();

    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    service.deliveryLots.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await fixture.componentInstance['load']();
    await fixture.whenStable();
    expect(activeRow?.nextElementSibling?.textContent).toContain('Initial inspection');
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();

    const updatedLot = { ...firstLot, qualityResult: 'Updated inspection' };
    service.deliveryLots.mockResolvedValueOnce([
      updatedLot,
      { ...secondLot, deliveredAt: '2026-11-26T10:00:00Z' },
    ]);
    service.deliveryLot.mockResolvedValue(updatedLot);
    retry?.click();
    expect(service.deliveryLots).toHaveBeenCalledTimes(3);
    expect(service.deliveryLots).toHaveBeenLastCalledWith('orchard');
    expect(service.createDeliveryLot).not.toHaveBeenCalled();
    await fixture.whenStable();

    expect(activeRow?.querySelector('.app-table-ordinal')?.textContent?.trim()).toBe('2');
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(activeRow?.nextElementSibling?.textContent).toContain('Updated inspection');
    expect(service.deliveryLot).toHaveBeenCalledTimes(2);
    expect(service.deliveryLot).toHaveBeenLastCalledWith(firstLot.id);

    toggle?.click();
    await fixture.whenStable();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('app-table tbody td[colspan]')).toBeNull();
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
    expect(page.detailError()?.key).toBe('Requested resource not found.');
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

  it('clears harvest interaction and stale errors on A to B to empty and ignores late failures', async () => {
    /**
     * Rejects an obsolete harvest request after another season is selected.
     * @param reason - Controlled failure of the old request.
     */
    let rejectOld: (reason: Error) => void = () => undefined;
    service.harvests.mockReturnValueOnce(
      new Promise<HarvestRecordDto[]>((_resolve, reject) => {
        rejectOld = reject;
      }),
    );
    service.harvests.mockResolvedValueOnce([
      { ...record, id: 'harvest-2', cropSeasonId: 'season-2', zoneId: 'zone-2' },
    ]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.open();
    page.form.controls.cropSeasonId.setValue('season-1');
    page.form.controls.harvestRecordId.setValue(record.id);
    page.form.controls.harvestRecordId.markAsTouched();
    page.form.controls.harvestRecordId.markAsDirty();
    page.dialogError.set({ key: 'Requested resource not found.', fields: {}, conflict: false });
    page.form.controls.cropSeasonId.setValue('season-2');
    await fixture.whenStable();
    expect(page.form.controls.harvestRecordId.value).toBeNull();
    expect(page.form.controls.harvestRecordId.touched).toBe(false);
    expect(page.form.controls.harvestRecordId.pristine).toBe(true);
    expect(page.dialogError()).toBeNull();
    expect(page.harvests().map((item) => item.id)).toEqual(['harvest-2']);
    rejectOld(new Error('Old season unavailable'));
    await fixture.whenStable();
    expect(page.harvestError()).toBe(false);
    expect(page.harvestLoading()).toBe(false);
    page.form.controls.cropSeasonId.setValue(null);
    await fixture.whenStable();
    expect(page.harvests()).toEqual([]);
    expect(page.form.getRawValue().harvestRecordId).toBeNull();
    await page.save();
    expect(service.createDeliveryLot).not.toHaveBeenCalled();
  });

  it('resets supplementary selection when the supply item changes and leaves independent entries intact', async () => {
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.open();
    const item = {
      id: 'item-a',
      contractItemId: 'contract-a',
      requestCode: 'SR-A',
      quantityNeeded: 10,
      qualityCriteria: 'A',
      responseDeadline: '2026-12-20',
      deliveryDeadline: '2026-12-25',
      product: 'Mango',
      label: 'SR-A Mango',
    };
    page.items.set([item, { ...item, id: 'item-b', contractItemId: 'contract-b' }]);
    page.supplementary.set([
      {
        id: 'supp-a',
        contractItemId: 'contract-a',
        memberOrchardId: 'orchard',
        additionalQuantity: 5,
        deliveryDeadline: '2099-12-25',
        notes: null,
        requestDate: '2026-12-12',
        responseInformation: 'Accepted',
        status: 'Open',
        responseStatus: 'Accepted',
      },
      {
        id: 'supp-unanswered',
        contractItemId: 'contract-a',
        memberOrchardId: 'orchard',
        additionalQuantity: 5,
        deliveryDeadline: '2099-12-25',
        notes: null,
        requestDate: '2026-12-12',
        responseInformation: 'Not answered',
        status: 'Open',
        responseStatus: 'Pending',
      },
    ]);
    page.form.patchValue({
      supplyRequestItemId: 'item-a',
      supplementaryRequestId: 'supp-a',
      lotCode: 'LOT-A',
      deliveredQuantity: '15',
      deliveryInformation: 'Carrier',
    });
    expect(page.supplementaryOptions().map((option) => option.id)).toEqual(['supp-a']);
    page.supplementary.update((rows) =>
      rows.map((row) => ({ ...row, deliveryDeadline: '2026-01-01' })),
    );
    expect(page.supplementaryOptions()).toEqual([]);
    page.form.controls.supplementaryRequestId.markAsDirty();
    page.form.controls.supplementaryRequestId.markAsTouched();
    page.form.controls.supplyRequestItemId.setValue('item-b');
    expect(page.supplementaryOptions()).toEqual([]);
    expect(page.form.getRawValue().supplementaryRequestId).toBeNull();
    expect(page.form.controls.supplementaryRequestId.pristine).toBe(true);
    expect(page.form.controls.supplementaryRequestId.touched).toBe(false);
    expect(page.form.controls.deliveredQuantity.value).toBe('15');
    expect(page.form.controls.deliveryInformation.value).toBe('Carrier');
    expect(page.form.controls.lotCode.value).toBe('LOT-A');
  });

  it('does not reuse an old harvest when A to B to A or close and reopen supersedes pending reads', async () => {
    /**
     * Releases harvest records belonging to the obsolete dialog session.
     * @param records - Controlled result of the old request.
     */
    let resolveOld: (records: HarvestRecordDto[]) => void = () => undefined;
    service.harvests.mockReturnValueOnce(
      new Promise<HarvestRecordDto[]>((resolve) => {
        resolveOld = resolve;
      }),
    );
    service.harvests.mockResolvedValueOnce([]).mockResolvedValueOnce([record]);
    const fixture = TestBed.createComponent(MyDeliveryLotsHarness);
    await fixture.whenStable();
    const page = fixture.componentInstance.testing;
    page.open();
    page.form.controls.cropSeasonId.setValue('season-1');
    page.form.controls.harvestRecordId.setValue(record.id);
    page.form.controls.cropSeasonId.setValue('season-2');
    page.form.controls.cropSeasonId.setValue('season-1');
    await fixture.whenStable();
    expect(page.harvests()).toEqual([record]);
    expect(page.form.getRawValue().harvestRecordId).toBeNull();
    page.close(false);
    page.open();
    resolveOld([{ ...record, id: 'stale-harvest' }]);
    await fixture.whenStable();
    expect(page.harvests()).toEqual([]);
    expect(page.form.getRawValue().cropSeasonId).toBeNull();
    expect(page.harvestLoading()).toBe(false);
  });

  it('shows today as the delivery date of a new lot', async () => {
    const fixture = TestBed.createComponent(MyDeliveryLots);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await new Promise((resolve) => setTimeout(resolve, 5));
    [...root.querySelectorAll<HTMLButtonElement>('header button')]
      .find((button) => button.textContent?.includes('New delivery lot'))
      ?.click();
    await fixture.whenStable();
    expect(root.querySelector<HTMLInputElement>('#lot-date')?.value).toBe(
      formatDate(new Date(), 'dd/MM/yyyy', 'en-US'),
    );
  });

  it('keeps harvest validation within the chosen season and supports retry from the real dialog', async () => {
    service.harvests.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce([record]);
    const fixture = TestBed.createComponent(MyDeliveryLots);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const create = [...root.querySelectorAll('header button')].find((button) =>
      button.textContent?.includes('New delivery lot'),
    );
    if (!(create instanceof HTMLButtonElement)) throw new Error('Create delivery trigger missing');
    expect(create.querySelectorAll('.pi')).toHaveLength(1);
    expect(create.querySelector('.pi-plus')).not.toBeNull();
    create.click();
    await fixture.whenStable();
    const submit = root.querySelector<HTMLButtonElement>('form button[type="submit"]');
    expect(submit?.textContent?.trim()).toBe('Record lot');
    expect(submit?.querySelectorAll('.pi')).toHaveLength(1);
    expect(submit?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    expect(submit?.disabled).toBe(true);
    const group = root.querySelector('#lot-harvest-fields');
    expect(group?.hasAttribute('inert')).toBe(true);
    expect(group?.classList.contains('[&[inert]]:hidden')).toBe(true);
    expect(group?.classList.contains('duration-200')).toBe(true);
    expect(group?.classList.contains('motion-reduce:transition-none')).toBe(true);
    root
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(root.querySelector('#lot-harvest-error')).toBeNull();
    const pickers = fixture.debugElement
      .queryAll(By.directive(Select))
      .map((node) => node.injector.get(Select));
    const season = pickers.find((picker) => picker.inputId === 'lot-season');
    const harvest = pickers.find((picker) => picker.inputId === 'lot-harvest');
    if (!season || !harvest) throw new Error('Season or harvest select missing');
    season.onModelChange('season-1');
    await fixture.whenStable();
    expect(group?.hasAttribute('inert')).toBe(false);
    expect(root.querySelector('#lot-harvest-error')).toBeNull();
    expect(group?.textContent).toContain("Couldn't load harvest records.");
    const retry = [...(group?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Try again'),
    );
    retry?.click();
    await fixture.whenStable();
    expect(service.harvests).toHaveBeenCalledTimes(2);
    expect(harvest.options?.map((option) => option.id)).toEqual([record.id]);
    harvest.onModelTouched();
    await fixture.whenStable();
    expect(root.querySelector('#lot-harvest')?.getAttribute('aria-describedby')).toBe(
      'lot-harvest-error',
    );
    expect(root.querySelector('#lot-harvest-error')).not.toBeNull();
    harvest.show();
    await fixture.whenStable();
    season.onModelChange(null);
    await fixture.whenStable();
    expect(harvest.overlayVisible).toBe(false);
    expect(group?.hasAttribute('inert')).toBe(true);
    expect(root.querySelector('#lot-harvest-error')).toBeNull();
    expect(root.querySelector('#lot-harvest')?.getAttribute('aria-describedby')).toBeNull();
    expect(document.activeElement?.id).toBe('lot-season');
  });
});
