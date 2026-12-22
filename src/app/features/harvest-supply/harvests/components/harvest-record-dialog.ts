import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { PhiAssessment, PHI_STATUS_LABELS } from '@core/components/phi-assessment/phi-assessment';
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
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { HARVEST_CORRECTION_REASON_MAX_LENGTH } from '@core/harvests/constants/harvest-record.constants';
import {
  HarvestBalance,
  HarvestGradeLine,
  HarvestRecordErrorKind,
  HarvestRecordField,
  HarvestRecordFormValue,
  HarvestUnitOption,
  ParsedHarvestRecordError,
} from '@core/harvests/models/harvest-record.model';
import { HarvestRecordService } from '../services/harvest-record.service';
import {
  buildGradeLines,
  correctionFormValue,
  createFormValue,
  formatCalendarDate,
  formatQuantity,
  hasHarvestFormErrors,
  isCorrectionChanged,
  sumKg,
  toHarvestUnitOptions,
  validateHarvestRecordForm,
  vietnamToday,
} from '@core/harvests/utils/harvest-record.util';
import {
  HARVEST_RECORD_BALANCE_EXCEEDED,
  HARVEST_RECORD_ERROR_MESSAGES,
} from '@core/harvests/utils/harvest-record-error.util';

const INITIAL_FORM_VALUE: HarvestRecordFormValue = {
  harvestDate: null,
  measurementUnitId: null,
  enteredQuantity: null,
  estimatedDiscardedQuantityKg: null,
  gradeQuantities: {},
  correctionReason: '',
};

/**
 * Dialog for recording crop season harvest production quantities (UC-079).
 */
@Component({
  selector: 'app-harvest-record-dialog',
  imports: [
    PhiAssessment,
    FormsModule,
    TranslatePipe,
    RouterLink,
    Button,
    Dialog,
    ModalFocus,
    DatePicker,
    Select,
    InputNumber,
    Message,
    Skeleton,
    Tag,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './harvest-record-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarvestRecordDialog {
  protected readonly service = inject(HarvestRecordService);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly record = input<HarvestRecordDto | null>(null);
  readonly saved = output<string>();
  readonly closedWithPageError = output<HarvestRecordErrorKind>();

  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;

  protected readonly harvestGradesRoute = ROUTE_LINKS.orchardHarvestGrades.router;
  protected readonly balanceExceededKey = HARVEST_RECORD_BALANCE_EXCEEDED;
  protected readonly concurrencyConflictKey =
    HARVEST_RECORD_ERROR_MESSAGES['Common.ConcurrencyConflict'];
  protected readonly seasonStartNoteKey = 'From {{start}} (season start) to today.';
  protected readonly kgNoteKey = '= {{kg}} kg';
  protected readonly valueKgKey = '{{value}} kg';
  protected readonly headerKey = 'Record harvest · {{season}}';
  protected readonly correctHeaderKey = 'Correct harvest · {{date}}';
  protected readonly currentFiguresKey =
    'Current figures on the system: {{total}} {{unit}} ({{totalKg}} kg), graded {{graded}} kg, discarded {{discarded}} kg';
  protected readonly readOnlyDateKey =
    'Harvest date: {{date}} — it cannot be changed when correcting.';
  protected readonly latestReasonKey = 'Latest correction reason: {{reason}}';

  protected readonly baseRecord = signal<HarvestRecordDto | null>(null);
  protected readonly conflict = signal<boolean>(false);
  protected readonly value = signal<HarvestRecordFormValue>(INITIAL_FORM_VALUE);
  protected readonly today = signal<string>('');
  protected readonly submitted = signal<boolean>(false);
  protected readonly dirty = signal<ReadonlySet<HarvestRecordField>>(new Set());
  protected readonly serverFieldErrors = signal<
    Partial<Record<HarvestRecordField, readonly string[]>>
  >({});
  protected readonly serverLineErrors = signal<Readonly<Record<string, readonly string[]>>>({});
  protected readonly serverGradesErrors = signal<readonly string[]>([]);
  protected readonly serverBalanceErrors = signal<readonly string[]>([]);
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly traceId = signal<string | null>(null);

  protected readonly isCorrect = computed<boolean>(() => this.record() !== null);
  protected readonly lang = computed<string>(() => this.language.currentLang());
  protected readonly numberLocale = computed<string>(() =>
    this.lang() === 'vi' ? 'vi-VN' : 'en-US',
  );

  protected readonly lines = computed<readonly HarvestGradeLine[]>(() =>
    buildGradeLines(this.service.grades(), this.baseRecord()),
  );
  protected readonly units = computed<HarvestUnitOption[]>(() => {
    const rec = this.baseRecord();
    return toHarvestUnitOptions(
      this.service.unitDtos(),
      rec
        ? {
            id: rec.measurementUnitId,
            code: rec.measurementUnitCode,
            name: rec.measurementUnitName,
          }
        : null,
    );
  });

  protected readonly effectiveValue = computed<HarvestRecordFormValue>(() => {
    const current = this.value();
    const validIds = new Set(this.lines().map((line) => line.harvestGradeId));
    const gradeQuantities: Record<string, number | null> = {};
    for (const [id, qty] of Object.entries(current.gradeQuantities)) {
      if (validIds.has(id)) {
        gradeQuantities[id] = qty;
      }
    }
    return {
      ...current,
      gradeQuantities,
    };
  });

  protected readonly startDate = computed<string>(
    () => this.service.seasonDetail()?.startDate ?? '',
  );
  protected readonly minDate = computed<Date | null>(() => parseLocalDate(this.startDate()));
  protected readonly maxDate = computed<Date | null>(() => parseLocalDate(this.today()));
  protected readonly dateValue = computed<Date | null>(() =>
    parseLocalDate(this.value().harvestDate),
  );

  protected readonly formattedBaseHarvestDate = computed<string>(() =>
    formatCalendarDate(this.baseRecord()?.harvestDate ?? ''),
  );

  protected readonly clientErrors = computed(() =>
    validateHarvestRecordForm(this.effectiveValue(), {
      mode: this.isCorrect() ? 'correct' : 'create',
      today: this.today(),
      seasonStartDate: this.startDate(),
      seasonClosed: this.service.isSeasonClosed(),
      units: this.units(),
      lines: this.lines(),
    }),
  );

  protected readonly balance = computed<HarvestBalance>(() => this.clientErrors().balance);

  protected readonly unchanged = computed<boolean>(() => {
    if (!this.isCorrect()) {
      return false;
    }
    const rec = this.baseRecord();
    return rec !== null && !isCorrectionChanged(this.effectiveValue(), rec);
  });

  protected readonly canSave = computed<boolean>(() => {
    if (
      this.service.saving() ||
      this.service.gradesLoading() ||
      this.service.gradesError() !== null ||
      hasHarvestFormErrors(this.clientErrors())
    ) {
      return false;
    }
    if (this.isCorrect()) {
      const rec = this.baseRecord();
      return rec !== null && isCorrectionChanged(this.effectiveValue(), rec);
    }
    return true;
  });

  protected readonly reasonLength = computed<number>(
    () => this.value().correctionReason.trim().length,
  );
  protected readonly reasonMax = HARVEST_CORRECTION_REASON_MAX_LENGTH;

  protected readonly formattedSeasonStart = computed<string>(() =>
    formatCalendarDate(this.startDate()),
  );

  protected readonly selectedUnitCode = computed<string | null>(() => {
    const id = this.value().measurementUnitId;
    return this.units().find((unit) => unit.id === id)?.code ?? null;
  });

  protected readonly showKgConversion = computed<boolean>(() => {
    const code = this.selectedUnitCode();
    return code !== null && code !== 'KG' && this.value().enteredQuantity !== null;
  });

  protected readonly formattedTotalKg = computed<string>(() => {
    const total = this.balance().totalKg;
    return total !== null ? formatQuantity(total, this.lang()) : '';
  });

  protected readonly totalConvertedFormatted = computed<string>(() => {
    const tot = this.balance().totalKg;
    return tot !== null ? formatQuantity(tot, this.lang()) : '—';
  });

  protected readonly allocatedFormatted = computed<string>(() =>
    formatQuantity(this.balance().allocatedKg, this.lang()),
  );

  protected readonly overByFormatted = computed<string>(() => {
    const rem = this.balance().remainingKg;
    return rem !== null ? formatQuantity(Math.abs(rem), this.lang()) : '';
  });

  protected readonly remainingFormatted = computed<string>(() => {
    const rem = this.balance().remainingKg;
    return rem !== null ? formatQuantity(rem, this.lang()) : '—';
  });

  protected readonly balanceExceededParams = computed(() => ({
    allocated: this.allocatedFormatted(),
    total: this.formattedTotalKg(),
  }));

  protected readonly conflictFiguresParams = computed(() => {
    const rec = this.baseRecord();
    if (!rec) {
      return { total: '—', unit: '', totalKg: '—', graded: '—', discarded: '—' };
    }
    const gradedSum =
      rec.gradeQuantities.length > 0
        ? sumKg(rec.gradeQuantities.map((g) => g.quantityKg))
        : rec.gradedQuantityKg;
    return {
      total: this.formatKg(rec.enteredQuantity),
      unit: rec.measurementUnitName,
      totalKg: this.formatKg(rec.totalHarvestedQuantityKg),
      graded: this.formatKg(gradedSum),
      discarded: this.formatKg(rec.estimatedDiscardedQuantityKg),
    };
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    effect(() => {
      if (this.visible()) {
        untracked(() => this.onShow());
      }
    });
  }

  /**
   * Resets form values, tracking states and error collections when the dialog opens.
   *
   * @returns {void}
   */
  protected onShow(): void {
    this.openGeneration += 1;
    this.baseRecord.set(this.record());
    const todayStr = vietnamToday(new Date());
    this.today.set(todayStr);

    const rec = this.record();
    if (this.isCorrect() && rec) {
      this.value.set(correctionFormValue(rec));
    } else {
      this.value.set(createFormValue(todayStr, this.startDate(), this.units()));
    }

    this.conflict.set(false);
    this.submitted.set(false);
    this.dirty.set(new Set());
    this.serverFieldErrors.set({});
    this.serverLineErrors.set({});
    this.serverGradesErrors.set([]);
    this.serverBalanceErrors.set([]);
    this.formErrors.set([]);
    this.traceId.set(null);
  }

  /**
   * Handles harvest date changes emitted by the calendar picker control.
   *
   * @param raw - Newly selected date value or null if cleared.
   * @returns {void}
   */
  protected onDateChange(raw: unknown): void {
    const formatted = raw instanceof Date && !isNaN(raw.getTime()) ? formatLocalDate(raw) : null;
    this.patch('harvestDate', formatted);
  }

  /**
   * Updates a string form field, tracks dirty state and clears related server errors.
   *
   * @param field - Name of the form field to update.
   * @param v - New string value or null.
   * @returns {void}
   */
  protected patch(field: 'harvestDate' | 'measurementUnitId', v: string | null): void {
    this.value.update((val) => ({ ...val, [field]: v }));
    this.dirty.update((current) => {
      const next = new Set(current);
      next.add(field);
      return next;
    });
    if (this.serverFieldErrors()[field]) {
      this.serverFieldErrors.update((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
    if (field === 'measurementUnitId') {
      this.serverBalanceErrors.set([]);
    }
  }

  /**
   * Updates the correction reason, tracks dirty state and clears related server errors.
   *
   * @param raw - Raw input value from the correction reason textarea.
   * @returns {void}
   */
  protected patchReason(raw: unknown): void {
    const text = typeof raw === 'string' ? raw : '';
    this.value.update((val) => ({ ...val, correctionReason: text }));
    this.dirty.update((current) => {
      const next = new Set(current);
      next.add('correctionReason');
      return next;
    });
    if (this.serverFieldErrors()['correctionReason']) {
      this.serverFieldErrors.update((current) => {
        const next = { ...current };
        delete next['correctionReason'];
        return next;
      });
    }
  }

  /**
   * Updates a numeric form field, tracks dirty state and clears related errors.
   *
   * @param field - Name of the numeric field to update.
   * @param raw - Raw value from the input number control.
   * @returns {void}
   */
  protected patchNumber(
    field: 'enteredQuantity' | 'estimatedDiscardedQuantityKg',
    raw: unknown,
  ): void {
    const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    this.value.update((val) => ({ ...val, [field]: num }));
    this.dirty.update((current) => {
      const next = new Set(current);
      next.add(field);
      return next;
    });
    if (this.serverFieldErrors()[field]) {
      this.serverFieldErrors.update((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
    this.serverBalanceErrors.set([]);
  }

  /**
   * Updates quantity for a specific harvest grade and clears associated grade and balance errors.
   *
   * @param gradeId - Identifier of the harvest grade being modified.
   * @param raw - Raw input value or null.
   * @returns {void}
   */
  protected patchGrade(gradeId: string, raw: unknown): void {
    const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    this.value.update((val) => ({
      ...val,
      gradeQuantities: {
        ...val.gradeQuantities,
        [gradeId]: num,
      },
    }));
    if (this.serverLineErrors()[gradeId]) {
      this.serverLineErrors.update((current) => {
        const next = { ...current };
        delete next[gradeId];
        return next;
      });
    }
    this.serverGradesErrors.set([]);
    this.serverBalanceErrors.set([]);
  }

  /**
   * Type guard checking whether a candidate option satisfies the HarvestUnitOption interface.
   *
   * @param option - Option object or unknown value from dropdown template.
   * @returns {boolean} True if option matches HarvestUnitOption shape.
   */
  protected isUnitOption(option: unknown): option is HarvestUnitOption {
    return (
      typeof option === 'object' &&
      option !== null &&
      'id' in option &&
      typeof option.id === 'string' &&
      'code' in option &&
      typeof option.code === 'string' &&
      'label' in option &&
      typeof option.label === 'string' &&
      'isInactive' in option &&
      typeof option.isInactive === 'boolean'
    );
  }

  /**
   * Retrieves the active error message translation key for a form field.
   *
   * @param field - Target field to evaluate.
   * @returns {string | null} Active error key or null if valid.
   */
  protected fieldError(field: HarvestRecordField): string | null {
    const server = this.serverFieldErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    if (!this.submitted() && !this.dirty().has(field)) {
      return null;
    }
    return this.clientErrors().fieldErrors[field] ?? null;
  }

  /**
   * Checks whether a form field currently exhibits an error.
   *
   * @param field - Target form field.
   * @returns {boolean} True if an error is present.
   */
  protected hasError(field: HarvestRecordField): boolean {
    return this.fieldError(field) !== null;
  }

  /**
   * Evaluates the error message translation key for a specific grade line.
   *
   * @param gradeId - Identifier of the harvest grade line.
   * @returns {string | null} Active error key or null if valid.
   */
  protected lineError(gradeId: string): string | null {
    const server = this.serverLineErrors()[gradeId];
    if (server && server.length > 0) {
      return server[0];
    }
    return this.clientErrors().gradeLineErrors[gradeId] ?? null;
  }

  /**
   * Formats a kilogram quantity according to the active language locale.
   *
   * @param value - Kilogram quantity to format.
   * @returns {string} Formatted number string or em-dash if null.
   */
  protected formatKg(value: number | null): string {
    return value === null ? '—' : formatQuantity(value, this.lang());
  }

  /**
   * Submits the harvest record form (creation or correction) to the backend service.
   *
   * @returns {Promise<void>} Resolves when submission processing completes.
   */
  protected async submit(): Promise<void> {
    if (this.service.saving()) {
      return;
    }
    this.submitted.set(true);
    this.traceId.set(null);

    if (hasHarvestFormErrors(this.clientErrors())) {
      this.formErrors.set(['Please check the highlighted fields.']);
      this.focusErrorSummary();
      return;
    }

    const generation = this.openGeneration;
    const attempt = ++this.notificationAttempt;
    /** @returns Whether this write still owns the mounted dialog. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      attempt === this.notificationAttempt;
    const effective = this.effectiveValue();

    if (this.isCorrect()) {
      const rec = this.baseRecord();
      if (!rec) {
        return;
      }
      this.conflict.set(false);
      const result = await this.service.correct(rec, effective, this.lines());

      if (generation !== this.openGeneration) {
        return;
      }

      if (result.ok) {
        const formattedDate = formatCalendarDate(rec.harvestDate);
        this.messageService.add({
          severity: 'success',
          summary: this.translate.instant('Harvest of {{date}} corrected', {
            date: formattedDate,
          }),
        });
        this.visible.set(false);
        this.saved.emit(rec.harvestDate);
        return;
      }

      this.handleError(
        result.error,
        generation,
        () => owns() && (result.ownsScope?.() ?? true),
        result.globallyHandled,
      );
      return;
    }

    const date = effective.harvestDate ?? '';
    const result = await this.service.create(effective, this.lines());

    if (generation !== this.openGeneration) {
      return;
    }

    if (result.ok) {
      const formattedDate = formatCalendarDate(date);
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Harvest of {{date}} recorded', {
          date: formattedDate,
        }),
      });
      this.visible.set(false);
      this.saved.emit(date);
      const { phiAssessment, hasPhiWarning, phiWarningDetails } = result.value;
      if (phiAssessment) {
        const violation = phiAssessment.status === 'Violation';
        const warningDetails = violation && hasPhiWarning ? phiWarningDetails : null;
        const safeHarvestDate = phiAssessment.earliestSafeHarvestDate;
        const detail =
          safeHarvestDate && !warningDetails?.includes(safeHarvestDate)
            ? [warningDetails, safeHarvestDate].filter(Boolean).join(' · ')
            : warningDetails;
        this.messageService.add({
          severity: violation ? 'error' : phiAssessment.status === 'Compliant' ? 'success' : 'warn',
          summary: this.translate.instant(PHI_STATUS_LABELS[phiAssessment.status]),
          detail: detail || undefined,
          sticky: violation,
        });
      }
      if (hasPhiWarning === true && phiAssessment?.status !== 'Violation') {
        this.messageService.add({
          severity: 'warn',
          summary: this.translate.instant('VietGAP pre-harvest interval warning'),
          detail: phiWarningDetails ?? undefined,
          sticky: true,
        });
      }
      return;
    }

    this.handleError(
      result.error,
      generation,
      () => owns() && (result.ownsScope?.() ?? true),
      result.globallyHandled,
    );
  }

  /**
   * Refreshes the base record after a concurrency conflict while preserving draft values.
   *
   * @param generation - Open dialog generation token to prevent race conditions.
   * @returns {Promise<void>} Resolves when conflict resolution finishes.
   */
  private async onConflict(generation: number): Promise<void> {
    const rec = this.baseRecord();
    if (!rec) {
      return;
    }
    const res = await this.service.refreshRecord(rec.id);
    if (generation !== this.openGeneration) {
      return;
    }
    if (res.ok) {
      this.baseRecord.set(res.value);
      this.conflict.set(true);
      this.formErrors.set([]);
      this.traceId.set(null);
      return;
    }
    if (res.error.kind === 'recordNotFound' || res.error.kind === 'seasonNotFound') {
      this.visible.set(false);
      this.closedWithPageError.emit(res.error.kind);
      return;
    }
    this.formErrors.set(["Couldn't save the correction. Your draft is kept. Try again."]);
    this.traceId.set(res.error.traceId ?? null);
    this.focusErrorSummary();
  }

  /**
   * Handles errors returned by the harvest record backend API.
   *
   * @param error - Parsed error details from the service.
   * @param generation - Open dialog generation token to check freshness.
   * @param owns - Checks the operation still belongs to the active dialog.
   * @param globallyHandled - Whether the interceptor owns the error notification.
   * @returns {void}
   */
  private handleError(
    error: ParsedHarvestRecordError,
    generation: number,
    owns: () => boolean,
    globallyHandled = false,
  ): void {
    switch (error.kind) {
      case 'validation':
      case 'gradesChanged':
      case 'unitInactive':
      case 'unitNotFound': {
        this.serverFieldErrors.set(error.fieldErrors);
        this.serverLineErrors.set(error.gradeLineErrors);
        this.serverGradesErrors.set(error.gradesErrors);
        this.serverBalanceErrors.set(error.balanceErrors);
        const hasFieldErrors =
          Object.keys(error.fieldErrors).length > 0 ||
          Object.keys(error.gradeLineErrors).length > 0 ||
          error.gradesErrors.length > 0 ||
          error.balanceErrors.length > 0;
        const key = error.formErrors.find(
          (message) => message !== 'Please check the highlighted fields.',
        );
        if (error.kind !== 'validation') {
          this.formErrors.set(key ? error.formErrors : ['Please check the highlighted fields.']);
        } else if (hasFieldErrors) {
          this.formErrors.set(['Please check the highlighted fields.']);
        }
        if (key && !globallyHandled && error.kind === 'validation') {
          void this.modalToast.show({ key, traceId: error.traceId, owns });
        }
        this.focusErrorSummary();
        break;
      }
      case 'seasonClosed':
      case 'seasonNotFound':
      case 'recordNotFound': {
        this.visible.set(false);
        this.closedWithPageError.emit(error.kind);
        break;
      }
      case 'concurrency': {
        if (this.isCorrect()) {
          void this.onConflict(generation);
          break;
        }
        this.formErrors.set(
          error.formErrors.length > 0
            ? error.formErrors
            : ["Couldn't record the harvest. Your draft is kept. Try again."],
        );
        this.traceId.set(error.traceId ?? null);
        this.focusErrorSummary();
        break;
      }
      case 'forbidden':
      case 'network':
      case 'unknown':
      default: {
        if (error.kind === 'discarded') {
          break;
        }
        const defaultMsg = this.isCorrect()
          ? "Couldn't save the correction. Your draft is kept. Try again."
          : "Couldn't record the harvest. Your draft is kept. Try again.";
        if (!globallyHandled) {
          void this.modalToast.show({
            key: error.formErrors[0] ?? defaultMsg,
            traceId: error.traceId,
            owns,
          });
        }
        break;
      }
    }
  }

  /**
   * Closes the dialog without saving any changes.
   *
   * @returns {void}
   */
  protected cancel(): void {
    this.visible.set(false);
  }

  /**
   * Schedules focus onto the error summary banner element after DOM update.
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
