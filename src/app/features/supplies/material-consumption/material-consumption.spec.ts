import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { MaterialConsumptionReportResponse as MaterialConsumptionReportDto } from '@api/models/material-consumption-report-response';
import { MaterialConsumptionRowResponse as MaterialConsumptionRowDto } from '@api/models/material-consumption-row-response';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { FilterField } from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  MATERIAL_CONSUMPTION_DEFAULT_FILTER,
  MATERIAL_UNKNOWN_COST_LABEL,
} from './constants/material-consumption.constants';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import {
  ConsumableItemOption,
  MaterialConsumptionFilter,
  ParsedMaterialConsumptionError,
  SeasonFilterOption,
} from './models/material-consumption.model';
import { ExpenseTargetOption } from '@core/operational-expenses/models/operational-expense.model';
import {
  MaterialFilterTargetError,
  MaterialLookupState,
  MaterialConsumptionService,
} from './services/material-consumption.service';
import {
  ExpenseLookupState,
  OperationalExpenseLookupService,
} from '@core/operational-expenses/services/operational-expense-lookup.service';
import { MATERIAL_CONSUMPTION_ERROR_MESSAGES } from './utils/material-consumption-error.util';
import { MaterialConsumption } from './material-consumption';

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
 * Builds a report row fixture.
 * @param overrides - Optional property overrides.
 * @returns {MaterialConsumptionRowDto} Row fixture.
 */
function makeRow(overrides: Partial<MaterialConsumptionRowDto> = {}): MaterialConsumptionRowDto {
  return {
    estimatedCost: 1380500.75,
    hasUnknownCostBasis: false,
    inputProductId: null,
    inventoryItemId: 'item-1',
    itemName: 'NPK 16-16-8',
    itemStatus: 'Active',
    quantityUsed: 125.5,
    stockUnitCode: 'KG',
    stockUnitId: 'unit-1',
    stockUnitName: 'Kilôgam',
    taskCount: 5,
    unknownCostQuantity: 0,
    ...overrides,
  };
}

/**
 * Builds a report fixture.
 * @param rows - Rows on the page.
 * @param overrides - Optional property overrides.
 * @returns {MaterialConsumptionReportDto} Report fixture.
 */
function makeReport(
  rows: MaterialConsumptionRowDto[] = [makeRow()],
  overrides: Partial<MaterialConsumptionReportDto> = {},
): MaterialConsumptionReportDto {
  return {
    cropSeasonId: null,
    fromDate: null,
    hasConsumption: rows.length > 0,
    hasUnknownCostBasis: false,
    inventoryItemId: null,
    itemCount: 4,
    rows: {
      items: rows,
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: rows.length,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    },
    taskCount: 9,
    toDate: null,
    totalEstimatedCost: 2340500.75,
    zoneId: null,
    ...overrides,
  };
}

/**
 * Builds a loaded material lookup state.
 * @param options - Options of the source.
 * @param extra - Optional state overrides.
 * @returns {MaterialLookupState<T>} Lookup state.
 */
function materialLookup<T>(
  options: T[],
  extra: Partial<MaterialLookupState<T>> = {},
): MaterialLookupState<T> {
  return { options, loading: false, failed: false, truncated: false, loaded: true, ...extra };
}

/**
 * Builds a zone lookup option.
 * @param id - Zone id.
 * @param text - Label text.
 * @returns {ExpenseTargetOption} Option fixture.
 */
function zoneOption(id: string, text: string): ExpenseTargetOption {
  return {
    id,
    typeKey: null,
    text,
    subtitle: null,
    statusKey: null,
    statusSeverity: null,
    searchText: text,
  };
}

describe('MaterialConsumption', () => {
  let fixture: ComponentFixture<MaterialConsumption>;
  let report: WritableSignal<MaterialConsumptionReportDto | null>;
  let filter: WritableSignal<MaterialConsumptionFilter>;
  let loadError: WritableSignal<ParsedMaterialConsumptionError | null>;
  let filterError: WritableSignal<string | null>;
  let filterTargetError: WritableSignal<MaterialFilterTargetError | null>;
  let orchardState: WritableSignal<InventoryOrchardState>;
  let seasonOptions: WritableSignal<MaterialLookupState<SeasonFilterOption>>;
  let itemOptions: WritableSignal<MaterialLookupState<ConsumableItemOption>>;
  let service: {
    report: WritableSignal<MaterialConsumptionReportDto | null>;
    filter: WritableSignal<MaterialConsumptionFilter>;
    loading: WritableSignal<boolean>;
    loadError: WritableSignal<ParsedMaterialConsumptionError | null>;
    filterError: WritableSignal<string | null>;
    filterTargetError: WritableSignal<MaterialFilterTargetError | null>;
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: WritableSignal<string>;
    pageIndex: WritableSignal<number>;
    pageSize: WritableSignal<PageSize>;
    seasonOptions: WritableSignal<MaterialLookupState<SeasonFilterOption>>;
    itemOptions: WritableSignal<MaterialLookupState<ConsumableItemOption>>;
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    retry: ReturnType<typeof vi.fn>;
    setFilter: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
    loadSeasonOptions: ReturnType<typeof vi.fn>;
  };
  let lookup: {
    zones: WritableSignal<ExpenseLookupState>;
    ensureZones: ReturnType<typeof vi.fn>;
    reloadZones: ReturnType<typeof vi.fn>;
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
   * Returns the rendered filter component instance.
   * @returns {AppFilterComponent} Filter component.
   */
  function filterComponent(): AppFilterComponent {
    return fixture.debugElement.query(By.directive(AppFilterComponent)).componentInstance;
  }

  /**
   * Reads the option labels of one select filter field.
   * @param key - Field key.
   * @returns {string[]} Option label keys.
   */
  function optionLabels(key: string): string[] {
    const field: FilterField | undefined = filterComponent()
      .fields()
      .find((f) => f.key === key);
    return field?.type === 'select' ? field.options.map((o) => o.labelKey) : [];
  }

  beforeEach(async () => {
    report = signal<MaterialConsumptionReportDto | null>(makeReport());
    filter = signal<MaterialConsumptionFilter>({ ...MATERIAL_CONSUMPTION_DEFAULT_FILTER });
    loadError = signal<ParsedMaterialConsumptionError | null>(null);
    filterError = signal<string | null>(null);
    filterTargetError = signal<MaterialFilterTargetError | null>(null);
    orchardState = signal<InventoryOrchardState>('ready');
    seasonOptions = signal(
      materialLookup<SeasonFilterOption>([
        { id: '22222222-2222-4222-8222-222222222222', text: 'Mango 2026 · A1' },
      ]),
    );
    itemOptions = signal(
      materialLookup<ConsumableItemOption>([
        { id: 'item-1', name: 'NPK', retired: false },
        { id: 'item-2', name: 'Lime', retired: true },
      ]),
    );
    service = {
      report,
      filter,
      loading: signal(false),
      loadError,
      filterError,
      filterTargetError,
      orchardState,
      orchardName: signal('Demo orchard'),
      pageIndex: signal(0),
      pageSize: signal<PageSize>(12),
      seasonOptions,
      itemOptions,
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      retry: vi.fn().mockResolvedValue(undefined),
      setFilter: vi.fn().mockImplementation((f: MaterialConsumptionFilter) => {
        filter.set(f);
        return Promise.resolve();
      }),
      setPage: vi.fn().mockResolvedValue(undefined),
      loadSeasonOptions: vi.fn().mockResolvedValue(undefined),
    };
    lookup = {
      zones: signal<ExpenseLookupState>({
        options: [zoneOption('11111111-1111-4111-8111-111111111111', 'A1 · Mango zone')],
        loading: false,
        failed: false,
        truncated: false,
        loaded: true,
      }),
      ensureZones: vi.fn().mockResolvedValue(undefined),
      reloadZones: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [MaterialConsumption],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: MaterialConsumptionService, useValue: service },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    })
      .overrideComponent(MaterialConsumption, {
        set: { providers: [{ provide: OperationalExpenseLookupService, useValue: lookup }] },
      })
      .compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');
    fixture = TestBed.createComponent(MaterialConsumption);
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.querySelectorAll('.p-tooltip').forEach((el) => el.remove());
  });

  it('calls init and loads zones on start', async () => {
    await render();
    expect(service.init).toHaveBeenCalledTimes(1);
    expect(lookup.ensureZones).toHaveBeenCalledTimes(1);
  });

  it('shows loading, no-orchard, orchard-not-found and orchard-error states', async () => {
    orchardState.set('idle');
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
    const retry = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(viCatalog['Try again']),
    );
    retry?.click();
    expect(service.retryContext).toHaveBeenCalled();
  });

  it('shows the load error without exposing the trace ID and retries', async () => {
    loadError.set({ kind: 'network', status: 500, traceId: 'trace-77', message: null });
    const host = await render();
    expect(host.textContent).toContain(viCatalog["Couldn't load the material consumption report"]);
    expect(host.textContent).not.toContain('trace-77');
    const retry = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(viCatalog['Try again']),
    );
    retry?.click();
    expect(service.retry).toHaveBeenCalled();
  });

  it('shows the no-consumption state with a clear button only when a filter is active', async () => {
    report.set(null);
    service.loading.set(true);
    let host = await render();
    const table = host.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain(
      viCatalog['No material consumption for this selection'],
    );

    service.loading.set(false);
    report.set(makeReport([]));
    host = await render();
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['No material consumption for this selection'],
    );
    expect(host.querySelector('app-pagination')).toBeNull();
    const clearButton = (): HTMLButtonElement | undefined =>
      Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(viCatalog['Clear filters']),
      );
    expect(clearButton()).toBeUndefined();

    filter.set({
      ...MATERIAL_CONSUMPTION_DEFAULT_FILTER,
      zoneId: '11111111-1111-4111-8111-111111111111',
    });
    host = await render();
    expect(clearButton()).toBeDefined();
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      viCatalog['No matching records found.'],
    );
  });

  it('renders material, quantity with stock unit, tasks and estimated cost for each row', async () => {
    const host = await render();
    const table = host.querySelector('app-table');
    expect(table?.textContent).toContain('NPK 16-16-8');
    expect(table?.textContent).toContain('125,5 Kilôgam');
    expect(table?.textContent).toContain('1.380.500,75 đ');
  });

  it('marks retired materials and shows the unknown unit cost warning', async () => {
    report.set(
      makeReport([
        makeRow({
          itemName: 'Lime',
          itemStatus: 'Retired',
          hasUnknownCostBasis: true,
          unknownCostQuantity: 0.125,
          stockUnitName: 'Kilôgam',
        }),
      ]),
    );
    const host = await render();
    const table = host.querySelector('app-table');
    expect(table?.textContent).toContain(viCatalog['Retired']);
    expect(table?.textContent).toContain('Thiếu đơn giá: 0,125 Kilôgam');
  });

  it('shows item, task and total estimated cost counts and no total quantity', async () => {
    const host = await render();
    expect(host.querySelector('[data-total="items"]')?.textContent?.trim()).toBe('4');
    expect(host.querySelector('[data-total="tasks"]')?.textContent?.trim()).toBe('9');
    expect(host.querySelector('[data-total="cost"]')?.textContent?.trim()).toBe('2.340.500,75 đ');
    expect(host.querySelector('[data-card="totals"]')?.textContent).not.toContain('Kilôgam');
    expect(host.querySelectorAll('[data-total]').length).toBe(3);
  });

  it('shows the unknown cost basis message', async () => {
    report.set(makeReport([makeRow()], { hasUnknownCostBasis: true }));
    const host = await render();
    expect(host.textContent).toContain(
      viCatalog[
        'Some consumed quantities have no unit cost; the total includes only the priced part.'
      ],
    );
  });

  it('builds zone, crop season and material filter options with the retired suffix', async () => {
    await render();
    expect(
      filterComponent()
        .fields()
        .map((f) => f.key),
    ).toEqual(['zoneId', 'cropSeasonId', 'inventoryItemId', 'period']);
    expect(optionLabels('zoneId')).toEqual(['A1 · Mango zone']);
    expect(optionLabels('cropSeasonId')).toEqual(['Mango 2026 · A1']);
    expect(optionLabels('inventoryItemId')).toEqual(['NPK', `Lime (${viCatalog['Retired']})`]);
  });

  it('loads crop seasons for the zone chosen in the draft filter', async () => {
    await render();
    const emit = (zoneId: string | null): void =>
      filterComponent().valuesChange.emit({
        values: { zoneId },
        valid: true,
        dirty: true,
        sort: null,
      });
    emit('11111111-1111-4111-8111-111111111111');
    emit('11111111-1111-4111-8111-111111111111');
    emit(null);
    expect(service.loadSeasonOptions).toHaveBeenCalledTimes(2);
    expect(service.loadSeasonOptions).toHaveBeenNthCalledWith(
      1,
      '11111111-1111-4111-8111-111111111111',
    );
    expect(service.loadSeasonOptions).toHaveBeenNthCalledWith(2, null);
  });

  it('applies all filters and resets them', async () => {
    await render();
    filterComponent().filterApply.emit({
      values: {
        zoneId: '11111111-1111-4111-8111-111111111111',
        cropSeasonId: '22222222-2222-4222-8222-222222222222',
        inventoryItemId: '',
        period: ['2026-01-01', null],
      },
      sort: null,
    });
    expect(service.setFilter).toHaveBeenLastCalledWith({
      zoneId: '11111111-1111-4111-8111-111111111111',
      cropSeasonId: '22222222-2222-4222-8222-222222222222',
      inventoryItemId: null,
      fromDate: '2026-01-01',
      toDate: null,
    });
    filterComponent().filterReset.emit({ values: {}, sort: null });
    expect(service.setFilter).toHaveBeenLastCalledWith(MATERIAL_CONSUMPTION_DEFAULT_FILTER);
    expect(service.loadSeasonOptions).toHaveBeenLastCalledWith(null);
  });

  it('shows filter error, filter target error, failed option and truncated option messages', async () => {
    filterError.set('The end date must be on or after the start date.');
    filterTargetError.set({
      target: 'inventoryItemId',
      message: 'The selected item is a tool and has no consumption. Select a consumable material.',
    });
    itemOptions.set(materialLookup<ConsumableItemOption>([], { failed: true, loaded: false }));
    seasonOptions.set(materialLookup<SeasonFilterOption>([], { truncated: true }));
    report.set(null);
    const host = await render();
    expect(host.textContent).toContain(
      viCatalog['The end date must be on or after the start date.'],
    );
    expect(host.textContent).toContain(
      viCatalog[
        'The selected item is a tool and has no consumption. Select a consumable material.'
      ],
    );
    expect(host.textContent).toContain(viCatalog['Some filter options could not be loaded.']);
    expect(host.textContent).toContain(viCatalog['Only the first 100 options are shown.']);
    expect(host.querySelector('app-table')).toBeNull();
  });

  it('reloads zones when a zone filter target error appears', async () => {
    await render();
    filterTargetError.set({ target: 'cropSeasonId', message: null });
    await render();
    expect(lookup.reloadZones).not.toHaveBeenCalled();
    filterTargetError.set({
      target: 'zoneId',
      message: 'The selected zone no longer exists. Select another one.',
    });
    await render();
    expect(lookup.reloadZones).toHaveBeenCalledTimes(1);
  });

  it('changes the page through the pagination', async () => {
    await render();
    const pagination: AppPaginationComponent = fixture.debugElement.query(
      By.directive(AppPaginationComponent),
    ).componentInstance;
    pagination.pageChange.emit({ pageIndex: 1, pageSize: 12, first: 12 });
    expect(service.setPage).toHaveBeenCalledWith({ pageIndex: 1, pageSize: 12, first: 12 });
  });

  it('every new translation key exists in vi.json', () => {
    const explicitKeys = [
      'Material consumption — {{name}}',
      'Material consumption',
      'Actual material consumption of verified tasks, with estimated cost.',
      'Material',
      'Quantity used',
      'Tasks',
      'Estimated cost',
      'Warnings',
      'Materials',
      'Total estimated cost',
      'materials',
      'Retired',
      'Zone',
      'Crop season',
      'Date range',
      'Material costs are counted only after a task is verified.',
      'Some consumed quantities have no unit cost; the total includes only the priced part.',
      'The estimated cost of this quantity is unknown because it has no unit cost.',
      'No material consumption for this selection',
      'Consumption is recorded only when a task is verified.',
      "Couldn't load the material consumption report",
      'Some filter options could not be loaded.',
      'Only the first 100 options are shown.',
      MATERIAL_UNKNOWN_COST_LABEL,
    ];
    const allKeys = new Set([
      ...explicitKeys,
      ...Object.values(MATERIAL_CONSUMPTION_ERROR_MESSAGES),
    ]);
    for (const key of allKeys) {
      const translation = viCatalog[key];
      expect(translation, `Missing translation key: "${key}"`).toBeDefined();
      expect(typeof translation === 'string' && translation.trim().length > 0).toBe(true);
    }
  });
});
