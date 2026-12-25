import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  input,
  linkedSignal,
  output,
  TemplateRef,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { AppTableTextComponent } from './app-table-text';
import { AppTableCellDirective } from './directives/table-cell.directive';
import {
  AppTableCardsBelow,
  AppTableCellContext,
  AppTableColumn,
  RowKeyFn,
  StringOrNumberPropertyKeys,
  TableAlign,
} from './models/table.model';
import {
  formatCellValue,
  getCellValue,
  getColumnKey,
  resolveBodyClasses,
  resolveCellAlignmentClass,
  resolveHeaderClasses,
  resolveRowKeyValue,
  validateColumnKeys,
} from './utils/table.util';

/**
 * Pure presentation table component wrapping PrimeNG p-table.
 * Supports strongly typed data and custom columns, custom cell templates with strict type inference,
 * locale-aware date/number formatting, WCAG AA accessibility attributes, and immutable data handling.
 */
@Component({
  selector: 'app-table',
  imports: [NgTemplateOutlet, Skeleton, TableModule, AppTableTextComponent, TranslatePipe],
  templateUrl: './app-table.html',
  styleUrl: './app-table.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block w-full min-w-0 max-w-full',
    '[attr.data-loading-mode]': 'loading() ? loadingMode() : null',
    '[attr.data-cards-below]': 'cardsBelow() ?? null',
  },
})
export class AppTableComponent<T> {
  /**
   * The list of column definitions configuration.
   */
  public readonly columns = input.required<readonly AppTableColumn<T>[]>();

  /**
   * The array of row records to render.
   */
  public readonly data = input.required<readonly T[]>();

  /**
   * Zero-based offset of the first row on the requested page. Unpaged tables start at zero.
   */
  public readonly rowOffset = input(0);

  /**
   * Property key or custom extractor function providing a unique string or number row identifier.
   */
  public readonly rowKey = input.required<StringOrNumberPropertyKeys<T> | RowKeyFn<T>>();

  /**
   * Whether the table is currently in a loading state.
   */
  public readonly loading = input<boolean>(false);

  /** How the body indicates a pending request. */
  public readonly loadingMode = input<'overlay' | 'skeleton'>('overlay');

  /** Accessible message displayed when the data array is empty.
   */
  public readonly emptyMessage = input<string>('—');

  /**
   * Placeholder displayed in cells when value is null, undefined, invalid, or type mismatch.
   */
  public readonly cellPlaceholder = input<string>('—');

  /**
   * Active locale code for date and number formatting (e.g. 'vi', 'en').
   */
  public readonly locale = input<string>('vi');

  /**
   * Optional visual caption rendered above the table header.
   */
  public readonly caption = input<string | undefined>(undefined);

  /**
   * Accessible name for screen readers applied to the native table element.
   */
  public readonly ariaLabel = input<string | undefined>(undefined);

  /** CSS classes for data rows, optionally derived from each record. */
  public readonly rowClass = input<string | ((row: T) => string)>('');

  /** Enables pointer and keyboard activation for data rows. */
  public readonly rowInteractive = input(false);

  /**
   * Table width under which each row is stacked as a card, so no column hides behind a sideways
   * scroll. The first column becomes the card title and a column keyed `actions` its footer.
   * Unset keeps the scrolling table at every width.
   */
  public readonly cardsBelow = input<AppTableCardsBelow>();

  /** Emits the activated record without consuming events from nested controls. */
  public readonly rowActivate = output<T>();

  /** Accessible custom header content, identified by the column key. */
  public readonly headerTemplate = input<TemplateRef<{ $implicit: string }> | undefined>(undefined);

  /** Supplies a full-width section label for rows used to divide a table into sections. */
  public readonly sectionLabel = input<((row: T) => string | undefined) | undefined>(undefined);

  /** Identifies the row whose projected detail should be displayed beneath it. */
  public readonly expandedRowKey = input<string | number | null>(null);

  /** When supplied, controls every open row and takes precedence over the single key. */
  public readonly expandedRowKeys = input<ReadonlySet<string | number>>();

  /** Projected detail with the record available as its implicit and named row context. */
  public readonly rowDetailTemplate = input<TemplateRef<unknown>>();

  /** Supplies a flush detail cell that stays mounted so the consumer can animate both directions. */
  public readonly animatedRowDetailTemplate =
    input<TemplateRef<{ $implicit: T; expanded: boolean }>>();

  /** CSS classes retained on the empty message cell. */
  public readonly emptyCellClass = input('');

  protected readonly columnCount = computed(() => this.validatedColumns().length + 1);

  /**
   * Projected custom cell templates declared by the parent.
   */
  protected readonly cellDirectives = contentChildren(AppTableCellDirective<T>);

  /**
   * Validated list of columns ensuring all column keys are strictly unique.
   */
  protected readonly validatedColumns = computed(() => {
    const cols = this.columns();
    validateColumnKeys(cols);
    return cols;
  });

  /**
   * Map of unique column keys to their custom cell TemplateRef instances (first-wins policy).
   */
  protected readonly templateMap = computed(() => {
    const map = new Map<string, TemplateRef<AppTableCellContext<T>>>();
    for (const dir of this.cellDirectives()) {
      const key = dir.appTableCell();
      if (!map.has(key)) {
        map.set(key, dir.templateRef);
      }
    }
    return map;
  });

  /** Whether placeholder rows replace the entire body. */
  protected readonly showingSkeleton = computed(
    () => this.loading() && this.loadingMode() === 'skeleton',
  );

  /** Stable keys for placeholder rows. */
  protected readonly skeletonRows = [0, 1, 2, 3, 4] as const;

  /**
   * Immutable shallow copy of data passed to PrimeNG p-table to prevent mutation.
   */
  protected readonly dataCopy = computed(() => (this.showingSkeleton() ? [] : this.data().slice()));

  /** One-based row numbers for tables that also contain section headings. */
  protected readonly dataRowNumbers = computed(() => {
    const labelFor = this.sectionLabel();
    if (!labelFor) return undefined;

    let ordinal = 0;
    return this.dataCopy().map((row) => {
      if (!labelFor(row)) ordinal++;
      return ordinal;
    });
  });

  /**
   * Keeps the previous page's ordinals during a reload that still displays its rows.
   */
  protected readonly displayedRowOffset = linkedSignal({
    source: () => ({ data: this.data(), loading: this.loading(), offset: this.rowOffset() }),
    computation: (page, previous) =>
      previous?.source.data === page.data && (page.loading || previous.source.loading)
        ? previous.value
        : page.offset,
  });

  /**
   * Property dataKey passed to PrimeNG only when rowKey is a string property key.
   */
  protected readonly resolvedDataKey = computed(() => {
    const key = this.rowKey();
    return typeof key === 'string' ? key : undefined;
  });

  /**
   * Effective non-empty accessible name applied to the native table element.
   * Prioritizes trimmed non-empty ariaLabel, then trimmed non-empty caption.
   * Throws a descriptive configuration error if neither is provided.
   */
  protected readonly effectiveAriaLabel = computed(() => {
    const aria = this.ariaLabel();
    if (aria !== undefined && aria.trim().length > 0) {
      return aria.trim();
    }
    const cap = this.caption();
    if (cap !== undefined && cap.trim().length > 0) {
      return cap.trim();
    }
    throw new Error(
      '[AppTable] Accessible name is required. Provide a non-empty "ariaLabel" or "caption" for screen reader accessibility.',
    );
  });

  /**
   * PrimeNG passthrough configuration for the table and its keyboard-scrollable viewport.
   */
  protected readonly tablePt = computed(() => ({
    mask: { class: 'app-table-loading-mask' },
    tableContainer: {
      class:
        'app-table-viewport @container w-full min-w-0 max-w-full overflow-auto rounded-lg border border-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
      tabindex: 0,
      role: 'region',
      'aria-label': this.effectiveAriaLabel(),
    },
    table: {
      'aria-busy': this.loading() ? 'true' : 'false',
      'aria-label': this.effectiveAriaLabel(),
    },
  }));

  /**
   * rowTrackBy adapter function optimizing DOM row node identity based on rowKey.
   */
  protected readonly rowTrackBy = (index: number, item: T): string | number =>
    resolveRowKeyValue(item, this.rowKey());

  /**
   * Checks which detail template should be rendered under the row.
   * @param row - The record rendered directly above the detail.
   * @returns {boolean} Whether the consumer expanded the record.
   */
  protected isRowExpanded(row: T): boolean {
    const key = resolveRowKeyValue(row, this.rowKey());
    const keys = this.expandedRowKeys();
    return keys ? keys.has(key) : this.expandedRowKey() === key;
  }

  /**
   * Returns the unique string key for a column definition.
   *
   * @param col - The column definition.
   * @returns Column key string.
   */
  protected getColumnKey(col: AppTableColumn<T>): string {
    return getColumnKey(col);
  }

  /**
   * Resolves CSS logical alignment class for a column.
   *
   * @param align - The column alignment option.
   * @returns CSS class string.
   */
  protected resolveAlignClass(align?: TableAlign): string {
    return resolveCellAlignmentClass(align);
  }

  /**
   * Resolves complete header classes combining column class, headerClass, and alignment.
   *
   * @param col - The column definition.
   * @returns Merged class string.
   */
  protected resolveHeaderClasses(col: AppTableColumn<T>): string {
    return resolveHeaderClasses(col);
  }

  /**
   * Resolves complete body classes combining column class, bodyClass, tabular-nums for numbers, and alignment.
   *
   * @param col - The column definition.
   * @returns Merged class string.
   */
  protected resolveBodyClasses(col: AppTableColumn<T>): string {
    return resolveBodyClasses(col);
  }

  /**
   * Retrieves custom cell template for a column if registered.
   *
   * @param col - The column definition.
   * @returns TemplateRef or undefined.
   */
  protected getCustomTemplate(
    col: AppTableColumn<T>,
  ): TemplateRef<AppTableCellContext<T>> | undefined {
    return this.templateMap().get(
      col.kind === 'custom' ? (col.cellTemplateKey ?? col.key) : getColumnKey(col),
    );
  }

  /**
   * Places a cell inside the stacked card shown on narrow screens.
   * @param col - The column definition.
   * @param first - Whether the column is the first one.
   * @returns {'title' | 'field' | 'actions' | null} The card part, or null when the table never stacks.
   */
  protected cardCell(col: AppTableColumn<T>, first: boolean): 'title' | 'field' | 'actions' | null {
    if (!this.cardsBelow()) return null;
    if (first) return 'title';
    return getColumnKey(col) === 'actions' ? 'actions' : 'field';
  }

  /**
   * Resolves the configured row classes for a record.
   * @param row - The row being rendered.
   * @returns {string} CSS classes.
   */
  protected resolveRowClass(row: T): string {
    const className = this.rowClass();
    return typeof className === 'function' ? className(row) : className;
  }

  /**
   * Opens a row when a pointer click does not belong to a nested interactive control.
   * @param event - The original pointer click.
   * @param row - The record to activate.
   */
  protected onRowClick(event: MouseEvent, row: T): void {
    const interactiveSelector =
      'button, a[href], input, select, textarea, label, summary, [contenteditable], [role="button"], [role="link"], [tabindex]:not([data-app-table-text]), [data-app-table-ignore-row]';
    const control =
      event.target instanceof Element ? event.target.closest(interactiveSelector) : null;
    if (
      this.rowInteractive() &&
      !event.defaultPrevented &&
      (!control || control === event.currentTarget)
    ) {
      this.rowActivate.emit(row);
    }
  }

  /**
   * Activates a focused row with Enter or Space without intercepting controls inside it.
   * @param event - The keyboard event dispatched to the row.
   * @param row - The record to activate.
   */
  protected onRowKeydown(event: KeyboardEvent, row: T): void {
    if (
      this.rowInteractive() &&
      event.target === event.currentTarget &&
      !event.defaultPrevented &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault();
      if (!event.repeat) {
        this.rowActivate.emit(row);
      }
    }
  }

  /**
   * Constructs the strongly typed template context for a custom cell.
   *
   * @param row - The row data item.
   * @param col - The column definition.
   * @param index - The row index.
   * @returns The typed cell context object.
   */
  protected createCellContext(
    row: T,
    col: AppTableColumn<T>,
    index: number,
  ): AppTableCellContext<T> {
    return {
      $implicit: row,
      row,
      value: getCellValue(row, col),
      col,
      index,
    };
  }

  /**
   * Formats a data cell value for default display.
   *
   * @param row - The row data item.
   * @param col - The column definition.
   * @returns The formatted cell string.
   */
  protected formatCell(row: T, col: AppTableColumn<T>): string {
    return formatCellValue(getCellValue(row, col), col, this.locale(), this.cellPlaceholder());
  }
}
