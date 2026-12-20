import { NgTemplateOutlet } from '@angular/common';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { CreateCareTaskResponse as CreateCareTaskResponseDto } from '@api/models/create-care-task-response';
import { ScheduleCareTaskRequest as ScheduleCareTaskRequestDto } from '@api/models/schedule-care-task-request';
import { TaskResourceShortageWarningResponse as TaskResourceShortageWarningDto } from '@api/models/task-resource-shortage-warning-response';
import { AuthService } from '@core/auth/auth.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { isRecord } from '@shared/utils/type-guards.util';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { CareTaskExecutionPanel } from '../components/care-task-execution-panel';
import { CareTaskPlannedResourcesEditor } from '@app/composition/care-tasks/care-task-planned-resources-editor';
import { CareTaskSchedulePanel } from '../components/care-task-schedule-panel';
import { CareTaskVerificationPanel } from '../components/care-task-verification-panel';
import { CareTaskWorkerInvitationPanel } from '../components/care-task-worker-invitation-panel';
import {
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_EXECUTION_METHOD_OPTIONS,
  CARE_TASK_LIMITS,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CareTaskDetailViewState,
  CareTaskFailure,
  PlannedResourceRowDraft,
  PlannedResourceRowErrors,
} from '@core/care-tasks/models/care-task.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { CareTaskService } from '../services/care-task.service';
import {
  buildPlannedResourcesFormArray,
  canCancelCareTask,
  canEditCareTaskDetails,
  canRescheduleCareTask,
  canUpdateCareTaskNotes,
  extractCropSeasonStageOptions,
  extractExpectedCareOptions,
  extractPlannedResourcesAndSnapshot,
  formatCareTaskCalendarDate,
  isCalendarDateNotInPastVietnam,
  mergeTaskInventoryItemOptions,
  PlannedResourceFormGroup,
  resolveCareActionLabelKey,
  resolveCareTaskStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveExecutionMethodLabelKey,
  resolveTargetScopeLabelKey,
  todayVietnamMinDate,
  toCancelCareTaskRequest,
  toReservedQuantityByItem,
  toRescheduleCareTaskRequest,
  toUpdateCareTaskDetailsRequest,
  toUpdateCareTaskNotesRequest,
} from '@core/care-tasks/utils/care-task.util';
import {
  resolveCareRecurrenceLabelKey,
  resolveStageStatusDisplay,
} from '@core/crop-seasons/utils/crop-season.util';

interface SelectButtonOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Validator enforcing a rescheduled execution date is not in the past in Vietnam (`UTC+7`).
 *
 * @param control - Form control holding a `Date | null`.
 * @returns {ValidationErrors | null} `{ pastDate: true }` when before Vietnam today, else null.
 */
function rescheduleDateNotPastValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (!(value instanceof Date)) {
    return null;
  }
  return isCalendarDateNotInPastVietnam(value) ? null : { pastDate: true };
}

/**
 * Validator requiring non-whitespace text for mandatory reasons such as task cancellation.
 *
 * @param control - Form control holding string text.
 * @returns {ValidationErrors | null} `{ required: true }` when blank, else null.
 */
function nonBlankTextValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { required: true };
  }
  return null;
}

/**
 * Safely extracts inventory shortage warnings from Angular router navigation state without `any`.
 *
 * @param state - Candidate router navigation or browser history state object.
 * @returns {readonly TaskResourceShortageWarningDto[]} Extracted shortage warnings.
 */
function extractShortageWarningsFromState(
  state: unknown,
): readonly TaskResourceShortageWarningDto[] {
  if (!isRecord(state) || !Array.isArray(state['shortageWarnings'])) {
    return [];
  }
  const result: TaskResourceShortageWarningDto[] = [];
  for (const entry of state['shortageWarnings']) {
    if (!isRecord(entry)) {
      continue;
    }
    const inventoryItemId =
      typeof entry['inventoryItemId'] === 'string' ? entry['inventoryItemId'] : undefined;
    const shortageQuantity =
      typeof entry['shortageQuantity'] === 'number' ? entry['shortageQuantity'] : undefined;
    result.push({ inventoryItemId, shortageQuantity });
  }
  return result;
}

/**
 * Orchard care task detail and lifecycle action workspace (`UC-053`..`UC-055`).
 * Displays full schedule, scope, crop season linkage, reserved/shortage resources, and enforces
 * strict status-aware permissions:
 * - `UpdateDetails`: `Scheduled` only
 * - `Reschedule`: `Scheduled` only (`409 DetailsLockedAfterStart | InvalidStatusTransition` auto-sync)
 * - `Cancel`: `Scheduled | InProgress`
 * - `UpdateNotes`: `Scheduled | InProgress | Completed`
 */
@Component({
  selector: 'app-care-task-detail',
  imports: [
    NgTemplateOutlet,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    SelectButtonModule,
    DatePickerModule,
    TextareaModule,
    DialogModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    AppFormLabelComponent,
    CareTaskPlannedResourcesEditor,
    CareTaskSchedulePanel,
    CareTaskExecutionPanel,
    CareTaskVerificationPanel,
    CareTaskWorkerInvitationPanel,
  ],
  templateUrl: './care-task-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class CareTaskDetail implements OnInit, HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating care task reads, mutations, and orchard lookups. */
  readonly service = inject(CareTaskService);
  /** Centralized route registry for navigation back to schedule list. */
  readonly registry = ROUTE_LINKS;
  /** Length and decimal validation limits shared across action forms. */
  readonly limits = CARE_TASK_LIMITS;
  /** Calendar bounds for PrimeNG DatePicker. */
  readonly dateBounds = CARE_TASK_DATE_BOUNDS;
  /** Minimum selectable reschedule date based on Vietnam timezone (`UTC+7`). */
  readonly minRescheduleDate = computed(() => todayVietnamMinDate());

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private readonly translationTick = toSignal(this.translate.onTranslationChange, {
    initialValue: null,
  });
  private readonly executionPanel = viewChild(CareTaskExecutionPanel);
  private readonly schedulePanel = viewChild(CareTaskSchedulePanel);
  private readonly verificationPanel = viewChild(CareTaskVerificationPanel);
  private readonly workerInvitationPanel = viewChild(CareTaskWorkerInvitationPanel);

  private destroyed = false;
  private uidSeed = 0;
  private detailLoadToken = 0;
  private seasonEnrichToken = 0;

  /** Active route `:id` parameter tracked reactively. */
  readonly taskId = signal<string | null>(null);
  /** Loaded care task detail DTO. */
  readonly detail = signal<CareTaskDetailDto | null>(null);
  /** Optional crop season detail fetched quietly to render readable stage/expected-care names. */
  readonly enrichedSeasonDetail = signal<CropSeasonDetailDto | null>(null);

  readonly detailLoading = signal(false);
  readonly detailNotFound = signal(false);
  readonly detailError = signal<CareTaskFailure | null>(null);

  /** Inventory shortage warnings passed via router state on create or returned by updateDetails. */
  readonly shortageWarnings = signal<readonly TaskResourceShortageWarningDto[]>([]);

  /** Active mutually exclusive inline edit panel (`'none' | 'details' | 'notes'`). */
  readonly activeInlineMode = signal<'none' | 'details' | 'notes'>('none');
  readonly rescheduleDialogVisible = signal(false);
  readonly cancelDialogVisible = signal(false);
  readonly discardVisible = signal(false);

  private discardResolve: ((allow: boolean) => void) | null = null;

  /** Page-level action feedback and optimistic concurrency conflict banners. */
  readonly actionBannerSuccessKey = signal<string | null>(null);
  readonly actionBannerErrorKey = signal<string | null>(null);
  readonly actionBannerTraceId = signal<string | null>(null);
  readonly concurrencyConflictSource = signal<'details' | 'notes' | 'reschedule' | 'cancel' | null>(
    null,
  );

  /** Validation and error states scoped to Edit Details inline form. */
  readonly detailsSubmitted = signal(false);
  readonly detailsResourceDirty = signal(false);
  readonly detailsErrorKey = signal<string | null>(null);
  readonly detailsTraceId = signal<string | null>(null);
  readonly detailsServerFieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly detailsServerResourceErrors = signal<PlannedResourceRowErrors>({});
  readonly detailsUnmappedErrors = signal<readonly string[]>([]);

  /** Validation and error states scoped to Edit Notes inline form. */
  readonly notesSubmitted = signal(false);
  readonly notesErrorKey = signal<string | null>(null);
  readonly notesTraceId = signal<string | null>(null);
  readonly notesServerFieldErrors = signal<Readonly<Record<string, string>>>({});

  /** Validation and error states scoped to Reschedule modal dialog. */
  readonly rescheduleSubmitted = signal(false);
  readonly rescheduleErrorKey = signal<string | null>(null);
  readonly rescheduleTraceId = signal<string | null>(null);
  readonly rescheduleServerFieldErrors = signal<Readonly<Record<string, string>>>({});

  /** Validation and error states scoped to Cancel Task modal dialog. */
  readonly cancelSubmitted = signal(false);
  readonly cancelErrorKey = signal<string | null>(null);
  readonly cancelTraceId = signal<string | null>(null);
  readonly cancelServerFieldErrors = signal<Readonly<Record<string, string>>>({});

  /** Reactive inline details form (`UC-053`, editable only when `status === 'Scheduled'`). */
  readonly detailsForm = new FormGroup({
    executionMethod: new FormControl<CareTaskExecutionMethod>('Worker', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    workInstructions: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(CARE_TASK_LIMITS.workInstructionsMaxLength)],
    }),
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(CARE_TASK_LIMITS.notesMaxLength)],
    }),
    plannedResources: buildPlannedResourcesFormArray(
      this.fb,
      [],
      () => `res-detail-${++this.uidSeed}`,
    ),
  });

  /** Reactive inline notes form (`UC-053`, editable on `Scheduled | InProgress | Completed`). */
  readonly notesForm = new FormGroup({
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(CARE_TASK_LIMITS.notesMaxLength)],
    }),
  });

  /** Reactive reschedule dialog form (`UC-054`, permitted strictly on `Scheduled`). */
  readonly rescheduleForm = new FormGroup({
    newExecutionDate: new FormControl<Date | null>(null, [
      Validators.required,
      rescheduleDateNotPastValidator,
    ]),
    reason: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(CARE_TASK_LIMITS.rescheduleReasonMaxLength)],
    }),
  });

  /** Reactive cancel dialog form (`UC-055`, permitted on `Scheduled | InProgress`). */
  readonly cancelForm = new FormGroup({
    cancellationReason: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        nonBlankTextValidator,
        Validators.maxLength(CARE_TASK_LIMITS.cancellationReasonMaxLength),
      ],
    }),
  });

  /** Composite detail page state across route, orchard bootstrap, loading, 404, and ready states. */
  readonly viewState = computed<CareTaskDetailViewState>(() => {
    const id = this.taskId();
    if (!id || !isValidUuid(id)) {
      return 'invalidId';
    }
    const orchardState = this.service.orchardState();
    if (orchardState === 'noOrchard' || orchardState === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchardState === 'error') {
      return 'error';
    }
    if (orchardState === 'idle' || orchardState === 'loading') {
      return 'loading';
    }
    if (this.detailNotFound()) {
      return 'notFound';
    }
    if (this.detailLoading() && this.detail() === null) {
      return 'loading';
    }
    if (this.detailError() !== null && this.detail() === null) {
      return 'error';
    }
    if (this.detail() !== null) {
      return 'ready';
    }
    return 'loading';
  });

  /** Strict status-aware action permissions. */
  readonly canEditDetails = computed(() => canEditCareTaskDetails(this.detail()?.status));
  readonly canReschedule = computed(() => canRescheduleCareTask(this.detail()?.status));
  readonly canCancel = computed(() => canCancelCareTask(this.detail()?.status));
  readonly canUpdateNotes = computed(() => canUpdateCareTaskNotes(this.detail()?.status));
  protected readonly canSchedule = computed(() => {
    const task = this.detail();
    return (
      task?.status === 'PendingScheduling' &&
      task.canSchedule === true &&
      task.memberOrchardId === this.service.orchardId() &&
      this.auth.sessionState() === 'authenticated' &&
      this.auth.currentRole() === 'OrchardOwner'
    );
  });

  /** Localized execution method SelectButton options. */
  readonly executionMethodOptions = computed<SelectButtonOption<CareTaskExecutionMethod>[]>(() => {
    this.langTick();
    return CARE_TASK_EXECUTION_METHOD_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /**
   * Inventory lookup merged with existing task resources so retired inventory items
   * continue to appear in the edit details selector without breaking validation.
   */
  readonly mergedInventoryLookup = computed<LookupCollectionState<InventoryItemLookupOption>>(
    () => {
      const base = this.service.inventoryItems();
      const taskResources = this.detail()?.resources;
      return {
        ...base,
        options: mergeTaskInventoryItemOptions(base.options, taskResources),
      };
    },
  );

  /** Quantity this task reserves per inventory item, used to show availability while editing its resources. */
  readonly reservedQuantityByItem = computed<ReadonlyMap<string, number>>(() =>
    toReservedQuantityByItem(this.detail()?.resources),
  );

  /** True when navigation-state warnings or persisted resource rows indicate an inventory shortage. */
  readonly hasResourceShortage = computed<boolean>(() => {
    if (this.shortageWarnings().length > 0) {
      return true;
    }
    return this.detail()?.resources.some((res) => res.isShortage) ?? false;
  });

  /** Human-readable crop season name resolved from orchard crop season lookup or enriched detail. */
  readonly cropSeasonDisplayName = computed<string | null>(() => {
    const task = this.detail();
    if (!task?.cropSeasonId) {
      return null;
    }
    const enriched = this.enrichedSeasonDetail();
    if (enriched && enriched.id === task.cropSeasonId && enriched.seasonName) {
      return enriched.seasonName;
    }
    const option = this.service
      .allCropSeasons()
      .options.find((opt) => opt.id === task.cropSeasonId);
    return option?.name ?? task.cropSeasonId;
  });

  /** Human-readable crop season stage label resolved from enriched season detail when loaded. */
  readonly cropSeasonStageDisplayName = computed<string | null>(() => {
    const task = this.detail();
    if (!task?.cropSeasonStageId) {
      return null;
    }
    const stage = extractCropSeasonStageOptions(this.enrichedSeasonDetail()).find(
      (opt) => opt.id === task.cropSeasonStageId,
    );
    if (!stage) {
      return null;
    }
    this.langTick();
    this.translationTick();
    const name = stage.stageOrder > 0 ? `${stage.stageOrder}. ${stage.stageName}` : stage.stageName;
    const status = stage.status
      ? this.translate.instant(resolveStageStatusDisplay(stage.status).labelKey)
      : '';
    return status ? this.translate.instant('{{name}} ({{status}})', { name, status }) : name;
  });

  /** Human-readable expected care label resolved from enriched season detail when loaded. */
  readonly expectedCareDisplayName = computed<string | null>(() => {
    const task = this.detail();
    if (!task?.expectedCareId) {
      return null;
    }
    const expectedCare = extractExpectedCareOptions(
      this.enrichedSeasonDetail(),
      task.cropSeasonStageId ?? null,
    ).find((opt) => opt.id === task.expectedCareId);
    this.langTick();
    this.translationTick();
    if (!expectedCare) {
      return this.translate.instant('Care task name unavailable');
    }
    const nameKey = resolveCareActionLabelKey(expectedCare.careType);
    const name = nameKey ? this.translate.instant(nameKey) : expectedCare.careType;
    const date = formatCareTaskCalendarDate(expectedCare.expectedDate);
    const recurrenceKey = resolveCareRecurrenceLabelKey(expectedCare.recurrence);
    const recurrence = recurrenceKey ? this.translate.instant(recurrenceKey) : '';
    const details = [date !== '—' ? date : '', recurrence].filter(Boolean).join(' · ');
    return details ? this.translate.instant('{{name}} ({{details}})', { name, details }) : name;
  });

  /** Human-readable target zone label resolved from orchard zone lookup when available. */
  readonly targetZoneDisplayName = computed<string | null>(() => {
    const zoneId = this.detail()?.targetZoneId;
    if (!zoneId) {
      return null;
    }
    const zone = this.service.zones().options.find((opt) => opt.id === zoneId);
    return zone?.label ?? zoneId;
  });

  /** Typed FormArray accessor passed to `<app-care-task-planned-resources-editor>`. */
  get detailsResourcesArray(): FormArray<PlannedResourceFormGroup> {
    return this.detailsForm.controls.plannedResources;
  }

  /** Readonly check verifying mounted component owns async responses. */
  private readonly owns = (): boolean => !this.destroyed;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.discardResolve?.(false);
      this.discardResolve = null;
    });

    effect(() => {
      const id = this.taskId();
      const orchardState = this.service.orchardState();
      const orchardId = this.service.orchardId();
      if (orchardState === 'ready' && id && isValidUuid(id) && !this.destroyed) {
        untracked(() => {
          const detail = this.detail();
          if (detail && detail.memberOrchardId !== orchardId) {
            this.resetAllDetailState();
          }
          void this.service.ensureZones();
          void this.service.ensureAllCropSeasons();
          void this.service.ensureInventoryItems();
          void this.loadDetail(id, true);
        });
      }
    });
  }

  ngOnInit(): void {
    const state = this.router.currentNavigation()?.extras.state ?? history.state;
    const warnings = extractShortageWarningsFromState(state);
    if (warnings.length > 0) {
      this.shortageWarnings.set(warnings);
    }

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id')?.trim() ?? null;
      const previousId = this.taskId();
      this.taskId.set(id);

      if (previousId !== null && previousId !== id) {
        this.resetAllDetailState();
      }
    });

    void this.service.ensureOrchardReady();
  }

  /**
   * Returns true when any inline edit form, open action modal, or active save holds unsaved work.
   *
   * @returns {boolean} Guard check for `dirtyNavigationGuard`.
   */
  hasUnsavedChanges(): boolean {
    if (!this.owns()) {
      return false;
    }
    if (this.service.saving() || this.service.uploadingPhotos()) {
      return true;
    }
    const mode = this.activeInlineMode();
    if (mode === 'details' && (this.detailsForm.dirty || this.detailsResourceDirty())) {
      return true;
    }
    if (mode === 'notes' && this.notesForm.dirty) {
      return true;
    }
    if (this.rescheduleDialogVisible() && this.rescheduleForm.dirty) {
      return true;
    }
    if (this.cancelDialogVisible() && this.cancelForm.dirty) {
      return true;
    }
    if (this.executionPanel()?.hasUnsavedChanges()) {
      return true;
    }
    if (this.verificationPanel()?.hasUnsavedChanges()) {
      return true;
    }
    if (this.workerInvitationPanel()?.hasUnsavedChanges()) {
      return true;
    }
    return this.schedulePanel()?.hasUnsavedChanges() ?? false;
  }

  /**
   * Opens the in-app confirmation dialog before allowing route deactivation with unsaved edits.
   *
   * @returns {Promise<boolean>} Resolves true to discard changes and leave, false to stay.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.service.saving() || this.service.uploadingPhotos()) {
      return Promise.resolve(false);
    }
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }

  /**
   * Handles a completed execution, verification, rework, or worker invitation mutation from child panels
   * by surfacing the success banner and quietly refreshing `CareTaskDetailDto`.
   *
   * @param successMessageKey - Localized English translation key emitted by the child panel.
   * @returns {Promise<void>} Resolves once detail refresh completes.
   */
  async onChildPanelMutated(successMessageKey: string): Promise<void> {
    const id = this.taskId();
    if (!id) {
      return;
    }
    this.clearActionBanners();
    this.actionBannerSuccessKey.set(successMessageKey);
    if (
      this.activeInlineMode() === 'details' &&
      !this.detailsForm.dirty &&
      !this.detailsResourceDirty()
    ) {
      this.activeInlineMode.set('none');
    } else if (this.activeInlineMode() === 'notes' && !this.notesForm.dirty) {
      this.activeInlineMode.set('none');
    }
    await this.reloadQuietly(id);
  }

  /**
   * Handles a child panel reload request after concurrency conflict or status transition mismatch.
   *
   * @returns {Promise<void>} Resolves once latest `CareTaskDetailDto` is reloaded.
   */
  async onChildPanelReloadRequested(): Promise<void> {
    const id = this.taskId();
    if (!id) {
      return;
    }
    await this.reloadQuietly(id);
  }

  /**
   * Applies a successful arrangement and refreshes the same task from the server.
   *
   * @param event - The mutation response and the selected execution details.
   * @returns {Promise<void>} Completion of the detail refresh.
   */
  protected async onScheduled(event: {
    result: CreateCareTaskResponseDto;
    request: ScheduleCareTaskRequestDto;
  }): Promise<void> {
    const task = this.detail();
    const id = this.taskId();
    const { result, request } = event;
    if (!this.canSchedule() || !task || !id || result.id !== task.id || !result.rowVersion) {
      return;
    }
    this.clearActionBanners();
    this.actionBannerSuccessKey.set('Care task scheduled.');
    this.shortageWarnings.set(result.shortageWarnings ?? []);
    this.detail.set({
      ...task,
      status: 'Scheduled',
      canSchedule: false,
      rowVersion: result.rowVersion,
      executionDate: request.executionDate,
      executionMethod: request.executionMethod,
      targetScope: request.targetScope,
      targetZoneId: request.targetZoneId,
      targetRowId: request.targetRowId,
      targetPlantId: request.targetPlantId,
      specificPlantIds: request.specificPlantIds ?? [],
      workInstructions: request.workInstructions,
      notes: request.notes,
    });
    await this.reloadQuietly(id);
  }

  /**
   * Merges a fresh server snapshot without remounting an eligible owner's draft.
   *
   * @param latest - Refreshed care task detail.
   * @returns {void}
   */
  protected onScheduleRefreshed(latest: CareTaskDetailDto): void {
    const task = this.detail();
    if (
      !this.canSchedule() ||
      latest.id !== task?.id ||
      latest.memberOrchardId !== task.memberOrchardId
    ) {
      return;
    }
    this.detailLoadToken++;
    this.detail.set(latest);
    if (latest.status !== 'PendingScheduling' || !latest.canSchedule) {
      this.actionBannerErrorKey.set('This care task can no longer be scheduled.');
    }
  }

  /**
   * Replaces the editor with the existing not-found view when its task disappears.
   *
   * @returns {void}
   */
  protected onScheduleUnavailable(): void {
    this.detailLoadToken++;
    this.detail.set(null);
    this.detailNotFound.set(true);
  }

  /**
   * Resolves the discard-unsaved-changes confirmation dialog and hides it.
   *
   * @param accept - True to discard edits and leave; false to stay on page.
   * @returns {void}
   */
  resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Handles PrimeNG dialog visibility changes when dismissed via Escape or close button.
   *
   * @param visible - Requested dialog visibility state.
   * @returns {void}
   */
  onDiscardVisibleChange(visible: boolean): void {
    if (!visible) {
      this.resolveDiscard(false);
    }
  }

  /**
   * Prompts browser unload warning when navigating away with unsaved inline or modal edits.
   *
   * @param event - Native `beforeunload` event.
   * @returns {void}
   */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * Retries orchard bootstrap or initial detail loading after an error state.
   *
   * @returns {Promise<void>} Resolves once retry completes.
   */
  async onRetry(): Promise<void> {
    if (this.service.orchardState() !== 'ready') {
      await this.service.ensureOrchardReady(true);
      return;
    }
    const id = this.taskId();
    if (id && isValidUuid(id)) {
      await this.loadDetail(id, false);
    }
  }

  /**
   * Retries loading orchard inventory items for the Edit Details resource selector.
   *
   * @returns {Promise<void>} Resolves once inventory lookup finishes.
   */
  async onRetryInventory(): Promise<void> {
    await this.service.reloadInventoryItems();
  }

  /**
   * Opens the inline Edit Details panel pre-populated with current task values (`Scheduled` only).
   *
   * @returns {void}
   */
  openEditDetails(): void {
    const task = this.detail();
    if (!task?.executionMethod || !this.canEditDetails()) {
      return;
    }

    this.clearActionBanners();
    this.detailsSubmitted.set(false);
    this.detailsResourceDirty.set(false);
    this.detailsErrorKey.set(null);
    this.detailsTraceId.set(null);
    this.detailsServerFieldErrors.set({});
    this.detailsServerResourceErrors.set({});
    this.detailsUnmappedErrors.set([]);

    const drafts: PlannedResourceRowDraft[] = task.resources.map((res) => ({
      uid: `res-detail-${++this.uidSeed}`,
      inventoryItemId: res.inventoryItemId,
      plannedQuantity: res.plannedQuantity,
    }));

    const rebuiltResources = buildPlannedResourcesFormArray(
      this.fb,
      drafts,
      () => `res-detail-${++this.uidSeed}`,
    );
    this.detailsForm.setControl('plannedResources', rebuiltResources);
    this.detailsForm.controls.executionMethod.setValue(task.executionMethod);
    this.detailsForm.controls.workInstructions.setValue(task.workInstructions ?? '');
    this.detailsForm.controls.notes.setValue(task.notes ?? '');
    this.detailsForm.markAsPristine();
    this.detailsForm.markAsUntouched();
    this.activeInlineMode.set('details');
  }

  /**
   * Cancels inline Edit Details mode and discards uncommitted detail edits.
   *
   * @returns {void}
   */
  cancelEditDetails(): void {
    this.detailsForm.markAsPristine();
    this.detailsResourceDirty.set(false);
    this.detailsErrorKey.set(null);
    this.detailsTraceId.set(null);
    this.detailsServerFieldErrors.set({});
    this.detailsServerResourceErrors.set({});
    this.detailsUnmappedErrors.set([]);
    this.activeInlineMode.set('none');
  }

  /**
   * Records dirty state when planned resource rows inside Edit Details change.
   *
   * @returns {void}
   */
  onDetailsResourcesChanged(): void {
    this.detailsResourceDirty.set(true);
    this.detailsErrorKey.set(null);
    this.detailsServerResourceErrors.set({});
  }

  /**
   * Submits `PUT /api/care-tasks/{id}/details` (`UC-053`), handling concurrency conflicts
   * and `409 CareTask.DetailsLockedAfterStart` gracefully.
   *
   * @returns {Promise<void>} Resolves once save and optional state sync finish.
   */
  async submitUpdateDetails(): Promise<void> {
    const task = this.detail();
    if (!task || !this.canEditDetails() || this.service.saving()) {
      return;
    }

    this.detailsSubmitted.set(true);
    this.detailsErrorKey.set(null);
    this.detailsTraceId.set(null);
    this.detailsServerFieldErrors.set({});
    this.detailsServerResourceErrors.set({});
    this.detailsUnmappedErrors.set([]);
    this.concurrencyConflictSource.set(null);
    this.detailsForm.markAllAsTouched();

    if (this.detailsForm.invalid || this.detailsForm.controls.plannedResources.invalid) {
      return;
    }

    const raw = this.detailsForm.getRawValue();
    const { items, snapshot } = extractPlannedResourcesAndSnapshot(
      this.detailsForm.controls.plannedResources,
    );
    const body = toUpdateCareTaskDetailsRequest({
      executionMethod: raw.executionMethod,
      workInstructions: raw.workInstructions,
      notes: raw.notes,
      plannedResources: items,
      rowVersion: task.rowVersion,
    });

    const result = await this.service.updateDetails(task.id, body, snapshot, this.owns);
    if (!this.owns()) {
      return;
    }

    if (!result.ok) {
      await this.handleMutationFailure(result.error, 'details', task.id);
      return;
    }

    this.detailsForm.markAsPristine();
    this.detailsResourceDirty.set(false);
    this.activeInlineMode.set('none');
    this.shortageWarnings.set(result.value.shortageWarnings ?? []);
    this.detail.update((current) =>
      current
        ? {
            ...current,
            executionMethod: body.executionMethod,
            workInstructions: body.workInstructions,
            notes: body.notes,
            rowVersion: result.value.rowVersion ?? current.rowVersion,
          }
        : current,
    );
    this.actionBannerErrorKey.set(null);
    this.actionBannerTraceId.set(null);
    this.actionBannerSuccessKey.set('Care task details updated.');
    await this.reloadQuietly(task.id);
  }

  /**
   * Opens the inline Edit Notes panel (`Scheduled | InProgress | Completed`).
   *
   * @returns {void}
   */
  openEditNotes(): void {
    const task = this.detail();
    if (!task || !this.canUpdateNotes()) {
      return;
    }

    this.clearActionBanners();
    this.notesSubmitted.set(false);
    this.notesErrorKey.set(null);
    this.notesTraceId.set(null);
    this.notesServerFieldErrors.set({});
    this.notesForm.reset({ notes: task.notes ?? '' });
    this.notesForm.markAsPristine();
    this.activeInlineMode.set('notes');
  }

  /**
   * Cancels inline Edit Notes mode and discards draft note changes.
   *
   * @returns {void}
   */
  cancelEditNotes(): void {
    this.notesForm.markAsPristine();
    this.notesErrorKey.set(null);
    this.notesTraceId.set(null);
    this.notesServerFieldErrors.set({});
    this.activeInlineMode.set('none');
  }

  /**
   * Submits `PATCH /api/care-tasks/{id}/notes` (`UC-053`).
   *
   * @returns {Promise<void>} Resolves once notes update and state sync complete.
   */
  async submitUpdateNotes(): Promise<void> {
    const task = this.detail();
    if (!task || !this.canUpdateNotes() || this.service.saving()) {
      return;
    }

    this.notesSubmitted.set(true);
    this.notesErrorKey.set(null);
    this.notesTraceId.set(null);
    this.notesServerFieldErrors.set({});
    this.concurrencyConflictSource.set(null);
    this.notesForm.markAllAsTouched();

    if (this.notesForm.invalid) {
      return;
    }

    const body = toUpdateCareTaskNotesRequest(
      this.notesForm.controls.notes.getRawValue(),
      task.rowVersion,
    );
    const result = await this.service.updateNotes(task.id, body, this.owns);
    if (!this.owns()) {
      return;
    }

    if (!result.ok) {
      await this.handleMutationFailure(result.error, 'notes', task.id);
      return;
    }

    this.notesForm.markAsPristine();
    this.activeInlineMode.set('none');
    this.detail.update((current) =>
      current
        ? {
            ...current,
            notes: result.value.notes ?? body.notes,
            rowVersion: result.value.rowVersion ?? current.rowVersion,
          }
        : current,
    );
    this.actionBannerErrorKey.set(null);
    this.actionBannerTraceId.set(null);
    this.actionBannerSuccessKey.set('Care task notes updated.');
  }

  /**
   * Opens the Reschedule Care Task modal dialog (`UC-054`, permitted strictly on `Scheduled`).
   *
   * @returns {void}
   */
  openRescheduleDialog(): void {
    const task = this.detail();
    if (!task || !this.canReschedule()) {
      return;
    }

    this.clearActionBanners();
    this.rescheduleSubmitted.set(false);
    this.rescheduleErrorKey.set(null);
    this.rescheduleTraceId.set(null);
    this.rescheduleServerFieldErrors.set({});
    this.rescheduleForm.reset({
      newExecutionDate: null,
      reason: '',
    });
    this.rescheduleForm.markAsPristine();
    this.rescheduleDialogVisible.set(true);
  }

  /**
   * Synchronizes PrimeNG dialog visibility changes while preventing dismissal during active saves.
   *
   * @param visible - Requested next dialog visibility state.
   * @returns {void}
   */
  onRescheduleVisibleChange(visible: boolean): void {
    if (!visible && this.service.saving()) {
      return;
    }
    if (!visible) {
      this.rescheduleForm.markAsPristine();
      this.rescheduleErrorKey.set(null);
      this.rescheduleTraceId.set(null);
      this.rescheduleServerFieldErrors.set({});
    }
    this.rescheduleDialogVisible.set(visible);
  }

  /**
   * Submits `PATCH /api/care-tasks/{id}/reschedule` (`UC-054`).
   * On `409 CareTask.DetailsLockedAfterStart` or `409 CareTask.InvalidStatusTransition`,
   * closes the reschedule dialog, displays the localized status-locked error banner,
   * and immediately reloads `getById(id)` to synchronize server status.
   *
   * @returns {Promise<void>} Resolves once reschedule mutation and any reload finish.
   */
  async submitReschedule(): Promise<void> {
    const task = this.detail();
    if (!task || !this.canReschedule() || this.service.saving()) {
      return;
    }

    this.rescheduleSubmitted.set(true);
    this.rescheduleErrorKey.set(null);
    this.rescheduleTraceId.set(null);
    this.rescheduleServerFieldErrors.set({});
    this.concurrencyConflictSource.set(null);
    this.rescheduleForm.markAllAsTouched();

    if (this.rescheduleForm.invalid) {
      return;
    }

    const raw = this.rescheduleForm.getRawValue();
    if (!(raw.newExecutionDate instanceof Date)) {
      return;
    }

    const body = toRescheduleCareTaskRequest(raw.newExecutionDate, raw.reason, task.rowVersion);
    const result = await this.service.reschedule(task.id, body, this.owns);
    if (!this.owns()) {
      return;
    }

    if (!result.ok) {
      await this.handleMutationFailure(result.error, 'reschedule', task.id);
      return;
    }

    this.rescheduleForm.markAsPristine();
    this.rescheduleDialogVisible.set(false);
    this.detail.update((current) =>
      current
        ? {
            ...current,
            executionDate: result.value.executionDate ?? body.newExecutionDate,
            rowVersion: result.value.rowVersion ?? current.rowVersion,
            isOverdue: false,
          }
        : current,
    );
    this.actionBannerErrorKey.set(null);
    this.actionBannerTraceId.set(null);
    this.actionBannerSuccessKey.set('Care task rescheduled.');
    await this.reloadQuietly(task.id);
  }

  /**
   * Opens the Cancel Care Task modal dialog (`UC-055`, permitted on `Scheduled | InProgress`).
   *
   * @returns {void}
   */
  openCancelDialog(): void {
    const task = this.detail();
    if (!task || !this.canCancel()) {
      return;
    }

    this.clearActionBanners();
    this.cancelSubmitted.set(false);
    this.cancelErrorKey.set(null);
    this.cancelTraceId.set(null);
    this.cancelServerFieldErrors.set({});
    this.cancelForm.reset({ cancellationReason: '' });
    this.cancelForm.markAsPristine();
    this.cancelDialogVisible.set(true);
  }

  /**
   * Synchronizes Cancel dialog visibility changes while preventing dismissal during active saves.
   *
   * @param visible - Requested next dialog visibility state.
   * @returns {void}
   */
  onCancelVisibleChange(visible: boolean): void {
    if (!visible && this.service.saving()) {
      return;
    }
    if (!visible) {
      this.cancelForm.markAsPristine();
      this.cancelErrorKey.set(null);
      this.cancelTraceId.set(null);
      this.cancelServerFieldErrors.set({});
    }
    this.cancelDialogVisible.set(visible);
  }

  /**
   * Submits `POST /api/care-tasks/{id}/cancel` (`UC-055`).
   *
   * @returns {Promise<void>} Resolves once cancellation and state sync complete.
   */
  async submitCancel(): Promise<void> {
    const task = this.detail();
    if (!task || !this.canCancel() || this.service.saving()) {
      return;
    }

    this.cancelSubmitted.set(true);
    this.cancelErrorKey.set(null);
    this.cancelTraceId.set(null);
    this.cancelServerFieldErrors.set({});
    this.concurrencyConflictSource.set(null);
    this.cancelForm.markAllAsTouched();

    if (this.cancelForm.invalid) {
      return;
    }

    const body = toCancelCareTaskRequest(
      this.cancelForm.controls.cancellationReason.getRawValue(),
      task.rowVersion,
    );
    const result = await this.service.cancel(task.id, body, this.owns);
    if (!this.owns()) {
      return;
    }

    if (!result.ok) {
      await this.handleMutationFailure(result.error, 'cancel', task.id);
      return;
    }

    this.cancelForm.markAsPristine();
    this.cancelDialogVisible.set(false);
    this.activeInlineMode.set('none');
    this.detail.update((current) =>
      current
        ? {
            ...current,
            status: result.value.status ?? 'Cancelled',
            rowVersion: result.value.rowVersion ?? current.rowVersion,
            isOverdue: false,
          }
        : current,
    );
    this.actionBannerErrorKey.set(null);
    this.actionBannerTraceId.set(null);
    this.actionBannerSuccessKey.set('Care task cancelled.');
    await this.reloadQuietly(task.id);
  }

  /**
   * Reloads latest server data after a `409 Common.ConcurrencyConflict` banner prompt,
   * closing any conflicting active edit panel or modal cleanly once refreshed.
   *
   * @returns {Promise<void>} Resolves once fresh care task details load.
   */
  async reloadLatestAfterConflict(): Promise<void> {
    const id = this.taskId();
    if (!id || !isValidUuid(id)) {
      return;
    }

    this.concurrencyConflictSource.set(null);
    this.actionBannerErrorKey.set(null);
    this.actionBannerTraceId.set(null);
    this.activeInlineMode.set('none');
    this.rescheduleDialogVisible.set(false);
    this.cancelDialogVisible.set(false);
    this.detailsForm.markAsPristine();
    this.detailsResourceDirty.set(false);
    this.notesForm.markAsPristine();
    this.rescheduleForm.markAsPristine();
    this.cancelForm.markAsPristine();

    await this.loadDetail(id, false);
  }

  /**
   * Resolves localized validation error key for Edit Details fields.
   *
   * @param field - Details control key (`executionMethod | workInstructions | notes`).
   * @returns {string | null} Localized translation key or null.
   */
  getDetailsFieldError(field: 'executionMethod' | 'workInstructions' | 'notes'): string | null {
    const ctrl = this.detailsForm.controls[field];
    if ((ctrl.touched || this.detailsSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return 'Please select an execution method.';
      }
      if (ctrl.errors['maxlength']) {
        return field === 'workInstructions'
          ? 'Work instructions cannot exceed 2000 characters.'
          : 'Notes cannot exceed 1000 characters.';
      }
    }
    return this.detailsServerFieldErrors()[field] ?? null;
  }

  /**
   * Resolves localized validation error key for Edit Notes field.
   *
   * @returns {string | null} Localized translation key or null.
   */
  getNotesFieldError(): string | null {
    const ctrl = this.notesForm.controls.notes;
    if ((ctrl.touched || this.notesSubmitted()) && ctrl.errors?.['maxlength']) {
      return 'Notes cannot exceed 1000 characters.';
    }
    return this.notesServerFieldErrors()['notes'] ?? null;
  }

  /**
   * Resolves localized validation error key for Reschedule dialog fields.
   *
   * @param field - Reschedule control key (`newExecutionDate | reason`).
   * @returns {string | null} Localized translation key or null.
   */
  getRescheduleFieldError(field: 'newExecutionDate' | 'reason'): string | null {
    const ctrl = this.rescheduleForm.controls[field];
    if ((ctrl.touched || this.rescheduleSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return 'Please select a new execution date.';
      }
      if (ctrl.errors['pastDate']) {
        return 'Execution date cannot be in the past.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Reschedule reason cannot exceed 1000 characters.';
      }
    }
    return this.rescheduleServerFieldErrors()[field] ?? null;
  }

  /**
   * Resolves localized validation error key for Cancel Task dialog reason field.
   *
   * @returns {string | null} Localized translation key or null.
   */
  getCancelReasonError(): string | null {
    const ctrl = this.cancelForm.controls.cancellationReason;
    if ((ctrl.touched || this.cancelSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return 'Cancellation reason is required.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Cancellation reason cannot exceed 500 characters.';
      }
    }
    return this.cancelServerFieldErrors()['cancellationReason'] ?? null;
  }

  /**
   * Formats a backend `YYYY-MM-DD` calendar date string without timezone drift.
   *
   * @param value - Calendar date string or null/undefined.
   * @returns {string} Formatted `dd/MM/yyyy` string or `'—'`.
   */
  formatDate(value: string | null | undefined): string {
    return formatCareTaskCalendarDate(value);
  }

  /**
   * Formats the scheduled execution date as a full string via local `Date` check.
   *
   * @param date - Date instance.
   * @returns {string} Calendar string or empty string.
   */
  formatLocalDateInput(date: Date | null): string {
    return formatLocalDate(date) ?? '';
  }

  /**
   * Resolves PrimeNG status badge metadata (`labelKey`, `severity`) for a care task.
   *
   * @param status - Care task status string.
   * @returns {{ labelKey: string; severity: string }} Localized status Tag props.
   */
  statusDisplayOf(status: string) {
    return resolveCareTaskStatusDisplay(status);
  }

  /**
   * Resolves PrimeNG task type badge metadata (`labelKey`, `severity`) for a care task.
   *
   * @param taskType - Care task type string.
   * @returns {{ labelKey: string; severity: string }} Localized task type Tag props.
   */
  typeDisplayOf(taskType: string) {
    return resolveCareTaskTypeDisplay(taskType);
  }

  /**
   * Resolves localized execution method key.
   *
   * @param method - Execution method enum string.
   * @returns {string} Translation key.
   */
  methodLabelOf(method: string): string {
    return resolveExecutionMethodLabelKey(method);
  }

  /**
   * Resolves localized target scope key.
   *
   * @param scope - Target scope enum string.
   * @returns {string} Translation key.
   */
  targetScopeLabelOf(scope: string): string {
    return resolveTargetScopeLabelKey(scope);
  }

  /**
   * Loads `GET /api/care-tasks/{id}` with token/session race protection and optional season enrichment.
   *
   * @param id - Valid care task UUID.
   * @param preserveExisting - Keeps current detail rendered during background refresh.
   * @returns {Promise<void>} Resolves once detail load settles.
   */
  private async loadDetail(id: string, preserveExisting: boolean): Promise<void> {
    const token = ++this.detailLoadToken;
    const orchardId = this.service.orchardId();
    /**
     * Checks whether the current view still owns the task detail request.
     * @returns {boolean} True while the component is mounted and the task and orchard still match.
     */
    const owns = () =>
      this.owns() && this.taskId() === id && this.service.orchardId() === orchardId;
    if (!preserveExisting || this.detail() === null) {
      this.detailLoading.set(true);
    }
    this.detailError.set(null);
    this.detailNotFound.set(false);

    const result = await this.service.getById(id, owns);
    if (token !== this.detailLoadToken || !owns()) {
      return;
    }

    this.detailLoading.set(false);
    if (result.ok) {
      if (
        result.value.memberOrchardId !== orchardId ||
        result.value.id.toLowerCase() !== id.toLowerCase()
      ) {
        this.detail.set(null);
        this.detailNotFound.set(true);
        return;
      }
      this.detail.set(result.value);
      this.detailError.set(null);
      this.detailNotFound.set(false);
      void this.enrichSeasonContext(result.value);
      return;
    }

    if (result.error.kind === 'discarded' || result.error.kind === 'orchardNotFound') {
      return;
    }
    if (result.error.kind === 'notFound') {
      this.detail.set(null);
      this.detailNotFound.set(true);
      return;
    }

    this.detailError.set(result.error);
  }

  /**
   * Quietly refreshes `GET /api/care-tasks/{id}` after mutations or 409 status lock conflicts
   * without erasing active error/success page banners.
   *
   * @param id - Valid care task UUID.
   * @returns {Promise<void>} Resolves once fresh state is merged.
   */
  private async reloadQuietly(id: string): Promise<void> {
    const token = ++this.detailLoadToken;
    const orchardId = this.service.orchardId();
    /**
     * Guards the background refresh against task or orchard changes.
     * @returns {boolean} True while the component is mounted and the refreshed task and orchard still match.
     */
    const owns = () =>
      this.owns() && this.taskId() === id && this.service.orchardId() === orchardId;
    const result = await this.service.getById(id, owns);
    if (token !== this.detailLoadToken || !owns()) {
      return;
    }
    if (
      result.ok &&
      result.value.memberOrchardId === orchardId &&
      result.value.id.toLowerCase() === id.toLowerCase()
    ) {
      this.detail.set(result.value);
      void this.enrichSeasonContext(result.value);
      return;
    }
    if (result.ok || result.error.kind === 'notFound') {
      this.detail.set(null);
      this.detailNotFound.set(true);
    }
  }

  /**
   * Fetches optional crop season details in the background so stage and expected-care names
   * display beside IDs when `cropSeasonId` is set.
   *
   * @param task - Loaded care task detail DTO.
   * @returns {Promise<void>} Resolves once optional season context finishes loading.
   */
  private async enrichSeasonContext(task: CareTaskDetailDto): Promise<void> {
    if (!task.cropSeasonId) {
      this.enrichedSeasonDetail.set(null);
      return;
    }
    const current = this.enrichedSeasonDetail();
    if (current && current.id === task.cropSeasonId) {
      return;
    }
    const token = ++this.seasonEnrichToken;
    const result = await this.service.getCropSeasonById(task.cropSeasonId, this.owns);
    if (token !== this.seasonEnrichToken || !this.owns()) {
      return;
    }
    if (result.ok) {
      this.enrichedSeasonDetail.set(result.value);
    }
  }

  /**
   * Unified mutation failure router handling `409 CareTask.DetailsLockedAfterStart`,
   * `409 CareTask.InvalidStatusTransition`, `409 Common.ConcurrencyConflict`, `404 CareTask.NotFound`,
   * and field/resource validation mappings across all 4 care task actions.
   *
   * @param failure - Classified failure payload from `CareTaskService`.
   * @param source - Originating mutation action identifier.
   * @param id - Active care task UUID.
   * @returns {Promise<void>} Resolves after UI state updates and any triggered status sync.
   */
  private async handleMutationFailure(
    failure: CareTaskFailure,
    source: 'details' | 'notes' | 'reschedule' | 'cancel',
    id: string,
  ): Promise<void> {
    if (failure.kind === 'discarded' || failure.kind === 'orchardNotFound') {
      return;
    }

    if (failure.kind === 'notFound') {
      this.activeInlineMode.set('none');
      this.rescheduleDialogVisible.set(false);
      this.cancelDialogVisible.set(false);
      this.detail.set(null);
      this.detailNotFound.set(true);
      return;
    }

    if (failure.kind === 'detailsLocked' || failure.kind === 'invalidTransition') {
      this.closeActionFormAfterStateLock(source);
      this.actionBannerSuccessKey.set(null);
      this.actionBannerErrorKey.set(failure.messageKey);
      this.actionBannerTraceId.set(failure.traceId ?? null);
      this.concurrencyConflictSource.set(null);
      await this.reloadQuietly(id);
      return;
    }

    if (failure.kind === 'conflict') {
      this.concurrencyConflictSource.set(source);
      this.actionBannerSuccessKey.set(null);
      this.actionBannerErrorKey.set(failure.messageKey);
      this.actionBannerTraceId.set(failure.traceId ?? null);
      this.assignActionDialogError(source, failure);
      return;
    }

    this.assignActionDialogError(source, failure);
  }

  /**
   * Closes the active form or modal dialog and resets dirty flags when backend rejects
   * a stale action due to `409 DetailsLockedAfterStart` or `409 InvalidStatusTransition`.
   *
   * @param source - Originating mutation action identifier.
   * @returns {void}
   */
  private closeActionFormAfterStateLock(
    source: 'details' | 'notes' | 'reschedule' | 'cancel',
  ): void {
    if (source === 'details') {
      this.cancelEditDetails();
      return;
    }
    if (source === 'notes') {
      this.cancelEditNotes();
      return;
    }
    if (source === 'reschedule') {
      this.rescheduleForm.markAsPristine();
      this.rescheduleErrorKey.set(null);
      this.rescheduleTraceId.set(null);
      this.rescheduleServerFieldErrors.set({});
      this.rescheduleDialogVisible.set(false);
      return;
    }
    this.cancelForm.markAsPristine();
    this.cancelErrorKey.set(null);
    this.cancelTraceId.set(null);
    this.cancelServerFieldErrors.set({});
    this.cancelDialogVisible.set(false);
  }

  /**
   * Applies mapped validation and summary errors onto the specific inline form or modal state.
   *
   * @param source - Originating mutation action identifier.
   * @param failure - Structured failure payload.
   * @returns {void}
   */
  private assignActionDialogError(
    source: 'details' | 'notes' | 'reschedule' | 'cancel',
    failure: CareTaskFailure,
  ): void {
    if (source === 'details') {
      this.detailsServerFieldErrors.set(failure.fieldErrors);
      this.detailsServerResourceErrors.set(failure.resourceErrors);
      this.detailsUnmappedErrors.set(failure.unmappedErrors);
      this.detailsErrorKey.set(failure.messageKey);
      this.detailsTraceId.set(failure.traceId ?? null);
      return;
    }
    if (source === 'notes') {
      this.notesServerFieldErrors.set(failure.fieldErrors);
      this.notesErrorKey.set(failure.messageKey);
      this.notesTraceId.set(failure.traceId ?? null);
      return;
    }
    if (source === 'reschedule') {
      this.rescheduleServerFieldErrors.set(failure.fieldErrors);
      this.rescheduleErrorKey.set(failure.messageKey);
      this.rescheduleTraceId.set(failure.traceId ?? null);
      return;
    }
    this.cancelServerFieldErrors.set(failure.fieldErrors);
    this.cancelErrorKey.set(failure.messageKey);
    this.cancelTraceId.set(failure.traceId ?? null);
  }

  /**
   * Clears transient page action success, error, and concurrency banners before starting a new action.
   *
   * @returns {void}
   */
  private clearActionBanners(): void {
    this.actionBannerSuccessKey.set(null);
    this.actionBannerErrorKey.set(null);
    this.actionBannerTraceId.set(null);
    this.concurrencyConflictSource.set(null);
  }

  /**
   * Resets all loaded task state and transient forms when route `:id` changes.
   *
   * @returns {void}
   */
  private resetAllDetailState(): void {
    this.detailLoadToken++;
    this.seasonEnrichToken++;
    this.detail.set(null);
    this.enrichedSeasonDetail.set(null);
    this.detailLoading.set(false);
    this.detailNotFound.set(false);
    this.detailError.set(null);
    this.shortageWarnings.set([]);
    this.activeInlineMode.set('none');
    this.rescheduleDialogVisible.set(false);
    this.cancelDialogVisible.set(false);
    this.clearActionBanners();
    this.detailsForm.markAsPristine();
    this.detailsResourceDirty.set(false);
    this.notesForm.markAsPristine();
    this.rescheduleForm.markAsPristine();
    this.cancelForm.markAsPristine();
  }
}
