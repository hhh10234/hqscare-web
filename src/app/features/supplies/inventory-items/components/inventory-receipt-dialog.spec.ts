import { of } from 'rxjs';
import { LanguageService } from '@core/i18n/language.service';
import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ParsedStockMovementError,
  StockMovementResult,
} from '@core/inventory/models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { STOCK_MOVEMENT_ERROR_MESSAGES } from '../utils/stock-movement-error.util';
import { InventoryReceiptDialog } from './inventory-receipt-dialog';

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
  id: 'item-1',
  orchardId: 'orchard-001',
  itemType: 'ConsumableMaterial',
  itemName: 'Phân bón NPK 20-20-15',
  stockUnitId: 'unit-kg',
  stockUnitName: 'kg',
  inputProductId: 'prod-001',
  inputProductName: 'Phân bón NPK 20-20-15',
  purchasePackage: 'Bao 50 kg',
  purchasePackageUnitId: null,
  purchasePackageUnitName: null,
  conversionFactorLocked: false,
  conversionFactor: 50,
  onHandQuantity: 750,
  reservedQuantity: 100,
  availableQuantity: 650,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: 14200,
  status: 'Active',
  rowVersion: 'v1',
} satisfies InventoryItemDto;

describe('InventoryReceiptDialog', () => {
  let fixture: ComponentFixture<InventoryReceiptDialog>;
  let component: InventoryReceiptDialog;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    recordMaterialReceipt: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  /**
   * Find the native save button in the visible form footer.
   * @returns {HTMLButtonElement} The save button.
   */
  function saveButton(): HTMLButtonElement {
    const root = document.body;
    const label = translate.instant('Save receipt');
    const button = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.p-dialog-footer button'),
    ).find((candidate) => candidate.textContent?.trim() === label);
    if (!button) throw new Error('Save receipt button missing');
    return button;
  }

  /** Click the native save button to exercise the form action. */
  function triggerSubmit(): void {
    saveButton().click();
  }

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      recordMaterialReceipt: vi.fn(),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryReceiptDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: InventoryItemService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(InventoryReceiptDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('opens with receivedAt set to now and empty quantities', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['onShow']();
    await fixture.whenStable();

    const raw = component['form'].getRawValue();
    expect(raw.receivedAt).toBeInstanceOf(Date);
    expect(raw.packageQuantity).toBeNull();
    expect(raw.packagePrice).toBeNull();
    expect(raw.note).toBe('');

    expect(component['serverErrors']()).toEqual({});
    expect(component['formErrors']()).toEqual([]);
    expect(component['traceId']()).toBeNull();
    expect(component['retiredLocked']()).toBe(false);
    expect(component['bannerSeverity']()).toBe('error');
  });

  it('blocks submit when required fields are missing and shows field errors in Vietnamese', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].reset({
      receivedAt: null,
      packageQuantity: null,
      packagePrice: null,
      note: '',
    });

    expect(saveButton().type).toBe('button');
    expect(saveButton().querySelectorAll('.pi')).toHaveLength(1);
    expect(saveButton().querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordMaterialReceipt).not.toHaveBeenCalled();
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);

    const dateErr = component['getFieldError']('receivedAt');
    const qtyErr = component['getFieldError']('packageQuantity');
    const priceErr = component['getFieldError']('packagePrice');

    expect(dateErr).toBe('Receipt time is required.');
    expect(qtyErr).toBe('Package quantity is required.');
    expect(priceErr).toBe('Package price is required.');

    if (dateErr && qtyErr && priceErr) {
      expect(translate.instant(dateErr)).toBe(viCatalog['Receipt time is required.']);
      expect(translate.instant(qtyErr)).toBe(viCatalog['Package quantity is required.']);
      expect(translate.instant(priceErr)).toBe(viCatalog['Package price is required.']);
    }
  });

  it('blocks package price 0', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 2,
      packagePrice: 0,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordMaterialReceipt).not.toHaveBeenCalled();
    const priceErr = component['getFieldError']('packagePrice');
    expect(priceErr).toBe('Package price must be greater than 0 with at most 4 decimal places.');
  });

  it('blocks 5 decimal places in package quantity', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 1.12345,
      packagePrice: 100000,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordMaterialReceipt).not.toHaveBeenCalled();
    const qtyErr = component['getFieldError']('packageQuantity');
    expect(qtyErr).toBe('Package quantity must be greater than 0 with at most 4 decimal places.');
  });

  it('blocks a future receipt time', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    const futureDate = new Date(Date.now() + 86400000);
    component['form'].patchValue({
      receivedAt: futureDate,
      packageQuantity: 2,
      packagePrice: 100000,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordMaterialReceipt).not.toHaveBeenCalled();
    const dateErr = component['getFieldError']('receivedAt');
    expect(dateErr).toBe('Receipt time cannot be in the future.');
  });

  it('blocks package quantity that would need more than 4 stock decimals', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', {
      ...sampleConsumable,
      conversionFactor: 0.333,
    });
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 1.25,
      packagePrice: 650000,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordMaterialReceipt).not.toHaveBeenCalled();
    expect(component['getFieldError']('packageQuantity')).toBe(
      'Package quantity × conversion factor must give at most 4 decimal places. Adjust the package quantity.',
    );
  });

  it('sends values and the item rowVersion', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
      note: ' x ',
    });

    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordMaterialReceipt).toHaveBeenCalledWith(
      'item-1',
      {
        receivedAt: expect.any(Date),
        packageQuantity: 4,
        packagePrice: 650000,
        note: ' x ',
      },
      'v1',
    );
  });

  it('uses the latest item rowVersion after the input changes', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    fixture.componentRef.setInput('item', {
      ...sampleConsumable,
      rowVersion: 'v2',
    });
    await fixture.whenStable();

    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordMaterialReceipt).toHaveBeenCalledWith(
      'item-1',
      expect.anything(),
      'v2',
    );
  });

  it('shows PackagePrice.OutOfRange under the price field', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.PackagePrice.OutOfRange',
      fieldErrors: {
        packagePrice: ['Package price must be greater than 0 with at most 4 decimal places.'],
      },
      formErrors: [],
    };
    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['getFieldError']('packagePrice')).toBe(
      'Package price must be greater than 0 with at most 4 decimal places.',
    );
  });

  it('toasts ReceiptValueOutOfRange once and keeps the receipt draft', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    const draft = component['form'].getRawValue();
    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.ReceiptValueOutOfRange',
      fieldErrors: {},
      formErrors: [
        'The received quantity or total value is out of range. Check the package quantity and price.',
      ],
    };
    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    const summary =
      viCatalog[
        'The received quantity or total value is out of range. Check the package quantity and price.'
      ];
    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary,
      detail: undefined,
    });
    expect(document.body.textContent).not.toContain(summary);
    expect(component.visible()).toBe(true);
    expect(component['form'].getRawValue()).toEqual(draft);
  });

  it('keeps the draft and emits conflictDetected on conflict', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    const expectedDate = new Date();
    component['form'].patchValue({
      receivedAt: expectedDate,
      packageQuantity: 4,
      packagePrice: 650000,
      note: 'keep this draft',
    });

    const conflictError: ParsedStockMovementError = {
      kind: 'conflict',
      status: 409,
      errorCode: 'Common.ConcurrencyConflict',
      fieldErrors: {},
      formErrors: ['The item was just changed. Check the latest figures, then save again.'],
    };
    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: false, error: conflictError });

    const conflictSpy = vi.fn();
    component.conflictDetected.subscribe(conflictSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(conflictSpy).toHaveBeenCalledWith(conflictError);
    expect(component['bannerSeverity']()).toBe('warn');
    expect(component['form'].getRawValue()).toEqual({
      receivedAt: expectedDate,
      packageQuantity: 4,
      packagePrice: 650000,
      note: 'keep this draft',
    });
  });

  it('locks save and emits retiredDetected when the item was retired', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    const retiredError: ParsedStockMovementError = {
      kind: 'retired',
      status: 409,
      errorCode: 'InventoryItem.ItemRetired',
      fieldErrors: {},
      formErrors: ['This item was retired. Recording is no longer available.'],
    };
    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: false, error: retiredError });

    const retiredSpy = vi.fn();
    component.retiredDetected.subscribe(retiredSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(retiredSpy).toHaveBeenCalledWith(retiredError);
    expect(component['retiredLocked']()).toBe(true);
    expect(component['canSave']()).toBe(false);
  });

  it('closes and emits itemGone on notFound', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    const notFoundError: ParsedStockMovementError = {
      kind: 'notFound',
      status: 404,
      fieldErrors: {},
      formErrors: [],
    };
    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: false, error: notFoundError });

    const goneSpy = vi.fn();
    component.itemGone.subscribe(goneSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(goneSpy).toHaveBeenCalledTimes(1);
    expect(component.visible()).toBe(false);
  });

  it('shows one translated toast for a network error without diagnostic details', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    const netError: ParsedStockMovementError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-12345',
      fieldErrors: {},
      formErrors: ["Couldn't record. Your draft is kept. Try again."],
    };
    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: false, error: netError });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: TestBed.inject(TranslateService).instant(
        "Couldn't record. Your draft is kept. Try again.",
      ),
    });
    expect(component['traceId']()).toBeNull();
    expect(document.body.innerHTML).not.toContain('trace-12345');
    expect(component['bannerSeverity']()).toBe('error');
  });

  it('clears a previous trace id when saving again', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });
    fakeService.recordMaterialReceipt.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'network',
        status: 0,
        traceId: 'trace-old',
        fieldErrors: {},
        formErrors: [],
      },
    });
    triggerSubmit();
    await fixture.whenStable();
    expect(component['traceId']()).toBeNull();
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', summary: expect.any(String) }),
    );
    expect(JSON.stringify(mockMessageService.add.mock.calls)).not.toContain('trace-old');

    fakeService.recordMaterialReceipt.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        status: 400,
        errorCode: 'InventoryItem.ReceiptValueOutOfRange',
        fieldErrors: {},
        formErrors: [
          'The received quantity or total value is out of range. Check the package quantity and price.',
        ],
      },
    });
    triggerSubmit();
    await fixture.whenStable();

    expect(component['traceId']()).toBeNull();
    expect(document.body.textContent).not.toContain('trace-old');
  });

  it('does not point the note field at a missing helper element', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    const note: HTMLTextAreaElement | null = document.querySelector('textarea#note');
    expect(note).not.toBeNull();
    const describedBy = note?.getAttribute('aria-describedby');
    if (describedBy) {
      expect(document.getElementById(describedBy)).not.toBeNull();
    }
  });

  it('updates the estimate from the inputs', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable); // conversionFactor = 50
    await fixture.whenStable();

    component['form'].patchValue({
      packageQuantity: 4,
      packagePrice: 650000,
    });
    await fixture.whenStable();

    const est = component['estimate']();
    expect(est).toEqual({
      stockQuantity: 200,
      totalCost: 2600000,
    });

    const text = document.body.textContent ?? '';
    expect(text).toContain('200');
    expect(text).toContain('2.600.000');
  });

  it('shows a success toast, closes and emits recorded on success', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    fakeService.recordMaterialReceipt.mockResolvedValue({ ok: true, value: undefined });

    const recordedSpy = vi.fn();
    component.recorded.subscribe(recordedSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: viCatalog['Stock received'],
      detail: expect.stringContaining(sampleConsumable.itemName),
    });
    expect(component.visible()).toBe(false);
    expect(recordedSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores a late result after the dialog was reopened', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      receivedAt: new Date(),
      packageQuantity: 4,
      packagePrice: 650000,
    });

    let resolvePromise: ((val: StockMovementResult<void>) => void) | undefined;
    const pendingPromise = new Promise<StockMovementResult<void>>((res) => {
      resolvePromise = res;
    });
    fakeService.recordMaterialReceipt.mockReturnValue(pendingPromise);

    const recordedSpy = vi.fn();
    component.recorded.subscribe(recordedSpy);

    triggerSubmit();
    await fixture.whenStable();

    // Reopen dialog while request is pending
    component['onShow']();
    await fixture.whenStable();

    if (resolvePromise) {
      resolvePromise({ ok: true, value: undefined });
    }
    await fixture.whenStable();

    expect(mockMessageService.add).not.toHaveBeenCalled();
    expect(recordedSpy).not.toHaveBeenCalled();
  });

  it('focuses the error banner after a failed submit', async () => {
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    const errorSummaryEl: unknown = fixture.debugElement.query(
      By.css('#errorSummary'),
    )?.nativeElement;
    if (!(errorSummaryEl instanceof HTMLElement)) {
      throw new Error('error summary element not rendered');
    }
    let hiddenAtFocus: boolean | undefined;
    const focusSpy = vi.spyOn(errorSummaryEl, 'focus').mockImplementation(() => {
      hiddenAtFocus = errorSummaryEl.classList.contains('hidden');
    });

    component['form'].reset({
      receivedAt: null,
      packageQuantity: null,
      packagePrice: null,
      note: '',
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(hiddenAtFocus).toBe(false);
  });

  it('every new translation key exists in vi.json', () => {
    const keysToCheck = [
      'Receive stock: {{name}}',
      'Receipt source',
      'Private purchase',
      'Receipt time',
      'Must not be later than now.',
      'Package quantity',
      'Unit: {{package}}, up to 4 decimal places',
      'Package price',
      'Price for 1 {{package}}',
      'Note',
      'e.g. bought at the local dealer',
      'Estimate (preview only)',
      'Received quantity',
      'Total cost',
      '≈ {{value}} {{unit}}',
      '≈ {{amount}} đ',
      'The new average cost is calculated by the system after saving.',
      'Enter a valid package quantity and price to see the estimate.',
      'Save receipt',
      'Stock received',
      '"{{name}}": +{{quantity}} {{unit}}.',
      'Package quantity × conversion factor must give at most 4 decimal places. Adjust the package quantity.',
      "Couldn't record. Your draft is kept. Try again.",
      'Receipt time is required.',
      'Receipt time cannot be in the future.',
      'Package quantity is required.',
      'Package quantity must be greater than 0 with at most 4 decimal places.',
      'Package price is required.',
      'Package price must be greater than 0 with at most 4 decimal places.',
      'Purchase time is required.',
      'Purchase time cannot be in the future.',
      'Quantity is required.',
      'Quantity must be a whole number of at least 1.',
      'Total amount is required.',
      'Total amount must be 0 or more with at most 2 decimal places.',
      'Note must not exceed 500 characters.',
      ...Object.values(STOCK_MOVEMENT_ERROR_MESSAGES),
    ];
    for (const key of keysToCheck) {
      expect(viCatalog[key], `Missing translation key: ${key}`).toBeDefined();
    }
  });
});
