import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ContractFulfillmentContributionResponse as ContractFulfillmentContributionDto } from '@api/models';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { ContributionPanel } from './contribution-panel';

const row: ContractFulfillmentContributionDto = {
  contractItemId: 'item-1',
  memberOrchardId: 'orchard-1',
  orchardName: 'Vườn Mai Vàng',
  unitId: 'unit-1',
  totalCommitted: 901,
  totalAllocated: 802,
  totalDelivered: 703,
  totalReceived: 684,
  totalShrinkage: 19,
  pendingInspectionQuantity: 55,
  totalRejected: 46,
  totalAccepted: 637,
  totalShipped: 528,
  totalReturned: 27,
  deliveryDeadline: '2027-01-20',
};

describe('ContributionPanel', () => {
  it('keeps every figure while using few enough columns for a laptop screen', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        {
          provide: OutputContractsService,
          useValue: {
            fulfillmentContributions: vi.fn().mockResolvedValue({
              items: [row],
              metadata: { hasNextPage: false },
            }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ContributionPanel);
    fixture.componentRef.setInput('context', {
      contractId: 'contract-1',
      open: true,
      items: [],
      lookups: { fruitTypes: [], varieties: [], units: [], orchards: [] },
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).toContain('Vườn Mai Vàng');
    });
    const cells: string = fixture.nativeElement.querySelector('tbody').textContent;
    for (const figure of ['901', '802', '703', '684', '19', '55', '46', '637', '528', '27']) {
      expect(cells).toContain(figure);
    }
    expect(cells).toContain('20/01/2027');
    expect(fixture.nativeElement.querySelectorAll('thead th').length).toBeLessThanOrEqual(10);
  });
});
