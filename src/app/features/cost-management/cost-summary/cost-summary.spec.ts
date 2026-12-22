import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { SelectButton } from 'primeng/selectbutton';
import { CostBreakdownResponse as CostBreakdownDto } from '@api/models/cost-breakdown-response';
import { CostSummaryRowResponse as CostSummaryRowDto } from '@api/models/cost-summary-row-response';
import { OperationalCostSummaryResponse as OperationalCostSummaryDto } from '@api/models/operational-cost-summary-response';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { FilterField } from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import {
  COST_FLAG_ROW_LABELS,
  COST_FLAG_SUMMARY_MESSAGES,
  COST_FLAG_TOOLTIPS,
  COST_SUMMARY_SCOPE_LABELS,
  ESTIMATE_REASON_GENERIC,
  ESTIMATE_REASON_INCONSISTENT,
  ESTIMATE_REASON_UNKNOWN_COST,
} from './constants/cost-summary.constants';
import { CostSummaryFilter, ParsedCostSummaryError } from './models/cost-summary.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { ExpenseTargetOption } from '@core/operational-expenses/models/operational-expense.model';
import {
  ExpenseLookupState,
  OperationalExpenseLookupService,
} from '@core/operational-expenses/services/operational-expense-lookup.service';
import { CostSummaryService } from './services/cost-summary.service';
import { COST_SUMMARY_ERROR_MESSAGES } from './utils/cost-summary-error.util';
import { CostSummary } from './cost-summary';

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
const viCatalog: Record<string, string> = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/vi.json'), 'utf-8'),
);

/**
 * Builds a cost breakdown fixture.
 * @param overrides - Optional property overrides.
 * @returns {CostBreakdownDto} Breakdown fixture.
 */
function makeBreakdown(overrides: Partial<CostBreakdownDto> = {}): CostBreakdownDto {
  return {
    consumableCost: 0,
    directExpenses: 0,
    estimatedOperationalCost: 0,
    hasInconsistentAttribution: false,
    hasUnknownConsumableCost: false,
    hasUnrecordedLaborCost: false,
    laborCost: 0,
    taskCount: 0,
    unrecordedLaborTaskCount: 0,
    ...overrides,
  };
}

/**
 * Builds a summary row fixture.
 * @param overrides - Optional property overrides.
 * @returns {CostSummaryRowDto} Row fixture.
 */
function makeRow(overrides: Partial<CostSummaryRowDto> = {}): CostSummaryRowDto {
  return {
    ...makeBreakdown({ laborCost: 3200000, estimatedOperationalCost: 3200000, taskCount: 6 }),
    cropSeasonId: null,
    cropSeasonName: null,
    cropSeasonStatus: null,
    endDate: null,
    executionDate: null,
    startDate: null,
    targetId: '11111111-1111-4111-8111-111111111111',
    taskStatus: null,
    taskType: null,
    zoneId: '11111111-1111-4111-8111-111111111111',
    zoneName: 'Mango zone',
    ...overrides,
  };
}

/**
 * Builds a summary fixture.
 * @param overrides - Optional property overrides.
 * @returns {OperationalCostSummaryDto} Summary fixture.
 */
function makeSummary(
  overrides: Partial<OperationalCostSummaryDto> = {},
): OperationalCostSummaryDto {
  return {
    allocated: makeBreakdown({
      consumableCost: 1840500.75,
      laborCost: 6200000,
      directExpenses: 15630000.5,
      estimatedOperationalCost: 23670501.25,
      taskCount: 14,
    }),
    directExpensesByCategory: [
      { category: 'Transport', amount: 1250000 },
      { category: 'EquipmentRental', amount: 13580000 },
    ],
    fromDate: '2026-11-01',
    hasCostData: true,
    hasUnknownToolPurchaseAmount: false,
    rows: {
      items: [makeRow()],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    },
    scope: 'Zone',
    targetId: null,
    toDate: '2026-11-30',
    toolPurchaseCount: 3,
    toolPurchaseSpending: 4500000,
    unallocated: makeBreakdown({ directExpenses: 1200000, estimatedOperationalCost: 1200000 }),
    ...overrides,
  };
}

/**
 * Builds a lookup option fixture.
 * @param id - Option id.
 * @param text - First-line text.
 * @param subtitle - Second-line text.
 * @returns {ExpenseTargetOption} Option fixture.
 */
function option(id: string, text: string, subtitle: string | null = null): ExpenseTargetOption {
  return {
    id,
    typeKey: null,
    text,
    subtitle,
    statusKey: null,
    statusSeverity: null,
    searchText: text,
  };
}

/**
 * Builds a loaded lookup state.
 * @param options - Options of the source.
 * @returns {ExpenseLookupState} Lookup state.
 */
function lookupState(options: ExpenseTargetOption[] = []): ExpenseLookupState {
  return { options, loading: false, failed: false, truncated: false, loaded: true };
}

describe('CostSummary', () => {
  let fixture: ComponentFixture<CostSummary>;
  let report: WritableSignal<OperationalCostSummaryDto | null>;
  let filter: WritableSignal<CostSummaryFilter>;
  let loading: WritableSignal<boolean>;
  let loadError: WritableSignal<ParsedCostSummaryError | null>;
  let filterError: WritableSignal<string | null>;
  let targetError: WritableSignal<string | null>;
  let orchardState: WritableSignal<InventoryOrchardState>;
  let service: {
    report: WritableSignal<OperationalCostSummaryDto | null>;
    filter: WritableSignal<CostSummaryFilter>;
    loading: WritableSignal<boolean>;
    loadError: WritableSignal<ParsedCostSummaryError | null>;
    filterError: WritableSignal<string | null>;
    targetError: WritableSignal<string | null>;
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: WritableSignal<string>;
    pageIndex: WritableSignal<number>;
    pageSize: WritableSignal<PageSize>;
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    retry: ReturnType<typeof vi.fn>;
    setScope: ReturnType<typeof vi.fn>;
    setFilter: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
  };
  let lookup: {
    zones: WritableSignal<ExpenseLookupState>;
    cropSeasons: WritableSignal<ExpenseLookupState>;
    careTasks: WritableSignal<ExpenseLookupState>;
    ensureZones: ReturnType<typeof vi.fn>;
    ensureCropSeasons: ReturnType<typeof vi.fn>;
    reloadZones: ReturnType<typeof vi.fn>;
    reloadCropSeasons: ReturnType<typeof vi.fn>;
  };

  /**
   * Renders the component and waits for it to settle.
   * @returns {Promise<HTMLElement>} Host element.
   */
  async function render(): Promise<HTMLElement> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  /**
   * Reads the filter fields passed to the filter component.
   * @returns {readonly FilterField[]} Current filter fields.
   */
  function filterFields(): readonly FilterField[] {
    return fixture.debugElement.query(By.directive(AppFilterComponent)).componentInstance.fields();
  }

  /**
   * Reads the table column keys currently rendered.
   * @returns {string[]} Column keys.
   */
  function columnKeys(): string[] {
    const table: AppTableComponent<CostSummaryRowDto> = fixture.debugElement.query(
      By.directive(AppTableComponent),
    ).componentInstance;
    return table.columns().map((c) => (c.kind === 'custom' ? c.key : c.field));
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 13));
    report = signal<OperationalCostSummaryDto | null>(makeSummary());
    filter = signal<CostSummaryFilter>({
      scope: 'Zone',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      targetId: null,
    });
    loading = signal(false);
    loadError = signal<ParsedCostSummaryError | null>(null);
    filterError = signal<string | null>(null);
    targetError = signal<string | null>(null);
    orchardState = signal<InventoryOrchardState>('ready');
    service = {
      report,
      filter,
      loading,
      loadError,
      filterError,
      targetError,
      orchardState,
      orchardName: signal('Demo orchard'),
      pageIndex: signal(0),
      pageSize: signal<PageSize>(12),
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      retry: vi.fn().mockResolvedValue(undefined),
      setScope: vi.fn().mockImplementation((scope: CostSummaryFilter['scope']) => {
        filter.update((f) => ({ ...f, scope, targetId: null }));
        return Promise.resolve();
      }),
      setFilter: vi.fn().mockImplementation((f: CostSummaryFilter) => {
        filter.set(f);
        return Promise.resolve();
      }),
      setPage: vi.fn().mockResolvedValue(undefined),
    };
    lookup = {
      zones: signal(lookupState([option('11111111-1111-4111-8111-111111111111', 'Mango zone')])),
      cropSeasons: signal(lookupState([option('season-1', 'Mango 2026', 'Mango zone')])),
      careTasks: signal(lookupState()),
      ensureZones: vi.fn().mockResolvedValue(undefined),
      ensureCropSeasons: vi.fn().mockResolvedValue(undefined),
      reloadZones: vi.fn().mockResolvedValue(undefined),
      reloadCropSeasons: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [CostSummary],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTranslateService(),
        { provide: CostSummaryService, useValue: service },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    })
      .overrideComponent(CostSummary, {
        set: { providers: [{ provide: OperationalExpenseLookupService, useValue: lookup }] },
      })
      .compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');
    fixture = TestBed.createComponent(CostSummary);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    document.querySelectorAll('.p-tooltip').forEach((el) => el.remove());
  });

  it('calls init and loads zones for the default zone view on start', async () => {
    await render();
    expect(service.init).toHaveBeenCalledTimes(1);
    expect(lookup.ensureZones).toHaveBeenCalledTimes(1);
    expect(lookup.ensureCropSeasons).not.toHaveBeenCalled();
  });

  it('shows loading, no-orchard, orchard-not-found and orchard-error states', async () => {
    orchardState.set('loading');
    let host = await render();
    expect(host.querySelectorAll('p-skeleton').length).toBe(5);

    orchardState.set('noOrchard');
    host = await render();
    expect(host.textContent).toContain(viCatalog['No orchard assigned yet']);

    orchardState.set('orchardNotFound');
    host = await render();
    expect(host.textContent).toContain(viCatalog['Orchard not found']);

    orchardState.set('error');
    host = await render();
    expect(host.textContent).toContain(viCatalog["Couldn't load your orchard"]);
    const retry = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(viCatalog['Try again']),
    );
    retry?.click();
    expect(service.retryContext).toHaveBeenCalled();
  });

  it('shows the load error without exposing the trace ID and retries', async () => {
    loadError.set({ kind: 'network', status: 500, traceId: 'trace-1', message: null });
    const host = await render();
    expect(host.textContent).toContain(viCatalog["Couldn't load the cost summary"]);
    expect(host.textContent).not.toContain('trace-1');
    const retry = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(viCatalog['Try again']),
    );
    retry?.click();
    expect(service.retry).toHaveBeenCalled();
  });

  it('keeps the table from report loading through a no-cost period', async () => {
    report.set(null);
    loading.set(true);
    const host = await render();
    const table = host.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain(viCatalog['No costs in this period']);

    loading.set(false);
    report.set(makeSummary({ hasCostData: false }));
    await render();

    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['No costs in this period'],
    );
    expect(host.querySelector('app-pagination')).toBeNull();
    expect(host.querySelector('[data-card="allocated"]')).toBeNull();
  });

  it('renders allocated and unallocated cards without summing them', async () => {
    const host = await render();
    const allocated = host.querySelector('[data-card="allocated"]');
    const unallocated = host.querySelector('[data-card="unallocated"]');
    expect(allocated?.textContent).toContain('1.840.500,75 đ');
    expect(allocated?.querySelector('[data-estimate]')?.textContent?.trim()).toBe(
      '23.670.501,25 đ',
    );
    expect(unallocated?.querySelector('[data-estimate]')?.textContent?.trim()).toBe('1.200.000 đ');
    expect(host.textContent).not.toContain('24.870.501,25 đ');
  });

  it('hides the unallocated card when unallocated is null', async () => {
    report.set(
      makeSummary({ unallocated: null, targetId: '11111111-1111-4111-8111-111111111111' }),
    );
    const host = await render();
    expect(host.querySelector('[data-card="allocated"]')).not.toBeNull();
    expect(host.querySelector('[data-card="unallocated"]')).toBeNull();
  });

  it('shows a dash and the reason when the estimate is null', async () => {
    report.set(
      makeSummary({
        allocated: makeBreakdown({
          estimatedOperationalCost: null,
          hasUnknownConsumableCost: true,
        }),
      }),
    );
    const host = await render();
    const allocated = host.querySelector('[data-card="allocated"]');
    expect(allocated?.querySelector('[data-estimate]')?.textContent?.trim()).toBe('—');
    expect(allocated?.textContent).toContain(viCatalog[ESTIMATE_REASON_UNKNOWN_COST]);
  });

  it('lists summary flags with the unrecorded task count', async () => {
    report.set(
      makeSummary({
        allocated: makeBreakdown({ hasUnrecordedLaborCost: true, unrecordedLaborTaskCount: 2 }),
        unallocated: makeBreakdown({
          hasInconsistentAttribution: true,
          hasUnrecordedLaborCost: true,
          unrecordedLaborTaskCount: 1,
        }),
      }),
    );
    const host = await render();
    const items = Array.from(host.querySelectorAll('p-message li')).map((li) =>
      li.textContent?.trim(),
    );
    expect(items).toEqual([
      '3 công việc chưa ghi chi phí nhân công.',
      viCatalog[COST_FLAG_SUMMARY_MESSAGES.inconsistentAttribution],
    ]);
  });

  it('shows direct expenses by category and the tool purchase amount', async () => {
    const host = await render();
    const category = host.querySelector('[data-card="category"]');
    expect(category?.textContent).toContain(viCatalog['Transport']);
    expect(category?.textContent).toContain('13.580.000 đ');
    const tool = host.querySelector('[data-card="tool"]');
    expect(tool?.querySelector('[data-tool-amount]')?.textContent?.trim()).toBe('4.500.000 đ');
    expect(tool?.textContent).toContain('3 lần mua trong kỳ');
  });

  it('shows not determined and a warning tag when the tool purchase amount is unknown', async () => {
    report.set(makeSummary({ toolPurchaseSpending: null, hasUnknownToolPurchaseAmount: true }));
    const host = await render();
    const tool = host.querySelector('[data-card="tool"]');
    expect(tool?.querySelector('[data-tool-amount]')?.textContent?.trim()).toBe(
      viCatalog['Not determined'],
    );
    expect(tool?.textContent).toContain(viCatalog['Some purchases have no amount']);
  });

  it('renders zone columns by default', async () => {
    const host = await render();
    expect(columnKeys()).toEqual([
      'zone',
      'taskCount',
      'consumableCost',
      'laborCost',
      'directExpenses',
      'estimate',
      'flags',
    ]);
    expect(host.querySelector('app-table')?.textContent).toContain('Mango zone');
    expect(filterFields().map((f) => f.key)).toEqual(['period', 'targetId']);
  });

  it('renders task columns with type and status tags and no target select', async () => {
    filter.set({ ...filter(), scope: 'Task' });
    report.set(
      makeSummary({
        scope: 'Task',
        rows: {
          items: [
            makeRow({
              targetId: 'task-1',
              executionDate: '2026-11-12',
              taskType: 'RoutineCare',
              taskStatus: 'Verified',
              cropSeasonName: 'Mango 2026',
              estimatedOperationalCost: null,
              hasInconsistentAttribution: true,
            }),
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        },
      }),
    );
    const host = await render();
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/care-tasks/task-1');
    expect(columnKeys()).toEqual([
      'executionDate',
      'taskType',
      'taskStatus',
      'zone',
      'cropSeason',
      'consumableCost',
      'laborCost',
      'directExpenses',
      'estimate',
      'flags',
    ]);
    const table = host.querySelector('app-table');
    expect(table?.textContent).toContain('12/11/2026');
    expect(table?.textContent).toContain(viCatalog['Routine care']);
    expect(table?.textContent).toContain(viCatalog['Verified']);
    expect(table?.textContent).toContain(viCatalog[COST_FLAG_ROW_LABELS.inconsistentAttribution]);
    expect(filterFields().map((f) => f.key)).toEqual(['period']);
  });

  it('renders crop season columns with status tag and period', async () => {
    filter.set({ ...filter(), scope: 'CropSeason' });
    report.set(
      makeSummary({
        scope: 'CropSeason',
        rows: {
          items: [
            makeRow({
              targetId: 'season-1',
              cropSeasonName: 'Mango 2026',
              cropSeasonStatus: 'Active',
              startDate: '2026-02-01',
              endDate: null,
            }),
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        },
      }),
    );
    const host = await render();
    expect(columnKeys().slice(0, 4)).toEqual(['cropSeason', 'zone', 'period', 'taskCount']);
    const table = host.querySelector('app-table');
    expect(table?.textContent).toContain(viCatalog['Season in progress']);
    expect(table?.textContent).toContain('01/02/2026 – …');
    const target = filterFields().find((f) => f.key === 'targetId');
    expect(target?.type === 'select' ? target.options.map((o) => o.labelKey) : []).toEqual([
      'Mango 2026 · Mango zone',
    ]);
  });

  it('changes scope immediately from the shared filter, preserving dates and clearing the old target', async () => {
    filter.update((current) => ({
      ...current,
      targetId: '11111111-1111-4111-8111-111111111111',
    }));
    await render();
    const filterPanel = fixture.debugElement.query(By.directive(AppFilterComponent));
    const selectButton: SelectButton = filterPanel.query(
      By.directive(SelectButton),
    ).componentInstance;
    selectButton.onChange.emit({ originalEvent: new Event('click'), value: 'CropSeason' });
    selectButton.onChange.emit({ originalEvent: new Event('click'), value: 'Unknown' });
    expect(service.setFilter).toHaveBeenCalledExactlyOnceWith({
      scope: 'CropSeason',
      targetId: null,
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
    });
    expect(lookup.ensureCropSeasons).toHaveBeenCalledTimes(1);
  });

  it('applies the date range and target and resets to the current month', async () => {
    await render();
    const filterComponent: AppFilterComponent = fixture.debugElement.query(
      By.directive(AppFilterComponent),
    ).componentInstance;
    filterComponent.filterApply.emit({
      values: {
        period: ['2026-10-01', '2026-10-31'],
        targetId: '11111111-1111-4111-8111-111111111111',
      },
      sort: null,
    });
    expect(service.setFilter).toHaveBeenLastCalledWith({
      scope: 'Zone',
      fromDate: '2026-10-01',
      toDate: '2026-10-31',
      targetId: '11111111-1111-4111-8111-111111111111',
    });
    filterComponent.filterReset.emit({ values: {}, sort: null });
    expect(service.setFilter).toHaveBeenLastCalledWith({
      scope: 'Zone',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      targetId: null,
    });
  });

  it('shows the filter error and the target error messages', async () => {
    filterError.set('The start date is required.');
    targetError.set('The selected zone no longer exists. Select another one.');
    report.set(null);
    const host = await render();
    expect(host.textContent).toContain(viCatalog['The start date is required.']);
    expect(host.textContent).toContain(
      viCatalog['The selected zone no longer exists. Select another one.'],
    );
    expect(host.querySelector('app-table')).toBeNull();
  });

  it('reloads zones when a zone target error appears', async () => {
    await render();
    expect(lookup.reloadZones).not.toHaveBeenCalled();
    targetError.set('The selected zone no longer exists. Select another one.');
    await render();
    expect(lookup.reloadZones).toHaveBeenCalledTimes(1);
    expect(lookup.reloadCropSeasons).not.toHaveBeenCalled();
  });

  it('changes the page through the pagination', async () => {
    await render();
    const pagination: AppPaginationComponent = fixture.debugElement.query(
      By.directive(AppPaginationComponent),
    ).componentInstance;
    pagination.pageChange.emit({ pageIndex: 1, pageSize: 25, first: 25 });
    expect(service.setPage).toHaveBeenCalledWith({ pageIndex: 0, pageSize: 25, first: 0 });
  });

  it('every new translation key exists in vi.json', () => {
    const explicitKeys = [
      'Operational cost summary — {{name}}',
      'Operational cost summary',
      'Consumable material, labor and direct costs by task, zone or crop season. Tool purchases are shown separately.',
      'View by',
      'Date range',
      'Material costs are counted only after a task is verified.',
      'Allocated',
      'Unallocated',
      'Costs linked to a task, zone or crop season',
      'Costs not linked to any task, zone or crop season',
      'Consumable materials',
      'Labor',
      'Direct expenses',
      'Estimated operational cost',
      '{{count}} tasks',
      '{{count}} without labor cost',
      'Direct expenses by category',
      'Tool purchases',
      'Not included in the estimated operational cost',
      'Total purchases',
      'Not determined',
      'Some purchases have no amount',
      '{{count}} purchases in the period',
      'Execution date',
      'Task type',
      'Status',
      'Zone',
      'Crop season',
      'Period',
      'Tasks',
      'Materials',
      'Direct',
      'Estimate',
      'Warnings',
      'cost rows',
      'No costs in this period',
      'Try another date range or view.',
      "Couldn't load the cost summary",
      ESTIMATE_REASON_GENERIC,
      ESTIMATE_REASON_INCONSISTENT,
      ESTIMATE_REASON_UNKNOWN_COST,
    ];
    const allKeys = new Set([
      ...explicitKeys,
      ...Object.values(COST_SUMMARY_SCOPE_LABELS),
      ...Object.values(COST_FLAG_ROW_LABELS),
      ...Object.values(COST_FLAG_TOOLTIPS),
      ...Object.values(COST_FLAG_SUMMARY_MESSAGES),
      ...Object.values(COST_SUMMARY_ERROR_MESSAGES),
    ]);
    for (const key of allKeys) {
      const translation = viCatalog[key];
      expect(translation, `Missing translation key: "${key}"`).toBeDefined();
      expect(typeof translation === 'string' && translation.trim().length > 0).toBe(true);
    }
  });
});
