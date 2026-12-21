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
import { InventoryToolPurchaseDialog } from './inventory-tool-purchase-dialog';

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

const sampleTool = {
  id: 'tool-1',
  orchardId: 'orchard-001',
  itemType: 'ReusableTool',
  itemName: 'Kéo cắt cành Felco 2',
  stockUnitId: 'unit-cai',
  stockUnitName: 'cái',
  inputProductId: 'prod-002',
  inputProductName: 'Kéo cắt cành Felco 2',
  purchasePackage: null,
  purchasePackageUnitId: null,
  purchasePackageUnitName: null,
  conversionFactorLocked: false,
  conversionFactor: 1,
  onHandQuantity: 10,
  reservedQuantity: 2,
  availableQuantity: 8,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: 1200000,
  status: 'Active',
  rowVersion: 'v1',
} satisfies InventoryItemDto;

describe('InventoryToolPurchaseDialog', () => {
  let fixture: ComponentFixture<InventoryToolPurchaseDialog>;
  let component: InventoryToolPurchaseDialog;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    recordToolPurchase: ReturnType<typeof vi.fn>;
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
    const label = translate.instant('Save purchase');
    const button = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.p-dialog-footer button'),
    ).find((candidate) => candidate.textContent?.trim() === label);
    if (!button) throw new Error('Save purchase button missing');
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
      recordToolPurchase: vi.fn(),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryToolPurchaseDialog],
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

    fixture = TestBed.createComponent(InventoryToolPurchaseDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('opens with purchasedAt set to now and empty values', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['onShow']();
    await fixture.whenStable();

    const raw = component['form'].getRawValue();
    expect(raw.purchasedAt).toBeInstanceOf(Date);
    expect(raw.quantity).toBeNull();
    expect(raw.amount).toBeNull();
    expect(raw.note).toBe('');

    expect(component['serverErrors']()).toEqual({});
    expect(component['formErrors']()).toEqual([]);
    expect(component['traceId']()).toBeNull();
    expect(component['retiredLocked']()).toBe(false);
    expect(component['bannerSeverity']()).toBe('error');
  });

  it('blocks submit when required fields are missing', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].reset({
      purchasedAt: null,
      quantity: null,
      amount: null,
      note: '',
    });

    expect(saveButton().type).toBe('button');
    expect(saveButton().querySelectorAll('.pi')).toHaveLength(1);
    expect(saveButton().querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).not.toHaveBeenCalled();
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);

    const dateErr = component['getFieldError']('purchasedAt');
    const qtyErr = component['getFieldError']('quantity');
    const amountErr = component['getFieldError']('amount');

    expect(dateErr).toBe('Purchase time is required.');
    expect(qtyErr).toBe('Quantity is required.');
    expect(amountErr).toBe('Total amount is required.');

    if (dateErr && qtyErr && amountErr) {
      expect(translate.instant(dateErr)).toBe(viCatalog['Purchase time is required.']);
      expect(translate.instant(qtyErr)).toBe(viCatalog['Quantity is required.']);
      expect(translate.instant(amountErr)).toBe(viCatalog['Total amount is required.']);
    }
  });

  it('sends amount 0', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 2,
      amount: 0,
      note: 'gift',
    });

    fakeService.recordToolPurchase.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).toHaveBeenCalledWith(
      'tool-1',
      {
        purchasedAt: expect.any(Date),
        quantity: 2,
        amount: 0,
        note: 'gift',
      },
      'v1',
    );
  });

  it('blocks quantity 0 and decimal quantity', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 0,
      amount: 100000,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).not.toHaveBeenCalled();
    let qtyErr = component['getFieldError']('quantity');
    expect(qtyErr).toBe('Quantity must be a whole number of at least 1.');

    component['form'].patchValue({
      quantity: 1.5,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).not.toHaveBeenCalled();
    qtyErr = component['getFieldError']('quantity');
    expect(qtyErr).toBe('Quantity must be a whole number of at least 1.');
  });

  it('blocks 3 decimal places in amount', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 2,
      amount: 123.456,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).not.toHaveBeenCalled();
    const amountErr = component['getFieldError']('amount');
    expect(amountErr).toBe('Total amount must be 0 or more with at most 2 decimal places.');
  });

  it('blocks a future purchase time', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    const futureDate = new Date(Date.now() + 86400000);
    component['form'].patchValue({
      purchasedAt: futureDate,
      quantity: 2,
      amount: 500000,
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).not.toHaveBeenCalled();
    const dateErr = component['getFieldError']('purchasedAt');
    expect(dateErr).toBe('Purchase time cannot be in the future.');
  });

  it('sends values and the item rowVersion', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 5,
      amount: 1250000,
      note: ' bought from dealer ',
    });

    fakeService.recordToolPurchase.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).toHaveBeenCalledWith(
      'tool-1',
      {
        purchasedAt: expect.any(Date),
        quantity: 5,
        amount: 1250000,
        note: ' bought from dealer ',
      },
      'v1',
    );
  });

  it('uses the latest item rowVersion after the input changes', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 5,
      amount: 1250000,
    });

    fixture.componentRef.setInput('item', {
      ...sampleTool,
      rowVersion: 'v2',
    });
    await fixture.whenStable();

    fakeService.recordToolPurchase.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolPurchase).toHaveBeenCalledWith('tool-1', expect.anything(), 'v2');
  });

  it('shows Amount.OutOfRange under the amount field', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 2,
      amount: 500000,
    });

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.Amount.OutOfRange',
      fieldErrors: {
        amount: ['Total amount must be 0 or more with at most 2 decimal places.'],
      },
      formErrors: [],
    };
    fakeService.recordToolPurchase.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['getFieldError']('amount')).toBe(
      'Total amount must be 0 or more with at most 2 decimal places.',
    );
  });

  it('toasts ToolPurchaseValueOutOfRange without an inline alert', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 2,
      amount: 500000,
    });

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.ToolPurchaseValueOutOfRange',
      fieldErrors: {},
      formErrors: ['The purchase value is out of range. Check the quantity and total amount.'],
    };
    fakeService.recordToolPurchase.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: TestBed.inject(TranslateService).instant(
          'The purchase value is out of range. Check the quantity and total amount.',
        ),
      }),
    );
    expect(component['bannerSeverity']()).toBe('error');
  });

  it('keeps the draft and emits conflictDetected on conflict', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    const expectedDate = new Date();
    component['form'].patchValue({
      purchasedAt: expectedDate,
      quantity: 4,
      amount: 2000000,
      note: 'keep this draft',
    });

    const conflictError: ParsedStockMovementError = {
      kind: 'conflict',
      status: 409,
      errorCode: 'Common.ConcurrencyConflict',
      fieldErrors: {},
      formErrors: ['The item was just changed. Check the latest figures, then save again.'],
    };
    fakeService.recordToolPurchase.mockResolvedValue({ ok: false, error: conflictError });

    const conflictSpy = vi.fn();
    component.conflictDetected.subscribe(conflictSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(conflictSpy).toHaveBeenCalledWith(conflictError);
    expect(component['bannerSeverity']()).toBe('warn');
    expect(component['form'].getRawValue()).toEqual({
      purchasedAt: expectedDate,
      quantity: 4,
      amount: 2000000,
      note: 'keep this draft',
    });
  });

  it('locks save and emits retiredDetected when the item was retired', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 4,
      amount: 2000000,
    });

    const retiredError: ParsedStockMovementError = {
      kind: 'retired',
      status: 409,
      errorCode: 'InventoryItem.ItemRetired',
      fieldErrors: {},
      formErrors: ['This item was retired. Recording is no longer available.'],
    };
    fakeService.recordToolPurchase.mockResolvedValue({ ok: false, error: retiredError });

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
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 4,
      amount: 2000000,
    });

    const notFoundError: ParsedStockMovementError = {
      kind: 'notFound',
      status: 404,
      fieldErrors: {},
      formErrors: [],
    };
    fakeService.recordToolPurchase.mockResolvedValue({ ok: false, error: notFoundError });

    const goneSpy = vi.fn();
    component.itemGone.subscribe(goneSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(goneSpy).toHaveBeenCalledTimes(1);
    expect(component.visible()).toBe(false);
  });

  it('shows one translated toast for a network error without diagnostic details', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 4,
      amount: 2000000,
    });

    const netError: ParsedStockMovementError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-67890',
      fieldErrors: {},
      formErrors: ["Couldn't record. Your draft is kept. Try again."],
    };
    fakeService.recordToolPurchase.mockResolvedValue({ ok: false, error: netError });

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
    expect(document.body.innerHTML).not.toContain('trace-67890');
    expect(component['bannerSeverity']()).toBe('error');
  });

  it('clears a previous trace id when saving again', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 4,
      amount: 2000000,
    });
    fakeService.recordToolPurchase.mockResolvedValueOnce({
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

    fakeService.recordToolPurchase.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        status: 400,
        errorCode: 'InventoryItem.ToolPurchaseValueOutOfRange',
        fieldErrors: {},
        formErrors: ['The purchase value is out of range. Check the quantity and total amount.'],
      },
    });
    triggerSubmit();
    await fixture.whenStable();

    expect(component['traceId']()).toBeNull();
    expect(document.body.textContent).not.toContain('trace-old');
  });

  it('does not point the note field at a missing helper element', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    const note: HTMLTextAreaElement | null = document.querySelector('textarea#note');
    expect(note).not.toBeNull();
    const describedBy = note?.getAttribute('aria-describedby');
    if (describedBy) {
      expect(document.getElementById(describedBy)).not.toBeNull();
    }
  });

  it('updates the unit price estimate from the inputs', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      quantity: 2,
      amount: 2400000,
    });
    await fixture.whenStable();

    expect(component['unitPrice']()).toBe(1200000);
    let text = document.body.textContent ?? '';
    expect(text).toContain('1.200.000');

    component['form'].patchValue({
      quantity: 2,
      amount: 0,
    });
    await fixture.whenStable();

    expect(component['unitPrice']()).toBe(0);
    text = document.body.textContent ?? '';
    expect(text).toContain('0');
  });

  it('switches the amount helper when the quantity becomes valid', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    let helpEl = document.getElementById('amount-help');
    expect(helpEl).not.toBeNull();
    expect(helpEl?.textContent?.trim()).toBe(
      viCatalog['Total for the whole purchase, not the unit price. Received as a gift: enter 0.'],
    );

    component['form'].patchValue({ quantity: 2 });
    await fixture.whenStable();

    helpEl = document.getElementById('amount-help');
    expect(helpEl?.textContent?.trim()).toBe(
      viCatalog[
        'Total for all {{quantity}} {{unit}}, not the unit price. Received as a gift: enter 0.'
      ]
        .replace('{{quantity}}', '2')
        .replace('{{unit}}', 'cái'),
    );
  });

  it('shows a success toast, closes and emits recorded on success', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 2,
      amount: 2400000,
    });

    fakeService.recordToolPurchase.mockResolvedValue({ ok: true, value: undefined });

    const recordedSpy = vi.fn();
    component.recorded.subscribe(recordedSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: viCatalog['Purchase recorded'],
      detail: expect.stringContaining(sampleTool.itemName),
    });
    expect(component.visible()).toBe(false);
    expect(recordedSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores a late result after the dialog was reopened', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      purchasedAt: new Date(),
      quantity: 2,
      amount: 2400000,
    });

    let resolvePromise: ((val: StockMovementResult<void>) => void) | undefined;
    const pendingPromise = new Promise<StockMovementResult<void>>((res) => {
      resolvePromise = res;
    });
    fakeService.recordToolPurchase.mockReturnValue(pendingPromise);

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
    fixture.componentRef.setInput('item', sampleTool);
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
      purchasedAt: null,
      quantity: null,
      amount: null,
      note: '',
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(hiddenAtFocus).toBe(false);
  });

  it('every new translation key exists in vi.json', () => {
    const keysToCheck = [
      'Buy more: {{name}}',
      'Stock unit',
      'Receipt source',
      'Private purchase',
      'Purchase time',
      'Must not be later than now.',
      'Quantity',
      'Whole number, at least 1 {{unit}}',
      'Total amount',
      'Total for all {{quantity}} {{unit}}, not the unit price. Received as a gift: enter 0.',
      'Total for the whole purchase, not the unit price. Received as a gift: enter 0.',
      'Note',
      'e.g. bought at the local dealer',
      'Estimate (preview only)',
      'Unit price',
      '≈ {{amount}} đ / {{unit}}',
      'The new average cost is calculated by the system after saving.',
      'Enter a valid quantity and total amount to see the estimate.',
      'Save purchase',
      'Purchase recorded',
      '"{{name}}": +{{quantity}} {{unit}}.',
      "Couldn't record. Your draft is kept. Try again.",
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
