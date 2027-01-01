import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  OutputContractItemResponse as OutputContractItemDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { SupplyRequestPanel } from './supply-request-panel';

@Component({
  selector: 'app-supply-request-panel-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SupplyRequestPanelHarness extends SupplyRequestPanel {
  readonly testing = {
    requests: this.requests,
    form: this.form,
    changeForm: this.changeForm,
    closeForm: this.closeForm,
    dialogError: this.dialogError,
    create: this.create.bind(this),
    save: this.save.bind(this),
    openChange: this.openChange.bind(this),
    saveChange: this.saveChange.bind(this),
    bumpsTerms: this.bumpsTerms.bind(this),
    openClose: this.openClose.bind(this),
    close: this.close.bind(this),
    deleting: this.deleting,
    openDelete: this.openDelete.bind(this),
    deleteDraft: this.deleteDraft.bind(this),
  };
}

const contractId = '66666666-6666-4666-8666-666666666666';
const contractItem: OutputContractItemDto = {
  id: '11111111-1111-4111-8111-111111111111',
  fruitTypeId: 'f0000000-0000-4000-8000-00000000000f',
  varietyId: null,
  unitId: 'u0000000-0000-4000-8000-00000000000a',
  qualityCriteria: 'Grade A',
  requiredQuantity: 100,
  agreedUnitPrice: 50000,
  deliveryDeadline: '2099-12-31',
  quantityDeliveredToBuyer: 0,
  tolerancePercent: 0,
  deliveryTranches: [],
};
const published: SupplyRequestDetailDto = {
  id: '20000000-0000-4000-8000-000000000002',
  outputContractId: contractId,
  requestCode: 'SR-01',
  status: 'Published',
  publishedDate: '2026-11-20',
  notes: null,
  rowVersion: 'AAAAAAAAB9E=',
  items: [
    {
      id: '40000000-0000-4000-8000-000000000004',
      contractItemId: contractItem.id,
      quantityNeeded: 100,
      qualityCriteria: 'Grade A',
      termsVersion: 1,
      responseDeadline: '2099-12-01',
      deliveryDeadline: '2099-12-31',
      fruitTypeId: contractItem.fruitTypeId,
      fruitTypeName: 'Mango',
      varietyId: null,
      varietyName: null,
      unitId: contractItem.unitId,
      unitName: 'Kilogram',
      unitCode: 'KG',
      memberPurchasePrice: 42000,
    },
  ],
};
const context: ContractContext = {
  contractId,
  open: true,
  items: [contractItem],
  lookups: { units: [], fruitTypes: [], varieties: [], orchards: [] },
};

describe('SupplyRequestPanel', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      listSupplyRequests: vi.fn().mockResolvedValue({
        items: [published],
        metadata: { hasNextPage: false },
      }),
      createSupplyRequest: vi.fn().mockResolvedValue({}),
      changeSupplyRequest: vi.fn().mockResolvedValue({}),
      closeSupplyRequest: vi.fn().mockResolvedValue({}),
      deleteSupplyRequest: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
      ],
    });
  });

  /**
   * Creates the panel for the test contract and waits for its first load.
   * @returns {Promise<SupplyRequestPanelHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<SupplyRequestPanelHarness['testing']> {
    const fixture = TestBed.createComponent(SupplyRequestPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.requests()).toHaveLength(1));
    return panel;
  }

  /**
   * Copies the published request with other deadlines on its item.
   * @param responseDeadline - Last day to answer.
   * @param deliveryDeadline - Last day to deliver.
   * @returns {SupplyRequestDetailDto} Published request.
   */
  function withDeadlines(
    responseDeadline: string,
    deliveryDeadline: string,
  ): SupplyRequestDetailDto {
    return {
      ...published,
      items: published.items.map((item) => ({ ...item, responseDeadline, deliveryDeadline })),
    };
  }

  it('requires the member purchase price on a new draft and sends it', async () => {
    const panel = await create();
    panel.create();
    panel.form.controls.requestCode.setValue('SR-02');
    const row = panel.form.controls.items.at(0);
    row.controls.responseDeadline.setValue(new Date(2099, 10, 30));
    await panel.save();
    expect(service['createSupplyRequest']).not.toHaveBeenCalled();
    expect(row.controls.memberPurchasePrice.hasError('required')).toBe(true);
    row.controls.memberPurchasePrice.setValue('42000.5');
    await panel.save();
    const body = service['createSupplyRequest']?.mock.calls[0]?.[0].body;
    expect(body.items[0].memberPurchasePrice).toBe(42000.5);
  });

  it('blocks a delivery deadline after the one of the contract item and a price of zero', async () => {
    const panel = await create();
    panel.create();
    panel.form.controls.requestCode.setValue('SR-02');
    const row = panel.form.controls.items.at(0);
    row.controls.responseDeadline.setValue(new Date(2099, 10, 30));
    row.controls.memberPurchasePrice.setValue('0');
    row.controls.deliveryDeadline.setValue(new Date(2100, 0, 1));
    expect(row.controls.memberPurchasePrice.invalid).toBe(true);
    row.controls.memberPurchasePrice.setValue('42000');
    expect(row.hasError('deliveryAfterContract')).toBe(true);
    await panel.save();
    expect(service['createSupplyRequest']).not.toHaveBeenCalled();
    row.controls.deliveryDeadline.setValue(new Date(2099, 11, 31));
    await panel.save();
    expect(service['createSupplyRequest']).toHaveBeenCalledTimes(1);
  });

  it('sends only the changed values of a published request with the reason', async () => {
    const panel = await create();
    panel.openChange(published);
    panel.changeForm.controls.items.at(0).controls.quantityNeeded.setValue('120');
    panel.changeForm.controls.reason.setValue(' Buyer raised the order ');
    await panel.saveChange();
    expect(service['changeSupplyRequest']).toHaveBeenCalledWith({
      id: published.id,
      body: {
        rowVersion: published.rowVersion,
        reason: 'Buyer raised the order',
        items: [
          {
            id: published.items[0]?.id,
            quantityNeeded: 120,
            memberPurchasePrice: null,
            downgradedMemberPrice: null,
            serviceFeePerUnit: null,
            qualityCriteria: null,
            responseDeadline: null,
            deliveryDeadline: null,
          },
        ],
      },
    });
  });

  it('keeps the substandard purchase price below the member purchase price', async () => {
    const panel = await create();
    panel.openChange(published);
    const row = panel.changeForm.controls.items.at(0);
    const member = published.items[0]?.memberPurchasePrice ?? 0;
    row.controls.downgradedMemberPrice.setValue(String(member));
    expect(row.hasError('downgradedNotBelow')).toBe(true);
    row.controls.downgradedMemberPrice.setValue(String(member - 1000));
    expect(row.hasError('downgradedNotBelow')).toBe(false);
    panel.changeForm.controls.reason.setValue('Add substandard price');
    await panel.saveChange();
    expect(service['changeSupplyRequest']).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          items: [expect.objectContaining({ downgradedMemberPrice: member - 1000 })],
        }),
      }),
    );
  });

  it('only accepts a response deadline between the current one and the delivery deadline', async () => {
    const panel = await create();
    panel.openChange(published);
    const row = panel.changeForm.controls.items.at(0);
    const deadline = row.controls.responseDeadline;
    panel.changeForm.controls.reason.setValue('Extend');

    deadline.setValue(new Date(2100, 0, 1));
    expect(row.hasError('responseAfterDelivery')).toBe(true);
    await panel.saveChange();
    deadline.setValue(new Date(2099, 10, 30));
    expect(deadline.hasError('deadlineOutOfRange')).toBe(true);
    await panel.saveChange();
    expect(service['changeSupplyRequest']).not.toHaveBeenCalled();

    deadline.setValue(new Date(2099, 11, 31));
    expect(deadline.valid).toBe(true);
    await panel.saveChange();
    expect(service['changeSupplyRequest']).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          items: [expect.objectContaining({ responseDeadline: '2099-12-31' })],
        }),
      }),
    );
  });

  it('moves the delivery deadline either way between the response deadline and the contract deadline', async () => {
    const panel = await create();
    panel.openChange(withDeadlines('2099-12-01', '2099-12-20'));
    const row = panel.changeForm.controls.items.at(0);
    const delivery = row.controls.deliveryDeadline;
    panel.changeForm.controls.reason.setValue('Agreed on another day');

    delivery.setValue(new Date(2100, 0, 1));
    expect(delivery.hasError('deadlineOutOfRange')).toBe(true);
    delivery.setValue(new Date(2099, 10, 30));
    expect(row.hasError('responseAfterDelivery')).toBe(true);
    await panel.saveChange();
    expect(service['changeSupplyRequest']).not.toHaveBeenCalled();

    for (const [day, sent] of [
      [new Date(2099, 11, 10), '2099-12-10'],
      [new Date(2099, 11, 31), '2099-12-31'],
    ] as const) {
      panel.openChange(withDeadlines('2099-12-01', '2099-12-20'));
      panel.changeForm.controls.reason.setValue('Agreed on another day');
      panel.changeForm.controls.items.at(0).controls.deliveryDeadline.setValue(day);
      expect(panel.bumpsTerms(0)).toBe(false);
      await panel.saveChange();
      expect(service['changeSupplyRequest']).toHaveBeenLastCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            items: [expect.objectContaining({ deliveryDeadline: sent, responseDeadline: null })],
          }),
        }),
      );
    }
  });

  it('keeps deadlines that already passed, so another value can still change', async () => {
    const panel = await create();
    panel.openChange(withDeadlines('2020-01-05', '2020-01-10'));
    const row = panel.changeForm.controls.items.at(0);
    panel.changeForm.controls.reason.setValue('Agreed on another day');
    expect(row.valid).toBe(true);
    row.controls.deliveryDeadline.setValue(new Date(2020, 0, 11));
    expect(row.controls.deliveryDeadline.hasError('deadlineOutOfRange')).toBe(true);
    row.controls.deliveryDeadline.setValue(new Date(2099, 11, 15));
    await panel.saveChange();
    expect(service['changeSupplyRequest']).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          items: [
            expect.objectContaining({ deliveryDeadline: '2099-12-15', responseDeadline: null }),
          ],
        }),
      }),
    );
  });

  it('does not send a change without edits or without a reason', async () => {
    const panel = await create();
    panel.openChange(published);
    panel.changeForm.controls.reason.setValue('Nothing');
    await panel.saveChange();
    expect(panel.dialogError()?.key).toBe(
      'Nothing was changed. Edit at least one value before saving.',
    );
    panel.changeForm.controls.items.at(0).controls.memberPurchasePrice.setValue('43000');
    panel.changeForm.controls.reason.setValue('   ');
    await panel.saveChange();
    expect(service['changeSupplyRequest']).not.toHaveBeenCalled();
  });

  it('deletes a draft only after the confirmation and keeps it when the server refuses', async () => {
    const panel = await create();
    const draft: SupplyRequestDetailDto = { ...published, status: 'Draft', publishedDate: null };
    await panel.deleteDraft();
    expect(service['deleteSupplyRequest']).not.toHaveBeenCalled();
    panel.openDelete(draft);
    service['deleteSupplyRequest']?.mockRejectedValueOnce(new Error('refused'));
    await panel.deleteDraft();
    expect(panel.deleting()).toBe(draft);
    await panel.deleteDraft();
    expect(service['deleteSupplyRequest']).toHaveBeenLastCalledWith(draft.id, draft.rowVersion);
    expect(panel.deleting()).toBeNull();
  });

  it('closes a published request with a mandatory reason', async () => {
    const panel = await create();
    panel.openClose(published);
    await panel.close();
    expect(service['closeSupplyRequest']).not.toHaveBeenCalled();
    panel.closeForm.controls.reason.setValue('Buyer cancelled this batch');
    await panel.close();
    expect(service['closeSupplyRequest']).toHaveBeenCalledWith({
      id: published.id,
      body: { rowVersion: published.rowVersion, reason: 'Buyer cancelled this batch' },
    });
  });

  it('warns that committed orchards must reconfirm only when criteria change or the price drops', async () => {
    const panel = await create();
    panel.openChange(published);
    const row = panel.changeForm.controls.items.at(0);
    expect(panel.bumpsTerms(0)).toBe(false);
    row.controls.quantityNeeded.setValue('80');
    row.controls.memberPurchasePrice.setValue('45000');
    expect(panel.bumpsTerms(0)).toBe(false);
    row.controls.memberPurchasePrice.setValue('41000');
    expect(panel.bumpsTerms(0)).toBe(true);
    row.controls.memberPurchasePrice.setValue('42000');
    row.controls.qualityCriteria.setValue('Grade A, brix >= 12');
    expect(panel.bumpsTerms(0)).toBe(true);
    row.controls.qualityCriteria.setValue('  Grade A  ');
    expect(panel.bumpsTerms(0)).toBe(false);
  });
});
