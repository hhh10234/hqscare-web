import { trackModalSubmitFocus } from '@core/notifications/modal-submit-focus';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DecimalPipe, DOCUMENT } from '@angular/common';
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
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { map, merge } from 'rxjs';
import { ExpenseCategory } from '@api/models/expense-category';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import type { OperationalExpenseResponse } from '@api/models/operational-expense-response';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Listbox } from 'primeng/listbox';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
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
import {
  formatDateOnly,
  validateExpenseForm,
} from '@core/operational-expenses/utils/operational-expense.util';

/**
 * Record an expense or confirm an owner correction or void.
 */
@Component({
  selector: 'app-operational-expense-dialog',
  imports: [
    ReactiveFormsModule,
    DecimalPipe,
    TranslatePipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    InputNumber,
    Listbox,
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
  host: { '(document:keydown.escape)': 'onConfirmationEscape($event)' },
})
export class OperationalExpenseDialog {
  protected readonly service = inject(OperationalExpenseService);
  protected readonly lookup = inject(OperationalExpenseLookupService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly saved = output<string>();
  readonly revision = input<{
    expense: OperationalExpenseResponse;
    action: 'correct' | 'void';
    scope: object;
  } | null>(null);
  readonly gone = output<void>();
  readonly reloadDetail = output<void>();
  protected readonly prompt = signal<ReturnType<typeof this.revision>>(null);
  protected readonly stale = signal(false);
  protected readonly amountPattern = '{{amount}} đ';
  protected readonly reviewedDate = computed(() => {
    const record = this.revision()?.expense;
    return record ? formatDateOnly(record.expenseDate) : '';
  });
  protected readonly heading = computed(() => {
    const action = this.revision()?.action;
    return action === 'void'
      ? 'Void expense'
      : action === 'correct'
        ? 'Correct expense'
        : 'Record operational expense';
  });
  protected readonly reason = this.fb.control('');
  protected readonly reasonServerError = signal(false);

  /**
   * Check the trimmed reason after interaction or submission.
   * @returns {boolean} Whether to display the reason error.
   */
  protected invalidReason(): boolean {
    const length = this.reason.value.trim().length;
    return (
      this.reasonServerError() ||
      ((this.reason.touched || this.reason.dirty || this.submitted()) &&
        (length < 1 || length > 500))
    );
  }
  readonly orchardGone = output<void>();

  private readonly submitButton = viewChild<Button, ElementRef<HTMLElement>>('submitButton', {
    read: ElementRef,
  });
  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;
  private taskLookupGeneration = 0;
  private readonly document = inject(DOCUMENT);
  private readonly targetPicker = viewChild(Listbox);
  private readonly linkTypePicker = viewChild<unknown, ElementRef<HTMLElement>>('linkTypePicker', {
    read: ElementRef,
  });
  private readonly targetSubmitted = signal(false);

  protected readonly noteMax = EXPENSE_NOTE_MAX_LENGTH;
  protected readonly amountMax = EXPENSE_AMOUNT_MAX;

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

  protected readonly selectedTarget = computed(() => {
    const id = this.formValue().targetId;
    return this.lookupState()?.options.find((option) => option.id === id);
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
    this.prompt.set(null);
    this.openGeneration += 1;
    const expense = this.revision()?.expense;
    this.stale.set(false);
    this.reason.reset('');
    this.reasonServerError.set(false);
    this.form.controls.linkType.setValue('None', { emitEvent: false });
    this.form.reset({
      expenseDate: expense ? parseLocalDate(expense.expenseDate) : new Date(),
      amount: expense?.amount ?? null,
      category: expense?.category ?? null,
      note: expense?.note ?? '',
      linkType: 'None',
      targetId: null,
    });
    this.serverErrors.set({});
    this.formErrors.set([]);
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
    this.targetPicker()?.resetFilter();
    if (this.document.activeElement?.closest('#expense-target-fields')) {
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

  /** Clear the linked item and return keyboard focus to the search field. */
  protected clearTarget(): void {
    this.document.getElementById('targetId')?.focus();
    const target = this.form.controls.targetId;
    target.markAsDirty();
    target.setValue(null);
    this.clearFieldError('target');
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
    const control = field === 'target' ? this.form.controls.targetId : this.form.controls[field];
    const submitted = field === 'target' ? this.targetSubmitted() : this.submitted();
    if (!submitted && !control.touched && !control.dirty) return server?.[0] ?? null;
    return this.clientErrors()[field] ?? server?.[0] ?? null;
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
      const ids: string[] = ['target-value'];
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
   * Keep Escape local to the confirmation even when its buttons are disabled.
   * @param event - Document keyboard event.
   */
  protected onConfirmationEscape(event: Event): void {
    if (!this.prompt()) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    this.cancelConfirmation();
  }

  /** Return to the draft only before the write starts. */
  protected cancelConfirmation(): void {
    if (this.prompt() && !this.service.saving()) this.prompt.set(null);
  }

  /**
   * Recheck the reviewed expense before committing the draft.
   * @returns {Promise<void>} Resolves when the prompt is released.
   */
  protected async acceptConfirmation(): Promise<void> {
    const prompt = this.prompt();
    if (!prompt || this.service.saving() || this.destroyRef.destroyed) return;
    try {
      if (prompt === this.revision()) await this.submit(true);
    } finally {
      if (this.prompt() === prompt) this.prompt.set(null);
    }
  }

  /**
   * Validates and submits operational expense entries to the backend API.
   * @param confirmed - Whether the owner accepted the current revision prompt.
   * @returns {Promise<void>} Resolves once submission handling completes.
   */
  protected async submit(confirmed = false): Promise<void> {
    if (confirmed !== !!this.prompt() || this.service.saving() || this.stale() || !this.visible()) {
      return;
    }
    this.submitted.set(true);
    this.targetSubmitted.set(this.form.controls.linkType.value !== 'None');
    this.form.markAllAsTouched();

    const revision = this.revision();
    if (revision && revision.scope !== this.service.ownerScope()) {
      this.prompt.set(null);
      this.cancel();
      return;
    }
    if (
      (revision?.action !== 'void' && Object.keys(this.clientErrors()).length > 0) ||
      (revision && this.invalidReason())
    ) {
      this.formErrors.set(['Please check the highlighted fields.']);
      this.focusErrorSummary();
      return;
    }

    const generation = this.openGeneration;
    if (revision && !confirmed) {
      this.prompt.set(revision);
      return;
    }
    const attempt = ++this.notificationAttempt;
    /** @returns Whether this write still owns the mounted dialog. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      attempt === this.notificationAttempt;
    const focus = trackModalSubmitFocus(this.submitButton()?.nativeElement, this.injector);
    try {
      const value = this.toFormValue();
      if (revision) {
        const { expense, action } = revision;
        const { amount, category, expenseDate, note } = value;
        const base = { reason: this.reason.value.trim(), rowVersion: expense.rowVersion };
        if (!base.rowVersion) return;
        const body =
          action === 'void'
            ? base
            : amount !== null && category !== null && expenseDate !== null
              ? { ...base, amount, category, expenseDate, note: note.trim() || null }
              : null;
        if (!body) return;
        this.formErrors.set([]);
        const result = await this.service.revise(expense.id, body);
        if (this.prompt() === revision) this.prompt.set(null);
        if (!owns() || revision.scope !== this.service.ownerScope()) return;
        if (result.ok) {
          this.messageService.add({
            severity: 'success',
            summary: this.translate.instant(
              action === 'void' ? 'Expense voided.' : 'Expense corrected.',
            ),
          });
          this.visible.set(false);
          this.saved.emit(expense.id);
        } else if (result.error.status === 409) {
          this.stale.set(true);
          void this.modalToast.show({
            key: 'This record changed. Reload the record before confirming again.',
            owns,
          });
        } else if (result.error.kind === 'orchardNotFound') {
          this.visible.set(false);
          this.orchardGone.emit();
        } else if (result.error.status === 404) {
          this.visible.set(false);
          this.gone.emit();
          this.messageService.add({
            severity: 'error',
            summary: this.translate.instant('This expense no longer exists.'),
          });
        } else {
          this.reasonServerError.set('reason' in result.error.fieldErrors);
          if (result.error.kind === 'forbidden') this.visible.set(false);
          if (result.error.kind === 'targetNotFound' || result.error.kind === 'taskCancelled') {
            this.stale.set(true);
            this.modalToast.show({
              key: 'This record changed. Reload the record before confirming again.',
              owns,
            });
            return;
          }
          this.handleError(result.error, owns, result.globallyHandled, focus?.restore);
        }
        return;
      }
      const result = await this.service.create(value);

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

      this.handleError(
        result.error,
        () => owns() && (result.ownsScope?.() ?? true),
        result.globallyHandled,
        focus?.restore,
      );
    } finally {
      focus?.finish();
    }
  }

  /**
   * Processes API operational expense failure responses according to classified error kinds.
   *
   * @param error - Parsed operational expense failure details.
   * @param owns - Checks the operation still belongs to the active dialog.
   * @param globallyHandled - Whether the interceptor owns the error notification.
   * @param restoreFocus - Requests focus restoration for a form-level toast without an inline summary.
   */
  private handleError(
    error: ParsedOperationalExpenseError,
    owns: () => boolean,
    globallyHandled = false,
    restoreFocus?: (owns: () => boolean) => void,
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
          this.focusErrorSummary();
        }
        if (key && !globallyHandled) {
          if (!hasFieldErrors) restoreFocus?.(owns);
          void this.modalToast.show({ key, traceId: error.traceId, owns });
        }
        break;
      }
      case 'targetNotFound':
      case 'taskCancelled': {
        this.targetSubmitted.set(false);
        this.form.controls.targetId.reset(null);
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
        if (!globallyHandled) {
          restoreFocus?.(owns);
          void this.modalToast.show({
            key: error.formErrors[0] ?? "Couldn't save the expense. Your draft is kept. Try again.",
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
    if (this.prompt() || (this.revision() && this.service.saving())) return;
    this.visible.set(false);
  }

  /** Discard the stale draft and request the latest detail before another edit. */
  protected reload(): void {
    this.visible.set(false);
    void this.service.load();
    this.reloadDetail.emit();
  }

  /**
   * Focus the first invalid revision field after the confirmation unmounts, or the summary.
   */
  private focusErrorSummary(): void {
    this.pendingFocusRenderRef?.destroy();
    this.pendingFocusRenderRef = afterNextRender(
      () => {
        this.pendingFocusRenderRef = null;
        if (!this.visible() || this.prompt()) return;
        if (this.revision()) {
          const fields = ['expenseDate', 'amount', 'category', 'note'] as const;
          const field = fields.find((name) => this.hasError(name));
          const id = field ?? (this.invalidReason() ? 'expense-reason' : null);
          const form = this.errorSummary()?.nativeElement.closest('form');
          const target = id ? form?.querySelector<HTMLElement>(`#${id}`) : null;
          if (target) {
            target.focus();
            if (this.document.activeElement === target) return;
          }
        }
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
