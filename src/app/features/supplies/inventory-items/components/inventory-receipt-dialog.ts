import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DecimalPipe, formatNumber } from '@angular/common';
import {
  afterNextRender,
  AfterRenderRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  untracked,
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
import { Select } from 'primeng/select';
import type { InputProductResponse } from '@api/models';
import { InventoryLookupService } from '../services/inventory-lookup.service';
import { inventoryUnits } from '../utils/inventory-item-form.util';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { STOCK_MOVEMENT_LIMITS } from '@core/inventory/constants/stock-movement.constants';
import {
  MaterialReceiptFormValue,
  ParsedStockMovementError,
  ReceiptEstimate,
  StockMovementField,
} from '@core/inventory/models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import {
  estimateReceipt,
  isExactStockQuantity,
  isInFuture,
  isValidReceiptValue,
} from '@core/inventory/utils/stock-movement-form.util';

/**
 * Validates that the received date is not in the future compared to current time.
 *
 * @param control - Form control containing the receipt date.
 * @returns {ValidationErrors | null} Error object if in future, otherwise null.
 */
function notInFutureValidator(control: AbstractControl<Date | null>): ValidationErrors | null {
  const value = control.value;
  return value instanceof Date && isInFuture(value, new Date()) ? { future: true } : null;
}

/**
 * Validates that a positive receipt quantity or price has at most four decimal places within bounds.
 *
 * @param control - Form control containing the numeric quantity or price.
 * @returns {ValidationErrors | null} Error object if invalid receipt value, otherwise null.
 */
function receiptValueValidator(control: AbstractControl<number | null>): ValidationErrors | null {
  const value = control.value;
  if (value === null) {
    return null;
  }
  return isValidReceiptValue(value) ? null : { invalidReceiptValue: true };
}

/**
 * Dialog component for recording consumable material stock receipts (UC-069).
 */
@Component({
  selector: 'app-inventory-receipt-dialog',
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
    Select,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './inventory-receipt-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryReceiptDialog {
  protected readonly service = inject(InventoryItemService);
  private readonly lookup = inject(InventoryLookupService);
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
  protected readonly headerTitleKey = 'Receive stock: {{name}}';
  protected readonly factorPattern = '1 {{package}} = {{factor}} {{unit}}';
  protected readonly packageUnitHelpKey = 'Unit: {{package}}, up to 4 decimal places';
  protected readonly packagePriceHelpKey = 'Price for 1 {{package}}';
  protected readonly estimateQuantityKey = '≈ {{value}} {{unit}}';
  protected readonly estimateCostKey = '≈ {{amount}} đ';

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
    packageUnitId: this.fb.control<string | null>(null),
    receivedAt: this.fb.control<Date | null>(null, [Validators.required, notInFutureValidator]),
    packageQuantity: this.fb.control<number | null>(null, [
      Validators.required,
      receiptValueValidator,
    ]),
    packagePrice: this.fb.control<number | null>(null, [
      Validators.required,
      receiptValueValidator,
    ]),
    note: ['', [Validators.maxLength(STOCK_MOVEMENT_LIMITS.note)]],
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  private readonly product = signal<InputProductResponse | null>(null);
  protected readonly lookupFailed = signal(false);
  private lookupGeneration = 0;
  private draftItemId: string | null = null;
  private draftProductId: string | null = null;
  protected readonly waitingForProduct = computed(() => {
    const id = this.item()?.inputProductId;
    return !!id && this.product()?.id !== id;
  });
  protected readonly configuration = computed(() =>
    this.item()?.inputProductId && !this.waitingForProduct()
      ? inventoryUnits(this.product()?.unitLinks)
      : null,
  );
  protected readonly purchaseOptions = computed(() => {
    const config = this.configuration();
    return config &&
      config.base?.unitId === this.item()?.stockUnitId &&
      this.product()?.status === 'Active'
      ? config.purchases
      : [];
  });
  protected readonly lostConfiguration = computed(
    () => !this.waitingForProduct() && !this.configuration() && !!this.formValue().packageUnitId,
  );
  protected readonly purchase = computed(() =>
    this.purchaseOptions().find((link) => link.unitId === this.formValue().packageUnitId),
  );
  protected readonly factor = computed(() => {
    if (this.waitingForProduct() || this.lostConfiguration()) return null;
    return this.configuration()
      ? (this.purchase()?.conversionFactor ?? null)
      : (this.item()?.conversionFactor ?? null);
  });

  protected readonly packageUnitLabel = computed(
    () =>
      this.purchase()?.unitName ||
      this.item()?.purchasePackageUnitName ||
      this.item()?.purchasePackage ||
      this.item()?.stockUnitName ||
      '',
  );

  protected readonly canSave = computed(
    () =>
      this.item()?.status === 'Active' &&
      this.item()?.itemType === 'ConsumableMaterial' &&
      this.factor() !== null &&
      !this.retiredLocked(),
  );

  protected readonly estimate = computed<ReceiptEstimate | null>(() => {
    const currentItem = this.item();
    const val = this.formValue();
    const factor = this.factor();
    if (!currentItem || factor === null) {
      return null;
    }
    const q = val.packageQuantity;
    const p = val.packagePrice;
    if (q === null || p === null || !isValidReceiptValue(q) || !isValidReceiptValue(p)) {
      return null;
    }
    return estimateReceipt(q, p, factor);
  });

  constructor() {
    effect(() => {
      const visible = this.visible();
      const item = this.item();
      if (!visible || !item) {
        this.lookupGeneration++;
        this.openGeneration++;
        if (!visible) {
          this.draftItemId = null;
          this.draftProductId = null;
        }
        return;
      }
      untracked(() => {
        if (this.draftItemId !== item.id) {
          this.onShow();
        } else if (this.draftProductId !== item.inputProductId) {
          this.form.controls.packageUnitId.reset(null);
        }
        this.draftItemId = item.id;
        this.draftProductId = item.inputProductId;
        void this.loadProduct();
      });
    });
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });
  }

  /**
   * Resets form values, timestamps, and error states when the receipt dialog opens.
   */
  protected onShow(): void {
    this.openGeneration += 1;
    const now = new Date();
    this.maxDate.set(now);
    this.form.reset({
      packageUnitId: null,
      receivedAt: now,
      packageQuantity: null,
      packagePrice: null,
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
   * Preserves the draft selection across retries and ignores obsolete dialog responses.
   * @returns {Promise<void>} Settles after updating the current receipt or discarding the result.
   */
  protected async loadProduct(): Promise<void> {
    const generation = ++this.lookupGeneration;
    const item = this.item();
    this.product.set(null);
    this.lookupFailed.set(false);
    if (!item?.inputProductId) return;
    const id = item.inputProductId;
    /** @returns {boolean} Whether the response still belongs to the open receipt. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.lookupGeneration &&
      this.item()?.id === item.id &&
      this.item()?.inputProductId === id;
    try {
      const product = await this.lookup.receiptProduct(id);
      if (!owns()) return;
      this.product.set(product);
      const control = this.form.controls.packageUnitId;
      const options = this.purchaseOptions();
      if (!this.configuration()) return;
      const saved = options.find((link) => link.unitId === item.purchasePackageUnitId);
      if (control.value === null && control.pristine) {
        control.setValue(
          saved?.unitId ??
            options.find((link) => link.isDefaultPurchase)?.unitId ??
            (options.length === 1 ? options[0].unitId : null),
        );
      } else if (!options.some((link) => link.unitId === control.value)) {
        control.setValue(null);
        control.markAsDirty();
      }
    } catch {
      if (owns()) this.lookupFailed.set(true);
    }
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
  protected getFieldError(
    field: 'receivedAt' | 'packageQuantity' | 'packagePrice' | 'note',
  ): string | null {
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
        case 'receivedAt':
          return 'Receipt time is required.';
        case 'packageQuantity':
          return 'Package quantity is required.';
        case 'packagePrice':
          return 'Package price is required.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('future')) {
      return 'Receipt time cannot be in the future.';
    }
    if (control.hasError('invalidReceiptValue')) {
      switch (field) {
        case 'packageQuantity':
          return 'Package quantity must be greater than 0 with at most 4 decimal places.';
        case 'packagePrice':
          return 'Package price must be greater than 0 with at most 4 decimal places.';
        default:
          return 'Invalid value.';
      }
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
  protected hasError(field: 'receivedAt' | 'packageQuantity' | 'packagePrice' | 'note'): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier for linking inputs to errors or helpers.
   *
   * @param field - Target form field.
   * @returns {string | null} DOM element ID of the active error or helper description.
   */
  protected getDescribedBy(
    field: 'receivedAt' | 'packageQuantity' | 'packagePrice' | 'note',
  ): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    // The note field has a character counter but no helper text element.
    return field === 'note' ? null : `${field}-help`;
  }

  /**
   * Validates and submits material stock receipt entries to the backend API.
   *
   * @returns {Promise<void>} Resolves once submission handling completes.
   */
  protected async submit(): Promise<void> {
    if (!this.visible() || this.service.saving() || !this.canSave()) {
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
    const factor = this.factor();
    const purchase = this.purchase();
    if (!currentItem || factor === null) {
      return;
    }

    if (value.receivedAt === null || isInFuture(value.receivedAt, new Date())) {
      this.serverErrors.set({ receivedAt: ['Receipt time cannot be in the future.'] });
      this.formErrors.set(['Please check the highlighted fields.']);
      this.bannerSeverity.set('error');
      this.focusErrorSummary();
      return;
    }

    if (value.packageQuantity === null || !isExactStockQuantity(value.packageQuantity, factor)) {
      this.serverErrors.set({
        packageQuantity: [
          'Package quantity × conversion factor must give at most 4 decimal places. Adjust the package quantity.',
        ],
      });
      this.formErrors.set(['Please check the highlighted fields.']);
      this.bannerSeverity.set('error');
      this.focusErrorSummary();
      return;
    }

    if (value.packagePrice === null) {
      return;
    }

    const receiptValue: MaterialReceiptFormValue = {
      receivedAt: value.receivedAt,
      packageQuantity: value.packageQuantity,
      packagePrice: value.packagePrice,
      note: value.note,
    };
    const generation = this.openGeneration;
    const attempt = ++this.notificationAttempt;
    /** @returns Whether this write still owns the mounted dialog. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      this.item()?.id === currentItem.id &&
      this.item()?.inputProductId === currentItem.inputProductId &&
      attempt === this.notificationAttempt;

    const result = await this.service.recordMaterialReceipt(
      currentItem.id,
      receiptValue,
      currentItem.rowVersion,
      purchase ? { packageUnitId: purchase.unitId, quantityPerPackage: factor } : undefined,
    );

    if (!owns()) {
      return;
    }

    if (result.ok) {
      const summary = this.translate.instant('Stock received');
      const quantityFormatted = formatNumber(receiptValue.packageQuantity * factor, 'vi', '1.0-4');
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
