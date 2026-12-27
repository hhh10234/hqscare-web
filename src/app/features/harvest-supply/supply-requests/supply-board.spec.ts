import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import {
  OrchardAllocationResponse as OrchardAllocationDto,
  OutputCommitmentDetailResponse as OutputCommitmentDetailDto,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import { SupplyBoard } from './supply-board';

class SupplyBoardHarness extends SupplyBoard {
  readonly testing = {
    confirmYield: this.confirmYield,
    requests: this.requests,
    activeCommitments: this.activeCommitments,
    commitments: this.commitments,
    shownRequests: this.shownRequests,
    noOrchard: this.noOrchard,
    form: this.form,
    action: this.action,
    load: this.load.bind(this),
    option: this.option.bind(this),
    open: this.open.bind(this),
    save: this.save.bind(this),
    pendingAllocations: this.pendingAllocations,
    pendingSupplementary: this.pendingSupplementary,
    acceptedAllocations: this.acceptedAllocations,
    answerReason: this.answerReason,
    answer: this.answer,
    answerError: this.answerError,
    openAnswer: this.openAnswer.bind(this),
    sendAnswer: this.sendAnswer.bind(this),
  };
}

const orchardId = '10000000-0000-4000-8000-000000000001';
const request: SupplyRequestDetailDto = {
  id: '20000000-0000-4000-8000-000000000002',
  outputContractId: '30000000-0000-4000-8000-000000000003',
  requestCode: 'SR-01',
  status: 'Published',
  publishedDate: '2026-11-20',
  notes: null,
  rowVersion: 'AAAAAAAAB9E=',
  items: [
    {
      id: '40000000-0000-4000-8000-000000000004',
      contractItemId: '50000000-0000-4000-8000-000000000005',
      quantityNeeded: 100,
      qualityCriteria: 'Grade A',
      termsVersion: 1,
      responseDeadline: '2099-12-01',
      deliveryDeadline: '2099-12-31',
      fruitTypeId: 'f0000000-0000-4000-8000-00000000000f',
      fruitTypeName: 'Mango',
      varietyId: null,
      varietyName: null,
      unitId: 'u0000000-0000-4000-8000-00000000000a',
      unitName: 'kg',
      unitCode: 'KG',
      grade: null,
      memberPurchasePrice: 42000,
    },
  ],
};
const commitment: OutputCommitmentDetailDto = {
  id: '60000000-0000-4000-8000-000000000006',
  memberOrchardId: orchardId,
  supplyRequestItemId: '40000000-0000-4000-8000-000000000004',
  committedQuantity: 40,
  commitmentDate: '2026-11-21',
  committedAt: '2026-11-21T01:00:00Z',
  notes: null,
  deletedAt: null,
  rowVersion: 'AAAAAAAAB9I=',
  acceptedTermsVersion: 1,
  currentTermsVersion: 1,
  needsReconfirmation: false,
  acceptedQualityCriteria: 'Grade A',
  acceptedMemberPurchasePrice: 42000,
  acceptedServiceFeePerUnit: 0,
};

const toast = vi.fn();

describe('SupplyBoard', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    service = {
      orchardId: vi.fn().mockResolvedValue(orchardId),
      visibleRequests: vi.fn().mockResolvedValue([request]),
      commitments: vi.fn().mockResolvedValue([]),
      submitCommitments: vi.fn().mockResolvedValue({ items: [] }),
      reviseCommitment: vi.fn().mockResolvedValue({}),
      withdrawCommitment: vi.fn().mockResolvedValue({}),
      reconfirmCommitment: vi.fn().mockResolvedValue({}),
      allocations: vi.fn().mockResolvedValue([]),
      supplementaryRequests: vi.fn().mockResolvedValue([]),
      respondToAllocation: vi.fn().mockResolvedValue({}),
      respondToSupplementary: vi.fn().mockResolvedValue({}),
      requestAdjustment: vi.fn().mockResolvedValue({}),
    };
    toast.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OutputSupplyService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: toast } },
      ],
    });
  });

  /**
   * Creates the board and waits for its first load.
   * @returns {Promise<SupplyBoardHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<SupplyBoardHarness['testing']> {
    const board = TestBed.runInInjectionContext(() => new SupplyBoardHarness()).testing;
    await vi.waitFor(() => expect(board.requests()).toHaveLength(1));
    return board;
  }

  it('restores the board from a failed read without replaying a commitment', async () => {
    service['visibleRequests']?.mockRejectedValueOnce(new Error('Offline'));
    const fixture = TestBed.createComponent(SupplyBoard);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).not.toContain('No published supply requests right now.');
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    retry?.click();
    await fixture.whenStable();
    expect(service['visibleRequests']).toHaveBeenCalledTimes(2);
    expect(service['commitments']).toHaveBeenLastCalledWith(orchardId);
    expect(service['submitCommitments']).not.toHaveBeenCalled();
    expect(root.textContent).toContain(request.requestCode);
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
  });

  it('submits a new commitment for the owner orchard', async () => {
    const board = await create();
    const option = board.option(request, 0);
    expect(option).not.toBeNull();
    if (!option) return;
    board.open({ kind: 'submit', item: option });
    board.form.controls.quantity.setValue('55.5');
    board.form.controls.notes.setValue(' Early harvest ');
    await board.save();
    expect(service['submitCommitments']).toHaveBeenCalledWith(
      orchardId,
      [{ supplyRequestItemId: option.id, quantity: 55.5, notes: 'Early harvest', termsVersion: 1 }],
      false,
    );
  });

  it('asks before committing above the expected yield, then sends the confirmation', async () => {
    const board = await create();
    const option = board.option(request, 0);
    if (!option) throw new Error('missing option');
    service['submitCommitments']?.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'OutputCommitment.AboveExpectedYield', status: 409 },
      }),
    );
    board.open({ kind: 'submit', item: option });
    await board.save();
    expect(board.confirmYield()).toBe(true);
    expect(board.action()?.kind).toBe('submit');
    expect(toast).not.toHaveBeenCalled();
    await board.save(true);
    expect(service['submitCommitments']).toHaveBeenLastCalledWith(
      orchardId,
      expect.any(Array),
      true,
    );
    expect(board.confirmYield()).toBe(false);
    expect(board.action()).toBeNull();
  });

  it('shows the price and service fee of an allocation before the owner answers it', async () => {
    service['allocations']?.mockResolvedValue([
      {
        id: 'allocation',
        supplyRequestItemId: request.items[0]?.id,
        requestCode: request.requestCode,
        fruitTypeName: 'Mango',
        varietyName: null,
        grade: null,
        unitCode: 'KG',
        allocatedQuantity: 40,
        acceptedQuantity: 0,
        memberPurchasePrice: 42000,
        serviceFeePerUnit: 1500,
        responseStatus: 'Pending',
        responseDeadline: '2026-12-24',
        deliveryDeadline: '2026-12-30',
        pendingAdjustmentQuantity: null,
      },
    ]);
    const fixture = TestBed.createComponent(SupplyBoard);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const card = root.querySelector('[aria-labelledby="supply-pending-heading"]');
    expect(card?.textContent).toContain('Member purchase price');
    expect(card?.textContent).toContain('42,000 VND/KG');
    expect(card?.textContent).toContain('1,500 VND/KG');
  });

  it('names the product and grade of an item for the owner', async () => {
    const board = await create();
    const graded: SupplyRequestDetailDto = {
      ...request,
      items: request.items.map((i) => ({ ...i, varietyName: 'Cat Hoa Loc', grade: 'A' })),
    };
    const option = board.option(graded, 0);
    expect(option?.product).toBe('Mango · Cat Hoa Loc · kg');
    expect(option?.grade).toBe('A');
  });

  it('does not submit an invalid quantity', async () => {
    const board = await create();
    const option = board.option(request, 0);
    if (!option) throw new Error('missing option');
    board.open({ kind: 'submit', item: option });
    board.form.controls.quantity.setValue('1.23456');
    await board.save();
    expect(service['submitCommitments']).not.toHaveBeenCalled();
  });

  it('withdraws an active commitment with its row version', async () => {
    service['commitments']?.mockResolvedValue([commitment]);
    const board = await create();
    await vi.waitFor(() => expect(board.activeCommitments().size).toBe(1));
    const option = board.option(request, 0);
    if (!option) throw new Error('missing option');
    board.open({ kind: 'withdraw', item: option, commitment });
    board.form.controls.reason.setValue(' Weather ');
    await board.save();
    expect(service['withdrawCommitment']).toHaveBeenCalledWith(
      orchardId,
      commitment.id,
      'Weather',
      commitment.rowVersion,
    );
  });

  it('shows the unlinked state when the account has no orchard', async () => {
    service['orchardId']?.mockRejectedValue(new NoOrchardError());
    const board = TestBed.runInInjectionContext(() => new SupplyBoardHarness()).testing;
    await vi.waitFor(() => expect(board.noOrchard()).toBe(true));
    expect(service['visibleRequests']).not.toHaveBeenCalled();
  });

  it('keeps a closed request only when the orchard has committed to it', async () => {
    const closed: SupplyRequestDetailDto = {
      ...request,
      id: '30000000-0000-4000-8000-000000000099',
      requestCode: 'SR-CLOSED',
      status: 'Closed',
      items: request.items.map((i) => ({ ...i, id: '40000000-0000-4000-8000-000000000099' })),
    };
    service['visibleRequests']?.mockResolvedValue([request, closed]);
    const board = TestBed.runInInjectionContext(() => new SupplyBoardHarness()).testing;
    await vi.waitFor(() => expect(board.requests()).toHaveLength(2));
    expect(board.shownRequests().map((r) => r.requestCode)).toEqual([request.requestCode]);
    board.commitments.set([{ ...commitment, supplyRequestItemId: closed.items[0]?.id ?? '' }]);
    expect(board.shownRequests().map((r) => r.requestCode)).toEqual([
      request.requestCode,
      'SR-CLOSED',
    ]);
  });

  it('says the registration was closed when the response deadline has not passed', async () => {
    service['visibleRequests']?.mockResolvedValue([
      { ...request, registrationClosedAt: '2026-11-25T02:00:00Z' },
    ]);
    const fixture = TestBed.createComponent(SupplyBoard);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).toContain('SR-01');
    });
    const row: string = fixture.nativeElement.querySelector('article li').textContent;
    expect(row).toContain('Registration closed');
    expect(row).not.toContain('Response closed');
  });

  it('passes the member purchase price and unit to the commit dialog', async () => {
    const board = await create();
    const option = board.option(request, 0);
    expect(option?.memberPurchasePrice).toBe(42000);
    expect(option?.unitCode).toBe('KG');
  });

  describe('terms reconfirmation (UC-090)', () => {
    const changed: SupplyRequestDetailDto = {
      ...request,
      items: request.items.map((i) => ({
        ...i,
        termsVersion: 2,
        qualityCriteria: 'Grade A, brix >= 12',
      })),
    };
    const awaiting: OutputCommitmentDetailDto = {
      ...commitment,
      currentTermsVersion: 2,
      needsReconfirmation: true,
    };

    it('shows the changed-terms tag with confirm, revise and withdraw actions', async () => {
      service['visibleRequests']?.mockResolvedValue([changed]);
      service['commitments']?.mockResolvedValue([awaiting]);
      const fixture = TestBed.createComponent(SupplyBoard);
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(fixture.nativeElement.textContent).toContain('Terms changed');
      });
      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('Confirm new terms');
      expect(text).toContain('Revise');
      expect(text).toContain('Withdraw');
    });

    it('compares every new term: quantity, criteria, prices, fee and both deadlines', async () => {
      service['visibleRequests']?.mockResolvedValue([
        {
          ...changed,
          items: changed.items.map((i) => ({
            ...i,
            memberPurchasePrice: 41000,
            downgradedMemberPrice: 15000,
            serviceFeePerUnit: 500,
          })),
        },
      ]);
      service['commitments']?.mockResolvedValue([awaiting]);
      const fixture = TestBed.createComponent(SupplyBoard);
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(fixture.nativeElement.textContent).toContain('Confirm new terms');
      });
      const buttons: HTMLButtonElement[] = [...fixture.nativeElement.querySelectorAll('button')];
      buttons.find((button) => button.textContent?.includes('Confirm new terms'))?.click();
      await fixture.whenStable();
      const terms = document.querySelector('#commit-terms')?.textContent ?? '';
      expect(terms).toContain('Substandard purchase price');
      expect(terms).toContain('15,000');
      expect(terms).toContain('Deliver by');
      expect(terms).toContain('31/12/2099');
      expect(terms).toContain('01/12/2099');
    });

    it('keeps confirm and withdraw available after the response deadline', async () => {
      const late: SupplyRequestDetailDto = {
        ...changed,
        items: changed.items.map((i) => ({ ...i, responseDeadline: '2000-01-01' })),
      };
      service['visibleRequests']?.mockResolvedValue([late]);
      service['commitments']?.mockResolvedValue([awaiting]);
      const fixture = TestBed.createComponent(SupplyBoard);
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(fixture.nativeElement.textContent).toContain('Confirm new terms');
      });
      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('Withdraw');
      expect(text).not.toContain('Revise');
    });

    it('confirms the new terms with the item version and reloads the board', async () => {
      service['visibleRequests']?.mockResolvedValue([changed]);
      service['commitments']?.mockResolvedValue([awaiting]);
      const board = await create();
      const option = board.option(changed, 0);
      if (!option) throw new Error('missing option');
      board.open({ kind: 'reconfirm', item: option, commitment: awaiting });
      await board.save();
      expect(service['reconfirmCommitment']).toHaveBeenCalledWith(orchardId, awaiting.id, {
        termsVersion: 2,
        quantity: null,
        rowVersion: awaiting.rowVersion,
        confirmAboveExpectedYield: false,
      });
      expect(service['visibleRequests']).toHaveBeenCalledTimes(2);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ key: 'New terms confirmed.' }));
      expect(board.action()).toBeNull();
    });

    it('lets the owner withdraw after a terms change even with an accepted allocation', async () => {
      service['visibleRequests']?.mockResolvedValue([changed]);
      service['commitments']?.mockResolvedValue([awaiting]);
      service['allocations']?.mockResolvedValue([
        {
          supplyRequestItemId: awaiting.supplyRequestItemId,
          acceptedQuantity: 40,
          responseStatus: 'Accepted',
          pendingAdjustmentQuantity: null,
        },
      ]);
      const fixture = TestBed.createComponent(SupplyBoard);
      await fixture.whenStable();
      const text: string = fixture.nativeElement.textContent;
      expect(text).toContain('Withdraw');
      expect(text).not.toContain('Revise');
    });

    it('sends a changed quantity together with the confirmation', async () => {
      service['visibleRequests']?.mockResolvedValue([changed]);
      service['commitments']?.mockResolvedValue([awaiting]);
      const board = await create();
      const option = board.option(changed, 0);
      if (!option) throw new Error('missing option');
      board.open({ kind: 'reconfirm', item: option, commitment: awaiting });
      board.form.controls.quantity.setValue('30');
      await board.save();
      expect(service['reconfirmCommitment']).toHaveBeenCalledWith(orchardId, awaiting.id, {
        termsVersion: 2,
        quantity: 30,
        rowVersion: awaiting.rowVersion,
        confirmAboveExpectedYield: false,
      });
    });

    it('revises with the version of the item on screen', async () => {
      service['commitments']?.mockResolvedValue([commitment]);
      const board = await create();
      const option = board.option(request, 0);
      if (!option) throw new Error('missing option');
      board.open({ kind: 'revise', item: option, commitment });
      board.form.controls.quantity.setValue('45');
      await board.save();
      expect(service['reviseCommitment']).toHaveBeenCalledWith(
        orchardId,
        commitment.id,
        expect.objectContaining({ quantity: 45, termsVersion: 1 }),
      );
    });

    it('reloads and keeps the dialog open with the new terms when they changed meanwhile', async () => {
      const board = await create();
      const option = board.option(request, 0);
      if (!option) throw new Error('missing option');
      board.open({ kind: 'submit', item: option });
      service['submitCommitments']?.mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: { errorCode: 'OutputCommitment.TermsChanged', status: 409 },
        }),
      );
      service['visibleRequests']?.mockResolvedValue([changed]);
      await board.save();
      expect(service['visibleRequests']).toHaveBeenCalledTimes(2);
      const open = board.action();
      expect(open?.kind).toBe('submit');
      expect(open?.item.termsVersion).toBe(2);
      expect(open?.item.qualityCriteria).toBe('Grade A, brix >= 12');
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'The terms have just changed. The page was reloaded; review them and submit again.',
        }),
      );
    });
  });

  describe('offer answers (AMENDMENT-v0.8)', () => {
    const allocation: OrchardAllocationDto = {
      id: '50000000-0000-4000-8000-000000000005',
      supplyRequestItemId: request.items[0]?.id ?? '',
      outputContractId: request.outputContractId,
      contractCode: 'HD-01',
      requestCode: 'SR-01',
      fruitTypeName: 'Mango',
      varietyName: null,
      grade: null,
      unitCode: 'kg',
      allocatedQuantity: 30,
      acceptedQuantity: 0,
      responseStatus: 'Pending',
      responseDeadline: '2099-12-22',
      declineReason: null,
      deliveryDeadline: '2099-12-30',
      commitmentId: commitment.id,
      committedQuantity: 40,
      pendingAdjustmentQuantity: null,
      rowVersion: 'AAAAAAAAB9M=',
    };
    const supplementary: SupplementaryRequestDetailDto = {
      id: '60000000-0000-4000-8000-000000000006',
      contractItemId: request.items[0]?.contractItemId ?? '',
      memberOrchardId: orchardId,
      additionalQuantity: 5,
      deliveryDeadline: '2099-12-28',
      notes: null,
      requestDate: '2026-12-20',
      responseInformation: 'Warehouse A',
      responseStatus: 'Pending',
      responseDeadline: '2099-12-22',
      status: 'Open',
      rowVersion: 'AAAAAAAAB9Q=',
    };

    it('lists pending offers and accepts an allocation with its row version', async () => {
      service['allocations']?.mockResolvedValue([allocation]);
      service['supplementaryRequests']?.mockResolvedValue([
        supplementary,
        { ...supplementary, id: 'other', memberOrchardId: 'someone-else' },
      ]);
      const board = await create();
      await vi.waitFor(() => expect(board.pendingAllocations()).toHaveLength(1));
      expect(board.pendingSupplementary()).toHaveLength(1);
      board.openAnswer({ kind: 'allocation', decision: 'Accept', offer: allocation });
      await board.sendAnswer();
      expect(service['respondToAllocation']).toHaveBeenCalledWith(orchardId, allocation.id, {
        action: 'Accept',
        reason: null,
        rowVersion: allocation.rowVersion,
      });
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ key: 'Offer accepted.' }));
    });

    it('needs a reason to decline a supplementary request', async () => {
      const board = await create();
      board.openAnswer({ kind: 'supplementary', decision: 'Decline', offer: supplementary });
      await board.sendAnswer();
      expect(service['respondToSupplementary']).not.toHaveBeenCalled();
      board.answerReason.setValue(' No fruit left ');
      await board.sendAnswer();
      expect(service['respondToSupplementary']).toHaveBeenCalledWith(orchardId, supplementary.id, {
        action: 'Decline',
        reason: 'No fruit left',
        rowVersion: supplementary.rowVersion,
      });
    });

    it('hides offers that ended and takes away the answer buttons once the period is over', async () => {
      const day = 86_400_000;
      const yesterday = formatLocalDate(new Date(Date.now() - day)) ?? '';
      service['allocations']?.mockResolvedValue([
        { ...allocation, id: 'ended', contractOpen: false },
        { ...allocation, id: 'late', contractOpen: true, responseDeadline: yesterday },
      ]);
      service['supplementaryRequests']?.mockResolvedValue([
        { ...supplementary, id: 'closed', status: 'Closed' },
        { ...supplementary, id: 'open' },
        { ...supplementary, id: 'over', responseDeadline: yesterday, deliveryDeadline: yesterday },
      ]);
      const fixture = TestBed.createComponent(SupplyBoard);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      await vi.waitFor(() => expect(root.textContent).toContain('Waiting for your answer'));
      const offers = Array.from(
        root.querySelectorAll('[aria-labelledby="supply-pending-heading"] li'),
      );
      expect(offers).toHaveLength(2);
      expect(offers[0]?.textContent).toContain('Answer expired');
      expect(offers[0]?.querySelectorAll('button')).toHaveLength(0);
      expect(offers[1]?.querySelectorAll('button')).toHaveLength(2);
      expect(offers[1]?.textContent).toContain('5 KG');
    });

    it('shows the corrected request when the answer was given to older terms', async () => {
      const corrected = { ...supplementary, additionalQuantity: 9, rowVersion: 'AAAAAAAAB9U=' };
      service['supplementaryRequests']?.mockResolvedValueOnce([supplementary]);
      service['supplementaryRequests']?.mockResolvedValue([corrected]);
      service['respondToSupplementary']?.mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 409,
          error: { errorCode: 'Common.ConcurrencyConflict', status: 409 },
        }),
      );
      const board = await create();
      await vi.waitFor(() => expect(board.pendingSupplementary()).toHaveLength(1));
      board.openAnswer({ kind: 'supplementary', decision: 'Accept', offer: supplementary });
      await board.sendAnswer();
      expect(board.answer()?.offer).toEqual(corrected);
      expect(board.answerError()).not.toBeNull();
      await board.sendAnswer();
      expect(service['respondToSupplementary']).toHaveBeenLastCalledWith(
        orchardId,
        supplementary.id,
        { action: 'Accept', reason: null, rowVersion: corrected.rowVersion },
      );
    });

    it('lets the owner ask to lower the commitment to zero', async () => {
      const board = await create();
      const option = board.option(request, 0);
      if (!option) throw new Error('missing option');
      board.open({ kind: 'adjust', item: option, commitment });
      board.form.setValue({ quantity: '0', notes: '', reason: 'Storm' });
      await board.save();
      expect(service['requestAdjustment']).toHaveBeenCalledWith(orchardId, commitment.id, {
        requestedQuantity: 0,
        reason: 'Storm',
        rowVersion: commitment.rowVersion,
      });
      board.open({ kind: 'submit', item: option });
      board.form.controls.quantity.setValue('0');
      await board.save();
      expect(service['submitCommitments']).not.toHaveBeenCalled();
    });

    it('asks for an adjustment instead of revising once the quota is accepted', async () => {
      service['commitments']?.mockResolvedValue([commitment]);
      service['allocations']?.mockResolvedValue([
        { ...allocation, responseStatus: 'Accepted', acceptedQuantity: 30 },
      ]);
      const board = await create();
      await vi.waitFor(() => expect(board.acceptedAllocations().size).toBe(1));
      const option = board.option(request, 0);
      if (!option) throw new Error('missing option');
      board.open({ kind: 'adjust', item: option, commitment });
      board.form.controls.quantity.setValue('25');
      await board.save();
      expect(service['requestAdjustment']).not.toHaveBeenCalled();
      board.form.controls.reason.setValue(' Hail ');
      await board.save();
      expect(service['requestAdjustment']).toHaveBeenCalledWith(orchardId, commitment.id, {
        requestedQuantity: 25,
        reason: 'Hail',
        rowVersion: commitment.rowVersion,
      });
    });
  });
});
