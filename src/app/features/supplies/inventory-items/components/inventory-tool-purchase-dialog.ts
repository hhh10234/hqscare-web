import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DecimalPipe, formatNumber } from '@angular/common';
import {
  afterNextRender,
  AfterRenderRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { map, merge } from 'rxjs';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import {
  STOCK_MOVEMENT_LIMITS,
  TOOL_QUANTITY_MAX,
} from '@core/inventory/constants/stock-movement.constants';
import {
  ParsedStockMovementError,
  StockMovementField,
  ToolPurchaseFormValue,
} from '@core/inventory/models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import {
  estimateToolUnitPrice,
  isInFuture,
  isValidToolAmount,
  isValidToolQuantity,
} from '@core/inventory/utils/stock-movement-form.util';

/**
 * Validates that the purchase date is not in the future compared to current time.
 *
 * @param control - Form control containing the purchase date.
 * @returns {ValidationErrors | null} Error object if in future, otherwise null.
 */
function notInFutureValidator(control: AbstractControl<Date | null>): ValidationErrors | null {
  const value = control.value;
  return value instanceof Date && isInFuture(value, new Date()) ? { future: true } : null;
}

/**
 * Validates that tool quantity is a positive 32-bit integer.
 *
 * @param control - Form control containing the tool quantity.
 * @returns {ValidationErrors | null} Error object if invalid tool quantity, otherwise null.
 */
function toolQuantityValidator(control: AbstractControl<number | null>): ValidationErrors | null {
  const value = control.value;
  if (value === null) {
    return null;
  }
  return isValidToolQuantity(value) ? null : { invalidToolQuantity: true };
}

/**
 * Validates that total tool amount is a non-negative number with at most 2 decimal places.
 *
 * @param control - Form control containing the tool purchase amount.
 * @returns {ValidationErrors | null} Error object if invalid tool amount, otherwise null.
 */
function toolAmountValidator(control: AbstractControl<number | null>): ValidationErrors | null {
  const value = control.value;
  if (value === null) {
    return null;
  }
  return isValidToolAmount(value) ? null : { invalidToolAmount: true };
}

/**
 * Dialog component for recording reusable tool purchases (UC-070).
 */
@Component({
  selector: 'app-inventory-tool-purchase-dialog',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    InputNumber,
    Message,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './inventory-tool-purchase-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryToolPurchaseDialog {
  protected readonly service = inject(InventoryItemService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly item = input<InventoryItemDto | null>(null);

  readonly recorded = output<void>();
  readonly conflictDetected = output<ParsedStockMovementError>();
  readonly retiredDetected = output<ParsedStockMovementError>();
  readonly itemGone = output<void>();

  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;

  protected readonly limits = STOCK_MOVEMENT_LIMITS;
  protected readonly toolQuantityMax = TOOL_QUANTITY_MAX;
  protected readonly headerTitleKey = 'Buy more: {{name}}';
  protected readonly quantityHelpKey = 'Whole number, at least 1 {{unit}}';
  protected readonly amountHelpWithQuantityKey =
    'Total for all {{quantity}} {{unit}}, not the unit price. Received as a gift: enter 0.';
  protected readonly amountHelpDefaultKey =
    'Total for the whole purchase, not the unit price. Received as a gift: enter 0.';
  protected readonly estimateUnitPriceKey = '≈ {{amount}} đ / {{unit}}';

  protected readonly maxDate = signal<Date>(new Date());
  protected readonly retiredLocked = signal<boolean>(false);
  protected readonly bannerSeverity = signal<'error' | 'warn'>('error');
  protected readonly traceId = signal<string | null>(null);
  protected readonly serverErrors = signal<Partial<Record<StockMovementField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly submitted = signal<boolean>(false);

  protected readonly form = this.fb.group({
    purchasedAt: this.fb.control<Date | null>(null, [Validators.required, notInFutureValidator]),
    quantity: this.fb.control<number | null>(null, [Validators.required, toolQuantityValidator]),
    amount: this.fb.control<number | null>(null, [Validators.required, toolAmountValidator]),
    note: ['', [Validators.maxLength(STOCK_MOVEMENT_LIMITS.note)]],
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  protected readonly canSave = computed(
    () =>
      this.item()?.status === 'Active' &&
      this.item()?.itemType === 'ReusableTool' &&
      !this.retiredLocked(),
  );

  protected readonly isQuantityValid = computed(() =>
    isValidToolQuantity(this.formValue().quantity),
  );

  protected readonly unitPrice = computed<number | null>(() => {
    const val = this.formValue();
    const q = val.quantity;
    const a = val.amount;
    if (q === null || a === null || !isValidToolQuantity(q) || !isValidToolAmount(a)) {
      return null;
    }
    return estimateToolUnitPrice(a, q);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });
  }

  /**
   * Resets form values, timestamps, and error states when the purchase dialog opens.
   */
  protected onShow(): void {
    this.openGeneration += 1;
    const now = new Date();
    this.maxDate.set(now);
    this.form.reset({
      purchasedAt: now,
      quantity: null,
      amount: null,
      note: '',
    });
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.traceId.set(null);
    this.submitted.set(false);
    this.retiredLocked.set(false);
    this.bannerSeverity.set('error');
  }

  /**
   * Removes server-reported validation errors for a specific field when modified by the user.
   *
   * @param field - Form field identifier whose error should be cleared.
   */
  protected clearFieldError(field: StockMovementField): void {
    if (this.serverErrors()[field]) {
      this.serverErrors.update((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  }

  /**
   * Evaluates the active error message translation key for a form field.
   *
   * @param field - Field name to evaluate.
   * @returns {string | null} Translation key of the error or null if valid.
   */
  protected getFieldError(field: 'purchasedAt' | 'quantity' | 'amount' | 'note'): string | null {
    const server = this.serverErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    const control = this.form.controls[field];
    if (!control.invalid || (!control.touched && !this.submitted())) {
      return null;
    }
    if (control.hasError('required')) {
      switch (field) {
        case 'purchasedAt':
          return 'Purchase time is required.';
        case 'quantity':
          return 'Quantity is required.';
        case 'amount':
          return 'Total amount is required.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('future')) {
      return 'Purchase time cannot be in the future.';
    }
    if (control.hasError('invalidToolQuantity')) {
      return 'Quantity must be a whole number of at least 1.';
    }
    if (control.hasError('invalidToolAmount')) {
      return 'Total amount must be 0 or more with at most 2 decimal places.';
    }
    if (control.hasError('maxlength')) {
      return 'Note must not exceed 500 characters.';
    }
    return null;
  }

  /**
   * Determines whether a field currently has an active error to display.
   *
   * @param field - Form field to check.
   * @returns {boolean} True if an error should be presented.
   */
  protected hasError(field: 'purchasedAt' | 'quantity' | 'amount' | 'note'): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier for linking inputs to errors or helpers.
   *
   * @param field - Target form field.
   * @returns {string | null} DOM element ID of the active error or helper description.
   */
  protected getDescribedBy(field: 'purchasedAt' | 'quantity' | 'amount' | 'note'): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    // The note field has a character counter but no helper text element.
    return field === 'note' ? null : `${field}-help`;
  }

  /**
   * Validates and submits tool purchase entries to the backend API.
   *
   * @returns {Promise<void>} Resolves once submission handling completes.
   */
  protected async submit(): Promise<void> {
    if (this.service.saving() || !this.canSave()) {
      return;
    }
    this.submitted.set(true);
    this.traceId.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.formErrors.set(['Please check the highlighted fields.']);
      this.bannerSeverity.set('error');
      this.focusErrorSummary();
      return;
    }

    const value = this.form.getRawValue();
    const currentItem = this.item();
    if (!currentItem) {
      return;
    }

    if (value.purchasedAt === null || isInFuture(value.purchasedAt, new Date())) {
      this.serverErrors.set({ purchasedAt: ['Purchase time cannot be in the future.'] });
      this.formErrors.set(['Please check the highlighted fields.']);
      this.bannerSeverity.set('error');
      this.focusErrorSummary();
      return;
    }

    if (value.quantity === null || value.amount === null) {
      return;
    }

    const purchaseValue: ToolPurchaseFormValue = {
      purchasedAt: value.purchasedAt,
      quantity: value.quantity,
      amount: value.amount,
      note: value.note,
    };
    const generation = this.openGeneration;
    const attempt = ++this.notificationAttempt;
    /** @returns Whether this write still owns the mounted dialog. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      attempt === this.notificationAttempt;

    const result = await this.service.recordToolPurchase(
      currentItem.id,
      purchaseValue,
      currentItem.rowVersion,
    );

    if (generation !== this.openGeneration) {
      return;
    }

    if (result.ok) {
      const summary = this.translate.instant('Purchase recorded');
      const quantityFormatted = formatNumber(purchaseValue.quantity, 'vi', '1.0-0');
      const detail = this.translate.instant('"{{name}}": +{{quantity}} {{unit}}.', {
        name: currentItem.itemName,
        quantity: quantityFormatted,
        unit: currentItem.stockUnitName,
      });
      this.messageService.add({ severity: 'success', summary, detail });
      this.visible.set(false);
      this.recorded.emit();
      return;
    }

    this.handleError(
      result.error,
      () => owns() && (result.ownsScope?.() ?? true),
      result.globallyHandled,
    );
  }

  /**
   * Processes API stock movement failure responses according to classified error kinds.
   *
   * @param error - Parsed stock movement failure details.
   * @param owns - Checks the operation still belongs to the active dialog.
   * @param globallyHandled - Whether the interceptor owns the error notification.
   */
  private handleError(
    error: ParsedStockMovementError,
    owns: () => boolean,
    globallyHandled = false,
  ): void {
    switch (error.kind) {
      case 'validation': {
        this.serverErrors.set(error.fieldErrors);
        const hasFieldErrors = Object.keys(error.fieldErrors).length > 0;
        const key = error.formErrors.find(
          (message) => message !== 'Please check the highlighted fields.',
        );
        if (hasFieldErrors) {
          this.formErrors.set(['Please check the highlighted fields.']);
        }
        if (key && !globallyHandled) {
          void this.modalToast.show({ key, traceId: error.traceId, owns });
        }
        this.bannerSeverity.set('error');
        this.focusErrorSummary();
        break;
      }
      case 'conflict': {
        this.formErrors.set(error.formErrors);
        this.bannerSeverity.set('warn');
        this.conflictDetected.emit(error);
        this.focusErrorSummary();
        break;
      }
      case 'retired': {
        this.formErrors.set(error.formErrors);
        this.bannerSeverity.set('error');
        this.retiredLocked.set(true);
        this.retiredDetected.emit(error);
        this.focusErrorSummary();
        break;
      }
      case 'notFound':
      case 'orchardNotFound': {
        this.visible.set(false);
        this.itemGone.emit();
        break;
      }
      case 'discarded': {
        break;
      }
      case 'forbidden':
      case 'network':
      case 'unknown':
      default: {
        if (!globallyHandled) {
          void this.modalToast.show({
            key: error.formErrors[0] ?? "Couldn't record. Your draft is kept. Try again.",
            traceId: error.traceId,
            owns,
          });
        }
        break;
      }
    }
  }

  /**
   * Dismisses the dialog and discards the active submission attempt.
   */
  protected cancel(): void {
    this.visible.set(false);
  }

  /**
   * Schedules focus onto the error summary banner after the next rendering cycle.
   */
  private focusErrorSummary(): void {
    this.pendingFocusRenderRef?.destroy();
    this.pendingFocusRenderRef = afterNextRender(
      () => {
        this.pendingFocusRenderRef = null;
        this.errorSummary()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
