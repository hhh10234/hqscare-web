import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  CommitmentAdjustmentResponse as CommitmentAdjustmentDto,
  ContractAllocationResponse as ContractAllocationDto,
  OrchardCommitmentDetailResponse as OrchardCommitmentDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { AllocationPanel } from './allocation-panel';

@Component({
  selector: 'app-allocation-panel-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AllocationPanelHarness extends AllocationPanel {
  readonly testing = {
    rows: this.rows,
    commitmentCards: this.commitmentCards,
    error: this.error,
    belowDelivered: this.belowDelivered,
    allocation: this.allocation.bind(this),
    runPreview: this.runPreview.bind(this),
    apply: this.apply.bind(this),
    adjustments: this.adjustments,
    decisionNote: this.decisionNote,
    confirmAboveTarget: this.confirmAboveTarget,
    askClose: this.askClose.bind(this),
    confirmClose: this.confirmClose.bind(this),
    askDecision: this.askDecision.bind(this),
    decide: this.decide.bind(this),
    adjustmentLabel: this.adjustmentLabel.bind(this),
  };
}

const toast = vi.fn();
const contractId = '66666666-6666-4666-8666-666666666666';
const itemId = '77777777-7777-4777-8777-777777777777';
const orchardA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const orchardB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const context: ContractContext = {
  contractId,
  open: true,
  items: [],
  lookups: { units: [], fruitTypes: [], varieties: [], orchards: [] },
};

/**
 * Builds an orchard commitment for the shared item.
 * @param orchard - Member orchard UUID.
 * @returns {OrchardCommitmentDetailDto} Commitment.
 */
function commitment(orchard: string): OrchardCommitmentDetailDto {
  return {
    id: `c-${orchard}`,
    supplyRequestItemId: `sri-${orchard}`,
    contractItemId: itemId,
    memberOrchardId: orchard,
    committedQuantity: 50,
    commitmentDate: '2026-11-20',
    committedAt: '2026-11-20T01:00:00Z',
    notes: null,
    rowVersion: 'AAAAAAAAB9E=',
    acceptedTermsVersion: 1,
    needsReconfirmation: false,
  };
}

/**
 * Builds the quota of an orchard for its own supply request item.
 * @param orchard - Member orchard UUID.
 * @param patch - Fields that differ from an accepted quota of 50.
 * @returns {ContractAllocationDto} Quota.
 */
function quota(orchard: string, patch: Partial<ContractAllocationDto> = {}): ContractAllocationDto {
  return {
    id: `a-${orchard}`,
    supplyRequestItemId: `sri-${orchard}`,
    contractItemId: itemId,
    memberOrchardId: orchard,
    allocatedQuantity: 50,
    acceptedQuantity: 50,
    responseStatus: 'Accepted',
    responseDeadline: null,
    responseExpired: false,
    declineReason: null,
    deliveredQuantity: 0,
    ...patch,
  };
}

const request: SupplyRequestDetailDto = {
  id: 'request',
  outputContractId: contractId,
  requestCode: 'SR-01',
  status: 'Published',
  publishedDate: '2026-11-20',
  notes: null,
  rowVersion: 'AAAAAAAAB9E=',
  items: [],
};

const page = <T>(items: T[]) => ({ items, metadata: { hasNextPage: false } });

describe('AllocationPanel', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      commitmentSummary: vi.fn().mockResolvedValue({ items: [] }),
      listCommitments: vi
        .fn()
        .mockResolvedValue(page([commitment(orchardA), commitment(orchardB)])),
      contractAllocations: vi
        .fn()
        .mockResolvedValue([quota(orchardA, { deliveredQuantity: 40 }), quota(orchardB)]),
      listSupplyRequests: vi.fn().mockResolvedValue(page([])),
      adjustments: vi.fn().mockResolvedValue([]),
      closeRegistration: vi.fn().mockResolvedValue({}),
      decideAdjustment: vi.fn().mockResolvedValue({}),
      previewAllocation: vi.fn().mockRejectedValue(
        new HttpErrorResponse({
          status: 400,
          error: { errorCode: 'ContractAllocation.BelowDeliveredQuantity', status: 400 },
        }),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: toast } },
        provideTranslateService(),
      ],
    });
  });

  it('marks only the rows below the delivered quantity when the plan is rejected (MSG-86)', async () => {
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(2));
    const [rowA, rowB] = panel.rows();
    if (!rowA) throw new Error('missing row');
    expect(panel.allocation(rowA)?.deliveredQuantity).toBe(40);
    rowA.control.setValue('35');
    rowB?.control.setValue('0');
    await panel.runPreview();
    expect(panel.error()?.key).toBe(
      'The allocation cannot be lower than what the orchard has already supplied: the accepted quantity of inspected lots plus lots awaiting inspection.',
    );
    expect([...panel.belowDelivered()]).toEqual([rowA.key]);
    rowA.control.setValue('40');
    expect(panel.belowDelivered().size).toBe(0);
  });
  it.each(['commitments', 'plan'] as const)(
    'sends the cooperative to the supply requests while none has been published (%s)',
    async (section) => {
      service['listCommitments']?.mockResolvedValue(page([]));
      service['contractAllocations']?.mockResolvedValue([]);
      service['listSupplyRequests']?.mockResolvedValue(
        page([{ ...request, status: 'Draft', publishedDate: null }]),
      );
      const fixture = TestBed.createComponent(AllocationPanel);
      fixture.componentRef.setInput('context', context);
      fixture.componentRef.setInput('section', section);
      const opened = vi.fn();
      fixture.componentInstance.supplyRequestsOpened.subscribe(opened);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      await vi.waitFor(() =>
        expect(root.textContent).toContain('No supply request has been sent to the orchards yet.'),
      );
      expect(root.querySelector('#alloc-new-item')).toBeNull();
      expect(root.textContent).not.toContain('Preview allocation');
      expect(root.textContent).not.toContain('No orchard has committed yet.');
      [...root.querySelectorAll('button')]
        .find((b) => b.textContent?.trim() === 'Open supply requests')
        ?.click();
      expect(opened).toHaveBeenCalledOnce();
    },
  );

  it('offers a direct allocation once a published request has no commitment', async () => {
    service['listCommitments']?.mockResolvedValue(page([]));
    service['contractAllocations']?.mockResolvedValue([]);
    service['listSupplyRequests']?.mockResolvedValue(page([request]));
    const fixture = TestBed.createComponent(AllocationPanel);
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => expect(root.textContent).toContain('No orchard has committed yet.'));
    expect(root.textContent).not.toContain('No supply request has been sent');
    expect(root.querySelector('#alloc-new-item')).not.toBeNull();
  });

  it('keeps a declined orchard at its current allocation instead of its commitment', async () => {
    service['contractAllocations']?.mockResolvedValue([
      quota(orchardA),
      quota(orchardB, {
        allocatedQuantity: 0,
        acceptedQuantity: 0,
        responseStatus: 'Declined',
        declineReason: 'Hết hàng',
      }),
    ]);
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(2));
    expect(panel.rows().map((r) => r.control.value)).toEqual(['50', '0']);
  });

  it('keeps the quotas of two supply requests for the same item apart', async () => {
    const second = { ...commitment(orchardA), id: 'c-2', supplyRequestItemId: 'sri-2' };
    service['listCommitments']?.mockResolvedValue(page([commitment(orchardA), second]));
    service['contractAllocations']?.mockResolvedValue([
      quota(orchardA, { allocatedQuantity: 20 }),
      quota(orchardA, { id: 'a-2', supplyRequestItemId: 'sri-2', allocatedQuantity: 30 }),
    ]);
    service['previewAllocation']?.mockResolvedValue({ pairs: [], warnings: [] });
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(2));
    await panel.runPreview();
    expect(service['previewAllocation']).toHaveBeenCalledWith({
      id: contractId,
      body: {
        pairs: [
          { supplyRequestItemId: `sri-${orchardA}`, memberOrchardId: orchardA, quantity: 20 },
          { supplyRequestItemId: 'sri-2', memberOrchardId: orchardA, quantity: 30 },
        ],
      },
    });
  });

  it('applies exactly the previewed pairs, not the quotas the server adds to the plan', async () => {
    const row = { supplyRequestItemId: `sri-${orchardA}`, memberOrchardId: orchardA, quantity: 45 };
    const cleared = { supplyRequestItemId: 'sri-0', memberOrchardId: orchardB, quantity: 0 };
    service['listCommitments']?.mockResolvedValue(page([commitment(orchardA)]));
    service['contractAllocations']?.mockResolvedValue([quota(orchardA)]);
    service['previewAllocation']?.mockResolvedValue({
      pairs: [cleared, row],
      warnings: [],
      snapshotToken: 'token',
      rowVersion: 'AAAAAAAAB9E=',
    });
    service['applyAllocation'] = vi.fn().mockResolvedValue({ changedCount: 1 });
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(1));
    panel.rows()[0]?.control.setValue('45');
    await panel.runPreview();
    await panel.apply();
    expect(service['applyAllocation']).toHaveBeenCalledWith({
      id: contractId,
      body: expect.objectContaining({ pairs: [row], snapshotToken: 'token' }),
    });
  });

  it('asks on its own before allocating more than the contract needs (GBR-146)', async () => {
    service['listCommitments']?.mockResolvedValue(page([commitment(orchardA)]));
    service['contractAllocations']?.mockResolvedValue([quota(orchardA)]);
    service['previewAllocation']?.mockResolvedValue({
      pairs: [],
      warnings: [{ code: 'ContractAllocation.AboveTarget', contractItemId: itemId }],
      snapshotToken: 'token',
      rowVersion: 'AAAAAAAAB9E=',
    });
    service['applyAllocation'] = vi.fn().mockResolvedValue({ changedCount: 1 });
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(1));
    await panel.runPreview();
    await panel.apply();
    expect(service['applyAllocation']).not.toHaveBeenCalled();
    panel.confirmAboveTarget.set(true);
    await panel.apply();
    expect(service['applyAllocation']).toHaveBeenCalledWith({
      id: contractId,
      body: expect.objectContaining({ confirmAboveTarget: true }),
    });
  });

  it('lists a quota whose orchard has no commitment', async () => {
    service['listCommitments']?.mockResolvedValue(page([commitment(orchardA)]));
    service['contractAllocations']?.mockResolvedValue([
      quota(orchardA),
      quota(orchardB, { allocatedQuantity: 15, responseStatus: 'Pending' }),
      quota('cccccccc-cccc-4ccc-8ccc-cccccccccccc', { allocatedQuantity: 0, acceptedQuantity: 0 }),
    ]);
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(2));
    expect(panel.rows()[1]).toMatchObject({ memberOrchardId: orchardB, committed: null });
    expect(panel.rows()[1]?.control.value).toBe('15');
  });

  it('says that the answer period has ended and how to ask the orchard again', async () => {
    service['contractAllocations']?.mockResolvedValue([
      quota(orchardA, {
        acceptedQuantity: 0,
        responseStatus: 'Pending',
        responseDeadline: '2026-12-01',
        responseExpired: true,
      }),
    ]);
    const fixture = TestBed.createComponent(AllocationPanel);
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => expect(root.textContent).toContain('Answer expired'));
    expect(root.textContent).toContain('Apply the plan again to ask the orchard for 2 more days.');
    expect(root.textContent).not.toContain('Awaiting answer by');
  });

  it('groups orchard commitments under their contract item with the committed progress', async () => {
    service['commitmentSummary']?.mockResolvedValue({
      items: [
        {
          contractItemId: itemId,
          totalCommitted: 100,
          requiredQuantity: 400,
          unitId: 'unit',
          isProvisional: true,
          shortage: 300,
          surplus: 0,
        },
      ],
    });
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.componentRef.setInput('section', 'commitments');
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.commitmentCards()).toHaveLength(1));
    const [card] = panel.commitmentCards();
    expect(card?.percent).toBe(25);
    expect(card?.entries.map((c) => c.memberOrchardId)).toEqual([orchardA, orchardB]);
  });

  it('flags orchards whose commitment awaits reconfirmation in the plan and the summary', async () => {
    service['listCommitments']?.mockResolvedValue(
      page([{ ...commitment(orchardA), needsReconfirmation: true }, commitment(orchardB)]),
    );
    service['commitmentSummary']?.mockResolvedValue({
      items: [
        {
          contractItemId: itemId,
          totalCommitted: 100,
          requiredQuantity: 400,
          unitId: 'unit',
          isProvisional: false,
          shortage: 300,
          surplus: 0,
          awaitingReconfirmationQuantity: 50,
        },
      ],
    });
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(2));
    expect(panel.rows().map((r) => r.needsReconfirmation)).toEqual([true, false]);
    const [card] = panel.commitmentCards();
    expect(card?.row.awaitingReconfirmationQuantity).toBe(50);
    expect(card?.entries.map((c) => c.needsReconfirmation)).toEqual([true, false]);
  });

  it('closes registration of a supply request with its row version', async () => {
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(2));
    const request: SupplyRequestDetailDto = {
      id: '88888888-8888-4888-8888-888888888888',
      outputContractId: contractId,
      requestCode: 'SR-01',
      items: [],
      notes: null,
      publishedDate: '2026-12-01',
      registrationClosedAt: null,
      rowVersion: 'AAAAAAAAB9Q=',
      status: 'Published',
    };
    panel.askClose(request);
    await panel.confirmClose();
    expect(service['closeRegistration']).toHaveBeenCalledWith(request.id, request.rowVersion);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'Registration closed. You can now allocate this request.',
      }),
    );
  });

  it('needs a note to reject an adjustment and approves without one', async () => {
    const adjustment: CommitmentAdjustmentDto = {
      id: '99999999-9999-4999-8999-999999999999',
      outputCommitmentId: 'c1',
      memberOrchardId: orchardA,
      orchardName: 'Orchard A',
      supplyRequestItemId: 's1',
      unitCode: 'kg',
      previousQuantity: 40,
      requestedQuantity: 30,
      reason: 'Hail',
      status: 'Pending',
      createdAt: '2026-12-20T00:00:00Z',
      decidedAt: null,
      decisionNote: null,
      rowVersion: 'AAAAAAAAB9U=',
    };
    service['adjustments']?.mockResolvedValue([adjustment]);
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.adjustments()).toHaveLength(1));
    panel.askDecision(adjustment, 'Reject');
    await panel.decide();
    expect(service['decideAdjustment']).not.toHaveBeenCalled();
    panel.askDecision(adjustment, 'Approve');
    await panel.decide();
    expect(service['decideAdjustment']).toHaveBeenCalledWith(adjustment.id, {
      decision: 'Approve',
      note: null,
      rowVersion: adjustment.rowVersion,
    });
    expect(['Approved', 'Rejected', 'Cancelled'].map((s) => panel.adjustmentLabel(s))).toEqual([
      'Approved',
      'Not approved',
      'No longer needed',
    ]);
  });
});
