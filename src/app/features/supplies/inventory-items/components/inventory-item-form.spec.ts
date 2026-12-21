import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Dialog } from 'primeng/dialog';
import { Select } from 'primeng/select';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { LanguageService } from '@core/i18n/language.service';
import {
  InventoryItemFormValue,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';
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
  purchasePackageUnitId: 'unit-002',
  purchasePackageUnitName: 'Cái',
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
  let previousDocumentLang: string | null;
  let previousStoredLang: string | null;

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
   * Finds the visible save action by its translated label in either form mode.
   * @returns {HTMLButtonElement} The native save button in the dialog footer.
   */
  function saveButton(): HTMLButtonElement {
    const root: HTMLElement = fixture.nativeElement;
    const button = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.p-dialog-footer button'),
    ).find((candidate) => candidate.textContent?.trim() === viCatalog['Save item']);
    if (!button) throw new Error('Inventory save button missing');
    return button;
  }

  /**
   * Triggers form submission by clicking the save button.
   */
  function triggerSubmit(): void {
    saveButton().click();
  }

  beforeEach(async () => {
    previousDocumentLang = document.documentElement.getAttribute('lang');
    previousStoredLang = localStorage.getItem('app.lang');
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

    TestBed.inject(TranslateService).setTranslation('vi', viCatalog, true);
    TestBed.inject(LanguageService).init();

    fixture = TestBed.createComponent(InventoryItemForm);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (previousDocumentLang === null) {
      document.documentElement.removeAttribute('lang');
    } else {
      document.documentElement.setAttribute('lang', previousDocumentLang);
    }
    if (previousStoredLang === null) {
      localStorage.removeItem('app.lang');
    } else {
      localStorage.setItem('app.lang', previousStoredLang);
    }
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('changes only the save glyph when switching from creation to editing', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    expect(saveButton().type).toBe('button');
    expect(saveButton().querySelectorAll('.pi')).toHaveLength(1);
    expect(saveButton().querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);

    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    expect(saveButton().type).toBe('button');
    expect(saveButton().querySelectorAll('.pi')).toHaveLength(1);
    expect(saveButton().querySelector('.pi-save')).toBeInstanceOf(HTMLElement);
  });

  it('focuses only the accessible dialog shell on open and reopen and cancels without saving a draft', async () => {
    const closed = vi.fn();
    component.closed.subscribe(closed);
    const root: HTMLElement = fixture.nativeElement;
    document.body.appendChild(root);
    const entered = vi.fn();
    root.addEventListener('focusin', entered);
    component.visible.set(true);
    await fixture.whenStable();

    const dialog = root.querySelector('[role="dialog"][aria-modal="true"]');
    const titleId = dialog?.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId ?? '')?.textContent?.trim()).toBe(viCatalog['Add item']);
    const name = dialog?.querySelector<HTMLInputElement>('#itemName');
    expect(name).toBeInstanceOf(HTMLInputElement);
    expect(document.activeElement).toBe(dialog);
    expect(dialog?.getAttribute('tabindex')).toBe('-1');
    expect(entered.mock.calls.map(([event]) => event.target)).toEqual([dialog]);
    expect(component['form'].controls.itemName.untouched).toBe(true);
    component['form'].controls.itemName.setValue('Draft');

    const cancel = [...(dialog?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent?.trim() === viCatalog['Cancel'],
    );
    expect(cancel).toBeDefined();
    cancel?.click();
    await fixture.whenStable();
    expect(component.visible()).toBe(false);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(fakeService.create).not.toHaveBeenCalled();

    component.visible.set(true);
    await fixture.whenStable();
    const reopened = root.querySelector('[role="dialog"][aria-modal="true"]');
    expect(document.activeElement).toBe(reopened);
    expect(entered.mock.calls.map(([event]) => event.target)).toEqual([dialog, reopened]);
    expect(component['form'].controls.itemName.value).toBe('');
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

  it('keeps input entered on reopening Edit when the enter animation finishes before save', async () => {
    const dialog = fixture.debugElement.query(By.directive(Dialog)).injector.get(Dialog);
    const emitShow = dialog.onShow.emit.bind(dialog.onShow);
    const deferredShow = vi.spyOn(dialog.onShow, 'emit').mockImplementation(() => undefined);
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const firstName = root.querySelector<HTMLInputElement>('#itemName');
    const cancel = [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === viCatalog['Cancel'],
    );
    expect(firstName?.value).toBe(sampleConsumable.itemName);
    expect(cancel).toBeDefined();
    cancel?.click();
    await fixture.whenStable();
    expect(component.visible()).toBe(false);

    component.visible.set(true);
    await fixture.whenStable();
    const name = root.querySelector<HTMLInputElement>('#itemName');
    expect(name?.value).toBe(sampleConsumable.itemName);
    if (!name) throw new Error('Expected the item name field after reopening');
    name.value = 'Draft typed before enter completes';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    deferredShow.mockRestore();
    emitShow({});
    await fixture.whenStable();

    const conflict: ParsedInventoryItemError = {
      kind: 'conflict',
      status: 409,
      fieldErrors: {},
      formErrors: ['The item was changed by someone else. Your draft is kept.'],
      reloadLookups: false,
    };
    fakeService.update.mockResolvedValue({ ok: false, error: conflict });
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.update).toHaveBeenCalledExactlyOnceWith(
      sampleConsumable.id,
      expect.objectContaining({ itemName: 'Draft typed before enter completes' }),
      sampleConsumable.itemType,
      sampleConsumable.rowVersion,
    );
    expect(name.value).toBe('Draft typed before enter completes');
    expect(component.visible()).toBe(true);
  });

  it('handles Escape from outside the newly opened dialog and yields to an upper modal', async () => {
    const dialog = fixture.debugElement.query(By.directive(Dialog)).injector.get(Dialog);
    vi.spyOn(dialog.onShow, 'emit').mockImplementation(() => undefined);
    const root: HTMLElement = fixture.nativeElement;
    const closed = vi.fn();
    component.closed.subscribe(closed);
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    fixture.componentRef.setInput('escapeBlocked', true);
    component.visible.set(true);
    await fixture.whenStable();

    const blocked = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(blocked);
    await fixture.whenStable();
    expect(component.visible()).toBe(true);
    expect(blocked.defaultPrevented).toBe(false);

    fixture.componentRef.setInput('escapeBlocked', false);
    await fixture.whenStable();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(escape);
    await fixture.whenStable();

    expect(escape.defaultPrevented).toBe(true);
    expect(component.visible()).toBe(false);
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('dismisses an open unit picker before the form when Escape reaches the document', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    const picker = fixture.debugElement
      .query(By.css('p-select[inputId="stockUnitId"]'))
      .injector.get(Select);
    picker.show();
    await fixture.whenStable();
    expect(picker.overlayVisible).toBe(true);

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(escape);
    await fixture.whenStable();

    expect(escape.defaultPrevented).toBe(true);
    expect(picker.overlayVisible).toBe(false);
    expect(component.visible()).toBe(true);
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
    const packageInput = fixture.debugElement.query(By.css('#purchasePackage'));
    const factorInput = fixture.debugElement.query(By.css('#conversionFactor'));
    const toolMsg = fixture.debugElement.query(By.css('p-message[severity="info"]'));

    expect(
      productSelect?.nativeElement
        .closest('#inventory-consumable-product-fields')
        ?.hasAttribute('inert'),
    ).toBe(true);
    expect(
      packageInput?.nativeElement
        .closest('#inventory-consumable-package-fields')
        ?.hasAttribute('inert'),
    ).toBe(true);
    expect(
      factorInput?.nativeElement
        .closest('#inventory-consumable-package-fields')
        ?.hasAttribute('inert'),
    ).toBe(true);
    expect(component['form'].controls.conversionFactor.disabled).toBe(true);
    expect(component['form'].controls.conversionFactor.touched).toBe(false);
    expect(toolMsg?.nativeElement.closest('#inventory-tool-fields')?.hasAttribute('inert')).toBe(
      false,
    );
    component['form'].controls.itemType.setValue('ConsumableMaterial');
    await fixture.whenStable();
    expect(
      factorInput?.nativeElement
        .closest('#inventory-consumable-package-fields')
        ?.hasAttribute('inert'),
    ).toBe(false);
    expect(component['form'].controls.conversionFactor.enabled).toBe(true);
    expect(component['form'].controls.conversionFactor.value).toBeNull();
  });

  it('disables the item type in edit mode', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    await fixture.whenStable();

    expect(component['form'].controls.itemType.disabled).toBe(true);
    expect(component['form'].controls.itemType.value).toBe('ConsumableMaterial');
  });

  it('prefills an empty name and shows product packaging text without selecting a unit', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].controls.inputProductId.setValue('prod-001');
    component['onProductChange']('prod-001');
    await fixture.whenStable();

    expect(component['form'].controls.itemName.value).toBe('NPK 16-16-8 Standard');
    expect(component['form'].controls.purchasePackageUnitId.value).toBeNull();
    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-help')).nativeElement.textContent,
    ).toContain('Bao 50kg');

    component['form'].controls.itemName.setValue('Custom Orchard Fertilizer');
    component['form'].controls.purchasePackageUnitId.setValue('unit-001');
    component['form'].controls.inputProductId.setValue('prod-002');

    component['onProductChange']('prod-002');
    await fixture.whenStable();

    expect(component['form'].controls.itemName.value).toBe('Custom Orchard Fertilizer');
    expect(component['form'].controls.purchasePackageUnitId.value).toBe('unit-001');
    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-help')).nativeElement.textContent,
    ).toContain('Bao 25kg');
  });

  it('keeps a locked legacy factor and requires a distinct package unit before saving', async () => {
    const legacy = {
      ...sampleConsumable,
      purchasePackage: 'Bao 50kg',
      purchasePackageUnitId: null,
      purchasePackageUnitName: null,
      conversionFactorLocked: true,
      conversionFactor: 50,
    } satisfies InventoryItemDto;
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', legacy);
    component.visible.set(true);
    await fixture.whenStable();

    expect(component['form'].controls.conversionFactor.disabled).toBe(true);
    expect(component['form'].controls.purchasePackageUnitId.enabled).toBe(true);
    expect(
      fixture.debugElement.query(By.css('#purchasePackageUnitId-help')).nativeElement.textContent,
    ).toContain('Bao 50kg');

    triggerSubmit();
    expect(fakeService.update).not.toHaveBeenCalled();
    expect(component['getFieldError']('purchasePackageUnitId')).toBe('Choose a unit');

    component['form'].controls.purchasePackageUnitId.setValue('unit-001');
    triggerSubmit();
    expect(fakeService.update).not.toHaveBeenCalled();
    expect(component['getFieldError']('purchasePackageUnitId')).toBe('Invalid value.');

    fakeService.update.mockResolvedValue({ ok: true, value: undefined });
    component['form'].controls.purchasePackageUnitId.setValue('unit-002');
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.update).toHaveBeenCalledExactlyOnceWith(
      legacy.id,
      {
        itemType: legacy.itemType,
        itemName: legacy.itemName,
        stockUnitId: legacy.stockUnitId,
        inputProductId: legacy.inputProductId,
        purchasePackageUnitId: 'unit-002',
        conversionFactor: 50,
      },
      legacy.itemType,
      legacy.rowVersion,
    );
  });

  it('retains the currently assigned package unit when it is absent from the active lookup', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    mockUnits.set([sampleUnit1]);
    component.visible.set(true);
    await fixture.whenStable();

    expect(component['form'].controls.purchasePackageUnitId.value).toBe('unit-002');
    expect(component['packageUnitOptions']().map(({ id, label }) => ({ id, label }))).toEqual([
      { id: 'unit-001', label: 'BAO — Bao' },
      { id: 'unit-002', label: 'Cái' },
    ]);
  });

  it('blocks submit with required errors, shows the summary and focuses the first invalid field', async () => {
    document.body.appendChild(fixture.nativeElement);
    component.visible.set(true);
    await fixture.whenStable();

    const errorSummaryEl: unknown = fixture.debugElement.query(
      By.css('#errorSummary'),
    ).nativeElement;
    if (!(errorSummaryEl instanceof HTMLElement)) {
      throw new Error('error summary element not rendered');
    }
    const focusSpy = vi.spyOn(errorSummaryEl, 'focus');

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

    expect(document.activeElement).toBe(nameInput);
    expect(errorSummaryEl.classList.contains('hidden')).toBe(false);
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['itemType', '#itemTypeConsumable'],
    ['inputProductId', '#inputProductId[role="combobox"]'],
  ] as const)(
    'focuses the invalid %s ahead of the invalid item name in create mode',
    async (field, selector) => {
      const root: HTMLElement = fixture.nativeElement;
      document.body.appendChild(root);
      component.visible.set(true);
      await fixture.whenStable();

      component['form'].controls[field].setErrors({ required: true });
      triggerSubmit();
      await fixture.whenStable();

      expect(fakeService.create).not.toHaveBeenCalled();
      expect(component['form'].controls.itemName.invalid).toBe(true);
      expect(document.activeElement).toBe(root.querySelector(selector));
    },
  );

  it('focuses the package select for the cross-field conversion error in edit mode', async () => {
    const root: HTMLElement = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    await fixture.whenStable();
    expect(document.activeElement).toBe(root.querySelector('[role="dialog"]'));

    const { conversionFactor, purchasePackageUnitId } = component['form'].controls;
    conversionFactor.setValue(2);
    purchasePackageUnitId.setValue(null);
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.update).not.toHaveBeenCalled();
    expect(component['hasError']('purchasePackageUnitId')).toBe(true);
    expect(document.activeElement).toBe(root.querySelector('#purchasePackage[role="combobox"]'));
  });

  it('skips an unavailable invalid field when a later invalid select can receive focus', async () => {
    const root: HTMLElement = fixture.nativeElement;
    document.body.appendChild(root);
    component.visible.set(true);
    await fixture.whenStable();
    const name = root.querySelector<HTMLInputElement>('#itemName');
    if (!name) throw new Error('Expected the item name input');
    name.setAttribute('inert', '');

    triggerSubmit();
    await fixture.whenStable();

    expect(component['hasError']('itemName')).toBe(true);
    expect(component['hasError']('stockUnitId')).toBe(true);
    expect(document.activeElement).toBe(root.querySelector('#stockUnitId[role="combobox"]'));
  });

  it.each(['unavailable control', 'form-level error'])(
    'focuses the visible summary for a %s',
    async (reason) => {
      const root: HTMLElement = fixture.nativeElement;
      document.body.appendChild(root);
      component.visible.set(true);
      await fixture.whenStable();
      const name = root.querySelector<HTMLInputElement>('#itemName');
      if (!name) throw new Error('Expected the item name input');

      const form = component['form'];
      form.controls.stockUnitId.setValue(sampleUnit1.id);
      if (reason === 'unavailable control') {
        name.hidden = true;
      } else {
        form.controls.itemName.setValue('Valid name');
        form.setErrors({ invalidForm: true });
      }

      triggerSubmit();
      await fixture.whenStable();
      const summary = root.querySelector('#errorSummary');

      expect(fakeService.create).not.toHaveBeenCalled();
      expect(summary?.classList.contains('hidden')).toBe(false);
      expect(document.activeElement).toBe(summary);
    },
  );

  it('preserves a focus change before client validation finishes rendering', async () => {
    const root: HTMLElement = fixture.nativeElement;
    document.body.appendChild(root);
    component.visible.set(true);
    await fixture.whenStable();
    const radio = root.querySelector<HTMLInputElement>('#itemTypeTool');
    if (!radio) throw new Error('Expected the tool radio');

    triggerSubmit();
    radio.focus();
    await fixture.whenStable();

    expect(component['form'].controls.itemName.invalid).toBe(true);
    expect(document.activeElement).toBe(radio);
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
      conversionFactor: 50,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const hintEl = fixture.debugElement.query(By.css('#conversionFactor-help'));
    expect(hintEl.nativeElement.textContent.trim()).toBe('1 quy cách mua = 50 kg');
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
      purchasePackageUnitId: 'unit-002',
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
        purchasePackageUnitId: 'unit-002',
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

    component.visible.set(false);
    await fixture.whenStable();
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    await fixture.whenStable();

    const editDraft: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'Draft In Edit',
      stockUnitId: 'unit-002',
      inputProductId: 'prod-001',
      purchasePackageUnitId: 'unit-002',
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

  it.each(['create', 'edit'] as const)(
    'focuses the Unit.NotFound form error and keeps both selected units in %s mode',
    async (mode) => {
      document.body.appendChild(fixture.nativeElement);
      fixture.componentRef.setInput('mode', mode);
      if (mode === 'edit') fixture.componentRef.setInput('item', sampleConsumable);
      component.visible.set(true);
      await fixture.whenStable();

      const draft: InventoryItemFormValue = {
        itemType: 'ConsumableMaterial',
        itemName: 'Draft with two units',
        stockUnitId: 'unit-001',
        inputProductId: 'prod-001',
        purchasePackageUnitId: 'unit-002',
        conversionFactor: 2,
      };
      component['form'].setValue(draft);
      const message = 'A selected unit no longer exists. Check the stock and package units.';
      const error: ParsedInventoryItemError = {
        kind: 'unit',
        status: 404,
        errorCode: 'Unit.NotFound',
        fieldErrors: {},
        formErrors: [message],
        reloadLookups: true,
      };
      const save = mode === 'create' ? fakeService.create : fakeService.update;
      save.mockResolvedValue({ ok: false, error });
      const summary: unknown = fixture.debugElement.query(By.css('#errorSummary')).nativeElement;
      if (!(summary instanceof HTMLElement)) throw new Error('Error summary element not rendered');
      const focus = vi.spyOn(summary, 'focus');

      triggerSubmit();
      await fixture.whenStable();

      expect(save).toHaveBeenCalledTimes(1);
      expect(summary.classList.contains('hidden')).toBe(false);
      expect(summary.textContent).toContain(viCatalog[message]);
      expect(focus).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(summary);
      expect(fixture.debugElement.query(By.css('#stockUnitId-error'))).toBeNull();
      expect(fixture.debugElement.query(By.css('#purchasePackageUnitId-error'))).toBeNull();
      expect(fakeLookup.reload).toHaveBeenCalledTimes(1);
      expect(component['form'].getRawValue()).toEqual(draft);
      expect(component.visible()).toBe(true);
    },
  );

  const unitNotFoundError: ParsedInventoryItemError = {
    kind: 'unit',
    status: 404,
    errorCode: 'Unit.NotFound',
    fieldErrors: {},
    formErrors: ['A selected unit no longer exists. Check the stock and package units.'],
    reloadLookups: true,
  };
  const draftWithTwoUnits: InventoryItemFormValue = {
    itemType: 'ConsumableMaterial',
    itemName: 'Draft with two units',
    stockUnitId: 'unit-001',
    inputProductId: 'prod-001',
    purchasePackageUnitId: 'unit-002',
    conversionFactor: 1,
  };

  /**
   * Changes the unit context through the radio button or the clear icon in the rendered form.
   * @param action - Item type or unit selection to change.
   */
  function changeUnitContext(action: 'tool' | 'stock' | 'package'): void {
    if (action === 'tool') {
      fixture.debugElement.query(By.css('input#itemTypeTool')).nativeElement.click();
      return;
    }

    const inputId = action === 'stock' ? 'stockUnitId' : 'purchasePackage';
    const clear = fixture.debugElement.query(
      By.css('p-select[inputId="' + inputId + '"] [data-pc-section="clearicon"]'),
    );
    clear.nativeElement.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }

  /**
   * Holds the save response until the test has changed the form context.
   * @returns {{promise: Promise<{ok: false, error: ParsedInventoryItemError}>, resolve: (error: ParsedInventoryItemError) => void}} Pending response and the function that releases the failure.
   */
  function deferSaveError(): {
    promise: Promise<{ ok: false; error: ParsedInventoryItemError }>;
    resolve: (error: ParsedInventoryItemError) => void;
  } {
    let complete: ((response: { ok: false; error: ParsedInventoryItemError }) => void) | undefined;
    const promise = new Promise<{ ok: false; error: ParsedInventoryItemError }>((resolve) => {
      complete = resolve;
    });
    fakeService.create.mockReturnValue(promise);
    return { promise, resolve: (error) => complete?.({ ok: false, error }) };
  }

  it.each(['tool', 'stock', 'package'] as const)(
    'clears a rendered two-unit warning after changing the %s context',
    async (action) => {
      component.visible.set(true);
      await fixture.whenStable();
      component['form'].setValue(draftWithTwoUnits);
      await fixture.whenStable();
      fakeService.create.mockResolvedValue({ ok: false, error: unitNotFoundError });

      triggerSubmit();
      await fixture.whenStable();

      const summary = fixture.debugElement.query(By.css('#errorSummary')).nativeElement;
      const message = viCatalog[unitNotFoundError.formErrors[0]];
      expect(summary.classList.contains('hidden')).toBe(false);
      expect(summary.textContent).toContain(message);

      changeUnitContext(action);
      await fixture.whenStable();

      expect(summary.classList.contains('hidden')).toBe(true);
      expect(summary.textContent).not.toContain(message);
      expect(component['form'].controls.itemName.value).toBe(draftWithTwoUnits.itemName);
      expect(fakeService.create).toHaveBeenCalledExactlyOnceWith(draftWithTwoUnits);
      expect(fakeLookup.reload).toHaveBeenCalledTimes(1);
      if (action === 'tool') {
        expect(
          fixture.debugElement
            .query(By.css('#inventory-consumable-package-fields'))
            .nativeElement.hasAttribute('inert'),
        ).toBe(true);
        expect(component['form'].controls.stockUnitId.value).toBe(draftWithTwoUnits.stockUnitId);
      } else if (action === 'stock') {
        expect(fixture.debugElement.query(By.css('#stockUnitId-error'))).toBeTruthy();
        expect(component['form'].controls.purchasePackageUnitId.value).toBe(
          draftWithTwoUnits.purchasePackageUnitId,
        );
      } else {
        expect(component['form'].controls.purchasePackageUnitId.value).toBeNull();
        expect(component['form'].controls.stockUnitId.value).toBe(draftWithTwoUnits.stockUnitId);
      }
    },
  );

  it.each(['tool', 'stock', 'package'] as const)(
    'ignores a late two-unit warning after leaving and restoring the %s context',
    async (action) => {
      component.visible.set(true);
      await fixture.whenStable();
      const form = component['form'];
      form.setValue(draftWithTwoUnits);
      await fixture.whenStable();
      const { promise, resolve } = deferSaveError();
      const summary = fixture.debugElement.query(By.css('#errorSummary')).nativeElement;
      const focus = vi.spyOn(summary, 'focus');

      triggerSubmit();
      await fixture.whenStable();
      expect(fakeService.create).toHaveBeenCalledExactlyOnceWith(draftWithTwoUnits);

      changeUnitContext(action);
      await fixture.whenStable();
      if (action === 'tool') {
        expect(form.controls.itemType.value).toBe('ReusableTool');
        fixture.debugElement.query(By.css('input#itemTypeConsumable')).nativeElement.click();
        form.patchValue({
          inputProductId: draftWithTwoUnits.inputProductId,
          purchasePackageUnitId: draftWithTwoUnits.purchasePackageUnitId,
          conversionFactor: draftWithTwoUnits.conversionFactor,
        });
      } else if (action === 'stock') {
        expect(form.controls.stockUnitId.value).toBeNull();
        form.controls.stockUnitId.setValue(draftWithTwoUnits.stockUnitId);
      } else {
        expect(form.controls.purchasePackageUnitId.value).toBeNull();
        form.controls.purchasePackageUnitId.setValue(draftWithTwoUnits.purchasePackageUnitId);
      }
      await fixture.whenStable();
      expect(form.getRawValue()).toEqual(draftWithTwoUnits);

      resolve(unitNotFoundError);
      await promise;
      await fixture.whenStable();

      expect(summary.classList.contains('hidden')).toBe(true);
      expect(summary.textContent).not.toContain(viCatalog[unitNotFoundError.formErrors[0]]);
      expect(focus).not.toHaveBeenCalled();
      expect(fixture.debugElement.query(By.css('#stockUnitId-error'))).toBeNull();
      expect(fixture.debugElement.query(By.css('#purchasePackageUnitId-error'))).toBeNull();
      expect(fakeLookup.reload).toHaveBeenCalledTimes(1);
      expect(form.getRawValue()).toEqual(draftWithTwoUnits);
    },
  );

  it('restores submit focus after a delayed form-level 400 with no field summary', async () => {
    component.visible.set(true);
    await fixture.whenStable();
    component['form'].setValue(draftWithTwoUnits);
    await fixture.whenStable();

    const request = deferSaveError();
    const pending = request.promise.finally(() => mockSaving.set(false));
    fakeService.create.mockImplementation(() => {
      mockSaving.set(true);
      return pending;
    });
    const button = saveButton();
    button.focus();
    expect(document.activeElement).toBe(button);
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    // jsdom requires the element to be enabled to simulate the browser blur.
    button.disabled = false;
    button.blur();
    button.disabled = true;
    expect(document.activeElement).toBe(document.body);

    request.resolve({
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formErrors: ['Submitted data is invalid.'],
      reloadLookups: false,
    });
    await pending;
    await fixture.whenStable();
    expect(button.disabled).toBe(false);
    expect(component['formErrors']()).toEqual([]);
    expect(document.activeElement).toBe(button);
  });

  it('toasts the independent form error and keeps only current field errors after a package change', async () => {
    component.visible.set(true);
    await fixture.whenStable();
    component['form'].setValue(draftWithTwoUnits);
    await fixture.whenStable();
    const { promise, resolve } = deferSaveError();

    triggerSubmit();
    await fixture.whenStable();
    expect(fakeService.create).toHaveBeenCalledExactlyOnceWith(draftWithTwoUnits);
    changeUnitContext('package');
    await fixture.whenStable();

    const formMessage = 'The item version is missing or invalid. Reload and try again.';
    const nameMessage = 'This name is already in use.';
    const traceId = 'trace-item-validation';
    resolve({
      kind: 'validation',
      status: 400,
      traceId,
      fieldErrors: {
        itemName: [nameMessage],
        purchasePackageUnitId: ['Invalid value.'],
      },
      formErrors: [formMessage],
      reloadLookups: false,
    });
    await promise;
    await fixture.whenStable();

    const summary = fixture.debugElement.query(By.css('#errorSummary')).nativeElement;
    expect(summary.classList.contains('hidden')).toBe(false);
    expect(summary.textContent.trim()).toBe(viCatalog['Please check the highlighted fields.']);
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: viCatalog[formMessage],
    });
    expect(document.body.textContent).not.toContain(viCatalog[formMessage]);
    expect(document.body.textContent).not.toContain(traceId);
    expect(
      fixture.debugElement.query(By.css('#itemName-error')).nativeElement.textContent,
    ).toContain(viCatalog[nameMessage]);
    expect(fixture.debugElement.query(By.css('#purchasePackageUnitId-error'))).toBeNull();
    expect(component['form'].controls.itemName.value).toBe(draftWithTwoUnits.itemName);
    expect(component['form'].controls.stockUnitId.value).toBe(draftWithTwoUnits.stockUnitId);
    expect(component['form'].controls.purchasePackageUnitId.value).toBeNull();
    expect(component.visible()).toBe(true);
    expect(fakeLookup.reload).not.toHaveBeenCalled();
  });

  it('keeps an error for the unchanged stock unit when switching to tools', async () => {
    component.visible.set(true);
    await fixture.whenStable();
    const draft = { ...draftWithTwoUnits, purchasePackageUnitId: null };
    component['form'].setValue(draft);
    await fixture.whenStable();
    const message = 'The stock unit no longer exists. Choose another unit.';
    const error: ParsedInventoryItemError = {
      ...unitNotFoundError,
      fieldErrors: { stockUnitId: [message] },
      formErrors: [],
    };
    fakeService.create.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();
    changeUnitContext('tool');
    await fixture.whenStable();

    const summary = fixture.debugElement.query(By.css('#errorSummary')).nativeElement;
    expect(summary.classList.contains('hidden')).toBe(false);
    expect(
      fixture.debugElement.query(By.css('#stockUnitId-error')).nativeElement.textContent,
    ).toContain(viCatalog[message]);
    expect(component['form'].controls.stockUnitId.value).toBe(draft.stockUnitId);
    expect(fakeService.create).toHaveBeenCalledExactlyOnceWith(draft);
    expect(fakeLookup.reload).toHaveBeenCalledTimes(1);
  });

  it('emits conflictDetected and keeps the draft on ConcurrencyConflict', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('item', sampleConsumable);
    component.visible.set(true);
    await fixture.whenStable();

    const draft: InventoryItemFormValue = {
      itemType: 'ConsumableMaterial',
      itemName: 'Conflict Draft Item',
      stockUnitId: 'unit-001',
      inputProductId: null,
      purchasePackageUnitId: 'unit-002',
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

  it('ignores a late save result after the dialog was reopened', async () => {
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

  it('keeps server field errors inline without a toast', async () => {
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

    expect(component['serverErrors']().itemName).toEqual(['Item name is invalid.']);
    expect(mockMessageService.add).not.toHaveBeenCalled();
  });
});
