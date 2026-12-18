import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { InputProductResult, ParsedInputProductError } from '../models/input-product.model';
import { InputProductService } from '../services/input-product.service';
import { InputProductDetail } from './input-product-detail';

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

describe('InputProductDetail', () => {
  let fixture: ComponentFixture<InputProductDetail>;
  let component: InputProductDetail;
  let translate: TranslateService;

  let mockCanManage: WritableSignal<boolean>;
  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    canManage: WritableSignal<boolean>;
    saving: WritableSignal<boolean>;
    getById: ReturnType<typeof vi.fn>;
    setStatus: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockCanManage = signal<boolean>(true);
    mockSaving = signal<boolean>(false);
    fakeService = {
      canManage: mockCanManage,
      saving: mockSaving,
      getById: vi.fn(),
      setStatus: vi.fn(),
      remove: vi.fn(),
    };
    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InputProductDetail],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: InputProductService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(InputProductDetail);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.p-confirmdialog, .p-dialog').forEach((el) => {
      el.remove();
    });
  });

  it('loads the product on show and renders key-value rows with — for null fields', async () => {
    const productWithNulls: InputProductDto = {
      id: 'prod-null',
      productName: 'Organic Compost',
      category: 'Fertilizer',
      purchasePackage: '25kg bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'ver-1',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: productWithNulls,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-null');
    component.visible.set(true);
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledWith('prod-null');
    expect(component.product()).toEqual(productWithNulls);

    const headerTitle = fixture.debugElement.query(By.css('h2'));
    expect(headerTitle.nativeElement.textContent.trim()).toBe('Organic Compost');

    const dds = fixture.debugElement.queryAll(By.css('dd'));
    expect(dds.length).toBe(10);
    expect(dds[0].nativeElement.textContent.trim()).toBe('Fertilizer');
    expect(dds[1].nativeElement.textContent.trim()).toBe('25kg bag');
    expect(dds[2].nativeElement.textContent.trim()).toBe('—');
    expect(dds[3].nativeElement.textContent.trim()).toBe('—');
    expect(dds[4].nativeElement.textContent.trim()).toBe('—');
  });

  it('uses the prefetched detail on open and still reads when asked to refresh', async () => {
    const product: InputProductDto = {
      id: 'prefetched-product',
      productName: 'Prefetched product',
      category: 'Category',
      purchasePackage: 'Package',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      status: 'Active',
      rowVersion: 'ver-1',
    };
    fixture.componentRef.setInput('productId', product.id);
    fixture.componentRef.setInput('initialProduct', product);
    component.visible.set(true);
    await fixture.whenStable();
    expect(component.product()).toEqual(product);
    expect(fakeService.getById).not.toHaveBeenCalled();

    const refreshed = { ...product, rowVersion: 'ver-2' };
    fakeService.getById.mockResolvedValueOnce({ ok: true, value: refreshed });
    await component.loadDetail();
    expect(fakeService.getById).toHaveBeenCalledExactlyOnceWith(product.id);
    expect(component.product()).toEqual(refreshed);
  });

  it('hides the footer actions when canManage is false', async () => {
    mockCanManage.set(false);
    const prod: InputProductDto = {
      id: 'prod-1',
      productName: 'NPK Fertilizer',
      category: 'Fertilizer',
      purchasePackage: '50kg',
      brand: 'Vinacam',
      manufacturer: 'Phu My',
      activeIngredient: 'NPK',
      rowVersion: 'ver-1',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prod,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-1');
    component.visible.set(true);
    await fixture.whenStable();

    const deleteBtn = fixture.debugElement.query(By.css('p-drawer [icon="pi pi-trash"]'));
    expect(deleteBtn).toBeNull();
    const editBtn = fixture.debugElement.query(By.css('p-drawer [icon="pi pi-pencil"]'));
    expect(editBtn).toBeNull();
  });

  it('shows Retire for active products and Reactivate for inactive products', async () => {
    mockCanManage.set(true);
    const activeProd: InputProductDto = {
      id: 'prod-active',
      productName: 'Active Item',
      category: 'Pesticide',
      purchasePackage: '1L',
      brand: 'Brand A',
      manufacturer: 'Mfg A',
      activeIngredient: 'Ing A',
      rowVersion: 'ver-1',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: activeProd,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-active');
    component.visible.set(true);
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeTruthy();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-replay"]'))).toBeNull();

    const inactiveProd: InputProductDto = {
      ...activeProd,
      id: 'prod-inactive',
      status: 'Inactive',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: inactiveProd,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-inactive');
    await component.loadDetail();
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeNull();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-replay"]'))).toBeTruthy();
  });

  it('retire confirm accept calls setStatus false with rowVersion, toasts and emits changed', async () => {
    mockCanManage.set(true);
    const activeProd: InputProductDto = {
      id: 'prod-1',
      productName: 'Active Item',
      category: 'Pesticide',
      purchasePackage: '1L',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-100',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: activeProd,
    } satisfies InputProductResult<InputProductDto>);
    fakeService.setStatus.mockResolvedValue({
      ok: true,
      value: undefined,
    } satisfies InputProductResult<void>);

    fixture.componentRef.setInput('productId', 'prod-1');
    component.visible.set(true);
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi
      .spyOn(confirmationService, 'confirm')
      .mockImplementation((options: Confirmation) => {
        options.accept?.();
        return confirmationService;
      });

    let changedEmitted = false;
    const changedPromise = new Promise<void>((resolve) => {
      component.changed.subscribe(() => {
        changedEmitted = true;
        resolve();
      });
    });

    component.confirmRetire();
    await changedPromise;
    await fixture.whenStable();

    expect(confirmSpy).toHaveBeenCalled();
    const confirmCall = confirmSpy.mock.calls[0][0];
    expect(confirmCall.header).toBe(viCatalog['Stop using this product?']);
    expect(confirmCall.acceptLabel).toBe(viCatalog['Stop using']);
    expect(confirmCall.rejectLabel).toBe(viCatalog['Cancel']);
    expect(confirmCall.acceptVisible).toBe(true);
    expect(confirmCall.rejectVisible).toBe(true);

    expect(fakeService.setStatus).toHaveBeenCalledWith('prod-1', false, 'rv-100');
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Product no longer in use'],
        detail: viCatalog['You can resume using this product at any time.'],
      }),
    );
    expect(changedEmitted).toBe(true);
  });

  it('reactivate confirm accept calls setStatus true', async () => {
    mockCanManage.set(true);
    const inactiveProd: InputProductDto = {
      id: 'prod-2',
      productName: 'Inactive Item',
      category: 'Pesticide',
      purchasePackage: '1L',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-200',
      status: 'Inactive',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: inactiveProd,
    } satisfies InputProductResult<InputProductDto>);
    fakeService.setStatus.mockResolvedValue({
      ok: true,
      value: undefined,
    } satisfies InputProductResult<void>);

    fixture.componentRef.setInput('productId', 'prod-2');
    component.visible.set(true);
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi
      .spyOn(confirmationService, 'confirm')
      .mockImplementation((options: Confirmation) => {
        options.accept?.();
        return confirmationService;
      });

    let changedEmitted = false;
    const changedPromise = new Promise<void>((resolve) => {
      component.changed.subscribe(() => {
        changedEmitted = true;
        resolve();
      });
    });

    component.confirmReactivate();
    await changedPromise;
    await fixture.whenStable();

    expect(confirmSpy).toHaveBeenCalled();
    const confirmCall = confirmSpy.mock.calls[0][0];
    expect(confirmCall.header).toBe(viCatalog['Resume using this product?']);
    expect(confirmCall.acceptLabel).toBe(viCatalog['Resume use']);
    expect(confirmCall.acceptVisible).toBe(true);
    expect(confirmCall.rejectVisible).toBe(true);
    expect(fakeService.setStatus).toHaveBeenCalledWith('prod-2', true, 'rv-200');
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Product available for use again'],
        detail: viCatalog['It can be selected for input campaigns and orchard inventory again.'],
      }),
    );
    expect(changedEmitted).toBe(true);
  });

  it('delete confirm accept removes, toasts, closes and emits changed', async () => {
    mockCanManage.set(true);
    const prod: InputProductDto = {
      id: 'prod-3',
      productName: 'Item to delete',
      category: 'Tool',
      purchasePackage: '1 box',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-300',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prod,
    } satisfies InputProductResult<InputProductDto>);
    fakeService.remove.mockResolvedValue({
      ok: true,
      value: undefined,
    } satisfies InputProductResult<void>);

    fixture.componentRef.setInput('productId', 'prod-3');
    component.visible.set(true);
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi
      .spyOn(confirmationService, 'confirm')
      .mockImplementation((options: Confirmation) => {
        options.accept?.();
        return confirmationService;
      });

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    component.confirmDelete();
    await fixture.whenStable();

    expect(confirmSpy).toHaveBeenCalled();
    const confirmCall = confirmSpy.mock.calls[0][0];
    expect(confirmCall.header).toBe(viCatalog['Delete product from the catalog?']);
    expect(confirmCall.acceptLabel).toBe(viCatalog['Delete product']);
    expect(confirmCall.acceptVisible).toBe(true);
    expect(confirmCall.rejectVisible).toBe(true);
    expect(confirmCall.acceptButtonProps).toEqual({ severity: 'danger' });

    expect(fakeService.remove).toHaveBeenCalledWith('prod-3', 'rv-300');
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Product deleted'],
        detail: viCatalog['The product was removed from the catalog.'],
      }),
    );
    expect(component.visible()).toBe(false);
    expect(changedEmitted).toBe(true);
  });

  it('opens the in-use dialog when delete fails with inUse and offers retire only for active products', async () => {
    mockCanManage.set(true);
    const activeProd: InputProductDto = {
      id: 'prod-active-inuse',
      productName: 'Active In Use',
      category: 'Fertilizer',
      purchasePackage: '1 bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-active',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: activeProd,
    } satisfies InputProductResult<InputProductDto>);

    const inUseError: ParsedInputProductError = {
      kind: 'inUse',
      status: 409,
      fieldErrors: {},
      formErrors: [],
    };
    fakeService.remove.mockResolvedValue({
      ok: false,
      error: inUseError,
    } satisfies InputProductResult<void>);

    fixture.componentRef.setInput('productId', 'prod-active-inuse');
    component.visible.set(true);
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi.spyOn(confirmationService, 'confirm');

    await component.remove();
    await fixture.whenStable();

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    const activeConfirm = confirmSpy.mock.calls[0][0];
    expect(activeConfirm.key).toBe('inUse');
    expect(activeConfirm.header).toBe(viCatalog['Cannot delete a product in use']);
    expect(activeConfirm.acceptLabel).toBe(viCatalog['Stop using this product']);
    expect(activeConfirm.rejectLabel).toBe(viCatalog['Close']);
    expect(activeConfirm.acceptVisible).toBe(true);
    expect(activeConfirm.rejectVisible).toBe(true);

    // Calling accept should open confirmRetire
    activeConfirm.accept?.();
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    const retireConfirm = confirmSpy.mock.calls[1][0];
    expect(retireConfirm.header).toBe(viCatalog['Stop using this product?']);

    // Now test Inactive product
    confirmSpy.mockClear();
    const inactiveProd: InputProductDto = {
      ...activeProd,
      id: 'prod-inactive-inuse',
      status: 'Inactive',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: inactiveProd,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-inactive-inuse');
    await component.loadDetail();
    await fixture.whenStable();

    await component.remove();
    await fixture.whenStable();

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    const inactiveConfirm = confirmSpy.mock.calls[0][0];
    expect(inactiveConfirm.key).toBe('inUse');
    expect(inactiveConfirm.header).toBe(viCatalog['Cannot delete a product in use']);
    expect(inactiveConfirm.acceptVisible).toBe(false);
    expect(inactiveConfirm.rejectVisible).toBe(true);
    expect(inactiveConfirm.rejectLabel).toBe(viCatalog['Close']);
  });

  it('retire product from the in-use dialog opens the retire confirmation', async () => {
    mockCanManage.set(true);
    const activeProd: InputProductDto = {
      id: 'prod-active-inuse-real',
      productName: 'Active In Use Real',
      category: 'Fertilizer',
      purchasePackage: '1 bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-real',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: activeProd,
    } satisfies InputProductResult<InputProductDto>);

    fakeService.remove.mockResolvedValue({
      ok: false,
      error: {
        kind: 'inUse',
        status: 409,
        fieldErrors: {},
        formErrors: [],
      } satisfies ParsedInputProductError,
    });

    fixture.componentRef.setInput('productId', 'prod-active-inuse-real');
    component.visible.set(true);
    await fixture.whenStable();

    // Trigger remove which fails with inUse
    await component.remove();
    await fixture.whenStable();

    // Find "Retire product" button in DOM and click it
    const retireProductBtn = Array.from(document.querySelectorAll('button')).find((b) => {
      const text = b.textContent?.trim();
      return text === viCatalog['Stop using this product'] || text === 'Stop using this product';
    });
    expect(retireProductBtn).toBeTruthy();

    retireProductBtn?.click();
    await fixture.whenStable();

    // Check the two ConfirmDialog instances themselves: the default one must now show the retire
    // confirmation and the in-use one must be closed (DOM text alone may linger in a closed dialog).
    const dialogs: ConfirmDialog[] = fixture.debugElement
      .queryAll(By.directive(ConfirmDialog))
      .map((debugEl) => debugEl.injector.get(ConfirmDialog));
    const defaultDialog = dialogs.find((dialog) => dialog.key === undefined);
    const inUseDialog = dialogs.find((dialog) => dialog.key === 'inUse');
    expect(defaultDialog?.visible).toBe(true);
    expect(defaultDialog?.header).toBe(viCatalog['Stop using this product?']);
    expect(inUseDialog?.visible).toBe(false);
  });

  it('keeps the accept button for later confirmations after an in-use dialog without accept', async () => {
    mockCanManage.set(true);
    const inactiveProd: InputProductDto = {
      id: 'prod-inactive-del',
      productName: 'Inactive Item Del',
      category: 'Fertilizer',
      purchasePackage: '1 bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-1',
      status: 'Inactive',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: inactiveProd,
    } satisfies InputProductResult<InputProductDto>);

    fakeService.remove.mockResolvedValue({
      ok: false,
      error: {
        kind: 'inUse',
        status: 409,
        fieldErrors: {},
        formErrors: [],
      } satisfies ParsedInputProductError,
    });

    fixture.componentRef.setInput('productId', 'prod-inactive-del');
    component.visible.set(true);
    await fixture.whenStable();

    // Open in-use dialog without accept button
    await component.remove();
    await fixture.whenStable();

    // Open delete confirmation
    component.confirmDelete();
    await fixture.whenStable();

    const deleteBtn = Array.from(document.querySelectorAll('button')).find((b) => {
      const text = b.textContent?.trim();
      return text === viCatalog['Delete product'] || text === 'Delete product';
    });
    expect(deleteBtn).toBeTruthy();
  });

  it('hides actions while a different product is loading', async () => {
    mockCanManage.set(true);
    const prodA: InputProductDto = {
      id: 'prod-A',
      productName: 'Product A',
      category: 'Fertilizer',
      purchasePackage: '50kg',
      brand: 'Brand A',
      manufacturer: 'Mfg A',
      activeIngredient: 'Ing A',
      rowVersion: 'v1',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValueOnce({
      ok: true,
      value: prodA,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-A');
    component.visible.set(true);
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.css('[icon="pi pi-trash"]'))).toBeTruthy();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-pencil"]'))).toBeTruthy();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeTruthy();

    let resolveB!: (value: InputProductResult<InputProductDto>) => void;
    fakeService.getById.mockReturnValueOnce(
      new Promise<InputProductResult<InputProductDto>>((resolve) => {
        resolveB = resolve;
      }),
    );

    fixture.componentRef.setInput('productId', 'prod-B');
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(component.loading()).toBe(true);
    expect(component.product()).toBeNull();

    expect(fixture.debugElement.query(By.css('[icon="pi pi-trash"]'))).toBeNull();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-pencil"]'))).toBeNull();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeNull();

    const prodB: InputProductDto = {
      ...prodA,
      id: 'prod-B',
      productName: 'Product B',
    };
    resolveB({ ok: true, value: prodB });
    await Promise.resolve();
    await fixture.whenStable();

    expect(component.loading()).toBe(false);
    expect(component.product()).toEqual(prodB);
    expect(fixture.debugElement.query(By.css('[icon="pi pi-trash"]'))).toBeTruthy();
  });

  it('ignores a late delete result after the drawer was reopened for another product', async () => {
    mockCanManage.set(true);
    const prodA: InputProductDto = {
      id: 'prod-A',
      productName: 'Product A',
      category: 'Fertilizer',
      purchasePackage: '50kg',
      brand: 'Brand A',
      manufacturer: 'Mfg A',
      activeIngredient: 'Ing A',
      rowVersion: 'v1',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prodA,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-A');
    component.visible.set(true);
    await fixture.whenStable();

    let resolveDelete!: (value: InputProductResult<void>) => void;
    fakeService.remove.mockReturnValue(
      new Promise<InputProductResult<void>>((resolve) => {
        resolveDelete = resolve;
      }),
    );

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    void component.remove();
    await fixture.whenStable();

    const prodB: InputProductDto = {
      ...prodA,
      id: 'prod-B',
      productName: 'Product B',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prodB,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-B');
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    resolveDelete({ ok: true, value: undefined });
    await fixture.whenStable();

    expect(component.visible()).toBe(true);
    expect(mockMessageService.add).not.toHaveBeenCalled();
    expect(changedEmitted).toBe(false);
  });

  it('renders product names containing markup as plain text in confirmations', async () => {
    mockCanManage.set(true);
    const markupName = '<img src=x onerror=alert(1)>Phân bón';
    const prodMarkup: InputProductDto = {
      id: 'prod-markup',
      productName: markupName,
      category: 'Fertilizer',
      purchasePackage: '1 bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'v-markup',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prodMarkup,
    } satisfies InputProductResult<InputProductDto>);

    fixture.componentRef.setInput('productId', 'prod-markup');
    component.visible.set(true);
    await fixture.whenStable();

    component.confirmDelete();
    await fixture.whenStable();

    const dialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(dialogEl).toBeTruthy();

    const imgEl = dialogEl?.querySelector('img');
    expect(imgEl).toBeNull();

    const messageEl = dialogEl?.querySelector('.p-confirmdialog-message, p-confirmdialog span');
    expect(messageEl?.textContent).toContain(markupName);
  });

  it('reloads detail and emits conflictDetected on ConcurrencyConflict without toasting', async () => {
    mockCanManage.set(true);
    const prod: InputProductDto = {
      id: 'prod-conflict',
      productName: 'Conflicted Item',
      category: 'Fertilizer',
      purchasePackage: '1 bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-old',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prod,
    } satisfies InputProductResult<InputProductDto>);

    const conflictError: ParsedInputProductError = {
      kind: 'conflict',
      status: 409,
      fieldErrors: {},
      formErrors: [],
    };
    fakeService.setStatus.mockResolvedValue({
      ok: false,
      error: conflictError,
    } satisfies InputProductResult<void>);

    fixture.componentRef.setInput('productId', 'prod-conflict');
    component.visible.set(true);
    await fixture.whenStable();

    let emittedConflict: ParsedInputProductError | null = null;
    component.conflictDetected.subscribe((err) => {
      emittedConflict = err;
    });

    fakeService.getById.mockClear();
    const refreshedProd: InputProductDto = {
      ...prod,
      rowVersion: 'rv-new',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: refreshedProd,
    } satisfies InputProductResult<InputProductDto>);

    await component.changeStatus(false);
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledWith('prod-conflict');
    expect(emittedConflict).toEqual(conflictError);
    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('reloads detail on statusChanged and closes with productGone on notFound', async () => {
    mockCanManage.set(true);
    const prod: InputProductDto = {
      id: 'prod-sc',
      productName: 'Status Changed Item',
      category: 'Fertilizer',
      purchasePackage: '1 bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-sc',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prod,
    } satisfies InputProductResult<InputProductDto>);

    fakeService.setStatus.mockResolvedValue({
      ok: false,
      error: {
        kind: 'statusChanged',
        status: 409,
        fieldErrors: {},
        formErrors: [],
      } satisfies ParsedInputProductError,
    });

    fixture.componentRef.setInput('productId', 'prod-sc');
    component.visible.set(true);
    await fixture.whenStable();

    let changedCount = 0;
    component.changed.subscribe(() => {
      changedCount++;
    });

    fakeService.getById.mockClear();
    await component.changeStatus(false);
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledWith('prod-sc');
    expect(changedCount).toBe(1);

    // Now test notFound
    fakeService.remove.mockResolvedValue({
      ok: false,
      error: {
        kind: 'notFound',
        status: 404,
        fieldErrors: {},
        formErrors: [],
      } satisfies ParsedInputProductError,
    });

    let goneCount = 0;
    component.productGone.subscribe(() => {
      goneCount++;
    });

    await component.remove();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(goneCount).toBe(1);
  });

  it('shows load error with retry', async () => {
    fakeService.getById.mockResolvedValue({
      ok: false,
      error: {
        kind: 'network',
        status: 0,
        fieldErrors: {},
        formErrors: [],
      } satisfies ParsedInputProductError,
    });

    fixture.componentRef.setInput('productId', 'prod-error');
    component.visible.set(true);
    await fixture.whenStable();

    expect(component.loadFailed()).toBe(true);
    const errorContainer = fixture.debugElement.query(By.css('.pi-cloud'))?.parent;
    expect(errorContainer).toBeTruthy();

    const retryButton = errorContainer?.query(By.css('p-button'));
    expect(retryButton).toBeTruthy();

    // Retry succeeds
    const prod: InputProductDto = {
      id: 'prod-error',
      productName: 'Recovered Item',
      category: 'Fertilizer',
      purchasePackage: '1 bag',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      rowVersion: 'rv-rec',
      status: 'Active',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: prod,
    } satisfies InputProductResult<InputProductDto>);

    expect(fakeService.getById).toHaveBeenCalledTimes(1);

    if (!retryButton) {
      throw new Error('Retry button not found');
    }
    const nativeBtn: HTMLButtonElement | null =
      retryButton.nativeElement.querySelector('button') ?? retryButton.nativeElement;
    nativeBtn?.click();
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledTimes(2);
    expect(component.loadFailed()).toBe(false);
    expect(component.product()).toEqual(prod);
    const title = fixture.debugElement.query(By.css('h2'));
    expect(title.nativeElement.textContent.trim()).toBe('Recovered Item');
  });
});
