import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CareTaskCreatedResponse as CareTaskCreatedResponseDto } from '@api/models/care-task-created-response';
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { LinkedTaskItem } from '@api/models/linked-task-item';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { CareTaskPlannedResourcesEditor } from '@app/composition/care-tasks/care-task-planned-resources-editor';
import {
  INSPECTION_FINDING_DATE_BOUNDS,
  INSPECTION_FINDING_LIMITS,
} from '@app/features/orchard-management/constants/inspection-finding.constants';
import {
  CareTaskTagSeverity,
  PlannedResourceRowErrors,
} from '@core/care-tasks/models/care-task.model';
import {
  InspectionFindingFailure,
  ShortageWarningDisplayItem,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { FindingService } from '../services/finding.service';
import {
  buildPlannedResourcesFormArray,
  extractPlannedResourcesAndSnapshot,
  resolveCareTaskStatusDisplay,
} from '@core/care-tasks/utils/care-task.util';
import {
  canModifyFinding,
  dateNotInPastVietnamValidator,
  formatInspectionFindingDate,
  minVietnamTodayDate,
  optionalTrimmedMaxLengthValidator,
  requiredTrimmedMaxLengthValidator,
  toCreateCorrectiveTaskRequest,
  toShortageWarningDisplayItems,
} from '@app/features/orchard-management/utils/inspection-finding.util';

/**
 * Corrective care tasks workspace embedded in `FindingDetail` (`UC-066`):
 * - Displays linked corrective tasks and backend truncation banner when `isCorrectiveTaskListTruncated === true`.
 * - Allows creating a new corrective care task while `status !== 'Resolved'` using `CareTaskPlannedResourcesEditor`.
 * - Stays on `FindingDetail` after creation, propagates `updatedFindingRowVersion`, displays detailed `shortageWarnings`,
 *   and offers a direct `<a pButton [routerLink]>` to `/care-tasks/:id`.
 */
@Component({
  selector: 'app-finding-corrective-task-panel',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DatePickerModule,
    InputTextModule,
    MessageModule,
    TagModule,
    TextareaModule,
    AppFormLabelComponent,
    CareTaskPlannedResourcesEditor,
  ],
  templateUrl: './finding-corrective-task-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FindingCorrectiveTaskPanel {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating corrective task creation and inventory lookups. */
  readonly service = inject(FindingService);
  /** Centralized route registry for linking to `/care-tasks/:id`. */
  readonly registry = ROUTE_LINKS;
  /** Length and lookup limits. */
  readonly limits = INSPECTION_FINDING_LIMITS;
  /** DatePicker calendar bounds. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Minimum execution date computed from today in Vietnam timezone (`UTC+7`). */
  readonly minExecutionDate = computed(() => minVietnamTodayDate());

  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly truncatedCorrectiveTasksKey =
    'Showing {{shown}} of {{total}} corrective care tasks. Open Care Tasks to see the full list.';
  protected readonly shortageDetailKey = 'Shortage: {{qty}} {{unit}}';

  private destroyed = false;
  private trackedFindingId: string | null = null;
  private uidSeed = 0;

  /** Loaded abnormal finding detail DTO. */
  readonly detail = input.required<FindingDetailDto>();

  /** Emits the updated `rowVersion` (`updatedFindingRowVersion`) after creating a corrective task. */
  readonly correctiveTaskCreated = output<string>();

  /** Requests silent detail reload on concurrency conflict or `AlreadyResolved`. */
  readonly reloadRequested = output<void>();

  protected readonly formOpen = signal(false);
  protected readonly submitted = signal(false);
  protected readonly submitting = signal(false);
  protected readonly resourcesDirty = signal(false);
  protected readonly submitError = signal<InspectionFindingFailure | null>(null);
  protected readonly serverFieldErrors = signal<Readonly<Record<string, string>>>({});
  protected readonly serverResourceErrors = signal<PlannedResourceRowErrors>({});
  protected readonly createdTask = signal<CareTaskCreatedResponseDto | null>(null);
  protected readonly shortageWarnings = signal<readonly ShortageWarningDisplayItem[]>([]);

  readonly form = new FormGroup({
    executionDate: new FormControl<Date | null>(minVietnamTodayDate(), [
      Validators.required,
      dateNotInPastVietnamValidator,
    ]),
    chosenTreatment: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        requiredTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.chosenTreatmentMaxLength),
      ],
    }),
    workInstructions: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        optionalTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.workInstructionsMaxLength),
      ],
    }),
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [optionalTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.notesMaxLength)],
    }),
    plannedResources: buildPlannedResourcesFormArray(
      this.fb,
      [],
      () => `corr-res-${++this.uidSeed}`,
    ),
  });

  protected readonly linkedTasks = computed<readonly LinkedTaskItem[]>(
    () => this.detail().linkedCorrectiveTasks ?? [],
  );
  protected readonly canCreate = computed(() => canModifyFinding(this.detail().status));
  protected readonly isTruncated = computed(() =>
    Boolean(this.detail().isCorrectiveTaskListTruncated),
  );
  protected readonly totalTaskCount = computed(
    () => this.detail().totalCorrectiveTaskCount ?? this.linkedTasks().length,
  );
  protected readonly isBusy = computed(() => this.submitting() || this.service.saving());

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    effect(() => {
      const finding = this.detail();
      const id = finding.id ?? null;
      const modifiable = canModifyFinding(finding.status);
      untracked(() => {
        if (this.trackedFindingId !== null && this.trackedFindingId !== id) {
          this.resetAllState(id);
        } else {
          this.trackedFindingId = id;
        }
        if (!modifiable) {
          this.closeAndResetForm();
        }
      });
    });
  }

  /**
   * Typed planned resources FormArray passed into `<app-care-task-planned-resources-editor>`.
   */
  get plannedResourcesArray() {
    return this.form.controls.plannedResources;
  }

  /**
   * Reports whether an open corrective task form or active submission holds unsaved edits.
   *
   * @returns {boolean} Unsaved state indicator for `FindingDetail.hasUnsavedChanges()`.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed) {
      return false;
    }
    if (this.submitting()) {
      return true;
    }
    return this.formOpen() && (this.form.dirty || this.resourcesDirty());
  }

  /**
   * Opens the corrective care task creation form and ensures active inventory lookup options are loaded.
   *
   * @returns {void}
   */
  openForm(): void {
    if (!this.canCreate() || this.isBusy()) {
      return;
    }
    this.submitted.set(false);
    this.submitError.set(null);
    this.serverFieldErrors.set({});
    this.serverResourceErrors.set({});
    this.resourcesDirty.set(false);
    this.form.reset({
      executionDate: minVietnamTodayDate(),
      chosenTreatment: '',
      workInstructions: '',
      notes: '',
    });
    this.form.controls.plannedResources.clear();
    this.form.markAsPristine();
    this.formOpen.set(true);
    void this.service.ensureInventoryItems();
  }

  /**
   * Cancels creating a corrective care task and clears form edits.
   *
   * @returns {void}
   */
  cancelForm(): void {
    this.closeAndResetForm();
  }

  /**
   * Retries loading orchard inventory items for `CareTaskPlannedResourcesEditor`.
   *
   * @returns {void}
   */
  onRetryInventory(): void {
    void this.service.reloadInventoryItems();
  }

  /**
   * Marks planned resource edits dirty and clears stale row-level server validation errors.
   *
   * @returns {void}
   */
  onPlannedResourcesChanged(): void {
    this.resourcesDirty.set(true);
    this.serverResourceErrors.set({});
  }

  /**
   * Clears server field error on edit.
   *
   * @param fieldName - Form control key edited by user.
   * @returns {void}
   */
  onFieldEdited(fieldName: string): void {
    const current = this.serverFieldErrors();
    if (Object.prototype.hasOwnProperty.call(current, fieldName)) {
      const next = { ...current };
      delete next[fieldName];
      this.serverFieldErrors.set(next);
    }
  }

  /**
   * Requests full reload of the parent `FindingDetail` when OCC or status conflicts occur.
   *
   * @returns {void}
   */
  onReloadRequested(): void {
    this.reloadRequested.emit();
  }

  /**
   * Formats a backend calendar date (`YYYY-MM-DD`) to `dd/MM/yyyy`.
   *
   * @param value - Backend calendar date string.
   * @returns {string} Formatted calendar date string.
   */
  formatDate(value: string | null | undefined): string {
    return formatInspectionFindingDate(value);
  }

  /**
   * Resolves localized label and PrimeNG severity for a linked care task status.
   *
   * @param status - Care task status token.
   * @returns {{ labelKey: string; severity: CareTaskTagSeverity }} Display metadata.
   */
  taskStatusDisplayOf(status: string | null | undefined): {
    labelKey: string;
    severity: CareTaskTagSeverity;
  } {
    return resolveCareTaskStatusDisplay(status);
  }

  /**
   * Resolves localized client or server validation error key for top-level form controls.
   *
   * @param fieldName - Form control name inside `form`.
   * @returns {string | null} Localized translation key or null when valid.
   */
  getFieldErrorKey(
    fieldName: 'executionDate' | 'chosenTreatment' | 'workInstructions' | 'notes',
  ): string | null {
    const ctrl = this.form.controls[fieldName];
    if ((ctrl.touched || ctrl.dirty || this.submitted()) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return fieldName === 'executionDate'
          ? 'Execution date is required.'
          : 'Chosen treatment is required.';
      }
      if (ctrl.errors['pastDate']) {
        return 'Execution date cannot be earlier than today.';
      }
      if (ctrl.errors['maxlength']) {
        if (fieldName === 'chosenTreatment') {
          return 'Chosen treatment must not exceed 500 characters.';
        }
        if (fieldName === 'workInstructions') {
          return 'Work instructions must not exceed 2000 characters.';
        }
        return 'Notes must not exceed 1000 characters.';
      }
    }
    return this.serverFieldErrors()[fieldName] ?? null;
  }

  /**
   * Submits `POST /api/orchards/{orchardId}/findings/{findingId}/corrective-tasks` (`UC-066`),
   * keeps the user on `FindingDetail`, propagates `updatedFindingRowVersion`, and surfaces
   * any `shortageWarnings` alongside a direct link to `/care-tasks/:id`.
   *
   * @returns {Promise<void>} Completes once request settles and parent reload notification fires.
   */
  async onSubmit(): Promise<void> {
    const finding = this.detail();
    const findingId = finding.id;
    if (!findingId || !this.canCreate() || this.isBusy()) {
      return;
    }

    this.submitted.set(true);
    this.form.markAllAsTouched();
    this.submitError.set(null);
    this.serverFieldErrors.set({});
    this.serverResourceErrors.set({});

    if (this.form.invalid) {
      return;
    }

    const raw = this.form.getRawValue();
    if (!(raw.executionDate instanceof Date)) {
      return;
    }

    const { items, snapshot } = extractPlannedResourcesAndSnapshot(
      this.form.controls.plannedResources,
    );

    const body = toCreateCorrectiveTaskRequest({
      executionDate: raw.executionDate,
      chosenTreatment: raw.chosenTreatment,
      workInstructions: raw.workInstructions,
      notes: raw.notes,
      findingRowVersion: finding.rowVersion ?? '',
      plannedResources: items,
    });

    this.submitting.set(true);
    const owns = (): boolean => !this.destroyed && this.detail().id === findingId;
    const res = await this.service.createCorrectiveTask(findingId, body, snapshot, owns);
    if (!owns()) {
      return;
    }

    this.submitting.set(false);
    if (res.ok) {
      this.createdTask.set(res.value);
      this.shortageWarnings.set(
        toShortageWarningDisplayItems(
          res.value.shortageWarnings,
          this.service.inventoryItems().options,
        ),
      );
      this.closeAndResetForm();
      this.notifySuccessToast('Corrective care task created.');
      this.correctiveTaskCreated.emit(res.value.updatedFindingRowVersion ?? '');
      return;
    }

    if (res.error.kind === 'discarded') {
      return;
    }

    this.submitError.set(res.error);
    this.serverFieldErrors.set(res.error.fieldErrors);
    this.serverResourceErrors.set(res.error.resourceErrors);

    if (res.error.kind === 'alreadyResolved') {
      this.reloadRequested.emit();
    }
  }

  /**
   * Closes the inline corrective task creation form and clears dirty state.
   *
   * @returns {void}
   */
  private closeAndResetForm(): void {
    this.formOpen.set(false);
    this.submitted.set(false);
    this.resourcesDirty.set(false);
    this.submitError.set(null);
    this.serverFieldErrors.set({});
    this.serverResourceErrors.set({});
    this.form.controls.plannedResources.clear();
    this.form.markAsPristine();
  }

  /**
   * Clears both form drafts and previous creation banners when switching finding IDs.
   *
   * @param nextFindingId - Newly displayed finding UUID.
   * @returns {void}
   */
  private resetAllState(nextFindingId: string | null): void {
    this.trackedFindingId = nextFindingId;
    this.closeAndResetForm();
    this.createdTask.set(null);
    this.shortageWarnings.set([]);
  }

  /**
   * Emits a localized success toast notification when global `MessageService` is available.
   *
   * @param messageKey - English translation key for toast detail.
   * @returns {void}
   */
  private notifySuccessToast(messageKey: string): void {
    if (!this.messageService) {
      return;
    }
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant(messageKey),
    });
  }
}
