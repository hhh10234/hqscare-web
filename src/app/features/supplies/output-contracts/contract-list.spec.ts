import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PaginatedListOfOutputContractSummaryResponse } from '@api/models/paginated-list-of-output-contract-summary-response';
import { provideTranslateService } from '@ngx-translate/core';
import { AuthService } from '@core/auth/auth.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routePrefix } from '@core/routing/route-prefix';
import { Dialog } from 'primeng/dialog';
import { firstValueFrom, from, map, takeUntil } from 'rxjs';
import { ContractCreate } from './components/contract-create';
import { EMPTY_LOOKUPS } from './models/contract-lookups.model';
import { OUTPUT_CONTRACTS_ROUTES } from './output-contracts.routes';
import { OutputContractsService } from './services/output-contracts.service';
import { ContractList } from './contract-list';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class OtherPage {}

/**
 * Clicks the rendered button with the requested text.
 * @param root - Element containing the button.
 * @param label - Exact visible button label.
 */
function clickButton(root: ParentNode, label: string): void {
  const button = [...root.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  if (!button) throw new Error('Missing button ' + label);
  button.click();
}

/**
 * Chooses a button only after the guard opens a fresh confirmation dialog.
 * @param dialog - The contract form's discard dialog.
 * @param navigation - The guarded navigation that must wait for confirmation.
 * @param label - Exact visible label of the decision button.
 * @returns Completion of the dialog interaction.
 */
async function clickDiscardChoice(
  dialog: Dialog,
  navigation: Promise<boolean>,
  label: string,
): Promise<void> {
  const shown = await firstValueFrom(
    dialog.onShow.pipe(
      map(() => true),
      takeUntil(from(navigation)),
    ),
    { defaultValue: false },
  );
  expect(shown).toBe(true);
  const container = dialog.container();
  if (!container) throw new Error('Missing discard confirmation dialog');
  clickButton(container, label);
}

it('retains a typed contract draft when navigation is declined and discards it once confirmed', async () => {
  const createContract = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'other', component: OtherPage },
        routePrefix(ROUTES_REGISTRY.supplies, OUTPUT_CONTRACTS_ROUTES),
      ]),
      provideTranslateService({ lang: 'en' }),
      {
        provide: AuthService,
        useValue: { sessionState: () => 'authenticated', role: () => 'CooperativeRepresentative' },
      },
      {
        provide: OutputContractsService,
        useValue: {
          listContracts: vi.fn().mockResolvedValue({
            items: [],
            metadata: {
              pageNumber: 2,
              pageSize: 25,
              totalCount: 0,
              totalPages: 0,
              hasNextPage: false,
              hasPreviousPage: true,
            },
          }),
          lookups: vi.fn().mockResolvedValue(EMPTY_LOOKUPS),
          createContract,
        },
      },
    ],
  });
  const url = '/supplies/output-contracts?PageNumber=2#results';
  const harness = await RouterTestingHarness.create();
  const component = await harness.navigateByUrl(url, ContractList);
  const router = TestBed.inject(Router);
  const root = harness.routeNativeElement;
  if (!root) throw new Error('Missing contracts directory');
  expect(
    root.querySelector(
      ':is(button .pi-refresh, button.pi-refresh):not(app-filter *), [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
    ),
  ).toBeNull();
  expect(
    Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
  ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
  clickButton(root, 'Create contract');
  await harness.fixture.whenStable();
  const input = root.querySelector<HTMLInputElement>('app-contract-create #buyer-name');
  if (!input) throw new Error('Missing buyer-name input');
  const discardElement = harness.fixture.debugElement
    .query(By.directive(ContractCreate))
    ?.query(By.directive(Dialog));
  if (!discardElement) throw new Error('Missing contract discard dialog');
  const discardDialog = discardElement.injector.get(Dialog);
  input.value = 'Buyer draft';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(component.hasUnsavedChanges()).toBe(true);
  expect(router.url).toBe(url);
  const first = router.navigateByUrl('/other');
  const discardedPromptHidden = firstValueFrom(discardDialog.onHide);
  await clickDiscardChoice(discardDialog, first, 'Stay on page');
  expect(await first).toBe(false);
  await discardedPromptHidden;
  await harness.fixture.whenStable();
  expect(root.querySelector('app-contract-create #buyer-name')).toBe(input);
  expect(input.value).toBe('Buyer draft');
  expect(router.url).toBe(url);
  const second = router.navigateByUrl('/other');
  await clickDiscardChoice(discardDialog, second, 'Discard and leave');
  expect(await second).toBe(true);
  expect(router.url).toBe('/other');
  expect(harness.routeNativeElement?.querySelector('app-contract-create')).toBeNull();
  expect(createContract).not.toHaveBeenCalled();
});

it('opens a contract from its code or its row button, with one tab stop', async () => {
  const contractId = '11111111-1111-4111-8111-111111111111';
  const page = {
    items: [
      {
        id: contractId,
        contractCode: 'Contract 1',
        buyerName: 'Buyer 1',
        signingDate: '2026-12-19',
        expiryDate: '2027-02-19',
        status: 'Open',
      },
    ],
    metadata: {
      pageNumber: 1,
      pageSize: 25,
      totalCount: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  } satisfies PaginatedListOfOutputContractSummaryResponse;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([routePrefix(ROUTES_REGISTRY.supplies, OUTPUT_CONTRACTS_ROUTES)]),
      provideTranslateService({ lang: 'en' }),
      {
        provide: AuthService,
        useValue: { sessionState: () => 'authenticated', role: () => 'CooperativeRepresentative' },
      },
      {
        provide: OutputContractsService,
        useValue: { listContracts: vi.fn().mockResolvedValue(page) },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(ROUTE_LINKS.outputContracts.router, ContractList);
  await harness.fixture.whenStable();

  const row = harness.routeNativeElement?.querySelector<HTMLTableRowElement>('app-table tbody tr');
  const [link, button] = row?.querySelectorAll('a') ?? [];
  if (!row || !link || !button) throw new Error('Missing output contract row links');

  expect(link.textContent?.trim()).toBe('Contract 1');
  for (const target of [link, button])
    expect(target.getAttribute('href')).toBe(
      ROUTE_LINKS.outputContractDetail.router.replace(':id', contractId),
    );
  expect(link.tabIndex).toBe(0);
  expect(
    [row, ...row.querySelectorAll<HTMLElement>('a, button, [tabindex]')].filter(
      (control) => control.tabIndex >= 0,
    ),
  ).toEqual([link]);
  expect(row.textContent).toContain('19/12/2026');
  expect(row.textContent).toContain('19/02/2027');
});

describe('finding a contract', () => {
  const listContracts = vi.fn<OutputContractsService['listContracts']>();
  const toast = vi.fn();
  const empty = {
    items: [],
    metadata: {
      pageNumber: 1,
      pageSize: 25,
      totalCount: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  } satisfies PaginatedListOfOutputContractSummaryResponse;

  beforeEach(() => {
    vi.resetAllMocks();
    listContracts.mockResolvedValue(empty);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'supplies/output-contracts/:id', component: OtherPage },
          routePrefix(ROUTES_REGISTRY.supplies, [
            { path: 'output-contracts', component: ContractList },
          ]),
        ]),
        provideTranslateService({ lang: 'en' }),
        { provide: ModalActionToastService, useValue: { show: toast } },
        { provide: OutputContractsService, useValue: { listContracts } },
      ],
    });
  });

  it('keeps the filters in the address and sends them from the first page', async () => {
    const harness = await RouterTestingHarness.create();
    const list = await harness.navigateByUrl(
      '/supplies/output-contracts?PageNumber=3&PageSize=50',
      ContractList,
    );
    expect(listContracts).toHaveBeenLastCalledWith({ pageNumber: 3, pageSize: 50 });
    await list['filter']({
      values: { searchTerm: '  HD-01 ', status: 'Open', signed: ['2026-12-01', null] },
      sort: null,
    });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(
      '/supplies/output-contracts?PageSize=50&SearchTerm=HD-01&Status=Open&SignedFrom=2026-12-01',
    );
    expect(listContracts).toHaveBeenLastCalledWith({
      pageNumber: 1,
      pageSize: 50,
      searchTerm: 'HD-01',
      status: 'Open',
      signedFrom: '2026-12-01',
    });
    const root = harness.routeNativeElement;
    expect(root?.textContent).toContain('No matching contracts.');
    expect(root?.textContent).toContain('Change the filters or press Reset to see every contract.');
    expect(root?.querySelector('.app-pagination-footer')).toBeNull();
    expect(root?.querySelector<HTMLInputElement>('#contract-search')?.value).toBe('HD-01');
    await list['resetFilters']();
    await harness.fixture.whenStable();
    expect(listContracts).toHaveBeenLastCalledWith({ pageNumber: 1, pageSize: 50 });
    expect(root?.textContent).toContain('No output contracts yet.');
    expect(root?.textContent).not.toContain('Change the filters');
  });

  it.each(['Status=Draft', 'SignedFrom=2026-13-01', 'SignedFrom=2026-12-02&SignedTo=2026-12-01'])(
    'asks to reset a hand-written address with %s',
    async (query) => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/supplies/output-contracts?' + query, ContractList);
      await harness.fixture.whenStable();
      expect(listContracts).not.toHaveBeenCalled();
      expect(harness.routeNativeElement?.textContent).toContain('Invalid list filters.');
    },
  );

  it('confirms a new contract and opens it, where its next step is', async () => {
    const harness = await RouterTestingHarness.create();
    const list = await harness.navigateByUrl('/supplies/output-contracts', ContractList);
    const id = '11111111-1111-4111-8111-111111111111';
    await list['onContractCreated'](id);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'Contract created.', severity: 'success' }),
    );
    expect(TestBed.inject(Router).url).toBe('/supplies/output-contracts/' + id);
  });
});
