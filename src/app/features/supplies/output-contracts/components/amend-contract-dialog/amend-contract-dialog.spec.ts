import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  OutputContractDetailResponse as OutputContractDetailDto,
  OutputContractItemResponse as OutputContractItemDto,
} from '@api/models';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { AmendContractDialog } from './amend-contract-dialog';

@Component({
  selector: 'app-amend-contract-dialog-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AmendContractDialogHarness extends AmendContractDialog {
  readonly testing = {
    form: this.form,
    inUse: this.inUse,
    locked: this.locked.bind(this),
    removeItem: this.removeItem.bind(this),
    save: this.save.bind(this),
  };
}

const contractId = '66666666-6666-4666-8666-666666666666';
const usedId = '11111111-1111-4111-8111-111111111111';
const freeId = '22222222-2222-4222-8222-222222222222';

/**
 * Builds a contract item.
 * @param id - Item ID.
 * @param required - Required quantity.
 * @returns {OutputContractItemDto} Item.
 */
function item(id: string, required: number): OutputContractItemDto {
  return {
    id,
    fruitTypeId: 'f0000000-0000-4000-8000-00000000000f',
    varietyId: null,
    unitId: 'u0000000-0000-4000-8000-00000000000a',
    qualityCriteria: 'Grade A',
    grade: null,
    requiredQuantity: required,
    agreedUnitPrice: 50000,
    deliveryDeadline: '2099-12-31',
    quantityDeliveredToBuyer: 0,
  };
}

const contract: OutputContractDetailDto = {
  id: contractId,
  contractCode: 'HD-01',
  buyerName: 'Buyer A',
  signingDate: '2026-11-01',
  expiryDate: '2099-12-31',
  notes: null,
  status: 'Open',
  rowVersion: 'AAAAAAAAB9E=',
  items: [item(usedId, 100), item(freeId, 20)],
};
const page = <T>(items: T[]) => ({ items, metadata: { hasNextPage: false } });

describe('AmendContractDialog', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      listSupplyRequests: vi
        .fn()
        .mockResolvedValue(
          page([{ outputContractId: contractId, items: [{ contractItemId: usedId }] }]),
        ),
      listSupplementaryRequests: vi.fn().mockResolvedValue(page([])),
      amendContract: vi.fn().mockResolvedValue(contract),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
      ],
    });
  });

  /**
   * Opens the dialog for the shared contract with 80 accepted on the used item.
   * @returns {Promise<AmendContractDialogHarness['testing']>} Exposed protected members.
   */
  async function open(): Promise<AmendContractDialogHarness['testing']> {
    const fixture = TestBed.createComponent(AmendContractDialogHarness);
    fixture.componentRef.setInput('contract', contract);
    fixture.componentRef.setInput('lookups', {
      units: [],
      fruitTypes: [],
      varieties: [],
      orchards: [],
    });
    fixture.componentRef.setInput('accepted', { [usedId]: 80 });
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    const dialog = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(dialog.inUse().has(usedId)).toBe(true));
    return dialog;
  }

  it('locks the product of an item used by a supply request and keeps it on the contract', async () => {
    const dialog = await open();
    const used = dialog.form.controls.items.at(0);
    expect(dialog.locked(used)).toBe(true);
    expect(used.controls.fruitTypeId.disabled).toBe(true);
    expect(used.controls.unitId.disabled).toBe(true);
    dialog.removeItem(0);
    expect(dialog.form.controls.items.length).toBe(2);
  });

  it('does not allow a required quantity below the accepted quantity (MSG-96)', async () => {
    const dialog = await open();
    dialog.form.controls.items.at(0).controls.requiredQuantity.setValue('79');
    dialog.form.controls.reason.setValue('Buyer reduced');
    await dialog.save();
    expect(
      dialog.form.controls.items.at(0).controls.requiredQuantity.hasError('belowAccepted'),
    ).toBe(true);
    expect(service['amendContract']).not.toHaveBeenCalled();
  });

  it('sends the amendment with the removed item and the mandatory reason', async () => {
    const dialog = await open();
    dialog.removeItem(1);
    dialog.form.controls.items.at(0).controls.requiredQuantity.setValue('120');
    await dialog.save();
    expect(service['amendContract']).not.toHaveBeenCalled();
    dialog.form.controls.reason.setValue(' Buyer raised the order ');
    await dialog.save();
    const call = service['amendContract']?.mock.calls[0]?.[0];
    expect(call.id).toBe(contractId);
    expect(call.body).toEqual(
      expect.objectContaining({
        rowVersion: contract.rowVersion,
        reason: 'Buyer raised the order',
        removedItemIds: [freeId],
        appendixUploadId: null,
        uploadRowVersions: {},
      }),
    );
    expect(call.body.items).toEqual([
      expect.objectContaining({
        id: usedId,
        requiredQuantity: 120,
        unitId: contract.items?.[0]?.unitId,
      }),
    ]);
  });
});
