import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Select } from 'primeng/select';
import { DeliveryLotDetailResponse as DeliveryLotDetailDto } from '@api/models';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { DeliveryLotPanel } from './delivery-lot-panel';

@Component({
  selector: 'app-delivery-lot-panel-harness',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DeliveryLotPanelHarness extends DeliveryLotPanel {
  readonly testing = {
    form: this.form,
    lots: this.lots,
    inspecting: this.inspecting,
    balanced: this.balanced,
    detail: this.detail,
    detailError: this.detailError,
    error: this.error,
    dialogError: this.dialogError,
    toggle: this.toggle.bind(this),
    closeInspection: this.closeInspection.bind(this),
    itemLabel: this.itemLabel.bind(this),
    orchardLabel: this.orchardLabel.bind(this),
    unitLabel: this.unitLabel.bind(this),
    load: this.load.bind(this),
    startInspection: this.startInspection.bind(this),
    balanceRejected: this.balanceRejected.bind(this),
    inspect: this.inspect.bind(this),
    startCorrection: this.startCorrection.bind(this),
    correcting: this.correcting,
    receiptForm: this.receiptForm,
    receiving: this.receiving,
    needsNote: this.needsNote,
    hasDowngradedPrice: this.hasDowngradedPrice,
    startReceipt: this.startReceipt.bind(this),
    receive: this.receive.bind(this),
  };
}

const lot: DeliveryLotDetailDto = {
  id: '11111111-1111-4111-8111-111111111111',
  lotCode: 'LOT-01',
  memberOrchardId: '22222222-2222-4222-8222-222222222222',
  supplyRequestItemId: '33333333-3333-4333-8333-333333333333',
  cropSeasonId: '44444444-4444-4444-8444-444444444444',
  zoneId: '55555555-5555-4555-8555-555555555555',
  harvestRecordId: null,
  supplementaryRequestId: null,
  deliveryDate: '2026-11-20',
  deliveredQuantity: 10,
  deliveryInformation: 'Truck 1',
  deliveryTripReference: null,
  cancelledAt: null,
  cancellationReason: null,
  deliveredAt: '2026-11-20T02:00:00Z',
  status: 'Received',
  receivedQuantity: 10,
  receivedAt: '2026-11-20T03:00:00Z',
  weighingNote: null,
  acceptedQuantity: null,
  rejectedQuantity: null,
  qualityResult: null,
  rejectionReason: null,
  inspectedAt: null,
  inspectedBy: null,
  rowVersion: 'AAAAAAAAB9E=',
  phiAssessment: {
    status: 'Compliant',
    harvestDate: '2026-11-19',
    earliestSafeHarvestDate: '2026-11-19',
    permitsDelivery: true,
    permitsAcceptance: true,
    applications: [],
    reasonCodes: [],
  },
};

const context: ContractContext = {
  contractId: '66666666-6666-4666-8666-666666666666',
  open: true,
  items: [
    {
      id: '77777777-7777-4777-8777-777777777777',
      fruitTypeId: '88888888-8888-4888-8888-888888888888',
      varietyId: null,
      unitId: '99999999-9999-4999-8999-999999999999',
      qualityCriteria: 'Grade A',
      requiredQuantity: 100,
      agreedUnitPrice: 15000,
      deliveryDeadline: '2026-12-31',
      quantityDeliveredToBuyer: 0,
      tolerancePercent: 0,
      deliveryTranches: [],
    },
  ],
  lookups: { units: [], fruitTypes: [], varieties: [], orchards: [] },
};

describe('DeliveryLotPanel', () => {
  const page = {
    items: [lot],
    metadata: {
      pageNumber: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  };
  let service: {
    listDeliveryLots: ReturnType<typeof vi.fn>;
    getDeliveryLot: ReturnType<typeof vi.fn>;
    inspectDeliveryLot: ReturnType<typeof vi.fn>;
    correctInspection: ReturnType<typeof vi.fn>;
    listSupplyRequests: ReturnType<typeof vi.fn>;
    receiveDeliveryLot: ReturnType<typeof vi.fn>;
    correctReceipt: ReturnType<typeof vi.fn>;
  };

  /**
   * Builds a supply request page whose single item carries the given substandard price.
   * @param price - Substandard purchase price of the lot's item, or null.
   * @returns {object} Page of supply requests.
   */
  function supplyRequests(price: number | null): object {
    return {
      items: [
        {
          outputContractId: context.contractId,
          items: [{ id: lot.supplyRequestItemId, downgradedMemberPrice: price }],
        },
      ],
      metadata: { ...page.metadata },
    };
  }

  beforeEach(() => {
    service = {
      listDeliveryLots: vi.fn().mockResolvedValue(page),
      getDeliveryLot: vi.fn().mockResolvedValue(lot),
      inspectDeliveryLot: vi
        .fn()
        .mockResolvedValue({ id: lot.id, acceptedQuantity: 7.5, rejectedQuantity: 2.5 }),
      correctInspection: vi.fn().mockResolvedValue({ id: lot.id }),
      listSupplyRequests: vi.fn().mockResolvedValue(supplyRequests(null)),
      receiveDeliveryLot: vi.fn().mockResolvedValue({ id: lot.id }),
      correctReceipt: vi.fn().mockResolvedValue({ id: lot.id }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OutputContractsService, useValue: service },
        provideTranslateService(),
        provideRouter([]),
      ],
    });
  });

  /**
   * Creates the panel with the shared contract context and waits for the first load.
   * @returns {Promise<DeliveryLotPanelHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<DeliveryLotPanelHarness['testing']> {
    const fixture = TestBed.createComponent(DeliveryLotPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await vi.waitFor(() => expect(service.listDeliveryLots).toHaveBeenCalled());
    await fixture.whenStable();
    return fixture.componentInstance.testing;
  }

  it('shows the QC error and PHI link inside the row while keeping inspection available', async () => {
    const pendingLot = { ...lot, phiAssessment: undefined };
    service.listDeliveryLots.mockResolvedValue({ ...page, items: [pendingLot] });
    service.getDeliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    const fixture = TestBed.createComponent(DeliveryLotPanel);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() =>
      expect(root.querySelector('app-table button[aria-expanded]')).toBeTruthy(),
    );
    const toggle = root.querySelector<HTMLButtonElement>('app-table button[aria-expanded]');
    const row = toggle?.closest('tr');
    expect(row?.querySelector('button[aria-label="Inspect"] .pi-check-square')).not.toBeNull();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    toggle?.click();
    await fixture.whenStable();

    const detail = row?.nextElementSibling;
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(detail?.querySelector('td')?.colSpan).toBe(9);
    expect(detail?.textContent).toContain('Requested resource not found.');
    expect(detail?.textContent).toContain('Truck 1');
    expect(detail?.querySelector('a')?.textContent?.trim()).toBe('PHI evidence');
    expect(root.querySelector('[role="dialog"]')).toBeNull();

    toggle?.click();
    await fixture.whenStable();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(row?.nextElementSibling).toBeNull();
  });

  it('opens only the chosen lot row and discards the older detail response when the user switches lots', async () => {
    const nextLot = {
      ...lot,
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      lotCode: `LOT-${'CONSIGNMENT'.repeat(10)}-02`,
      deliveryInformation: 'Truck 2',
    };
    service.listDeliveryLots.mockResolvedValue({
      ...page,
      items: [lot, nextLot],
      metadata: { ...page.metadata, totalCount: 2 },
    });
    let resolveOlder: ((value: DeliveryLotDetailDto) => void) | undefined;
    const older = new Promise<DeliveryLotDetailDto>((resolve) => {
      resolveOlder = resolve;
    });
    service.getDeliveryLot.mockReturnValueOnce(older);
    service.getDeliveryLot.mockResolvedValueOnce({ ...nextLot, phiAssessment: undefined });
    const fixture = TestBed.createComponent(DeliveryLotPanel);
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() =>
      expect(root.querySelectorAll('app-table button[aria-expanded]')).toHaveLength(2),
    );
    const [first, second] = root.querySelectorAll<HTMLButtonElement>(
      'app-table button[aria-expanded]',
    );
    expect(first?.closest('tr')?.textContent).toContain(lot.lotCode);
    expect(
      second?.closest('tr')?.querySelector('app-table-text[size="code"]')?.textContent?.trim(),
    ).toBe(nextLot.lotCode);
    first?.click();
    await fixture.whenStable();
    expect(first?.getAttribute('aria-expanded')).toBe('true');
    expect(first?.closest('tr')?.nextElementSibling?.querySelector('td')?.colSpan).toBe(9);
    expect(
      first?.closest('tr')?.nextElementSibling?.querySelector('[role="status"]'),
    ).not.toBeNull();
    second?.click();
    await vi.waitFor(() => {
      const link = second?.closest('tr')?.nextElementSibling?.querySelector('a');
      expect(link?.getAttribute('href')).toContain(`lotId=${nextLot.id}`);
    });
    resolveOlder?.(lot);
    await older;
    await fixture.whenStable();
    expect(service.getDeliveryLot).toHaveBeenNthCalledWith(1, { id: lot.id });
    expect(service.getDeliveryLot).toHaveBeenNthCalledWith(2, { id: nextLot.id });
    expect(first?.getAttribute('aria-expanded')).toBe('false');
    expect(second?.getAttribute('aria-expanded')).toBe('true');
    expect(first?.closest('tr')?.nextElementSibling).toBe(second?.closest('tr'));
    const detail = second?.closest('tr')?.nextElementSibling;
    expect(detail?.textContent).toContain('Truck 2');
    expect(detail?.textContent).not.toContain('Truck 1');
    expect(detail?.querySelector('a')?.getAttribute('href')).toContain(`lotId=${nextLot.id}`);
    expect(root.querySelectorAll('app-table tbody td[colspan]')).toHaveLength(1);
    second?.click();
    await fixture.whenStable();
    expect(root.querySelector('app-table tbody td[colspan]')).toBeNull();
  });

  it('renders accessible status options and reapplies the list immediately on selection', async () => {
    const fixture = TestBed.createComponent(DeliveryLotPanel);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await fixture.whenStable();
    const filter = fixture.debugElement.query(By.css('p-select')).injector.get(Select);
    filter.show();
    fixture.detectChanges();
    await fixture.whenStable();
    const options = [
      ...document.body.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]'),
    ];
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      'All statuses',
      'Awaiting receipt',
      'Awaiting inspection',
      'Inspected',
      'Lot cancelled',
    ]);
    expect(service.listDeliveryLots).toHaveBeenCalledTimes(1);
    const root: HTMLElement = fixture.nativeElement;
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    service.listDeliveryLots.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    options.find((option) => option.textContent?.trim() === 'Inspected')?.click();
    await fixture.whenStable();
    expect(service.listDeliveryLots).toHaveBeenCalledTimes(2);
    expect(service.listDeliveryLots).toHaveBeenLastCalledWith(
      expect.objectContaining({ itemId: context.items[0]?.id, pageNumber: 1, status: 'Inspected' }),
    );
    await vi.waitFor(() =>
      expect(
        Array.from(root.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === 'Retry',
        ),
      ).toBeDefined(),
    );
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    retry?.click();
    await fixture.whenStable();
    expect(service.listDeliveryLots).toHaveBeenCalledTimes(3);
    expect(service.listDeliveryLots).toHaveBeenLastCalledWith({
      itemId: context.items[0]?.id,
      pageNumber: 1,
      pageSize: 100,
      status: 'Inspected',
    });
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
    expect(root.textContent).not.toContain('Retry');
  });

  it('loads the lots of every contract item', async () => {
    const panel = await create();
    expect(service.listDeliveryLots).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: context.items[0]?.id, pageNumber: 1 }),
    );
    await vi.waitFor(() => expect(panel.lots().map((l) => l.lotCode)).toEqual(['LOT-01']));
  });

  it('keeps only lots awaiting receipt or inspection in the queue', async () => {
    service.listDeliveryLots.mockResolvedValue({
      ...page,
      items: [
        { ...lot, id: 'a', status: 'Delivered' },
        { ...lot, id: 'b', status: 'Received' },
        { ...lot, id: 'c', status: 'Inspected' },
        { ...lot, id: 'd', status: 'Cancelled' },
      ],
    });
    const fixture = TestBed.createComponent(DeliveryLotPanelHarness);
    fixture.componentRef.setInput('context', context);
    fixture.componentRef.setInput('queue', true);
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(service.listDeliveryLots).toHaveBeenCalledWith(
        expect.objectContaining({ itemId: context.items[0]?.id, status: undefined }),
      ),
    );
    const panel = fixture.componentInstance.testing;
    await vi.waitFor(() => expect(panel.lots().map((l) => l.id)).toEqual(['a', 'b']));
  });

  it('does not open the inspection of a lot that is not weighed yet', async () => {
    const panel = await create();
    service.getDeliveryLot.mockResolvedValueOnce({ ...lot, status: 'Delivered' });
    await panel.startInspection(lot);
    expect(panel.inspecting()).toBeNull();
  });

  it('weighs a lot and asks for a note only above a 5% difference', async () => {
    const delivered = { ...lot, status: 'Delivered' as const, receivedQuantity: null };
    service.getDeliveryLot.mockResolvedValue(delivered);
    const panel = await create();
    await panel.startReceipt(delivered);
    expect(panel.receiving()).toEqual(delivered);
    expect(panel.receiptForm.controls.receivedQuantity.value).toBe('10');
    panel.receiptForm.patchValue({ receivedQuantity: '9.5' });
    expect(panel.needsNote()).toBe(false);
    panel.receiptForm.patchValue({ receivedQuantity: '9.4' });
    expect(panel.needsNote()).toBe(true);
    await panel.receive();
    expect(service.receiveDeliveryLot).not.toHaveBeenCalled();
    panel.receiptForm.patchValue({ weighingNote: ' Wet crates ' });
    await panel.receive();
    expect(service.receiveDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: { rowVersion: lot.rowVersion, receivedQuantity: 9.4, weighingNote: 'Wet crates' },
    });
    expect(panel.receiving()).toBeNull();
  });

  it('corrects a weighing only with a reason', async () => {
    const panel = await create();
    await panel.startReceipt(lot, true);
    panel.receiptForm.patchValue({ receivedQuantity: '9.8' });
    await panel.receive();
    expect(service.correctReceipt).not.toHaveBeenCalled();
    panel.receiptForm.patchValue({ correctionReason: ' Scale fixed ' });
    await panel.receive();
    expect(service.correctReceipt).toHaveBeenCalledWith({
      id: lot.id,
      body: {
        rowVersion: lot.rowVersion,
        receivedQuantity: 9.8,
        weighingNote: null,
        reason: 'Scale fixed',
      },
    });
  });

  it('inspects the weighed quantity and requires the rejected part to be split', async () => {
    const weighed = { ...lot, receivedQuantity: 9 };
    service.getDeliveryLot.mockResolvedValue(weighed);
    service.listSupplyRequests.mockResolvedValue(supplyRequests(9000));
    const panel = await create();
    await panel.startInspection(weighed);
    expect(panel.hasDowngradedPrice()).toBe(true);
    expect(panel.form.controls.acceptedQuantity.value).toBe('9');
    panel.form.patchValue({
      acceptedQuantity: '6',
      qualityResult: 'Small',
      rejectionReason: 'Size',
    });
    panel.balanceRejected();
    expect(panel.form.controls.returnedQuantity.value).toBe('3');
    panel.form.patchValue({
      downgradedQuantity: '1',
      returnedQuantity: '1',
      destroyedQuantity: '0',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
    panel.form.patchValue({ destroyedQuantity: '1' });
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
    panel.form.patchValue({ destructionReason: ' Rotten ' });
    await panel.inspect();
    expect(service.inspectDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: expect.objectContaining({
        acceptedQuantity: 6,
        rejectedQuantity: 3,
        downgradedQuantity: 1,
        returnedQuantity: 1,
        destroyedQuantity: 1,
        destructionReason: 'Rotten',
      }),
    });
  });

  it('does not submit when accepted plus rejected differs from the delivered quantity', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    panel.form.patchValue({ acceptedQuantity: '7', rejectedQuantity: '2', qualityResult: 'Ok' });
    expect(panel.balanced()).toBe(false);
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
  });

  it('keeps recording off and says why until the quantities match the weighing', async () => {
    const key = 'Accepted plus rejected must equal the {{qty}} weighed.';
    const translate = TestBed.inject(TranslateService);
    translate.use('en');
    translate.setTranslation('en', { [key]: key });
    const fixture = TestBed.createComponent(DeliveryLotPanel);
    fixture.componentRef.setInput('context', context);
    fixture.componentRef.setInput('queue', true);
    await fixture.whenStable();
    const panel = fixture.componentInstance;
    await panel['startInspection'](lot);
    const record = (): HTMLButtonElement | undefined =>
      [...document.body.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Record inspection',
      );
    const status = (): string | undefined =>
      document.body.querySelector('[role="status"]')?.textContent?.trim();
    panel['form'].patchValue({ acceptedQuantity: '7', rejectedQuantity: '2' });
    await fixture.whenStable();
    expect(record()?.disabled).toBe(true);
    expect(status()).toBe('Accepted plus rejected must equal the 10 weighed.');
    panel['form'].patchValue({ rejectedQuantity: '3', returnedQuantity: '1' });
    await fixture.whenStable();
    expect(record()?.disabled).toBe(true);
    expect(status()).toBe('The three parts must add up to the rejected quantity.');
    panel['form'].patchValue({ returnedQuantity: '3' });
    await fixture.whenStable();
    expect(record()?.disabled).toBe(false);
    expect(status()).toBeUndefined();
  });

  it('requires a rejection reason when part of the lot is rejected', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    panel.form.patchValue({ acceptedQuantity: '7.5', qualityResult: 'Bruised' });
    panel.balanceRejected();
    expect(panel.form.controls.rejectedQuantity.value).toBe('2.5');
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
  });

  it('gates even partial acceptance when evidence is missing', async () => {
    const panel = await create();
    service.getDeliveryLot.mockResolvedValue({ ...lot, phiAssessment: undefined });
    await panel.startInspection(lot);
    panel.form.patchValue({
      acceptedQuantity: '0.1',
      rejectedQuantity: '9.9',
      qualityResult: 'Held',
      rejectionReason: 'Missing evidence',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
  });

  it('records a full rejection for a held lot', async () => {
    const panel = await create();
    service.getDeliveryLot.mockResolvedValue({ ...lot, phiAssessment: undefined });
    await panel.startInspection(lot);
    panel.form.patchValue({
      acceptedQuantity: '0',
      rejectedQuantity: '10',
      qualityResult: 'Held',
      rejectionReason: 'Missing evidence',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: expect.objectContaining({ acceptedQuantity: 0, rejectedQuantity: 10 }),
    });
  });

  it('reads expanded lot details, handles a failed read, and closes the detail', async () => {
    const panel = await create();
    await panel.toggle(lot.id);
    expect(panel.detail()).toEqual(lot);
    await panel.toggle(lot.id);
    expect(panel.detail()).toBeNull();
    service.getDeliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    await panel.toggle(lot.id);
    expect(panel.detailError()?.key).toBe('Requested resource not found.');
  });

  it.each([
    'DeliveryLot.PhiViolation',
    'DeliveryLot.PhiEvidenceInsufficient',
    'Common.ConcurrencyConflict',
  ])(
    'reloads the latest assessment and preserves the inspection draft on %s',
    async (errorCode) => {
      const panel = await create();
      await panel.startInspection(lot);
      const latest = { ...lot, rowVersion: 'AAAAAAAAB9I=', phiAssessment: undefined };
      service.getDeliveryLot.mockResolvedValueOnce(latest);
      service.inspectDeliveryLot.mockRejectedValueOnce(
        new HttpErrorResponse({ status: 409, error: { errorCode } }),
      );
      panel.form.patchValue({ qualityResult: 'Bruised skin' });
      await panel.inspect();
      expect(panel.inspecting()).toEqual(latest);
      expect(panel.dialogError()).not.toBeNull();
      expect(panel.form.controls.qualityResult.value).toBe('Bruised skin');
      await panel.inspect();
      expect(service.inspectDeliveryLot).toHaveBeenCalledTimes(1);
    },
  );

  it('invalidates the token when the conflict refresh fails, including for full rejection', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    service.inspectDeliveryLot.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
    );
    service.getDeliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    panel.form.patchValue({ qualityResult: 'Bruised skin' });
    await panel.inspect();
    expect(panel.inspecting()?.rowVersion).toBe('');
    panel.form.patchValue({
      acceptedQuantity: '0',
      rejectedQuantity: '10',
      rejectionReason: 'Bruised skin',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).toHaveBeenCalledTimes(1);
    panel.closeInspection(true);
    expect(panel.inspecting()).not.toBeNull();
    panel.closeInspection(false);
    expect(panel.inspecting()).toBeNull();
  });

  it('ignores lots already inspected and exposes lookup and list failures', async () => {
    const panel = await create();
    expect(panel.itemLabel('unknown')).toBe('—');
    expect(panel.orchardLabel(lot.memberOrchardId)).toBe('—');
    expect(panel.unitLabel('unknown')).toBe('');
    await panel.inspect();
    service.getDeliveryLot.mockResolvedValueOnce({ ...lot, status: 'Inspected' });
    await panel.startInspection(lot);
    expect(panel.inspecting()).toBeNull();
    service.getDeliveryLot.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    await panel.startInspection(lot);
    expect(panel.error()?.key).toBe('Requested resource not found.');
    service.listDeliveryLots.mockRejectedValueOnce(new Error('private details'));
    await panel.load();
    expect(panel.error()?.key).toBe('The request could not be completed. Please try again.');
  });

  it('submits the inspection with the latest row version', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    panel.form.patchValue({
      acceptedQuantity: '7.5',
      rejectedQuantity: '2.5',
      qualityResult: ' Bruised skin ',
      rejectionReason: ' Bruises ',
      returnedQuantity: '2.5',
    });
    await panel.inspect();
    expect(service.getDeliveryLot).toHaveBeenCalledWith({ id: lot.id });
    expect(service.inspectDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: {
        rowVersion: lot.rowVersion,
        acceptedQuantity: 7.5,
        rejectedQuantity: 2.5,
        qualityResult: 'Bruised skin',
        rejectionReason: 'Bruises',
        downgradedQuantity: 0,
        returnedQuantity: 2.5,
        destroyedQuantity: 0,
        destructionReason: null,
      },
    });
    expect(panel.inspecting()).toBeNull();
  });

  it('keeps the optional reason at zero rejection and sends it unchanged by requirement changes', async () => {
    const panel = await create();
    await panel.startInspection(lot);
    panel.form.patchValue({
      acceptedQuantity: '10',
      rejectedQuantity: '0',
      qualityResult: 'Good',
      rejectionReason: ' Optional note ',
    });
    await panel.inspect();
    expect(service.inspectDeliveryLot).toHaveBeenCalledWith({
      id: lot.id,
      body: expect.objectContaining({
        acceptedQuantity: 10,
        rejectedQuantity: 0,
        rejectionReason: 'Optional note',
      }),
    });
  });

  it('links the required reason error only while rejection is positive and keeps its optional field visible', async () => {
    const fixture = TestBed.createComponent(DeliveryLotPanel);
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() =>
      expect(root.querySelector('app-table button[aria-expanded]')).not.toBeNull(),
    );
    const inspect = root.querySelector('app-table tbody button[aria-label="Inspect"]');
    if (!(inspect instanceof HTMLButtonElement)) throw new Error('Inspection trigger missing');
    expect(inspect.disabled).toBe(false);
    inspect.click();
    await fixture.whenStable();
    expect(service.getDeliveryLot).toHaveBeenCalledExactlyOnceWith({ id: lot.id });
    const reason = root.querySelector('#qc-reason');
    const rejected = root.querySelector('#qc-rejected');
    if (!(reason instanceof HTMLTextAreaElement) || !(rejected instanceof HTMLInputElement))
      throw new Error('Inspection inputs missing');
    expect(reason.closest('[inert]')).toBeNull();
    expect(reason.getAttribute('aria-required')).toBeNull();
    reason.dispatchEvent(new Event('blur'));
    rejected.value = '2';
    rejected.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(reason.getAttribute('aria-required')).toBe('true');
    expect(reason.getAttribute('aria-invalid')).toBeNull();
    reason.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(reason.getAttribute('aria-invalid')).toBe('true');
    expect(reason.getAttribute('aria-describedby')).toBe('qc-reason-error');
    expect(root.querySelector('#qc-reason-error')).not.toBeNull();
    rejected.value = '0';
    rejected.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(reason.getAttribute('aria-required')).toBeNull();
    expect(reason.getAttribute('aria-invalid')).toBeNull();
    expect(reason.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#qc-reason-error')).toBeNull();
    expect(root.querySelector('#qc-reason')).toBe(reason);
  });

  it('prefills a correction with the current result and requires a reason', async () => {
    const inspected: DeliveryLotDetailDto = {
      ...lot,
      status: 'Inspected',
      acceptedQuantity: 8,
      rejectedQuantity: 2,
      qualityResult: 'Good',
      rejectionReason: 'Small fruit',
    };
    service.getDeliveryLot.mockResolvedValue(inspected);
    const panel = await create();
    await panel.startCorrection(inspected);
    expect(panel.correcting()).toBe(true);
    expect(panel.form.controls.acceptedQuantity.value).toBe('8');
    expect(panel.form.controls.rejectedQuantity.value).toBe('2');
    await panel.inspect();
    expect(service.correctInspection).not.toHaveBeenCalled();
    expect(panel.form.controls.returnedQuantity.value).toBe('2');
    panel.form.patchValue({ acceptedQuantity: '9', rejectedQuantity: '1', returnedQuantity: '1' });
    panel.form.controls.correctionReason.setValue(' Weighing error ');
    await panel.inspect();
    expect(service.inspectDeliveryLot).not.toHaveBeenCalled();
    expect(service.correctInspection).toHaveBeenCalledWith({
      id: lot.id,
      body: {
        rowVersion: lot.rowVersion,
        acceptedQuantity: 9,
        rejectedQuantity: 1,
        qualityResult: 'Good',
        rejectionReason: 'Small fruit',
        downgradedQuantity: 0,
        returnedQuantity: 1,
        destroyedQuantity: 0,
        destructionReason: null,
        reason: 'Weighing error',
      },
    });
  });
});
