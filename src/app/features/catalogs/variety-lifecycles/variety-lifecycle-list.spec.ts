import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ProtocolLifecycleStatus } from '@api/models/protocol-lifecycle-status';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { VarietyLifecycleSummaryResponse as VarietyLifecycleSummaryDto } from '@api/models/variety-lifecycle-summary-response';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { onTestFinished } from 'vitest';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import {
  LookupCollectionState,
  VarietyLifecycleFailure,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import {
  VarietyLifecycleListQuery,
  VarietyLifecycleService,
} from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { VarietyLifecycleList } from './variety-lifecycle-list';

const VARIETY_ID = '11111111-1111-4111-8111-111111111111';
const LIFECYCLE_ID = '22222222-2222-4222-8222-222222222222';

describe('VarietyLifecycleList', () => {
  let fixture: ComponentFixture<VarietyLifecycleList>;
  let orchardState: ReturnType<typeof signal<InventoryOrchardState>>;
  let orchardName: ReturnType<typeof signal<string>>;
  let items: ReturnType<typeof signal<VarietyLifecycleSummaryDto[]>>;
  let totalCount: ReturnType<typeof signal<number>>;
  let pageIndex: ReturnType<typeof signal<number>>;
  let pageSize: ReturnType<typeof signal<12 | 25 | 50>>;
  let selectedVarietyId: ReturnType<typeof signal<string | null>>;
  let appliedStatus: ReturnType<typeof signal<ProtocolLifecycleStatus | null>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let loadError: ReturnType<typeof signal<VarietyLifecycleFailure | null>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let initSpy: ReturnType<typeof vi.fn>;
  let applyListQuerySpy: ReturnType<typeof vi.fn>;
  let getCurrentByVarietySpy: ReturnType<typeof vi.fn>;
  let retryContextSpy: ReturnType<typeof vi.fn>;
  let loadSpy: ReturnType<typeof vi.fn>;
  let reloadVarietiesSpy: ReturnType<typeof vi.fn>;
  let currentRole: ReturnType<typeof signal<'OrchardOwner' | 'CooperativeRepresentative'>>;

  /**
   * Finds a visible page action by its text.
   *
   * @param label - The exact button text.
   * @returns {HTMLButtonElement} The matching button.
   */
  function button(label: string): HTMLButtonElement {
    const root: HTMLElement = fixture.nativeElement;
    const action = Array.from(root.querySelectorAll('button')).find(
      (element) => element.textContent?.trim() === label,
    );
    if (!action) throw new Error(`Missing action: ${label}`);
    return action;
  }

  /**
   * Finds the shared Select combobox for a field.
   *
   * @param key - A shared filter field key.
   * @returns {HTMLElement} The matching combobox.
   */
  function combobox(key: string): HTMLElement {
    const root: HTMLElement = fixture.nativeElement;
    const control = root.querySelector<HTMLElement>(`[role="combobox"][id$="-${key}"]`);
    if (!control) throw new Error(`Missing combobox: ${key}`);
    return control;
  }

  /**
   * Opens a PrimeNG Select and clicks an option in the body-appended overlay.
   *
   * @param key - The filter field key.
   * @param label - The exact option label.
   * @returns {Promise<void>} Resolves after the draft updates.
   */
  async function selectOption(key: string, label: string): Promise<void> {
    const control = combobox(key);
    control.click();
    await fixture.whenStable();
    const list = document.getElementById(control.getAttribute('aria-controls') ?? '');
    const option = Array.from(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? []).find(
      (element) => element.getAttribute('aria-label') === label,
    );
    if (!option) throw new Error(`Missing option: ${label}`);
    option.click();
    await fixture.whenStable();
  }

  /**
   * Clears the selected value through the PrimeNG Select clear icon.
   *
   * @param key - The filter field key.
   */
  function clearSelection(key: string): void {
    const clear = combobox(key).closest('p-select')?.querySelector('[data-pc-section="clearicon"]');
    if (!clear) throw new Error(`Missing clear control: ${key}`);
    clear.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }

  beforeEach(async () => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
    orchardState = signal<InventoryOrchardState>('ready');
    orchardName = signal('Sun Orchard');
    orchardId = signal<string | null>('orch-1');
    items = signal<VarietyLifecycleSummaryDto[]>([
      {
        id: LIFECYCLE_ID,
        varietyId: VARIETY_ID,
        varietyName: 'Ri6 Durian',
        fruitTypeName: 'Durian',
        currentVersion: 2,
        effectiveDate: '2026-11-20',
        stageCount: 4,
        rowVersion: 'rv-1',
      },
    ]);
    totalCount = signal(1);
    pageIndex = signal(0);
    pageSize = signal<12 | 25 | 50>(12);
    selectedVarietyId = signal<string | null>(null);
    appliedStatus = signal<ProtocolLifecycleStatus | null>(null);
    loading = signal(false);
    loadError = signal<VarietyLifecycleFailure | null>(null);
    varieties = signal<LookupCollectionState<VarietyLookupOption>>({
      options: [
        {
          id: VARIETY_ID,
          name: 'Ri6 Durian',
          fruitTypeName: 'Durian',
          label: 'Ri6 Durian (Durian)',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    const restoreQuery = async (query: VarietyLifecycleListQuery) => {
      selectedVarietyId.set(query.varietyId);
      appliedStatus.set(query.status);
      pageIndex.set(query.pageIndex);
      pageSize.set(query.pageSize);
    };
    initSpy = vi.fn(restoreQuery);
    applyListQuerySpy = vi.fn(restoreQuery);
    getCurrentByVarietySpy = vi.fn();
    retryContextSpy = vi.fn().mockResolvedValue(undefined);
    loadSpy = vi.fn().mockResolvedValue(undefined);
    reloadVarietiesSpy = vi.fn().mockResolvedValue(undefined);
    currentRole = signal('OrchardOwner');

    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleList],
      providers: [
        provideRouter([
          { path: 'catalogs/variety-lifecycles', component: VarietyLifecycleList },
          { path: 'vietgap-governance/variety-lifecycles', component: VarietyLifecycleList },
        ]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole,
          },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            orchardState,
            orchardName,
            orchardId,
            items,
            totalCount,
            pageIndex,
            pageSize,
            selectedVarietyId,
            appliedStatus,
            loading,
            loadError,
            varieties,
            init: initSpy,
            applyListQuery: applyListQuerySpy,
            getCurrentByVariety: getCurrentByVarietySpy,
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            loadProtocolProducts: vi.fn().mockResolvedValue([]),
            loadProtocolOrchards: vi.fn().mockResolvedValue([]),
            getById: vi.fn().mockResolvedValue({
              ok: true,
              value: { id: LIFECYCLE_ID, isCurrent: true, stages: [] },
            }),
            getVersions: vi.fn().mockResolvedValue({ ok: true, value: [] }),
            retryContext: retryContextSpy,
            load: loadSpy,
            reloadVarieties: reloadVarietiesSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VarietyLifecycleList);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('calls service.init() and renders lifecycle table rows with a formatted calendar date', async () => {
    await fixture.whenStable();

    expect(initSpy).toHaveBeenCalledTimes(1);
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Variety lifecycles — Sun Orchard');
    expect(text).toContain('Ri6 Durian');
    expect(text).toContain('Durian');
    expect(text).toContain('v2');
    expect(text).toContain('20/11/2026');
  });

  it('shows a translated eye action on hover and opens the selected row', async () => {
    const secondId = '33333333-3333-4333-8333-333333333333';
    items.update((rows) => [...rows, { id: secondId, varietyName: 'Other variety' }]);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { 'View details': 'Inspect protocol' });
    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const actions = root.querySelectorAll<HTMLButtonElement>('app-table tbody tr button');
    expect(actions).toHaveLength(2);
    const action = actions[1];
    expect(action.textContent?.trim()).toBe('');
    expect(action.querySelector('.pi-eye')).not.toBeNull();
    expect(action.getAttribute('aria-label')).toBe('Inspect protocol');
    expect(action.tabIndex).toBe(0);

    const trigger = action.closest('p-button');
    trigger?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe('Inspect protocol');
    trigger?.dispatchEvent(new MouseEvent('mouseleave'));
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();

    action.click();
    expect(fixture.componentInstance['detailLifecycleId']()).toBe(secondId);
  });

  it('applies and clears cooperative status and derives the empty state from applied values', async () => {
    currentRole.set('CooperativeRepresentative');
    items.set([]);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const status = combobox('status');
    const label = document.getElementById(status.getAttribute('aria-labelledby') ?? '');
    expect(label?.textContent?.trim()).toBe('Protocol status');
    expect(status.textContent?.trim()).toBe('All statuses');

    status.click();
    await fixture.whenStable();
    const list = document.getElementById(status.getAttribute('aria-controls') ?? '');
    const options = Array.from(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    expect(options.map((option) => option.getAttribute('aria-label'))).toEqual([
      'All statuses',
      'Draft',
      'Published',
      'Superseded',
      'Retired',
    ]);
    options[1].click();
    await fixture.whenStable();
    expect(applyListQuerySpy).not.toHaveBeenCalled();
    expect(root.textContent).toContain('No variety lifecycles yet');
    button('Apply').click();
    await fixture.whenStable();
    expect(applyListQuerySpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ varietyId: null, status: 'Draft' }),
    );
    expect(root.textContent).toContain('No matching records found.');
    clearSelection('status');
    await fixture.whenStable();
    expect(root.textContent).toContain('No matching records found.');
    button('Apply').click();
    await fixture.whenStable();
    expect(applyListQuerySpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ varietyId: null, status: null }),
    );
    expect(combobox('status').textContent?.trim()).toBe('All statuses');

    await selectOption('status', 'Draft');
    button('Apply').click();
    await fixture.whenStable();
    const emptyCell = root.querySelector('app-table tbody td[colspan="8"]');
    expect(emptyCell?.textContent).toContain('No matching records found.');
    expect(emptyCell?.querySelector('button')).toBeNull();
    button('Reset').click();
    await fixture.whenStable();
    expect(applyListQuerySpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ varietyId: null, status: null }),
    );
    expect(combobox('status').textContent?.trim()).toBe('All statuses');
  });

  it('keeps the cooperative empty row informational and resets both filters from the filter panel', async () => {
    currentRole.set('CooperativeRepresentative');
    const unfilteredRows = items();
    items.set([]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;

    await selectOption('varietyId', 'Ri6 Durian (Durian)');
    await selectOption('status', 'Draft');
    button('Apply').click();
    await fixture.whenStable();
    expect(applyListQuerySpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ varietyId: VARIETY_ID, status: 'Draft' }),
    );
    const emptyCell = root.querySelector('app-table tbody td[colspan="8"]');
    expect(emptyCell?.textContent).toContain('No matching records found.');
    expect(emptyCell?.querySelector('button')).toBeNull();
    const reset = button('Reset');
    expect(reset.closest('app-filter')).not.toBeNull();
    expect(reset.disabled).toBe(false);
    reset.click();
    await fixture.whenStable();
    expect(applyListQuerySpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ varietyId: null, status: null, pageIndex: 0 }),
    );
    expect(combobox('varietyId').textContent?.trim()).toBe('All varieties');
    expect(combobox('status').textContent?.trim()).toBe('All statuses');
    items.set(unfilteredRows);
    await fixture.whenStable();
    expect(root.querySelector('app-table tbody')?.textContent).toContain('Ri6 Durian');
  });

  it.each(['OrchardOwner', 'CooperativeRepresentative'] as const)(
    'keeps one table through loading, refetch, empty, and recovered data for %s',
    async (role) => {
      currentRole.set(role);
      orchardState.set('loading');
      const initialRows = items();
      items.set([]);
      await fixture.whenStable();

      const root: HTMLElement = fixture.nativeElement;
      const table = root.querySelector('app-table table');
      const header = table?.querySelector('thead');
      expect(table?.getAttribute('aria-busy')).toBe('true');
      expect(header?.querySelectorAll('th')).toHaveLength(8);
      expect(table?.querySelectorAll('tbody tr')).toHaveLength(5);
      expect(table?.querySelectorAll('tbody tr:first-child p-skeleton')).toHaveLength(8);
      expect(root.querySelector('app-table [data-pc-section="loading"]')).toBeNull();
      expect(root.querySelector('app-table tbody td[colspan]')).toBeNull();

      orchardState.set('ready');
      items.set(initialRows);
      await fixture.whenStable();
      expect(root.querySelector('app-table table')).toBe(table);
      expect(table?.getAttribute('aria-busy')).toBe('false');
      expect(table?.querySelector('tbody')?.textContent).toContain('Ri6 Durian');

      loading.set(true);
      pageIndex.set(1);
      await fixture.whenStable();
      expect(table?.querySelector('thead')).toBe(header);
      expect(table?.querySelectorAll('tbody p-skeleton')).toHaveLength(40);
      expect(table?.querySelector('tbody')?.textContent).not.toContain('Ri6 Durian');
      expect(table?.querySelector('tbody button')).toBeNull();

      loading.set(false);
      items.set([]);
      await fixture.whenStable();
      expect(table?.querySelector('tbody td[colspan="8"]')?.textContent?.trim()).toBe(
        'No variety lifecycles yet',
      );
      expect(table?.querySelector('tbody td[colspan="8"] button')).toBeNull();
      expect(root.querySelectorAll('h1')).toHaveLength(1);
      const createButtons = Array.from(root.querySelectorAll('button')).filter(
        (element) => element.textContent?.trim() === 'Create lifecycle template',
      );
      expect(createButtons).toHaveLength(role === 'CooperativeRepresentative' ? 1 : 0);

      items.set(initialRows.slice());
      await fixture.whenStable();
      expect(table?.querySelector('tbody td.app-table-ordinal')?.textContent?.trim()).toBe('13');
      expect(table?.querySelector('tbody button')?.getAttribute('aria-label')).toBe('View details');
    },
  );

  it('renders context states (noOrchard, orchardNotFound, orchardError, listError, empty, emptyFiltered)', async () => {
    orchardState.set('noOrchard');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No orchard assigned yet');

    orchardState.set('orchardNotFound');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Orchard not found');

    orchardState.set('error');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load your orchard");

    orchardState.set('ready');
    loading.set(true);
    items.set([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('p-skeleton')).toBeTruthy();

    loading.set(false);
    loadError.set({
      kind: 'error',
      messageKey: 'Could not connect to server. Please check your network connection.',
      traceId: 'trace-list-1',
      rootFieldErrors: {},
      nodeErrors: {},
      unmappedErrors: [],
      uncertain: true,
    });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('trace-list-1');
    button('Try again').click();
    expect(loadSpy).toHaveBeenCalledOnce();

    loadError.set(null);
    items.set([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No variety lifecycles yet');

    selectedVarietyId.set(VARIETY_ID);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(
      'No lifecycle templates match the selected variety',
    );
  });

  it('applies only variety for the owner and resets it from the filter panel when the table is empty', async () => {
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[role="combobox"][id$="-status"]')).toBeNull();
    expect(root.querySelector('p-popover')).toBeNull();
    await selectOption('varietyId', 'Ri6 Durian (Durian)');
    expect(applyListQuerySpy).not.toHaveBeenCalled();
    button('Apply').click();
    expect(applyListQuerySpy).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ varietyId: VARIETY_ID, status: null }),
    );
    applyListQuerySpy.mockClear();
    fixture.componentInstance['onFilterApply']({
      values: { varietyId: VARIETY_ID, status: 'Draft' },
      sort: null,
    });
    expect(applyListQuerySpy).not.toHaveBeenCalled();
    expect(loadSpy).toHaveBeenCalledOnce();
    items.set([]);
    await fixture.whenStable();
    const emptyMessage = root.querySelector('app-table tbody td[colspan="8"]');
    expect(emptyMessage?.textContent).toContain(
      'No lifecycle templates match the selected variety',
    );
    expect(emptyMessage?.querySelector('button')).toBeNull();
    const reset = button('Reset');
    expect(reset.closest('app-filter')).not.toBeNull();
    reset.click();
    await fixture.whenStable();
    expect(applyListQuerySpy).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ varietyId: null, status: null }),
    );
    expect(combobox('varietyId').textContent?.trim()).toBe('All varieties');
    expect(button('Open current version').disabled).toBe(true);
  });

  it('shows variety lookup loading, failure, retry, and the recovered truncated options', async () => {
    const loaded = varieties();
    varieties.set({ ...loaded, options: [], failed: true, loaded: false });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load varieties list.");
    button('Try again').click();
    expect(reloadVarietiesSpy).toHaveBeenCalledOnce();
    expect(loadSpy).not.toHaveBeenCalled();
    expect(applyListQuerySpy).not.toHaveBeenCalled();

    varieties.set({ ...loaded, options: [], loading: true, loaded: false });
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-pc-section="loadingicon"]')).toBeTruthy();
    varieties.set({ ...loaded, truncated: true });
    await fixture.whenStable();
    expect(root.textContent).toContain('Only the first 100 active varieties are listed.');
    await selectOption('varietyId', 'Ri6 Durian (Durian)');
    expect(button('Open current version').disabled).toBe(false);
  });

  it('opens a fresh stage tree when the cooperative reopens the create modal', async () => {
    currentRole.set('CooperativeRepresentative');
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const initialUrl = TestBed.inject(Router).url;
    expect(root.querySelector('app-variety-lifecycle-create')).toBeNull();

    button('Create lifecycle template').click();
    await fixture.whenStable();

    expect(root.querySelector('[role="dialog"] app-variety-lifecycle-create form')).toBeTruthy();
    expect(root.querySelector('app-variety-lifecycle-create [data-growth-stage-uid]')).toBeNull();
    expect(TestBed.inject(Router).url).toBe(initialUrl);

    button('Add growth stage').click();
    await fixture.whenStable();
    expect(root.querySelector('app-variety-lifecycle-create [data-growth-stage-uid]')).toBeTruthy();

    button('Cancel').click();
    await fixture.whenStable();
    button('Stay on page').click();
    await fixture.whenStable();
    expect(root.querySelector('app-variety-lifecycle-create [data-growth-stage-uid]')).toBeTruthy();

    button('Cancel').click();
    await fixture.whenStable();
    button('Discard and leave').click();
    await fixture.whenStable();
    expect(root.querySelector('app-variety-lifecycle-create')).toBeNull();

    button('Create lifecycle template').click();
    await fixture.whenStable();
    expect(root.querySelector('[role="dialog"] app-variety-lifecycle-create form')).toBeTruthy();
    expect(root.querySelector('app-variety-lifecycle-create [data-growth-stage-uid]')).toBeNull();

    button('Cancel').click();
    await fixture.whenStable();
    expect(root.querySelector('app-variety-lifecycle-create')).toBeNull();
  });

  it('confirms unsaved edits when the cooperative closes the create modal from its header', async () => {
    currentRole.set('CooperativeRepresentative');
    await fixture.whenStable();
    button('Create lifecycle template').click();
    await fixture.whenStable();
    button('Add growth stage').click();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const close = root.querySelector<HTMLButtonElement>(
      '[role="dialog"] button[aria-label="Close"]',
    );
    if (!close) throw new Error('The create modal header close button is missing');
    close.click();
    await fixture.whenStable();
    button('Stay on page').click();
    await fixture.whenStable();
    expect(root.querySelector('app-variety-lifecycle-create [data-growth-stage-uid]')).toBeTruthy();

    close.click();
    await fixture.whenStable();
    button('Discard and leave').click();
    await fixture.whenStable();
    expect(root.querySelector('app-variety-lifecycle-create')).toBeNull();
  });

  it('opens the detail modal for a current lifecycle and allows creation for a missing variety only as cooperative', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    expect(button('Open current version').disabled).toBe(true);
    await selectOption('varietyId', 'Ri6 Durian (Durian)');
    const openCurrentBtn = button('Open current version');
    expect(openCurrentBtn.disabled).toBe(false);
    expect(getCurrentByVarietySpy).not.toHaveBeenCalled();
    expect(applyListQuerySpy).not.toHaveBeenCalled();
    expect(comp['detailLifecycleId']()).toBeNull();

    const detailDto: VarietyLifecycleDetailDto = { id: LIFECYCLE_ID, isCurrent: true };
    getCurrentByVarietySpy.mockResolvedValueOnce({ ok: true, value: detailDto });

    openCurrentBtn.click();
    await fixture.whenStable();
    expect(getCurrentByVarietySpy).toHaveBeenCalledExactlyOnceWith(
      VARIETY_ID,
      expect.any(Function),
    );
    expect(comp['detailLifecycleId']()).toBe(LIFECYCLE_ID);

    comp['detailLifecycleId'].set(null);
    await fixture.whenStable();

    getCurrentByVarietySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'notFound',
        messageKey: 'Variety lifecycle template was not found.',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    openCurrentBtn.click();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'This variety does not have an active lifecycle template yet.',
    );
    const createForVarietyBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Create template for this variety'));
    expect(createForVarietyBtn).toBeUndefined();

    currentRole.set('CooperativeRepresentative');
    getCurrentByVarietySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'notFound',
        messageKey: 'Variety lifecycle template was not found.',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await fixture.whenStable();
    openCurrentBtn.click();
    await fixture.whenStable();
    button('Create template for this variety').click();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#create-varietyId')?.textContent).toContain('Ri6 Durian');
  });

  it.each(['clear', 'reset', 'change orchard'])(
    'ignores a pending current-version result after %s',
    async (action) => {
      await fixture.whenStable();
      await selectOption('varietyId', 'Ri6 Durian (Durian)');
      let resolveLookup:
        ((result: { ok: true; value: VarietyLifecycleDetailDto }) => void) | undefined;
      const response = new Promise<{ ok: true; value: VarietyLifecycleDetailDto }>((resolve) => {
        resolveLookup = resolve;
      });
      getCurrentByVarietySpy.mockReturnValueOnce(response);
      button('Open current version').click();
      await fixture.whenStable();

      if (action === 'clear') {
        clearSelection('varietyId');
      } else if (action === 'reset') {
        button('Reset').click();
      } else {
        orchardId.set('orch-2');
      }
      await fixture.whenStable();
      expect(combobox('varietyId').textContent?.trim()).toBe('All varieties');
      expect(button('Open current version').disabled).toBe(true);
      if (action === 'reset') {
        expect(loadSpy).toHaveBeenCalledOnce();
      } else {
        expect(loadSpy).not.toHaveBeenCalled();
      }
      expect(applyListQuerySpy).not.toHaveBeenCalled();

      if (!resolveLookup) throw new Error('Missing lookup resolver');
      resolveLookup({ ok: true, value: { id: LIFECYCLE_ID } });
      await fixture.whenStable();
      expect(fixture.componentInstance['detailLifecycleId']()).toBeNull();
    },
  );

  it('restores a cooperative deep link and restores the applied filters after route query changes', async () => {
    currentRole.set('CooperativeRepresentative');
    totalCount.set(125);
    const harness = await RouterTestingHarness.create();
    const route = '/vietgap-governance/variety-lifecycles';
    await harness.navigateByUrl(
      `${route}?Status=Published&VarietyId=${VARIETY_ID}&PageNumber=3&PageSize=25&Other=1#records`,
      VarietyLifecycleList,
    );
    expect(initSpy).toHaveBeenLastCalledWith({
      varietyId: VARIETY_ID,
      status: 'Published',
      pageIndex: 2,
      pageSize: 25,
    });

    const root = harness.routeNativeElement;
    expect(root?.querySelector('[role="combobox"][id$="-varietyId"]')?.textContent?.trim()).toBe(
      'Ri6 Durian (Durian)',
    );
    expect(root?.querySelector('[role="combobox"][id$="-status"]')?.textContent?.trim()).toBe(
      'Published',
    );
    root?.querySelector<HTMLButtonElement>('button.p-paginator-next')?.click();
    await harness.fixture.whenStable();
    const currentUrl = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url);
    expect(currentUrl.queryParamMap.get('PageNumber')).toBe('4');
    expect(currentUrl.queryParamMap.get('Other')).toBe('1');
    expect(currentUrl.fragment).toBe('records');

    const reset = Array.from(
      root?.querySelectorAll<HTMLButtonElement>('app-filter button') ?? [],
    ).find((action) => action.textContent?.trim() === 'Reset');
    expect(reset).toBeDefined();
    reset?.click();
    await harness.fixture.whenStable();
    const resetUrl = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url);
    expect(resetUrl.queryParams).toEqual({ PageSize: '25', Other: '1' });
    expect(resetUrl.fragment).toBe('records');

    await harness.navigateByUrl(
      `${route}?Status=Draft&PageNumber=invalid&PageSize=65535`,
      VarietyLifecycleList,
    );
    expect(applyListQuerySpy).toHaveBeenLastCalledWith({
      varietyId: null,
      status: 'Draft',
      pageIndex: 0,
      pageSize: 12,
    });
    expect(root?.querySelector('[role="combobox"][id$="-status"]')?.textContent?.trim()).toBe(
      'Draft',
    );
  });

  it('ignores a cooperative-only status on an owner deep link', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(
      `/catalogs/variety-lifecycles?Status=Draft&VarietyId=${VARIETY_ID}&PageNumber=2&PageSize=50`,
      VarietyLifecycleList,
    );
    expect(initSpy).toHaveBeenLastCalledWith({
      varietyId: VARIETY_ID,
      status: null,
      pageIndex: 1,
      pageSize: 50,
    });
    expect(
      harness.routeNativeElement?.querySelector('[role="combobox"][id$="-status"]'),
    ).toBeNull();

    const reset = Array.from(
      harness.routeNativeElement?.querySelectorAll<HTMLButtonElement>('app-filter button') ?? [],
    ).find((action) => action.textContent?.trim() === 'Reset');
    expect(reset).toBeDefined();
    reset?.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/catalogs/variety-lifecycles?PageSize=50');
  });
});
