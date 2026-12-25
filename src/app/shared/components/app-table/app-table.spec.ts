import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Tab, TabList, Tabs } from 'primeng/tabs';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { AppTableComponent } from './app-table';
import { AppTableTextComponent, AppTableTextTooltip } from './app-table-text';
import { AppTableCellDirective } from './directives/table-cell.directive';
import {
  AppTableCardsBelow,
  AppTableColumn,
  RowKeyFn,
  StringOrNumberPropertyKeys,
} from './models/table.model';

registerLocaleData(localeVi, 'vi');

interface TestRow {
  code: string;
  name: string;
  amount: number;
  active: boolean;
  date: string;
}

@Component({
  imports: [AppTableComponent, AppTableCellDirective, AppTableTextComponent, Tag],
  template: `
    <app-table
      [columns]="columns()"
      [data]="data()"
      [rowOffset]="rowOffset()"
      [rowKey]="rowKey()"
      [loading]="loading()"
      [loadingMode]="loadingMode()"
      [emptyMessage]="emptyMessage()"
      [cellPlaceholder]="cellPlaceholder()"
      [locale]="locale()"
      [caption]="caption()"
      [ariaLabel]="ariaLabel()"
      [rowInteractive]="rowInteractive()"
      [cardsBelow]="cardsBelow()"
      [expandedRowKey]="expandedRowKey()"
      [expandedRowKeys]="expandedRowKeys()"
      [rowDetailTemplate]="detail"
      [animatedRowDetailTemplate]="animateDetail() ? animatedDetail : undefined"
      (rowActivate)="onRowActivate($event)"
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

      <ng-template appTableCell="extraCol" [appTableCellType]="data()" let-row>
        <app-table-text [value]="row.name" />
      </ng-template>
      <ng-template appTableCell="statusTag" [appTableCellType]="data()" let-row>
        <p-tag><app-table-text size="tag" [value]="row.name" /></p-tag>
      </ng-template>
      <ng-template appTableCell="linkedName" [appTableCellType]="data()" let-row>
        <a href="#destination"><app-table-text [value]="row.name" /></a>
      </ng-template>
    </app-table>
    <ng-template #detail let-item let-record="row">
      <span class="test-row-detail">{{ record.code }}: {{ item.name }}</span>
    </ng-template>
    <ng-template #animatedDetail let-item let-expanded="expanded">
      <span class="test-animated-detail" [attr.inert]="expanded ? null : ''">{{ item.name }}</span>
    </ng-template>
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
  public readonly rowOffset = signal(0);
  public readonly loading = signal(false);
  public readonly loadingMode = signal<'overlay' | 'skeleton'>('overlay');
  public readonly emptyMessage = signal('Không có dữ liệu');
  public readonly cellPlaceholder = signal('—');
  public readonly locale = signal('vi');
  public readonly caption = signal<string | undefined>('Bảng thử nghiệm');
  public readonly ariaLabel = signal<string | undefined>('Bảng dữ liệu mẫu');
  public readonly rowInteractive = signal(false);
  public readonly cardsBelow = signal<AppTableCardsBelow | undefined>(undefined);
  public readonly animateDetail = signal(false);
  public readonly expandedRowKey = signal<string | null>(null);
  public readonly expandedRowKeys = signal<ReadonlySet<string> | undefined>(undefined);

  public lastActionRow: TestRow | null = null;
  public readonly activatedRows: TestRow[] = [];
  public onAction(row: TestRow): void {
    this.lastActionRow = row;
  }

  /**
   * Records activations emitted by the shared row while handling cell interactions.
   * @param row - The activated record.
   */
  public onRowActivate(row: TestRow): void {
    this.activatedRows.push(row);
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

@Component({
  imports: [AppTableTextComponent, Tab, TabList, Tabs],
  template: `
    <p-tabs value="files">
      <p-tablist>
        <p-tab value="files">Files</p-tab>
        <p-tab value="lots">Lots</p-tab>
      </p-tablist>
    </p-tabs>
    <app-table-text value="A long contract attachment filename.pdf" />
  `,
})
class HoverWithTabsHostComponent {}

describe('AppTableComponent', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent, TwoInstancesHostComponent, HoverWithTabsHostComponent],
      providers: [provideTranslateService({ lang: 'en' })],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('continues to project the original single row expansion', () => {
    host.expandedRowKey.set('ROW-2');
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const details = root.querySelectorAll('.test-row-detail');
    expect(details).toHaveLength(1);
    expect(details[0].textContent?.trim()).toBe('ROW-2: Second Item');
  });

  it('projects each open row with its own record and preserves other rows when one closes', () => {
    host.expandedRowKey.set('obsolete');
    host.expandedRowKeys.set(new Set(['ROW-1', 'ROW-2']));
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const details = root.querySelectorAll('.test-row-detail');
    expect(Array.from(details, (detail) => detail.textContent?.trim())).toEqual([
      'ROW-1: First Item',
      'ROW-2: Second Item',
    ]);

    host.expandedRowKeys.set(new Set(['ROW-2']));
    fixture.detectChanges();
    expect(root.querySelectorAll('.test-row-detail')).toHaveLength(1);
    expect(root.querySelector('.test-row-detail')).toBe(details[1]);

    host.expandedRowKey.set('ROW-2');
    host.expandedRowKeys.set(new Set());
    fixture.detectChanges();
    expect(root.querySelector('.test-row-detail')).toBeNull();
  });

  it('keeps opted-in detail cells mounted while exposing the expanded state to their template', () => {
    const root: HTMLElement = fixture.nativeElement;
    host.animateDetail.set(true);
    host.expandedRowKeys.set(new Set(['ROW-1']));
    fixture.detectChanges();

    const details = root.querySelectorAll('.test-animated-detail');
    expect(details).toHaveLength(2);
    expect(details[0].hasAttribute('inert')).toBe(false);
    expect(details[1].hasAttribute('inert')).toBe(true);
    const detailCell = details[0].closest('td');
    if (!detailCell) throw new Error('Missing animated detail cell');
    expect(detailCell.colSpan).toBe(host.columns().length + 1);
    const detailStyle = getComputedStyle(detailCell);
    expect(detailStyle.paddingTop).toBe('0px');
    expect(detailStyle.borderBottomWidth).toBe('0px');
    expect(root.querySelector('.test-row-detail')).toBeNull();

    host.expandedRowKeys.set(new Set(['ROW-2']));
    fixture.detectChanges();
    expect(root.querySelector('.test-animated-detail')).toBe(details[0]);
    expect(details[0].hasAttribute('inert')).toBe(true);
    expect(details[1].hasAttribute('inert')).toBe(false);
  });

  it('renders all header columns with scope="col" and expected text', () => {
    const headers = fixture.debugElement.queryAll(By.css('th'));
    expect(headers.length).toBe(8);

    for (const th of headers) {
      expect(th.attributes['scope']).toBe('col');
      expect(th.classes['whitespace-nowrap']).toBe(true);
    }

    const headerTexts = headers.map((th) => {
      const el = th.nativeElement;
      return el instanceof HTMLElement ? el.textContent?.trim() : '';
    });
    expect(headerTexts).toEqual([
      'No.',
      'Code',
      'Name',
      'Amount',
      'Active',
      'Date',
      'Action',
      'Unprovided',
    ]);
    expect(headers[0].parent?.classes['[&>th]:py-[calc(0.375rem+4px)]']).toBe(true);
  });

  it('reactively translates only the ordinal header and keeps the underlying table label', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', { 'No.': 'STT', No: 'Không' });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('th.app-table-ordinal')?.textContent?.trim()).toBe('STT');
    expect(root.querySelector('table')?.getAttribute('aria-label')).toBe('Bảng dữ liệu mẫu');

    await firstValueFrom(translate.use('en'));
    await fixture.whenStable();
    expect(root.querySelector('th.app-table-ordinal')?.textContent?.trim()).toBe('No.');
  });

  it('numbers the visible page and retains its offset until replacement rows arrive', async () => {
    const root: HTMLElement = fixture.nativeElement;
    /** @returns {Array<string | undefined>} The ordinal text currently rendered in each row. */
    const ordinals = () =>
      Array.from(root.querySelectorAll('td.app-table-ordinal'), (cell) => cell.textContent?.trim());

    expect(ordinals()).toEqual(['1', '2']);
    host.rowOffset.set(24);
    await fixture.whenStable();
    expect(ordinals()).toEqual(['25', '26']);

    host.loading.set(true);
    host.rowOffset.set(50);
    await fixture.whenStable();
    expect(ordinals()).toEqual(['25', '26']);

    host.loading.set(false);
    await fixture.whenStable();
    expect(ordinals()).toEqual(['25', '26']);

    host.data.update((rows) => rows.slice().reverse());
    await fixture.whenStable();
    expect(ordinals()).toEqual(['51', '52']);
    const action = root.querySelector<HTMLButtonElement>('.test-action-btn');
    expect(action?.dataset['index']).toBe('0');
    action?.click();
    expect(host.lastActionRow?.code).toBe('ROW-2');

    host.rowOffset.set(0);
    await fixture.whenStable();
    expect(ordinals()).toEqual(['1', '2']);
  });

  it('applies logical alignment classes (text-start, text-center, text-end)', () => {
    const headers = fixture.debugElement.queryAll(By.css('th:not(.app-table-ordinal)'));
    expect(headers[0].classes['text-start']).toBe(true);
    expect(headers[2].classes['text-end']).toBe(true);
    expect(headers[3].classes['text-center']).toBe(true);

    const firstRowCells = fixture.debugElement.queryAll(
      By.css('tbody tr:first-child td:not(.app-table-ordinal)'),
    );
    expect(firstRowCells[0].classes['text-start']).toBe(true);
    expect(firstRowCells[2].classes['text-end']).toBe(true);
    expect(firstRowCells[3].classes['text-center']).toBe(true);
  });

  it('keeps the caption outside the labelled keyboard-scrollable table viewport', () => {
    const root: HTMLElement = fixture.nativeElement;
    const region = root.querySelector<HTMLElement>('[role="region"]');
    expect(region?.tabIndex).toBe(0);
    expect(region?.getAttribute('aria-label')).toBe('Bảng dữ liệu mẫu');
    expect(region?.querySelector('table')).toBe(root.querySelector('table'));
    expect(region?.contains(root.querySelector('.font-semibold'))).toBe(false);
    expect([...(region?.classList ?? [])]).toEqual(
      expect.arrayContaining(['app-table-viewport', 'overflow-auto', 'border-surface']),
    );
    expect(region?.querySelector('tbody td.whitespace-nowrap')).toBeInstanceOf(HTMLElement);
  });

  it('bounds a projected tag and reveals its full text only on overflow', async () => {
    host.columns.set([{ kind: 'custom', key: 'statusTag', name: 'Status' }]);
    host.data.update(([first, ...rest]) => [{ ...first, name: 'Đang diễn ra' }, ...rest]);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const label = root.querySelector<HTMLElement>('tbody p-tag [data-app-table-text]');
    if (!label) throw new Error('Projected tag text missing');
    expect(label.classList.contains('max-w-[clamp(8rem,45vw,16rem)]')).toBe(true);
    let width = 120;
    Object.defineProperties(label, {
      offsetWidth: { get: () => width },
      scrollWidth: { value: 120 },
    });
    label.dispatchEvent(new MouseEvent('mouseenter'));
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();

    width = 60;
    label.dispatchEvent(new MouseEvent('mouseenter'));
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe('Đang diễn ra');
    label.dispatchEvent(new MouseEvent('mouseleave'));
  });

  it('reveals full plain text only on measured overflow in default and projected cells', async () => {
    const longName = '<b>Long protocol or variety name</b>';
    host.columns.set([
      { kind: 'data', field: 'name', name: 'Name' },
      { kind: 'custom', key: 'extraCol', name: 'Projected name' },
      { kind: 'custom', key: 'actionCol', name: 'Action' },
    ]);
    host.data.update(([first, ...rest]) => [{ ...first, name: longName }, ...rest]);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const labels = root.querySelectorAll<HTMLElement>('tbody tr:first-child app-table-text span');
    expect(labels.length).toBe(2);
    for (const label of labels) {
      let availableWidth = 120;
      Object.defineProperties(label, {
        offsetWidth: { get: () => availableWidth },
        scrollWidth: { value: 120 },
      });
      expect(label.textContent?.trim()).toBe(longName);
      expect(label.classList.contains('truncate')).toBe(true);
      expect(label.classList.contains('max-w-[min(22rem,55vw)]')).toBe(true);
      label.dispatchEvent(new MouseEvent('mouseenter'));
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();

      availableWidth = 60;
      label.dispatchEvent(new MouseEvent('mouseenter'));
      const tooltip = document.body.querySelector('[role="tooltip"]');
      expect(tooltip?.parentElement).toBe(document.body);
      expect(tooltip?.textContent).toBe(longName);
      expect(tooltip?.querySelector('b')).toBeNull();

      label.dispatchEvent(new MouseEvent('mouseleave'));
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    }
    root.querySelector<HTMLButtonElement>('.test-action-btn')?.click();
    expect(host.lastActionRow?.name).toBe(longName);
  });

  it.each([
    { width: 320, expandedWidth: 367 },
    { width: 375, expandedWidth: 388 },
  ])(
    'bounds the full tooltip text to the $width viewport despite an expanded innerWidth',
    async ({ width, expandedWidth }) => {
      const clientWidth = vi
        .spyOn(document.documentElement, 'clientWidth', 'get')
        .mockReturnValue(width);
      onTestFinished(() => {
        clientWidth.mockRestore();
        vi.unstubAllGlobals();
      });
      vi.stubGlobal('innerWidth', expandedWidth);
      vi.stubGlobal('visualViewport', { width });

      host.columns.set([{ kind: 'data', field: 'name', name: 'Name', textSize: 'name' }]);
      const name = 'A long variety name '.repeat(8);
      host.data.update(([first, ...rest]) => [{ ...first, name }, ...rest]);
      await fixture.whenStable();

      const root: HTMLElement = fixture.nativeElement;
      const label = root.querySelector<HTMLElement>('tbody tr span[data-app-table-text]');
      expect(label).toBeInstanceOf(HTMLElement);
      if (!label) return;
      Object.defineProperties(label, { offsetWidth: { value: 60 }, scrollWidth: { value: 220 } });

      for (const event of [
        new MouseEvent('mouseenter'),
        new FocusEvent('focus'),
        new PointerEvent('click', { bubbles: true, pointerType: 'touch' }),
      ]) {
        label.dispatchEvent(event);
        const tooltip = document.body.querySelector<HTMLElement>('[role="tooltip"]');
        const text = tooltip?.querySelector<HTMLElement>('[data-pc-section="text"]');
        expect(tooltip?.parentElement).toBe(document.body);
        expect(text?.textContent).toBe(name);
        expect(text?.style.maxWidth).toBe(`min(18rem, ${width / 2}px)`);
        label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
      }
    },
  );

  it('exposes clipped text by focus or tap without taking over the row and link', async () => {
    host.columns.set([
      { kind: 'data', field: 'name', name: 'Note', textSize: 'note' },
      { kind: 'data', field: 'code', name: 'Code', textSize: 'code' },
      { kind: 'custom', key: 'linkedName', name: 'Details' },
    ]);
    host.rowInteractive.set(true);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const bodyRow = root.querySelector('tbody tr');
    const note = bodyRow?.querySelector<HTMLElement>('td:nth-child(2) span[data-app-table-text]');
    const code = bodyRow?.querySelector<HTMLElement>('td:nth-child(3) span[data-app-table-text]');
    const link = bodyRow?.querySelector('a');
    const linkText = link?.querySelector('span');
    expect(note).toBeInstanceOf(HTMLElement);
    expect(code).toBeInstanceOf(HTMLElement);
    expect(linkText).toBeInstanceOf(HTMLElement);
    if (!bodyRow || !note || !code || !link || !linkText) return;

    Object.defineProperties(note, { offsetWidth: { value: 60 }, scrollWidth: { value: 220 } });
    Object.defineProperties(code, { offsetWidth: { value: 40 }, scrollWidth: { value: 40 } });
    Object.defineProperties(linkText, {
      offsetWidth: { value: 40 },
      scrollWidth: { value: 220 },
    });
    const name = 'First line\n<b>Second line</b>';
    const record = { ...host.data()[0], name };
    host.data.set([record, ...host.data().slice(1)]);
    await fixture.whenStable();

    expect(note.classList.contains('max-w-[min(36rem,75vw)]')).toBe(true);
    expect(code.classList.contains('max-w-[min(20rem,70vw)]')).toBe(true);
    expect(note.tabIndex).toBe(0);
    expect(code.hasAttribute('tabindex')).toBe(false);
    expect(linkText.hasAttribute('tabindex')).toBe(false);
    expect(link.getAttribute('href')).toBe('#destination');
    expect(link.tabIndex).toBe(0);

    note.focus();
    const tooltip = document.body.querySelector('[role="tooltip"]');
    expect(tooltip?.textContent).toBe(name);
    expect(tooltip?.querySelector('b')).toBeNull();
    note.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    expect(document.activeElement).toBe(note);

    note.dispatchEvent(new Event('touchstart', { bubbles: true }));
    note.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerType: 'touch' }));
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe(name);
    expect(host.activatedRows).toEqual([]);

    code.dispatchEvent(new Event('touchstart', { bubbles: true }));
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    code.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerType: 'touch' }));
    note.click();
    bodyRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    bodyRow.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(host.activatedRows).toEqual([record, record, record, record]);
    link.addEventListener('click', (event) => event.preventDefault());
    linkText.click();
    expect(host.activatedRows).toHaveLength(4);
  });

  it('dismisses a hovered filename on Escape from a PrimeNG tab without changing tab navigation', async ({
    onTestFinished,
  }) => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      // PrimeNG TabList observes its dimensions, but jsdom does not implement layout observation.
      class TestResizeObserver implements ResizeObserver {
        observe = vi.fn<ResizeObserver['observe']>();
        unobserve = vi.fn<ResizeObserver['unobserve']>();
        disconnect = vi.fn<ResizeObserver['disconnect']>();
      }

      vi.stubGlobal('ResizeObserver', TestResizeObserver);
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });
    }

    const tabsFixture = TestBed.createComponent(HoverWithTabsHostComponent);
    await tabsFixture.whenStable();

    const labelElement = tabsFixture.debugElement.query(By.css('[data-app-table-text]'));
    const label: HTMLElement = labelElement.nativeElement;
    const tooltip = labelElement.injector.get(Tooltip);
    expect(tooltip).toBe(labelElement.injector.get(AppTableTextTooltip));
    Object.defineProperties(label, { offsetWidth: { value: 60 }, scrollWidth: { value: 220 } });

    const root: HTMLElement = tabsFixture.nativeElement;
    const [filesTab, lotsTab] = root.querySelectorAll<HTMLElement>('[role="tab"]');
    filesTab.focus();
    expect(document.activeElement).toBe(filesTab);

    const deactivate = vi.spyOn(tooltip, 'deactivate');
    label.dispatchEvent(new MouseEvent('mouseenter'));
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe(
      'A long contract attachment filename.pdf',
    );

    const escape = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    expect(filesTab.dispatchEvent(escape)).toBe(false);
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    expect(document.activeElement).toBe(filesTab);
    expect(filesTab.getAttribute('aria-selected')).toBe('true');
    expect(deactivate).toHaveBeenCalledTimes(1);

    filesTab.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
    );
    expect(document.activeElement).toBe(lotsTab);
    lotsTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(deactivate).toHaveBeenCalledTimes(1);

    label.dispatchEvent(new MouseEvent('mouseenter'));
    const dialogEscape = vi.fn();
    document.addEventListener('keydown', dialogEscape, { once: true });
    label.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(dialogEscape).not.toHaveBeenCalled();
    label.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(dialogEscape).toHaveBeenCalledOnce();
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    expect(deactivate).toHaveBeenCalledTimes(2);

    label.dispatchEvent(new MouseEvent('mouseenter'));
    expect(document.body.querySelector('[role="tooltip"]')).not.toBeNull();
    tabsFixture.destroy();
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(deactivate).toHaveBeenCalledTimes(2);
  });

  it.each(['focus from a link', 'hover after Escape'])(
    'keeps the clipped text tooltip through queued scroll on %s and dismisses it when the anchor moves',
    async (trigger) => {
      host.columns.set([
        { kind: 'data', field: 'name', name: 'Name', textSize: 'name' },
        { kind: 'custom', key: 'linkedName', name: 'Details' },
      ]);
      await fixture.whenStable();

      const root: HTMLElement = fixture.nativeElement;
      const viewport = root.querySelector<HTMLElement>('.app-table-viewport');
      const label = viewport?.querySelector<HTMLElement>('tbody tr span[data-app-table-text]');
      const link = viewport?.querySelector<HTMLAnchorElement>('tbody tr a');
      expect(viewport).toBeInstanceOf(HTMLElement);
      expect(label).toBeInstanceOf(HTMLElement);
      expect(link).toBeInstanceOf(HTMLAnchorElement);
      if (!viewport || !label || !link) return;

      viewport.style.overflow = 'auto';
      let left = -120;
      Object.defineProperties(label, {
        offsetWidth: { value: 60 },
        scrollWidth: { value: 220 },
        getBoundingClientRect: { value: () => new DOMRect(left, 80, 60, 20) },
      });
      const name = 'A long name that is clipped until the tooltip shows the full text';
      host.data.update(([first, ...rest]) => [{ ...first, name }, ...rest]);
      await fixture.whenStable();
      expect(label.tabIndex).toBe(0);

      if (trigger === 'focus from a link') {
        link.focus();
        expect(document.activeElement).toBe(link);
        // The browser has already changed the scroll position when focus is delivered.
        left = 140;
        label.focus();
      } else {
        label.focus();
        expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe(name);
        label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
        left = 140;
        label.dispatchEvent(new MouseEvent('mouseenter'));
      }

      expect(document.activeElement).toBe(label);
      const tooltip = document.body.querySelector('[role="tooltip"]');
      expect(tooltip?.textContent).toBe(name);
      viewport.dispatchEvent(new Event('scroll'));
      expect(document.body.querySelector('[role="tooltip"]')).toBe(tooltip);

      left = -120;
      viewport.dispatchEvent(new Event('scroll'));
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
      expect(document.activeElement).toBe(label);

      left = 140;
      viewport.dispatchEvent(new Event('scroll'));
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
      label.dispatchEvent(new MouseEvent('mouseenter'));
      expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe(name);

      label.blur();
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
      viewport.dispatchEvent(new Event('scroll'));
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
      label.dispatchEvent(new MouseEvent('mouseenter'));
      expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe(name);
      fixture.destroy();
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    },
  );

  it('combines base column class with custom headerClass and bodyClass styling', () => {
    const nameHeader = fixture.debugElement.queryAll(By.css('th:not(.app-table-ordinal)'))[1];
    expect(nameHeader.classes['base-col']).toBe(true);
    expect(nameHeader.classes['custom-h']).toBe(true);

    const dataCells = fixture.debugElement.queryAll(
      By.css('tbody tr:first-child td:not(.app-table-ordinal)'),
    );
    const nameCell = dataCells[1];
    expect(nameCell.classes['base-col']).toBe(true);
    expect(nameCell.classes['custom-b']).toBe(true);

    const amountCell = dataCells[2];
    expect(amountCell.classes['tabular-nums']).toBe(true);
    expect(amountCell.classes['text-end']).toBe(true);
  });

  it('renders formatted data cells including 0, boolean trueLabel/falseLabel, and date', () => {
    const rows = fixture.debugElement.queryAll(By.css('tbody tr'));
    expect(rows.length).toBe(2);

    // Row 1 assertions
    const r1Cells = rows[0].queryAll(By.css('td:not(.app-table-ordinal)'));
    expect(r1Cells[0].nativeElement.textContent.trim()).toBe('ROW-1');
    expect(r1Cells[1].nativeElement.textContent.trim()).toBe('First Item');
    expect(r1Cells[2].nativeElement.textContent.trim()).toBe('1.500');
    expect(r1Cells[3].nativeElement.textContent.trim()).toBe('Có');
    expect(r1Cells[4].nativeElement.textContent.trim()).toBe('26/10/2026');

    // Row 2 assertions: preserves 0 and false
    const r2Cells = rows[1].queryAll(By.css('td:not(.app-table-ordinal)'));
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
    const r1Cells = fixture.debugElement.queryAll(
      By.css('tbody tr:first-child td:not(.app-table-ordinal)'),
    );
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
    expect(emptyCell.attributes['colspan']).toBe('8');
    expect(emptyCell.nativeElement.textContent.trim()).toBe('Không có dữ liệu');
  });

  it('does not render empty message row when loading is true even if data is empty', () => {
    host.data.set([]);
    host.loading.set(true);
    fixture.detectChanges();

    const emptyRow = fixture.debugElement.query(By.css('tbody tr td[colspan]'));
    expect(emptyRow).toBeNull();
  });

  it('exposes the active loading layout and restores the natural table layout when ready', async () => {
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table');
    expect(table?.hasAttribute('data-loading-mode')).toBe(false);

    host.loading.set(true);
    await fixture.whenStable();
    expect(table?.getAttribute('data-loading-mode')).toBe('overlay');
    expect(table?.querySelector('.app-table-loading-mask')).toBeInstanceOf(HTMLElement);
    expect(table?.querySelectorAll('tbody tr')).toHaveLength(2);

    host.loadingMode.set('skeleton');
    await fixture.whenStable();
    expect(table?.getAttribute('data-loading-mode')).toBe('skeleton');
    expect(table?.querySelectorAll('tbody tr[aria-hidden="true"]')).toHaveLength(5);

    host.data.set([]);
    host.loading.set(false);
    await fixture.whenStable();
    expect(table?.hasAttribute('data-loading-mode')).toBe(false);
    expect(table?.querySelector('tbody td[colspan]')?.textContent?.trim()).toBe('Không có dữ liệu');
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
    const firstCellText = reorderedRowElements[0]
      .querySelector('td:not(.app-table-ordinal)')
      ?.textContent?.trim();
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
    expect(headers.length).toBe(3);
    expect(headers.map((h) => h.nativeElement.textContent.trim())).toEqual(['No.', 'Mã', 'Tên']);

    const cells = fixture.debugElement.queryAll(By.css('tbody tr:first-child td'));
    expect(cells.length).toBe(3);
  });

  it('leaves cells untouched unless the table opts in to cards', () => {
    const table = fixture.debugElement.query(By.css('app-table')).nativeElement;
    expect(table.hasAttribute('data-cards-below')).toBe(false);
    expect(table.querySelectorAll('[data-card-cell], [data-card-label], td[role]')).toHaveLength(0);
  });

  it('marks title, labelled fields and actions so narrow screens can stack a row as a card', () => {
    host.columns.set([
      { kind: 'data', field: 'code', name: 'Code', rowHeader: true },
      { kind: 'data', field: 'amount', name: 'Amount', type: 'number', align: 'end' },
      { kind: 'custom', key: 'actions', name: 'Actions', align: 'end' },
    ]);
    host.cardsBelow.set('lg');
    host.expandedRowKey.set('ROW-1');
    fixture.detectChanges();

    const table: HTMLElement = fixture.debugElement.query(By.css('app-table')).nativeElement;
    expect(table.getAttribute('data-cards-below')).toBe('lg');

    const row = table.querySelector('tbody tr');
    // Stacking changes the CSS display, which drops native table roles in some browsers.
    expect(row?.getAttribute('role')).toBe('row');
    const cells = [...(row?.children ?? [])].map((cell) => ({
      part: cell.getAttribute('data-card-cell'),
      label: cell.getAttribute('data-card-label'),
      role: cell.getAttribute('role'),
    }));
    expect(cells).toEqual([
      { part: 'ordinal', label: null, role: 'cell' },
      { part: 'title', label: null, role: 'rowheader' },
      { part: 'field', label: 'Amount', role: 'cell' },
      { part: 'actions', label: null, role: 'cell' },
    ]);
    expect(row?.nextElementSibling?.textContent).toContain('ROW-1: First Item');
  });

  it('labels card fields with the translated column name', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', { Amount: 'Số lượng' }, true);
    await firstValueFrom(translate.use('vi'));
    host.columns.set([
      { kind: 'data', field: 'code', name: 'Code' },
      { kind: 'data', field: 'amount', name: 'Amount', type: 'number', translateName: true },
    ]);
    host.cardsBelow.set('md');
    fixture.detectChanges();

    const field = fixture.debugElement.query(By.css('tbody [data-card-cell="field"]'));
    expect(field.nativeElement.getAttribute('data-card-label')).toBe('Số lượng');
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
