import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import {
  controlError,
  featureError,
  resolveValidationControl,
} from '@core/http/utils/form-error.util';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import {
  RECEIPT_VALUE_MAX,
  STOCK_ADJUSTMENT_REASONS,
  STOCK_ADJUSTMENT_REASON_LABELS,
} from '@core/inventory/constants/stock-movement.constants';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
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
import { Tooltip } from 'primeng/tooltip';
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
import { InventoryMovementService, RECEIPT_REFRESH } from '../services/inventory-movement.service';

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
    ReactiveFormsModule,
    InputText,
    AppFilterComponent,
    DatePipe,
    DecimalPipe,
    TranslatePipe,
    Button,
    Dialog,
    ModalFocus,
    Message,
    Paginator,
    Tag,
    Tooltip,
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

  private readonly refresh = inject(RECEIPT_REFRESH, { optional: true });
  private readonly toast = inject(ModalActionToastService);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly reasons = STOCK_ADJUSTMENT_REASONS;
  protected readonly reasonLabels = STOCK_ADJUSTMENT_REASON_LABELS;
  protected readonly controlError = controlError;
  protected readonly receipt = signal<{ item: InventoryItemDto; row: MovementRow } | null>(null);
  protected readonly saving = signal(false);
  protected readonly hoveredAction = signal<Button | null>(null);
  protected readonly stale = signal(false);
  private readonly locked = signal(new Set<string>());
  protected readonly correction = new FormGroup({
    packagePrice: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.max(RECEIPT_VALUE_MAX),
        decimalValidator({ scale: 4, allowZero: false }),
      ],
    }),
    reason: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  /**
   * Resolves the recorded package price from the original amount and package count.
   * @param row - Original purchase row.
   * @returns {number | null} Original price or null for incomplete receipts.
   */
  protected originalPrice(row: MovementRow): number | null {
    return row.amount && row.amount > 0 && row.packageQuantity && row.packageQuantity > 0
      ? Number((row.amount / row.packageQuantity).toFixed(4))
      : null;
  }

  /**
   * Checks that a row belongs to the active owner's private material receipts.
   * @param row - Displayed movement.
   * @returns {boolean} Whether price correction is available.
   */
  protected canCorrect(row: MovementRow): boolean {
    const item = this.item();
    return (
      !!this.refresh &&
      this.visible() &&
      !this.service.loading() &&
      !!item &&
      item.itemType === 'ConsumableMaterial' &&
      item.status === 'Active' &&
      isRecordId(item.id) &&
      isRecordId(item.orchardId) &&
      this.service.owns(item.orchardId) &&
      /^[A-Za-z0-9+/]{10}[AEIMQUYcgkosw048]=$/.test(item.rowVersion) &&
      row.type === 'Receipt' &&
      isRecordId(row.id) &&
      this.originalPrice(row) !== null &&
      this.service.movement(row.id)?.sourceType === 'PrivatePurchase' &&
      !this.locked().has(row.id) &&
      !this.service.corrected().has(row.id)
    );
  }

  /**
   * Captures the exact item version and original receipt shown for confirmation.
   * @param row - Selected receipt.
   */
  protected beginCorrection(row: MovementRow): void {
    const item = this.item();
    if (!item || this.saving() || !this.canCorrect(row)) return;
    this.correction.reset();
    this.stale.set(false);
    this.receipt.set({ item, row });
  }

  /** Returns focus to the first editable invalid receipt field after rendering. */
  private focusCorrectionError(): void {
    const target = this.receipt();
    afterNextRender(
      () => {
        if (!target || this.receipt() !== target || this.saving() || this.stale()) return;
        const { packagePrice, reason } = this.correction.controls;
        if (packagePrice.invalid) document.getElementById('correct-price')?.focus();
        else if (reason.invalid) document.getElementById('correct-price-reason')?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Reloads stale inventory and history only on explicit dismissal. */
  protected cancelCorrection(): void {
    if (this.saving()) return;
    const target = this.receipt();
    this.receipt.set(null);
    if (target && this.stale() && this.service.owns(target.item.orchardId)) {
      this.refresh?.(target.item.id);
      void this.retry();
    }
  }

  /**
   * Submits the displayed price once and shows the newest history page.
   * @returns {Promise<void>} Resolves after the correction and history refresh.
   */
  protected async submitCorrection(): Promise<void> {
    const target = this.receipt();
    if (!target || this.saving() || this.stale() || !this.canCorrect(target.row)) return;
    const { item, row } = target;
    if (this.item() !== item || !this.service.rows().includes(row)) {
      this.stale.set(true);
      return;
    }
    this.correction.markAllAsTouched();
    const value = this.correction.getRawValue();
    const packagePrice = parseDecimal(value.packagePrice);
    if (this.correction.controls.packagePrice.valid && packagePrice === this.originalPrice(row)) {
      this.correction.controls.packagePrice.setErrors({ unchanged: true });
    }
    if (
      this.correction.invalid ||
      packagePrice === null ||
      !this.reasons.some((reason) => reason === value.reason)
    ) {
      this.focusCorrectionError();
      return;
    }
    /** @returns {boolean} Whether this history still owns the response. */
    const owns = (): boolean =>
      !this.destroy.destroyed &&
      this.visible() &&
      this.item()?.id === item.id &&
      this.service.owns(item.orchardId);
    this.saving.set(true);
    try {
      await this.service.correctPrice({
        orchardId: item.orchardId,
        itemId: item.id,
        receiptId: row.id,
        body: { packagePrice, reason: value.reason, rowVersion: item.rowVersion },
      });
      if (!owns()) return;
      this.locked.update((ids) => new Set(ids).add(row.id));
      this.receipt.set(null);
      this.toast.show({ key: 'Receipt price corrected.', severity: 'success', owns });
      this.refresh?.(item.id);
      this.filterInitialValues.set({ fromDate: null, toDate: null });
      const page = this.service.filtered()
        ? 0
        : Math.floor(this.service.totalCount() / this.pageSize);
      await this.run({ fromDate: null, toDate: null }, page);
      const last = Math.ceil(this.service.totalCount() / this.pageSize) - 1;
      if (owns() && !this.service.error() && last > page) {
        await this.run({ fromDate: null, toDate: null }, last);
      }
    } catch (error: unknown) {
      if (!owns() || this.receipt() !== target) return;
      const failure = featureError(error);
      if (!failure) return;
      const fields = Object.entries(failure.fields);
      let toast = !fields.length || failure.hasUnmapped || failure.status !== 400;
      if (failure.status === 400) {
        for (const [field, key] of fields) {
          const control = resolveValidationControl(this.correction, field);
          if (control) control.setErrors({ server: key });
          else toast = true;
        }
      }
      this.stale.set(failure.status !== 400 || failure.conflict || !!failure.fields['rowVersion']);
      if (
        extractProblemDetails(error)?.errorCode ===
        API_ERROR_CODES.InventoryItem_ReceiptCorrectionLocked
      ) {
        this.locked.update((ids) => new Set(ids).add(row.id));
        this.stale.set(true);
        this.toast.show({
          key: 'This receipt cannot be corrected again or its stock history prevents a price change.',
          owns,
        });
      } else if (toast) {
        this.toast.show({ key: failure.key, owns });
      }
      if (!this.stale() && this.correction.invalid) this.focusCorrectionError();
    } finally {
      this.saving.set(false);
    }
  }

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
    this.receipt.set(null);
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
