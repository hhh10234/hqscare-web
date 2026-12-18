import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { merge, startWith, switchMap } from 'rxjs';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Paginator, PaginatorState } from 'primeng/paginator';
import { Tag } from 'primeng/tag';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  MOVEMENT_PAGE_SIZE,
  MOVEMENT_TOOL_STATUS_LABELS,
  MOVEMENT_TYPE_LABELS,
  MOVEMENT_TYPE_SEVERITY,
  movementDateMax,
  movementDateMin,
} from '../constants/inventory-movement.constants';
import { MovementDateRange, MovementRow } from '../models/inventory-movement.model';
import { InventoryMovementService } from '../services/inventory-movement.service';

const COLUMN_KEYS = [
  'Time',
  'Movement type',
  'Change',
  'Unit price',
  'Amount',
  'Source / reason',
  'Note',
] as const;

/**
 * Dialog displaying inventory movement history with date filtering and pagination (UC-073).
 */
@Component({
  selector: 'app-inventory-movement-history-dialog',
  imports: [
    AppFilterComponent,
    DatePipe,
    DecimalPipe,
    TranslatePipe,
    Button,
    Dialog,
    Message,
    Paginator,
    Tag,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
  ],
  providers: [InventoryMovementService],
  templateUrl: './inventory-movement-history-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryMovementHistoryDialog {
  protected readonly service = inject(InventoryMovementService);
  private readonly translate = inject(TranslateService);

  readonly visible = model<boolean>(false);
  readonly item = input<InventoryItemDto | null>(null);
  readonly itemGone = output<void>();

  protected readonly pageSize = MOVEMENT_PAGE_SIZE;
  protected readonly minDate = movementDateMin();
  protected readonly maxDate = movementDateMax();
  protected readonly typeLabels = MOVEMENT_TYPE_LABELS;
  protected readonly typeSeverity = MOVEMENT_TYPE_SEVERITY;
  protected readonly poolLabels = MOVEMENT_TOOL_STATUS_LABELS;
  protected readonly headerTitleKey = 'Movement history: {{name}}';
  protected readonly unitKey = 'Unit: {{unit}}';
  protected readonly poolChangeKey = '{{from}} → {{to}}';
  protected readonly packagesKey = 'Packages: {{count}}';
  protected readonly amountPattern = '{{amount}} đ';
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly filterInitialValues = signal<FilterValues>({ fromDate: null, toDate: null });
  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const errors = this.service.fieldErrors();
    const minDate = formatLocalDate(this.minDate) ?? undefined;
    const maxDate = formatLocalDate(this.maxDate) ?? undefined;
    return [
      {
        type: 'date',
        key: 'fromDate',
        inputId: 'movementFromDate',
        labelKey: 'From date',
        placeholderKey: 'Select start date',
        minDate,
        maxDate,
        invalidDateMessageKey: 'Invalid date.',
        externalErrorId: errors.fromDate ? 'movementFromDate-error' : undefined,
      },
      {
        type: 'date',
        key: 'toDate',
        inputId: 'movementToDate',
        labelKey: 'To date',
        placeholderKey: 'Select end date',
        minDate,
        maxDate,
        invalidDateMessageKey: 'Invalid date.',
        externalErrorId: errors.toDate ? 'movementToDate-error' : undefined,
      },
    ];
  });

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  protected readonly columns = computed<readonly AppTableColumn<MovementRow>[]>(() => {
    const labels = this.columnLabels();
    return [
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Time'),
        key: 'time',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Movement type'),
        key: 'type',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Change'),
        key: 'change',
        align: 'end',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Unit price'),
        key: 'unitPrice',
        align: 'end',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Amount'),
        key: 'amount',
        align: 'end',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Source / reason'),
        key: 'source',
      },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Note'),
        key: 'note',
      },
    ];
  });

  /**
   * Resets dialog filters and service state, then initiates initial page load without dates.
   * @returns {Promise<void>} Resolves when the load completes.
   */
  protected onShow(): Promise<void> {
    this.filterInitialValues.set({ fromDate: null, toDate: null });
    this.service.reset();
    return this.run({ fromDate: null, toDate: null }, 0);
  }

  /**
   * Applies the selected dates to the first movement page.
   * @param event - Values submitted by the shared filter.
   * @returns {Promise<void>} Resolves when the load completes.
   */
  protected apply({ values }: FilterApplyPayload): Promise<void> {
    return this.run(
      {
        fromDate: parseLocalDate(
          typeof values['fromDate'] === 'string' ? values['fromDate'] : null,
        ),
        toDate: parseLocalDate(typeof values['toDate'] === 'string' ? values['toDate'] : null),
      },
      0,
    );
  }

  /**
   * Resets the filter form to empty dates and reloads page 0.
   * @returns {Promise<void>} Resolves when the reload completes.
   */
  protected clearFilter(): Promise<void> {
    this.filterInitialValues.set({ fromDate: null, toDate: null });
    return this.run({ fromDate: null, toDate: null }, 0);
  }

  /**
   * Retries loading the movement history using the last applied date range and page index.
   * @returns {Promise<void>} Resolves when the retry completes.
   */
  protected retry(): Promise<void> {
    return this.run(this.service.appliedRange(), this.service.pageIndex());
  }

  /**
   * Handles paginator page changes while maintaining the previously applied date range filter.
   * @param event - Paginator event containing pagination state.
   * @returns {Promise<void>} Resolves when the page change load completes.
   */
  protected onPageChange(event: PaginatorState): Promise<void> {
    const pageIndex = Math.floor((event.first ?? 0) / MOVEMENT_PAGE_SIZE);
    return this.run(this.service.appliedRange(), pageIndex);
  }

  /**
   * Formats sign prefix for quantity changes based on movement direction.
   * @param row - Movement row being rendered.
   * @returns {string} Plus sign for in, minus sign for out, or empty string for neutral.
   */
  protected signFor(row: MovementRow): string {
    if (row.direction === 'in') {
      return '+';
    }
    if (row.direction === 'out') {
      return '−';
    }
    return '';
  }

  /**
   * Invokes the movement service to load a specific page within a date range.
   * Emits itemGone and closes the dialog when the item is no longer found.
   * @param range - Date range filter to query.
   * @param pageIndex - Zero-based page index to retrieve.
   * @returns {Promise<void>} Resolves when the load request finishes.
   */
  private async run(range: MovementDateRange, pageIndex: number): Promise<void> {
    const item = this.item();
    if (item === null) {
      return;
    }
    await this.service.load(item.id, range, pageIndex);
    if (this.service.gone() !== null) {
      this.visible.set(false);
      this.itemGone.emit();
    }
  }

  /**
   * Looks up the translated column label for a known column key.
   * @param labels - Dictionary of translations emitted by TranslateService.
   * @param key - Known column translation key.
   * @returns {string} Translated column label or fallback key.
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
   * Checks whether an unknown value is a non-null dictionary object.
   * @param value - Value to inspect.
   * @returns {boolean} True if the value is an object record.
   */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
