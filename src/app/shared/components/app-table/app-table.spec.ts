import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';
import { AppTableComponent } from './app-table';
import { AppTableCellDirective } from './directives/table-cell.directive';
import { AppTableColumn, RowKeyFn, StringOrNumberPropertyKeys } from './models/table.model';

registerLocaleData(localeVi, 'vi');

interface TestRow {
  code: string;
  name: string;
  amount: number;
  active: boolean;
  date: string;
}

@Component({
  imports: [AppTableComponent, AppTableCellDirective],
  template: `
    <app-table
      [columns]="columns()"
      [data]="data()"
      [rowKey]="rowKey()"
      [loading]="loading()"
      [emptyMessage]="emptyMessage()"
      [cellPlaceholder]="cellPlaceholder()"
      [locale]="locale()"
      [caption]="caption()"
      [ariaLabel]="ariaLabel()"
    >
      <ng-template
        appTableCell="actionCol"
        [appTableCellType]="data()"
        let-item
        let-row="row"
        let-idx="index"
      >
        <button
          type="button"
          class="test-action-btn"
          [attr.data-code]="row.code"
          [attr.data-index]="idx"
          (click)="onAction(row)"
        >
          Action: {{ item.name }}
        </button>
      </ng-template>

      <!-- Duplicate template to test first-wins policy -->
      <ng-template appTableCell="actionCol" [appTableCellType]="data()" let-row>
        <span class="duplicate-template">Duplicate {{ row.name }}</span>
      </ng-template>

      <!-- Custom template matching missing column -->
      <ng-template appTableCell="extraCol" [appTableCellType]="data()" let-row>
        <span class="extra-template">{{ row.name }}</span>
      </ng-template>
    </app-table>
  `,
})
class TestHostComponent {
  public readonly columns = signal<readonly AppTableColumn<TestRow>[]>([
    { kind: 'data', field: 'code', name: 'Code', align: 'start', width: '100px' },
    {
      kind: 'data',
      field: 'name',
      name: 'Name',
      align: 'start',
      class: 'base-col',
      headerClass: 'custom-h',
      bodyClass: 'custom-b',
    },
    { kind: 'data', field: 'amount', name: 'Amount', type: 'number', align: 'end' },
    {
      kind: 'data',
      field: 'active',
      name: 'Active',
      type: 'boolean',
      trueLabel: 'Có',
      falseLabel: 'Không',
      align: 'center',
    },
    { kind: 'data', field: 'date', name: 'Date', type: 'date', align: 'start' },
    { kind: 'custom', key: 'actionCol', name: 'Action', align: 'center' },
    { kind: 'custom', key: 'unprovidedCol', name: 'Unprovided', align: 'start' },
  ]);

  public readonly data = signal<readonly TestRow[]>([
    { code: 'ROW-1', name: 'First Item', amount: 1500, active: true, date: '2026-10-26' },
    { code: 'ROW-2', name: 'Second Item', amount: 0, active: false, date: '2026-10-27' },
  ]);

  public readonly rowKey = signal<StringOrNumberPropertyKeys<TestRow> | RowKeyFn<TestRow>>('code');
  public readonly loading = signal(false);
  public readonly emptyMessage = signal('Không có dữ liệu');
  public readonly cellPlaceholder = signal('—');
  public readonly locale = signal('vi');
  public readonly caption = signal<string | undefined>('Bảng thử nghiệm');
  public readonly ariaLabel = signal<string | undefined>('Bảng dữ liệu mẫu');

  public lastActionRow: TestRow | null = null;
  public onAction(row: TestRow): void {
    this.lastActionRow = row;
  }
}

@Component({
  imports: [AppTableComponent, AppTableCellDirective],
  template: `
    <div class="instance-1">
      <app-table [columns]="columns1" [data]="data1" [rowKey]="'code'" [ariaLabel]="'Table 1'">
        <ng-template appTableCell="badge" [appTableCellType]="data1" let-row>
          <span class="inst-1-badge">T1-{{ row.name }}</span>
        </ng-template>
      </app-table>
    </div>
    <div class="instance-2">
      <app-table [columns]="columns2" [data]="data2" [rowKey]="'code'" [ariaLabel]="'Table 2'">
        <ng-template appTableCell="badge" [appTableCellType]="data2" let-row>
          <span class="inst-2-badge">T2-{{ row.name }}</span>
        </ng-template>
      </app-table>
    </div>
  `,
})
class TwoInstancesHostComponent {
  public readonly columns1: readonly AppTableColumn<TestRow>[] = [
    { kind: 'data', field: 'code', name: 'Code' },
    { kind: 'custom', key: 'badge', name: 'Badge' },
  ];
  public readonly data1: readonly TestRow[] = [
    { code: 'A1', name: 'Alpha', amount: 10, active: true, date: '2026-10-26' },
  ];

  public readonly columns2: readonly AppTableColumn<TestRow>[] = [
    { kind: 'data', field: 'code', name: 'Code' },
    { kind: 'custom', key: 'badge', name: 'Badge' },
  ];
  public readonly data2: readonly TestRow[] = [
    { code: 'B1', name: 'Beta', amount: 20, active: false, date: '2026-10-27' },
  ];
}

describe('AppTableComponent', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent, TwoInstancesHostComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders all header columns with scope="col" and expected text', () => {
    const headers = fixture.debugElement.queryAll(By.css('th'));
    expect(headers.length).toBe(7);

    for (const th of headers) {
      expect(th.attributes['scope']).toBe('col');
    }

    const headerTexts = headers.map((th) => {
      const el = th.nativeElement;
      return el instanceof HTMLElement ? el.textContent?.trim() : '';
    });
    expect(headerTexts).toEqual([
      'Code',
      'Name',
      'Amount',
      'Active',
      'Date',
      'Action',
      'Unprovided',
    ]);
  });

  it('applies logical alignment classes (text-start, text-center, text-end)', () => {
    const headers = fixture.debugElement.queryAll(By.css('th'));
    expect(headers[0].classes['text-start']).toBe(true);
    expect(headers[2].classes['text-end']).toBe(true);
    expect(headers[3].classes['text-center']).toBe(true);

    const firstRowCells = fixture.debugElement.queryAll(By.css('tbody tr:first-child td'));
    expect(firstRowCells[0].classes['text-start']).toBe(true);
    expect(firstRowCells[2].classes['text-end']).toBe(true);
    expect(firstRowCells[3].classes['text-center']).toBe(true);
  });

  it('combines base column class with custom headerClass and bodyClass styling', () => {
    const nameHeader = fixture.debugElement.queryAll(By.css('th'))[1];
    expect(nameHeader.classes['base-col']).toBe(true);
    expect(nameHeader.classes['custom-h']).toBe(true);

    const nameCell = fixture.debugElement.queryAll(By.css('tbody tr:first-child td'))[1];
    expect(nameCell.classes['base-col']).toBe(true);
    expect(nameCell.classes['custom-b']).toBe(true);

    const amountCell = fixture.debugElement.queryAll(By.css('tbody tr:first-child td'))[2];
    expect(amountCell.classes['tabular-nums']).toBe(true);
    expect(amountCell.classes['text-end']).toBe(true);
  });

  it('renders formatted data cells including 0, boolean trueLabel/falseLabel, and date', () => {
    const rows = fixture.debugElement.queryAll(By.css('tbody tr'));
    expect(rows.length).toBe(2);

    // Row 1 assertions
    const r1Cells = rows[0].queryAll(By.css('td'));
    expect(r1Cells[0].nativeElement.textContent.trim()).toBe('ROW-1');
    expect(r1Cells[1].nativeElement.textContent.trim()).toBe('First Item');
    expect(r1Cells[2].nativeElement.textContent.trim()).toBe('1.500');
    expect(r1Cells[3].nativeElement.textContent.trim()).toBe('Có');
    expect(r1Cells[4].nativeElement.textContent.trim()).toBe('26/10/2026');

    // Row 2 assertions: preserves 0 and false
    const r2Cells = rows[1].queryAll(By.css('td'));
    expect(r2Cells[0].nativeElement.textContent.trim()).toBe('ROW-2');
    expect(r2Cells[1].nativeElement.textContent.trim()).toBe('Second Item');
    expect(r2Cells[2].nativeElement.textContent.trim()).toBe('0');
    expect(r2Cells[3].nativeElement.textContent.trim()).toBe('Không');
    expect(r2Cells[4].nativeElement.textContent.trim()).toBe('27/10/2026');
  });

  it('renders custom cell template with typed context and fires action with correct row payload', () => {
    const actionButtons = fixture.debugElement.queryAll(By.css('.test-action-btn'));
    expect(actionButtons.length).toBe(2);

    expect(actionButtons[0].nativeElement.textContent.trim()).toBe('Action: First Item');
    expect(actionButtons[1].nativeElement.textContent.trim()).toBe('Action: Second Item');

    // Click row 2 action button
    const btn2 = actionButtons[1].nativeElement;
    if (btn2 instanceof HTMLElement) {
      btn2.click();
    }
    fixture.detectChanges();

    expect(host.lastActionRow).not.toBeNull();
    expect(host.lastActionRow?.code).toBe('ROW-2');
    expect(host.lastActionRow?.name).toBe('Second Item');
  });

  it('applies first-wins policy when multiple directives match the same column key', () => {
    const duplicates = fixture.debugElement.queryAll(By.css('.duplicate-template'));
    expect(duplicates.length).toBe(0);

    const actionButtons = fixture.debugElement.queryAll(By.css('.test-action-btn'));
    expect(actionButtons.length).toBe(2);
  });

  it('renders cellPlaceholder when custom column does not have a registered template', () => {
    const r1Cells = fixture.debugElement.queryAll(By.css('tbody tr:first-child td'));
    const unprovidedCell = r1Cells[6];
    expect(unprovidedCell.nativeElement.textContent.trim()).toBe('—');
  });

  it('renders visual caption and attaches aria-label to native table element prioritizing ariaLabel over caption', () => {
    const captionEl = fixture.debugElement.query(By.css('.text-base.font-semibold'));
    expect(captionEl).not.toBeNull();
    expect(captionEl.nativeElement.textContent.trim()).toBe('Bảng thử nghiệm');

    const nativeTable = fixture.debugElement.query(By.css('table'));
    expect(nativeTable.attributes['aria-label']).toBe('Bảng dữ liệu mẫu');
  });

  it('falls back to caption when ariaLabel is whitespace or empty string', () => {
    host.ariaLabel.set('   ');
    fixture.detectChanges();

    const nativeTable = fixture.debugElement.query(By.css('table'));
    expect(nativeTable.attributes['aria-label']).toBe('Bảng thử nghiệm');
  });

  it('throws configuration error when neither ariaLabel nor caption is provided', () => {
    host.ariaLabel.set('   ');
    host.caption.set(undefined);
    expect(() => fixture.detectChanges()).toThrow(
      '[AppTable] Accessible name is required. Provide a non-empty "ariaLabel" or "caption" for screen reader accessibility.',
    );
  });

  it('shows empty message row spanning all columns when data is empty and not loading', () => {
    host.data.set([]);
    fixture.detectChanges();

    const emptyCell = fixture.debugElement.query(By.css('tbody td'));
    expect(emptyCell).not.toBeNull();
    expect(emptyCell.attributes['colspan']).toBe('7');
    expect(emptyCell.nativeElement.textContent.trim()).toBe('Không có dữ liệu');
  });

  it('does not render empty message row when loading is true even if data is empty', () => {
    host.data.set([]);
    host.loading.set(true);
    fixture.detectChanges();

    const emptyRow = fixture.debugElement.query(By.css('tbody tr td[colspan]'));
    expect(emptyRow).toBeNull();
  });

  it('preserves native DOM row element identity when reordering data with new object instances', () => {
    const initialRowElements = fixture.debugElement
      .queryAll(By.css('tbody tr'))
      .map((el) => el.nativeElement)
      .filter((node): node is HTMLTableRowElement => node instanceof HTMLTableRowElement);
    expect(initialRowElements.length).toBe(2);

    // Reorder data with fresh object references
    const updatedData: TestRow[] = [
      { code: 'ROW-2', name: 'Second Item Updated', amount: 99, active: false, date: '2026-10-27' },
      { code: 'ROW-1', name: 'First Item Updated', amount: 100, active: true, date: '2026-10-26' },
    ];
    host.data.set(updatedData);
    fixture.detectChanges();

    const reorderedRowElements = fixture.debugElement
      .queryAll(By.css('tbody tr'))
      .map((el) => el.nativeElement)
      .filter((node): node is HTMLTableRowElement => node instanceof HTMLTableRowElement);
    expect(reorderedRowElements.length).toBe(2);

    // Verify row nodes were tracked by rowKey and moved rather than destroyed
    expect(reorderedRowElements[0]).toBe(initialRowElements[1]);
    expect(reorderedRowElements[1]).toBe(initialRowElements[0]);

    // Verify updated content inside reordered DOM rows
    const firstCellText = reorderedRowElements[0].querySelector('td')?.textContent?.trim();
    expect(firstCellText).toBe('ROW-2');

    // Verify action button payload on newly ordered first row
    const btnRow2 = reorderedRowElements[0].querySelector('.test-action-btn');
    if (btnRow2 instanceof HTMLButtonElement) {
      btnRow2.click();
    }
    fixture.detectChanges();

    expect(host.lastActionRow?.name).toBe('Second Item Updated');
  });

  it('handles rowKey as a custom extractor function', () => {
    host.rowKey.set((row: TestRow) => `key-${row.code}`);
    fixture.detectChanges();

    const rows = fixture.debugElement.queryAll(By.css('tbody tr'));
    expect(rows.length).toBe(2);
  });

  it('handles deeply frozen immutable data objects without mutation error', () => {
    const frozenData = Object.freeze([
      Object.freeze({
        code: 'FZ-1',
        name: 'Frozen 1',
        amount: 10,
        active: true,
        date: '2026-10-26',
      }),
      Object.freeze({
        code: 'FZ-2',
        name: 'Frozen 2',
        amount: 20,
        active: false,
        date: '2026-10-27',
      }),
    ]);

    host.data.set(frozenData);
    expect(() => fixture.detectChanges()).not.toThrow();

    const rows = fixture.debugElement.queryAll(By.css('tbody tr'));
    expect(rows.length).toBe(2);
  });

  it('updates table columns dynamically after initialization', () => {
    host.columns.set([
      { kind: 'data', field: 'code', name: 'Mã' },
      { kind: 'data', field: 'name', name: 'Tên' },
    ]);
    fixture.detectChanges();

    const headers = fixture.debugElement.queryAll(By.css('th'));
    expect(headers.length).toBe(2);
    expect(headers.map((h) => h.nativeElement.textContent.trim())).toEqual(['Mã', 'Tên']);

    const cells = fixture.debugElement.queryAll(By.css('tbody tr:first-child td'));
    expect(cells.length).toBe(2);
  });

  it('throws a configuration error when duplicate column keys are passed', () => {
    expect(() => {
      host.columns.set([
        { kind: 'data', field: 'code', name: 'Code 1' },
        { kind: 'data', field: 'code', name: 'Code 2' },
      ]);
      fixture.detectChanges();
    }).toThrow('[AppTable] Duplicate column key detected: "code"');
  });

  it('isolates custom cell templates between two independent AppTable instances', () => {
    const twoInstFixture = TestBed.createComponent(TwoInstancesHostComponent);
    twoInstFixture.detectChanges();

    const badge1 = twoInstFixture.debugElement.query(By.css('.instance-1 .inst-1-badge'));
    expect(badge1).not.toBeNull();
    expect(badge1.nativeElement.textContent.trim()).toBe('T1-Alpha');

    const badge2 = twoInstFixture.debugElement.query(By.css('.instance-2 .inst-2-badge'));
    expect(badge2).not.toBeNull();
    expect(badge2.nativeElement.textContent.trim()).toBe('T2-Beta');

    // Confirm instance 2 does not contain instance 1's badge class
    const leakInInst2 = twoInstFixture.debugElement.query(By.css('.instance-2 .inst-1-badge'));
    expect(leakInInst2).toBeNull();
  });
});
