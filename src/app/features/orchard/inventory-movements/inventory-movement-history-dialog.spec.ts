import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOVEMENT_HISTORY_ERROR_MESSAGES } from '../utils/inventory-movement-error.util';
import {
  MOVEMENT_SOURCE_LABELS,
  MOVEMENT_TOOL_STATUS_LABELS,
  MOVEMENT_TYPE_LABELS,
} from '../constants/inventory-movement.constants';
import {
  MovementDateRange,
  MovementField,
  MovementRow,
  ParsedMovementHistoryError,
} from '../models/inventory-movement.model';
import { InventoryMovementService } from '../services/inventory-movement.service';
import { InventoryMovementHistoryDialog } from './inventory-movement-history-dialog';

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
  conversionFactor: 50,
  conversionFactorLocked: false,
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

interface FakeMovementService {
  readonly rows: WritableSignal<MovementRow[]>;
  readonly totalCount: WritableSignal<number>;
  readonly pageIndex: WritableSignal<number>;
  readonly appliedRange: WritableSignal<MovementDateRange>;
  readonly loading: WritableSignal<boolean>;
  readonly loaded: WritableSignal<boolean>;
  readonly fieldErrors: WritableSignal<Partial<Record<MovementField, string>>>;
  readonly error: WritableSignal<ParsedMovementHistoryError | null>;
  readonly gone: WritableSignal<'item' | 'orchard' | null>;
  readonly filtered: WritableSignal<boolean>;
  readonly load: ReturnType<typeof vi.fn>;
  readonly reset: ReturnType<typeof vi.fn>;
}

describe('InventoryMovementHistoryDialog', () => {
  let fixture: ComponentFixture<InventoryMovementHistoryDialog>;
  let component: InventoryMovementHistoryDialog;
  let translate: TranslateService;
  let fake: FakeMovementService;

  beforeEach(async () => {
    fake = {
      rows: signal<MovementRow[]>([]),
      totalCount: signal(0),
      pageIndex: signal(0),
      appliedRange: signal<MovementDateRange>({ fromDate: null, toDate: null }),
      loading: signal(false),
      loaded: signal(false),
      fieldErrors: signal<Partial<Record<MovementField, string>>>({}),
      error: signal<ParsedMovementHistoryError | null>(null),
      gone: signal<'item' | 'orchard' | null>(null),
      filtered: signal(false),
      load: vi.fn().mockResolvedValue(undefined),
      reset: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryMovementHistoryDialog],
      providers: [provideTranslateService()],
    })
      .overrideComponent(InventoryMovementHistoryDialog, {
        set: {
          providers: [{ provide: InventoryMovementService, useValue: fake }],
        },
      })
      .compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.use('vi');

    fixture = TestBed.createComponent(InventoryMovementHistoryDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    if (fixture.nativeElement.parentNode) {
      fixture.nativeElement.parentNode.removeChild(fixture.nativeElement);
    }
    const dialogs = document.querySelectorAll('.p-dialog, .p-dialog-mask');
    dialogs.forEach((d) => d.parentNode?.removeChild(d));
    vi.restoreAllMocks();
  });

  it('opens by resetting and loading page 0 without dates', async () => {
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.reset.mockClear();
    fake.load.mockClear();

    await component['onShow']();
    await fixture.whenStable();

    expect(fake.reset).toHaveBeenCalledTimes(1);
    expect(fake.load).toHaveBeenCalledWith('item-1', { fromDate: null, toDate: null }, 0);
  });

  it('does not load when item is null', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', null);
    await fixture.whenStable();

    await component['onShow']();
    await fixture.whenStable();

    expect(fake.load).not.toHaveBeenCalled();
  });

  it('apply sends the chosen dates and returns to page 0', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    const fromDate = new Date(2026, 4, 1);
    const toDate = new Date(2026, 4, 15);
    component['form'].setValue({ fromDate, toDate });

    await component['apply']();
    await fixture.whenStable();

    expect(fake.load).toHaveBeenCalledWith('item-1', { fromDate, toDate }, 0);
  });

  it('page change keeps the applied range, not the form draft', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    const appliedRange: MovementDateRange = {
      fromDate: new Date(2026, 0, 1),
      toDate: new Date(2026, 0, 31),
    };
    fake.appliedRange.set(appliedRange);

    component['form'].setValue({
      fromDate: new Date(2026, 5, 1),
      toDate: new Date(2026, 5, 30),
    });

    await component['onPageChange']({ first: 40, rows: 20 });
    await fixture.whenStable();

    expect(fake.load).toHaveBeenCalledWith('item-1', appliedRange, 2);
  });

  it('clear filter resets the form and reloads without dates', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    component['form'].setValue({
      fromDate: new Date(2026, 4, 1),
      toDate: new Date(2026, 4, 15),
    });

    await component['clearFilter']();
    await fixture.whenStable();

    expect(component['form'].getRawValue()).toEqual({ fromDate: null, toDate: null });
    expect(fake.load).toHaveBeenCalledWith('item-1', { fromDate: null, toDate: null }, 0);
  });

  it('renders signed changes and the tool pool change', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.loaded.set(true);
    fake.totalCount.set(3);
    fake.rows.set([
      {
        id: 'm-1',
        movementDate: '2026-11-02T09:40:00Z',
        type: 'Adjustment',
        direction: 'out',
        quantity: 3,
        poolChange: null,
        unitPrice: 14200,
        amount: -42600,
        packageQuantity: null,
        packageUnitName: null,
        quantityPerPackage: null,
        sourceLabel: 'Stock correction',
        reason: 'Damaged goods',
        reasonIsKey: true,
        note: null,
      },
      {
        id: 'm-2',
        movementDate: '2026-10-05T08:15:00Z',
        type: 'Receipt',
        direction: 'in',
        quantity: 500,
        poolChange: null,
        unitPrice: 14000,
        amount: 7000000,
        packageQuantity: 10,
        packageUnitName: null,
        quantityPerPackage: null,
        sourceLabel: 'Private purchase',
        reason: null,
        reasonIsKey: false,
        note: 'Mua đầu vụ',
      },
      {
        id: 'm-3',
        movementDate: '2026-10-03T16:45:00Z',
        type: 'ToolStatusChange',
        direction: 'neutral',
        quantity: 2,
        poolChange: { from: 'Available', to: 'Damaged' },
        unitPrice: null,
        amount: null,
        packageQuantity: null,
        packageUnitName: null,
        quantityPerPackage: null,
        sourceLabel: 'Stock correction',
        reason: null,
        reasonIsKey: false,
        note: 'Rơi vỡ vòi phun',
      },
    ]);
    await fixture.whenStable();

    const text = document.body.textContent ?? '';
    expect(text).toContain('−3 kg');
    expect(text).toContain('+500 kg');
    expect(text).toContain('Khả dụng → Hỏng');
  });

  it('shows a dash for a missing unit price and note', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.loaded.set(true);
    fake.totalCount.set(1);
    fake.rows.set([
      {
        id: 'm-1',
        movementDate: '2026-11-02T09:40:00Z',
        type: 'Reservation',
        direction: 'neutral',
        quantity: 100,
        poolChange: null,
        unitPrice: null,
        amount: null,
        packageQuantity: null,
        packageUnitName: null,
        quantityPerPackage: null,
        sourceLabel: 'Task usage',
        reason: null,
        reasonIsKey: false,
        note: null,
      },
    ]);
    await fixture.whenStable();

    // Columns: time, type, change, unit price, amount, source / reason, note.
    const cells = Array.from(document.body.querySelectorAll('tbody tr td')).map((td) =>
      (td.textContent ?? '').trim(),
    );
    expect(cells.length).toBe(7);
    expect(cells[3]).toBe('—');
    expect(cells[4]).toBe('—');
    expect(cells[6]).toBe('—');
  });

  it('shows the translated reason for a known adjustment reason and raw text otherwise', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.loaded.set(true);
    fake.totalCount.set(2);
    fake.rows.set([
      {
        id: 'm-1',
        movementDate: '2026-11-02T09:40:00Z',
        type: 'Adjustment',
        direction: 'out',
        quantity: 10,
        poolChange: null,
        unitPrice: null,
        amount: null,
        packageQuantity: null,
        packageUnitName: null,
        quantityPerPackage: null,
        sourceLabel: 'Stock correction',
        reason: 'Damaged goods',
        reasonIsKey: true,
        note: null,
      },
      {
        id: 'm-2',
        movementDate: '2026-11-03T10:00:00Z',
        type: 'Adjustment',
        direction: 'in',
        quantity: 5,
        poolChange: null,
        unitPrice: null,
        amount: null,
        packageQuantity: null,
        packageUnitName: null,
        quantityPerPackage: null,
        sourceLabel: 'Stock correction',
        reason: 'Custom raw reason from backend',
        reasonIsKey: false,
        note: null,
      },
    ]);
    await fixture.whenStable();

    const text = document.body.textContent ?? '';
    expect(text).toContain('Hàng bị hỏng (rách, vỡ…)');
    expect(text).toContain('Custom raw reason from backend');
  });

  it('shows the package size of new, older and cooperative receipts', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.loaded.set(true);
    fake.totalCount.set(3);
    fake.rows.set([
      {
        id: 'm-new',
        movementDate: '2026-10-05T08:15:00Z',
        type: 'Receipt',
        direction: 'in',
        quantity: 100,
        poolChange: null,
        unitPrice: 14000,
        amount: 1400000,
        packageQuantity: 4,
        packageUnitName: 'Bao',
        quantityPerPackage: 25,
        sourceLabel: 'Private purchase',
        reason: null,
        reasonIsKey: false,
        note: 'Mua đầu vụ',
      },
      {
        id: 'm-older',
        movementDate: '2026-10-05T08:15:00Z',
        type: 'Receipt',
        direction: 'in',
        quantity: 500,
        poolChange: null,
        unitPrice: 14000,
        amount: 7000000,
        packageQuantity: 10,
        packageUnitName: null,
        quantityPerPackage: 50,
        sourceLabel: 'Private purchase',
        reason: null,
        reasonIsKey: false,
        note: 'Mua đầu vụ',
      },
      {
        id: 'm-coop',
        movementDate: '2026-10-05T08:15:00Z',
        type: 'Receipt',
        direction: 'in',
        quantity: 150,
        poolChange: null,
        unitPrice: 14000,
        amount: 2100000,
        packageQuantity: 3,
        packageUnitName: null,
        quantityPerPackage: null,
        sourceLabel: 'Private purchase',
        reason: null,
        reasonIsKey: false,
        note: 'Mua đầu vụ',
      },
    ]);
    await fixture.whenStable();

    const legacyPackageText = viCatalog['Packages: {{count}} × {{size}} {{unit}}']
      .replace('{{count}}', '10')
      .replace('{{size}}', '50')
      .replace('{{unit}}', 'kg');
    const coopPackageText = viCatalog['Packages: {{count}}'].replace('{{count}}', '3');

    const text = document.body.textContent ?? '';
    expect(text).toContain('4 Bao × 25 kg');
    expect(text).toContain(legacyPackageText);
    expect(text).toContain(coopPackageText);
  });

  it('shows the date field error under To date', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.fieldErrors.set({
      toDate: 'The end date must be on or after the start date.',
    });
    await fixture.whenStable();

    const errorEl = document.body.querySelector('#movementToDate-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toContain('Đến ngày phải bằng hoặc sau Từ ngày.');
  });

  it('shows the empty and the filtered empty states', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.loaded.set(true);
    fake.totalCount.set(0);
    fake.filtered.set(false);
    await fixture.whenStable();

    let text = document.body.textContent ?? '';
    expect(text).toContain('Chưa có biến động nào cho mặt hàng này.');
    const emptyCardBtn = document.body.querySelector('.border.border-surface p-button');
    expect(emptyCardBtn).toBeNull();

    fake.filtered.set(true);
    await fixture.whenStable();

    text = document.body.textContent ?? '';
    expect(text).toContain('Không có biến động trong khoảng ngày đã chọn.');
    const cardClearBtn = document.body.querySelector('.border.border-surface p-button');
    expect(cardClearBtn).not.toBeNull();

    const nativeBtn = cardClearBtn?.querySelector('button');
    nativeBtn?.click();
    await fixture.whenStable();

    expect(fake.load).toHaveBeenCalledWith('item-1', { fromDate: null, toDate: null }, 0);
  });

  it('shows the error state with trace id and retries the applied page', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    const range: MovementDateRange = {
      fromDate: new Date(2026, 0, 1),
      toDate: new Date(2026, 0, 15),
    };
    fake.appliedRange.set(range);
    fake.pageIndex.set(2);
    fake.error.set({
      kind: 'network',
      status: 500,
      traceId: 'trace-1234',
      fieldErrors: {},
      formError: null,
    });
    await fixture.whenStable();

    const text = document.body.textContent ?? '';
    expect(text).toContain('Không tải được lịch sử biến động');
    expect(text).toContain('Mã tra cứu: trace-1234');

    const tryAgainBtn = document.body.querySelector('.border.border-surface p-button button');
    expect(tryAgainBtn).not.toBeNull();
    if (tryAgainBtn instanceof HTMLButtonElement) {
      tryAgainBtn.click();
    }
    await fixture.whenStable();

    expect(fake.load).toHaveBeenCalledWith('item-1', range, 2);
  });

  it('shows skeleton rows before the first load', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    fake.loaded.set(false);
    fake.error.set(null);
    await fixture.whenStable();

    const skeletons = document.body.querySelectorAll('p-skeleton');
    expect(skeletons.length).toBe(5);
  });

  it('closes and emits itemGone when the service reports gone', async () => {
    fixture.componentRef.setInput('visible', true);
    fixture.componentRef.setInput('item', sampleConsumable);
    await fixture.whenStable();

    let goneEmitted = 0;
    component.itemGone.subscribe(() => {
      goneEmitted++;
    });

    fake.load.mockImplementation(async () => {
      fake.gone.set('item');
    });

    await component['onShow']();
    await fixture.whenStable();

    expect(goneEmitted).toBe(1);
    expect(component.visible()).toBe(false);
  });

  it('every new translation key exists in vi.json', () => {
    const keysToCheck = [
      'Movement history',
      'Movement history: {{name}}',
      'Unit: {{unit}}',
      'From date',
      'To date',
      'Clear filter',
      'Dates follow Vietnam time and include both ends.',
      'Sorted from oldest to newest.',
      'Time',
      'Movement type',
      'Change',
      'Amount',
      'Source / reason',
      'Stock receipt',
      'Tool purchase',
      'Reservation',
      'Reservation release',
      'Consumption',
      'Return to stock',
      'Stock count adjustment',
      'Tool status change',
      'In use by tasks',
      'Cooperative handover',
      'Task usage',
      'Stock correction',
      '{{from}} → {{to}}',
      '{{count}} {{package}} × {{size}} {{unit}}',
      'Packages: {{count}} × {{size}} {{unit}}',
      'Packages: {{count}}',
      'No movements for this item yet.',
      'No movements in the selected date range.',
      "Couldn't load the movement history",
      'The start date must be between 01/01/2000 and 31/12/2100.',
      'The end date must be between 01/01/2000 and 31/12/2100.',
      'The end date must be on or after the start date.',
      'The page or page size is invalid.',
      ...Object.values(MOVEMENT_TYPE_LABELS),
      ...Object.values(MOVEMENT_TOOL_STATUS_LABELS),
      ...Object.values(MOVEMENT_SOURCE_LABELS),
      ...Object.values(MOVEMENT_HISTORY_ERROR_MESSAGES),
    ];

    for (const key of keysToCheck) {
      expect(viCatalog[key], `Missing translation key: ${key}`).toBeDefined();
    }
  });
});
