import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  input,
  TemplateRef,
} from '@angular/core';
import { TableModule } from 'primeng/table';
import { AppTableCellDirective } from './directives/table-cell.directive';
import {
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
  imports: [NgTemplateOutlet, TableModule],
  templateUrl: './app-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
   * Property key or custom extractor function providing a unique string or number row identifier.
   */
  public readonly rowKey = input.required<StringOrNumberPropertyKeys<T> | RowKeyFn<T>>();

  /**
   * Whether the table is currently in a loading state.
   */
  public readonly loading = input<boolean>(false);

  /**
   * Accessible message displayed when the data array is empty.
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

  /**
   * Immutable shallow copy of data passed to PrimeNG p-table to prevent mutation.
   */
  protected readonly dataCopy = computed(() => this.data().slice());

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
   * PrimeNG passthrough configuration attaching aria-label to the native table element.
   */
  protected readonly tablePt = computed(() => ({
    table: {
      'aria-label': this.effectiveAriaLabel(),
    },
  }));

  /**
   * rowTrackBy adapter function optimizing DOM row node identity based on rowKey.
   */
  protected readonly rowTrackBy = (index: number, item: T): string | number =>
    resolveRowKeyValue(item, this.rowKey());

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
    return this.templateMap().get(getColumnKey(col));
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
