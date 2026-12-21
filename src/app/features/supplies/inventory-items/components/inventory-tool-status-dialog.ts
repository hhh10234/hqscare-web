import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DecimalPipe, DOCUMENT, formatNumber } from '@angular/common';
import {
  afterNextRender,
  AfterRenderRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  untracked,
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
import { ConfirmationService, MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import {
  STOCK_MOVEMENT_LIMITS,
  TOOL_POOL_LABELS,
  TOOL_SOURCE_POOLS,
} from '@core/inventory/constants/stock-movement.constants';
import {
  ParsedStockMovementError,
  StockMovementField,
  ToolPool,
  ToolStatusChangeFormValue,
  ToolStatusPreview,
} from '@core/inventory/models/stock-movement.model';
import { InventoryItemService } from '../services/inventory-item.service';
import {
  allowedTargets,
  isValidToolQuantity,
  maxTransferQuantity,
  previewToolStatusChange,
  toolPoolQuantity,
} from '@core/inventory/utils/stock-movement-form.util';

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
 * Dialog component for recording reusable tool status changes (UC-072).
 */
@Component({
  selector: 'app-inventory-tool-status-dialog',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    ConfirmDialog,
    Dialog,
    ModalFocus,
    InputNumber,
    Message,
    Select,
    Textarea,
    AppFormLabelComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './inventory-tool-status-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryToolStatusDialog {
  protected readonly service = inject(InventoryItemService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly confirmationService = inject(ConfirmationService);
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
  private readonly document = inject(DOCUMENT);
  private readonly sourcePicker = viewChild<Select>('sourcePicker');
  private readonly targetPicker = viewChild<Select>('targetPicker');
  private readonly sourceSubmitted = signal(false);

  protected readonly limits = STOCK_MOVEMENT_LIMITS;
  protected readonly headerTitleKey = 'Change status: {{name}}';
  protected readonly maxHelpKey = 'Up to {{max}} {{unit}}';
  protected readonly disposeLabelKey = 'Dispose {{count}} {{unit}}';

  protected readonly retiredLocked = signal<boolean>(false);
  protected readonly bannerSeverity = signal<'error' | 'warn'>('error');
  protected readonly traceId = signal<string | null>(null);
  protected readonly serverErrors = signal<Partial<Record<StockMovementField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly submitted = signal<boolean>(false);

  protected readonly form = this.fb.group({
    fromStatus: this.fb.control<ToolPool | null>(null, [Validators.required]),
    toStatus: this.fb.control<ToolPool | null>({ value: null, disabled: true }, [
      Validators.required,
    ]),
    quantity: this.fb.control<number | null>({ value: null, disabled: true }, [
      Validators.required,
      (control: AbstractControl<number | null>) => this.quantityValidator(control),
    ]),
    note: ['', [Validators.maxLength(STOCK_MOVEMENT_LIMITS.note)]],
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  private readonly poolLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get(Object.values(TOOL_POOL_LABELS))),
    ),
    { initialValue: {} },
  );

  protected readonly sourceOptions = computed<
    { value: ToolPool; label: string; disabled: boolean }[]
  >(() => {
    const currentItem = this.item();
    if (!currentItem) {
      return [];
    }
    const labels: unknown = this.poolLabels();
    return TOOL_SOURCE_POOLS.map((pool) => ({
      value: pool,
      label: `${translatedLabel(labels, TOOL_POOL_LABELS[pool])} (${formatNumber(toolPoolQuantity(currentItem, pool), 'vi', '1.0-4')})`,
      disabled: maxTransferQuantity(currentItem, pool) === 0,
    }));
  });

  protected readonly targetOptions = computed<{ value: ToolPool; label: string }[]>(() => {
    const labels: unknown = this.poolLabels();
    return allowedTargets(this.formValue().fromStatus).map((pool) => ({
      value: pool,
      label: translatedLabel(labels, TOOL_POOL_LABELS[pool]),
    }));
  });

  protected readonly maxQuantity = computed(() => {
    const currentItem = this.item();
    return currentItem ? maxTransferQuantity(currentItem, this.formValue().fromStatus) : 0;
  });

  protected readonly preview = computed<ToolStatusPreview | null>(() => {
    const currentItem = this.item();
    if (!currentItem) {
      return null;
    }
    const q = this.formValue().quantity;
    if (q === null || !isValidToolQuantity(q)) {
      return null;
    }
    return previewToolStatusChange(
      currentItem,
      this.formValue().fromStatus,
      this.formValue().toStatus,
      q,
    );
  });

  protected readonly isDisposal = computed(() => this.formValue().toStatus === 'Retired');

  protected readonly canSave = computed(
    () =>
      this.item()?.status === 'Active' &&
      this.item()?.itemType === 'ReusableTool' &&
      !this.retiredLocked(),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    this.form.controls.fromStatus.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((from) => this.onSourceChange(from));

    effect(() => {
      this.item();
      untracked(() => this.form.controls.quantity.updateValueAndValidity());
    });
  }

  /**
   * Validates the status transition quantity against whole-number tool constraints and source pool limits.
   *
   * @param control - Form control holding the numeric quantity.
   * @returns {ValidationErrors | null} Error object when invalid or null when valid.
   */
  private quantityValidator(control: AbstractControl<number | null>): ValidationErrors | null {
    const value = control.value;
    if (value === null) {
      return null;
    }
    if (!isValidToolQuantity(value)) {
      return { invalidQuantity: true };
    }
    const currentItem = this.item();
    const from = this.form?.controls.fromStatus.value ?? null;
    if (currentItem && from !== null && value > maxTransferQuantity(currentItem, from)) {
      return { exceedsSource: true };
    }
    return null;
  }

  /**
   * Handles source pool selection changes by enabling and filtering target pools or resetting targets when cleared.
   *
   * @param from - Selected source pool or null if unselected.
   */
  private onSourceChange(from: ToolPool | null): void {
    const { toStatus, quantity } = this.form.controls;
    const targetPicker = this.targetPicker();
    const active = this.document.activeElement;
    if (
      targetPicker?.overlayVisible ||
      active?.closest('#tool-status-target-fields, #tool-status-quantity-fields')
    ) {
      targetPicker?.hide(false);
      this.sourcePicker()?.focus();
    }
    this.sourceSubmitted.set(false);
    this.clearFieldError('toStatus');
    this.clearFieldError('quantity');
    if (from === null) {
      toStatus.reset({ value: null, disabled: true }, { emitEvent: false });
      quantity.reset({ value: null, disabled: true }, { emitEvent: false });
      return;
    }
    if (toStatus.value !== null && !allowedTargets(from).includes(toStatus.value)) {
      toStatus.reset(null, { emitEvent: false });
    }
    toStatus.markAsUntouched({ onlySelf: true });
    toStatus.markAsPristine({ onlySelf: true });
    toStatus.enable({ emitEvent: false });
    quantity.markAsUntouched({ onlySelf: true });
    quantity.markAsPristine({ onlySelf: true });
    quantity.enable({ emitEvent: false });
  }

  /**
   * Returns the localized label for a specified tool pool.
   *
   * @param pool - Tool status pool identifier.
   * @returns {string} Translated status pool name.
   */
  protected poolLabelFor(pool: ToolPool): string {
    return translatedLabel(this.poolLabels(), TOOL_POOL_LABELS[pool]);
  }

  /**
   * Resets form controls and error state when the dialog is displayed.
   */
  protected onShow(): void {
    this.openGeneration += 1;
    this.form.reset({
      fromStatus: null,
      toStatus: null,
      quantity: null,
      note: '',
    });
    this.sourceSubmitted.set(false);
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.traceId.set(null);
    this.submitted.set(false);
    this.retiredLocked.set(false);
    this.bannerSeverity.set('error');
  }

  /**
   * Clears active server validation errors for a specific field once updated by the user.
   *
   * @param field - Field identifier to clear.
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
   * Retrieves the active error translation key for a dialog form field.
   *
   * @param field - Name of the form field.
   * @returns {string | null} Error message key or null if valid.
   */
  protected getFieldError(field: 'fromStatus' | 'toStatus' | 'quantity' | 'note'): string | null {
    const dependent = field === 'toStatus' || field === 'quantity';
    if (dependent && this.form.controls.fromStatus.value === null) return null;
    const server = this.serverErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    const control = this.form.controls[field];
    const submitted = dependent ? this.sourceSubmitted() : this.submitted();
    if (!control.invalid || (!control.touched && !control.dirty && !submitted)) {
      return null;
    }
    if (control.hasError('required')) {
      switch (field) {
        case 'fromStatus':
          return 'Choose the current status.';
        case 'toStatus':
          return 'Choose the new status.';
        case 'quantity':
          return 'Quantity is required.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('invalidQuantity')) {
      return 'Quantity must be a whole number of at least 1.';
    }
    if (control.hasError('exceedsSource')) {
      return 'The quantity exceeds the tools in the selected status.';
    }
    if (control.hasError('maxlength')) {
      return 'Note must not exceed 500 characters.';
    }
    return null;
  }

  /**
   * Determines if a field currently has an active validation or server error.
   *
   * @param field - Target field to test.
   * @returns {boolean} True if an error is present.
   */
  protected hasError(field: 'fromStatus' | 'toStatus' | 'quantity' | 'note'): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Resolves the aria-describedby element ID for a form field.
   *
   * @param field - Target field name.
   * @returns {string | null} Associated element ID or null.
   */
  protected getDescribedBy(field: 'fromStatus' | 'toStatus' | 'quantity' | 'note'): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    if (field === 'quantity') {
      return 'quantity-help';
    }
    if (field === 'fromStatus') {
      return 'fromStatus-help';
    }
    if (field === 'toStatus') {
      return 'toStatus-help';
    }
    return null;
  }

  /**
   * Submits the tool status change form, showing confirmation for disposal transitions.
   *
   * @returns {Promise<void>} Resolves when submission process completes.
   */
  protected async submit(): Promise<void> {
    if (this.service.saving() || !this.canSave()) {
      return;
    }
    this.submitted.set(true);
    this.sourceSubmitted.set(this.form.controls.fromStatus.value !== null);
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
    if (value.fromStatus === null || value.toStatus === null || value.quantity === null) {
      return;
    }

    const change: ToolStatusChangeFormValue = {
      fromStatus: value.fromStatus,
      toStatus: value.toStatus,
      quantity: value.quantity,
      note: value.note,
    };

    if (change.toStatus === 'Retired') {
      this.confirmationService.confirm({
        key: 'toolStatusDispose',
        header: this.translate.instant('Dispose tools?'),
        message: this.translate.instant(
          '{{count}} {{unit}} of "{{name}}" will move to Disposed. This cannot be undone.',
          {
            count: change.quantity,
            unit: currentItem.stockUnitName,
            name: currentItem.itemName,
          },
        ),
        icon: 'pi pi-exclamation-triangle',
        acceptVisible: true,
        rejectVisible: true,
        acceptLabel: this.translate.instant('Dispose'),
        rejectLabel: this.translate.instant('Cancel'),
        acceptButtonProps: { severity: 'danger' },
        accept: () => {
          void this.send(currentItem, change);
        },
      });
      return;
    }

    await this.send(currentItem, change);
  }

  /**
   * Sends the tool status transition mutation to the backend service.
   *
   * @param currentItem - Active inventory item DTO.
   * @param change - Form values for the status change.
   * @returns {Promise<void>} Resolves after network invocation and outcome handling.
   */
  private async send(
    currentItem: InventoryItemDto,
    change: ToolStatusChangeFormValue,
  ): Promise<void> {
    const generation = this.openGeneration;
    const attempt = ++this.notificationAttempt;
    /** @returns Whether this write still owns the mounted dialog. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      attempt === this.notificationAttempt;
    const result = await this.service.recordToolStatusChange(
      currentItem.id,
      change,
      currentItem.rowVersion,
    );

    if (generation !== this.openGeneration) {
      return;
    }

    if (result.ok) {
      const summary = this.translate.instant('Tool status updated');
      const detail = this.translate.instant('Tool quantities by status were updated.');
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
