import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input, model, output, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputProductDto } from '@api/models/input-product-dto';
import { MasterDataStatus } from '@api/models/master-data-status';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { INPUT_PRODUCT_DEFAULT_FILTER } from '../constants/input-product.constants';
import { InputProductDetail } from '../detail/input-product-detail';
import { InputProductForm } from '../form/input-product-form';
import { InputProductFilter, ParsedInputProductError } from '../models/input-product.model';
import { InputProductService } from '../services/input-product.service';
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
    load: ReturnType<typeof vi.fn>;
    setFilter: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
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
      load: vi.fn().mockResolvedValue(undefined),
      setFilter: vi.fn().mockImplementation((f: InputProductFilter) => {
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

    expect(fakeService.setFilter).toHaveBeenCalledWith(INPUT_PRODUCT_DEFAULT_FILTER);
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

  it('shows skeleton rows while the first page is loading', async () => {
    mockLoading.set(true);
    mockItems.set([]);
    fixture.detectChanges();
    await fixture.whenStable();

    const skeletons = fixture.debugElement.queryAll(By.css('p-skeleton'));
    expect(skeletons.length).toBeGreaterThan(0);

    const tableDebug = fixture.debugElement.query(By.directive(AppTableComponent));
    expect(tableDebug).toBeNull();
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

    expect(fixture.debugElement.query(By.directive(AppTableComponent))).toBeNull();

    mockLoading.set(false);
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.directive(AppTableComponent))).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('NPK 20-20-15 Standard');
  });

  it('renders product name, active ingredient line and status tag', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('NPK 20-20-15 Standard');
    expect(text).toContain('N 20%, P 20%, K 15%');
    expect(text).toContain(viCatalog['In use']);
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
        status: 'Inactive',
      },
      sort: null,
    });
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith({
      searchTerm: 'Bio',
      category: 'Pesticide',
      status: 'Inactive',
    });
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

    expect(fakeService.setFilter).toHaveBeenCalledWith(INPUT_PRODUCT_DEFAULT_FILTER);
  });

  it('clear filters resets the filter form and the service filter', async () => {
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

    expect(fakeService.setFilter).toHaveBeenCalledWith({
      searchTerm: 'Nonexistent',
      category: '',
      status: null,
    });

    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(viCatalog['No products match the filters']);

    const clearButton = fixture.debugElement
      .queryAll(By.css('p-button'))
      .find((btn) => btn.nativeElement.textContent.includes(viCatalog['Clear filters']));
    expect(clearButton).toBeDefined();

    fakeService.setFilter.mockClear();
    if (clearButton) {
      const nativeBtn = clearButton.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      }
    }
    await fixture.whenStable();

    if (searchInput) {
      expect(searchInput.value).toBe('');
    }
    expect(fakeService.setFilter).toHaveBeenCalledWith(INPUT_PRODUCT_DEFAULT_FILTER);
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

    const clearButton = fixture.debugElement
      .queryAll(By.css('p-button'))
      .find((btn) => btn.nativeElement.textContent.includes(viCatalog['Clear filters']));
    expect(clearButton).toBeDefined();

    if (clearButton) {
      const nativeBtn = clearButton.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      }
    }
    await fixture.whenStable();

    expect(fakeService.setFilter).toHaveBeenCalledWith(INPUT_PRODUCT_DEFAULT_FILTER);
  });

  it('shows the load error with trace id and retries on click', async () => {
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
    expect(text).toContain('TRC-TEST-TRACE-999');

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

  it('forwards page changes to setPage', async () => {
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

    expect(fakeService.setPage).toHaveBeenCalledWith({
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

  it('opens the form in create mode from the header and empty-state buttons', async () => {
    mockItems.set([sampleProduct1]);
    mockTotalCount.set(1);
    mockCanManage.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const formStub = getFormStub();
    expect(formStub.visible()).toBe(false);

    const headerBtn = fixture.debugElement
      .queryAll(By.css('p-button'))
      .find((btn) => btn.nativeElement.textContent.includes(viCatalog['Add product']));
    expect(headerBtn).toBeDefined();
    if (headerBtn) {
      const nativeBtn = headerBtn.nativeElement.querySelector('button');
      if (nativeBtn) {
        nativeBtn.click();
      }
    }
    fixture.detectChanges();
    await fixture.whenStable();

    expect(formStub.visible()).toBe(true);
    expect(formStub.mode()).toBe('create');
    expect(formStub.product()).toBeNull();

    formStub.visible.set(false);
    mockItems.set([]);
    mockTotalCount.set(0);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(formStub.visible()).toBe(false);
    // Scope to the empty-state block so the header "Add product" button cannot satisfy this test.
    const emptyState = fixture.debugElement
      .queryAll(By.css('section div.text-center'))
      .find((el) => el.nativeElement.textContent.includes(viCatalog['No products yet']));
    expect(emptyState).toBeDefined();
    const emptyBtn = emptyState?.query(By.css('p-button button'));
    expect(emptyBtn).toBeTruthy();
    emptyBtn?.nativeElement.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(formStub.visible()).toBe(true);
    expect(formStub.mode()).toBe('create');
    expect(formStub.product()).toBeNull();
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
    fixture.detectChanges();
    await fixture.whenStable();

    expect(formStub.visible()).toBe(true);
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

  it('shows the conflict dialog with trace id and Draft kept when the form reports a conflict', async () => {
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
    expect(text).toContain('TRC-FORM-409');
    expect(text).toContain(viCatalog['Reload latest data']);
    expect(text).toContain(viCatalog['Keep viewing draft']);
  });

  it('reload latest data closes the form, opens the detail for the product and reloads the list', async () => {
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
      traceId: 'TRC-RELOAD-TEST',
      fieldErrors: {},
      formErrors: [],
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
    expect(detailStub.productId()).toBe('prod-001');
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
      traceId: 'TRC-DETAIL-409',
      fieldErrors: {},
      formErrors: [],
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
