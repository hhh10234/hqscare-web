import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { Component, input, model, output, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from 'primeng/button';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { INVENTORY_ITEM_DEFAULT_FILTER } from './constants/inventory-item.constants';
import { InventoryItemDetail } from './components/inventory-item-detail';
import { InventoryItemForm } from './components/inventory-item-form';
import {
  InventoryItemFilter,
  InventoryOrchardState,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';
import { InventoryItemService } from './services/inventory-item.service';
import { InventoryItemList } from './inventory-item-list';

registerLocaleData(localeVi, 'vi');

@Component({
  selector: 'app-inventory-item-form',
  template: '',
})
class FormStub {
  readonly visible = model<boolean>(false);
  readonly mode = input<'create' | 'edit'>('create');
  readonly item = input<InventoryItemDto | null>(null);
  readonly escapeBlocked = input(false);
  readonly saved = output<string | null>();
  readonly closed = output<void>();
  readonly conflictDetected = output<ParsedInventoryItemError>();
  readonly itemGone = output<void>();
}

@Component({
  selector: 'app-inventory-item-detail',
  template: '',
})
class DetailStub {
  readonly visible = model<boolean>(false);
  readonly itemId = input<string | null>(null);
  readonly focusFallback = input<HTMLElement | null>(null);
  readonly escapeBlocked = input(false);
  readonly editRequested = output<InventoryItemDto>();
  readonly changed = output<void>();
  readonly conflictDetected = output<ParsedInventoryItemError>();
  readonly itemGone = output<void>();
}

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

const sampleConsumable = {
  id: 'item-001',
  orchardId: 'orchard-001',
  itemType: 'ConsumableMaterial',
  itemName: 'Phân NPK 16-16-8',
  stockUnitId: 'unit-001',
  stockUnitName: 'Bao',
  inputProductId: 'prod-001',
  inputProductName: 'NPK 16-16-8 Standard',
  purchasePackage: 'Bao 50kg',
  purchasePackageUnitId: null,
  purchasePackageUnitName: null,
  conversionFactorLocked: false,
  conversionFactor: 1,
  onHandQuantity: 1234.5678,
  reservedQuantity: 100,
  availableQuantity: 1134.5678,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: 14200,
  status: 'Active',
  rowVersion: 'ver-001',
} satisfies InventoryItemDto;

const sampleTool = {
  id: 'item-002',
  orchardId: 'orchard-001',
  itemType: 'ReusableTool',
  itemName: 'Kéo cắt cành',
  stockUnitId: 'unit-002',
  stockUnitName: 'Cái',
  inputProductId: null,
  inputProductName: null,
  purchasePackage: null,
  purchasePackageUnitId: null,
  purchasePackageUnitName: null,
  conversionFactorLocked: false,
  conversionFactor: 1,
  onHandQuantity: 3,
  reservedQuantity: 0,
  availableQuantity: 3,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: null,
  status: 'Retired',
  rowVersion: 'ver-002',
} satisfies InventoryItemDto;

const sampleOrchardOnlyConsumable = {
  id: 'item-003',
  orchardId: 'orchard-001',
  itemType: 'ConsumableMaterial',
  itemName: 'Phân ủ hoai mục',
  stockUnitId: 'unit-003',
  stockUnitName: 'Tấn',
  inputProductId: null,
  inputProductName: null,
  purchasePackage: null,
  purchasePackageUnitId: null,
  purchasePackageUnitName: null,
  conversionFactorLocked: false,
  conversionFactor: 1,
  onHandQuantity: 2,
  reservedQuantity: 0,
  availableQuantity: 2,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: 500000,
  status: 'Active',
  rowVersion: 'ver-003',
} satisfies InventoryItemDto;

describe('InventoryItemList', () => {
  let fixture: ComponentFixture<InventoryItemList>;
  let translate: TranslateService;

  let mockItems: WritableSignal<InventoryItemDto[]>;
  let mockTotalCount: WritableSignal<number>;
  let mockPageIndex: WritableSignal<number>;
  let mockPageSize: WritableSignal<PageSize>;
  let mockFilter: WritableSignal<InventoryItemFilter>;
  let mockLoading: WritableSignal<boolean>;
  let mockLoadError: WritableSignal<ParsedInventoryItemError | null>;
  let mockOrchardState: WritableSignal<InventoryOrchardState>;
  let mockOrchardName: WritableSignal<string>;

  let fakeService: {
    items: WritableSignal<InventoryItemDto[]>;
    totalCount: WritableSignal<number>;
    pageIndex: WritableSignal<number>;
    pageSize: WritableSignal<PageSize>;
    filter: WritableSignal<InventoryItemFilter>;
    loading: WritableSignal<boolean>;
    loadError: WritableSignal<ParsedInventoryItemError | null>;
    orchardState: WritableSignal<InventoryOrchardState>;
    orchardName: WritableSignal<string>;
    init: ReturnType<typeof vi.fn>;
    retryContext: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
    setFilter: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockItems = signal<InventoryItemDto[]>([]);
    mockTotalCount = signal<number>(0);
    mockPageIndex = signal<number>(0);
    mockPageSize = signal<PageSize>(12);
    mockFilter = signal<InventoryItemFilter>({ ...INVENTORY_ITEM_DEFAULT_FILTER });
    mockLoading = signal<boolean>(false);
    mockLoadError = signal<ParsedInventoryItemError | null>(null);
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
      orchardState: mockOrchardState,
      orchardName: mockOrchardName,
      init: vi.fn().mockResolvedValue(undefined),
      retryContext: vi.fn().mockResolvedValue(undefined),
      load: vi.fn().mockResolvedValue(undefined),
      setFilter: vi.fn().mockImplementation((f: InventoryItemFilter) => {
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
    };

    await TestBed.configureTestingModule({
      imports: [InventoryItemList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: InventoryItemService, useValue: fakeService },
      ],
    })
      .overrideComponent(InventoryItemList, {
        remove: { imports: [InventoryItemForm, InventoryItemDetail] },
        add: { imports: [FormStub, DetailStub] },
      })
      .compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(InventoryItemList);
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.querySelectorAll('.p-confirmdialog, .p-dialog, .p-tooltip').forEach((el) => {
      el.remove();
    });
  });

  /**
   * Returns the form stub rendered by the list page and asserts its type.
   *
   * @returns {FormStub} The single form stub instance in the fixture.
   */
  function getFormStub(): FormStub {
    const debugEl = fixture.debugElement.query(By.directive(FormStub));
    expect(debugEl).not.toBeNull();
    const instance = debugEl.componentInstance;
    expect(instance instanceof FormStub).toBe(true);
    if (!(instance instanceof FormStub)) {
      throw new Error('Expected FormStub instance');
    }
    return instance;
  }

  /**
   * Returns the detail drawer stub rendered by the list page and asserts its type.
   *
   * @returns {DetailStub} The single detail stub instance in the fixture.
   */
  function getDetailStub(): DetailStub {
    const debugEl = fixture.debugElement.query(By.directive(DetailStub));
    expect(debugEl).not.toBeNull();
    const instance = debugEl.componentInstance;
    expect(instance instanceof DetailStub).toBe(true);
    if (!(instance instanceof DetailStub)) {
      throw new Error('Expected DetailStub instance');
    }
    return instance;
  }

  it('calls init on init', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fakeService.init).toHaveBeenCalled();
  });

  it('shows the orchard name in the title', async () => {
    mockOrchardName.set('Vườn Bưởi Ba Tri');
    fixture.detectChanges();
    await fixture.whenStable();

    const h1 = fixture.nativeElement.querySelector('h1');
    expect(h1).not.toBeNull();
    expect(h1?.textContent).toContain('Vườn Bưởi Ba Tri');
  });

  it('renders consumable and tool rows with link line, quantities and cost', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable, sampleTool, sampleOrchardOnlyConsumable]);
    mockTotalCount.set(3);
    fixture.detectChanges();
    await fixture.whenStable();

    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows.length).toBe(3);

    const row0 = rows.item(0);
    expect(row0).not.toBeNull();
    if (row0) {
      const cells = row0.querySelectorAll('td:not(.app-table-ordinal)');
      expect(cells.length).toBe(9);
      expect(cells.item(0)?.textContent).toContain('Phân NPK 16-16-8');
      expect(cells.item(0)?.textContent).toContain(
        viCatalog['Linked: {{name}}'].replace('{{name}}', 'NPK 16-16-8 Standard'),
      );
      expect(cells.item(1)?.textContent?.trim()).toBe(viCatalog['Consumable']);
      expect(cells.item(2)?.textContent?.trim()).toBe('Bao');
      expect(cells.item(3)?.textContent?.trim()).toBe('1.234,5678');
      expect(cells.item(4)?.textContent?.trim()).toBe('100');
      expect(cells.item(5)?.textContent?.trim()).toBe('1.134,5678');
      expect(cells.item(6)?.textContent?.replace(/\s+/g, ' ').trim()).toBe('14.200 đ');
      expect(cells.item(7)?.textContent?.trim()).toBe(viCatalog['In use']);
    }

    const row1 = rows.item(1);
    expect(row1).not.toBeNull();
    if (row1) {
      const cells = row1.querySelectorAll('td:not(.app-table-ordinal)');
      expect(cells.length).toBe(9);
      expect(cells.item(0)?.textContent).toContain('Kéo cắt cành');
      expect(cells.item(0)?.textContent).toContain(viCatalog['Tool · not linked to the catalog']);
      expect(cells.item(1)?.textContent?.trim()).toBe(viCatalog['Tool']);
      expect(cells.item(2)?.textContent?.trim()).toBe('Cái');
      expect(cells.item(3)?.textContent?.trim()).toBe('3');
      expect(cells.item(4)?.textContent?.trim()).toBe('0');
      expect(cells.item(5)?.textContent?.trim()).toBe('3');
      expect(cells.item(6)?.textContent?.trim()).toBe(viCatalog['Not available']);
      expect(cells.item(7)?.textContent?.trim()).toBe(viCatalog['Retired']);
    }

    const row2 = rows.item(2);
    expect(row2).not.toBeNull();
    if (row2) {
      const cells = row2.querySelectorAll('td:not(.app-table-ordinal)');
      expect(cells.length).toBe(9);
      expect(cells.item(0)?.textContent).toContain('Phân ủ hoai mục');
      expect(cells.item(0)?.textContent).toContain(viCatalog['Orchard-only item']);
      expect(cells.item(1)?.textContent?.trim()).toBe(viCatalog['Consumable']);
      expect(cells.item(2)?.textContent?.trim()).toBe('Tấn');
      expect(cells.item(3)?.textContent?.trim()).toBe('2');
      expect(cells.item(4)?.textContent?.trim()).toBe('0');
      expect(cells.item(5)?.textContent?.trim()).toBe('2');
      expect(cells.item(6)?.textContent?.replace(/\s+/g, ' ').trim()).toBe('500.000 đ');
      expect(cells.item(7)?.textContent?.trim()).toBe(viCatalog['In use']);
    }
  });

  it('shows Not available when weightedAverageCost is null', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleTool]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['Not available']);
  });

  it('shows Edit only for active items', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable, sampleTool]);
    mockTotalCount.set(2);
    fixture.detectChanges();
    await fixture.whenStable();

    const editButtons = fixture.debugElement.queryAll(By.css('p-button[icon="pi pi-pencil"]'));
    expect(editButtons.length).toBe(1);

    const viewButtons = fixture.debugElement.queryAll(By.css('p-button[icon="pi pi-eye"]'));
    expect(viewButtons.length).toBe(2);
  });

  it('maps applied filters to InventoryItemFilter', async () => {
    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();

    const filterComp = fixture.debugElement.query(By.directive(AppFilterComponent));
    expect(filterComp).not.toBeNull();

    filterComp.triggerEventHandler('filterApply', {
      values: {
        searchTerm: 'Phân bón',
        itemType: 'ConsumableMaterial',
        status: 'Active',
      },
      sort: null,
    });
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith({
      searchTerm: 'Phân bón',
      itemType: 'ConsumableMaterial',
      status: 'Active',
      sort: null,
    });
  });

  it('passes the five inventory sort columns to the filter', async () => {
    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();

    const filterComp = fixture.debugElement.query(By.directive(AppFilterComponent));
    expect(filterComp).not.toBeNull();
    const filter = filterComp.injector.get(AppFilterComponent);

    expect(filter.sortFields()?.map((f) => f.key)).toEqual([
      'ItemName',
      'ItemType',
      'Status',
      'OnHandQuantity',
      'AvailableQuantity',
    ]);
  });

  it('maps the applied sort to the inventory filter', async () => {
    mockOrchardState.set('ready');
    fixture.detectChanges();
    await fixture.whenStable();

    const filterComp = fixture.debugElement.query(By.directive(AppFilterComponent));
    expect(filterComp).not.toBeNull();

    filterComp.triggerEventHandler('filterApply', {
      values: {
        searchTerm: '',
        itemType: null,
        status: null,
      },
      sort: { sortBy: 'AvailableQuantity', sortType: 'DESC' },
    });
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith({
      searchTerm: '',
      itemType: null,
      status: null,
      sort: { sortBy: 'AvailableQuantity', sortDirection: 'Desc' },
    });
  });

  it('does not treat a sort-only filter as a filtered empty state', async () => {
    mockOrchardState.set('ready');
    mockLoading.set(false);
    mockItems.set([]);
    mockFilter.set({
      ...INVENTORY_ITEM_DEFAULT_FILTER,
      sort: { sortBy: 'ItemName', sortDirection: 'Desc' },
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No items yet']);
    expect(fixture.nativeElement.textContent).not.toContain(
      viCatalog['No items match the filters'],
    );
  });

  it('clear filters resets the filter form and the service filter', async () => {
    mockOrchardState.set('ready');
    fixture.detectChanges();
    fixture.componentInstance['onFilterApply']({
      values: { searchTerm: 'Phân bón', itemType: 'ConsumableMaterial' },
      sort: null,
    });
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    const filterComp = fixture.debugElement.query(By.directive(AppFilterComponent));
    expect(filterComp).not.toBeNull();
    const filterInstance = filterComp.componentInstance;
    expect(filterInstance instanceof AppFilterComponent).toBe(true);

    if (filterInstance instanceof AppFilterComponent) {
      const onResetSpy = vi.spyOn(filterInstance, 'onReset');

      const buttons = fixture.debugElement.queryAll(By.directive(Button));
      const resetBtn = buttons.find((b) =>
        b.nativeElement.textContent?.includes(viCatalog['Reset']),
      );
      expect(resetBtn).toBeDefined();

      if (resetBtn) {
        const nativeBtn = resetBtn.nativeElement.querySelector('button');
        if (nativeBtn) {
          nativeBtn.click();
        } else {
          resetBtn.nativeElement.click();
        }
      }
      await fixture.whenStable();

      expect(onResetSpy).toHaveBeenCalled();
      expect(fakeService.setFilter).toHaveBeenCalledWith(INVENTORY_ITEM_DEFAULT_FILTER);
    }
  });

  it('shows no-orchard, orchard-not-found and orchard-error states; retry calls retryContext', async () => {
    // noOrchard state
    mockOrchardState.set('noOrchard');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No orchard assigned yet']);
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog[
        'Your account is not assigned to an orchard. Contact the cooperative representative.'
      ],
    );

    // orchardNotFound state
    mockOrchardState.set('orchardNotFound');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog['Orchard not found']);
    expect(fixture.nativeElement.textContent).toContain(
      viCatalog['The orchard does not exist or you do not manage it.'],
    );

    // error state
    mockOrchardState.set('error');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load your orchard"]);

    const retryBtn = fixture.debugElement
      .queryAll(By.css('p-button'))
      .find((b) => b.nativeElement.textContent?.includes(viCatalog['Try again']));
    expect(retryBtn).toBeDefined();
    if (retryBtn) {
      const nativeBtn = retryBtn.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      } else {
        retryBtn.nativeElement.click();
      }
    }
    await fixture.whenStable();
    expect(fakeService.retryContext).toHaveBeenCalled();
  });

  it('shows the inventory load error with and without trace id and retries via load()', async () => {
    mockOrchardState.set('ready');
    mockLoadError.set({
      kind: 'network',
      status: 500,
      traceId: 'TRC-INV-12345',
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load the inventory"]);
    expect(fixture.nativeElement.outerHTML).not.toContain('TRC-INV-12345');

    // Without trace id
    mockLoadError.set({
      kind: 'network',
      status: 500,
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog["Couldn't load the inventory"]);
    expect(fixture.nativeElement.textContent).not.toContain('TRC-INV-12345');
    expect(fixture.nativeElement.outerHTML).not.toContain('Trace ID');

    fakeService.load.mockClear();
    fakeService.retryContext.mockClear();

    const retryBtn = fixture.debugElement
      .queryAll(By.css('p-button'))
      .find((b) => b.nativeElement.textContent?.includes(viCatalog['Try again']));
    expect(retryBtn).toBeDefined();
    if (retryBtn) {
      const nativeBtn = retryBtn.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      } else {
        retryBtn.nativeElement.click();
      }
    }
    await fixture.whenStable();

    expect(fakeService.load).toHaveBeenCalledTimes(1);
    expect(fakeService.retryContext).not.toHaveBeenCalled();
  });

  it('shows skeleton while loading the first page', async () => {
    mockOrchardState.set('loading');
    mockLoading.set(true);
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    const skeletons = fixture.debugElement.queryAll(By.css('p-skeleton'));
    expect(skeletons.length).toBeGreaterThan(0);
    expect(fixture.debugElement.query(By.directive(AppTableComponent))).toBeNull();
  });

  it('keeps the same table from the first inventory request to the empty result', async () => {
    mockOrchardState.set('ready');
    mockLoading.set(true);
    mockItems.set([]);
    mockTotalCount.set(0);
    await fixture.whenStable();

    const table = fixture.nativeElement.querySelector('app-table');
    expect(table?.getAttribute('data-loading-mode')).toBe('skeleton');
    expect(table?.querySelector('thead')?.textContent).toContain(viCatalog['Item']);
    expect(table?.querySelectorAll('tbody p-skeleton').length).toBeGreaterThan(0);
    expect(table?.textContent).not.toContain(viCatalog['No items yet']);
    expect(fixture.debugElement.query(By.directive(AppPaginationComponent))).toBeNull();

    mockLoading.set(false);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('app-table')).toBe(table);
    expect(table?.querySelector('tbody')?.textContent).toContain(viCatalog['No items yet']);
    expect(table?.querySelector('p-skeleton')).toBeNull();
    expect(fixture.debugElement.query(By.directive(AppPaginationComponent))).toBeNull();
  });

  it('keeps the table and passes loading to app-table while reloading', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    mockLoading.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const tableDebug = fixture.debugElement.query(By.directive(AppTableComponent));
    expect(tableDebug).not.toBeNull();
    if (tableDebug) {
      expect(tableDebug.componentInstance.loading()).toBe(true);
    }

    const skeletons = fixture.debugElement.queryAll(By.css('p-skeleton'));
    expect(skeletons.length).toBe(0);
  });

  it('shows empty and filtered-empty states', async () => {
    mockOrchardState.set('ready');
    mockLoading.set(false);
    mockItems.set([]);
    mockFilter.set({ ...INVENTORY_ITEM_DEFAULT_FILTER });
    fixture.detectChanges();
    await fixture.whenStable();

    // Empty unfiltered state
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No items yet']);
    const table = fixture.nativeElement.querySelector('app-table');
    expect(table?.querySelector('tbody')?.textContent).toContain(viCatalog['No items yet']);
    expect(fixture.debugElement.query(By.directive(AppPaginationComponent))).toBeNull();

    // Empty filtered state
    mockFilter.set({ searchTerm: 'keyword', itemType: null, status: null, sort: null });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No items match the filters']);
    expect(table?.querySelector('tbody')?.textContent).not.toContain(viCatalog['No items yet']);
    expect(fixture.nativeElement.querySelector('app-table')).toBe(table);
  });

  it('updates column headers on a same-language dictionary update', async () => {
    translate.setTranslation('vi', {}, false);
    translate.use('vi');
    const localFixture = TestBed.createComponent(InventoryItemList);
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    localFixture.detectChanges();
    await localFixture.whenStable();

    const headersBefore: string[] = [];
    for (const th of localFixture.nativeElement.querySelectorAll('th')) {
      if (th instanceof HTMLElement) {
        headersBefore.push(th.textContent?.trim() ?? '');
      }
    }
    expect(headersBefore).toContain('Item');

    // Same-language dictionary update: no use() call, so only onTranslationChange can refresh the headers.
    translate.setTranslation('vi', viCatalog, true);
    localFixture.detectChanges();
    await localFixture.whenStable();

    const headersAfter: string[] = [];
    for (const th of localFixture.nativeElement.querySelectorAll('th')) {
      if (th instanceof HTMLElement) {
        headersAfter.push(th.textContent?.trim() ?? '');
      }
    }
    expect(headersAfter).toContain(viCatalog['Item']);
  });

  it('forwards page changes to setPage', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(25);
    fixture.detectChanges();
    await fixture.whenStable();

    const pagination = fixture.debugElement.query(By.directive(AppPaginationComponent));
    expect(pagination).not.toBeNull();

    const pageEvent: PageChangeEvent = { pageIndex: 1, pageSize: 12, first: 12 };
    pagination.triggerEventHandler('pageChange', pageEvent);
    await fixture.whenStable();

    expect(fakeService.setPage).toHaveBeenCalledWith(pageEvent);
  });

  it('icon-only buttons have translated aria-labels', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const buttons = fixture.debugElement.queryAll(By.css('button[aria-label]'));
    const labels = buttons.map((btn) => btn.nativeElement.getAttribute('aria-label'));

    expect(labels).toContain(viCatalog['View details']);
    expect(labels).toContain(viCatalog['Edit']);
  });

  it('opens and closes Add from the one projected button with and without inventory rows', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const formStub = getFormStub();
    expect(formStub.visible()).toBe(false);
    for (const items of [[sampleConsumable], []]) {
      mockItems.set(items);
      mockTotalCount.set(items.length);
      await fixture.whenStable();

      const addButtons = [...root.querySelectorAll('button')].filter(
        (button) => button.textContent?.trim() === viCatalog['Add item'],
      );
      expect(addButtons).toHaveLength(1);
      const addButton = addButtons[0];
      expect(addButton?.matches('app-filter .app-filter-actions button[appFilterActions]')).toBe(
        true,
      );
      expect(addButton?.type).toBe('button');
      fakeService.setFilter.mockClear();
      addButton?.click();
      await fixture.whenStable();

      expect(formStub.visible()).toBe(true);
      expect(formStub.mode()).toBe('create');
      expect(formStub.item()).toBeNull();
      expect(fakeService.setFilter).not.toHaveBeenCalled();

      formStub.visible.set(false);
      await fixture.whenStable();
      formStub.closed.emit();
      expect(document.activeElement).toBe(addButton);
    }

    mockOrchardState.set('noOrchard');
    await fixture.whenStable();
    expect(root.querySelector('button[appFilterActions]')).toBeNull();
  });

  it('opens the detail drawer with the item id from the view button', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const detailStub = getDetailStub();
    expect(detailStub.visible()).toBe(false);

    const viewBtn = fixture.debugElement
      .queryAll(By.css('button[aria-label]'))
      .find((b) => b.nativeElement.getAttribute('aria-label') === viCatalog['View details']);
    expect(viewBtn).toBeDefined();
    if (viewBtn) {
      viewBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(detailStub.visible()).toBe(true);
    expect(detailStub.itemId()).toBe('item-001');
    expect(detailStub.focusFallback()).toBe(fixture.nativeElement.querySelector('h1'));
  });

  it('opens the form in edit mode from a row and keeps the detail drawer open when editing from it', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    const detailStub = getDetailStub();

    const editBtn = fixture.debugElement
      .queryAll(By.css('button[aria-label]'))
      .find((b) => b.nativeElement.getAttribute('aria-label') === viCatalog['Edit']);
    expect(editBtn).toBeDefined();
    if (editBtn) {
      editBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(formStub.visible()).toBe(true);
    expect(formStub.mode()).toBe('edit');
    expect(formStub.item()).toEqual(sampleConsumable);
    expect(detailStub.visible()).toBe(false);

    detailStub.visible.set(true);
    formStub.visible.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    detailStub.editRequested.emit(sampleTool);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(detailStub.visible()).toBe(true);
    expect(formStub.visible()).toBe(true);
    expect(formStub.mode()).toBe('edit');
    expect(formStub.item()).toEqual(sampleTool);
    expect(detailStub.escapeBlocked()).toBe(true);
    expect(formStub.escapeBlocked()).toBe(false);

    formStub.visible.set(false);
    await fixture.whenStable();
    expect(detailStub.visible()).toBe(true);
    expect(detailStub.escapeBlocked()).toBe(false);
  });

  it('shows the conflict dialog without exposing the trace ID and Draft kept when the form reports a conflict', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    const editBtn = fixture.debugElement
      .queryAll(By.css('button[aria-label]'))
      .find((b) => b.nativeElement.getAttribute('aria-label') === viCatalog['Edit']);
    if (editBtn) {
      editBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    formStub.conflictDetected.emit({
      kind: 'conflict',
      status: 409,
      traceId: 'TRC-FORM-409',
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = document.querySelector('.p-dialog');
    expect(dialog).not.toBeNull();
    expect(formStub.escapeBlocked()).toBe(true);
    const text = dialog?.textContent ?? '';
    expect(text).toContain(viCatalog["Couldn't save because of a conflict"]);
    expect(text).toContain(viCatalog['Draft kept']);
    expect(text).not.toContain('TRC-FORM-409');
    expect(text).toContain(viCatalog['Reload latest data']);
    expect(text).toContain(viCatalog['Keep viewing draft']);
    expect(text).toContain(
      viCatalog[
        'The item was just changed by someone else. Your draft is still on this screen; nothing was overwritten.'
      ],
    );
  });

  it('reload latest data closes the form, opens the detail for the item and reloads the list', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    const detailStub = getDetailStub();

    const editBtn = fixture.debugElement
      .queryAll(By.css('button[aria-label]'))
      .find((b) => b.nativeElement.getAttribute('aria-label') === viCatalog['Edit']);
    if (editBtn) {
      editBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    formStub.conflictDetected.emit({
      kind: 'conflict',
      status: 409,
      traceId: 'TRC-RELOAD-TEST',
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    fakeService.load.mockClear();

    const reloadBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes(viCatalog['Reload latest data']),
    );
    expect(reloadBtn).toBeDefined();
    if (reloadBtn) {
      reloadBtn.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(formStub.visible()).toBe(false);
    expect(detailStub.visible()).toBe(true);
    expect(detailStub.itemId()).toBe('item-001');
    expect(fakeService.load).toHaveBeenCalledTimes(1);

    const dialog = document.querySelector('.p-dialog');
    expect(dialog).toBeNull();
  });

  it('keep viewing draft closes only the dialog', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    const editBtn = fixture.debugElement
      .queryAll(By.css('button[aria-label]'))
      .find((b) => b.nativeElement.getAttribute('aria-label') === viCatalog['Edit']);
    if (editBtn) {
      editBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    formStub.conflictDetected.emit({
      kind: 'conflict',
      status: 409,
      traceId: undefined,
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.querySelector('.p-dialog')).not.toBeNull();

    const keepBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes(viCatalog['Keep viewing draft']),
    );
    expect(keepBtn).toBeDefined();
    if (keepBtn) {
      keepBtn.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.querySelector('.p-dialog')).toBeNull();
    expect(formStub.visible()).toBe(true);
  });

  it('shows only Close for conflicts coming from the detail drawer', async () => {
    mockOrchardState.set('ready');
    mockItems.set([sampleConsumable]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const detailStub = getDetailStub();
    const viewBtn = fixture.debugElement
      .queryAll(By.css('button[aria-label]'))
      .find((b) => b.nativeElement.getAttribute('aria-label') === viCatalog['View details']);
    if (viewBtn) {
      viewBtn.nativeElement.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    detailStub.conflictDetected.emit({
      kind: 'conflict',
      status: 409,
      traceId: 'TRC-DETAIL-409',
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = document.querySelector('.p-dialog');
    expect(dialog).not.toBeNull();
    const text = dialog?.textContent ?? '';
    expect(text).toContain(viCatalog["Couldn't save because of a conflict"]);
    expect(text).not.toContain(viCatalog['Draft kept']);
    expect(text).not.toContain(viCatalog['Reload latest data']);
    expect(text).not.toContain(viCatalog['Keep viewing draft']);

    const closeBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes(viCatalog['Close']),
    );
    expect(closeBtn).toBeDefined();
    if (closeBtn) {
      closeBtn.click();
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.querySelector('.p-dialog')).toBeNull();
    expect(detailStub.visible()).toBe(true);
  });

  it('reloads the list when a child reports itemGone', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    const detailStub = getDetailStub();

    fakeService.load.mockClear();
    formStub.itemGone.emit();
    await fixture.whenStable();
    expect(fakeService.load).toHaveBeenCalledTimes(1);

    fakeService.load.mockClear();
    detailStub.itemGone.emit();
    await fixture.whenStable();
    expect(fakeService.load).toHaveBeenCalledTimes(1);
  });

  it('tags rows with negative available stock as Shortage', async () => {
    mockOrchardState.set('ready');
    const shortageItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-shortage',
      onHandQuantity: 50,
      reservedQuantity: 100,
      availableQuantity: -50,
    };
    mockItems.set([shortageItem]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const row = fixture.nativeElement.querySelector('tbody tr');
    expect(row).not.toBeNull();
    const cells = row.querySelectorAll('td:not(.app-table-ordinal)');
    expect(cells[5]?.textContent).toContain(viCatalog['Shortage']);
    expect(cells[0]?.textContent).not.toContain(viCatalog['Negative stock']);
  });

  it('tags rows with negative on hand stock as Negative stock', async () => {
    mockOrchardState.set('ready');
    const negativeItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-negative',
      onHandQuantity: -20,
      reservedQuantity: 0,
      availableQuantity: -20,
    };
    mockItems.set([negativeItem]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const row = fixture.nativeElement.querySelector('tbody tr');
    expect(row).not.toBeNull();
    const cells = row.querySelectorAll('td:not(.app-table-ordinal)');
    expect(cells[0]?.textContent).toContain(viCatalog['Negative stock']);
    expect(cells[5]?.textContent).toContain(viCatalog['Shortage']);
  });

  it('does not tag rows with sufficient stock', async () => {
    mockOrchardState.set('ready');
    const sufficientItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-sufficient',
      onHandQuantity: 0,
      reservedQuantity: 0,
      availableQuantity: 0,
    };
    mockItems.set([sufficientItem]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const row = fixture.nativeElement.querySelector('tbody tr');
    expect(row).not.toBeNull();
    const text = row.textContent ?? '';
    expect(text).not.toContain(viCatalog['Shortage']);
    expect(text).not.toContain(viCatalog['Negative stock']);
  });
});
