import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DatePipe, DecimalPipe } from '@angular/common';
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
import { CareTaskStatus } from '@api/models/care-task-status';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { map, merge } from 'rxjs';
import {
  CARE_TASK_STATUS_LABELS,
  CARE_TASK_STATUS_SEVERITY,
  CARE_TASK_TYPE_LABELS,
  CARE_TASK_TYPE_SEVERITY,
  EXECUTION_METHOD_LABELS,
  LABOR_COST_TEXT_MAX,
} from '@core/labor-costs/constants/labor-cost.constants';
import {
  LaborCostField,
  LaborCostFormValue,
  ParsedLaborCostError,
} from '@core/labor-costs/models/labor-cost.model';
import { LaborCostService } from '../services/labor-cost.service';
import {
  canRecordLaborCost,
  isCorrection,
  isLaborCostUnchanged,
  isValidLaborCost,
} from '@core/labor-costs/utils/labor-cost.util';

/**
 * Validates that total labor cost is a non-negative number within precision and bounds.
 *
 * @param control - Form control holding the labor cost number value.
 * @returns {ValidationErrors | null} Error object if invalid, otherwise null.
 */
function laborCostValidator(control: AbstractControl<number | null>): ValidationErrors | null {
  const value = control.value;
  if (value === null) {
    return null;
  }
  return isValidLaborCost(value) ? null : { invalidLaborCost: true };
}

/**
 * Dialog for recording or correcting the total labor cost of an executed care task (UC-074).
 */
@Component({
  selector: 'app-labor-cost-dialog',
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    Dialog,
    ModalFocus,
    InputNumber,
    Message,
    Skeleton,
    Tag,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './labor-cost-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LaborCostDialog {
  protected readonly service = inject(LaborCostService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly taskId = input<string | null>(null);
  readonly saved = output<void>();
  readonly taskGone = output<void>();

  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;

  protected readonly headerRecordKey = 'Record labor cost';
  protected readonly headerEditKey = 'Edit labor cost';
  protected readonly workPeriodKey = '{{start}} → {{end}}';
  protected readonly workersTitleKey = 'WORKERS ({{count}})';
  protected readonly workerLineKey = '{{name}} · joined {{joined}} · finished {{finished}}';
  protected readonly editingInfoKey =
    'Editing the recorded cost: {{amount}} đ. The old amount is kept in the history.';
  protected readonly unchangedHintKey = 'The amount and note have not changed.';

  protected readonly limitsText = LABOR_COST_TEXT_MAX;
  protected readonly typeLabels = CARE_TASK_TYPE_LABELS;
  protected readonly typeSeverity = CARE_TASK_TYPE_SEVERITY;
  protected readonly statusLabels = CARE_TASK_STATUS_LABELS;
  protected readonly statusSeverity = CARE_TASK_STATUS_SEVERITY;
  protected readonly executionMethodLabels = EXECUTION_METHOD_LABELS;

  protected readonly current = signal<TaskLaborCostDto | null>(null);
  protected readonly loadingDetail = signal<boolean>(false);
  protected readonly loadError = signal<ParsedLaborCostError | null>(null);
  protected readonly locked = signal<boolean>(false);
  protected readonly serverErrors = signal<Partial<Record<LaborCostField, readonly string[]>>>({});
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly traceId = signal<string | null>(null);
  protected readonly bannerSeverity = signal<'error' | 'warn'>('error');
  protected readonly submitted = signal<boolean>(false);

  protected readonly form = this.fb.group({
    totalLaborCost: this.fb.control<number | null>(null, [Validators.required, laborCostValidator]),
    laborCostNote: ['', [Validators.maxLength(LABOR_COST_TEXT_MAX)]],
    correctionReason: ['', [Validators.maxLength(LABOR_COST_TEXT_MAX)]],
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  protected readonly correction = computed(() => {
    const c = this.current();
    return c !== null && isCorrection(c);
  });

  protected readonly recordable = computed(() => {
    const c = this.current();
    return c !== null && canRecordLaborCost(c.status) && !this.locked();
  });

  protected readonly unchanged = computed(() => {
    const c = this.current();
    return (
      c !== null &&
      isLaborCostUnchanged(this.formValue().totalLaborCost, this.formValue().laborCostNote, c)
    );
  });

  protected readonly isServiceSaving = computed(() => this.service.saving());

  protected readonly canSave = computed(
    () =>
      this.recordable() && !this.unchanged() && !this.isServiceSaving() && !this.loadingDetail(),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });
  }

  /**
   * Resets form values and states when the dialog opens, and fetches task labor cost details.
   *
   * @returns {void}
   */
  protected onShow(): void {
    this.openGeneration += 1;
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.traceId.set(null);
    this.submitted.set(false);
    this.locked.set(false);
    this.bannerSeverity.set('error');
    this.current.set(null);
    this.loadError.set(null);
    this.form.reset({
      totalLaborCost: null,
      laborCostNote: '',
      correctionReason: '',
    });
    this.applyReasonValidators();
    void this.loadDetail(true);
  }

  /**
   * Retrieves task labor cost details from the backend and optionally resets form values.
   *
   * @param resetForm - Whether to populate form controls from backend values.
   * @returns {Promise<void>}
   */
  private async loadDetail(resetForm: boolean): Promise<void> {
    const id = this.taskId();
    if (!id) {
      return;
    }
    const generation = this.openGeneration;
    this.loadingDetail.set(true);
    this.loadError.set(null);
    try {
      const result = await this.service.getLaborCost(id);
      if (generation !== this.openGeneration) {
        return;
      }
      if (result.ok) {
        this.current.set(result.value);
        if (resetForm) {
          this.form.reset({
            totalLaborCost: result.value.totalLaborCost,
            laborCostNote: result.value.laborCostNote ?? '',
            correctionReason: '',
          });
        }
        this.applyReasonValidators();
      } else {
        const error = result.error;
        if (error.kind === 'notFound' || error.kind === 'orchardNotFound') {
          this.visible.set(false);
          this.taskGone.emit();
        } else if (error.kind === 'discarded') {
          // ignore discarded requests
        } else {
          this.loadError.set(error);
        }
      }
    } finally {
      if (generation === this.openGeneration) {
        this.loadingDetail.set(false);
      }
    }
  }

  /**
   * Sets or clears required validation on the correction reason control based on correction mode.
   *
   * @returns {void}
   */
  private applyReasonValidators(): void {
    const control = this.form.controls.correctionReason;
    if (this.correction()) {
      control.setValidators([Validators.required, Validators.maxLength(LABOR_COST_TEXT_MAX)]);
    } else {
      control.setValidators([Validators.maxLength(LABOR_COST_TEXT_MAX)]);
    }
    control.updateValueAndValidity();
  }

  /**
   * Retries fetching task labor cost details after a load failure.
   *
   * @returns {void}
   */
  protected retryLoad(): void {
    void this.loadDetail(true);
  }

  /**
   * Clears server-reported validation errors for a specific field when modified by the user.
   *
   * @param field - Field name whose error should be cleared.
   * @returns {void}
   */
  protected clearFieldError(field: LaborCostField): void {
    if (this.serverErrors()[field]) {
      this.serverErrors.update((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  }

  /**
   * Resolves the active error message translation key for a form field.
   *
   * @param field - Field name to evaluate.
   * @returns {string | null} Translation key of the error or null if valid.
   */
  protected getFieldError(field: LaborCostField): string | null {
    const server = this.serverErrors()[field];
    const control = this.form.controls[field];
    if (!control.invalid || (!control.touched && !this.submitted())) {
      return server?.[0] ?? null;
    }
    if (control.hasError('required')) {
      switch (field) {
        case 'totalLaborCost':
          return 'Total labor cost is required.';
        case 'correctionReason':
          return 'Enter a reason for changing the recorded cost.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('invalidLaborCost')) {
      return 'Total labor cost must be 0 or more with at most 2 decimal places.';
    }
    if (control.hasError('maxlength')) {
      switch (field) {
        case 'laborCostNote':
          return 'Note must not exceed 500 characters.';
        case 'correctionReason':
          return 'The reason must not exceed 500 characters.';
        default:
          return 'Invalid value.';
      }
    }
    return null;
  }

  /**
   * Checks whether a form field currently has an active validation error.
   *
   * @param field - Field name to inspect.
   * @returns {boolean} True if the field has an active error.
   */
  protected hasError(field: LaborCostField): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier for linking inputs to errors or helpers.
   *
   * @param field - Form field identifier.
   * @returns {string | null} DOM element ID or null.
   */
  protected getDescribedBy(field: LaborCostField): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    return field === 'totalLaborCost' ? `${field}-help` : null;
  }

  /**
   * Determines if the given care task status allows recording labor costs.
   *
   * @param status - Care task status to check.
   * @returns {boolean} True if the status allows recording labor costs.
   */
  protected canRecordCost(status: CareTaskStatus): boolean {
    return canRecordLaborCost(status);
  }

  /**
   * Submits labor cost entries to the backend API.
   *
   * @returns {Promise<void>}
   */
  protected async submit(): Promise<void> {
    if (this.isServiceSaving() || !this.canSave()) {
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

    const current = this.current();
    const taskId = this.taskId();
    const rawValue = this.form.getRawValue();
    if (!current || !taskId || rawValue.totalLaborCost === null) {
      return;
    }

    const formValue: LaborCostFormValue = {
      totalLaborCost: rawValue.totalLaborCost,
      laborCostNote: rawValue.laborCostNote,
      correctionReason: rawValue.correctionReason,
    };
    const generation = this.openGeneration;
    const attempt = ++this.notificationAttempt;
    /** @returns Whether this write still owns the mounted dialog. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      attempt === this.notificationAttempt;

    const result = await this.service.recordLaborCost(taskId, formValue, current);

    if (generation !== this.openGeneration) {
      return;
    }

    if (result.ok) {
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Labor cost saved'),
        detail: this.translate.instant('The task labor cost was updated.'),
      });
      this.visible.set(false);
      this.saved.emit();
      return;
    }

    await this.handleError(
      result.error,
      () => owns() && (result.ownsScope?.() ?? true),
      result.globallyHandled,
    );
  }

  /**
   * Handles API failure outcomes by updating error banners, locking the form, or dispatching events.
   *
   * @param error - Parsed error returned by the labor cost service.
   * @param owns - Checks the operation still belongs to the active dialog.
   * @param globallyHandled - Whether the interceptor owns the error notification.
   * @returns {Promise<void>}
   */
  private async handleError(
    error: ParsedLaborCostError,
    owns: () => boolean,
    globallyHandled = false,
  ): Promise<void> {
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
      case 'unchanged': {
        if (!globallyHandled) {
          void this.modalToast.show({
            key: error.formErrors[0] ?? 'The amount and note have not changed.',
            traceId: error.traceId,
            severity: 'warn',
            owns,
          });
        }
        break;
      }

      case 'conflict': {
        if (!globallyHandled) {
          this.modalToast.show({
            key:
              error.formErrors[0] ??
              'The labor cost was just changed. Check the latest figures, then save again.',
            owns,
          });
        }
        await this.loadDetail(false);
        break;
      }
      case 'notAllowed': {
        this.formErrors.set(
          error.formErrors.length > 0
            ? error.formErrors
            : ['This task is not completed or verified, so its labor cost cannot be recorded.'],
        );
        this.bannerSeverity.set('error');
        this.locked.set(true);
        this.focusErrorSummary();
        await this.loadDetail(false);
        break;
      }
      case 'notFound':
      case 'orchardNotFound': {
        this.visible.set(false);
        this.taskGone.emit();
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
            key: error.formErrors[0] ?? "Couldn't save. Your draft is kept. Try again.",
            traceId: error.traceId,
            owns,
          });
        }
        break;
      }
    }
  }

  /**
   * Closes the labor cost dialog without saving changes.
   *
   * @returns {void}
   */
  protected cancel(): void {
    this.visible.set(false);
  }

  /**
   * Schedules focus onto the error summary banner after the next rendering cycle.
   *
   * @returns {void}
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
