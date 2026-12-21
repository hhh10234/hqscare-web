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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { map, merge, startWith, switchMap } from 'rxjs';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import {
  STOCK_ADJUSTMENT_REASON_LABELS,
  STOCK_ADJUSTMENT_REASONS,
  STOCK_MOVEMENT_LIMITS,
} from '@core/inventory/constants/stock-movement.constants';
import {
  AdjustmentReason,
  ParsedStockMovementError,
  StockAdjustmentFormValue,
  StockAdjustmentPreview,
  StockMovementField,
} from '@core/inventory/models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import {
  isNoteRequired,
  isValidPhysicalQuantity,
  previewStockAdjustment,
} from '@core/inventory/utils/stock-movement-form.util';

/**
 * Validates that the physical quantity is non-negative and has at most 4 decimal places.
 *
 * @param control - Form control containing the numeric physical quantity.
 * @returns {ValidationErrors | null} Error object if invalid, otherwise null.
 */
function physicalQuantityValidator(
  control: AbstractControl<number | null>,
): ValidationErrors | null {
  const value = control.value;
  if (value === null) {
    return null;
  }
  return isValidPhysicalQuantity(value) ? null : { invalidPhysicalQuantity: true };
}

/**
 * Validates that an explanatory note is provided when the adjustment reason is Other.
 *
 * @param control - Form control containing the note text.
 * @returns {ValidationErrors | null} Error object if required and missing, otherwise null.
 */
function noteRequiredForOtherValidator(control: AbstractControl<string>): ValidationErrors | null {
  const reason: unknown = control.parent?.get('reason')?.value;
  return reason === 'Other' && (control.value ?? '').trim() === ''
    ? { requiredForOther: true }
    : null;
}

/**
 * Reads one translated label from a translation lookup result, falling back to its English-text key.
 *
 * @param labels - Result of a TranslateService lookup for several keys.
 * @param key - English-text translation key.
 * @returns {string} Translated label, or the key when no translation is available.
 */
function translatedLabel(labels: unknown, key: string): string {
  if (
    typeof labels === 'object' &&
    labels !== null &&
    Object.prototype.hasOwnProperty.call(labels, key)
  ) {
    const value: unknown = Reflect.get(labels, key);
    if (typeof value === 'string') {
      return value;
    }
  }
  return key;
}

/**
 * Dialog component for recording consumable material stock adjustments (UC-071).
 */
@Component({
  selector: 'app-inventory-adjustment-dialog',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    Dialog,
    ModalFocus,
    InputNumber,
    Message,
    Select,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './inventory-adjustment-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryAdjustmentDialog {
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
  protected readonly headerTitleKey = 'Stock count: {{name}}';
  protected readonly negativeAvailableKey =
    'Available will be {{value}} {{unit}} because some stock is reserved for tasks. You can still save.';

  protected readonly retiredLocked = signal<boolean>(false);
  protected readonly bannerSeverity = signal<'error' | 'warn'>('error');
  protected readonly traceId = signal<string | null>(null);
  protected readonly serverErrors = signal<Partial<Record<StockMovementField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly submitted = signal<boolean>(false);

  protected readonly form = this.fb.group({
    physicalQuantity: this.fb.control<number | null>(null, [
      Validators.required,
      physicalQuantityValidator,
    ]),
    reason: this.fb.control<AdjustmentReason | null>(null, [Validators.required]),
    note: ['', [Validators.maxLength(STOCK_MOVEMENT_LIMITS.note), noteRequiredForOtherValidator]],
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  // stream() without a lang only re-emits on onLangChange; also follow same-language dictionary updates.
  private readonly reasonLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get(Object.values(STOCK_ADJUSTMENT_REASON_LABELS))),
    ),
    { initialValue: {} },
  );

  // PrimeNG Select types `options` as a mutable array, so a fresh array is built on every change.
  protected readonly reasonOptions = computed<{ value: AdjustmentReason; label: string }[]>(() => {
    const labels: unknown = this.reasonLabels();
    return STOCK_ADJUSTMENT_REASONS.map((value) => ({
      value,
      label: translatedLabel(labels, STOCK_ADJUSTMENT_REASON_LABELS[value]),
    }));
  });

  protected readonly noteRequired = computed(() => isNoteRequired(this.formValue().reason));

  protected readonly unitSuffix = computed(() => ' ' + (this.item()?.stockUnitName ?? ''));

  protected readonly preview = computed<StockAdjustmentPreview | null>(() => {
    const currentItem = this.item();
    if (!currentItem) {
      return null;
    }
    const pq = this.formValue().physicalQuantity;
    if (pq === null || !isValidPhysicalQuantity(pq)) {
      return null;
    }
    return previewStockAdjustment(pq, currentItem.onHandQuantity, currentItem.reservedQuantity);
  });

  protected readonly deltaLabel = computed(() => {
    const p = this.preview();
    if (!p) {
      return '—';
    }
    const d = p.delta;
    const sign = d > 0 ? '+' : d < 0 ? '−' : '';
    const stockUnitName = this.item()?.stockUnitName ?? '';
    return `${sign}${formatNumber(Math.abs(d), 'vi', '1.0-4')} ${stockUnitName}`;
  });

  protected readonly availableAfterLabel = computed(() => {
    const p = this.preview();
    if (!p) {
      return '—';
    }
    const stockUnitName = this.item()?.stockUnitName ?? '';
    return `${formatNumber(p.availableAfter, 'vi', '1.0-4')} ${stockUnitName}`;
  });

  protected readonly showValuationNote = computed(
    () =>
      (this.preview()?.delta ?? 0) > 0 &&
      this.item()?.weightedAverageCost !== null &&
      this.item()?.weightedAverageCost !== undefined,
  );

  protected readonly canSave = computed(
    () =>
      this.item()?.status === 'Active' &&
      this.item()?.itemType === 'ConsumableMaterial' &&
      !this.retiredLocked() &&
      this.preview()?.noChange !== true,
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    this.form.controls.reason.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.form.controls.note.updateValueAndValidity());
  }

  /**
   * Resets form values and error states when the adjustment dialog opens.
   */
  protected onShow(): void {
    this.openGeneration += 1;
    this.form.reset({
      physicalQuantity: null,
      reason: null,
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
  protected getFieldError(field: 'physicalQuantity' | 'reason' | 'note'): string | null {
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
        case 'physicalQuantity':
          return 'Physical quantity is required.';
        case 'reason':
          return 'Choose an adjustment reason.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('invalidPhysicalQuantity')) {
      return 'Physical quantity must be 0 or more with at most 4 decimal places.';
    }
    if (control.hasError('requiredForOther')) {
      return 'Enter a note when the reason is Other.';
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
  protected hasError(field: 'physicalQuantity' | 'reason' | 'note'): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier for linking inputs to errors or helpers.
   *
   * @param field - Target form field.
   * @returns {string | null} DOM element ID of the active error or helper description.
   */
  protected getDescribedBy(field: 'physicalQuantity' | 'reason' | 'note'): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    if (field === 'physicalQuantity') {
      return 'physicalQuantity-help';
    }
    if (field === 'note') {
      return this.noteRequired() ? 'note-help' : null;
    }
    return null;
  }

  /**
   * Validates and submits physical stock adjustment entries to the backend API.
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

    if (value.physicalQuantity === null || value.reason === null) {
      return;
    }

    const adjustment: StockAdjustmentFormValue = {
      physicalQuantity: value.physicalQuantity,
      reason: value.reason,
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

    const result = await this.service.recordStockAdjustment(
      currentItem.id,
      adjustment,
      currentItem.rowVersion,
    );

    if (generation !== this.openGeneration) {
      return;
    }

    if (result.ok) {
      const summary = this.translate.instant('Stock count recorded');
      const detail = this.translate.instant('Stock was updated to the counted quantity.');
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
