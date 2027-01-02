import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService } from '@ngx-translate/core';
import { IncompleteListError } from '@core/http/utils/http-error.util';
import { EMPTY_LOOKUPS } from '../models/contract-lookups.model';
import { ShipmentPanel } from '../components/shipment-panel/shipment-panel';
import { OutputContractsService } from '../services/output-contracts.service';
import { ContractDetail } from './contract-detail';

const id = '66666666-6666-4666-8666-666666666666';
const itemId = '77777777-7777-4777-8777-777777777777';
const contract = {
  id,
  contractCode: 'C-18',
  status: 'Open',
  rowVersion: 'version',
  items: [
    {
      id: itemId,
      fruitTypeId: 'fruit',
      varietyId: null,
      unitId: 'unit',
      qualityCriteria: 'Grade A',
      requiredQuantity: 100,
      agreedUnitPrice: 12000,
      deliveryDeadline: '2026-12-31',
      quantityDeliveredToBuyer: 0,
      tolerancePercent: 0,
      deliveryTranches: [],
    },
  ],
} satisfies Awaited<ReturnType<OutputContractsService['getContract']>>;
type SupplyRequestPage = Awaited<ReturnType<OutputContractsService['listSupplyRequests']>>;
const publishedRequest = {
  id: '99999999-9999-4999-8999-999999999999',
  outputContractId: id,
  requestCode: 'TB-1',
  status: 'Published',
  notes: null,
  publishedDate: '2026-12-01T00:00:00Z',
  rowVersion: 'version',
  items: [
    {
      id: 'request-item',
      contractItemId: itemId,
      fruitTypeId: 'fruit',
      fruitTypeName: 'Pomelo',
      varietyId: null,
      varietyName: null,
      unitId: 'unit',
      unitCode: 'kg',
      unitName: 'Kilogram',
      qualityCriteria: 'Grade A',
      quantityNeeded: 100,
      memberPurchasePrice: 10000,
      responseDeadline: '2026-12-20',
      deliveryDeadline: '2026-12-31',
      termsVersion: 1,
    },
  ],
} satisfies SupplyRequestPage['items'][number];
const page = { pageNumber: 1, pageSize: 100 };
const empty = {
  items: [],
  metadata: { ...page, totalCount: 0, totalPages: 0, hasPreviousPage: false, hasNextPage: false },
};
const failure = new HttpErrorResponse({ status: 503, error: { traceId: 'panel-trace' } });

describe('Contract workspace reads', () => {
  const service = {
    lookups: vi.fn<OutputContractsService['lookups']>(),
    getContract: vi.fn<OutputContractsService['getContract']>(),
    fulfillmentSummary: vi.fn<OutputContractsService['fulfillmentSummary']>(),
    listSupplyRequests: vi.fn<OutputContractsService['listSupplyRequests']>(),
    commitmentSummary: vi.fn<OutputContractsService['commitmentSummary']>(),
    listCommitments: vi.fn<OutputContractsService['listCommitments']>(),
    fulfillmentContributions: vi.fn<OutputContractsService['fulfillmentContributions']>(),
    listDeliveryLots: vi.fn<OutputContractsService['listDeliveryLots']>(),
    listSupplementaryRequests: vi.fn<OutputContractsService['listSupplementaryRequests']>(),
    listAmendments: vi.fn<OutputContractsService['listAmendments']>(),
    listAttachments: vi.fn<OutputContractsService['listAttachments']>(),
    adjustments: vi.fn<OutputContractsService['adjustments']>(),
    contractAllocations: vi.fn<OutputContractsService['contractAllocations']>(),
    listShipments: vi.fn<OutputContractsService['listShipments']>(),
  };

  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      /** Minimal ResizeObserver stub for PrimeNG scrollable TabList in jsdom. */
      class MockResizeObserver implements ResizeObserver {
        observe = vi.fn<ResizeObserver['observe']>();
        unobserve = vi.fn<ResizeObserver['unobserve']>();
        disconnect = vi.fn<ResizeObserver['disconnect']>();
      }
      vi.stubGlobal('ResizeObserver', MockResizeObserver);
    }
    vi.resetAllMocks();
    service.lookups.mockResolvedValue(EMPTY_LOOKUPS);
    service.getContract.mockResolvedValue(contract);
    service.fulfillmentSummary.mockResolvedValue({
      contractId: id,
      items: [],
      rowVersion: 'version',
      status: 'Open',
    });
    service.listSupplyRequests.mockResolvedValue(empty);
    service.commitmentSummary.mockResolvedValue({ contractId: id, items: [] });
    service.listCommitments.mockResolvedValue(empty);
    service.fulfillmentContributions.mockResolvedValue(empty);
    service.listDeliveryLots.mockResolvedValue(empty);
    service.listSupplementaryRequests.mockResolvedValue(empty);
    service.listAmendments.mockResolvedValue(empty);
    service.listAttachments.mockResolvedValue(empty);
    service.adjustments.mockResolvedValue([]);
    service.contractAllocations.mockResolvedValue([]);
    service.listShipments.mockResolvedValue([]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'contracts/:id', component: ContractDetail }]),
        provideTranslateService({ lang: 'en' }),
        { provide: OutputContractsService, useValue: service },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('recovers contract and summary together, keeping the completion action', async () => {
    service.getContract.mockRejectedValueOnce(failure);
    const harness = await RouterTestingHarness.create('/contracts/' + id);
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing contract page');
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await harness.fixture.whenStable();
    expect(service.getContract).toHaveBeenCalledTimes(2);
    expect(service.getContract).toHaveBeenLastCalledWith({ id });
    expect(service.fulfillmentSummary).toHaveBeenCalledTimes(2);
    expect(service.lookups).toHaveBeenCalledTimes(1);
    expect(root.querySelector('header')?.textContent).toContain('Complete contract');
    expect(root.querySelector('h1')?.textContent).toContain('C-18');
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
  });

  it('hides the previous contract while the next one is still loading', async () => {
    const nextId = '88888888-8888-4888-8888-888888888888';
    service.getContract.mockImplementation(({ id: requested }) =>
      requested === id ? Promise.resolve(contract) : new Promise(() => undefined),
    );
    const harness = await RouterTestingHarness.create('/contracts/' + id);
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing contract page');
    expect(root.textContent).toContain('C-18');

    await harness.navigateByUrl('/contracts/' + nextId);
    await harness.fixture.whenStable();
    expect(service.getContract).toHaveBeenLastCalledWith({ id: nextId });
    expect(root.textContent).not.toContain('C-18');
    expect(root.querySelector('app-supply-request-panel')).toBeNull();
  });

  it('keeps an invalid address free of the contract that was still loading', async () => {
    /** Finishes the read of the contract the user has already left. */
    let finish: (value: typeof contract) => void = () => undefined;
    service.getContract.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const harness = await RouterTestingHarness.create('/contracts/' + id);
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing contract page');
    await harness.navigateByUrl('/contracts/not-a-contract');
    finish(contract);
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
    expect(root.textContent).toContain('Requested resource not found.');
    expect(root.textContent).not.toContain('C-18');
  });

  it('leaves the dialogs and reminder of the previous contract behind', async () => {
    const nextId = '88888888-8888-4888-8888-888888888888';
    /** Finishes the supply requests read for the amended contract the user has already left. */
    let finish: (value: SupplyRequestPage) => void = () => undefined;
    const harness = await RouterTestingHarness.create('/contracts/' + id);
    await harness.fixture.whenStable();
    const page: unknown = harness.routeDebugElement?.componentInstance;
    if (!(page instanceof ContractDetail)) throw new Error('Missing contract page');
    page['completing'].set(true);
    page['closing'].set(true);
    page['amending'].set(true);
    service.listSupplyRequests.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const reminder = page['onAmended']({
      ...contract,
      items: [{ ...contract.items[0], qualityCriteria: 'Grade B' }],
    });

    await harness.navigateByUrl('/contracts/' + nextId);
    finish({ ...empty, items: [publishedRequest] });
    await reminder;
    await harness.fixture.whenStable();
    expect(page['supplyRequestReminder']()).toBe(false);
    expect([page['completing'](), page['closing'](), page['amending']()]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('tells the user why labels are missing when a catalog is too long to load', async () => {
    service.lookups.mockRejectedValue(new IncompleteListError());
    const harness = await RouterTestingHarness.create('/contracts/' + id);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('C-18');
    expect(harness.routeNativeElement?.textContent).toContain(
      'The list is too long to load completely. Contact the system administrator.',
    );
  });

  it('tells the user when a panel list is too long to load completely', async () => {
    service.listSupplyRequests.mockImplementation(({ pageNumber }) =>
      Promise.resolve({
        items: [],
        metadata: {
          pageNumber: pageNumber ?? 1,
          pageSize: 100,
          totalCount: 9_999,
          totalPages: 100,
          hasPreviousPage: false,
          hasNextPage: true,
        },
      }),
    );
    const harness = await RouterTestingHarness.create('/contracts/' + id);
    await vi.waitFor(() =>
      expect(harness.routeNativeElement?.textContent).toContain(
        'The list is too long to load completely. Contact the system administrator.',
      ),
    );
  });

  it('shows the shipped quantity of each delivery after a shipment is recorded', async () => {
    const tranche = { sequence: 1, quantity: 100, deadline: '2099-12-31', shippedQuantity: 0 };
    const scheduled = (
      shippedQuantity: number,
    ): Awaited<ReturnType<OutputContractsService['getContract']>> => ({
      ...contract,
      items: [{ ...contract.items[0], deliveryTranches: [{ ...tranche, shippedQuantity }] }],
    });
    service.getContract.mockResolvedValue(scheduled(0));
    const harness = await RouterTestingHarness.create();
    const detail = await harness.navigateByUrl('/contracts/' + id, ContractDetail);
    await harness.fixture.whenStable();
    detail['selectTab']('shipments');
    await harness.fixture.whenStable();
    const panel = harness.fixture.debugElement.query(By.directive(ShipmentPanel));
    const host: HTMLElement = panel.nativeElement;
    expect(host.textContent).toMatch(/0\s*\/\s*100/);

    service.getContract.mockResolvedValue(scheduled(60));
    panel.triggerEventHandler('changed');
    await harness.fixture.whenStable();
    expect(host.textContent).toMatch(/60\s*\/\s*100/);
    expect(service.fulfillmentSummary).toHaveBeenCalledTimes(2);
  });

  it.each([
    {
      tab: 'supply',
      selector: 'app-supply-request-panel',
      read: service.listSupplyRequests,
      query: page,
    },
    {
      tab: 'allocation',
      selector: 'app-allocation-panel',
      read: service.listCommitments,
      query: { ...page, id },
    },
    {
      tab: 'lots',
      selector: 'app-delivery-lot-panel',
      read: service.listDeliveryLots,
      query: { ...page, itemId },
    },
    {
      tab: 'supplementary',
      selector: 'app-supplementary-panel',
      read: service.listSupplementaryRequests,
      query: page,
    },
    {
      tab: 'contributions',
      selector: 'app-contribution-panel',
      read: service.fulfillmentContributions,
      query: { ...page, id },
    },
    {
      tab: 'attachments',
      selector: 'app-attachment-panel',
      read: service.listAttachments,
      query: { ...page, id },
    },
  ])(
    'retries only the failed $tab panel and clears its error on empty success',
    async ({ tab, selector, read, query }) => {
      read.mockRejectedValueOnce(failure);
      const harness = await RouterTestingHarness.create();
      const detail = await harness.navigateByUrl('/contracts/' + id, ContractDetail);
      await harness.fixture.whenStable();
      if (tab === 'contributions' || tab === 'attachments') {
        detail['selectTab']('records');
        detail['record'].set(tab);
      } else detail['selectTab'](tab);
      await harness.fixture.whenStable();
      const root = harness.routeNativeElement?.querySelector(selector);
      if (!root) throw new Error('Missing ' + selector);
      await vi.waitFor(() => expect(root.querySelector('p-message')).not.toBeNull());
      expect(read).toHaveBeenCalledTimes(1);
      const retry = Array.from(root.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Retry',
      );
      expect(retry).toBeDefined();
      retry?.click();
      await harness.fixture.whenStable();
      if (tab === 'supply') {
        await vi.waitFor(() =>
          expect(root.textContent).toContain('No supply requests for this contract yet.'),
        );
      } else if (tab === 'allocation') {
        await vi.waitFor(() =>
          expect(root.textContent).toContain(
            'No supply request has been sent to the orchards yet.',
          ),
        );
      } else {
        await vi.waitFor(() => expect(root.querySelector('app-table')).not.toBeNull());
      }
      expect(read).toHaveBeenCalledTimes(2);
      expect(read).toHaveBeenLastCalledWith(expect.objectContaining(query));
      expect(service.getContract).toHaveBeenCalledTimes(1);
      expect(service.fulfillmentSummary).toHaveBeenCalledTimes(1);
      expect(root.querySelector('p-message[severity="error"]')).toBeNull();
      expect(
        root.querySelector(
          'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
        ),
      ).toBeNull();
      expect(
        Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
      ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
    },
  );
});
