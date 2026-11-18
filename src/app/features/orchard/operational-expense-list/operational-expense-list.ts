import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { merge, startWith, switchMap } from 'rxjs';
import { OperationalExpenseDto } from '@api/models/operational-expense-dto';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FILTER_MAX_DATE,
  EXPENSE_FILTER_MIN_DATE,
  OPERATIONAL_EXPENSE_DEFAULT_FILTER,
} from '../constants/operational-expense.constants';
import { ExpenseLinkLabel, OperationalExpenseFilter } from '../models/operational-expense.model';
import { OperationalExpenseDetail } from '../operational-expense-detail/operational-expense-detail';
import { OperationalExpenseDialog } from '../operational-expense-dialog/operational-expense-dialog';
import { OperationalExpenseService } from '../services/operational-expense.service';
import { expenseLinkLabel, formatDateOnly } from '../utils/operational-expense.util';

const COLUMN_KEYS = [
  'Expense date',
  'Expense category',
  'Expense amount',
  'Link',
  'Note',
  'Actions',
] as const;

/**
 * Composite view state for the operational expense list view.
 */
export type OperationalExpenseListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'listError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * Lists direct operational expenses of the orchard with filtering and pagination.
 */
@Component({
  selector: 'app-operational-expense-list',
  imports: [
    DecimalPipe,
    TranslatePipe,
    Button,
    Message,
    Skeleton,
    Tag,
    AppFilterComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    OperationalExpenseDialog,
    OperationalExpenseDetail,
  ],
  templateUrl: './operational-expense-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperationalExpenseList implements OnInit {
  protected readonly service = inject(OperationalExpenseService);
  private readonly translate = inject(TranslateService);

  protected readonly filterComponent = viewChild(AppFilterComponent);

  protected readonly createVisible = signal(false);
  protected readonly selectedExpenseId = signal<string | null>(null);
  protected readonly detailVisible = signal(false);

  protected readonly categoryLabels = EXPENSE_CATEGORY_LABELS;
  protected readonly amountPattern = '{{amount}} đ';
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  protected readonly filterFields: readonly FilterField[] = [
    {
      type: 'select',
      key: 'category',
      labelKey: 'Expense category',
      placeholderKey: 'All',
      showClear: true,
      options: EXPENSE_CATEGORIES.map((c) => ({
        labelKey: EXPENSE_CATEGORY_LABELS[c],
        value: c,
      })),
    },
    {
      type: 'date-range',
      key: 'expenseDate',
      labelKey: 'Expense date',
      showClear: true,
      allowPartial: true,
      minDate: EXPENSE_FILTER_MIN_DATE,
      maxDate: EXPENSE_FILTER_MAX_DATE,
    },
  ];

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<OperationalExpenseDto>[]>(() => {
    const labels = this.columnLabels();
    return [
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Expense date'),
        key: 'expenseDate',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Expense category'),
        key: 'category',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Expense amount'),
        key: 'amount',
        align: 'end',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Link'),
        key: 'link',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Note'),
        key: 'note',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Actions'),
        key: 'actions',
        align: 'end',
      },
    ];
  });

  protected readonly isFilterActive = computed<boolean>(() => {
    const current = this.service.filter();
    return current.category !== null || current.fromDate !== null || current.toDate !== null;
  });

  protected readonly viewState = computed<OperationalExpenseListViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'loading' || orchard === 'idle') {
      return 'loading';
    }
    if (orchard === 'noOrchard') {
      return 'noOrchard';
    }
    if (orchard === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchard === 'error') {
      return 'orchardError';
    }

    if (this.service.loadError() !== null) {
      return 'listError';
    }
    if (this.service.loading() && this.service.items().length === 0) {
      return 'loading';
    }
    if (this.service.items().length === 0) {
      return this.isFilterActive() ? 'emptyFiltered' : 'empty';
    }
    return 'data';
  });

  /**
   * Initializes the operational expense service to load the orchard context and initial expenses.
   *
   * @returns {void}
   */
  ngOnInit(): void {
    void this.service.init();
  }

  /**
   * Opens the operational expense creation dialog.
   *
   * @returns {void}
   */
  protected openCreate(): void {
    this.createVisible.set(true);
  }

  /**
   * Selects an operational expense and opens its detail dialog.
   *
   * @param row - The operational expense item to display.
   * @returns {void}
   */
  protected openDetail(row: OperationalExpenseDto): void {
    this.selectedExpenseId.set(row.id);
    this.detailVisible.set(true);
  }

  /**
   * Reloads the operational expense list when an expense record is reported gone.
   *
   * @returns {void}
   */
  protected onExpenseGone(): void {
    void this.service.load();
  }

  /**
   * Formats a raw calendar date string for table display.
   *
   * @param value - The ISO calendar date string (yyyy-MM-dd).
   * @returns {string} The formatted dd/MM/yyyy date string.
   */
  protected dateOf(value: string): string {
    return formatDateOnly(value);
  }

  /**
   * Resolves the linked target label parts for an expense row.
   *
   * @param row - The operational expense row.
   * @returns {ExpenseLinkLabel | null} The formatted link label parts, or null if unlinked.
   */
  protected linkOf(row: OperationalExpenseDto): ExpenseLinkLabel | null {
    return expenseLinkLabel(row);
  }

  /**
   * Resolves a translated column label from a dictionary object with safe fallbacks.
   *
   * @param labels - Translation dictionary object or unknown emission.
   * @param key - The dictionary key to resolve.
   * @returns {string} The resolved translated string or the original key.
   */
  private labelFor(labels: unknown, key: string): string {
    if (this.isRecord(labels) && Object.prototype.hasOwnProperty.call(labels, key)) {
      const value = labels[key];
      if (typeof value === 'string') {
        return value;
      }
    }
    return key;
  }

  /**
   * Type guard checking whether an unknown value is a non-null object record.
   *
   * @param value - The value to inspect.
   * @returns {boolean} True if value is an object record.
   */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /**
   * Normalizes filter component form values into domain filter parameters.
   *
   * @param values - Form values emitted by the filter component.
   * @returns {OperationalExpenseFilter} Normalized operational expense filter.
   */
  private toFilter(values: FilterValues): OperationalExpenseFilter {
    const rawCategory = values['category'];
    const category = EXPENSE_CATEGORIES.find((c) => c === rawCategory) ?? null;

    const rawDate = values['expenseDate'];
    let fromDate: string | null = null;
    let toDate: string | null = null;
    if (Array.isArray(rawDate) && rawDate.length >= 2) {
      const start = rawDate[0];
      const end = rawDate[1];
      fromDate = typeof start === 'string' ? start : null;
      toDate = typeof end === 'string' ? end : null;
    }

    return {
      category,
      fromDate,
      toDate,
    };
  }

  /**
   * Handles filter application from the filter component and updates the list.
   *
   * @param payload - Applied filter payload containing raw form values.
   * @returns {void}
   */
  protected onFilterApply(payload: FilterApplyPayload): void {
    void this.service.setFilter(this.toFilter(payload.values));
  }

  /**
   * Resets filters back to default filter settings and reloads the first page.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    void this.service.setFilter(OPERATIONAL_EXPENSE_DEFAULT_FILTER);
  }

  /**
   * Clears active filters by invoking component reset or falling back to default reset.
   *
   * @returns {void}
   */
  protected onClearFilters(): void {
    const filterComp = this.filterComponent();
    if (filterComp !== undefined) {
      filterComp.onReset();
    } else {
      this.onFilterReset();
    }
  }

  /**
   * Forwards pagination navigation events to the operational expense service.
   *
   * @param event - Standardized pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    void this.service.setPage(event);
  }

  /**
   * Retries loading the operational expense list after a load failure.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    void this.service.load();
  }

  /**
   * Retries loading the orchard context following an initialization failure.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.service.retryContext();
  }
}
