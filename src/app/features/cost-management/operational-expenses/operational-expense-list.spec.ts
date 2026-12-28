import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationalExpenseResponse as OperationalExpenseDto } from '@api/models/operational-expense-response';
import { FilterApplyPayload } from '@shared/components/app-filter/models/filter.model';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import {
  CROP_SEASON_STATUS_LABELS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_LINK_TYPE_LABELS,
  OPERATIONAL_EXPENSE_DEFAULT_FILTER,
} from '@core/operational-expenses/constants/operational-expense.constants';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import {
  OperationalExpenseFilter,
  ParsedOperationalExpenseError,
} from '@core/operational-expenses/models/operational-expense.model';
import { OperationalExpenseDetail } from './components/operational-expense-detail';
import { OperationalExpenseDialog } from './components/operational-expense-dialog';
import {
  ExpenseLookupState,
  OperationalExpenseLookupService,
} from '@core/operational-expenses/services/operational-expense-lookup.service';
import { OperationalExpenseService } from './services/operational-expense.service';
import { OPERATIONAL_EXPENSE_ERROR_MESSAGES } from './utils/operational-expense-error.util';
import { OperationalExpenseList } from './operational-expense-list';

registerLocaleData(localeVi, 'vi');

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}
interface PathModule {
  resolve: (...paths: string[]) => string;
}
interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}
declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');
const viContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/vi.json'), 'utf-8');
const viCatalog: Record<string, string> = JSON.parse(viContent);

/**
 * Creates an OperationalExpenseDto fixture with sensible defaults and optional overrides.
 *
 * @param overrides - Partial fields to override on the base expense.
 * @returns {OperationalExpenseDto} The constructed fixture.
 */
function makeExpense(overrides: Partial<OperationalExpenseDto> = {}): OperationalExpenseDto {
  const base: OperationalExpenseDto = {
    id: 'exp-001',
    expenseDate: '2026-11-12',
    amount: 500000,
    category: 'Transport',
    note: 'Chi phí vận chuyển',
    relatedCareTaskId: null,
    relatedCareTaskType: null,
    relatedCareTaskExecutionDate: null,
    relatedZoneId: null,
    relatedZoneName: null,
    relatedCropSeasonId: null,
    relatedCropSeasonName: null,
    rowVersion: 'AAAAAAAAB9A=',
  };
  return { ...base, ...overrides };
}

describe('OperationalExpenseList', () => {
  let fixture: ComponentFixture<OperationalExpenseList>;
  let translate: TranslateService;

  let mockItems: WritableSignal<OperationalExpenseDto[]>;
  let mockTotalCount: WritableSignal<number>;
  let mockPageIndex: WritableSignal<number>;
  let mockPageSize: WritableSignal<PageSize>;
  let mockFilter: WritableSignal<OperationalExpenseFilter>;
  let mockLoading: WritableSignal<boolean>;
  let mockLoadError: WritableSignal<ParsedOperationalExpenseError | null>;
  let mockFilterError: WritableSignal<string | null>;
  let mockOrchardState: WritableSignal<InventoryOrchardState>;
  let mockOrchardName: WritableSignal<string>;

  let fakeService: {
    items: WritableSignal<OperationalExpenseDto[]>;
    totalCount: WritableSignal<number>;
    pageIndex: WritableSignal<number>;
    pageSize: WritableSignal<PageSize>;
    filter: WritableSignal<OperationalExpenseFilter>;
    loading: WritableSignal<boolean>;
    loadError: WritableSignal<ParsedOperationalExpenseError | null>;
    filterError: WritableSignal<string | null>;
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: WritableSignal<string>;
    ownerScope: OperationalExpenseService['ownerScope'];
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
    setFilter: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
    saving: WritableSignal<boolean>;
    getById: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockItems = signal<OperationalExpenseDto[]>([]);
    mockTotalCount = signal<number>(0);
    mockPageIndex = signal<number>(0);
    mockPageSize = signal<PageSize>(12);
    mockFilter = signal<OperationalExpenseFilter>({ ...OPERATIONAL_EXPENSE_DEFAULT_FILTER });
    mockLoading = signal<boolean>(false);
    mockLoadError = signal<ParsedOperationalExpenseError | null>(null);
    mockFilterError = signal<string | null>(null);
    mockOrchardState = signal<InventoryOrchardState>('ready');
    mockOrchardName = signal<string>('Vườn Bưởi Ba Tri');

    fakeService = {
      items: mockItems,
      totalCount: mockTotalCount,
      pageIndex: mockPageIndex,
      pageSize: mockPageSize,
      filter: mockFilter,
      loading: mockLoading,
      loadError: mockLoadError,
      filterError: mockFilterError,
      orchardState: mockOrchardState,
      orchardName: mockOrchardName,
      ownerScope: signal({ orchardId: '44444444-4444-4444-8444-444444444444', epoch: 1 }),
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      load: vi.fn().mockResolvedValue(undefined),
      setFilter: vi.fn().mockImplementation((f: OperationalExpenseFilter) => {
        mockFilter.set(f);
        return Promise.resolve();
      }),
      setPage: vi.fn().mockImplementation((e: PageChangeEvent) => {
        mockPageIndex.set(e.pageIndex);
        if (isValidPageSize(e.pageSize)) {
          mockPageSize.set(e.pageSize);
        }
        return Promise.resolve();
      }),
      saving: signal<boolean>(false),
      getById: vi.fn().mockResolvedValue({
        ok: false,
        error: { kind: 'discarded', status: -1, fieldErrors: {}, formErrors: [] },
      }),
      create: vi.fn(),
    };

    const lookupStub = {
      zones: signal<ExpenseLookupState>({
        options: [],
        loading: false,
        failed: false,
        truncated: false,
        loaded: false,
      }),
      cropSeasons: signal<ExpenseLookupState>({
        options: [],
        loading: false,
        failed: false,
        truncated: false,
        loaded: false,
      }),
      careTasks: signal<ExpenseLookupState>({
        options: [],
        loading: false,
        failed: false,
        truncated: false,
        loaded: false,
      }),
      ensureZones: vi.fn().mockResolvedValue(undefined),
      reloadZones: vi.fn().mockResolvedValue(undefined),
      ensureCropSeasons: vi.fn().mockResolvedValue(undefined),
      reloadCropSeasons: vi.fn().mockResolvedValue(undefined),
      loadCareTasks: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [OperationalExpenseList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: OperationalExpenseService, useValue: fakeService },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    })
      .overrideComponent(OperationalExpenseDialog, {
        set: {
          providers: [{ provide: OperationalExpenseLookupService, useValue: lookupStub }],
        },
      })
      .compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(OperationalExpenseList);
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.querySelectorAll('.p-confirmdialog, .p-dialog, .p-tooltip').forEach((el) => {
      el.remove();
    });
  });

  it('calls init on start', () => {
    fixture.detectChanges();
    expect(fakeService.init).toHaveBeenCalled();
  });

  it('separates pending orchard context from list loading and keeps one create action', async () => {
    const host: HTMLElement = fixture.nativeElement;
    /**
     * Finds all expense creation buttons in the page.
     * @returns {HTMLButtonElement[]} Matching buttons, including any outside the filter.
     */
    const createButtons = (): HTMLButtonElement[] =>
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === viCatalog['Record expense'],
      );

    mockOrchardState.set('loading');
    await fixture.whenStable();
    expect(host.querySelectorAll('p-skeleton')).toHaveLength(5);
    expect(host.querySelector('app-table')).toBeNull();
    expect(createButtons()).toHaveLength(0);

    mockOrchardState.set('ready');
    mockLoading.set(true);
    await fixture.whenStable();
    const table = host.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain(viCatalog['No operational expenses yet']);
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
    expect(createButtons()[0]?.type).toBe('button');

    mockLoading.set(false);
    await fixture.whenStable();
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['No operational expenses yet'],
    );
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
  });

  it('shows no-orchard, orchard-not-found and orchard-error states', async () => {
    mockOrchardState.set('noOrchard');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No orchard assigned yet']);

    mockOrchardState.set('orchardNotFound');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Orchard not found']);

    mockOrchardState.set('error');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load your orchard"]);

    const buttons = fixture.debugElement.queryAll(By.directive(Button));
    const retryBtn = buttons.find((btn) =>
      btn.nativeElement.textContent?.includes(viCatalog['Try again']),
    );
    expect(retryBtn).toBeDefined();
    const nativeBtn = retryBtn?.nativeElement.querySelector('button');
    if (nativeBtn) {
      nativeBtn.click();
    } else {
      retryBtn?.nativeElement.click();
    }
    expect(fakeService.retryContext).toHaveBeenCalled();
  });

  it('shows the translated list error and retries the load', async () => {
    mockOrchardState.set('ready');
    const mockError: ParsedOperationalExpenseError = {
      kind: 'network',
      status: 0,
      traceId: 'tr-op-exp-999',
      fieldErrors: {},
      formErrors: [],
    };
    mockLoadError.set(mockError);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain(viCatalog["Couldn't load the expense list"]);
    expect(fixture.nativeElement.outerHTML).not.toContain('tr-op-exp-999');

    const buttons = fixture.debugElement.queryAll(By.directive(Button));
    const retryBtn = buttons.find((btn) =>
      btn.nativeElement.textContent?.includes(viCatalog['Try again']),
    );
    expect(retryBtn).toBeDefined();
    const nativeBtn = retryBtn?.nativeElement.querySelector('button');
    if (nativeBtn) {
      nativeBtn.click();
    } else {
      retryBtn?.nativeElement.click();
    }
    await fixture.whenStable();
    expect(fakeService.load).toHaveBeenCalled();
  });

  it('shows the empty state without filters and the filtered empty state with a clear button', async () => {
    mockOrchardState.set('ready');
    mockFilter.set({ ...OPERATIONAL_EXPENSE_DEFAULT_FILTER });
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No operational expenses yet']);
    const host: HTMLElement = fixture.nativeElement;
    const table = host.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['Use Record expense to add your first direct expense.'],
    );

    fixture.componentInstance['onFilterApply']({ values: { category: 'Transport' }, sort: null });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenLastCalledWith({
      ...OPERATIONAL_EXPENSE_DEFAULT_FILTER,
      category: 'Transport',
    });
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['No expenses match the filters'],
    );

    const buttons = fixture.debugElement.queryAll(By.directive(Button));
    const clearBtn = buttons.find((b) =>
      b.nativeElement.textContent?.includes(viCatalog['Clear filters']),
    );
    expect(clearBtn).toBeDefined();

    if (clearBtn) {
      const nativeBtn = clearBtn.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      } else {
        clearBtn.nativeElement.click();
      }
    }
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith(OPERATIONAL_EXPENSE_DEFAULT_FILTER);
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['No operational expenses yet'],
    );
  });

  it('renders date, category tag, amount and note for each row', async () => {
    mockOrchardState.set('ready');
    const row1 = makeExpense({
      id: 'exp-1',
      expenseDate: '2026-11-08',
      category: 'Transport',
      amount: 3500000,
      note: 'Chở phân bón',
    });
    const row2 = makeExpense({
      id: 'exp-2',
      expenseDate: '2026-11-09',
      category: 'Other',
      amount: 150000,
      note: null,
    });
    mockItems.set([row1, row2]);
    mockTotalCount.set(2);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('08/11/2026');
    expect(text).toContain(viCatalog['Transport']);
    expect(text).toContain('3.500.000 đ');
    expect(text).toContain('Chở phân bón');

    expect(text).toContain('09/11/2026');
    expect(text).toContain(viCatalog['Other']);
    expect(text).toContain('150.000 đ');
    expect(text).toContain('—');
  });

  it('renders task, zone, crop season and missing link labels', async () => {
    mockOrchardState.set('ready');
    const taskRow = makeExpense({
      id: 'exp-task',
      relatedCareTaskId: 'task-101',
      relatedCareTaskType: 'RoutineCare',
      relatedCareTaskExecutionDate: '2026-11-05',
    });
    const zoneRow = makeExpense({
      id: 'exp-zone',
      relatedZoneId: 'zone-202',
      relatedZoneName: 'Khu A',
    });
    const seasonRow = makeExpense({
      id: 'exp-season',
      relatedCropSeasonId: 'season-303',
      relatedCropSeasonName: 'Vụ Bưởi Tết 2026',
    });
    const unlinkedRow = makeExpense({
      id: 'exp-none',
      relatedCareTaskId: null,
      relatedZoneId: null,
      relatedCropSeasonId: null,
    });
    mockItems.set([taskRow, zoneRow, seasonRow, unlinkedRow]);
    mockTotalCount.set(4);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain(viCatalog['Routine care']);
    expect(text).toContain('05/11/2026');
    expect(text).toContain(viCatalog['Task']);

    expect(text).toContain('Khu A');
    expect(text).toContain(viCatalog['Zone']);

    expect(text).toContain('Vụ Bưởi Tết 2026');
    expect(text).toContain(viCatalog['Crop season']);
  });

  it('applies the category and date filters and resets them', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;

    const payload: FilterApplyPayload = {
      values: {
        category: 'ExternalService',
        expenseDate: ['2026-11-01', '2026-11-15'],
      },
      sort: null,
    };
    component['onFilterApply'](payload);

    expect(fakeService.setFilter).toHaveBeenCalledWith({
      category: 'ExternalService',
      fromDate: '2026-11-01',
      toDate: '2026-11-15',
    });

    const invalidPayload: FilterApplyPayload = {
      values: {
        category: 'NonExistentCategory',
        expenseDate: [null, null],
      },
      sort: null,
    };
    component['onFilterApply'](invalidPayload);

    expect(fakeService.setFilter).toHaveBeenCalledWith({
      category: null,
      fromDate: null,
      toDate: null,
    });

    component['onFilterReset']();
    expect(fakeService.setFilter).toHaveBeenCalledWith(OPERATIONAL_EXPENSE_DEFAULT_FILTER);
  });

  it('shows the filter error message', async () => {
    mockOrchardState.set('ready');
    mockFilterError.set('The end date must be on or after the start date.');
    fixture.detectChanges();
    await fixture.whenStable();

    const msg = fixture.debugElement.query(By.css('p-message[severity="error"]'));
    expect(msg).not.toBeNull();
    expect(msg.nativeElement.textContent).toContain(
      viCatalog['The end date must be on or after the start date.'] ??
        'The end date must be on or after the start date.',
    );
  });

  it('changes the page through the pagination', () => {
    fixture.detectChanges();
    const event: PageChangeEvent = { pageIndex: 2, pageSize: 25, first: 50 };
    const component = fixture.componentInstance;
    component['onPageChange'](event);

    expect(fakeService.setPage).toHaveBeenCalledWith({ pageIndex: 0, pageSize: 25, first: 0 });
  });

  it('opens the create state from the filter action only when the orchard is ready', async () => {
    mockOrchardState.set('loading');
    fixture.detectChanges();
    await fixture.whenStable();

    let createBtn = fixture.debugElement.query(By.css('app-filter p-button[appFilterActions]'));
    expect(createBtn).toBeNull();

    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();

    createBtn = fixture.debugElement.query(By.css('app-filter p-button[appFilterActions]'));
    expect(createBtn).not.toBeNull();

    const component = fixture.componentInstance;
    expect(component['createVisible']()).toBe(false);

    const nativeBtn = createBtn.nativeElement.querySelector('button');
    if (nativeBtn) {
      nativeBtn.click();
    } else {
      createBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['createVisible']()).toBe(true);
  });

  it('opens the detail state with the selected expense id', async () => {
    mockOrchardState.set('ready');
    const expense = makeExpense({ id: 'exp-detail-888' });
    mockItems.set([expense]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance;
    expect(component['selectedExpenseId']()).toBeNull();
    expect(component['detailVisible']()).toBe(false);

    const actionBtn = fixture.debugElement.query(By.css('app-table p-button'));
    expect(actionBtn).not.toBeNull();
    const btnEl = actionBtn.nativeElement.querySelector('button');
    if (btnEl) {
      btnEl.click();
    } else {
      actionBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['selectedExpenseId']()).toBe('exp-detail-888');
    expect(component['detailVisible']()).toBe(true);
  });

  it('passes the create state to the create dialog', async () => {
    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();

    const createBtn = fixture.debugElement.query(By.css('app-filter p-button[appFilterActions]'));
    expect(createBtn).not.toBeNull();
    const nativeBtn = createBtn.nativeElement.querySelector('button');
    if (nativeBtn) {
      nativeBtn.click();
    } else {
      createBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    const dialogDebugEl = fixture.debugElement.query(By.directive(OperationalExpenseDialog));
    expect(dialogDebugEl).not.toBeNull();
    const dialogComponent: unknown = dialogDebugEl.componentInstance;
    expect(dialogComponent instanceof OperationalExpenseDialog).toBe(true);
    if (dialogComponent instanceof OperationalExpenseDialog) {
      expect(dialogComponent.visible()).toBe(true);
    }
  });

  it('passes the selected expense id to the detail dialog', async () => {
    mockOrchardState.set('ready');
    const expense = makeExpense({ id: 'exp-detail-888' });
    mockItems.set([expense]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const actionBtn = fixture.debugElement.query(By.css('app-table p-button'));
    expect(actionBtn).not.toBeNull();
    const btnEl = actionBtn.nativeElement.querySelector('button');
    if (btnEl) {
      btnEl.click();
    } else {
      actionBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    const detailDebugEl = fixture.debugElement.query(By.directive(OperationalExpenseDetail));
    expect(detailDebugEl).not.toBeNull();
    const detailComponent: unknown = detailDebugEl.componentInstance;
    expect(detailComponent instanceof OperationalExpenseDetail).toBe(true);
    if (detailComponent instanceof OperationalExpenseDetail) {
      expect(detailComponent.expenseId()).toBe('exp-detail-888');
      expect(detailComponent.visible()).toBe(true);
    }
  });

  it('reloads the list when the detail dialog reports gone', async () => {
    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();

    const detailDebugEl = fixture.debugElement.query(By.directive(OperationalExpenseDetail));
    expect(detailDebugEl).not.toBeNull();
    const detailComponent: unknown = detailDebugEl.componentInstance;
    expect(detailComponent instanceof OperationalExpenseDetail).toBe(true);
    if (detailComponent instanceof OperationalExpenseDetail) {
      detailComponent.gone.emit();
      expect(fakeService.load).toHaveBeenCalled();
    }
  });

  it('every new translation key exists in vi.json', () => {
    const columnKeys = [
      'Expense date',
      'Expense category',
      'Expense amount',
      'Link',
      'Note',
      'Actions',
    ];
    const explicitKeys = [
      'Operational expenses',
      'Operational expenses — {{name}}',
      'Direct expenses besides materials and labor: transport, external services, equipment rental and others.',
      'Record expense',
      "Couldn't load the expense list",
      'No operational expenses yet',
      'Use Record expense to add your first direct expense.',
      'No expenses match the filters',
      'expenses',
      'Record operational expense',
      'The day the expense was incurred.',
      'Greater than 0, at most 2 decimal places.',
      'Select a category',
      'Optional.',
      'Link (optional, at most one)',
      'Select a task',
      'Select a zone',
      'Select a crop season',
      'No tasks found around this date',
      'This orchard has no zones yet',
      'This orchard has no crop seasons yet',
      'No matching items',
      "Couldn't load the list. Try again.",
      'Shows tasks with an execution date within 30 days of the expense date; cancelled tasks are excluded.',
      'Only the first 100 tasks in this period are shown.',
      'Only the first 100 crop seasons are shown.',
      'Save expense',
      'Operational expense recorded',
      "Couldn't save the expense. Your draft is kept. Try again.",
      'Select the linked item.',
      'Expense details',
      "Couldn't load the expense details.",
    ];

    const allKeys = Array.from(
      new Set([
        ...columnKeys,
        ...Object.values(EXPENSE_CATEGORY_LABELS),
        ...Object.values(EXPENSE_LINK_TYPE_LABELS),
        ...Object.values(CROP_SEASON_STATUS_LABELS),
        ...Object.values(OPERATIONAL_EXPENSE_ERROR_MESSAGES),
        ...explicitKeys,
      ]),
    );

    for (const key of allKeys) {
      const translation = viCatalog[key];
      expect(translation, `Missing translation key: "${key}"`).toBeDefined();
      expect(typeof translation === 'string' && translation.trim().length > 0).toBe(true);
    }
  });
});
