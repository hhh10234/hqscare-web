import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  CropSeasonSummaryResponse as CropSeasonSummaryDto,
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  HarvestRecordResponse as HarvestRecordDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { OutputSupplyService } from '../services/output-supply.service';
import { MyDeliveryLots } from './my-delivery-lots';

@Component({
  selector: 'app-my-delivery-lots-harvest-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HarvestLimitHarness extends MyDeliveryLots {
  readonly testing = {
    form: this.form,
    items: this.items,
    harvests: this.harvests,
    harvestOptions: this.harvestOptions,
    harvestUnitMismatch: this.harvestUnitMismatch,
    quantityExceedsHarvest: this.quantityExceedsHarvest,
    saveBlocked: this.saveBlocked,
    seasonOptions: this.seasonOptions,
    supplementary: this.supplementary,
    deliveryDeadline: this.deliveryDeadline,
    afterDeadline: this.afterDeadline,
    create: this.create.bind(this),
    edit: this.edit.bind(this),
    save: this.save.bind(this),
  };
}

const season: CropSeasonSummaryDto = { id: 'season-1', zoneId: 'zone-1' };

const harvest: HarvestRecordDto = {
  id: 'harvest-1',
  cropSeasonId: 'season-1',
  zoneId: 'zone-1',
  harvestDate: '2026-11-25',
  enteredQuantity: 10,
  totalHarvestedQuantityKg: 10,
  deliveredQuantityKg: 6,
  remainingQuantityKg: 4,
  measurementUnitId: 'unit',
  measurementUnitCode: 'kg',
  measurementUnitName: 'kg',
  isCorrected: false,
  rowVersion: 'token',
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

/**
 * Builds a published request with one item in the given unit.
 * @param unitCode - Unit code of the contract item.
 * @returns {SupplyRequestDetailDto} Published request.
 */
function request(unitCode: string): SupplyRequestDetailDto {
  return {
    id: 'req',
    outputContractId: 'contract',
    requestCode: 'SR-01',
    status: 'Published',
    publishedDate: '2026-11-20',
    notes: null,
    rowVersion: 'AAAAAAAAB9E=',
    items: [
      {
        id: 'item',
        contractItemId: 'ci',
        quantityNeeded: 100,
        qualityCriteria: 'Grade A',
        termsVersion: 1,
        responseDeadline: '2099-12-01',
        deliveryDeadline: '2099-12-31',
        fruitTypeId: 'f',
        fruitTypeName: 'Mango',
        varietyId: null,
        varietyName: null,
        unitId: 'u',
        unitName: unitCode,
        unitCode,
        memberPurchasePrice: 42000,
      },
    ],
  };
}

const lot: DeliveryLotDetailDto = {
  id: 'lot-1',
  lotCode: 'LOT-01',
  memberOrchardId: 'orchard',
  supplyRequestItemId: 'item',
  cropSeasonId: 'season-1',
  zoneId: 'zone-1',
  harvestRecordId: 'harvest-1',
  supplementaryRequestId: null,
  deliveryDate: '2026-11-26',
  deliveredQuantity: 3,
  deliveryInformation: 'Truck 1',
  deliveryTripReference: null,
  deliveredAt: '2026-11-26T02:00:00Z',
  status: 'Delivered',
  acceptedQuantity: null,
  rejectedQuantity: null,
  qualityResult: null,
  rejectionReason: null,
  inspectedAt: null,
  inspectedBy: null,
  cancelledAt: null,
  cancellationReason: null,
  rowVersion: 'AAAAAAAAB9E=',
};

describe('MyDeliveryLots harvest limit', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      orchardId: vi.fn().mockResolvedValue('orchard'),
      deliveryLots: vi.fn().mockResolvedValue([lot]),
      deliveryLot: vi.fn(),
      visibleRequests: vi.fn().mockResolvedValue([request('KG')]),
      cropSeasons: vi.fn().mockResolvedValue([season]),
      allocations: vi.fn().mockResolvedValue([]),
      supplementaryRequests: vi.fn().mockResolvedValue([]),
      harvests: vi.fn().mockResolvedValue([harvest]),
      createDeliveryLot: vi.fn().mockResolvedValue({ lotCode: 'LOT-02' }),
      updateDeliveryLot: vi.fn().mockResolvedValue({}),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: OutputSupplyService, useValue: service }, provideTranslateService()],
    });
  });

  /**
   * Creates the page, opens a new lot on the season harvest and fills the other fields.
   * @param quantity - Delivered quantity typed by the owner.
   * @returns {Promise<HarvestLimitHarness['testing']>} Exposed protected members.
   */
  async function draft(quantity: string): Promise<HarvestLimitHarness['testing']> {
    const fixture = TestBed.createComponent(HarvestLimitHarness);
    const page = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(page.items()).toHaveLength(1));
    page.create();
    page.form.patchValue({
      lotCode: 'LOT-02',
      supplyRequestItemId: 'item',
      cropSeasonId: 'season-1',
      deliveryInformation: 'Truck 2',
    });
    await vi.waitFor(() => expect(page.harvests()).toHaveLength(1));
    page.form.controls.harvestRecordId.setValue(harvest.id);
    page.form.controls.deliveredQuantity.setValue(quantity);
    return page;
  }

  it('labels each harvest record with what remains for delivery', async () => {
    const page = await draft('1');
    expect(page.harvestOptions()).toEqual([
      { id: harvest.id, label: '25/11/2026 · 10 kg · remaining 4 kg', disabled: false },
    ]);
  });

  it('blocks a quantity above the remaining harvest at the field without sending', async () => {
    const page = await draft('4.01');
    expect(page.quantityExceedsHarvest()).toBe(true);
    await page.save();
    expect(service['createDeliveryLot']).not.toHaveBeenCalled();
    page.form.controls.deliveredQuantity.setValue('4');
    expect(page.quantityExceedsHarvest()).toBe(false);
    await page.save();
    expect(service['createDeliveryLot']).toHaveBeenCalledWith(
      'orchard',
      expect.objectContaining({ harvestRecordId: harvest.id, deliveredQuantity: 4 }),
    );
  });

  it('keeps recording off while the quantity is above the remaining harvest', async () => {
    const page = await draft('4.01');
    expect(page.saveBlocked()).toBe(true);
    page.form.controls.deliveredQuantity.setValue('4');
    expect(page.saveBlocked()).toBe(false);
  });

  it('converts the item unit to kilograms before comparing', async () => {
    service['visibleRequests']?.mockResolvedValue([request('TA')]);
    service['harvests']?.mockResolvedValue([
      { ...harvest, remainingQuantityKg: 400, totalHarvestedQuantityKg: 1000 },
    ]);
    const page = await draft('4');
    expect(page.quantityExceedsHarvest()).toBe(false);
    page.form.controls.deliveredQuantity.setValue('4.01');
    expect(page.quantityExceedsHarvest()).toBe(true);
  });

  it('disables harvest records for an item not measured by mass and does not send', async () => {
    service['visibleRequests']?.mockResolvedValue([request('THUNG')]);
    const page = await draft('1');
    expect(page.harvestUnitMismatch()).toBe(true);
    expect(page.harvestOptions().every((o) => o.disabled)).toBe(true);
    await page.save();
    expect(service['createDeliveryLot']).not.toHaveBeenCalled();
  });

  it('shows the deadline set by the cooperative and still records a later delivery', async () => {
    const dated = request('KG');
    service['visibleRequests']?.mockResolvedValue([
      { ...dated, items: dated.items.map((i) => ({ ...i, deliveryDeadline: '2026-11-26' })) },
    ]);
    const page = await draft('1');
    page.form.controls.deliveryDate.setValue(new Date(2026, 10, 26));
    expect(page.deliveryDeadline()).toBe('2026-11-26');
    expect(page.afterDeadline()).toBe(false);
    page.form.controls.deliveryDate.setValue(new Date(2026, 10, 30));
    expect(page.afterDeadline()).toBe(true);
    expect(page.saveBlocked()).toBe(false);
    await page.save();
    expect(service['createDeliveryLot']).toHaveBeenCalledWith(
      'orchard',
      expect.objectContaining({ deliveryDate: '2026-11-30' }),
    );
  });

  it('uses the deadline of the supplementary request the lot is delivered for', async () => {
    const page = await draft('1');
    page.supplementary.set([
      {
        id: 'supp',
        contractItemId: 'ci',
        memberOrchardId: 'orchard',
        additionalQuantity: 5,
        deliveryDeadline: '2099-12-25',
        notes: null,
        requestDate: '2026-12-12',
        responseInformation: 'Accepted',
        status: 'Open',
        responseStatus: 'Accepted',
      },
    ]);
    page.form.controls.supplementaryRequestId.setValue('supp');
    expect(page.deliveryDeadline()).toBe('2099-12-25');
  });

  it('lists active crop seasons first, marks closed ones and leaves out cancelled ones', async () => {
    const named = (id: string, status: string): CropSeasonSummaryDto => ({
      id,
      zoneId: 'zone-1',
      seasonName: id,
      zoneName: 'A',
      status,
    });
    service['cropSeasons']?.mockResolvedValue([
      named('2025', 'Closed'),
      named('dropped', 'Cancelled'),
      named('2026', 'Active'),
    ]);
    const fixture = TestBed.createComponent(HarvestLimitHarness);
    const page = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(page.items()).toHaveLength(1));
    expect(page.seasonOptions().map((s) => s.label)).toEqual([
      '2026 · A',
      '2025 · A · Season closed',
    ]);
  });

  it('adds back the lot own quantity when editing it', async () => {
    const fixture = TestBed.createComponent(HarvestLimitHarness);
    const page = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(page.items()).toHaveLength(1));
    page.edit(lot);
    await vi.waitFor(() => expect(page.harvests()).toHaveLength(1));
    page.form.controls.reason.setValue('More fruit');
    page.form.controls.deliveredQuantity.setValue('7.5');
    expect(page.quantityExceedsHarvest()).toBe(true);
    await page.save();
    expect(service['updateDeliveryLot']).not.toHaveBeenCalled();
    page.form.controls.deliveredQuantity.setValue('7');
    expect(page.quantityExceedsHarvest()).toBe(false);
    await page.save();
    expect(service['updateDeliveryLot']).toHaveBeenCalledWith(
      lot.id,
      expect.objectContaining({ deliveredQuantity: 7 }),
    );
  });
});
