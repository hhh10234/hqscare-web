import { DOCUMENT } from '@angular/common';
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
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { map, merge } from 'rxjs';
import { ExpenseCategory } from '@api/models/expense-category';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import {
  EXPENSE_AMOUNT_MAX,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_LINK_TYPES,
  EXPENSE_LINK_TYPE_LABELS,
  EXPENSE_NOTE_MAX_LENGTH,
} from '@core/operational-expenses/constants/operational-expense.constants';
import {
  ExpenseLinkType,
  ExpenseTargetOption,
  OperationalExpenseField,
  OperationalExpenseFormValue,
  ParsedOperationalExpenseError,
} from '@core/operational-expenses/models/operational-expense.model';
import {
  ExpenseLookupState,
  OperationalExpenseLookupService,
} from '@core/operational-expenses/services/operational-expense-lookup.service';
import { OperationalExpenseService } from '../services/operational-expense.service';
import { validateExpenseForm } from '@core/operational-expenses/utils/operational-expense.util';

/**
 * Dialog component for recording operational expenses (UC-075).
 */
@Component({
  selector: 'app-operational-expense-dialog',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    DatePicker,
    Dialog,
    InputNumber,
    Message,
    Select,
    SelectButton,
    Tag,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './operational-expense-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [OperationalExpenseLookupService],
})
export class OperationalExpenseDialog {
  protected readonly service = inject(OperationalExpenseService);
  protected readonly lookup = inject(OperationalExpenseLookupService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly saved = output<string>();
  readonly orchardGone = output<void>();

  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;
  private taskLookupGeneration = 0;
  private readonly document = inject(DOCUMENT);
  private readonly targetPicker = viewChild<Select>('targetPicker');
  private readonly linkTypePicker = viewChild<unknown, ElementRef<HTMLElement>>('linkTypePicker', {
    read: ElementRef,
  });
  private readonly targetSubmitted = signal(false);

  protected readonly noteMax = EXPENSE_NOTE_MAX_LENGTH;
  protected readonly amountMax = EXPENSE_AMOUNT_MAX;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly categoryOptions = EXPENSE_CATEGORIES.map((value) => ({
    value,
    labelKey: EXPENSE_CATEGORY_LABELS[value],
  }));

  protected readonly linkTypeOptions = EXPENSE_LINK_TYPES.map((value) => ({
    value,
    labelKey: EXPENSE_LINK_TYPE_LABELS[value],
  }));

  protected readonly serverErrors = signal<
    Partial<Record<OperationalExpenseField, readonly string[]>>
  >({});
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly traceId = signal<string | null>(null);
  protected readonly submitted = signal<boolean>(false);

  protected readonly form = this.fb.group({
    expenseDate: this.fb.control<Date | null>(null),
    amount: this.fb.control<number | null>(null),
    category: this.fb.control<ExpenseCategory | null>(null),
    note: this.fb.control(''),
    linkType: this.fb.control<ExpenseLinkType>('None'),
    targetId: this.fb.control<string | null>(null),
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  protected readonly clientErrors = computed(() =>
    validateExpenseForm(this.toFormValue(this.formValue())),
  );

  protected readonly lookupState = computed<{
    readonly options: ExpenseTargetOption[];
    readonly loading: boolean;
    readonly failed: boolean;
    readonly truncated: boolean;
    readonly loaded: boolean;
  } | null>(() => {
    const linkType = this.formValue().linkType;
    let base: ExpenseLookupState;
    switch (linkType) {
      case 'CareTask':
        base = this.lookup.careTasks();
        break;
      case 'Zone':
        base = this.lookup.zones();
        break;
      case 'CropSeason':
        base = this.lookup.cropSeasons();
        break;
      case 'None':
      default:
        return null;
    }
    return {
      ...base,
      options: [...base.options],
    };
  });

  protected readonly targetLabelKey = computed<string>(() => {
    const linkType = this.formValue().linkType;
    return linkType === 'None' ? '' : EXPENSE_LINK_TYPE_LABELS[linkType];
  });

  protected readonly targetPlaceholderKey = computed<string>(() => {
    const linkType = this.formValue().linkType;
    switch (linkType) {
      case 'CareTask':
        return 'Select a task';
      case 'Zone':
        return 'Select a zone';
      case 'CropSeason':
        return 'Select a crop season';
      default:
        return '';
    }
  });

  protected readonly targetEmptyKey = computed<string>(() => {
    const linkType = this.formValue().linkType;
    switch (linkType) {
      case 'CareTask':
        return 'No tasks found around this date';
      case 'Zone':
        return 'This orchard has no zones yet';
      case 'CropSeason':
        return 'This orchard has no crop seasons yet';
      default:
        return '';
    }
  });

  protected readonly truncatedKey = computed<string | null>(() => {
    const linkType = this.formValue().linkType;
    if (linkType === 'CareTask' && this.lookup.careTasks().truncated) {
      return 'Only the first 100 tasks in this period are shown.';
    }
    if (linkType === 'CropSeason' && this.lookup.cropSeasons().truncated) {
      return 'Only the first 100 crop seasons are shown.';
    }
    return null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    this.form.controls.linkType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => this.onLinkTypeChange(type));

    this.form.controls.expenseDate.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.form.controls.linkType.value === 'CareTask') {
          void this.refreshCareTasks();
        }
      });
  }

  /**
   * Resets form values and clears error states when the expense dialog opens.
   */
  protected onShow(): void {
    this.openGeneration += 1;
    this.form.controls.linkType.setValue('None', { emitEvent: false });
    this.form.reset({
      expenseDate: new Date(),
      amount: null,
      category: null,
      note: '',
      linkType: 'None',
      targetId: null,
    });
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.traceId.set(null);
    this.submitted.set(false);
    this.targetSubmitted.set(false);
  }

  /**
   * Handles changes to the selected expense link type.
   *
   * @param type - Newly selected expense link type.
   */
  private onLinkTypeChange(type: ExpenseLinkType): void {
    ++this.taskLookupGeneration;
    const picker = this.targetPicker();
    if (picker?.overlayVisible || this.document.activeElement?.closest('#expense-target-fields')) {
      picker?.hide(false);
      this.linkTypePicker()
        ?.nativeElement.querySelector<HTMLElement>('[role="button"][tabindex="0"]')
        ?.focus();
    }
    this.targetSubmitted.set(false);
    this.form.controls.targetId.reset(null, { emitEvent: false });
    this.clearFieldError('target');
    this.clearFieldError('linkType');
    if (type === 'Zone') {
      void this.lookup.ensureZones();
    } else if (type === 'CropSeason') {
      void this.lookup.ensureCropSeasons();
    } else if (type === 'CareTask') {
      void this.refreshCareTasks();
    }
  }

  /**
   * Reloads care tasks around the selected expense date and clears invalid selections.
   *
   * @returns {Promise<void>} Resolves when care task loading settles.
   */
  private async refreshCareTasks(): Promise<void> {
    const generation = ++this.taskLookupGeneration;
    await this.lookup.loadCareTasks(formatLocalDate(this.form.controls.expenseDate.value));
    if (
      generation !== this.taskLookupGeneration ||
      this.form.controls.linkType.value !== 'CareTask'
    )
      return;
    const lookup = this.lookup.careTasks();
    if (!lookup.loaded || lookup.failed || lookup.truncated) return;
    const currentTargetId = this.form.controls.targetId.value;
    if (currentTargetId !== null && !lookup.options.some((opt) => opt.id === currentTargetId)) {
      this.targetSubmitted.set(false);
      this.form.controls.targetId.reset(null);
      this.clearFieldError('target');
    }
  }

  /**
   * Retries loading target lookup options for the currently active link type.
   */
  protected retryLookup(): void {
    const type = this.form.controls.linkType.value;
    if (type === 'CareTask') {
      void this.refreshCareTasks();
    } else if (type === 'Zone') {
      void this.lookup.reloadZones();
    } else if (type === 'CropSeason') {
      void this.lookup.reloadCropSeasons();
    }
  }

  /**
   * Clears server-reported validation errors for a specific field when modified by the user.
   *
   * @param field - Form field identifier whose error should be cleared.
   */
  protected clearFieldError(field: OperationalExpenseField): void {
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
    field: 'expenseDate' | 'amount' | 'category' | 'note' | 'target' | 'linkType',
  ): string | null {
    if (field === 'target' && this.form.controls.linkType.value === 'None') return null;
    const server = this.serverErrors()[field];
    if (server && server.length > 0) return server[0];
    const control = field === 'target' ? this.form.controls.targetId : this.form.controls[field];
    const submitted = field === 'target' ? this.targetSubmitted() : this.submitted();
    if (!submitted && !control.touched && !control.dirty) return null;
    return this.clientErrors()[field] ?? null;
  }

  /**
   * Determines whether a field currently has an active error to display.
   *
   * @param field - Form field to check.
   * @returns {boolean} True if an error should be presented.
   */
  protected hasError(
    field: 'expenseDate' | 'amount' | 'category' | 'note' | 'target' | 'linkType',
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
    field: 'expenseDate' | 'amount' | 'category' | 'note' | 'target' | 'linkType',
  ): string | null {
    if (field === 'target') {
      const ids: string[] = [];
      if (this.hasError('target')) ids.push('target-error');
      if (this.formValue().linkType === 'CareTask') ids.push('target-help');
      if (this.truncatedKey()) ids.push('target-truncated-help');
      return ids.length ? ids.join(' ') : null;
    }
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    if (field === 'expenseDate' || field === 'amount') {
      return `${field}-help`;
    }
    return null;
  }

  /**
   * Validates and submits operational expense entries to the backend API.
   *
   * @returns {Promise<void>} Resolves once submission handling completes.
   */
  protected async submit(): Promise<void> {
    if (this.service.saving()) {
      return;
    }
    this.submitted.set(true);
    this.targetSubmitted.set(this.form.controls.linkType.value !== 'None');
    this.traceId.set(null);
    this.form.markAllAsTouched();

    if (Object.keys(this.clientErrors()).length > 0) {
      this.formErrors.set(['Please check the highlighted fields.']);
      this.focusErrorSummary();
      return;
    }

    const generation = this.openGeneration;
    const result = await this.service.create(this.toFormValue());

    if (generation !== this.openGeneration) {
      return;
    }

    if (result.ok) {
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Operational expense recorded'),
      });
      this.visible.set(false);
      this.saved.emit(result.value);
      return;
    }

    this.handleError(result.error);
  }

  /**
   * Processes API operational expense failure responses according to classified error kinds.
   *
   * @param error - Parsed operational expense failure details.
   */
  private handleError(error: ParsedOperationalExpenseError): void {
    switch (error.kind) {
      case 'validation': {
        this.serverErrors.set(error.fieldErrors);
        this.formErrors.set(
          error.formErrors.length > 0 ? error.formErrors : ['Please check the highlighted fields.'],
        );
        this.focusErrorSummary();
        break;
      }
      case 'targetNotFound':
      case 'taskCancelled': {
        this.form.controls.targetId.setValue(null);
        this.serverErrors.set({ target: error.fieldErrors.target ?? [] });
        this.formErrors.set(['Please check the highlighted fields.']);
        if (error.target === 'CareTask') {
          void this.refreshCareTasks();
        } else if (error.target === 'Zone') {
          void this.lookup.reloadZones();
        } else if (error.target === 'CropSeason') {
          void this.lookup.reloadCropSeasons();
        }
        this.focusErrorSummary();
        break;
      }
      case 'orchardNotFound': {
        this.visible.set(false);
        this.orchardGone.emit();
        break;
      }
      case 'discarded': {
        break;
      }
      case 'forbidden':
      case 'network':
      case 'expenseNotFound':
      case 'unknown':
      default: {
        this.formErrors.set(
          error.formErrors.length > 0
            ? error.formErrors
            : ["Couldn't save the expense. Your draft is kept. Try again."],
        );
        this.traceId.set(error.traceId ?? null);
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

  /**
   * Maps raw form control values into an OperationalExpenseFormValue DTO.
   *
   * @param raw - Raw form control values, defaulting to current form values.
   * @returns {OperationalExpenseFormValue} Normalized form values suitable for validation or submission.
   */
  private toFormValue(raw = this.form.getRawValue()): OperationalExpenseFormValue {
    return {
      expenseDate: formatLocalDate(raw.expenseDate),
      amount: raw.amount,
      category: raw.category,
      note: raw.note,
      linkType: raw.linkType,
      targetId: raw.linkType === 'None' ? null : raw.targetId,
    };
  }
}
