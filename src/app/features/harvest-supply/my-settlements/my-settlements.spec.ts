import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { OrchardSettlementStatementResponse as OrchardSettlementStatementDto } from '@api/models';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import { MySettlements } from './my-settlements';

const issued: OrchardSettlementStatementDto = {
  id: 'statement',
  kind: 'Original',
  status: 'Issued',
  statementNumber: 'HD-01-BK01',
  requestCodes: ['NC-01'],
  saleAmount: 1_000_000,
  deductionAmount: 1_200_000,
  payableAmount: 0,
  outstandingBalance: 200_000,
  issuedAt: '2026-12-20T02:00:00Z',
  respondedAt: null,
  disputeReason: null,
  paymentDate: null,
  paymentMethod: null,
  paymentReference: null,
  rowVersion: 'RV',
  lines: [],
  deductions: [],
};

describe('MySettlements', () => {
  const toast = vi.fn();
  const service = {
    orchardId: vi.fn<OutputSupplyService['orchardId']>(),
    settlementStatements: vi.fn<OutputSupplyService['settlementStatements']>(),
    respondToStatement: vi.fn<OutputSupplyService['respondToStatement']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.orchardId.mockResolvedValue('orchard');
    service.settlementStatements.mockResolvedValue([
      issued,
      {
        ...issued,
        id: 'paid',
        status: 'Paid',
        statementNumber: 'HD-00-BK01',
        paymentDate: '2026-11-30',
        paymentMethod: 'BankTransfer',
        paymentReference: 'FT-9',
      },
    ]);
    service.respondToStatement.mockResolvedValue({
      id: 'statement',
      payableAmount: 0,
      statementNumber: 'HD-01-BK01',
      status: 'Confirmed',
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputSupplyService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: toast } },
      ],
    });
  });

  /**
   * Renders the page and waits for its first load.
   * @returns {Promise<ComponentFixture<MySettlements>>} Stable fixture.
   */
  async function render(): Promise<ComponentFixture<MySettlements>> {
    const fixture = TestBed.createComponent(MySettlements);
    await fixture.whenStable();
    return fixture;
  }

  it('opens the statement waiting for an answer and hides the settled one', async () => {
    const fixture = await render();
    const articles = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('article'));
    expect(articles[0]?.textContent).toContain('Orchard still owes the cooperative');
    expect(articles[0]?.textContent).toContain('200,000 VND');
    expect(articles[0]?.textContent).toContain('Confirm');
    expect(articles[1]?.textContent).not.toContain('Total deductions');
    expect(articles[1]?.textContent).not.toContain('Dispute');
  });

  it('confirms with the row version and reloads', async () => {
    const page = (await render()).componentInstance;
    page['open']('Confirm', issued);
    await page['send']();
    expect(service.respondToStatement).toHaveBeenCalledWith('orchard', 'statement', {
      action: 'Confirm',
      reason: null,
      rowVersion: 'RV',
    });
    expect(service.settlementStatements).toHaveBeenCalledTimes(2);
    expect(page['answer']()).toBeNull();
  });

  it('needs a reason to dispute and keeps the dialog open when the statement changed', async () => {
    const page = (await render()).componentInstance;
    page['open']('Dispute', issued);
    await page['send']();
    expect(service.respondToStatement).not.toHaveBeenCalled();
    page['reason'].setValue(' Lot LG-02 is missing ');
    service.respondToStatement.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'SettlementStatement.InvalidStatus', status: 409 },
      }),
    );
    await page['send']();
    expect(service.respondToStatement).toHaveBeenCalledWith('orchard', 'statement', {
      action: 'Dispute',
      reason: 'Lot LG-02 is missing',
      rowVersion: 'RV',
    });
    expect(page['answer']()?.action).toBe('Dispute');
    expect(page['answerError']()?.key).toContain('The status of this statement has changed.');
  });

  it('tells an account without an orchard to contact the cooperative', async () => {
    service.orchardId.mockRejectedValue(new NoOrchardError());
    const fixture = await render();
    expect(fixture.nativeElement.textContent).toContain(
      'Your account is not linked to an orchard yet.',
    );
    expect(service.settlementStatements).not.toHaveBeenCalled();
  });
});
