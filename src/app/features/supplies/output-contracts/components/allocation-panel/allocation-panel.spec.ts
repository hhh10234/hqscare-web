import { ChangeDetectionStrategy, Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  CommitmentAdjustmentResponse as CommitmentAdjustmentDto,
  ContractFulfillmentContributionResponse as ContractFulfillmentContributionDto,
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
    deliveredQuantity: this.deliveredQuantity.bind(this),
    runPreview: this.runPreview.bind(this),
    adjustments: this.adjustments,
    decisionNote: this.decisionNote,
    askClose: this.askClose.bind(this),
    confirmClose: this.confirmClose.bind(this),
    askDecision: this.askDecision.bind(this),
    decide: this.decide.bind(this),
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
 * Builds a fulfillment contribution of an orchard.
 * @param orchard - Member orchard UUID.
 * @param accepted - Accepted quantity.
 * @param pending - Quantity awaiting inspection.
 * @returns {ContractFulfillmentContributionDto} Contribution.
 */
function contribution(
  orchard: string,
  accepted: number,
  pending: number,
): ContractFulfillmentContributionDto {
  return {
    contractItemId: itemId,
    memberOrchardId: orchard,
    orchardName: orchard,
    unitId: 'unit',
    deliveryDeadline: '2026-12-31',
    totalAllocated: 50,
    totalCommitted: 50,
    totalDelivered: accepted + pending,
    totalAccepted: accepted,
    totalRejected: 0,
    pendingInspectionQuantity: pending,
  };
}

const page = <T>(items: T[]) => ({ items, metadata: { hasNextPage: false } });

describe('AllocationPanel', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      commitmentSummary: vi.fn().mockResolvedValue({ items: [] }),
      listCommitments: vi
        .fn()
        .mockResolvedValue(page([commitment(orchardA), commitment(orchardB)])),
      fulfillmentContributions: vi
        .fn()
        .mockResolvedValue(page([contribution(orchardA, 30, 10), contribution(orchardB, 0, 0)])),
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
    expect(panel.deliveredQuantity(itemId, orchardA)).toBe(40);
    const [rowA, rowB] = panel.rows();
    rowA?.control.setValue('35');
    rowB?.control.setValue('0');
    await panel.runPreview();
    expect(panel.error()?.key).toBe(
      'The allocation cannot be lower than what the orchard has already supplied: the accepted quantity of inspected lots plus lots awaiting inspection.',
    );
    expect([...panel.belowDelivered()]).toEqual([rowA?.key]);
    rowA?.control.setValue('40');
    expect(panel.belowDelivered().size).toBe(0);
  });
  it('keeps a declined orchard at its current allocation instead of its commitment', async () => {
    const declined: ContractFulfillmentContributionDto = {
      ...contribution(orchardB, 0, 0),
      totalAllocated: 0,
      allocationResponseStatus: 'Declined',
      allocationDeclineReason: 'Hết hàng',
    };
    service['fulfillmentContributions']?.mockResolvedValue(
      page([contribution(orchardA, 0, 0), declined]),
    );
    const fixture = TestBed.createComponent(AllocationPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.rows()).toHaveLength(2));
    expect(panel.rows().map((r) => r.control.value)).toEqual(['50', '0']);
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
  });
});
