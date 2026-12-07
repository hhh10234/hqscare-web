import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { InputProductDto } from '@api/models/input-product-dto';
import { InputProductResult, ParsedInputProductError } from '../models/input-product.model';
import { InputProductService } from '../services/input-product.service';
import { InputProductForm } from './input-product-form';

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

describe('InputProductForm', () => {
  let fixture: ComponentFixture<InputProductForm>;
  let component: InputProductForm;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  /**
   * Helper function to trigger form submission via the save button in the template.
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

  /**
   * Helper function to trigger drawer cancellation via the cancel button in the template.
   */
  function triggerCancel(): void {
    const cancelBtn = fixture.debugElement.query(By.css('p-button[severity="secondary"] button'));
    if (cancelBtn) {
      cancelBtn.nativeElement.click();
    } else {
      const cancelBtnCmp = fixture.debugElement.query(By.css('p-button[severity="secondary"]'));
      cancelBtnCmp?.triggerEventHandler('onClick', null);
    }
  }

  /**
   * Queries an HTML input element by selector and validates its runtime instance.
   *
   * @param selector - DOM selector string.
   * @returns {HTMLInputElement} Narrowed HTMLInputElement.
   */
  function getInputElement(selector: string): HTMLInputElement {
    const el = fixture.nativeElement.querySelector(selector);
    expect(el instanceof HTMLInputElement).toBe(true);
    if (!(el instanceof HTMLInputElement)) {
      throw new Error(`Expected HTMLInputElement at ${selector}`);
    }
    return el;
  }

  /**
   * Queries an HTML textarea element by selector and validates its runtime instance.
   *
   * @param selector - DOM selector string.
   * @returns {HTMLTextAreaElement} Narrowed HTMLTextAreaElement.
   */
  function getTextareaElement(selector: string): HTMLTextAreaElement {
    const el = fixture.nativeElement.querySelector(selector);
    expect(el instanceof HTMLTextAreaElement).toBe(true);
    if (!(el instanceof HTMLTextAreaElement)) {
      throw new Error(`Expected HTMLTextAreaElement at ${selector}`);
    }
    return el;
  }

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      create: vi.fn(),
      update: vi.fn(),
    };
    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InputProductForm],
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

    fixture = TestBed.createComponent(InputProductForm);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture?.nativeElement?.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it.each(['create', 'edit'])(
    'does not resubmit the %s form while a write is pending',
    async (mode) => {
      fixture.componentRef.setInput('mode', mode);
      fixture.componentRef.setInput('product', {
        id: 'product-being-saved',
        productName: 'NPK',
        category: 'Fertilizer',
        purchasePackage: 'Bag',
        brand: null,
        manufacturer: null,
        activeIngredient: null,
        rowVersion: 'AQIDBAUGBwg=',
        status: 'Active',
      } satisfies InputProductDto);
      component.visible.set(true);
      await fixture.whenStable();
      component['form'].patchValue({
        productName: 'NPK',
        category: 'Fertilizer',
        purchasePackage: 'Bag',
        brand: '',
        manufacturer: '',
        activeIngredient: '',
      });
      mockSaving.set(true);
      fakeService.create.mockResolvedValue({ ok: true, value: 'duplicate-product' });
      fakeService.update.mockResolvedValue({ ok: true, value: undefined });

      await component['submit']();

      expect(fakeService.create).not.toHaveBeenCalled();
      expect(fakeService.update).not.toHaveBeenCalled();
      expect(mockMessageService.add).not.toHaveBeenCalled();
      expect(component.visible()).toBe(true);
    },
  );

  it('blocks submit and shows the summary banner when required fields are blank', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();

    const prodErr = fixture.debugElement.query(By.css('#productName-error'));
    const catErr = fixture.debugElement.query(By.css('#category-error'));
    const pkgErr = fixture.debugElement.query(By.css('#purchasePackage-error'));
    expect(prodErr).toBeTruthy();
    expect(catErr).toBeTruthy();
    expect(pkgErr).toBeTruthy();

    const bannerMsg = fixture.debugElement.query(By.css('#errorSummary p-message'));
    expect(bannerMsg).toBeTruthy();
    expect(bannerMsg.nativeElement.textContent).toContain(
      viCatalog['Please check the highlighted fields.'],
    );
  });

  it('moves focus to the error summary after a failed submit', async () => {
    document.body.appendChild(fixture.nativeElement);
    component.visible.set(true);
    await fixture.whenStable();

    // jsdom focuses a hidden div too, so record whether the banner was still hidden when focus() ran.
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

    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(hiddenAtFocus).toBe(false);
  });

  it('marks fields invalid for client and server errors', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    triggerSubmit();
    await fixture.whenStable();

    const prodInput = getInputElement('#productName');
    const catInput = getInputElement('#category');
    const pkgInput = getInputElement('#purchasePackage');
    const brandInput = getInputElement('#brand');
    const mfgInput = getInputElement('#manufacturer');
    const ingInput = getTextareaElement('#activeIngredient');

    expect(prodInput.classList.contains('p-invalid')).toBe(true);
    expect(catInput.classList.contains('p-invalid')).toBe(true);
    expect(pkgInput.classList.contains('p-invalid')).toBe(true);
    expect(brandInput.classList.contains('p-invalid')).toBe(false);
    expect(mfgInput.classList.contains('p-invalid')).toBe(false);
    expect(ingInput.classList.contains('p-invalid')).toBe(false);

    component['form'].patchValue({
      productName: 'Duplicate Name',
      category: 'Fertilizer',
      purchasePackage: 'Bag 50 kg',
      brand: '',
      manufacturer: 'Duplicate Mfg',
      activeIngredient: '',
    });

    const duplicateError = {
      kind: 'duplicate',
      status: 409,
      errorCode: 'InputProduct.NameAlreadyExists',
      fieldErrors: {
        productName: [
          'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
        ],
        manufacturer: [
          'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
        ],
      },
      formErrors: [
        'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
      ],
    } satisfies ParsedInputProductError;

    fakeService.create.mockResolvedValue({ ok: false, error: duplicateError });

    triggerSubmit();
    await fixture.whenStable();

    expect(prodInput.classList.contains('p-invalid')).toBe(true);
    expect(mfgInput.classList.contains('p-invalid')).toBe(true);
    expect(catInput.classList.contains('p-invalid')).toBe(false);
  });

  it('selects and clears the VietGAP status and clears its server validation error', async () => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
    component.visible.set(true);
    await fixture.whenStable();
    await firstValueFrom(translate.use('en'));
    component['form'].patchValue({
      productName: 'NPK',
      category: 'Fertilizer',
      purchasePackage: 'Bag',
    });
    fakeService.create.mockResolvedValue({
      ok: false,
      error: {
        kind: 'validation',
        status: 400,
        fieldErrors: { vietGapPermittedStatus: ['Invalid value.'] },
        formErrors: [],
      },
    });
    triggerSubmit();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const status = root.querySelector<HTMLElement>('#vietGapPermittedStatus[role="combobox"]');
    expect(status?.getAttribute('aria-labelledby')).toBe('vietGapPermittedStatus-label');
    expect(status?.getAttribute('aria-describedby')).toBe('vietGapPermittedStatus-error');
    expect(status?.textContent?.trim()).toBe('Unspecified');
    status?.click();
    await fixture.whenStable();
    const restricted = root.querySelector<HTMLElement>(
      '[role="option"][aria-label="Restricted use"]',
    );
    expect(restricted).toBeTruthy();
    restricted?.click();
    await fixture.whenStable();
    const control = component['form'].controls.vietGapPermittedStatus;
    expect(control.value).toBe('Restricted');
    expect(status?.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#vietGapPermittedStatus-error')).toBeNull();

    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();
    expect(status?.textContent?.trim()).toBe(viCatalog['Restricted use']);
    status?.click();
    await fixture.whenStable();
    const unspecified = root.querySelector<HTMLElement>(
      `[role="option"][aria-label="${viCatalog['Unspecified']}"]`,
    );
    expect(unspecified).toBeTruthy();
    unspecified?.click();
    await fixture.whenStable();
    expect(control.value).toBeNull();
  });

  it('treats whitespace-only required values as blank', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      productName: '   ',
      category: '   ',
      purchasePackage: '   ',
      brand: '',
      manufacturer: '',
      activeIngredient: '',
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).not.toHaveBeenCalled();

    const prodErr = fixture.debugElement.query(By.css('#productName-error'));
    const catErr = fixture.debugElement.query(By.css('#category-error'));
    const pkgErr = fixture.debugElement.query(By.css('#purchasePackage-error'));

    expect(prodErr.nativeElement.textContent).toContain(viCatalog['Product name is required.']);
    expect(catErr.nativeElement.textContent).toContain(viCatalog['Category is required.']);
    expect(pkgErr.nativeElement.textContent).toContain(viCatalog['Purchase package is required.']);
  });

  it('creates with form values, shows a success toast, closes and emits saved', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      productName: 'NPK 20-20-15 Special',
      category: 'Fertilizer',
      purchasePackage: 'Bag 50 kg',
      brand: 'Phu My',
      manufacturer: 'PVFCCo',
      activeIngredient: 'N 20%, P 20%, K 15%',
    });

    const successResult = {
      ok: true,
      value: 'prod-new-123',
    } satisfies InputProductResult<string>;
    fakeService.create.mockResolvedValue(successResult);

    let emittedSaved: string | null | undefined;
    component.saved.subscribe((val) => {
      emittedSaved = val;
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.create).toHaveBeenCalledWith({
      productName: 'NPK 20-20-15 Special',
      category: 'Fertilizer',
      purchasePackage: 'Bag 50 kg',
      brand: 'Phu My',
      manufacturer: 'PVFCCo',
      activeIngredient: 'N 20%, P 20%, K 15%',
      registrationCode: '',
      usageRestrictionNote: '',
      vietGapPermittedStatus: null,
      preHarvestIntervalDays: null,
      reEntryIntervalHours: null,
    });
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Product added'],
        detail: '“NPK 20-20-15 Special” đã có trong danh mục.',
      }),
    );
    expect(component.visible()).toBe(false);
    expect(emittedSaved).toBe('prod-new-123');
  });

  it('ignores a late save result after the drawer was reopened', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      productName: 'Draft 1',
      category: 'Fertilizer',
      purchasePackage: 'Bag 50 kg',
      brand: '',
      manufacturer: '',
      activeIngredient: '',
    });

    let resolveSave: ((result: InputProductResult<string>) => void) | undefined;
    const savePromise = new Promise<InputProductResult<string>>((resolve) => {
      resolveSave = resolve;
    });
    fakeService.create.mockReturnValue(savePromise);

    let emittedSaved: string | null | undefined;
    component.saved.subscribe((val) => {
      emittedSaved = val;
    });

    triggerSubmit();
    await fixture.whenStable();

    triggerCancel();
    expect(component.visible()).toBe(false);

    component.visible.set(true);
    const drawerEl = fixture.debugElement.query(By.css('p-drawer'));
    drawerEl.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    if (resolveSave === undefined) {
      throw new Error('save resolver was not captured');
    }
    resolveSave({
      ok: true,
      value: 'late-product-id',
    });
    await fixture.whenStable();

    expect(mockMessageService.add).not.toHaveBeenCalled();
    expect(emittedSaved).toBeUndefined();
    expect(component.visible()).toBe(true);
  });

  it('patches values from the product in edit mode and sends rowVersion on update', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    const existingProduct: InputProductDto = {
      id: 'prod-edit-99',
      productName: 'Original Product',
      category: 'Original Category',
      purchasePackage: 'Original Pack',
      brand: 'Original Brand',
      manufacturer: 'Original Mfg',
      activeIngredient: 'Original Ingredient',
      status: 'Active',
      rowVersion: 'ver-edit-99',
    };
    fixture.componentRef.setInput('product', existingProduct);
    component.visible.set(true);
    await fixture.whenStable();

    expect(component['form'].getRawValue()).toMatchObject({
      productName: 'Original Product',
      category: 'Original Category',
      purchasePackage: 'Original Pack',
      brand: 'Original Brand',
      manufacturer: 'Original Mfg',
      activeIngredient: 'Original Ingredient',
    });

    component['form'].patchValue({ productName: 'Updated Product Name' });

    const updateResult = { ok: true, value: undefined } satisfies InputProductResult<void>;
    fakeService.update.mockResolvedValue(updateResult);

    let emittedSaved: string | null | undefined;
    component.saved.subscribe((val) => {
      emittedSaved = val;
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.update).toHaveBeenCalledWith(
      'prod-edit-99',
      expect.objectContaining({ productName: 'Updated Product Name' }),
      'ver-edit-99',
    );
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Product updated'],
        detail: viCatalog['Changes saved.'],
      }),
    );
    expect(component.visible()).toBe(false);
    expect(emittedSaved).toBeNull();
  });

  it('shows NameAlreadyExists errors under product name and manufacturer and keeps the draft', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    const draft = {
      productName: 'Duplicate Name',
      category: 'Fertilizer',
      purchasePackage: 'Bag 50 kg',
      brand: 'Brand X',
      manufacturer: 'Duplicate Mfg',
      activeIngredient: 'Active Substance 5%',
    };

    component['form'].patchValue(draft);
    fixture.detectChanges();
    await fixture.whenStable();

    const duplicateError = {
      kind: 'duplicate',
      status: 409,
      errorCode: 'InputProduct.NameAlreadyExists',
      fieldErrors: {
        productName: [
          'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
        ],
        manufacturer: [
          'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
        ],
      },
      formErrors: [
        'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
      ],
    } satisfies ParsedInputProductError;

    fakeService.create.mockResolvedValue({ ok: false, error: duplicateError });

    triggerSubmit();
    await fixture.whenStable();

    expect(component.visible()).toBe(true);

    const prodErr = fixture.debugElement.query(By.css('#productName-error'));
    const mfgErr = fixture.debugElement.query(By.css('#manufacturer-error'));
    expect(prodErr.nativeElement.textContent).toContain(
      viCatalog[
        'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.'
      ],
    );
    expect(mfgErr.nativeElement.textContent).toContain(
      viCatalog[
        'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.'
      ],
    );

    expect(component['form'].getRawValue()).toMatchObject(draft);
    const prodInput = getInputElement('#productName');
    const catInput = getInputElement('#category');
    const pkgInput = getInputElement('#purchasePackage');
    const brandInput = getInputElement('#brand');
    const mfgInput = getInputElement('#manufacturer');
    const ingInput = getTextareaElement('#activeIngredient');

    expect(prodInput.value).toBe(draft.productName);
    expect(catInput.value).toBe(draft.category);
    expect(pkgInput.value).toBe(draft.purchasePackage);
    expect(brandInput.value).toBe(draft.brand);
    expect(mfgInput.value).toBe(draft.manufacturer);
    expect(ingInput.value).toBe(draft.activeIngredient);
  });

  it('maps server field errors under fields and form errors in the banner', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      productName: 'Valid Name',
      category: 'Valid Cat',
      purchasePackage: 'Valid Pack',
      brand: 'Invalid Brand',
      manufacturer: 'Valid Mfg',
      activeIngredient: '',
    });

    const validationError = {
      kind: 'validation',
      status: 400,
      fieldErrors: { brand: ['Brand must not exceed 100 characters.'] },
      formErrors: ['Please check the highlighted fields.'],
    } satisfies ParsedInputProductError;

    fakeService.create.mockResolvedValue({ ok: false, error: validationError });

    triggerSubmit();
    await fixture.whenStable();

    const brandErr = fixture.debugElement.query(By.css('#brand-error'));
    expect(brandErr.nativeElement.textContent).toContain(
      viCatalog['Brand must not exceed 100 characters.'],
    );

    const bannerMsg = fixture.debugElement.query(By.css('#errorSummary p-message'));
    expect(bannerMsg.nativeElement.textContent).toContain(
      viCatalog['Please check the highlighted fields.'],
    );
  });

  it('emits conflictDetected and stays open on ConcurrencyConflict', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    const existingProduct: InputProductDto = {
      id: 'prod-conflict-1',
      productName: 'Conflict Product',
      category: 'Cat',
      purchasePackage: 'Pack',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      status: 'Active',
      rowVersion: 'ver-old',
    };
    fixture.componentRef.setInput('product', existingProduct);
    component.visible.set(true);
    await fixture.whenStable();

    const updatedDraft = {
      productName: 'Edited Name',
      category: 'Edited Cat',
      purchasePackage: 'Edited Pack',
      brand: 'Edited Brand',
      manufacturer: 'Edited Mfg',
      activeIngredient: 'Edited Ing',
    };
    component['form'].patchValue(updatedDraft);
    fixture.detectChanges();
    await fixture.whenStable();

    const conflictError = {
      kind: 'conflict',
      status: 409,
      errorCode: 'Common.ConcurrencyConflict',
      fieldErrors: {},
      formErrors: ['The product was changed by someone else. Your draft is kept.'],
    } satisfies ParsedInputProductError;

    fakeService.update.mockResolvedValue({ ok: false, error: conflictError });

    let emittedConflict: ParsedInputProductError | undefined;
    component.conflictDetected.subscribe((err) => {
      emittedConflict = err;
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(component.visible()).toBe(true);
    expect(emittedConflict).toEqual(conflictError);

    expect(component['form'].getRawValue()).toMatchObject(updatedDraft);
    const prodInput = getInputElement('#productName');
    const catInput = getInputElement('#category');
    const pkgInput = getInputElement('#purchasePackage');
    const brandInput = getInputElement('#brand');
    const mfgInput = getInputElement('#manufacturer');
    const ingInput = getTextareaElement('#activeIngredient');

    expect(prodInput.value).toBe(updatedDraft.productName);
    expect(catInput.value).toBe(updatedDraft.category);
    expect(pkgInput.value).toBe(updatedDraft.purchasePackage);
    expect(brandInput.value).toBe(updatedDraft.brand);
    expect(mfgInput.value).toBe(updatedDraft.manufacturer);
    expect(ingInput.value).toBe(updatedDraft.activeIngredient);
  });

  it('closes and emits productGone on NotFound', async () => {
    fixture.componentRef.setInput('mode', 'edit');
    const existingProduct: InputProductDto = {
      id: 'prod-not-found',
      productName: 'Product Gone',
      category: 'Cat',
      purchasePackage: 'Pack',
      brand: null,
      manufacturer: null,
      activeIngredient: null,
      status: 'Active',
      rowVersion: 'ver-old',
    };
    fixture.componentRef.setInput('product', existingProduct);
    component.visible.set(true);
    await fixture.whenStable();

    const notFoundError = {
      kind: 'notFound',
      status: 404,
      errorCode: 'InputProduct.NotFound',
      fieldErrors: {},
      formErrors: ['The product no longer exists.'],
    } satisfies ParsedInputProductError;

    fakeService.update.mockResolvedValue({ ok: false, error: notFoundError });

    let productGoneEmitted = false;
    component.productGone.subscribe(() => {
      productGoneEmitted = true;
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(productGoneEmitted).toBe(true);
  });

  it('does not toast on server errors', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({
      productName: 'Any Product',
      category: 'Any Cat',
      purchasePackage: 'Any Pack',
      brand: '',
      manufacturer: '',
      activeIngredient: '',
    });

    const serverError = {
      kind: 'validation',
      status: 400,
      fieldErrors: {},
      formErrors: ['Please check the highlighted fields.'],
    } satisfies ParsedInputProductError;

    fakeService.create.mockResolvedValue({ ok: false, error: serverError });

    triggerSubmit();
    await fixture.whenStable();

    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('cancel closes without calling the service', async () => {
    component.visible.set(true);
    await fixture.whenStable();
    triggerCancel();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(fakeService.create).not.toHaveBeenCalled();
    expect(fakeService.update).not.toHaveBeenCalled();
  });

  it('shows character counters against the limits', async () => {
    component.visible.set(true);
    await fixture.whenStable();

    component['form'].patchValue({ productName: 'Sample' });
    await fixture.whenStable();

    const counters = fixture.debugElement.queryAll(
      By.css('span.text-xs.text-muted-color.whitespace-nowrap'),
    );
    expect(counters.length).toBe(6);
    expect(counters[0].nativeElement.textContent.trim()).toBe('6/150');
    expect(counters[1].nativeElement.textContent.trim()).toBe('0/50');
  });
});
