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
import { STOCK_ADJUSTMENT_REASON_LABELS } from '@core/inventory/constants/stock-movement.constants';
import {
  ParsedStockMovementError,
  StockMovementResult,
} from '@core/inventory/models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryAdjustmentDialog } from './inventory-adjustment-dialog';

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
  onHandQuantity: 150,
  reservedQuantity: 40,
  availableQuantity: 110,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: 14200,
  status: 'Active',
  rowVersion: 'AAAAAAAAB9E=',
} satisfies InventoryItemDto;

describe('InventoryAdjustmentDialog', () => {
  let fixture: ComponentFixture<InventoryAdjustmentDialog>;
  let component: InventoryAdjustmentDialog;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    recordStockAdjustment: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  /**
   * Helper to trigger dialog form submission.
   */
  function triggerSubmit(): void {
    const saveBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-check"] button'));
    if (saveBtn) {
      saveBtn.nativeElement.click();
    } else {
      const form = fixture.debugElement.query(By.css('form'));
      form.triggerEventHandler('ngSubmit', null);
    }
  }

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      recordStockAdjustment: vi.fn(),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryAdjustmentDialog],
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

    fixture = TestBed.createComponent(InventoryAdjustmentDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('opens with an empty form and shows on-hand, reserved and available', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['onShow']();
    await fixture.whenStable();

    const raw = component['form'].getRawValue();
    expect(raw.physicalQuantity).toBeNull();
    expect(raw.reason).toBeNull();
    expect(raw.note).toBe('');

    expect(component['serverErrors']()).toEqual({});
    expect(component['formErrors']()).toEqual([]);
    expect(component['traceId']()).toBeNull();
    expect(component['retiredLocked']()).toBe(false);
    expect(component['bannerSeverity']()).toBe('error');

    const text = document.body.textContent ?? '';
    expect(text).toContain('150');
    expect(text).toContain('40');
    expect(text).toContain('110');
    expect(text).toContain('kg');
  });

  it('lists the seven reasons with translated labels in enum order', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    const options = component['reasonOptions']();
    expect(options.map((option) => option.value)).toEqual([
      'CountDifference',
      'Spoilage',
      'Damaged',
      'Lost',
      'UnrecordedPriorUsage',
      'DataEntryCorrection',
      'Other',
    ]);
    expect(options[0].label).toBe('Chênh lệch khi kiểm đếm');
    expect(options[6].label).toBe('Lý do khác (cần ghi chú)');
  });

  it('blocks submit when physical quantity and reason are missing', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].reset({
      physicalQuantity: null,
      reason: null,
      note: '',
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).not.toHaveBeenCalled();
    expect(component['formErrors']()).toEqual(['Please check the highlighted fields.']);

    const pqErr = component['getFieldError']('physicalQuantity');
    const reasonErr = component['getFieldError']('reason');

    expect(pqErr).toBe('Physical quantity is required.');
    expect(reasonErr).toBe('Choose an adjustment reason.');

    if (pqErr && reasonErr) {
      expect(translate.instant(pqErr)).toBe(viCatalog['Physical quantity is required.']);
      expect(translate.instant(reasonErr)).toBe(viCatalog['Choose an adjustment reason.']);
    }
  });

  it('sends physical quantity 0', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 0,
      reason: 'CountDifference',
      note: '',
    });

    fakeService.recordStockAdjustment.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).toHaveBeenCalledWith(
      sampleConsumable.id,
      {
        physicalQuantity: 0,
        reason: 'CountDifference',
        note: '',
      },
      sampleConsumable.rowVersion,
    );
  });

  it('blocks 5 decimal places in physical quantity', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 10.12345,
      reason: 'CountDifference',
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).not.toHaveBeenCalled();
    expect(component['getFieldError']('physicalQuantity')).toBe(
      'Physical quantity must be 0 or more with at most 4 decimal places.',
    );
  });

  it('requires a note only for Other', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 100,
      reason: 'Other',
      note: '   ',
    });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).not.toHaveBeenCalled();
    expect(component['getFieldError']('note')).toBe('Enter a note when the reason is Other.');
    expect(component['noteRequired']()).toBe(true);

    component['form'].patchValue({
      reason: 'Spoilage',
    });
    await fixture.whenStable();

    expect(component['noteRequired']()).toBe(false);
    expect(component['getFieldError']('note')).toBeNull();

    fakeService.recordStockAdjustment.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).toHaveBeenCalled();
  });

  it('locks save and shows the hint when the count equals on-hand', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 150,
      reason: 'CountDifference',
    });
    await fixture.whenStable();

    expect(component['canSave']()).toBe(false);
    expect(document.body.textContent).toContain(
      viCatalog['Equals the current stock — nothing to adjust.'],
    );

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).not.toHaveBeenCalled();
  });

  it('warns but still allows saving when available would be negative', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 30,
      reason: 'CountDifference',
    });
    await fixture.whenStable();

    expect(component['canSave']()).toBe(true);
    expect(component['preview']()?.negativeAvailable).toBe(true);
    const warning = document.body.querySelector('p-message[severity="warn"]');
    expect(warning?.textContent).toContain('-10');
    expect(warning?.textContent).toContain('vì một phần đang giữ chỗ cho công việc');

    component['form'].patchValue({ physicalQuantity: 40 });
    await fixture.whenStable();
    expect(document.body.querySelector('p-message[severity="warn"]')).toBeNull();

    component['form'].patchValue({ physicalQuantity: 30 });
    await fixture.whenStable();

    fakeService.recordStockAdjustment.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).toHaveBeenCalledWith(
      sampleConsumable.id,
      {
        physicalQuantity: 30,
        reason: 'CountDifference',
        note: '',
      },
      sampleConsumable.rowVersion,
    );
  });

  it('shows the signed difference and valuation note', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 180,
      reason: 'CountDifference',
    });
    await fixture.whenStable();

    expect(component['deltaLabel']()).toBe('+30 kg');
    expect(component['showValuationNote']()).toBe(true);
    expect(document.body.textContent).toContain('+30 kg');
    expect(document.body.textContent).toContain(
      viCatalog[
        'The increase is valued at the current average cost; the average cost does not change.'
      ],
    );

    component['form'].patchValue({
      physicalQuantity: 120,
      reason: 'CountDifference',
    });
    await fixture.whenStable();

    expect(component['deltaLabel']()).toBe('−30 kg');
    expect(component['showValuationNote']()).toBe(false);

    component['form'].patchValue({ physicalQuantity: 150 });
    await fixture.whenStable();
    expect(component['deltaLabel']()).toBe('0 kg');
    expect(component['showValuationNote']()).toBe(false);

    component['form'].patchValue({ physicalQuantity: 120 });
    await fixture.whenStable();
    expect(document.body.textContent).not.toContain(
      viCatalog[
        'The increase is valued at the current average cost; the average cost does not change.'
      ],
    );

    const itemWithoutWac: InventoryItemDto = {
      ...sampleConsumable,
      weightedAverageCost: null,
    };
    fixture.componentRef.setInput('item', itemWithoutWac);
    component['form'].patchValue({
      physicalQuantity: 180,
      reason: 'CountDifference',
    });
    await fixture.whenStable();

    expect(component['showValuationNote']()).toBe(false);
    expect(document.body.textContent).not.toContain(
      viCatalog[
        'The increase is valued at the current average cost; the average cost does not change.'
      ],
    );
  });

  it('uses the latest item rowVersion and recomputes the preview after reload', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 100,
      reason: 'CountDifference',
    });
    await fixture.whenStable();
    expect(component['deltaLabel']()).toBe('−50 kg');

    const updatedItem: InventoryItemDto = {
      ...sampleConsumable,
      onHandQuantity: 120,
      rowVersion: 'AAAAAAAAB9F=',
    };
    fixture.componentRef.setInput('item', updatedItem);
    await fixture.whenStable();

    expect(component['deltaLabel']()).toBe('−20 kg');

    fakeService.recordStockAdjustment.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordStockAdjustment).toHaveBeenCalledWith(
      sampleConsumable.id,
      {
        physicalQuantity: 100,
        reason: 'CountDifference',
        note: '',
      },
      'AAAAAAAAB9F=',
    );
  });

  it('shows AdjustmentNoChange under the physical quantity field', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 100,
      reason: 'CountDifference',
    });

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.AdjustmentNoChange',
      fieldErrors: {
        physicalQuantity: [
          'The physical quantity equals the current stock. There is nothing to adjust.',
        ],
      },
      formErrors: ['Please check the highlighted fields.'],
    };
    fakeService.recordStockAdjustment.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['getFieldError']('physicalQuantity')).toBe(
      'The physical quantity equals the current stock. There is nothing to adjust.',
    );
  });

  it('shows Note.RequiredForOtherReason under the note field', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 100,
      reason: 'Other',
      note: 'some note',
    });

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.Note.RequiredForOtherReason',
      fieldErrors: {
        note: ['Enter a note when the reason is Other.'],
      },
      formErrors: ['Please check the highlighted fields.'],
    };
    fakeService.recordStockAdjustment.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['getFieldError']('note')).toBe('Enter a note when the reason is Other.');
  });

  it('toasts AdjustmentValueOutOfRange once and keeps the adjustment draft', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 100,
      reason: 'CountDifference',
    });

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.AdjustmentValueOutOfRange',
      fieldErrors: {},
      formErrors: [
        'The adjustment is outside the range the system can store. Check the physical quantity.',
      ],
    };
    fakeService.recordStockAdjustment.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    const summary =
      viCatalog[
        'The adjustment is outside the range the system can store. Check the physical quantity.'
      ];
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary,
      detail: undefined,
    });
    expect(component['formErrors']()).toEqual([]);
    expect(document.body.textContent).not.toContain(summary);
    expect(component.visible()).toBe(true);
    expect(component['form'].getRawValue()).toMatchObject({
      physicalQuantity: 100,
      reason: 'CountDifference',
    });
  });

  it('keeps the draft and emits conflictDetected on conflict', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 120,
      reason: 'Lost',
      note: 'keep this draft',
    });

    const conflictError: ParsedStockMovementError = {
      kind: 'conflict',
      status: 409,
      errorCode: 'Common.ConcurrencyConflict',
      fieldErrors: {},
      formErrors: ['The item was just changed. Check the latest figures, then save again.'],
    };
    fakeService.recordStockAdjustment.mockResolvedValue({ ok: false, error: conflictError });

    const conflictSpy = vi.fn();
    component.conflictDetected.subscribe(conflictSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(conflictSpy).toHaveBeenCalledWith(conflictError);
    expect(component['bannerSeverity']()).toBe('warn');
    expect(component['form'].getRawValue()).toEqual({
      physicalQuantity: 120,
      reason: 'Lost',
      note: 'keep this draft',
    });
  });

  it('locks save and emits retiredDetected when the item was retired', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 120,
      reason: 'Lost',
    });

    const retiredError: ParsedStockMovementError = {
      kind: 'retired',
      status: 409,
      errorCode: 'InventoryItem.ItemRetired',
      fieldErrors: {},
      formErrors: ['This item was retired. Recording is no longer available.'],
    };
    fakeService.recordStockAdjustment.mockResolvedValue({ ok: false, error: retiredError });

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
      physicalQuantity: 120,
      reason: 'Lost',
    });

    const notFoundError: ParsedStockMovementError = {
      kind: 'notFound',
      status: 404,
      fieldErrors: {},
      formErrors: [],
    };
    fakeService.recordStockAdjustment.mockResolvedValue({ ok: false, error: notFoundError });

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
      physicalQuantity: 120,
      reason: 'Lost',
    });

    const netError: ParsedStockMovementError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-12345',
      fieldErrors: {},
      formErrors: ["Couldn't record. Your draft is kept. Try again."],
    };
    fakeService.recordStockAdjustment.mockResolvedValue({ ok: false, error: netError });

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
      physicalQuantity: 120,
      reason: 'Lost',
    });
    fakeService.recordStockAdjustment.mockResolvedValueOnce({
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

    fakeService.recordStockAdjustment.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        status: 400,
        errorCode: 'InventoryItem.AdjustmentValueOutOfRange',
        fieldErrors: {},
        formErrors: [
          'The adjustment is outside the range the system can store. Check the physical quantity.',
        ],
      },
    });
    triggerSubmit();
    await fixture.whenStable();

    expect(component['traceId']()).toBeNull();
    expect(document.body.textContent).not.toContain('trace-old');
  });

  it('shows a success toast, closes and emits recorded on success', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 120,
      reason: 'Lost',
    });

    fakeService.recordStockAdjustment.mockResolvedValue({ ok: true, value: undefined });

    const recordedSpy = vi.fn();
    component.recorded.subscribe(recordedSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: viCatalog['Stock count recorded'],
      detail: viCatalog['Stock was updated to the counted quantity.'],
    });
    expect(component.visible()).toBe(false);
    expect(recordedSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores a late result after the dialog was reopened', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].patchValue({
      physicalQuantity: 120,
      reason: 'Lost',
    });

    let resolvePromise: ((val: StockMovementResult<void>) => void) | undefined;
    const pendingPromise = new Promise<StockMovementResult<void>>((res) => {
      resolvePromise = res;
    });
    fakeService.recordStockAdjustment.mockReturnValue(pendingPromise);

    const recordedSpy = vi.fn();
    component.recorded.subscribe(recordedSpy);

    triggerSubmit();
    await fixture.whenStable();

    component['onShow']();
    await fixture.whenStable();

    if (resolvePromise) {
      resolvePromise({ ok: true, value: undefined });
    }
    await fixture.whenStable();

    expect(mockMessageService.add).not.toHaveBeenCalled();
    expect(recordedSpy).not.toHaveBeenCalled();
  });

  it('every new translation key exists in vi.json', () => {
    const keysToCheck = [
      'Stock count: {{name}}',
      'Current stock',
      'Physical quantity',
      'Counted quantity; 0 is allowed. Up to 4 decimal places.',
      'Equals the current stock — nothing to adjust.',
      'Adjustment reason',
      'Choose a reason',
      'Count difference',
      'Spoiled or expired',
      'Damaged goods',
      'Lost or missing',
      'Used earlier but not recorded',
      'Data entry correction',
      'Other reason',
      'Required when the reason is Other.',
      'e.g. bags got wet in the store',
      'Preview',
      'Difference',
      'Available after count',
      'Recorded at the moment you save.',
      'The increase is valued at the current average cost; the average cost does not change.',
      'Enter the physical quantity to see the preview.',
      'Available will be {{value}} {{unit}} because some stock is reserved for tasks. You can still save.',
      'Save stock count',
      'Stock count recorded',
      'Stock was updated to the counted quantity.',
      'Physical quantity is required.',
      'Physical quantity must be 0 or more with at most 4 decimal places.',
      'Choose an adjustment reason.',
      'Enter a note when the reason is Other.',
      'Note must not exceed 500 characters.',
      ...Object.values(STOCK_ADJUSTMENT_REASON_LABELS),
    ];
    for (const key of keysToCheck) {
      expect(viCatalog[key], `Missing translation key: ${key}`).toBeDefined();
    }
  });
});
