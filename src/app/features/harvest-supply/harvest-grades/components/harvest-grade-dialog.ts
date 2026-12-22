import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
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
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { map, merge } from 'rxjs';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import {
  HARVEST_GRADE_DESCRIPTION_MAX_LENGTH,
  HARVEST_GRADE_NAME_MAX_LENGTH,
} from '../constants/harvest-grade.constants';
import {
  HarvestGradeErrorKind,
  HarvestGradeField,
  HarvestGradeFormValue,
  ParsedHarvestGradeError,
} from '../models/harvest-grade.model';
import { HarvestGradeService } from '../services/harvest-grade.service';
import {
  isGradeFormChanged,
  nextGradeOrder,
  normalizeGradeName,
  validateHarvestGradeForm,
} from '../utils/harvest-grade.util';

/**
 * Dialog component for creating and editing harvest grade configurations (UC-078).
 */
@Component({
  selector: 'app-harvest-grade-dialog',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    Dialog,
    ModalFocus,
    InputText,
    InputNumber,
    Textarea,
    Message,
    AppFormLabelComponent,
  ],
  templateUrl: './harvest-grade-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarvestGradeDialog {
  protected readonly service = inject(HarvestGradeService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly grade = input<HarvestGradeDto | null>(null);
  readonly grades = input<readonly HarvestGradeDto[]>([]);
  readonly varietyName = input<string>('');
  readonly saved = output<string>();
  readonly closedWithPageError = output<HarvestGradeErrorKind>();

  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;

  protected readonly nameMax = HARVEST_GRADE_NAME_MAX_LENGTH;
  protected readonly descriptionMax = HARVEST_GRADE_DESCRIPTION_MAX_LENGTH;

  protected readonly serverErrors = signal<Partial<Record<HarvestGradeField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly traceId = signal<string | null>(null);
  protected readonly submitted = signal<boolean>(false);
  /** Grades of the variety captured when the dialog opens; the list reloads before the dialog closes after a save. */
  private readonly openGrades = signal<readonly HarvestGradeDto[]>([]);

  protected readonly form = this.fb.group({
    gradeName: this.fb.control(''),
    gradeOrder: this.fb.control<number | null>(null),
    description: this.fb.control(''),
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  protected readonly isEdit = computed(() => this.grade() !== null);
  protected readonly isRetired = computed(() => this.grade()?.status === 'Retired');
  protected readonly clientErrors = computed(() =>
    validateHarvestGradeForm(
      this.toFormValue(this.formValue()),
      this.openGrades(),
      this.grade()?.id ?? null,
    ),
  );
  protected readonly nameLength = computed(
    () => normalizeGradeName(this.formValue().gradeName).length,
  );
  protected readonly descriptionLength = computed(() => this.formValue().description.trim().length);
  protected readonly canSave = computed(() => {
    const g = this.grade();
    return (
      !this.service.saving() &&
      Object.keys(this.clientErrors()).length === 0 &&
      (g === null || isGradeFormChanged(this.toFormValue(this.formValue()), g))
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    // Reset as soon as the dialog becomes visible, before the open animation renders stale state.
    effect(() => {
      if (this.visible()) {
        untracked(() => this.onShow());
      }
    });
  }

  /**
   * Resets form values, the captured grade list and error states when the harvest grade dialog opens.
   *
   * @returns {void}
   */
  protected onShow(): void {
    this.openGeneration += 1;
    const g = this.grade();
    this.openGrades.set(this.grades());
    this.form.reset(
      g
        ? {
            gradeName: g.gradeName,
            gradeOrder: g.gradeOrder,
            description: g.description ?? '',
          }
        : {
            gradeName: '',
            gradeOrder: nextGradeOrder(this.grades()),
            description: '',
          },
    );
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.traceId.set(null);
    this.submitted.set(false);
  }

  /**
   * Evaluates the active error message translation key for a harvest grade field.
   *
   * @param field - Field name to evaluate.
   * @returns {string | null} Translation key of the error or null if valid.
   */
  protected getFieldError(field: HarvestGradeField): string | null {
    const server = this.serverErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    const isTouched = this.form.controls[field].touched;
    if (!this.submitted() && !isTouched) {
      return null;
    }
    return this.clientErrors()[field] ?? null;
  }

  /**
   * Determines whether a field currently has an active error to display.
   *
   * @param field - Form field to check.
   * @returns {boolean} True if an error should be presented.
   */
  protected hasError(field: HarvestGradeField): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier for linking inputs to errors or helpers.
   *
   * @param field - Target form field.
   * @returns {string | null} DOM element ID of the active error or helper description.
   */
  protected getDescribedBy(field: HarvestGradeField): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    if (field === 'gradeOrder') {
      return 'gradeOrder-help';
    }
    return null;
  }

  /**
   * Clears server-reported validation errors for a specific field when modified by the user.
   *
   * @param field - Form field identifier whose error should be cleared.
   * @returns {void}
   */
  protected clearFieldError(field: HarvestGradeField): void {
    if (this.serverErrors()[field]) {
      this.serverErrors.update((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  }

  /**
   * Validates and submits harvest grade entries to the backend API.
   *
   * @returns {Promise<void>} Resolves once submission handling completes.
   */
  protected async submit(): Promise<void> {
    if (this.service.saving()) {
      return;
    }
    this.submitted.set(true);
    this.traceId.set(null);
    this.form.markAllAsTouched();

    if (Object.keys(this.clientErrors()).length > 0) {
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
    const value = this.toFormValue();
    const g = this.grade();
    const result = g ? await this.service.update(g, value) : await this.service.create(value);

    if (generation !== this.openGeneration) {
      return;
    }

    if (result.ok) {
      const normalizedName = normalizeGradeName(value.gradeName);
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant(g ? 'Grade {{name}} updated' : 'Grade {{name}} added', {
          name: normalizedName,
        }),
      });
      this.visible.set(false);
      this.saved.emit(normalizedName);
      return;
    }

    this.handleError(
      result.error,
      () => owns() && (result.ownsScope?.() ?? true),
      result.globallyHandled,
    );
  }

  /**
   * Processes API harvest grade failure responses according to classified error kinds.
   *
   * @param error - Parsed harvest grade failure details.
   * @param owns - Checks the operation still belongs to the active dialog.
   * @param globallyHandled - Whether the interceptor owns the error notification.
   * @returns {void}
   */
  private handleError(
    error: ParsedHarvestGradeError,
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
        this.focusErrorSummary();
        break;
      }
      case 'duplicateName': {
        this.serverErrors.set({ gradeName: error.fieldErrors.gradeName ?? [] });
        this.formErrors.set(['Please check the highlighted fields.']);
        this.focusErrorSummary();
        break;
      }
      case 'limitExceeded':
      case 'varietyInactive':
      case 'varietyNotFound':
      case 'gradeNotFound':
      case 'concurrency':
      case 'alreadyRetired':
      case 'cannotDeleteReferenced':
      case 'orchardNotFound': {
        this.visible.set(false);
        this.closedWithPageError.emit(error.kind);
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
            key: error.formErrors[0] ?? "Couldn't save the grade. Your draft is kept. Try again.",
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

  /**
   * Maps raw form control values into a HarvestGradeFormValue DTO.
   *
   * @param raw - Raw form control values, defaulting to current form values.
   * @returns {HarvestGradeFormValue} Normalized form values suitable for validation or submission.
   */
  private toFormValue(raw = this.form.getRawValue()): HarvestGradeFormValue {
    return {
      gradeName: raw.gradeName,
      gradeOrder: raw.gradeOrder,
      description: raw.description,
    };
  }
}
