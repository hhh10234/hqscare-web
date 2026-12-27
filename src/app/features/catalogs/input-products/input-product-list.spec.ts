import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input, model, output, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { MasterDataStatus } from '@api/models/master-data-status';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { INPUT_PRODUCT_DEFAULT_FILTER } from './constants/input-product.constants';
import { InputProductDetail } from './components/input-product-detail';
import { InputProductForm } from './components/input-product-form';
import {
  InputProductFilter,
  InputProductResult,
  ParsedInputProductError,
} from './models/input-product.model';
import { InputProductService } from './services/input-product.service';
import { InputProductList } from './input-product-list';

@Component({
  selector: 'app-input-product-form',
  template: '',
})
class FormStub {
  readonly visible = model<boolean>(false);
  readonly mode = input<'create' | 'edit'>('create');
  readonly product = input<InputProductDto | null>(null);
  readonly saved = output<string | null>();
  readonly conflictDetected = output<ParsedInputProductError>();
  readonly productGone = output<void>();
}

@Component({
  selector: 'app-input-product-detail',
  template: '',
})
class DetailStub {
  readonly visible = model<boolean>(false);
  readonly productId = input<string | null>(null);
  readonly initialProduct = input<InputProductDto | null>(null);
  readonly editRequested = output<InputProductDto>();
  readonly changed = output<void>();
  readonly conflictDetected = output<ParsedInputProductError>();
  readonly productGone = output<void>();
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

const activeStatus: MasterDataStatus = 'Active';
const inactiveStatus: MasterDataStatus = 'Inactive';

const sampleProduct1: InputProductDto = {
  id: 'prod-001',
  productName: 'NPK 20-20-15 Standard',
  category: 'Fertilizer',
  purchasePackage: 'Bag 50kg',
  brand: 'Phu My',
  manufacturer: 'PVFCCo',
  activeIngredient: 'N 20%, P 20%, K 15%',
  status: activeStatus,
  rowVersion: 'ver-001',
};

const sampleProduct2: InputProductDto = {
  id: 'prod-002',
  productName: 'Bio Shield 500EC',
  category: 'Pesticide',
  purchasePackage: 'Bottle 500ml',
  brand: 'Bayer',
  manufacturer: 'Bayer CropScience',
  activeIngredient: null,
  status: inactiveStatus,
  rowVersion: 'ver-002',
};

/**
 * Exposes settlement of a pending read to exercise ordering across UI sessions.
 * @template T
 * @returns {{promise: Promise<T>, resolve: (value: T) => void, reject: (reason: unknown) => void}} Deferred read controls.
 */
function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
} {
  let resolve: (value: T) => void = () => {
    throw new Error('Uninitialized deferred read');
  };
  let reject: (reason: unknown) => void = () => {
    throw new Error('Uninitialized deferred read');
  };
  const promise = new Promise<T>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('InputProductList', () => {
  let fixture: ComponentFixture<InputProductList>;
  let translate: TranslateService;

  let mockItems: WritableSignal<InputProductDto[]>;
  let mockTotalCount: WritableSignal<number>;
  let mockPageIndex: WritableSignal<number>;
  let mockPageSize: WritableSignal<PageSize>;
  let mockFilter: WritableSignal<InputProductFilter>;
  let mockLoading: WritableSignal<boolean>;
  let mockLoadError: WritableSignal<ParsedInputProductError | null>;
  let mockCanManage: WritableSignal<boolean>;
  let fakeService: {
    items: WritableSignal<InputProductDto[]>;
    totalCount: WritableSignal<number>;
    pageIndex: WritableSignal<number>;
    pageSize: WritableSignal<PageSize>;
    filter: WritableSignal<InputProductFilter>;
    loading: WritableSignal<boolean>;
    loadError: WritableSignal<ParsedInputProductError | null>;
    canManage: WritableSignal<boolean>;
    saving: WritableSignal<boolean>;
    categories: WritableSignal<readonly string[]>;
    categoriesLoading: WritableSignal<boolean>;
    categoriesFailed: WritableSignal<boolean>;
    loadCategories: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
    getById: ReturnType<typeof vi.fn>;
    setFilter: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockItems = signal<InputProductDto[]>([]);
    mockTotalCount = signal<number>(0);
    mockPageIndex = signal<number>(0);
    mockPageSize = signal<PageSize>(12);
    mockFilter = signal<InputProductFilter>({ ...INPUT_PRODUCT_DEFAULT_FILTER });
    mockLoading = signal<boolean>(false);
    mockLoadError = signal<ParsedInputProductError | null>(null);
    mockCanManage = signal<boolean>(true);

    fakeService = {
      items: mockItems,
      totalCount: mockTotalCount,
      pageIndex: mockPageIndex,
      pageSize: mockPageSize,
      filter: mockFilter,
      loading: mockLoading,
      loadError: mockLoadError,
      canManage: mockCanManage,
      saving: signal(false),
      categories: signal<readonly string[]>(['Fertilizer', 'Pesticide']),
      categoriesLoading: signal(false),
      categoriesFailed: signal(false),
      loadCategories: vi.fn().mockResolvedValue(undefined),
      load: vi.fn().mockResolvedValue(undefined),
      getById: vi.fn().mockImplementation(async (id: string) => ({
        ok: true,
        value: id === sampleProduct2.id ? sampleProduct2 : sampleProduct1,
      })),
      setFilter: vi.fn().mockImplementation((f: InputProductFilter, e: PageChangeEvent) => {
        mockFilter.set(f);
        mockPageIndex.set(e.pageIndex);
        if (isValidPageSize(e.pageSize)) {
          mockPageSize.set(e.pageSize);
        }
        return Promise.resolve();
      }),
    };

    await TestBed.configureTestingModule({
      imports: [InputProductList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: InputProductService, useValue: fakeService },
      ],
    })
      .overrideComponent(InputProductList, {
        remove: { imports: [InputProductForm, InputProductDetail] },
        add: { imports: [FormStub, DetailStub] },
      })
      .compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(InputProductList);
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.querySelectorAll('.p-confirmdialog, .p-dialog').forEach((el) => {
      el.remove();
    });
  });

  /**
   * Returns the form stub rendered by the list page and asserts its type.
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

  it('resets the service filter to default on init', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith(INPUT_PRODUCT_DEFAULT_FILTER, {
      first: 0,
      pageIndex: 0,
      pageSize: 12,
    });
  });

  it('updates column headers when the dictionary loads later', async () => {
    translate.setTranslation('vi', {}, false);
    translate.use('vi');
    const localFixture = TestBed.createComponent(InputProductList);
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    localFixture.detectChanges();
    await localFixture.whenStable();

    const headersBefore: string[] = [];
    for (const th of localFixture.nativeElement.querySelectorAll('th')) {
      if (th instanceof HTMLElement) {
        headersBefore.push(th.textContent?.trim() ?? '');
      }
    }
    expect(headersBefore).toContain('Product');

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
    expect(headersAfter).toContain(viCatalog['Product']);
  });

  it('keeps headers visible while the first page uses skeleton rows inside app-table', async () => {
    mockLoading.set(true);
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table');
    expect(table?.getAttribute('data-loading-mode')).toBe('skeleton');
    expect(table?.querySelector('thead')?.textContent).toContain(viCatalog['Product']);
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain(viCatalog['No products yet']);
    expect(root.querySelector('app-pagination button')).toBeNull();
  });

  it('keeps the table and passes loading to app-table while reloading', async () => {
    mockItems.set([sampleProduct1]);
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

  it('shows data after loading finishes', async () => {
    mockLoading.set(true);
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    const table = fixture.debugElement.query(By.directive(AppTableComponent));
    expect(table).not.toBeNull();

    mockLoading.set(false);
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.directive(AppTableComponent))?.nativeElement).toBe(
      table.nativeElement,
    );
    expect(fixture.nativeElement.textContent).toContain('NPK 20-20-15 Standard');
  });

  it('keeps VietGAP in the table and offers the current category filter in both locales', async () => {
    mockItems.set([{ ...sampleProduct1, vietGapPermittedStatus: 'Permitted' }, sampleProduct2]);
    mockTotalCount.set(2);
    fixture.detectChanges();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table');
    const text = table?.textContent;
    expect(text).toContain('NPK 20-20-15 Standard');
    expect(text).toContain('N 20%, P 20%, K 15%');
    expect(table?.querySelectorAll('thead th')).toHaveLength(8);
    expect(table?.querySelectorAll('tbody tr:first-child td')).toHaveLength(8);
    expect(table?.querySelector('thead')?.textContent).toContain('VietGAP');
    expect(table?.querySelector('thead')?.textContent).not.toContain('Trạng thái');
    expect(text).toContain('Cho phép');
    expect(text).not.toContain('Đang sử dụng');
    expect(text).not.toContain('Ngừng sử dụng');
    expect(translate.instant('In use')).toBe('Đang áp dụng');

    const filter = fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent);
    expect(filter.fields().map((field) => field.key)).toEqual(['searchTerm', 'category']);

    translate.setTranslation('en', {});
    translate.use('en');
    await fixture.whenStable();
    expect(table?.querySelector('thead')?.textContent).toContain('VietGAP');
    expect(table?.querySelector('thead')?.textContent).not.toMatch(/status/i);
    expect(table?.textContent).toContain('Permitted');
    expect(table?.textContent).not.toContain('Currently in use');
    expect(table?.textContent).not.toContain('No longer in use');
  });

  it('hides add and edit buttons and shows the read-only banner when canManage is false', async () => {
    mockCanManage.set(false);
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const banner = fixture.nativeElement.querySelector('p-message');
    expect(banner).not.toBeNull();
    if (banner) {
      expect(banner.textContent).toContain(
        viCatalog['Managed by the cooperative representative. You can view it.'],
      );
    }

    const plusIcon = fixture.nativeElement.querySelector('.pi-plus');
    expect(plusIcon).toBeNull();

    const pencilIcon = fixture.nativeElement.querySelector('.pi-pencil');
    expect(pencilIcon).toBeNull();
  });

  it('maps applied filter values to InputProductFilter and calls setFilter', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const filterDebug = fixture.debugElement.query(By.directive(AppFilterComponent));
    expect(filterDebug).not.toBeNull();

    filterDebug.componentInstance.filterApply.emit({
      values: {
        searchTerm: 'Bio',
        category: 'Pesticide',
      },
      sort: null,
    });
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenLastCalledWith(
      {
        searchTerm: 'Bio',
        category: 'Pesticide',
        status: null,
      },
      { first: 0, pageIndex: 0, pageSize: 12 },
    );
  });

  it('resets filters to the default filter', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const filterDebug = fixture.debugElement.query(By.directive(AppFilterComponent));
    expect(filterDebug).not.toBeNull();

    filterDebug.componentInstance.filterReset.emit({
      values: {},
      sort: null,
    });
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith(INPUT_PRODUCT_DEFAULT_FILTER, {
      first: 0,
      pageIndex: 0,
      pageSize: 12,
    });
  });

  it('resets applied criteria from app-filter and restores the catalog results', async () => {
    mockItems.set([]);
    mockTotalCount.set(0);
    fixture.detectChanges();
    await fixture.whenStable();

    const searchInput: HTMLInputElement | null =
      fixture.nativeElement.querySelector('input[type="text"]');
    expect(searchInput).not.toBeNull();
    if (searchInput) {
      searchInput.value = 'Nonexistent';
      searchInput.dispatchEvent(new Event('input'));
    }

    const applyButton = fixture.debugElement
      .queryAll(By.css('p-button'))
      .find((btn) => btn.nativeElement.textContent.includes(viCatalog['Apply']));
    expect(applyButton).toBeDefined();
    if (applyButton) {
      const nativeBtn = applyButton.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      }
    }
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith(
      {
        searchTerm: 'Nonexistent',
        category: '',
        status: null,
      },
      { first: 0, pageIndex: 0, pageSize: 12 },
    );

    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No products match the filters']);

    const clearButton = fixture.debugElement
      .queryAll(By.css('app-filter p-button'))
      .find((btn) => btn.nativeElement.textContent.includes(viCatalog['Reset']));
    expect(clearButton).toBeDefined();

    fakeService.setFilter.mockClear();
    if (clearButton) {
      const nativeBtn = clearButton.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      }
    }
    await fixture.whenStable();

    const restoredInput: HTMLInputElement | null =
      fixture.nativeElement.querySelector('input[type="text"]');
    expect(restoredInput?.value).toBe('');
    expect(fixture.nativeElement.textContent).toContain(viCatalog['No products yet']);
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(sampleProduct1.productName);
    expect(fakeService.setFilter).toHaveBeenCalledWith(INPUT_PRODUCT_DEFAULT_FILTER, {
      first: 0,
      pageIndex: 0,
      pageSize: 12,
    });
  });

  it('shows the empty state without filters and the filtered empty state with filters', async () => {
    mockItems.set([]);
    mockTotalCount.set(0);
    mockFilter.set({ ...INPUT_PRODUCT_DEFAULT_FILTER });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No products yet']);

    mockFilter.set({
      searchTerm: 'Nonexistent query',
      category: '',
      status: null,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No products match the filters']);

    const root: HTMLElement = fixture.nativeElement;
    const row = root.querySelector('app-table tbody td[colspan]');
    expect(row?.textContent).toContain(viCatalog['No products match the filters']);
    expect(root.querySelector('app-pagination button')).toBeNull();
    expect(root.querySelector('app-table tbody button')).toBeNull();
  });

  it('shows the translated load error and retries on click', async () => {
    mockLoadError.set({
      kind: 'network',
      status: 500,
      traceId: 'TRC-TEST-TRACE-999',
      fieldErrors: {},
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain(viCatalog["Couldn't load the catalog"]);
    expect(fixture.nativeElement.outerHTML).not.toContain('TRC-TEST-TRACE-999');
    expect(fixture.debugElement.query(By.directive(AppTableComponent))).toBeNull();

    const retryButton = fixture.debugElement
      .queryAll(By.css('p-button'))
      .find((btn) => btn.nativeElement.textContent.includes(viCatalog['Try again']));
    expect(retryButton).toBeDefined();

    fakeService.load.mockClear();
    if (retryButton) {
      const nativeBtn = retryButton.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      }
    }
    await fixture.whenStable();

    expect(fakeService.load).toHaveBeenCalledTimes(1);
  });

  it('restores applied pagination and resets to page one when the page size changes', async () => {
    mockItems.set([sampleProduct1, sampleProduct2]);
    mockTotalCount.set(50);
    fixture.detectChanges();
    await fixture.whenStable();

    const paginationDebug = fixture.debugElement.query(By.directive(AppPaginationComponent));
    expect(paginationDebug).not.toBeNull();

    paginationDebug.componentInstance.pageChange.emit({
      pageIndex: 2,
      pageSize: 25,
    });
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenLastCalledWith(INPUT_PRODUCT_DEFAULT_FILTER, {
      first: 0,
      pageIndex: 0,
      pageSize: 25,
    });
    paginationDebug.componentInstance.pageChange.emit({ first: 50, pageIndex: 2, pageSize: 25 });
    expect(fakeService.setFilter).toHaveBeenLastCalledWith(INPUT_PRODUCT_DEFAULT_FILTER, {
      first: 50,
      pageIndex: 2,
      pageSize: 25,
    });
  });

  it('icon-only buttons have translated aria-labels', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    mockCanManage.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const buttons = fixture.debugElement.queryAll(By.css('button[aria-label]'));
    const labels = buttons.map((btn) => btn.nativeElement.getAttribute('aria-label'));

    expect(labels).toContain(viCatalog['View details']);
    expect(labels).toContain(viCatalog['Edit']);
  });

  it('opens create from the same projected button with data or an empty catalog, and keeps Enter for filtering', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    mockCanManage.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    const root: HTMLElement = fixture.nativeElement;
    const createButtons = () =>
      Array.from(root.querySelectorAll('button')).filter(
        (button) => button.textContent?.trim() === viCatalog['Add product'],
      );
    const [create] = createButtons();
    expect(createButtons()).toHaveLength(1);
    expect(create?.closest('app-filter form')).not.toBeNull();
    expect(create?.type).toBe('button');
    expect(formStub.visible()).toBe(false);
    fakeService.setFilter.mockClear();
    create?.click();
    await fixture.whenStable();
    expect(fakeService.setFilter).not.toHaveBeenCalled();
    expect(formStub.visible()).toBe(true);
    expect(formStub.mode()).toBe('create');
    expect(formStub.product()).toBeNull();

    formStub.visible.set(false);
    mockItems.set([]);
    mockTotalCount.set(0);
    await fixture.whenStable();
    expect(createButtons()).toEqual([create]);
    expect(root.querySelector('app-table tbody')?.textContent).toContain(
      viCatalog['No products yet'],
    );
    create?.click();
    await fixture.whenStable();
    expect(formStub.visible()).toBe(true);
    expect(formStub.mode()).toBe('create');
    expect(formStub.product()).toBeNull();
    expect(fakeService.setFilter).not.toHaveBeenCalled();

    formStub.visible.set(false);
    const filterForm = root.querySelector<HTMLFormElement>('app-filter form');
    const search = filterForm?.querySelector<HTMLInputElement>('input[id$="-searchTerm"]');
    const apply = filterForm?.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(search).not.toBeNull();
    expect(apply?.disabled).toBe(false);
    if (search) {
      search.value = 'NPK';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(
        search.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        ),
      ).toBe(true);
    }
    // Synthetic keydown does not perform the browser's implicit form submission.
    if (apply) filterForm?.requestSubmit(apply);
    await fixture.whenStable();
    expect(formStub.visible()).toBe(false);
    expect(fakeService.setFilter).toHaveBeenCalledExactlyOnceWith(
      { ...INPUT_PRODUCT_DEFAULT_FILTER, searchTerm: 'NPK' },
      { first: 0, pageIndex: 0, pageSize: 12 },
    );

    mockCanManage.set(false);
    await fixture.whenStable();
    expect(createButtons()).toHaveLength(0);
  });

  it('opens the detail drawer with the product id from the view button', async () => {
    mockItems.set([sampleProduct1]);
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
    expect(detailStub.productId()).toBe('prod-001');
  });

  it('opens the form in edit mode from the row edit button and from detail editRequested, closing the detail', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    mockCanManage.set(true);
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
    await vi.waitFor(() => expect(formStub.visible()).toBe(true));
    expect(fakeService.getById).toHaveBeenCalledExactlyOnceWith(sampleProduct1.id);
    expect(formStub.mode()).toBe('edit');
    expect(formStub.product()).toEqual(sampleProduct1);
    expect(detailStub.visible()).toBe(false);

    detailStub.visible.set(true);
    formStub.visible.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    detailStub.editRequested.emit(sampleProduct2);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(detailStub.visible()).toBe(false);
    expect(formStub.visible()).toBe(true);
    expect(formStub.mode()).toBe('edit');
    expect(formStub.product()).toEqual(sampleProduct2);
  });

  it('shows the translated conflict dialog and keeps the draft when the form reports a conflict', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    mockCanManage.set(true);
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
      errorCode: 'Common.ConcurrencyConflict',
      traceId: 'TRC-FORM-409',
      fieldErrors: {},
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = document.querySelector('.p-dialog');
    expect(dialog).not.toBeNull();
    const text = dialog?.textContent ?? '';
    expect(text).toContain(viCatalog["Couldn't save because of a conflict"]);
    expect(text).toContain(viCatalog['Draft kept']);
    expect(dialog?.outerHTML).not.toContain('TRC-FORM-409');
    expect(text).toContain(viCatalog['Reload latest data']);
    expect(text).toContain(viCatalog['Keep viewing draft']);
  });

  it('keeps the draft after a failed explicit read and shows the fetched product only after a valid retry', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    mockCanManage.set(true);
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
      errorCode: 'Common.ConcurrencyConflict',
      traceId: 'TRC-RELOAD-TEST',
      fieldErrors: {},
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    fakeService.load.mockClear();
    expect(fakeService.getById).toHaveBeenCalledExactlyOnceWith(sampleProduct1.id);
    fakeService.getById.mockClear();
    const currentProduct = {
      ...sampleProduct1,
      productName: 'Latest product',
      rowVersion: 'ver-new',
    };
    const result = deferred<InputProductResult<InputProductDto>>();
    fakeService.getById
      .mockReturnValueOnce(result.promise)
      .mockResolvedValueOnce({ ok: true, value: sampleProduct2 })
      .mockResolvedValueOnce({ ok: true, value: currentProduct });

    const reloadBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes(viCatalog['Reload latest data']),
    );
    expect(reloadBtn).toBeDefined();
    reloadBtn?.click();
    reloadBtn?.click();
    await fixture.whenStable();
    expect(fakeService.getById).toHaveBeenCalledOnce();
    expect(formStub.visible()).toBe(true);
    expect(detailStub.visible()).toBe(false);
    expect(fakeService.load).not.toHaveBeenCalled();

    result.resolve({
      ok: false,
      error: {
        kind: 'network',
        status: 500,
        traceId: 'fixture-reload-trace',
        fieldErrors: {},
        formErrors: [],
      },
    });
    await result.promise;
    await fixture.whenStable();
    expect(formStub.visible()).toBe(true);
    expect(detailStub.visible()).toBe(false);
    expect(document.querySelector('.p-dialog')?.textContent).not.toContain('fixture-reload-trace');

    reloadBtn?.click();
    await fixture.whenStable();
    expect(formStub.visible()).toBe(true);
    expect(detailStub.visible()).toBe(false);

    reloadBtn?.click();
    await fixture.whenStable();
    expect(formStub.visible()).toBe(false);
    expect(detailStub.visible()).toBe(true);
    expect(detailStub.productId()).toBe('prod-001');
    expect(detailStub.initialProduct()).toEqual(currentProduct);
    expect(fakeService.getById.mock.calls).toEqual([['prod-001'], ['prod-001'], ['prod-001']]);
    expect(fakeService.load).toHaveBeenCalledTimes(1);

    const dialog = document.querySelector('.p-dialog');
    expect(dialog).toBeNull();
  });

  it('keep viewing draft closes only the dialog', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    mockCanManage.set(true);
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
      errorCode: 'Common.ConcurrencyConflict',
      traceId: undefined,
      fieldErrors: {},
      formErrors: [],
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

  it('ignores a completed reload after dismissing the conflict and opening another edit', async () => {
    mockItems.set([sampleProduct1, sampleProduct2]);
    mockTotalCount.set(2);
    fixture.detectChanges();
    await fixture.whenStable();
    const form = getFormStub();
    const editButtons = fixture.debugElement
      .queryAll(By.css('button[aria-label]'))
      .filter((entry) => entry.nativeElement.getAttribute('aria-label') === viCatalog['Edit']);
    expect(editButtons).toHaveLength(2);
    editButtons[0]?.nativeElement.click();
    await fixture.whenStable();

    form.conflictDetected.emit({
      kind: 'conflict',
      status: 409,
      errorCode: 'Common.ConcurrencyConflict',
      fieldErrors: {},
      formErrors: [],
    });
    await fixture.whenStable();
    const pending = deferred<InputProductResult<InputProductDto>>();
    fakeService.getById
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ ok: true, value: sampleProduct2 });
    document.querySelectorAll('button').forEach((button) => {
      if (button.textContent?.trim() === viCatalog['Reload latest data']) button.click();
    });
    await fixture.whenStable();
    document.querySelectorAll('button').forEach((button) => {
      if (button.textContent?.trim() === viCatalog['Keep viewing draft']) button.click();
    });
    await fixture.whenStable();
    editButtons[1]?.nativeElement.click();
    await fixture.whenStable();
    pending.resolve({ ok: true, value: sampleProduct1 });
    await pending.promise;
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledWith(sampleProduct1.id);
    expect(form.visible()).toBe(true);
    expect(form.product()).toEqual(sampleProduct2);
    expect(getDetailStub().visible()).toBe(false);
    expect(document.querySelector('.p-dialog')).toBeNull();
  });

  it('shows only Close for conflicts coming from the detail drawer', async () => {
    mockItems.set([sampleProduct1]);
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
      errorCode: 'Common.ConcurrencyConflict',
      traceId: 'TRC-DETAIL-409',
      fieldErrors: {},
      formErrors: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = document.querySelector('.p-dialog');
    expect(dialog).not.toBeNull();
    const text = dialog?.textContent ?? '';
    expect(text).toContain(viCatalog['Could not complete the product action']);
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

  it('reloads the list when a child reports productGone', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    const detailStub = getDetailStub();

    fakeService.load.mockClear();
    formStub.productGone.emit();
    await fixture.whenStable();
    expect(fakeService.load).toHaveBeenCalledTimes(1);

    fakeService.load.mockClear();
    detailStub.productGone.emit();
    await fixture.whenStable();
    expect(fakeService.load).toHaveBeenCalledTimes(1);
  });
});
