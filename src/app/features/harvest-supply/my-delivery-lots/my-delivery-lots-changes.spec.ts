import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  CropSeasonSummaryResponse as CropSeasonSummaryDto,
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  HarvestRecordResponse as HarvestRecordDto,
} from '@api/models';
import { OutputSupplyService } from '../services/output-supply.service';
import { MyDeliveryLots } from './my-delivery-lots';

class MyDeliveryLotsHarness extends MyDeliveryLots {
  readonly testing = {
    lots: this.lots,
    form: this.form,
    cancelReason: this.cancelReason,
    confirmAbove: this.confirmAbove,
    creating: this.creating,
    create: this.create.bind(this),
    edit: this.edit.bind(this),
    save: this.save.bind(this),
    openCancel: this.openCancel.bind(this),
    cancelLot: this.cancelLot.bind(this),
  };
}

const orchardId = '10000000-0000-4000-8000-000000000001';
const season: CropSeasonSummaryDto = {
  id: '44444444-4444-4444-8444-444444444444',
  zoneId: '55555555-5555-4555-8555-555555555555',
  seasonName: 'Vụ 2026',
  zoneName: 'Khu A',
};
const lot: DeliveryLotDetailDto = {
  id: '11111111-1111-4111-8111-111111111111',
  lotCode: 'LOT-01',
  memberOrchardId: orchardId,
  supplyRequestItemId: '33333333-3333-4333-8333-333333333333',
  cropSeasonId: season.id ?? '',
  zoneId: season.zoneId ?? '',
  harvestRecordId: null,
  supplementaryRequestId: null,
  deliveryDate: '2026-11-20',
  deliveredQuantity: 10,
  deliveryInformation: 'Truck 1',
  deliveryTripReference: 'TRIP-1',
  deliveredAt: '2026-11-20T02:00:00Z',
  status: 'Delivered',
  acceptedQuantity: null,
  rejectedQuantity: null,
  qualityResult: null,
  grade: null,
  rejectionReason: null,
  inspectedAt: null,
  inspectedBy: null,
  cancelledAt: null,
  cancellationReason: null,
  rowVersion: 'AAAAAAAAB9E=',
};
const aboveAllocation = new HttpErrorResponse({
  status: 400,
  error: { errorCode: 'DeliveryLot.AllocationExceededConfirmationRequired', status: 400 },
});

/** Harvest of the season whose PHI assessment allows delivery. */
const harvest: HarvestRecordDto = {
  id: '66666666-6666-4666-8666-666666666666',
  cropSeasonId: season.id ?? '',
  zoneId: season.zoneId ?? '',
  harvestDate: '2026-11-19',
  enteredQuantity: 12,
  totalHarvestedQuantityKg: 12,
  gradedQuantityKg: 12,
  gradeQuantities: [],
  measurementUnitId: 'unit',
  measurementUnitCode: 'kg',
  measurementUnitName: 'kg',
  isCorrected: false,
  rowVersion: 'harvest-token',
  estimatedDiscardedQuantityKg: null,
  correctionReason: null,
  phiAssessment: {
    status: 'Compliant',
    harvestDate: '2026-11-19',
    earliestSafeHarvestDate: '2026-11-19',
    permitsAcceptance: true,
    permitsDelivery: true,
    reasonCodes: [],
    applications: [],
  },
};

describe('MyDeliveryLots', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      orchardId: vi.fn().mockResolvedValue(orchardId),
      deliveryLots: vi.fn().mockResolvedValue([lot]),
      visibleRequests: vi.fn().mockResolvedValue([]),
      cropSeasons: vi.fn().mockResolvedValue([season]),
      harvests: vi.fn().mockResolvedValue([harvest]),
      allocations: vi.fn().mockResolvedValue([]),
      supplementaryRequests: vi.fn().mockResolvedValue([]),
      createDeliveryLot: vi.fn().mockResolvedValue({ id: 'new', lotCode: 'LOT-02' }),
      updateDeliveryLot: vi.fn().mockResolvedValue({}),
      cancelDeliveryLot: vi.fn().mockResolvedValue({}),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: OutputSupplyService, useValue: service }, provideTranslateService()],
    });
  });

  /**
   * Creates the page and waits for its first load.
   * @returns {Promise<MyDeliveryLotsHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<MyDeliveryLotsHarness['testing']> {
    const page = TestBed.runInInjectionContext(() => new MyDeliveryLotsHarness()).testing;
    await vi.waitFor(() => expect(page.lots()).toHaveLength(1));
    return page;
  }

  /**
   * Fills the new lot form with valid values, including a harvest that allows delivery.
   * @param page - Page under test.
   * @returns {Promise<void>} Resolves once the harvest is selected.
   */
  async function fillNewLot(page: MyDeliveryLotsHarness['testing']): Promise<void> {
    page.create();
    page.form.patchValue({
      lotCode: 'LOT-02',
      supplyRequestItemId: lot.supplyRequestItemId,
      cropSeasonId: season.id ?? null,
      deliveredQuantity: '12',
      deliveryInformation: 'Truck 2',
      deliveryTripReference: ' TRIP-2 ',
    });
    await vi.waitFor(() => expect(service['harvests']).toHaveBeenCalled());
    await Promise.resolve();
    page.form.controls.harvestRecordId.setValue(harvest.id);
  }

  it('records a new lot with its trip code', async () => {
    const page = await create();
    await fillNewLot(page);
    await page.save();
    expect(service['createDeliveryLot']).toHaveBeenCalledWith(
      orchardId,
      expect.objectContaining({
        lotCode: 'LOT-02',
        deliveryTripReference: 'TRIP-2',
        harvestRecordId: harvest.id,
        confirmAboveAllocation: false,
      }),
    );
  });

  it('asks to confirm a delivery above the allocation and resends with the confirmation', async () => {
    service['createDeliveryLot']?.mockRejectedValueOnce(aboveAllocation);
    const page = await create();
    await fillNewLot(page);
    await page.save();
    expect(page.confirmAbove()).toBe(true);
    expect(page.creating()).toBe(true);
    await page.save();
    expect(service['createDeliveryLot']).toHaveBeenLastCalledWith(
      orchardId,
      expect.objectContaining({ confirmAboveAllocation: true }),
    );
    expect(page.creating()).toBe(false);
  });

  it('edits a lot awaiting inspection only with a reason', async () => {
    const page = await create();
    page.edit(lot);
    expect(page.form.controls.lotCode.disabled).toBe(true);
    page.form.controls.deliveredQuantity.setValue('9');
    await page.save();
    expect(service['updateDeliveryLot']).not.toHaveBeenCalled();
    page.form.controls.reason.setValue(' Wrong weight ');
    await page.save();
    expect(service['updateDeliveryLot']).toHaveBeenCalledWith(lot.id, {
      deliveryDate: '2026-11-20',
      deliveredQuantity: 9,
      deliveryInformation: 'Truck 1',
      deliveryTripReference: 'TRIP-1',
      reason: 'Wrong weight',
      rowVersion: lot.rowVersion,
      confirmAboveAllocation: false,
    });
  });

  it('cancels a lot only with a reason', async () => {
    const page = await create();
    page.openCancel(lot);
    await page.cancelLot();
    expect(service['cancelDeliveryLot']).not.toHaveBeenCalled();
    page.cancelReason.setValue('Recorded twice');
    await page.cancelLot();
    expect(service['cancelDeliveryLot']).toHaveBeenCalledWith(lot.id, {
      reason: 'Recorded twice',
      rowVersion: lot.rowVersion,
    });
  });
});
