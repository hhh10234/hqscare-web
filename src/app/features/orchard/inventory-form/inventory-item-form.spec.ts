import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputProductDto } from '@api/models/input-product-dto';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { UnitDto } from '@api/models/unit-dto';
import { InventoryItemFormValue, ParsedInventoryItemError } from '../models/inventory-item.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryLookupService } from '../services/inventory-lookup.service';
import { InventoryItemForm } from './inventory-item-form';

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
  conversionFactor: 1,
  conversionFactorLocked: false,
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

const sampleProduct1 = {
  id: 'prod-001',
  productName: 'NPK 16-16-8 Standard',
  category: 'Fertilizer',
  purchasePackage: 'Bao 50kg',
  manufacturer: 'DMC Chem',
  brand: 'DMC',
  activeIngredient: null,
  status: 'Active',
  rowVersion: 'v-p1',
} satisfies InputProductDto;

const sampleProduct2 = {
  id: 'prod-002',
  productName: 'Urea Ninh Bình',
  category: 'Fertilizer',
  purchasePackage: 'Bao 25kg',
  manufacturer: null,
  brand: null,
  activeIngredient: null,
  status: 'Active',
  rowVersion: 'v-p2',
} satisfies InputProductDto;

const sampleUnit1 = {
  id: 'unit-001',
  code: 'BAO',
  name: 'Bao',
  description: null,
  status: 'Active',
  rowVersion: 'v-u1',
} satisfies UnitDto;

const sampleUnit2 = {
  id: 'unit-002',
  code: 'CAI',
  name: 'Cái',
  description: null,
  status: 'Active',
  rowVersion: 'v-u2',
} satisfies UnitDto;

describe('InventoryItemForm', () => {
  let fixture: ComponentFixture<InventoryItemForm>;
  let component: InventoryItemForm;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let mockOrchardName: WritableSignal<string>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    orchardName: WritableSignal<string>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };

  let mockUnits: WritableSignal<UnitDto[]>;
  let mockProducts: WritableSignal<InputProductDto[]>;
  let mockUnitsTruncated: WritableSignal<boolean>;
  let mockProductsTruncated: WritableSignal<boolean>;
  let mockLookupLoading: WritableSignal<boolean>;
  let mockLookupFailed: WritableSignal<boolean>;
  let fakeLookup: {
    units: WritableSignal<UnitDto[]>;
    products: WritableSignal<InputProductDto[]>;
    unitsTruncated: WritableSignal<boolean>;
    productsTruncated: WritableSignal<boolean>;
    loading: WritableSignal<boolean>;
    loadFailed: WritableSignal<boolean>;
    ensureLoaded: ReturnType<typeof vi.fn>;
    reload: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  /**
   * Triggers form submission by clicking the save button.
   */
  function triggerSubmit(): void {
    const saveBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-save"] button'));
    if (saveBtn) {
      saveBtn.nativeElement.click();
    } else {
      const form = fixture.debugElement.query(By.css('form'));
      form.triggerEventHandler('ngSubmit', null);
    }
  }

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    mockOrchardName = signal<string>('Vườn Cam Sành 1');
    fakeService = {
      saving: mockSaving,
      orchardName: mockOrchardName,
      create: vi.fn(),
      update: vi.fn(),
    };

    mockUnits = signal<UnitDto[]>([sampleUnit1, sampleUnit2]);
    mockProducts = signal<InputProductDto[]>([sampleProduct1, sampleProduct2]);
    mockUnitsTruncated = signal<boolean>(false);
    mockProductsTruncated = signal<boolean>(false);
    mockLookupLoading = signal<boolean>(false);
    mockLookupFailed = signal<boolean>(false);

    fakeLookup = {
      units: mockUnits,
      products: mockProducts,
      unitsTruncated: mockUnitsTruncated,
      productsTruncated: mockProductsTruncated,
      loading: mockLookupLoading,
      loadFailed: mockLookupFailed,
      ensureLoaded: vi.fn().mockResolvedValue(undefined),
      reload: vi.fn().mockResolvedValue(undefined),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryItemForm],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: InventoryItemService, useValue: fakeService },
        { provide: InventoryLookupService, useValue: fakeLookup },
        { provide: MessageService, useValue: mockMessageService },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(InventoryItemForm);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('loads lookups on show and lists products with manufacturer and units as code — name', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    expect(fakeLookup.ensureLoaded).toHaveBeenCalledTimes(1);

    const productOptions = component['productOptions']();
    expect(productOptions).toEqual([
      { id: 'prod-001', label: 'NPK 16-16-8 Standard · DMC Chem' },
      { id: 'prod-002', label: 'Urea Ninh Bình' },
    ]);

    const unitOptions = component['unitOptions']();
    expect(unitOptions).toEqual([
      { id: 'unit-001', code: 'BAO', name: 'Bao', label: 'BAO — Bao' },
      { id: 'unit-002', code: 'CAI', name: 'Cái', label: 'CAI — Cái' },
    ]);
  });

  it('hides product, package and factor for tools and clears them when switching to tool', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      inputProductId: 'prod-001',
      purchasePackageUnitId: 'unit-002',
      conversionFactor: 2.5,
    });

    component['form'].controls.itemType.setValue('ReusableTool');
    await fixture.whenStable();

    expect(component['form'].getRawValue()).toEqual({
      itemType: 'ReusableTool',
      itemName: '',
      stockUnitId: '',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: null,
    });

    const productSelect = fixture.debugElement.query(By.css('#inputProductId'));
    const packageInput = fixture.debugElement.query(
      By.css('p-select[inputId="purchasePackageUnitId"]'),
    );
    const factorInput = fixture.debugElement.query(By.css('#conversionFactor'));
    const toolMsg = fixture.debugElement.query(By.css('p-message[severity="info"]'));

    expect(productSelect).toBeNull();
    expect(packageInput).toBeNull();
    expect(factorInput).toBeNull();
    expect(toolMsg).not.toBeNull();
  });

  it('disables the item type in edit mode', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    await fixture.whenStable();

    component['onDrawerShow']();
    await fixture.whenStable();

    expect(component['form'].controls.itemType.disabled).toBe(true);
    expect(component['form'].controls.itemType.value).toBe('ConsumableMaterial');
  });

  it('prefills only the item name from the selected product, never the package unit', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['onProductChange']('prod-001');
    await fixture.whenStable();

    expect(component['form'].controls.itemName.value).toBe('NPK 16-16-8 Standard');
    expect(component['form'].controls.purchasePackageUnitId.value).toBeNull();

    component['form'].controls.itemName.setValue('Custom Orchard Fertilizer');

    component['onProductChange']('prod-002');
    await fixture.whenStable();

    expect(component['form'].controls.itemName.value).toBe('Custom Orchard Fertilizer');
    expect(component['form'].controls.purchasePackageUnitId.value).toBeNull();
  });

  it('blocks submit with required errors, marks fields invalid and focuses the error summary after render', async () => {
    document.body.appendChild(fixture.nativeElement);
    component.visible.set(true);
    await fixture.whenStable();

    const errorSummaryEl: unknown = fixture.debugElement.query(
      By.css('#errorSummary'),
    ).nativeElement;
    if (!(errorSummaryEl instanceof HTMLElement)) {
      throw new Error('error summary element not rendered');
    }
    let hiddenAtFocus: boolean | undefined;
    const focusSpy = vi.spyOn(errorSummaryEl, 'focus').mockImplementation(() => {
      hiddenAtFocus = errorSummaryEl.classList.contains('hidden');
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();
    expect(component['hasError']('itemName')).toBe(true);
    expect(component['hasError']('stockUnitId')).toBe(true);
    expect(component['getFieldError']('itemName')).toBe('Item name is required.');
    expect(component['getFieldError']('stockUnitId')).toBe('Stock unit is required.');

    const nameInput = fixture.debugElement.query(By.css('#itemName')).nativeElement;
    expect(nameInput.classList.contains('p-invalid')).toBe(true);
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    expect(nameInput.getAttribute('aria-describedby')).toBe('itemName-error');
    const nameError = fixture.debugElement.query(By.css('#itemName-error'));
    expect(nameError).toBeTruthy();
    expect(nameError.nativeElement.textContent).toContain(viCatalog['Item name is required.']);

    const unitSelectHost = fixture.debugElement.query(By.css('p-select[inputId="stockUnitId"]'));
    const unitCombobox = fixture.debugElement.query(
      By.css('p-select[inputId="stockUnitId"] [role="combobox"]'),
    );
    expect(unitSelectHost.nativeElement.classList.contains('p-invalid')).toBe(true);
    expect(unitCombobox.nativeElement.getAttribute('aria-invalid')).toBe('true');
    expect(unitCombobox.nativeElement.getAttribute('aria-describedby')).toBe('stockUnitId-error');
    const unitError = fixture.debugElement.query(By.css('#stockUnitId-error'));
    expect(unitError).toBeTruthy();
    expect(unitError.nativeElement.textContent).toContain(viCatalog['Stock unit is required.']);

    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(hiddenAtFocus).toBe(false);
  });

  it('renders the translated conversion hint', async () => {
    mockUnits.set([
      ...mockUnits(),
      {
        id: 'unit-kg',
        code: 'kg',
        name: 'Kilôgam',
        description: null,
        status: 'Active',
        rowVersion: 'v-kg',
      },
    ]);
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      stockUnitId: 'unit-kg',
      purchasePackageUnitId: 'unit-001',
      conversionFactor: 50,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const hintEl = fixture.debugElement.query(By.css('#conversionFactor-help'));
    expect(hintEl.nativeElement.textContent.trim()).toBe('1 Bao = 50 kg');

    component['form'].patchValue({
      purchasePackageUnitId: null,
      conversionFactor: null,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      fixture.debugElement.query(By.css('#conversionFactor-help')).nativeElement.textContent.trim(),
    ).toBe(viCatalog['Without a package unit the factor is 1.']);
  });

  it('links select and number inputs to their labels and errors', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    const productCombobox = fixture.debugElement.query(
      By.css('p-select[inputId="inputProductId"] [role="combobox"]'),
    );
    expect(productCombobox).toBeTruthy();
    expect(productCombobox.nativeElement.getAttribute('id')).toBe('inputProductId');
    expect(productCombobox.nativeElement.getAttribute('aria-labelledby')).toBe(
      'inputProductId-label',
    );

    const unitCombobox = fixture.debugElement.query(
      By.css('p-select[inputId="stockUnitId"] [role="combobox"]'),
    );
    expect(unitCombobox).toBeTruthy();
    expect(unitCombobox.nativeElement.getAttribute('id')).toBe('stockUnitId');
    expect(unitCombobox.nativeElement.getAttribute('aria-labelledby')).toBe('stockUnitId-label');
    expect(unitCombobox.nativeElement.getAttribute('aria-describedby')).toBe('stockUnitId-help');
    expect(unitCombobox.nativeElement.hasAttribute('aria-invalid')).toBe(false);
    expect(productCombobox.nativeElement.getAttribute('aria-describedby')).toBe(
      'inputProductId-help',
    );
    expect(productCombobox.nativeElement.hasAttribute('aria-invalid')).toBe(false);

    const packageCombobox = fixture.debugElement.query(
      By.css('p-select[inputId="purchasePackageUnitId"] [role="combobox"]'),
    );
    expect(packageCombobox).toBeTruthy();
    expect(packageCombobox.nativeElement.getAttribute('id')).toBe('purchasePackageUnitId');
    expect(packageCombobox.nativeElement.getAttribute('aria-labelledby')).toBe(
      'purchasePackageUnitId-label',
    );
    expect(packageCombobox.nativeElement.getAttribute('aria-describedby')).toBe(
      'purchasePackageUnitId-help',
    );
    expect(packageCombobox.nativeElement.hasAttribute('aria-invalid')).toBe(false);

    const factorInput = fixture.debugElement.query(
      By.css('p-inputnumber[inputId="conversionFactor"] input'),
    );
    expect(factorInput).toBeTruthy();
    expect(factorInput.nativeElement.getAttribute('id')).toBe('conversionFactor');
    expect(factorInput.nativeElement.getAttribute('aria-labelledby')).toBe(
      'conversionFactor-label',
    );
    expect(factorInput.nativeElement.getAttribute('aria-describedby')).toBe(
      'conversionFactor-help',
    );
    expect(factorInput.nativeElement.hasAttribute('aria-invalid')).toBe(false);
    expect(factorInput.nativeElement.classList.contains('p-invalid')).toBe(false);

    component['form'].controls.conversionFactor.setValue(1.23456);
    component['form'].controls.conversionFactor.markAsTouched();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(factorInput.nativeElement.getAttribute('aria-describedby')).toBe(
      'conversionFactor-error',
    );
    expect(factorInput.nativeElement.getAttribute('aria-invalid')).toBe('true');
    expect(factorInput.nativeElement.classList.contains('p-invalid')).toBe(true);
  });

  it('ignores a second submit while a save is pending', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].setValue({
      itemType: 'ConsumableMaterial',
      itemName: 'NPK Pending Test',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: 1,
    });

    let resolveSave: ((val: unknown) => void) | undefined;
    const pendingPromise = new Promise((resolve) => {
      resolveSave = resolve;
    });
    fakeService.create.mockImplementation(() => {
      mockSaving.set(true);
      return pendingPromise;
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledTimes(1);

    triggerSubmit();
    const form = fixture.debugElement.query(By.css('form'));
    form.triggerEventHandler('ngSubmit', null);
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledTimes(1);

    if (resolveSave) {
      resolveSave({ ok: true, value: 'done-id' });
    }
    mockSaving.set(false);
    await fixture.whenStable();
  });

  it('rejects a conversion factor with 5 decimals', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].controls.conversionFactor.setValue(1.23456);
    component['form'].controls.conversionFactor.markAsTouched();
    await fixture.whenStable();

    expect(component['form'].controls.conversionFactor.invalid).toBe(true);
    expect(component['hasError']('conversionFactor')).toBe(true);
    expect(component['getFieldError']('conversionFactor')).toBe(
      'Conversion factor must be greater than 0 with at most 4 decimal places.',
    );
  });

  it('creates a consumable with the form values, toasts, closes and emits saved', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    const payload: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'NPK 16-16-8',
      stockUnitId: 'unit-001',
      inputProductId: 'prod-001',
      purchasePackageUnitId: null,
      conversionFactor: 1,
    };
    component['form'].setValue(payload);

    fakeService.create.mockResolvedValue({ ok: true, value: 'new-item-id-123' });

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledWith(payload);
    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: 'Đã thêm vật tư',
      detail: '“NPK 16-16-8” đã được thêm vào kho vườn.',
    });
    expect(component.visible()).toBe(false);
    expect(savedSpy).toHaveBeenCalledWith('new-item-id-123');
  });

  it('updates with the item type and rowVersion of the edited item', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    component['onDrawerShow']();
    await fixture.whenStable();

    component['form'].patchValue({
      itemName: 'Phân NPK 16-16-8 Cải tiến',
    });

    fakeService.update.mockResolvedValue({ ok: true, value: undefined });

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.update).toHaveBeenCalledWith(
      'item-001',
      {
        itemType: 'ConsumableMaterial',
        itemName: 'Phân NPK 16-16-8 Cải tiến',
        stockUnitId: 'unit-001',
        inputProductId: 'prod-001',
        purchasePackageUnitId: null,
        conversionFactor: 1,
      },
      'ConsumableMaterial',
      'ver-001',
    );
    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: 'Đã cập nhật vật tư',
      detail: 'Đã lưu thay đổi.',
    });
    expect(component.visible()).toBe(false);
    expect(savedSpy).toHaveBeenCalledWith(null);
  });

  it('maps ProductAlreadyMapped and UnitCannotBeChanged under their fields, keeps the draft and reloads lookups when asked', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    const draft: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'Draft Consumable',
      stockUnitId: 'unit-001',
      inputProductId: 'prod-001',
      purchasePackageUnitId: 'unit-002',
      conversionFactor: 2,
    };
    component['form'].setValue(draft);

    const mappingError: ParsedInventoryItemError = {
      kind: 'mapping',
      status: 409,
      errorCode: 'InventoryItem.ProductAlreadyMapped',
      fieldErrors: {
        inputProductId: [
          'This shared product is already linked to another item of this orchard (including retired items). Choose another product or remove the link.',
        ],
      },
      formErrors: [],
      reloadLookups: true,
    };
    fakeService.create.mockResolvedValue({ ok: false, error: mappingError });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['hasError']('inputProductId')).toBe(true);
    expect(component['getFieldError']('inputProductId')).toBe(
      'This shared product is already linked to another item of this orchard (including retired items). Choose another product or remove the link.',
    );
    const productError = fixture.debugElement.query(By.css('#inputProductId-error'));
    expect(productError).toBeTruthy();
    expect(productError.nativeElement.getAttribute('role')).toBe('alert');
    expect(productError.nativeElement.textContent).toContain(
      viCatalog[
        'This shared product is already linked to another item of this orchard (including retired items). Choose another product or remove the link.'
      ],
    );
    const productHost = fixture.debugElement.query(By.css('p-select[inputId="inputProductId"]'));
    const productCombobox = fixture.debugElement.query(
      By.css('p-select[inputId="inputProductId"] [role="combobox"]'),
    );
    expect(productHost.nativeElement.classList.contains('p-invalid')).toBe(true);
    expect(productCombobox.nativeElement.getAttribute('aria-invalid')).toBe('true');
    expect(productCombobox.nativeElement.getAttribute('aria-describedby')).toBe(
      'inputProductId-error',
    );
    expect(fakeLookup.reload).toHaveBeenCalledTimes(1);
    expect(component['form'].getRawValue()).toEqual(draft);

    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component['onDrawerShow']();
    await fixture.whenStable();

    const editDraft: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'Draft In Edit',
      stockUnitId: 'unit-002',
      inputProductId: 'prod-001',
      purchasePackageUnitId: null,
      conversionFactor: 1,
    };
    component['form'].setValue(editDraft);

    const unitLockedError: ParsedInventoryItemError = {
      kind: 'unitLocked',
      status: 409,
      errorCode: 'InventoryItem.UnitCannotBeChanged',
      fieldErrors: {
        stockUnitId: [
          'This item already has stock movements, so its stock unit cannot be changed.',
        ],
      },
      formErrors: [],
      reloadLookups: false,
    };
    fakeService.update.mockResolvedValue({ ok: false, error: unitLockedError });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['hasError']('stockUnitId')).toBe(true);
    expect(component['getFieldError']('stockUnitId')).toBe(
      'This item already has stock movements, so its stock unit cannot be changed.',
    );
    const unitError = fixture.debugElement.query(By.css('#stockUnitId-error'));
    expect(unitError).toBeTruthy();
    expect(unitError.nativeElement.getAttribute('role')).toBe('alert');
    expect(unitError.nativeElement.textContent).toContain(
      viCatalog['This item already has stock movements, so its stock unit cannot be changed.'],
    );
    const unitHost = fixture.debugElement.query(By.css('p-select[inputId="stockUnitId"]'));
    const unitCombobox = fixture.debugElement.query(
      By.css('p-select[inputId="stockUnitId"] [role="combobox"]'),
    );
    expect(unitHost.nativeElement.classList.contains('p-invalid')).toBe(true);
    expect(unitCombobox.nativeElement.getAttribute('aria-invalid')).toBe('true');
    expect(unitCombobox.nativeElement.getAttribute('aria-describedby')).toBe('stockUnitId-error');
    expect(component['form'].getRawValue()).toEqual(editDraft);
  });

  it('emits conflictDetected and keeps the draft on ConcurrencyConflict', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    component['onDrawerShow']();
    await fixture.whenStable();

    const draft: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'Conflict Draft Item',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: 1,
    };
    component['form'].setValue(draft);

    const conflictError: ParsedInventoryItemError = {
      kind: 'conflict',
      status: 409,
      errorCode: 'Common.ConcurrencyConflict',
      fieldErrors: {},
      formErrors: ['The item was changed by someone else. Your draft is kept.'],
      reloadLookups: false,
    };
    fakeService.update.mockResolvedValue({ ok: false, error: conflictError });

    const conflictSpy = vi.fn();
    component.conflictDetected.subscribe(conflictSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(conflictSpy).toHaveBeenCalledWith(conflictError);
    expect(component['form'].getRawValue()).toEqual(draft);
  });

  it('closes and emits itemGone on notFound', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    component['onDrawerShow']();
    await fixture.whenStable();

    const notFoundError: ParsedInventoryItemError = {
      kind: 'notFound',
      status: 404,
      errorCode: 'InventoryItem.NotFound',
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    };
    fakeService.update.mockResolvedValue({ ok: false, error: notFoundError });

    const goneSpy = vi.fn();
    component.itemGone.subscribe(goneSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(goneSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores a late save result after the drawer was reopened', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].setValue({
      itemType: 'ConsumableMaterial',
      itemName: 'Initial Consumable',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: 1,
    });

    let resolveSave: ((val: unknown) => void) | undefined;
    const pendingPromise = new Promise((resolve) => {
      resolveSave = resolve;
    });
    fakeService.create.mockReturnValue(pendingPromise);

    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    triggerSubmit();
    await fixture.whenStable();

    const cancelBtn = fixture.debugElement.query(By.css('p-button[severity="secondary"] button'));
    cancelBtn.nativeElement.click();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);

    component.visible.set(true);
    const drawerEl = fixture.debugElement.query(By.css('p-drawer'));
    drawerEl.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    const newDraft: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'New Draft After Reopen',
      stockUnitId: 'unit-002',
      inputProductId: 'prod-002',
      purchasePackageUnitId: 'unit-001',
      conversionFactor: 5,
    };
    component['form'].setValue(newDraft);
    fixture.detectChanges();
    await fixture.whenStable();

    if (resolveSave) {
      resolveSave({ ok: true, value: 'late-id' });
    }
    await fixture.whenStable();

    expect(component.visible()).toBe(true);
    expect(component['form'].getRawValue()).toEqual(newDraft);
    expect(savedSpy).not.toHaveBeenCalled();
    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('does not toast on server errors', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].setValue({
      itemType: 'ConsumableMaterial',
      itemName: 'Error Consumable',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: 1,
    });

    const serverError: ParsedInventoryItemError = {
      kind: 'validation',
      status: 400,
      fieldErrors: { itemName: ['Item name is invalid.'] },
      formErrors: ['Please check the highlighted fields.'],
      reloadLookups: false,
    };
    fakeService.create.mockResolvedValue({ ok: false, error: serverError });

    triggerSubmit();
    await fixture.whenStable();

    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('sends the selected package unit when creating', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    const payload: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'Phân bao',
      stockUnitId: 'unit-002',
      inputProductId: null,
      purchasePackageUnitId: 'unit-001',
      conversionFactor: 25,
    };
    component['form'].setValue(payload);
    fakeService.create.mockResolvedValue({ ok: true, value: 'new-pkg-id' });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledWith(payload);
  });

  it('blocks a factor other than 1 without a package unit and shows the rule under the factor', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].setValue({
      itemType: 'ConsumableMaterial',
      itemName: 'Phân không bao',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: 25,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();
    expect(component['getFieldError']('conversionFactor')).toBe(
      'Choose a package unit when the conversion factor is not 1.',
    );
    const errorEl = fixture.debugElement.query(By.css('#conversionFactor-error'));
    expect(errorEl).toBeTruthy();
    expect(errorEl.nativeElement.textContent).toContain(
      viCatalog['Choose a package unit when the conversion factor is not 1.'],
    );
  });

  it('blocks a factor other than 1 when the package unit is the stock unit', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].setValue({
      itemType: 'ConsumableMaterial',
      itemName: 'Phân trùng đơn vị',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: 'unit-001',
      conversionFactor: 2,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();
    expect(component['getFieldError']('conversionFactor')).toBe(
      'When the package unit is the stock unit, the conversion factor must be 1.',
    );
    const errorEl = fixture.debugElement.query(By.css('#conversionFactor-error'));
    expect(errorEl).toBeTruthy();
    expect(errorEl.nativeElement.textContent).toContain(
      viCatalog['When the package unit is the stock unit, the conversion factor must be 1.'],
    );
  });

  it('locks the conversion factor of an item with stock receipts and still saves it', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', {
      ...sampleConsumable,
      conversionFactorLocked: true,
      purchasePackageUnitId: 'unit-002',
      purchasePackageUnitName: 'Cái',
      conversionFactor: 10,
    });
    component.visible.set(true);
    component['onDrawerShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['form'].controls.conversionFactor.disabled).toBe(true);
    const factorInput = fixture.debugElement.query(
      By.css('p-inputnumber[inputId="conversionFactor"] input'),
    );
    expect(factorInput.nativeElement.hasAttribute('disabled')).toBe(true);
    const helpEl = fixture.debugElement.query(By.css('#conversionFactor-help'));
    expect(helpEl.nativeElement.textContent).toContain(
      viCatalog['Locked after the first stock receipt. You can still change the package unit.'],
    );

    fakeService.update.mockResolvedValue({ ok: true, value: undefined });
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.update).toHaveBeenCalledWith(
      'item-001',
      expect.objectContaining({
        conversionFactor: 10,
        purchasePackageUnitId: 'unit-002',
      }),
      'ConsumableMaterial',
      'ver-001',
    );

    fixture.componentRef.setInput('mode', 'create');
    fixture.componentRef.setInput('item', null);
    component['onDrawerShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['form'].controls.conversionFactor.enabled).toBe(true);
  });

  it('asks a legacy item with a factor other than 1 to choose a package unit', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', {
      ...sampleConsumable,
      conversionFactor: 25,
      conversionFactorLocked: true,
    });
    component.visible.set(true);
    component['onDrawerShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.update).not.toHaveBeenCalled();
    expect(component['getFieldError']('conversionFactor')).toBe(
      'Choose a package unit when the conversion factor is not 1.',
    );
  });

  it('keeps a retired package unit attached to the edited item', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', {
      ...sampleConsumable,
      purchasePackageUnitId: 'unit-old',
      purchasePackageUnitName: 'Thùng',
    });
    component.visible.set(true);
    component['onDrawerShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const options = component['packageUnitOptions']();
    expect(options[options.length - 1]).toEqual({
      id: 'unit-old',
      label: 'Thùng',
      retired: true,
    });
    const retiredText =
      viCatalog[
        'This package unit is no longer in use. You can keep it, but cannot select it again after changing.'
      ];
    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-help')).nativeElement.textContent,
    ).toContain(retiredText);

    mockLookupLoading.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-help')).nativeElement.textContent,
    ).not.toContain(retiredText);
  });

  it('shows the old package description only when editing a legacy item', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    component['onDrawerShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    const legacyKey =
      'Old package description: "{{text}}". Choose a package unit to replace it; the description is removed when you save.';
    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-help')).nativeElement.textContent,
    ).toContain(viCatalog[legacyKey].replace('{{text}}', 'Bao 50kg'));

    fixture.componentRef.setInput('mode', 'create');
    fixture.componentRef.setInput('item', null);
    component['onDrawerShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-help')).nativeElement.textContent,
    ).not.toContain('Bao 50kg');
  });

  it('shows DuplicateName under the item name', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].setValue({
      itemType: 'ConsumableMaterial',
      itemName: 'Phân trùng tên',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: 1,
    });
    fakeService.create.mockResolvedValue({
      ok: false,
      error: {
        kind: 'duplicateName',
        status: 409,
        errorCode: 'InventoryItem.DuplicateName',
        fieldErrors: {
          itemName: [
            'Another active item in this orchard already has this name. Choose a different name.',
          ],
        },
        formErrors: [],
        reloadLookups: false,
      },
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(
      fixture.debugElement.query(By.css('#itemName-error')).nativeElement.textContent,
    ).toContain(
      viCatalog[
        'Another active item in this orchard already has this name. Choose a different name.'
      ],
    );
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);
  });

  it('shows ConversionFactorLocked under the conversion factor', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    component['onDrawerShow']();
    fixture.detectChanges();
    await fixture.whenStable();

    fakeService.update.mockResolvedValue({
      ok: false,
      error: {
        kind: 'factorLocked',
        status: 409,
        errorCode: 'InventoryItem.ConversionFactorLocked',
        fieldErrors: {
          conversionFactor: [
            'This item already has stock receipts, so its conversion factor cannot be changed.',
          ],
        },
        formErrors: [],
        reloadLookups: false,
      },
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(
      fixture.debugElement.query(By.css('#conversionFactor-error')).nativeElement.textContent,
    ).toContain(
      viCatalog[
        'This item already has stock receipts, so its conversion factor cannot be changed.'
      ],
    );
  });

  it('shows PackageUnitInactive under the package unit and reloads lookups', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].setValue({
      itemType: 'ConsumableMaterial',
      itemName: 'Phân bao ngưng dùng',
      stockUnitId: 'unit-002',
      inputProductId: null,
      purchasePackageUnitId: 'unit-001',
      conversionFactor: 1,
    });
    fakeService.create.mockResolvedValue({
      ok: false,
      error: {
        kind: 'unit',
        status: 409,
        errorCode: 'InventoryItem.PackageUnitInactive',
        fieldErrors: {
          purchasePackageUnitId: ['The package unit was just retired. Choose another unit.'],
        },
        formErrors: [],
        reloadLookups: true,
      },
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-error')).nativeElement.textContent,
    ).toContain(viCatalog['The package unit was just retired. Choose another unit.']);
    expect(fakeLookup.reload).toHaveBeenCalledTimes(1);
  });
});
