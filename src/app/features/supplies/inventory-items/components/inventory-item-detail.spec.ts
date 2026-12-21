import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import {
  InventoryItemResult,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';
import { ParsedStockMovementError } from '@core/inventory/models/stock-movement.model';
import { InventoryAdjustmentDialog } from './inventory-adjustment-dialog';
import { InventoryMovementHistoryDialog } from './inventory-movement-history-dialog';
import { InventoryReceiptDialog } from './inventory-receipt-dialog';
import { InventoryToolPurchaseDialog } from './inventory-tool-purchase-dialog';
import { InventoryToolStatusDialog } from './inventory-tool-status-dialog';
import {
  MovementDateRange,
  MovementField,
  MovementRow,
  ParsedMovementHistoryError,
} from '../models/inventory-movement.model';
import { InventoryMovementService } from '../services/inventory-movement.service';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryItemDetail } from './inventory-item-detail';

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

const sampleConsumable: InventoryItemDto = {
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
  conversionFactorLocked: false,
  conversionFactor: 50,
  onHandQuantity: 1234.5678,
  reservedQuantity: 100,
  availableQuantity: 1134.5678,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: 14200,
  status: 'Active',
  rowVersion: 'ver-001',
};

const sampleTool: InventoryItemDto = {
  id: 'tool-001',
  orchardId: 'orchard-001',
  itemType: 'ReusableTool',
  itemName: 'Kéo cắt cành',
  stockUnitId: 'unit-002',
  stockUnitName: 'Cái',
  inputProductId: null,
  inputProductName: null,
  purchasePackage: null,
  purchasePackageUnitId: null,
  purchasePackageUnitName: null,
  conversionFactorLocked: false,
  conversionFactor: 1,
  onHandQuantity: 25.5,
  reservedQuantity: 5.25,
  availableQuantity: 20.25,
  damagedQuantity: 2,
  lostQuantity: 1,
  retiredQuantity: 3,
  weightedAverageCost: 150000,
  status: 'Active',
  rowVersion: 'ver-tool-001',
};

describe('InventoryItemDetail', () => {
  let fixture: ComponentFixture<InventoryItemDetail>;
  let component: InventoryItemDetail;
  let translate: TranslateService;

  let mockSaving: WritableSignal<boolean>;
  let fakeService: {
    saving: WritableSignal<boolean>;
    getById: ReturnType<typeof vi.fn>;
    setStatus: ReturnType<typeof vi.fn>;
    recordMaterialReceipt: ReturnType<typeof vi.fn>;
    recordToolPurchase: ReturnType<typeof vi.fn>;
    recordStockAdjustment: ReturnType<typeof vi.fn>;
    recordToolStatusChange: ReturnType<typeof vi.fn>;
  };
  let fakeMovementService: {
    rows: WritableSignal<MovementRow[]>;
    totalCount: WritableSignal<number>;
    pageIndex: WritableSignal<number>;
    appliedRange: WritableSignal<MovementDateRange>;
    loading: WritableSignal<boolean>;
    loaded: WritableSignal<boolean>;
    fieldErrors: WritableSignal<Partial<Record<MovementField, string>>>;
    error: WritableSignal<ParsedMovementHistoryError | null>;
    gone: WritableSignal<'item' | 'orchard' | null>;
    filtered: WritableSignal<boolean>;
    load: ReturnType<typeof vi.fn>;
    reset: ReturnType<typeof vi.fn>;
  };
  let mockMessageService: {
    add: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockSaving = signal<boolean>(false);
    fakeService = {
      saving: mockSaving,
      getById: vi.fn(),
      setStatus: vi.fn(),
      recordMaterialReceipt: vi.fn(),
      recordToolPurchase: vi.fn(),
      recordStockAdjustment: vi.fn(),
      recordToolStatusChange: vi.fn(),
    };
    fakeMovementService = {
      rows: signal<MovementRow[]>([]),
      totalCount: signal<number>(0),
      pageIndex: signal<number>(0),
      appliedRange: signal<MovementDateRange>({ fromDate: null, toDate: null }),
      loading: signal<boolean>(false),
      loaded: signal<boolean>(false),
      fieldErrors: signal<Partial<Record<MovementField, string>>>({}),
      error: signal<ParsedMovementHistoryError | null>(null),
      gone: signal<'item' | 'orchard' | null>(null),
      filtered: signal<boolean>(false),
      load: vi.fn().mockResolvedValue(undefined),
      reset: vi.fn(),
    };
    mockMessageService = {
      add: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryItemDetail],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: InventoryItemService, useValue: fakeService },
        { provide: MessageService, useValue: mockMessageService },
      ],
    })
      .overrideComponent(InventoryMovementHistoryDialog, {
        set: {
          providers: [{ provide: InventoryMovementService, useValue: fakeMovementService }],
        },
      })
      .compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(InventoryItemDetail);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  /**
   * Find a native record button by its visible label.
   * @param action - The label key for receiving material or buying more tools.
   * @returns {HTMLButtonElement | undefined} The record button when shown.
   */
  function recordButton(action: 'Receive stock' | 'Buy more'): HTMLButtonElement | undefined {
    const root: HTMLElement = fixture.nativeElement;
    return Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === viCatalog[action],
    );
  }

  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.p-confirmdialog, .p-dialog').forEach((el) => {
      el.remove();
    });
  });

  it('loads the item on show and renders consumable rows with link, unit, package and factor', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledWith('item-001');
    expect(component.item()).toEqual(sampleConsumable);

    const shell = fixture.debugElement.query(By.css('.p-drawer'));
    expect(shell?.nativeElement.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(shell?.nativeElement);

    const headerTitle = fixture.debugElement.query(By.css('h2'));
    expect(headerTitle.nativeElement.textContent.trim()).toBe('Phân NPK 16-16-8');

    const headerTag = fixture.debugElement.query(By.css('p-tag'));
    expect(headerTag.nativeElement.textContent.trim()).toBe(viCatalog['In use']);

    const subtitle = fixture.debugElement.query(By.css('span.text-xs.text-muted-color'));
    expect(subtitle.nativeElement.textContent.trim()).toBe(viCatalog['Consumable item']);

    const dds = fixture.debugElement.queryAll(By.css('dd'));
    expect(dds.length).toBe(5);
    expect(dds[0].nativeElement.textContent.trim()).toBe('NPK 16-16-8 Standard');
    expect(dds[1].nativeElement.textContent.trim()).toBe('Bao');
    expect(dds[2].nativeElement.textContent.trim()).toBe('Bao 50kg');
    expect(dds[3].nativeElement.textContent.trim()).toContain('50');

    const quantityCards = fixture.debugElement.queryAll(By.css('.grid.grid-cols-3 > div'));
    expect(quantityCards.length).toBe(3);

    expect(quantityCards[0].nativeElement.textContent).toContain(viCatalog['On hand']);
    const onHandValue = quantityCards[0]
      .query(By.css('.text-xl'))
      ?.nativeElement.textContent.trim();
    expect(onHandValue).toBe('1.234,5678');
    expect(quantityCards[0].nativeElement.textContent).toContain('Bao');

    expect(quantityCards[1].nativeElement.textContent).toContain(viCatalog['Reserved']);
    const reservedValue = quantityCards[1]
      .query(By.css('.text-xl'))
      ?.nativeElement.textContent.trim();
    expect(reservedValue).toBe('100');
    expect(quantityCards[1].nativeElement.textContent).toContain('Bao');

    expect(quantityCards[2].nativeElement.textContent).toContain(viCatalog['Available']);
    const availableValue = quantityCards[2]
      .query(By.css('.text-xl'))
      ?.nativeElement.textContent.trim();
    expect(availableValue).toBe('1.134,5678');
    expect(quantityCards[2].nativeElement.textContent).toContain('Bao');

    const fullText = fixture.debugElement.nativeElement.textContent;
    expect(fullText).not.toContain(viCatalog['Damaged']);
    expect(fullText).not.toContain(viCatalog['Lost']);
    expect(fullText).not.toContain(viCatalog['Disposed']);
  });

  it('shows tool quantities including damaged, lost and disposed and hides consumable rows for tools', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleTool,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'tool-001');
    component.visible.set(true);
    await fixture.whenStable();

    const subtitle = fixture.debugElement.query(By.css('span.text-xs.text-muted-color'));
    expect(subtitle.nativeElement.textContent.trim()).toBe(viCatalog['Tool']);

    const dds = fixture.debugElement.queryAll(By.css('dd'));
    expect(dds.length).toBe(2);
    expect(dds[0].nativeElement.textContent.trim()).toBe('Cái');

    const quantityCards = fixture.debugElement.queryAll(By.css('.grid.grid-cols-3 > div'));
    expect(quantityCards.length).toBe(6);

    expect(quantityCards[0].nativeElement.textContent).toContain(viCatalog['On hand']);
    const onHandVal = quantityCards[0].query(By.css('.text-xl'))?.nativeElement.textContent.trim();
    expect(onHandVal).toBe('25,5');
    expect(quantityCards[0].nativeElement.textContent).toContain('Cái');

    expect(quantityCards[1].nativeElement.textContent).toContain(viCatalog['Reserved']);
    const reservedVal = quantityCards[1]
      .query(By.css('.text-xl'))
      ?.nativeElement.textContent.trim();
    expect(reservedVal).toBe('5,25');
    expect(quantityCards[1].nativeElement.textContent).toContain('Cái');

    expect(quantityCards[2].nativeElement.textContent).toContain(viCatalog['Available']);
    const availableVal = quantityCards[2]
      .query(By.css('.text-xl'))
      ?.nativeElement.textContent.trim();
    expect(availableVal).toBe('20,25');
    expect(quantityCards[2].nativeElement.textContent).toContain('Cái');

    expect(quantityCards[3].nativeElement.textContent).toContain(viCatalog['Damaged']);
    const damagedVal = quantityCards[3].query(By.css('.text-xl'))?.nativeElement.textContent.trim();
    expect(damagedVal).toBe('2');
    expect(quantityCards[3].nativeElement.textContent).toContain('Cái');

    expect(quantityCards[4].nativeElement.textContent).toContain(viCatalog['Lost']);
    const lostVal = quantityCards[4].query(By.css('.text-xl'))?.nativeElement.textContent.trim();
    expect(lostVal).toBe('1');
    expect(quantityCards[4].nativeElement.textContent).toContain('Cái');

    expect(quantityCards[5].nativeElement.textContent).toContain(viCatalog['Disposed']);
    const disposedVal = quantityCards[5]
      .query(By.css('.text-xl'))
      ?.nativeElement.textContent.trim();
    expect(disposedVal).toBe('3');
    expect(quantityCards[5].nativeElement.textContent).toContain('Cái');

    const fullText = fixture.debugElement.nativeElement.textContent;
    expect(fullText).not.toContain(viCatalog['Linked product']);
    expect(fullText).not.toContain(viCatalog['Purchase package']);
    expect(fullText).not.toContain(viCatalog['Conversion factor']);
  });

  it('shows Not available for a null average cost', async () => {
    const itemWithoutCost: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-no-cost',
      weightedAverageCost: null,
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: itemWithoutCost,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-no-cost');
    component.visible.set(true);
    await fixture.whenStable();

    const lastDd = fixture.debugElement.queryAll(By.css('dd')).pop();
    expect(lastDd?.nativeElement.textContent.trim()).toBe(viCatalog['Not available']);
  });

  it('shows the retired banner and only Reactivate for retired items', async () => {
    const retiredItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-retired',
      status: 'Retired',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: retiredItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-retired');
    component.visible.set(true);
    await fixture.whenStable();

    const banner = fixture.debugElement.query(By.css('p-message[severity="warn"]'));
    expect(banner).toBeTruthy();
    expect(banner.nativeElement.textContent).toContain(viCatalog['This item is retired']);

    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeNull();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-pencil"]'))).toBeNull();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-replay"]'))).toBeTruthy();
  });

  it('retire confirm (clicking the real accept button) calls setStatus false with rowVersion, toasts and emits changed', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);
    fakeService.setStatus.mockResolvedValue({
      ok: true,
      value: undefined,
    } satisfies InventoryItemResult<void>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const retireBtn = fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'));
    expect(retireBtn).toBeTruthy();
    const nativeBtn: HTMLButtonElement | null =
      retireBtn.nativeElement.querySelector('button') ?? retireBtn.nativeElement;
    nativeBtn?.click();
    await fixture.whenStable();

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    const dialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(dialogEl).toBeTruthy();

    const acceptBtn = Array.from(dialogEl?.querySelectorAll('button') ?? []).find((b) => {
      const text = b.textContent?.trim();
      return text === viCatalog['Retire'] || b.classList.contains('p-confirmdialog-accept');
    });
    expect(acceptBtn).toBeTruthy();

    acceptBtn?.click();
    await fixture.whenStable();

    expect(fakeService.setStatus).toHaveBeenCalledWith('item-001', false, 'ver-001');
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Item retired'],
        detail: viCatalog['You can reactivate it at any time.'],
      }),
    );
    expect(changedEmitted).toBe(true);
  });

  it('reactivate confirm calls setStatus true', async () => {
    const retiredItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-retired-002',
      rowVersion: 'ver-ret-2',
      status: 'Retired',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: retiredItem,
    } satisfies InventoryItemResult<InventoryItemDto>);
    fakeService.setStatus.mockResolvedValue({
      ok: true,
      value: undefined,
    } satisfies InventoryItemResult<void>);

    fixture.componentRef.setInput('itemId', 'item-retired-002');
    component.visible.set(true);
    await fixture.whenStable();

    const reactivateBtn = fixture.debugElement.query(By.css('[icon="pi pi-replay"]'));
    expect(reactivateBtn).toBeTruthy();
    const nativeBtn: HTMLButtonElement | null =
      reactivateBtn.nativeElement.querySelector('button') ?? reactivateBtn.nativeElement;
    nativeBtn?.click();
    await fixture.whenStable();

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    const dialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(dialogEl).toBeTruthy();

    const acceptBtn = Array.from(dialogEl?.querySelectorAll('button') ?? []).find((b) => {
      const text = b.textContent?.trim();
      return text === viCatalog['Reactivate'] || b.classList.contains('p-confirmdialog-accept');
    });
    expect(acceptBtn).toBeTruthy();

    acceptBtn?.click();
    await fixture.whenStable();

    expect(fakeService.setStatus).toHaveBeenCalledWith('item-retired-002', true, 'ver-ret-2');
    expect(mockMessageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: viCatalog['Item reactivated'],
        detail: viCatalog['The item definition can be edited again.'],
      }),
    );
    expect(changedEmitted).toBe(true);
  });

  it('renders item names containing markup as plain text in confirmations', async () => {
    const markupName = '<img src=x onerror=alert(1)>Vật tư kiểm tra';
    const markupItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-markup',
      itemName: markupName,
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: markupItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-markup');
    component.visible.set(true);
    await fixture.whenStable();

    const retireBtn = fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'));
    expect(retireBtn).toBeTruthy();
    const nativeBtn: HTMLButtonElement | null =
      retireBtn.nativeElement.querySelector('button') ?? retireBtn.nativeElement;
    nativeBtn?.click();
    await fixture.whenStable();

    const dialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(dialogEl).toBeTruthy();

    const imgEl = dialogEl?.querySelector('img');
    expect(imgEl).toBeNull();

    const messageEl = dialogEl?.querySelector('.p-confirmdialog-message, p-confirmdialog span');
    expect(messageEl?.textContent).toContain(markupName);
  });

  it('keeps the accept button visible across consecutive confirmations', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const confirmDialogDe = fixture.debugElement.query(By.directive(ConfirmDialog));
    expect(confirmDialogDe).toBeTruthy();
    const confirmDialog = confirmDialogDe.injector.get(ConfirmDialog);

    const retireBtn = fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'));
    expect(retireBtn).toBeTruthy();
    const nativeRetireBtn: HTMLButtonElement | null =
      retireBtn.nativeElement.querySelector('button') ?? retireBtn.nativeElement;
    nativeRetireBtn?.click();
    await fixture.whenStable();

    expect(confirmDialog.visible).toBe(true);
    expect(confirmDialog.acceptVisible).toBe(true);
    expect(confirmDialog.rejectVisible).toBe(true);

    const firstDialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(firstDialogEl).toBeTruthy();
    const accept1 = firstDialogEl?.querySelector('.p-confirmdialog-accept-button');
    expect(accept1?.textContent?.trim()).toBe(viCatalog['Retire']);

    const cancel1 = firstDialogEl?.querySelector('.p-confirmdialog-reject-button');
    expect(cancel1?.textContent?.trim()).toBe(viCatalog['Cancel']);
    if (!(cancel1 instanceof HTMLElement)) {
      throw new Error('reject button not rendered');
    }
    cancel1.click();
    await fixture.whenStable();

    const retiredItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-retired-001',
      status: 'Retired',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: retiredItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-retired-001');
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    const reactivateBtn = fixture.debugElement.query(By.css('[icon="pi pi-replay"]'));
    expect(reactivateBtn).toBeTruthy();
    const nativeReactivateBtn: HTMLButtonElement | null =
      reactivateBtn.nativeElement.querySelector('button') ?? reactivateBtn.nativeElement;
    nativeReactivateBtn?.click();
    await fixture.whenStable();

    expect(confirmDialog.visible).toBe(true);
    expect(confirmDialog.acceptVisible).toBe(true);
    expect(confirmDialog.rejectVisible).toBe(true);

    const secondDialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(secondDialogEl).toBeTruthy();
    const accept2 = secondDialogEl?.querySelector('.p-confirmdialog-accept-button');
    expect(accept2?.textContent?.trim()).toBe(viCatalog['Reactivate']);
    const cancel2 = secondDialogEl?.querySelector('.p-confirmdialog-reject-button');
    expect(cancel2?.textContent?.trim()).toBe(viCatalog['Cancel']);
  });

  it('reloads detail and emits conflictDetected on ConcurrencyConflict without toasting', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    const conflictError: ParsedInventoryItemError = {
      kind: 'conflict',
      status: 409,
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    };
    fakeService.setStatus.mockResolvedValue({
      ok: false,
      error: conflictError,
    } satisfies InventoryItemResult<void>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let emittedConflict: ParsedInventoryItemError | null = null;
    component.conflictDetected.subscribe((err) => {
      emittedConflict = err;
    });

    fakeService.getById.mockClear();
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: { ...sampleConsumable, rowVersion: 'ver-refreshed' },
    } satisfies InventoryItemResult<InventoryItemDto>);

    const retireBtn = fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'));
    expect(retireBtn).toBeTruthy();
    const nativeBtn: HTMLButtonElement | null =
      retireBtn.nativeElement.querySelector('button') ?? retireBtn.nativeElement;
    nativeBtn?.click();
    await fixture.whenStable();

    const dialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(dialogEl).toBeTruthy();
    const acceptBtn = Array.from(dialogEl?.querySelectorAll('button') ?? []).find((b) => {
      const text = b.textContent?.trim();
      return text === viCatalog['Retire'] || b.classList.contains('p-confirmdialog-accept');
    });
    expect(acceptBtn).toBeTruthy();

    acceptBtn?.click();
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledWith('item-001');
    expect(emittedConflict).toEqual(conflictError);
    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('closes with itemGone on notFound and orchardNotFound', async () => {
    let goneCount = 0;
    component.itemGone.subscribe(() => {
      goneCount++;
    });

    const notFoundError: ParsedInventoryItemError = {
      kind: 'notFound',
      status: 404,
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    };
    fakeService.getById.mockResolvedValue({
      ok: false,
      error: notFoundError,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-missing');
    component.visible.set(true);
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(goneCount).toBe(1);

    // Now test orchardNotFound on changeStatus
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);
    const orchardNotFoundError: ParsedInventoryItemError = {
      kind: 'orchardNotFound',
      status: 404,
      fieldErrors: {},
      formErrors: [],
      reloadLookups: false,
    };
    fakeService.setStatus.mockResolvedValue({
      ok: false,
      error: orchardNotFoundError,
    } satisfies InventoryItemResult<void>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const retireBtn = fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'));
    expect(retireBtn).toBeTruthy();
    const nativeBtn: HTMLButtonElement | null =
      retireBtn.nativeElement.querySelector('button') ?? retireBtn.nativeElement;
    nativeBtn?.click();
    await fixture.whenStable();

    const dialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(dialogEl).toBeTruthy();
    const acceptBtn = Array.from(dialogEl?.querySelectorAll('button') ?? []).find((b) => {
      const text = b.textContent?.trim();
      return text === viCatalog['Retire'] || b.classList.contains('p-confirmdialog-accept');
    });
    expect(acceptBtn).toBeTruthy();

    acceptBtn?.click();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(goneCount).toBe(2);
  });

  it('hides actions while a different item is loading', async () => {
    fakeService.getById.mockResolvedValueOnce({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-A');
    component.visible.set(true);
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeTruthy();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-pencil"]'))).toBeTruthy();

    let resolveB: ((value: InventoryItemResult<InventoryItemDto>) => void) | undefined;
    fakeService.getById.mockReturnValueOnce(
      new Promise<InventoryItemResult<InventoryItemDto>>((resolve) => {
        resolveB = resolve;
      }),
    );

    fixture.componentRef.setInput('itemId', 'item-B');
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(component.loading()).toBe(true);
    expect(component.item()).toBeNull();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeNull();
    expect(fixture.debugElement.query(By.css('[icon="pi pi-pencil"]'))).toBeNull();

    const itemB: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-B',
      itemName: 'Item B',
    };
    if (resolveB) {
      resolveB({ ok: true, value: itemB });
    }
    await Promise.resolve();
    await fixture.whenStable();

    expect(component.loading()).toBe(false);
    expect(component.item()).toEqual(itemB);
    expect(fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'))).toBeTruthy();
  });

  it('ignores a late status result after the drawer was reopened', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let resolveStatus: ((value: InventoryItemResult<void>) => void) | undefined;
    fakeService.setStatus.mockReturnValue(
      new Promise<InventoryItemResult<void>>((resolve) => {
        resolveStatus = resolve;
      }),
    );

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    const retireBtn = fixture.debugElement.query(By.css('[icon="pi pi-power-off"]'));
    expect(retireBtn).toBeTruthy();
    const nativeRetireBtn: HTMLButtonElement | null =
      retireBtn.nativeElement.querySelector('button') ?? retireBtn.nativeElement;
    nativeRetireBtn?.click();
    await fixture.whenStable();

    const dialogEl = document.querySelector('.p-confirmdialog, .p-dialog');
    expect(dialogEl).toBeTruthy();
    const acceptBtn = Array.from(dialogEl?.querySelectorAll('button') ?? []).find((b) => {
      const text = b.textContent?.trim();
      return text === viCatalog['Retire'] || b.classList.contains('p-confirmdialog-accept');
    });
    expect(acceptBtn).toBeTruthy();
    acceptBtn?.click();
    await fixture.whenStable();

    expect(fakeService.setStatus).toHaveBeenCalledWith('item-001', false, 'ver-001');

    component.visible.set(false);
    await fixture.whenStable();

    const itemB: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-B',
      itemName: 'Item B',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: itemB,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-B');
    component.visible.set(true);
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(component.item()).toEqual(itemB);

    if (resolveStatus) {
      resolveStatus({ ok: true, value: undefined });
    }
    await Promise.resolve();
    await fixture.whenStable();

    expect(component.visible()).toBe(true);
    expect(mockMessageService.add).not.toHaveBeenCalled();
    expect(changedEmitted).toBe(false);
    expect(component.item()).toEqual(itemB);
  });

  it('shows load error and retries when Try again is clicked', async () => {
    fakeService.getById.mockResolvedValue({
      ok: false,
      error: {
        kind: 'network',
        status: 0,
        fieldErrors: {},
        formErrors: [],
        reloadLookups: false,
      } satisfies ParsedInventoryItemError,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-err');
    component.visible.set(true);
    await fixture.whenStable();

    expect(component.loadFailed()).toBe(true);
    const errorContainer = fixture.debugElement.query(By.css('.pi-cloud'))?.parent;
    expect(errorContainer).toBeTruthy();

    const retryButton = errorContainer?.query(By.css('p-button'));
    expect(retryButton).toBeTruthy();

    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    expect(fakeService.getById).toHaveBeenCalledTimes(1);

    const nativeBtn: HTMLButtonElement | null =
      retryButton?.nativeElement.querySelector('button') ?? retryButton?.nativeElement;
    nativeBtn?.click();
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledTimes(2);
    expect(component.loadFailed()).toBe(false);
    expect(component.item()).toEqual(sampleConsumable);
    const title = fixture.debugElement.query(By.css('h2'));
    expect(title.nativeElement.textContent.trim()).toBe('Phân NPK 16-16-8');
  });

  it('emits the requested item and can return focus to Edit in the open detail drawer', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let emittedItem: InventoryItemDto | null = null;
    component.editRequested.subscribe((it) => {
      emittedItem = it;
    });

    const editBtn = fixture.debugElement.query(By.css('[icon="pi pi-pencil"]'));
    expect(editBtn).toBeTruthy();

    const btnEl = editBtn.nativeElement.querySelector('button') ?? editBtn.nativeElement;
    btnEl.click();
    await fixture.whenStable();

    expect(emittedItem).toEqual(sampleConsumable);
    expect(component.visible()).toBe(true);
    expect(component.restoreEditFocus()).toBe(true);
    expect(document.activeElement).toBe(btnEl);

    mockSaving.set(true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const closeButton = root.querySelector('.p-drawer-close-button button');
    expect(closeButton).toBeInstanceOf(HTMLButtonElement);
    expect(component.restoreEditFocus()).toBe(true);
    expect(document.activeElement).toBe(closeButton);
  });

  it('lets Escape from the focused Edit button reach the modal above the drawer', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);
    fixture.componentRef.setInput('itemId', 'item-001');
    fixture.componentRef.setInput('escapeBlocked', true);
    component.visible.set(true);
    await fixture.whenStable();

    expect(component.restoreEditFocus()).toBe(true);
    const opener = document.activeElement;
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('p-button[icon="pi pi-pencil"] button')).toBe(opener);

    const documentKeydown = vi.fn();
    const upperEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    document.addEventListener('keydown', documentKeydown);
    opener?.dispatchEvent(upperEscape);
    document.removeEventListener('keydown', documentKeydown);
    await fixture.whenStable();
    expect(documentKeydown).toHaveBeenCalledExactlyOnceWith(upperEscape);
    expect(upperEscape.defaultPrevented).toBe(false);
    expect(component.visible()).toBe(true);

    fixture.componentRef.setInput('escapeBlocked', false);
    await fixture.whenStable();
    const drawerEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    opener?.dispatchEvent(drawerEscape);
    await fixture.whenStable();
    expect(drawerEscape.defaultPrevented).toBe(true);
    expect(component.visible()).toBe(false);
  });

  it('closes movement history on Escape from its opener and keeps the detail drawer open', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);
    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const opener = root.querySelector<HTMLButtonElement>('p-button[icon="pi pi-history"] button');
    expect(opener).toBeInstanceOf(HTMLButtonElement);
    opener?.click();
    await fixture.whenStable();
    const history = fixture.debugElement
      .query(By.directive(InventoryMovementHistoryDialog))
      .injector.get(InventoryMovementHistoryDialog);
    expect(history.visible()).toBe(true);

    opener?.focus();
    expect(document.activeElement).toBe(opener);
    opener?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();

    expect(history.visible()).toBe(false);
    expect(component.visible()).toBe(true);
  });

  it('shows Receive stock between Retire and Edit for an active consumable', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const footerButtons = fixture.debugElement.queryAll(
      By.css('.flex.items-center.justify-end.w-full.gap-2 p-button'),
    );
    expect(footerButtons.length).toBe(3);
    expect(footerButtons[0].attributes['icon']).toBe('pi pi-power-off');
    expect(recordButton('Receive stock')).toBe(
      footerButtons[1].nativeElement.querySelector('button'),
    );
    expect(recordButton('Receive stock')?.querySelectorAll('.pi')).toHaveLength(1);
    expect(recordButton('Receive stock')?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    expect(footerButtons[2].attributes['icon']).toBe('pi pi-pencil');

    expect(footerButtons[1].nativeElement.textContent.trim()).toBe(viCatalog['Receive stock']);
    expect(viCatalog['Receive stock']).toBe('Nhập kho');
  });

  it('shows Buy more for an active tool and not Receive stock', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleTool,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'tool-001');
    component.visible.set(true);
    await fixture.whenStable();

    const footerButtons = fixture.debugElement.queryAll(
      By.css('.flex.items-center.justify-end.w-full.gap-2 p-button'),
    );
    expect(footerButtons.length).toBe(3);
    expect(footerButtons[0].attributes['icon']).toBe('pi pi-power-off');
    expect(recordButton('Buy more')).toBe(footerButtons[1].nativeElement.querySelector('button'));
    expect(recordButton('Buy more')?.querySelectorAll('.pi')).toHaveLength(1);
    expect(recordButton('Buy more')?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    expect(footerButtons[2].attributes['icon']).toBe('pi pi-pencil');

    expect(footerButtons[1].nativeElement.textContent.trim()).toBe(viCatalog['Buy more']);
    expect(viCatalog['Buy more']).toBe('Mua thêm');
    expect(recordButton('Receive stock')).toBeUndefined();
  });

  it('shows no record button for a retired item', async () => {
    const retiredItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-retired',
      status: 'Retired',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: retiredItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-retired');
    component.visible.set(true);
    await fixture.whenStable();

    expect(recordButton('Receive stock')).toBeUndefined();
    expect(recordButton('Buy more')).toBeUndefined();
  });

  it('does not open a record dialog for a retired item even if requested directly', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: { ...sampleConsumable, status: 'Retired' },
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    component['openRecord']();
    await fixture.whenStable();

    expect(component['receiptVisible']()).toBe(false);
    expect(component['purchaseVisible']()).toBe(false);
  });

  it('disables the record button while saving', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    expect(recordButton('Receive stock')?.disabled).toBe(false);

    mockSaving.set(true);
    await fixture.whenStable();

    expect(recordButton('Receive stock')?.disabled).toBe(true);
  });

  it('opens the receipt dialog for a consumable and the purchase dialog for a tool', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    const toolDialogDe = fixture.debugElement.query(By.directive(InventoryToolPurchaseDialog));

    expect(receiptDialogDe.componentInstance.visible()).toBe(false);
    expect(toolDialogDe.componentInstance.visible()).toBe(false);

    const receive = recordButton('Receive stock');
    if (!receive) throw new Error('Receive stock button missing');
    receive.click();
    await fixture.whenStable();

    expect(receiptDialogDe.componentInstance.visible()).toBe(true);
    expect(toolDialogDe.componentInstance.visible()).toBe(false);

    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleTool,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'tool-001');
    component.visible.set(true);
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(receiptDialogDe.componentInstance.visible()).toBe(false);
    expect(toolDialogDe.componentInstance.visible()).toBe(false);

    const buyMore = recordButton('Buy more');
    if (!buyMore) throw new Error('Buy more button missing');
    buyMore.click();
    await fixture.whenStable();

    expect(receiptDialogDe.componentInstance.visible()).toBe(false);
    expect(toolDialogDe.componentInstance.visible()).toBe(true);
  });

  it('passes the current item to the dialogs', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    const toolDialogDe = fixture.debugElement.query(By.directive(InventoryToolPurchaseDialog));

    expect(receiptDialogDe.componentInstance.item()).toEqual(sampleConsumable);
    expect(toolDialogDe.componentInstance.item()).toEqual(sampleConsumable);
  });

  it('reloads detail and emits changed after recorded', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    expect(fakeService.getById).toHaveBeenCalledTimes(1);

    const updatedItem: InventoryItemDto = {
      ...sampleConsumable,
      onHandQuantity: 1500,
      rowVersion: 'ver-002',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: updatedItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    receiptDialogDe.componentInstance.recorded.emit();
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledTimes(2);
    expect(component.item()).toEqual(updatedItem);
    expect(changedEmitted).toBe(true);
  });

  it('reloads detail without emitting conflictDetected when a record conflicts', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let conflictEmitted = false;
    component.conflictDetected.subscribe(() => {
      conflictEmitted = true;
    });

    const receive = recordButton('Receive stock');
    if (!receive) throw new Error('Receive stock button missing');
    receive.click();
    await fixture.whenStable();

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    expect(receiptDialogDe.componentInstance.visible()).toBe(true);
    expect(fakeService.getById).toHaveBeenCalledTimes(1);

    const conflictError: ParsedStockMovementError = {
      kind: 'conflict',
      status: 409,
      fieldErrors: {},
      formErrors: ['The item was modified by another user.'],
    };

    receiptDialogDe.componentInstance.conflictDetected.emit(conflictError);
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledTimes(2);
    expect(conflictEmitted).toBe(false);
    expect(receiptDialogDe.componentInstance.visible()).toBe(true);
  });

  it('reloads detail and emits changed when the item was retired during recording', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    expect(fakeService.getById).toHaveBeenCalledTimes(1);

    const retiredItem: InventoryItemDto = {
      ...sampleConsumable,
      status: 'Retired',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: retiredItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    const retiredError: ParsedStockMovementError = {
      kind: 'retired',
      status: 409,
      fieldErrors: {},
      formErrors: ['This item is retired and cannot be modified.'],
    };

    receiptDialogDe.componentInstance.retiredDetected.emit(retiredError);
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledTimes(2);
    expect(component.item()).toEqual(retiredItem);
    expect(changedEmitted).toBe(true);
  });

  it('closes the drawer and dialogs and emits itemGone when the recorded item is gone', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const receive = recordButton('Receive stock');
    if (!receive) throw new Error('Receive stock button missing');
    receive.click();
    await fixture.whenStable();

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    expect(receiptDialogDe.componentInstance.visible()).toBe(true);

    let itemGoneEmitted = false;
    component.itemGone.subscribe(() => {
      itemGoneEmitted = true;
    });

    receiptDialogDe.componentInstance.itemGone.emit();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(receiptDialogDe.componentInstance.visible()).toBe(false);
    expect(itemGoneEmitted).toBe(true);
  });

  it('closes the dialogs when a reload finds the item gone', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const receive = recordButton('Receive stock');
    if (!receive) throw new Error('Receive stock button missing');
    receive.click();
    await fixture.whenStable();

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    expect(receiptDialogDe.componentInstance.visible()).toBe(true);

    let itemGoneEmitted = false;
    component.itemGone.subscribe(() => {
      itemGoneEmitted = true;
    });

    fakeService.getById.mockResolvedValue({
      ok: false,
      error: {
        kind: 'notFound',
        status: 404,
        fieldErrors: {},
        formErrors: [],
        reloadLookups: false,
      } satisfies ParsedInventoryItemError,
    } satisfies InventoryItemResult<InventoryItemDto>);

    receiptDialogDe.componentInstance.recorded.emit();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(receiptDialogDe.componentInstance.visible()).toBe(false);
    expect(itemGoneEmitted).toBe(true);
  });

  it('ignores a late recorded reload after the drawer was reopened', async () => {
    let resolveReload: ((val: InventoryItemResult<InventoryItemDto>) => void) | undefined;
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    fakeService.getById.mockImplementation(
      () =>
        new Promise<InventoryItemResult<InventoryItemDto>>((resolve) => {
          resolveReload = resolve;
        }),
    );

    const receiptDialogDe = fixture.debugElement.query(By.directive(InventoryReceiptDialog));
    receiptDialogDe.componentInstance.recorded.emit();
    await fixture.whenStable();

    component.visible.set(false);
    await fixture.whenStable();

    const itemB: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-B',
      itemName: 'Item B',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: itemB,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-B');
    component.visible.set(true);
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(component.item()).toEqual(itemB);

    if (resolveReload) {
      resolveReload({
        ok: true,
        value: {
          ...sampleConsumable,
          onHandQuantity: 9999,
        },
      });
    }
    await Promise.resolve();
    await fixture.whenStable();

    expect(changedEmitted).toBe(false);
    expect(component.item()).toEqual(itemB);
  });

  it('Receive stock and Buy more exist in vi.json', () => {
    expect(viCatalog['Receive stock']).toBe('Nhập kho');
    expect(viCatalog['Buy more']).toBe('Mua thêm');
  });

  it('shows Stock count in the quantities header for an active consumable and not Change status', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const stockCountBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-calculator"]'));
    expect(stockCountBtn).toBeTruthy();
    expect(stockCountBtn.nativeElement.textContent.trim()).toBe(viCatalog['Stock count']);
    expect(viCatalog['Stock count']).toBe('Kiểm kê');

    expect(
      fixture.debugElement.query(By.css('p-button[icon="pi pi-arrow-right-arrow-left"]')),
    ).toBeNull();
  });

  it('shows Change status for an active tool and not Stock count', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleTool,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'tool-001');
    component.visible.set(true);
    await fixture.whenStable();

    const changeStatusBtn = fixture.debugElement.query(
      By.css('p-button[icon="pi pi-arrow-right-arrow-left"]'),
    );
    expect(changeStatusBtn).toBeTruthy();
    expect(changeStatusBtn.nativeElement.textContent.trim()).toBe(viCatalog['Change status']);
    expect(viCatalog['Change status']).toBe('Đổi trạng thái');

    expect(fixture.debugElement.query(By.css('p-button[icon="pi pi-calculator"]'))).toBeNull();
  });

  it('keeps the footer actions unchanged when the correction buttons are shown', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const footerButtons = fixture.debugElement.queryAll(
      By.css('.flex.items-center.justify-end.w-full.gap-2 p-button'),
    );
    expect(footerButtons.length).toBe(3);
    expect(footerButtons[0].attributes['icon']).toBe('pi pi-power-off');
    expect(recordButton('Receive stock')).toBe(
      footerButtons[1].nativeElement.querySelector('button'),
    );
    expect(recordButton('Receive stock')?.querySelectorAll('.pi')).toHaveLength(1);
    expect(recordButton('Receive stock')?.querySelector('.pi-plus')).toBeInstanceOf(HTMLElement);
    expect(footerButtons[2].attributes['icon']).toBe('pi pi-pencil');
  });

  it('shows no correction button for a retired item', async () => {
    const retiredItem: InventoryItemDto = {
      ...sampleConsumable,
      id: 'item-retired',
      status: 'Retired',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: retiredItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-retired');
    component.visible.set(true);
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.css('p-button[icon="pi pi-calculator"]'))).toBeNull();
    expect(
      fixture.debugElement.query(By.css('p-button[icon="pi pi-arrow-right-arrow-left"]')),
    ).toBeNull();
  });

  it('does not open a correction dialog for a retired item even if requested directly', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: { ...sampleConsumable, status: 'Retired' },
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    component['openCorrection']();
    await fixture.whenStable();

    expect(component['adjustmentVisible']()).toBe(false);
    expect(component['toolStatusVisible']()).toBe(false);
  });

  it('disables the correction button while saving', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const stockCountBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-calculator"]'));
    expect(stockCountBtn).toBeTruthy();
    expect(stockCountBtn.componentInstance.disabled).toBe(false);

    mockSaving.set(true);
    await fixture.whenStable();

    expect(stockCountBtn.componentInstance.disabled).toBe(true);
  });

  it('opens the stock count dialog for a consumable and the status change dialog for a tool', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const adjustmentDialogDe = fixture.debugElement.query(By.directive(InventoryAdjustmentDialog));
    const toolStatusDialogDe = fixture.debugElement.query(By.directive(InventoryToolStatusDialog));

    expect(adjustmentDialogDe.componentInstance.visible()).toBe(false);
    expect(toolStatusDialogDe.componentInstance.visible()).toBe(false);

    const stockCountBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-calculator"]'));
    const nativeStockCountBtn: HTMLButtonElement | null =
      stockCountBtn.nativeElement.querySelector('button') ?? stockCountBtn.nativeElement;
    nativeStockCountBtn?.click();
    await fixture.whenStable();

    expect(adjustmentDialogDe.componentInstance.visible()).toBe(true);
    expect(toolStatusDialogDe.componentInstance.visible()).toBe(false);

    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleTool,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'tool-001');
    component.visible.set(true);
    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(adjustmentDialogDe.componentInstance.visible()).toBe(false);
    expect(toolStatusDialogDe.componentInstance.visible()).toBe(false);

    const changeStatusBtn = fixture.debugElement.query(
      By.css('p-button[icon="pi pi-arrow-right-arrow-left"]'),
    );
    const nativeChangeStatusBtn: HTMLButtonElement | null =
      changeStatusBtn.nativeElement.querySelector('button') ?? changeStatusBtn.nativeElement;
    nativeChangeStatusBtn?.click();
    await fixture.whenStable();

    expect(adjustmentDialogDe.componentInstance.visible()).toBe(false);
    expect(toolStatusDialogDe.componentInstance.visible()).toBe(true);
  });

  it('passes the current item to the correction dialogs', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const adjustmentDialogDe = fixture.debugElement.query(By.directive(InventoryAdjustmentDialog));
    const toolStatusDialogDe = fixture.debugElement.query(By.directive(InventoryToolStatusDialog));

    expect(adjustmentDialogDe.componentInstance.item()).toEqual(sampleConsumable);
    expect(toolStatusDialogDe.componentInstance.item()).toEqual(sampleConsumable);
  });

  it('reloads detail and emits changed after a correction is recorded', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let changedEmitted = false;
    component.changed.subscribe(() => {
      changedEmitted = true;
    });

    expect(fakeService.getById).toHaveBeenCalledTimes(1);

    const updatedItem: InventoryItemDto = {
      ...sampleConsumable,
      onHandQuantity: 1500,
      rowVersion: 'ver-002',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: updatedItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    const adjustmentDialogDe = fixture.debugElement.query(By.directive(InventoryAdjustmentDialog));
    adjustmentDialogDe.componentInstance.recorded.emit();
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledTimes(2);
    expect(component.item()).toEqual(updatedItem);
    expect(changedEmitted).toBe(true);
  });

  it('reloads detail without emitting conflictDetected when a correction conflicts', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleTool,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'tool-001');
    component.visible.set(true);
    await fixture.whenStable();

    let conflictEmitted = false;
    component.conflictDetected.subscribe(() => {
      conflictEmitted = true;
    });

    const changeStatusBtn = fixture.debugElement.query(
      By.css('p-button[icon="pi pi-arrow-right-arrow-left"]'),
    );
    const nativeChangeStatusBtn: HTMLButtonElement | null =
      changeStatusBtn.nativeElement.querySelector('button') ?? changeStatusBtn.nativeElement;
    nativeChangeStatusBtn?.click();
    await fixture.whenStable();

    const toolStatusDialogDe = fixture.debugElement.query(By.directive(InventoryToolStatusDialog));
    expect(toolStatusDialogDe.componentInstance.visible()).toBe(true);
    expect(fakeService.getById).toHaveBeenCalledTimes(1);

    const conflictError: ParsedStockMovementError = {
      kind: 'conflict',
      status: 409,
      fieldErrors: {},
      formErrors: ['The item was modified by another user.'],
    };

    toolStatusDialogDe.componentInstance.conflictDetected.emit(conflictError);
    await fixture.whenStable();

    expect(fakeService.getById).toHaveBeenCalledTimes(2);
    expect(conflictEmitted).toBe(false);
    expect(toolStatusDialogDe.componentInstance.visible()).toBe(true);
  });

  it('closes the drawer and correction dialogs and emits itemGone when the corrected item is gone', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const stockCountBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-calculator"]'));
    const nativeStockCountBtn: HTMLButtonElement | null =
      stockCountBtn.nativeElement.querySelector('button') ?? stockCountBtn.nativeElement;
    nativeStockCountBtn?.click();
    await fixture.whenStable();

    const adjustmentDialogDe = fixture.debugElement.query(By.directive(InventoryAdjustmentDialog));
    const toolStatusDialogDe = fixture.debugElement.query(By.directive(InventoryToolStatusDialog));
    expect(adjustmentDialogDe.componentInstance.visible()).toBe(true);

    let itemGoneEmitted = false;
    component.itemGone.subscribe(() => {
      itemGoneEmitted = true;
    });

    adjustmentDialogDe.componentInstance.itemGone.emit();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(adjustmentDialogDe.componentInstance.visible()).toBe(false);
    expect(toolStatusDialogDe.componentInstance.visible()).toBe(false);
    expect(itemGoneEmitted).toBe(true);
  });

  it('resets the correction dialogs when the drawer reopens', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const stockCountBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-calculator"]'));
    const nativeStockCountBtn: HTMLButtonElement | null =
      stockCountBtn.nativeElement.querySelector('button') ?? stockCountBtn.nativeElement;
    nativeStockCountBtn?.click();
    await fixture.whenStable();

    expect(component['adjustmentVisible']()).toBe(true);

    component.visible.set(false);
    await fixture.whenStable();

    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(component['adjustmentVisible']()).toBe(false);
    expect(component['toolStatusVisible']()).toBe(false);
  });

  it('Stock count and Change status exist in vi.json', () => {
    expect(viCatalog['Stock count']).toBe('Kiểm kê');
    expect(viCatalog['Change status']).toBe('Đổi trạng thái');
  });

  it('shows the history button for active and retired items and opens the dialog', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    let historyBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-history"]'));
    expect(historyBtn).not.toBeNull();
    let nativeHistoryBtn: HTMLButtonElement | null =
      historyBtn.nativeElement.querySelector('button') ?? historyBtn.nativeElement;
    nativeHistoryBtn?.click();
    await fixture.whenStable();

    expect(component['historyVisible']()).toBe(true);

    const retiredConsumable: InventoryItemDto = {
      ...sampleConsumable,
      status: 'Retired',
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: retiredConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    component['historyVisible'].set(false);
    component.visible.set(false);
    await fixture.whenStable();
    component.visible.set(true);
    await fixture.whenStable();

    historyBtn = fixture.debugElement.query(By.css('p-button[icon="pi pi-history"]'));
    expect(historyBtn).not.toBeNull();
    nativeHistoryBtn = historyBtn.nativeElement.querySelector('button') ?? historyBtn.nativeElement;
    nativeHistoryBtn?.click();
    await fixture.whenStable();

    expect(component['historyVisible']()).toBe(true);
  });

  it('shows the negative stock banner and tag when on hand is below zero', async () => {
    const negativeItem: InventoryItemDto = {
      ...sampleConsumable,
      onHandQuantity: -20,
      availableQuantity: -20,
      reservedQuantity: 0,
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: negativeItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const errorMsg = fixture.debugElement.query(By.css('p-message[severity="error"]'));
    expect(errorMsg).not.toBeNull();
    expect(errorMsg.nativeElement.textContent).toContain('Tồn kho đang âm 20 Bao');

    const warnMsg = fixture.debugElement.query(By.css('p-message[severity="warn"]'));
    expect(warnMsg).toBeNull();

    const tags = fixture.debugElement.queryAll(By.css('p-tag'));
    const negativeTag = tags.find(
      (t) => t.nativeElement.textContent?.trim() === viCatalog['Negative stock'],
    );
    expect(negativeTag).toBeDefined();
  });

  it('shows the shortage banner and tag when only available is below zero', async () => {
    const shortageItem: InventoryItemDto = {
      ...sampleConsumable,
      onHandQuantity: 50,
      reservedQuantity: 100,
      availableQuantity: -50,
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: shortageItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const warnMsg = fixture.debugElement.query(By.css('p-message[severity="warn"]'));
    expect(warnMsg).not.toBeNull();
    expect(warnMsg.nativeElement.textContent).toContain('Thiếu 50 Bao');

    const errorMsg = fixture.debugElement.query(By.css('p-message[severity="error"]'));
    expect(errorMsg).toBeNull();

    const tags = fixture.debugElement.queryAll(By.css('p-tag'));
    const shortageTag = tags.find(
      (t) => t.nativeElement.textContent?.trim() === viCatalog['Shortage'],
    );
    expect(shortageTag).toBeDefined();

    const negativeTag = tags.find(
      (t) => t.nativeElement.textContent?.trim() === viCatalog['Negative stock'],
    );
    expect(negativeTag).toBeUndefined();
  });

  it('shows no stock warning when quantities are sufficient', async () => {
    const sufficientItem: InventoryItemDto = {
      ...sampleConsumable,
      onHandQuantity: 100,
      reservedQuantity: 20,
      availableQuantity: 80,
    };
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sufficientItem,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    const errorMsg = fixture.debugElement.query(By.css('p-message[severity="error"]'));
    expect(errorMsg).toBeNull();

    const warnMsg = fixture.debugElement.query(By.css('p-message[severity="warn"]'));
    expect(warnMsg).toBeNull();

    const tags = fixture.debugElement.queryAll(By.css('p-tag'));
    expect(
      tags.some((t) => t.nativeElement.textContent?.trim() === viCatalog['Negative stock']),
    ).toBe(false);
    expect(tags.some((t) => t.nativeElement.textContent?.trim() === viCatalog['Shortage'])).toBe(
      false,
    );
  });

  it('closes the drawer when the history dialog reports itemGone', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    component['historyVisible'].set(true);
    await fixture.whenStable();

    let itemGoneEmitted = false;
    let emitCount = 0;
    component.itemGone.subscribe(() => {
      itemGoneEmitted = true;
      emitCount++;
    });

    const historyDialogDe = fixture.debugElement.query(
      By.directive(InventoryMovementHistoryDialog),
    );
    expect(historyDialogDe).not.toBeNull();
    historyDialogDe.componentInstance.itemGone.emit();
    await fixture.whenStable();

    expect(component.visible()).toBe(false);
    expect(component['historyVisible']()).toBe(false);
    expect(itemGoneEmitted).toBe(true);
    expect(emitCount).toBe(1);
  });

  it('resets historyVisible when the drawer reopens', async () => {
    fakeService.getById.mockResolvedValue({
      ok: true,
      value: sampleConsumable,
    } satisfies InventoryItemResult<InventoryItemDto>);

    fixture.componentRef.setInput('itemId', 'item-001');
    component.visible.set(true);
    await fixture.whenStable();

    component['historyVisible'].set(true);
    expect(component['historyVisible']()).toBe(true);

    component.visible.set(false);
    await fixture.whenStable();

    const drawerDe = fixture.debugElement.query(By.css('p-drawer'));
    drawerDe.triggerEventHandler('onShow', null);
    await fixture.whenStable();

    expect(component['historyVisible']()).toBe(false);
  });

  it('every new history and warning key exists in vi.json', () => {
    expect(viCatalog['MOVEMENT HISTORY']).toBe('LỊCH SỬ BIẾN ĐỘNG');
    expect(viCatalog['View history']).toBe('Xem lịch sử');
    expect(viCatalog['Shortage']).toBe('Thiếu hụt');
    expect(viCatalog['Negative stock']).toBe('Tồn âm');
    expect(
      viCatalog[
        'Stock on hand is negative by {{value}} {{unit}}. Do a stock count to match reality.'
      ],
    ).toBe('Tồn kho đang âm {{value}} {{unit}}. Hãy kiểm kê để khớp thực tế.');
    expect(viCatalog['Short by {{value}} {{unit}} against the quantity reserved for tasks.']).toBe(
      'Thiếu {{value}} {{unit}} so với số đang giữ chỗ cho công việc.',
    );
  });
});
