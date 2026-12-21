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
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOOL_POOL_LABELS } from '@core/inventory/constants/stock-movement.constants';
import {
  ParsedStockMovementError,
  StockMovementResult,
} from '@core/inventory/models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryToolStatusDialog } from './inventory-tool-status-dialog';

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
  id: 'item-2',
  orchardId: 'orchard-001',
  itemType: 'ReusableTool',
  itemName: 'Kéo tỉa cành',
  stockUnitId: 'unit-cai',
  stockUnitName: 'cái',
  inputProductId: 'prod-002',
  inputProductName: 'Kéo tỉa cành Felco',
  purchasePackage: null,
  purchasePackageUnitId: null,
  purchasePackageUnitName: null,
  conversionFactorLocked: false,
  conversionFactor: 1,
  onHandQuantity: 5,
  reservedQuantity: 1,
  availableQuantity: 3,
  damagedQuantity: 1,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: 350000,
  status: 'Active',
  rowVersion: 'AAAAAAAAB9E=',
} satisfies InventoryItemDto;

describe('InventoryToolStatusDialog', () => {
  let fixture: ComponentFixture<InventoryToolStatusDialog>;
  let component: InventoryToolStatusDialog;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    recordToolStatusChange: ReturnType<typeof vi.fn>;
  };

  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  /**
   * Helper to trigger dialog form submission via the save button or form ngSubmit.
   */
  function triggerSubmit(): void {
    const saveBtn =
      fixture.debugElement.query(By.css('p-button[icon="pi pi-check"] button'))?.nativeElement ??
      document.querySelector('p-button[icon="pi pi-check"] button');
    if (saveBtn instanceof HTMLButtonElement) {
      saveBtn.click();
    } else {
      const form = fixture.debugElement.query(By.css('form'));
      form.triggerEventHandler('ngSubmit', null);
    }
  }

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      recordToolStatusChange: vi.fn(),
    };

    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryToolStatusDialog],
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

    fixture = TestBed.createComponent(InventoryToolStatusDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    vi.restoreAllMocks();
  });

  it('opens with an empty form, a disabled target and the five pools', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['onShow']();
    await fixture.whenStable();

    const raw = component['form'].getRawValue();
    expect(raw.fromStatus).toBeNull();
    expect(raw.toStatus).toBeNull();
    expect(raw.quantity).toBeNull();
    expect(raw.note).toBe('');

    expect(component['form'].controls.toStatus.disabled).toBe(true);

    expect(component['serverErrors']()).toEqual({});
    expect(component['formErrors']()).toEqual([]);
    expect(component['traceId']()).toBeNull();
    expect(component['retiredLocked']()).toBe(false);
    expect(component['bannerSeverity']()).toBe('error');

    const text = document.body.textContent ?? '';
    expect(text).toContain('3 cái');
    expect(text).toContain('1 cái');
    expect(text).toContain('0 cái');
    expect(text).toContain('Do công việc chăm sóc quản lý, không đổi tay ở đây.');
  });

  it('opens destination and quantity together for the chosen source and clears them when it is removed', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();
    component['onShow']();
    const { fromStatus, toStatus, quantity, note } = component['form'].controls;
    const target = document.querySelector('#tool-status-target-fields');
    const amount = document.querySelector('#tool-status-quantity-fields');
    expect(target?.hasAttribute('inert')).toBe(true);
    expect(amount?.hasAttribute('inert')).toBe(true);
    expect(quantity.disabled).toBe(true);
    note.setValue('Independent note');
    fromStatus.setValue('Available');
    await fixture.whenStable();
    expect(target?.hasAttribute('inert')).toBe(false);
    expect(amount?.hasAttribute('inert')).toBe(false);
    toStatus.setValue('Damaged');
    quantity.setValue(3);
    quantity.markAsTouched();
    fromStatus.setValue('Damaged');
    await fixture.whenStable();
    expect(toStatus.value).toBeNull();
    expect(quantity.errors).toEqual({ exceedsSource: true });
    expect(component['getFieldError']('quantity')).toBeNull();
    fromStatus.setValue(null);
    await fixture.whenStable();
    expect(target?.hasAttribute('inert')).toBe(true);
    expect(amount?.hasAttribute('inert')).toBe(true);
    expect(quantity.value).toBeNull();
    expect(note.value).toBe('Independent note');
  });

  it('disables source statuses with no whole tool', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    const options = component['sourceOptions']();
    expect(options.find((o) => o.value === 'Lost')?.disabled).toBe(true);
    expect(options.find((o) => o.value === 'Lost')?.label).toContain('(0)');
    expect(options.find((o) => o.value === 'Available')?.disabled).toBe(false);
    expect(options.find((o) => o.value === 'Available')?.label).toContain('(3)');

    fixture.componentRef.setInput('item', {
      ...sampleTool,
      damagedQuantity: 0.5,
    });
    await fixture.whenStable();

    const updatedOptions = component['sourceOptions']();
    expect(updatedOptions.find((o) => o.value === 'Damaged')?.disabled).toBe(true);
  });

  it('lists only allowed targets for each source', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    await fixture.whenStable();
    expect(component['targetOptions']().map((o) => o.value)).toEqual([
      'Damaged',
      'Lost',
      'Retired',
    ]);

    component['form'].controls.fromStatus.setValue('Damaged');
    await fixture.whenStable();
    expect(component['targetOptions']().map((o) => o.value)).toEqual(['Available', 'Retired']);

    component['form'].controls.fromStatus.setValue('Lost');
    await fixture.whenStable();
    expect(component['targetOptions']().map((o) => o.value)).toEqual(['Available', 'Retired']);
  });

  it('clears an invalid target when the source changes', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Lost');
    await fixture.whenStable();
    expect(component['form'].controls.toStatus.value).toBe('Lost');

    component['form'].controls.fromStatus.setValue('Damaged');
    await fixture.whenStable();
    expect(component['form'].controls.toStatus.value).toBeNull();

    component['form'].controls.toStatus.setValue('Retired');
    await fixture.whenStable();
    expect(component['form'].controls.toStatus.value).toBe('Retired');

    component['form'].controls.fromStatus.setValue('Lost');
    await fixture.whenStable();
    expect(component['form'].controls.toStatus.value).toBe('Retired');
  });

  it('blocks quantity above the source pool and accepts the full pool', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(4);
    await fixture.whenStable();

    expect(component['form'].controls.quantity.errors).toEqual({ exceedsSource: true });

    triggerSubmit();
    await fixture.whenStable();
    expect(fakeService.recordToolStatusChange).not.toHaveBeenCalled();
    expect(component['getFieldError']('quantity')).toBe(
      'The quantity exceeds the tools in the selected status.',
    );

    component['form'].controls.quantity.setValue(3);
    await fixture.whenStable();
    expect(component['form'].controls.quantity.errors).toBeNull();

    fakeService.recordToolStatusChange.mockResolvedValue({ ok: true, value: undefined });
    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolStatusChange).toHaveBeenCalledWith(
      sampleTool.id,
      {
        fromStatus: 'Available',
        toStatus: 'Damaged',
        quantity: 3,
        note: '',
      },
      sampleTool.rowVersion,
    );
  });

  it('blocks decimal and zero quantity', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');

    component['form'].controls.quantity.setValue(0);
    await fixture.whenStable();
    expect(component['form'].controls.quantity.errors).toEqual({ invalidQuantity: true });

    component['form'].controls.quantity.setValue(1.5);
    await fixture.whenStable();
    expect(component['form'].controls.quantity.errors).toEqual({ invalidQuantity: true });
  });

  it('sends the mapped values and item rowVersion', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);
    component['form'].controls.note.setValue('  vỡ  ');
    await fixture.whenStable();

    fakeService.recordToolStatusChange.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(fakeService.recordToolStatusChange).toHaveBeenCalledWith(
      sampleTool.id,
      {
        fromStatus: 'Available',
        toStatus: 'Damaged',
        quantity: 2,
        note: '  vỡ  ',
      },
      sampleTool.rowVersion,
    );
  });

  it('shows the preview for both pools', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);
    await fixture.whenStable();

    const preview = component['preview']();
    expect(preview).not.toBeNull();
    expect(preview?.from).toEqual({ pool: 'Available', before: 3, after: 1 });
    expect(preview?.to).toEqual({ pool: 'Damaged', before: 1, after: 3 });

    const text = document.body.textContent ?? '';
    expect(text).toContain('3 → 1 cái');
    expect(text).toContain('1 → 3 cái');
  });

  it('asks for confirmation before disposing and sends only after accept', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      fromStatus: 'Damaged',
      toStatus: 'Retired',
      quantity: 1,
    });
    await fixture.whenStable();

    expect(component['isDisposal']()).toBe(true);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Thanh lý 1 cái');
    expect(text).toContain(
      'Thanh lý không hoàn tác được. Công cụ đã thanh lý không còn được tính là khả dụng.',
    );

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const captured: { confirmation: Confirmation | null } = { confirmation: null };
    vi.spyOn(confirmationService, 'confirm').mockImplementation((c: Confirmation) => {
      captured.confirmation = c;
      return confirmationService;
    });

    fakeService.recordToolStatusChange.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(confirmationService.confirm).toHaveBeenCalled();
    expect(captured.confirmation?.key).toBe('toolStatusDispose');
    expect(captured.confirmation?.acceptButtonProps).toEqual({ severity: 'danger' });
    expect(fakeService.recordToolStatusChange).not.toHaveBeenCalled();

    captured.confirmation?.accept?.();
    await fixture.whenStable();

    expect(fakeService.recordToolStatusChange).toHaveBeenCalledWith(
      sampleTool.id,
      {
        fromStatus: 'Damaged',
        toStatus: 'Retired',
        quantity: 1,
        note: '',
      },
      sampleTool.rowVersion,
    );
  });

  it('does not ask for confirmation for other targets', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].patchValue({
      fromStatus: 'Available',
      toStatus: 'Damaged',
      quantity: 1,
    });
    await fixture.whenStable();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirmSpy = vi.spyOn(confirmationService, 'confirm');

    fakeService.recordToolStatusChange.mockResolvedValue({ ok: true, value: undefined });

    triggerSubmit();
    await fixture.whenStable();

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(fakeService.recordToolStatusChange).toHaveBeenCalledWith(
      sampleTool.id,
      {
        fromStatus: 'Available',
        toStatus: 'Damaged',
        quantity: 1,
        note: '',
      },
      sampleTool.rowVersion,
    );
  });

  it('revalidates the quantity after the item reloads', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(3);
    await fixture.whenStable();

    expect(component['form'].controls.quantity.errors).toBeNull();

    fixture.componentRef.setInput('item', {
      ...sampleTool,
      availableQuantity: 2,
    });
    await fixture.whenStable();

    expect(component['form'].controls.quantity.errors).toEqual({ exceedsSource: true });
  });

  it('shows InsufficientSourcePool under the quantity field', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.InsufficientSourcePool',
      fieldErrors: {
        quantity: ['The quantity exceeds the tools in the selected status.'],
      },
      formErrors: ['Please check the highlighted fields.'],
    };
    fakeService.recordToolStatusChange.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['getFieldError']('quantity')).toBe(
      'The quantity exceeds the tools in the selected status.',
    );
  });

  it('toasts InvalidTransition and retains the draft', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    const error: ParsedStockMovementError = {
      kind: 'validation',
      status: 400,
      errorCode: 'InventoryItem.InvalidTransition',
      fieldErrors: {},
      formErrors: ['This status change is not allowed. Choose another pair.'],
    };
    fakeService.recordToolStatusChange.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledTimes(1);
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: viCatalog['This status change is not allowed. Choose another pair.'],
      }),
    );
    expect(component['form'].controls.quantity.value).toBe(2);
  });

  it('keeps the draft and emits conflictDetected on conflict', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    const error: ParsedStockMovementError = {
      kind: 'conflict',
      status: 409,
      errorCode: 'Common.ConcurrencyConflict',
      fieldErrors: {},
      formErrors: ['The item was just changed. Check the latest figures, then save again.'],
    };
    fakeService.recordToolStatusChange.mockResolvedValue({ ok: false, error });

    const conflictSpy = vi.fn();
    component.conflictDetected.subscribe(conflictSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(conflictSpy).toHaveBeenCalledWith(error);
    expect(component.visible()).toBe(true);
    expect(component['form'].controls.quantity.value).toBe(2);
  });

  it('locks save and emits retiredDetected when the item was retired', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    const error: ParsedStockMovementError = {
      kind: 'retired',
      status: 409,
      errorCode: 'InventoryItem.ItemRetired',
      fieldErrors: {},
      formErrors: ['This item was retired. Recording is no longer available.'],
    };
    fakeService.recordToolStatusChange.mockResolvedValue({ ok: false, error });

    const retiredSpy = vi.fn();
    component.retiredDetected.subscribe(retiredSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(retiredSpy).toHaveBeenCalledWith(error);
    expect(component['retiredLocked']()).toBe(true);
    expect(component['canSave']()).toBe(false);
  });

  it('closes and emits itemGone on notFound', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    const error: ParsedStockMovementError = {
      kind: 'notFound',
      status: 404,
      errorCode: 'InventoryItem.NotFound',
      fieldErrors: {},
      formErrors: [],
    };
    fakeService.recordToolStatusChange.mockResolvedValue({ ok: false, error });

    const goneSpy = vi.fn();
    component.itemGone.subscribe(goneSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(goneSpy).toHaveBeenCalledTimes(1);
    expect(component.visible()).toBe(false);
  });

  it('toasts a network error with its trace once and keeps the tool status draft', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    const error: ParsedStockMovementError = {
      kind: 'network',
      status: 0,
      traceId: 'trace-xyz-987',
      fieldErrors: {},
      formErrors: ["Couldn't record. Your draft is kept. Try again."],
    };
    fakeService.recordToolStatusChange.mockResolvedValue({ ok: false, error });

    triggerSubmit();
    await fixture.whenStable();

    const summary = viCatalog["Couldn't record. Your draft is kept. Try again."];
    expect(component['traceId']()).toBeNull();
    expect(component['formErrors']()).toEqual([]);
    expect(mockMessageService.add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary,
    });
    expect(document.body.textContent).not.toContain(summary);
    expect(document.body.textContent).not.toContain('trace-xyz-987');
    expect(component.visible()).toBe(true);
    expect(component['form'].getRawValue()).toMatchObject({
      fromStatus: 'Available',
      toStatus: 'Damaged',
      quantity: 2,
    });
  });

  it('shows a success toast, closes and emits recorded on success', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    fakeService.recordToolStatusChange.mockResolvedValue({ ok: true, value: undefined });

    const recordedSpy = vi.fn();
    component.recorded.subscribe(recordedSpy);

    triggerSubmit();
    await fixture.whenStable();

    expect(mockMessageService.add).toHaveBeenCalledWith({
      severity: 'success',
      summary: viCatalog['Tool status updated'],
      detail: viCatalog['Tool quantities by status were updated.'],
    });
    expect(component.visible()).toBe(false);
    expect(recordedSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores a late result after the dialog was reopened', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleTool);
    await fixture.whenStable();

    component['form'].controls.fromStatus.setValue('Available');
    component['form'].controls.toStatus.setValue('Damaged');
    component['form'].controls.quantity.setValue(2);

    let resolvePromise: ((val: StockMovementResult<void>) => void) | undefined;
    const pendingPromise = new Promise<StockMovementResult<void>>((res) => {
      resolvePromise = res;
    });
    fakeService.recordToolStatusChange.mockReturnValue(pendingPromise);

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
    const requiredKeys = [
      'Change status: {{name}}',
      'Managed by care tasks; cannot be changed here.',
      'From status',
      'To status',
      'Choose a status',
      'Statuses with no tools are disabled.',
      'Choose the current status first.',
      'Only allowed changes are listed.',
      'Up to {{max}} {{unit}}',
      'e.g. blade broke while pruning',
      'Recorded at the moment you save. No cost or depreciation is recorded.',
      'Choose the statuses and quantity to see the preview.',
      'Disposal cannot be undone. Disposed tools no longer count as available.',
      'Dispose {{count}} {{unit}}',
      'Save status change',
      'Dispose tools?',
      '{{count}} {{unit}} of "{{name}}" will move to Disposed. This cannot be undone.',
      'Dispose',
      'Tool status updated',
      'Tool quantities by status were updated.',
      'Choose the current status.',
      'Choose the new status.',
      'Quantity is required.',
      'Quantity must be a whole number of at least 1.',
      'The quantity exceeds the tools in the selected status.',
      'Note must not exceed 500 characters.',
      'Reserved',
      'Preview',
      'Cancel',
      'Note',
      'Please check the highlighted fields.',
      "Couldn't record. Your draft is kept. Try again.",
      ...Object.values(TOOL_POOL_LABELS),
    ];

    for (const key of requiredKeys) {
      expect(viCatalog[key], `Missing translation key: ${key}`).toBeDefined();
    }
  });
});
