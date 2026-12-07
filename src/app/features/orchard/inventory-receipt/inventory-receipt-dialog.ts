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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { map, merge } from 'rxjs';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { STOCK_MOVEMENT_LIMITS } from '../constants/stock-movement.constants';
import {
  MaterialReceiptFormValue,
  ParsedStockMovementError,
  ReceiptEstimate,
  StockMovementField,
} from '../models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryLookupService } from '../services/inventory-lookup.service';
import {
  estimateReceipt,
  isExactStockQuantity,
  isInFuture,
  isValidReceiptValue,
  receiptPackageSizeError,
} from '../utils/stock-movement-form.util';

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
 * Requires the package unit and the stock units per package when a different package size is used.
 *
 * @param group - Receipt form group.
 * @returns {ValidationErrors | null} `packageUnitRequired` and/or `quantityPerPackageRequired` flags, otherwise null.
 */
function customPackageValidator(group: AbstractControl): ValidationErrors | null {
  const customPackage: unknown = group.get('customPackage')?.value;
  if (customPackage !== true) {
    return null;
  }
  const packageUnitId: unknown = group.get('packageUnitId')?.value;
  const quantityPerPackage: unknown = group.get('quantityPerPackage')?.value;
  const errors: ValidationErrors = {};
  if (typeof packageUnitId !== 'string' || packageUnitId === '') {
    errors['packageUnitRequired'] = true;
  }
  if (typeof quantityPerPackage !== 'number') {
    errors['quantityPerPackageRequired'] = true;
  }
  return Object.keys(errors).length > 0 ? errors : null;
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
    InputNumber,
    Message,
    Select,
    Textarea,
    ToggleSwitch,
    AppFormLabelComponent,
  ],
  templateUrl: './inventory-receipt-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryReceiptDialog {
  protected readonly service = inject(InventoryItemService);
  protected readonly lookup = inject(InventoryLookupService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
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
  protected readonly quantityPerPackageHelpKey = 'In {{unit}}, up to 4 decimal places';
  protected readonly estimateQuantityKey = '≈ {{value}} {{unit}}';
  protected readonly estimateCostKey = '≈ {{amount}} đ';
  protected readonly estimateUnitCostKey = '≈ {{amount}} đ/{{unit}}';
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly maxDate = signal<Date>(new Date());
  protected readonly retiredLocked = signal<boolean>(false);
  protected readonly bannerSeverity = signal<'error' | 'warn'>('error');
  protected readonly traceId = signal<string | null>(null);
  protected readonly serverErrors = signal<Partial<Record<StockMovementField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly submitted = signal<boolean>(false);

  protected readonly form = this.fb.group(
    {
      receivedAt: this.fb.control<Date | null>(null, [Validators.required, notInFutureValidator]),
      packageQuantity: this.fb.control<number | null>(null, [
        Validators.required,
        receiptValueValidator,
      ]),
      packagePrice: this.fb.control<number | null>(null, [
        Validators.required,
        receiptValueValidator,
      ]),
      customPackage: this.fb.control<boolean>(false),
      packageUnitId: this.fb.control<string | null>(null),
      quantityPerPackage: this.fb.control<number | null>(null, [receiptValueValidator]),
      note: ['', [Validators.maxLength(STOCK_MOVEMENT_LIMITS.note)]],
    },
    { validators: [customPackageValidator] },
  );

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  protected readonly packageUnitOptions = computed(() =>
    this.lookup.units().map((unit) => ({ id: unit.id, label: `${unit.code} — ${unit.name}` })),
  );

  /** Default purchase package of the item: structured unit name, then the legacy free text. */
  protected readonly defaultPackageName = computed(
    () => this.item()?.purchasePackageUnitName || this.item()?.purchasePackage || null,
  );

  /** Package name shown in the quantity and price hints: the receipt's own unit when a different size is used. */
  protected readonly packageUnitLabel = computed(() => {
    const currentItem = this.item();
    if (!currentItem) {
      return '';
    }
    const value = this.formValue();
    if (value.customPackage) {
      return this.lookup.units().find((unit) => unit.id === value.packageUnitId)?.name ?? '—';
    }
    return this.defaultPackageName() || currentItem.stockUnitName;
  });

  /** Stock units per package used for the preview and checks; null while a different size is not valid yet. */
  protected readonly effectiveFactor = computed<number | null>(() => {
    const currentItem = this.item();
    if (!currentItem) {
      return null;
    }
    const value = this.formValue();
    if (!value.customPackage) {
      return currentItem.conversionFactor;
    }
    const size = value.quantityPerPackage;
    return size !== null && isValidReceiptValue(size) ? size : null;
  });

  /** True when a different package size uses the stock unit with a size other than 1. */
  protected readonly packageSizeInvalid = computed(() => {
    const currentItem = this.item();
    const value = this.formValue();
    return (
      currentItem !== null &&
      value.customPackage &&
      receiptPackageSizeError(
        value.packageUnitId,
        currentItem.stockUnitId,
        value.quantityPerPackage,
      )
    );
  });

  protected readonly canSave = computed(
    () =>
      this.item()?.status === 'Active' &&
      this.item()?.itemType === 'ConsumableMaterial' &&
      !this.retiredLocked(),
  );

  protected readonly estimate = computed<ReceiptEstimate | null>(() => {
    const factor = this.effectiveFactor();
    const val = this.formValue();
    const q = val.packageQuantity;
    const p = val.packagePrice;
    if (
      factor === null ||
      q === null ||
      p === null ||
      !isValidReceiptValue(q) ||
      !isValidReceiptValue(p)
    ) {
      return null;
    }
    return estimateReceipt(q, p, factor);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    this.form.controls.customPackage.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((enabled) => {
        const defaultUnitId = this.item()?.purchasePackageUnitId ?? null;
        const defaultIsActive =
          defaultUnitId !== null && this.lookup.units().some((unit) => unit.id === defaultUnitId);
        this.form.patchValue({
          packageUnitId: enabled && defaultIsActive ? defaultUnitId : null,
          quantityPerPackage: null,
        });
        this.clearFieldError('packageUnitId');
        this.clearFieldError('quantityPerPackage');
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
      receivedAt: now,
      packageQuantity: null,
      packagePrice: null,
      customPackage: false,
      packageUnitId: null,
      quantityPerPackage: null,
      note: '',
    });
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.traceId.set(null);
    this.submitted.set(false);
    this.retiredLocked.set(false);
    this.bannerSeverity.set('error');
    void this.lookup.ensureLoaded();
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
    field:
      | 'receivedAt'
      | 'packageQuantity'
      | 'packagePrice'
      | 'packageUnitId'
      | 'quantityPerPackage'
      | 'note',
  ): string | null {
    const server = this.serverErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    if (field === 'packageUnitId' || field === 'quantityPerPackage') {
      return this.packageFieldError(field);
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
   * Resolves the error key of the different-package-size controls once touched or submitted.
   *
   * @param field - Package unit or stock units per package control.
   * @returns {string | null} Translation key of the error, or null when none should be shown.
   */
  private packageFieldError(field: 'packageUnitId' | 'quantityPerPackage'): string | null {
    const control = this.form.controls[field];
    if (!this.form.controls.customPackage.value || (!control.touched && !this.submitted())) {
      return null;
    }
    if (field === 'packageUnitId') {
      return this.form.hasError('packageUnitRequired') ? 'Choose a package unit.' : null;
    }
    if (this.form.hasError('quantityPerPackageRequired')) {
      return 'Stock units per package is required.';
    }
    if (control.hasError('invalidReceiptValue')) {
      return 'Stock units per package must be greater than 0 with at most 4 decimal places.';
    }
    if (this.packageSizeInvalid()) {
      return 'When the package unit is the stock unit, stock units per package must be 1.';
    }
    return null;
  }

  /**
   * Determines whether a field currently has an active error to display.
   *
   * @param field - Form field to check.
   * @returns {boolean} True if an error should be presented.
   */
  protected hasError(
    field:
      | 'receivedAt'
      | 'packageQuantity'
      | 'packagePrice'
      | 'packageUnitId'
      | 'quantityPerPackage'
      | 'note',
  ): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier for linking inputs to errors or helpers.
   *
   * @param field - Target form field.
   * @returns {string | null} DOM element ID of the active error or helper description.
   */
  protected getDescribedBy(
    field:
      | 'receivedAt'
      | 'packageQuantity'
      | 'packagePrice'
      | 'packageUnitId'
      | 'quantityPerPackage'
      | 'note',
  ): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    // The note field has a character counter and the package unit has no helper text element.
    return field === 'note' || field === 'packageUnitId' ? null : `${field}-help`;
  }

  /**
   * Validates and submits material stock receipt entries to the backend API.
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
    if (this.form.invalid || this.packageSizeInvalid()) {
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
    const factor = this.effectiveFactor();
    if (factor === null) {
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
      packageUnitId: value.customPackage ? value.packageUnitId : null,
      quantityPerPackage: value.customPackage ? value.quantityPerPackage : null,
      note: value.note,
    };
    const generation = this.openGeneration;

    const result = await this.service.recordMaterialReceipt(
      currentItem.id,
      receiptValue,
      currentItem.rowVersion,
    );

    if (generation !== this.openGeneration) {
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

    this.handleError(result.error);
  }

  /**
   * Processes API stock movement failure responses according to classified error kinds.
   *
   * @param error - Parsed stock movement failure details.
   */
  private handleError(error: ParsedStockMovementError): void {
    switch (error.kind) {
      case 'validation': {
        this.serverErrors.set(error.fieldErrors);
        // Errors of the hidden different-size controls must stay visible on the banner.
        const hidden = this.form.controls.customPackage.value
          ? []
          : [
              ...(error.fieldErrors.packageUnitId ?? []),
              ...(error.fieldErrors.quantityPerPackage ?? []),
            ];
        const banner = [...error.formErrors, ...hidden];
        this.formErrors.set(banner.length > 0 ? banner : ['Please check the highlighted fields.']);
        this.bannerSeverity.set('error');
        this.focusErrorSummary();
        break;
      }
      case 'packageUnit': {
        this.serverErrors.set(error.fieldErrors);
        const message = error.fieldErrors.packageUnitId ?? [];
        this.formErrors.set(
          this.form.controls.customPackage.value || message.length === 0
            ? ['Please check the highlighted fields.']
            : message,
        );
        this.bannerSeverity.set('error');
        void this.lookup.reload();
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
        this.formErrors.set(
          error.formErrors.length > 0
            ? error.formErrors
            : ["Couldn't record. Your draft is kept. Try again."],
        );
        this.traceId.set(error.traceId ?? null);
        this.bannerSeverity.set('error');
        this.focusErrorSummary();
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
