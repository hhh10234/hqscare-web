import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SettlementStatementResponse as SettlementStatementDto } from '@api/models';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { EMPTY_LOOKUPS } from '@app/features/supplies/output-contracts/models/contract-lookups.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { SettlementPanel } from './settlement-panel';
import { StatementDialog } from './statement-dialog';
import { StatementPaymentDialog } from './statement-payment-dialog';

const context: ContractContext = {
  contractId: 'contract',
  open: false,
  ended: true,
  items: [],
  lookups: EMPTY_LOOKUPS,
};
const draft: SettlementStatementDto = {
  id: 'draft',
  memberOrchardId: 'orchard',
  orchardName: 'Orchard A',
  kind: 'Original',
  status: 'Draft',
  statementNumber: null,
  saleAmount: 10_000_000,
  deductionAmount: 1_500_000,
  payableAmount: 8_500_000,
  outstandingBalance: 0,
  hasUnsettledReturns: false,
  issuedAt: null,
  respondedAt: null,
  disputeReason: null,
  cancelledAt: null,
  cancellationReason: null,
  paymentDate: null,
  paymentMethod: null,
  paymentReference: null,
  paymentAttachmentId: null,
  paymentAttachmentFileName: null,
  rowVersion: 'RV-DRAFT',
  lines: [
    {
      id: 'line',
      deliveryLotId: 'lot',
      lotCode: 'LG-01',
      itemName: 'Mango',
      grade: null,
      unitCode: 'KG',
      kind: 'Sale',
      quantity: 250,
      unitPrice: 40000,
      amount: 10_000_000,
    },
  ],
  deductions: [
    {
      id: 'advance-1',
      kind: 'InputAdvance',
      description: 'NPK 16-16-8',
      quantity: 10,
      unitPrice: 100000,
      amount: 1_000_000,
      inputHandoverLineId: 'handover-1',
      isExcluded: false,
    },
    {
      id: 'advance-2',
      kind: 'InputAdvance',
      description: 'Paper bags',
      quantity: 100,
      unitPrice: 2000,
      amount: 200_000,
      inputHandoverLineId: 'handover-2',
      isExcluded: true,
    },
    {
      id: 'fee',
      kind: 'ServiceFee',
      description: 'Service fee',
      quantity: 250,
      unitPrice: 2000,
      amount: 500_000,
      inputHandoverLineId: null,
      isExcluded: false,
    },
  ],
};
const confirmed: SettlementStatementDto = {
  ...draft,
  id: 'confirmed',
  status: 'Confirmed',
  statementNumber: 'HD-01-BK02',
  issuedAt: '2026-12-01T03:00:00Z',
  rowVersion: 'RV-CONFIRMED',
};

describe('Orchard settlement', () => {
  const toast = vi.fn();
  const service = {
    listStatements: vi.fn<OutputContractsService['listStatements']>(),
    prepareStatements: vi.fn<OutputContractsService['prepareStatements']>(),
    updateDeductions: vi.fn<OutputContractsService['updateDeductions']>(),
    issueStatements: vi.fn<OutputContractsService['issueStatements']>(),
    cancelStatement: vi.fn<OutputContractsService['cancelStatement']>(),
    recordPayment: vi.fn<OutputContractsService['recordPayment']>(),
    downloadAttachment: vi.fn<OutputContractsService['downloadAttachment']>(),
  };
  const mutation = { id: 'x', payableAmount: 0, statementNumber: null, status: 'Issued' } as const;

  beforeEach(() => {
    vi.resetAllMocks();
    service.listStatements.mockResolvedValue([draft, confirmed]);
    service.prepareStatements.mockResolvedValue();
    service.updateDeductions.mockResolvedValue(mutation);
    service.issueStatements.mockResolvedValue([mutation]);
    service.cancelStatement.mockResolvedValue(mutation);
    service.recordPayment.mockResolvedValue(mutation);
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

  it('explains that an open contract cannot be settled and reads nothing', async () => {
    const fixture = await render(SettlementPanel, {
      context: { ...context, open: true, ended: false },
    });
    expect(fixture.nativeElement.textContent).toContain(
      'Statements can only be prepared after the contract is completed or closed short.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Prepare statements');
    expect(service.listStatements).not.toHaveBeenCalled();
  });

  it('shows what each orchard receives and offers payment only for a confirmed statement', async () => {
    const fixture = await render(SettlementPanel, { context });
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('8,500,000 VND');
    expect(root.textContent).toContain('HD-01-BK02');
    const payments = Array.from(root.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Record payment',
    );
    expect(payments).toHaveLength(1);
  });

  it('prepares drafts and reloads the list even when nothing is left to settle', async () => {
    const fixture = await render(SettlementPanel, { context });
    service.prepareStatements.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: { errorCode: 'SettlementStatement.NothingToSettle', status: 400 },
      }),
    );
    await fixture.componentInstance['prepare']();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'There is nothing new to settle: every orchard already has a statement.',
      }),
    );
    expect(service.listStatements).toHaveBeenCalledTimes(2);
  });

  it('issues only the drafts with their row versions', async () => {
    const fixture = await render(SettlementPanel, { context });
    fixture.componentInstance['issuing'].set(true);
    await fixture.componentInstance['issueAll']();
    expect(service.issueStatements).toHaveBeenCalledWith({
      id: 'contract',
      body: { statements: [{ id: 'draft', rowVersion: 'RV-DRAFT' }] },
    });
    expect(fixture.componentInstance['issuing']()).toBe(false);
  });

  it('saves excluded advances and other deductions before a draft can be issued', async () => {
    const fixture = await render(StatementDialog, { context, statement: draft });
    const dialog = fixture.componentInstance;
    dialog['toggleAdvance']('handover-1', false);
    dialog['toggleAdvance']('handover-2', true);
    dialog['addOther'](' Transport ', '250000');
    await dialog['issue']();
    expect(service.issueStatements).not.toHaveBeenCalled();
    await dialog['saveDeductions']();
    expect(service.updateDeductions).toHaveBeenCalledWith({
      id: 'contract',
      statementId: 'draft',
      body: {
        rowVersion: 'RV-DRAFT',
        excludedInputHandoverLineIds: ['handover-1'],
        otherDeductions: [{ description: 'Transport', amount: 250000 }],
      },
    });
    await dialog['issue']();
    expect(service.issueStatements).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['', '1000'],
    ['Transport', '0'],
    ['Transport', '1000.5'],
  ])('does not save the deduction "%s" of %s VND', async (description, amount) => {
    const fixture = await render(StatementDialog, { context, statement: draft });
    fixture.componentInstance['addOther'](description, amount);
    await fixture.componentInstance['saveDeductions']();
    expect(service.updateDeductions).not.toHaveBeenCalled();
  });

  it('cancels a disputed statement only with a reason', async () => {
    const fixture = await render(StatementDialog, {
      context,
      statement: { ...confirmed, status: 'Disputed', disputeReason: 'Wrong weight' },
    });
    const dialog = fixture.componentInstance;
    expect(document.body.textContent).toContain('Wrong weight');
    await dialog['cancelStatement']();
    expect(service.cancelStatement).not.toHaveBeenCalled();
    dialog['reason'].setValue(' Correct the weight ');
    await dialog['cancelStatement']();
    expect(service.cancelStatement).toHaveBeenCalledWith({
      id: 'contract',
      statementId: 'confirmed',
      body: { rowVersion: 'RV-CONFIRMED', reason: 'Correct the weight' },
    });
  });

  it('records a payment with its reference and keeps the dialog open on a refusal', async () => {
    const fixture = await render(StatementPaymentDialog, { context, statement: confirmed });
    const dialog = fixture.componentInstance;
    await dialog['submit']();
    expect(service.recordPayment).not.toHaveBeenCalled();
    dialog['form'].controls.reference.setValue(' FT-001 ');
    service.recordPayment.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'SettlementStatement.ReturnNotSettled', status: 409 },
      }),
    );
    await dialog['submit']();
    expect(dialog.statement()).toBe(confirmed);
    expect(dialog['error']()?.key).toContain('The buyer returned goods');
    await dialog['submit']();
    expect(service.recordPayment).toHaveBeenLastCalledWith({
      id: 'contract',
      statementId: 'confirmed',
      body: {
        rowVersion: 'RV-CONFIRMED',
        paymentDate: formatLocalDate(new Date()),
        method: 'BankTransfer',
        reference: 'FT-001',
        receiptUploadId: null,
        receiptUploadRowVersion: null,
      },
    });
    expect(dialog.statement()).toBeNull();
  });

  it('saves the payment receipt under its uploaded name although the server sends plain bytes', async () => {
    service.downloadAttachment.mockResolvedValue(
      new Blob(['receipt'], { type: 'application/octet-stream' }),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:receipt');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    const paid: SettlementStatementDto = {
      ...confirmed,
      status: 'Paid',
      paymentAttachmentId: 'receipt',
      paymentAttachmentFileName: 'uy-nhiem-chi.jpg',
    };
    const fixture = await render(StatementDialog, { context, statement: paid });
    await fixture.componentInstance['downloadReceipt']();
    expect(service.downloadAttachment).toHaveBeenCalledWith({
      id: 'contract',
      attachmentId: 'receipt',
    });
    expect(saved).toEqual(['uy-nhiem-chi.jpg']);
    vi.restoreAllMocks();
  });

  it('offers to view a receipt picture but not a Word receipt', async () => {
    const paid: SettlementStatementDto = {
      ...confirmed,
      status: 'Paid',
      paymentAttachmentId: 'receipt',
      paymentAttachmentFileName: 'uy-nhiem-chi.jpg',
    };
    const picture = await render(StatementDialog, { context, statement: paid });
    expect(document.body.textContent).toContain('View payment receipt');
    picture.destroy();
    await render(StatementDialog, {
      context,
      statement: { ...paid, paymentAttachmentFileName: 'uy-nhiem-chi.docx' },
    });
    expect(document.body.textContent).toContain('Download payment receipt');
    expect(document.body.textContent).not.toContain('View payment receipt');
  });
});
