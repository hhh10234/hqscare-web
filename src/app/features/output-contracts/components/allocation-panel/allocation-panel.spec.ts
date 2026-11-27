import { Component, ChangeDetectionStrategy } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OutputContractsService } from '@app/features/output-contracts/services/output-contracts.service';
import { AllocationPanel } from './allocation-panel';

@Component({
  selector: 'app-allocation-acceptance-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AllocationHarness extends AllocationPanel {
  readonly testing = {
    rows: this.rows,
    runPreview: this.runPreview.bind(this),
    preview: this.preview,
  };
}

describe('AllocationPanel explicit patches', () => {
  it('does not duplicate aggregate totals and retains allocation-only orchard edit rows', async () => {
    const service = {
      commitmentSummary: vi.fn().mockResolvedValue({ items: [] }),
      listCommitments: vi.fn().mockResolvedValue({ items: [], metadata: { hasNextPage: false } }),
      fulfillmentContributions: vi.fn().mockResolvedValue({
        items: [{ contractItemId: 'item', memberOrchardId: 'orchard', totalAllocated: 50 }],
        metadata: { hasNextPage: false },
      }),
      listSupplyRequests: vi.fn().mockResolvedValue({
        items: [
          {
            outputContractId: 'contract',
            items: [
              { id: 'request-item-1', contractItemId: 'item' },
              { id: 'request-item-2', contractItemId: 'item' },
            ],
          },
        ],
        metadata: { hasNextPage: false },
      }),
      previewAllocation: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: OutputContractsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(AllocationHarness);
    fixture.componentRef.setInput('context', {
      contractId: 'contract',
      open: true,
      items: [],
      lookups: { units: [], fruitTypes: [], varieties: [], orchards: [] },
    });
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.testing.rows()).toHaveLength(2));
    const view = fixture.componentInstance.testing;
    expect(view.rows().map((row) => row.control.value)).toEqual(['', '']);
    await view.runPreview();
    expect(service.previewAllocation).not.toHaveBeenCalled();
    service.previewAllocation.mockResolvedValue({ pairs: [], warnings: [] });
    view.rows()[0].control.setValue('30');
    await view.runPreview();
    expect(service.previewAllocation).toHaveBeenCalledWith({
      id: 'contract',
      body: {
        pairs: [
          { supplyRequestItemId: 'request-item-1', memberOrchardId: 'orchard', quantity: 30 },
        ],
      },
    });
  });
});
