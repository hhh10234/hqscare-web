import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnChanges,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CareTaskTargetScope } from '@api/models/care-task-target-scope';
import { CreateCareTaskResponse as CreateCareTaskResponseDto } from '@api/models/create-care-task-response';
import { ScheduleCareTaskRequest as ScheduleCareTaskRequestDto } from '@api/models/schedule-care-task-request';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelect, MultiSelectModule } from 'primeng/multiselect';
import { Select, SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { merge } from 'rxjs';
import { CareTaskPlannedResourcesEditor } from '@app/composition/care-tasks/care-task-planned-resources-editor';
import {
  CARE_TASK_EXECUTION_METHOD_OPTIONS,
  CARE_TASK_LIMITS,
  CARE_TASK_TARGET_SCOPE_OPTIONS,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CareTaskFailure,
  PlantingRowLookupOption,
  PlantLookupOption,
} from '@core/care-tasks/models/care-task.model';
import {
  captureCareDate,
  careDateErrors,
  careDateWindow,
  refreshCareDate,
  vietnamMidnights,
} from '../utils/care-task-date.util';
import { CareTaskService } from '../services/care-task.service';
import {
  extractPlannedResourcesAndSnapshot,
  mergeSelectedPlantOptions,
  nonEmptyUniquePlantIdsValidator,
  PlannedResourceFormGroup,
} from '@core/care-tasks/utils/care-task.util';

const REQUIRED_MESSAGE = {
  executionDate: 'Please select an execution date.',
  executionMethod: 'Please select an execution method.',
  targetScope: 'Select the target scope.',
  targetZoneId: 'Please select a zone.',
  targetRowId: 'Please select a planting row.',
  targetPlantId: 'Please select a plant.',
  specificPlantIds: 'Please select at least one plant.',
  workInstructions: 'Work instructions must not exceed 2000 characters.',
  notes: 'Notes must not exceed 1000 characters.',
};

type ScheduleField = keyof typeof REQUIRED_MESSAGE;

@Component({
  selector: 'app-care-task-schedule-panel',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    AppFormLabelComponent,
    ButtonModule,
    DatePickerModule,
    InputTextModule,
    MessageModule,
    MultiSelectModule,
    SelectModule,
    TextareaModule,
    CareTaskPlannedResourcesEditor,
  ],
  templateUrl: './care-task-schedule-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskSchedulePanel implements OnChanges {
  protected readonly service = inject(CareTaskService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly dateGroup = viewChild<ElementRef<HTMLElement>>('dateGroup');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly scopeSelect = viewChild<Select>('scopeSelect');
  private readonly zoneSelect = viewChild<Select>('zoneSelect');
  private readonly rowSelect = viewChild<Select>('rowSelect');
  private readonly plantSelect = viewChild<Select>('plantSelect');
  private readonly plantsSelect = viewChild<MultiSelect>('plantsSelect');
  protected readonly resourcesSubmitted = signal(false);
  private destroyed = false;
  private lookupGeneration = 0;
  private rowPage = 0;
  private lookupQuery = '';

  readonly detail = input.required<CareTaskDetailDto>();
  readonly scheduled = output<{
    result: CreateCareTaskResponseDto;
    request: ScheduleCareTaskRequestDto;
  }>();
  readonly refreshed = output<CareTaskDetailDto>();
  readonly unavailable = output<void>();

  protected readonly limits = CARE_TASK_LIMITS;
  protected readonly captureCareDate = captureCareDate;
  private readonly refreshedDetail = signal<CareTaskDetailDto | null>(null);
  private readonly dateTick = signal(0);
  protected readonly dateWindow = computed<ReturnType<typeof careDateWindow>>(() => {
    this.dateTick();
    return careDateWindow(this.refreshedDetail() ?? this.detail());
  });
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly failure = signal<CareTaskFailure | null>(null);
  protected readonly banner = computed(() => {
    const error = this.failure();
    if (!error || error.kind !== 'validation' || error.uncertain) return error;
    const date = error.fieldErrors['executionDate'];
    const dateOnly =
      date &&
      !this.reloadNeeded() &&
      !this.dateWindow().blocked &&
      Object.keys(error.fieldErrors).length === 1 &&
      !Object.keys(error.resourceErrors).length &&
      !error.unmappedErrors.length &&
      (error.messageKey === date ||
        error.messageKey === 'Submitted data is invalid. Review the highlighted fields.');
    return dateOnly ? null : error;
  });
  protected readonly reloadNeeded = signal(false);
  protected readonly latestLoaded = signal(false);
  protected readonly invalidResponse = signal(false);
  protected readonly lookupBusy = signal(false);
  protected readonly lookupError = signal<string | null>(null);
  protected readonly lookupMore = signal(false);
  protected readonly rows = signal<PlantingRowLookupOption[]>([]);
  protected readonly plants = signal<PlantLookupOption[]>([]);
  protected readonly extraErrors = computed(() => {
    const failure = this.failure();
    if (!failure) return [];
    return [
      ...new Set([
        ...failure.unmappedErrors,
        ...Object.entries(failure.fieldErrors)
          .filter(([field]) => !this.isFieldVisible(field))
          .map(([, message]) => message),
      ]),
    ];
  });
  private readonly resourcesEdited = signal(false);

  protected readonly resources = this.fb.array<PlannedResourceFormGroup>([]);
  protected readonly form = new FormGroup({
    executionDate: new FormControl<Date | string | null>(null, [
      Validators.required,
      (control) =>
        control.value == null ? null : careDateErrors(control.value, this.dateWindow()),
    ]),
    targetScope: new FormControl<CareTaskTargetScope | null>(null, Validators.required),
    targetZoneId: new FormControl<string | null>(null),
    targetRowId: new FormControl<string | null>(null),
    targetPlantId: new FormControl<string | null>(null),
    specificPlantIds: this.fb.control<string[]>([]),
    executionMethod: new FormControl<CareTaskExecutionMethod | null>(null, Validators.required),
    workInstructions: this.fb.control(
      '',
      Validators.maxLength(this.limits.workInstructionsMaxLength),
    ),
    notes: this.fb.control('', Validators.maxLength(this.limits.notesMaxLength)),
    customizeResources: this.fb.control(false),
  });
  protected readonly scope = toSignal(this.form.controls.targetScope.valueChanges, {
    initialValue: null,
  });
  protected readonly zone = toSignal(this.form.controls.targetZoneId.valueChanges, {
    initialValue: null,
  });
  protected readonly customizeResources = toSignal(
    this.form.controls.customizeResources.valueChanges,
    { initialValue: false },
  );
  private readonly translationChange = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange),
    { initialValue: null },
  );
  protected readonly scopeOptions = computed(() => {
    this.translationChange();
    return CARE_TASK_TARGET_SCOPE_OPTIONS.map(({ value, labelKey }) => ({
      value,
      label: this.translate.instant(labelKey),
    }));
  });
  protected readonly methodOptions = computed(() => {
    this.translationChange();
    return CARE_TASK_EXECUTION_METHOD_OPTIONS.map(({ value, labelKey }) => ({
      value,
      label: this.translate.instant(labelKey),
    }));
  });
  protected readonly zoneOptions = computed(() => [...this.service.zones().options]);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
    vietnamMidnights()
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.dateTick.update((tick) => tick + 1);
        this.refreshDate();
      });
    const controls = this.form.controls;
    controls.targetScope.valueChanges.pipe(takeUntilDestroyed()).subscribe((scope) => {
      this.closeTargetOverlays(true);
      controls.targetZoneId.setValidators(scope ? Validators.required : null);
      controls.targetRowId.setValidators(scope === 'Row' ? Validators.required : null);
      controls.targetPlantId.setValidators(scope === 'Plant' ? Validators.required : null);
      controls.specificPlantIds.setValidators(
        scope === 'SpecificPlants' ? nonEmptyUniquePlantIdsValidator : null,
      );
      controls.targetZoneId.reset();
    });
    controls.targetZoneId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.closeTargetOverlays(false);
      this.lookupGeneration++;
      this.rowPage = 0;
      this.rows.set([]);
      this.plants.set([]);
      this.lookupBusy.set(false);
      this.lookupError.set(null);
      this.lookupMore.set(false);
      this.lookupQuery = '';
      controls.targetRowId.reset();
      controls.targetPlantId.reset();
      controls.specificPlantIds.reset();
      void this.loadTargets();
    });
    controls.customizeResources.valueChanges.pipe(takeUntilDestroyed()).subscribe((enabled) => {
      if (!enabled) {
        const group = this.element.nativeElement.querySelector(
          '#care-task-schedule-resource-fields',
        );
        if (group?.contains(this.document.activeElement)) {
          this.element.nativeElement
            .querySelector<HTMLElement>('#care-task-schedule-customize')
            ?.focus();
        }
      }
      this.resourcesSubmitted.set(false);
      this.resources.markAsUntouched();
      this.resources.markAsPristine();
      this.clearValidation();
    });
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.clearValidation());
  }

  ngOnChanges(): void {
    this.refreshedDetail.set(null);
    this.clearValidation();
    this.refreshDate();
  }

  /** Revalidates edits and replaces only untouched suggestions on reload or midnight. */
  private refreshDate(): void {
    const control = this.form.controls.executionDate;
    const window = this.dateWindow();
    if (control.pristine) {
      const date = parseLocalDate((this.refreshedDetail() ?? this.detail()).expectedDate);
      control.setValue(date && !careDateErrors(date, window) ? date : null, { emitEvent: false });
    }
    if (!this.form.disabled) refreshCareDate(control, window);
  }

  /**
   * Reports whether navigating away would discard the owner's edits.
   *
   * @returns {boolean} Whether the form or resource choices have unsaved edits.
   */
  hasUnsavedChanges(): boolean {
    return this.busy() || this.form.dirty || this.resourcesEdited();
  }

  /**
   * Returns the server error or a local field error after editing, blur, or submission.
   *
   * @param field - Schedule input field.
   * @returns {string | null} Translation key for the current field error.
   */
  protected errorFor(field: ScheduleField): string | null {
    if (!this.isFieldVisible(field)) return null;
    const control = this.form.controls[field];
    if (field === 'executionDate' && this.dateWindow().blocked) return this.dateWindow().blocked;
    const remote = this.failure()?.fieldErrors[field];
    if (remote) return remote;
    const dependent = ['targetZoneId', 'targetRowId', 'targetPlantId', 'specificPlantIds'].includes(
      field,
    );
    if (!control.touched && !control.dirty && (dependent || !this.submitted())) return null;
    const dateError: unknown = control.getError('careDate');
    if (typeof dateError === 'string') return dateError;
    if (control.hasError('pastDate')) return 'Execution date cannot be in the past.';
    if (control.hasError('duplicatePlantIds')) return 'Each plant can only be selected once.';
    return control.invalid ? REQUIRED_MESSAGE[field] : null;
  }

  /**
   * Associates validation with the MultiSelect combobox in PrimeNG 21.
   *
   * @param error - Visible validation message key, when present.
   * @returns {{ label: { 'aria-invalid': boolean; 'aria-describedby': string | null }; hiddenInput: { 'aria-invalid': boolean; 'aria-describedby': string | null } }} Attributes for the control.
   */
  protected specificPlantsPt(error: string | null) {
    const attributes = {
      'aria-invalid': !!error,
      'aria-describedby': error ? 'care-task-schedule-plants-error' : null,
    };
    return { label: attributes, hiddenInput: attributes };
  }

  /**
   * Checks whether a dependent schedule field belongs to the selected target context.
   * @param field - Schedule field name.
   * @returns {boolean} Whether inline feedback can be displayed.
   */
  private isFieldVisible(field: string): boolean {
    const scope = this.scope();
    if (field === 'targetZoneId') return !!scope;
    if (field === 'targetRowId') return scope === 'Row' && !!this.zone();
    if (field === 'targetPlantId') return scope === 'Plant' && !!this.zone();
    if (field === 'specificPlantIds') return scope === 'SpecificPlants' && !!this.zone();
    return true;
  }

  /**
   * Closes body-mounted pickers and returns focus before their target group collapses.
   * @param scopeChanged - Whether the scope rather than the zone changed.
   */
  private closeTargetOverlays(scopeChanged: boolean): void {
    const root = this.element.nativeElement;
    const active = this.document.activeElement;
    const groupIds = scopeChanged
      ? [
          'care-task-schedule-zone-fields',
          'care-task-schedule-row-fields',
          'care-task-schedule-plant-fields',
        ]
      : ['care-task-schedule-row-fields', 'care-task-schedule-plant-fields'];
    const restore =
      groupIds.some((id) => root.querySelector('#' + id)?.contains(active)) ||
      !!this.rowSelect()?.overlayVisible ||
      !!this.plantSelect()?.overlayVisible ||
      !!this.plantsSelect()?.overlayVisible ||
      (scopeChanged && !!this.zoneSelect()?.overlayVisible);
    this.rowSelect()?.hide();
    this.plantSelect()?.hide();
    this.plantsSelect()?.hide();
    if (scopeChanged) this.zoneSelect()?.hide();
    if (restore) (scopeChanged ? this.scopeSelect() : this.zoneSelect())?.focus();
  }

  /**
   * Removes old field messages after the owner edits the form.
   *
   * @returns {void}
   */
  private clearValidation(): void {
    if (this.failure()?.kind === 'validation') this.failure.set(null);
  }

  /**
   * Tracks edits to the optional resource editor.
   *
   * @returns {void}
   */
  protected onResourcesEdited(): void {
    this.resourcesEdited.set(true);
    this.clearValidation();
  }

  /**
   * Loads the next row page or searches active plants in the selected zone.
   *
   * @param query - Optional new plant search term.
   * @returns {Promise<void>} Completion of the current lookup.
   */
  protected async loadTargets(query = this.lookupQuery): Promise<void> {
    const scope = this.form.controls.targetScope.value;
    const zoneId = this.form.controls.targetZoneId.value;
    const owns = this.captureOwnership();
    if (!owns() || this.busy() || !zoneId || !scope || scope === 'Zone') return;

    const generation = ++this.lookupGeneration;
    /**
     * Checks whether a target lookup can still update the schedule panel.
     * @returns {boolean} True when the scheduling context is still valid and this lookup is the latest.
     */
    const ownsLookup = () => owns() && this.lookupGeneration === generation;
    this.lookupQuery = query.trim().slice(0, this.limits.plantSearchMaxLength);
    this.lookupBusy.set(true);
    this.lookupError.set(null);
    const nextPage = this.rowPage + 1;
    const lookup =
      scope === 'Row'
        ? ({
            rows: true,
            result: await this.service.loadPlantingRows(zoneId, ownsLookup, nextPage),
          } as const)
        : ({
            rows: false,
            result: await this.service.searchActivePlants(
              { zoneId, searchTerm: this.lookupQuery },
              ownsLookup,
            ),
          } as const);
    const { rows, result } = lookup;
    if (!ownsLookup()) return;
    this.lookupBusy.set(false);
    if (!result.ok) {
      if (result.error.kind !== 'discarded') this.lookupError.set(result.error.messageKey);
      return;
    }
    this.lookupMore.set(result.value.truncated);
    if (rows) {
      this.rowPage = nextPage;
      this.rows.update((rows) => [...rows, ...result.value.options]);
    } else {
      const selectedIds = new Set([
        this.form.controls.targetPlantId.value,
        ...(this.form.controls.specificPlantIds.value ?? []),
      ]);
      this.plants.update((plants) =>
        mergeSelectedPlantOptions(
          result.value.options,
          plants.filter((plant) => selectedIds.has(plant.id)),
          zoneId,
        ),
      );
    }
  }

  /**
   * Fetches the latest token after an uncertain result or a concurrency conflict.
   *
   * @returns {Promise<void>} Completion of the detail refresh.
   */
  protected async reloadLatest(): Promise<void> {
    const task = this.detail();
    const owns = this.captureOwnership();
    if (!owns() || this.busy()) return;

    this.busy.set(true);
    const result = await this.service.getById(task.id, owns);
    if (!this.destroyed) this.busy.set(false);
    if (!owns()) return;
    if (!result.ok) {
      if (result.error.kind === 'notFound') this.unavailable.emit();
      else if (result.error.kind !== 'discarded') this.failure.set(result.error);
      return;
    }
    const latest = result.value;
    if (latest.id !== task.id || latest.memberOrchardId !== task.memberOrchardId) {
      this.invalidResponse.set(true);
      return;
    }
    this.refreshed.emit(latest);
    if (latest.status !== 'PendingScheduling' || latest.canSchedule !== true) return;
    if (this.failure()?.kind === 'conflict' && latest.rowVersion === this.tokenOf(task)) return;

    this.refreshedDetail.set(latest);
    this.refreshDate();
    this.failure.set(null);
    this.reloadNeeded.set(false);
    this.invalidResponse.set(false);
    this.latestLoaded.set(true);
  }

  /**
   * Reveals clipped date feedback after submission without focusing the picker.
   * @param owns - Checks the submitting owner's session and task after rendering.
   */
  private revealDateError(owns: () => boolean): void {
    const detail = this.detail();
    afterNextRender(
      () => {
        if (!owns() || this.detail() !== detail || !this.errorFor('executionDate')) return;
        const group = this.dateGroup()?.nativeElement;
        const view = this.document.defaultView;
        if (!group?.isConnected || !view) return;
        const input = group.querySelector('#care-task-schedule-date');
        const message = group.querySelector('#care-task-schedule-date-error');
        if (!input || !message) return;

        const viewport = view.visualViewport;
        const offset = viewport?.offsetTop ?? 0;
        const main = group.closest('main')?.getBoundingClientRect();
        const header = group.closest('.layout-main')?.querySelector('.layout-header');
        const top = Math.max(offset, main?.top ?? 0, header?.getBoundingClientRect().bottom ?? 0);
        const bottom = Math.min(
          offset + (viewport?.height ?? view.innerHeight),
          main?.bottom ?? Infinity,
        );
        if (
          input.getBoundingClientRect().top < top ||
          message.getBoundingClientRect().bottom > bottom
        ) {
          group.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
        }
      },
      { injector: this.injector },
    );
  }

  /**
   * Sends a single arrangement request for the current task using its latest token.
   *
   * @returns {Promise<void>} Completion of the schedule request.
   */
  protected async submit(): Promise<void> {
    const task = this.detail();
    const owns = this.captureOwnership();
    if (!owns() || this.busy() || this.service.saving() || this.reloadNeeded()) return;

    this.submitted.set(true);
    this.form.markAllAsTouched();
    this.resourcesSubmitted.set(this.customizeResources());
    for (const field of [
      'targetZoneId',
      'targetRowId',
      'targetPlantId',
      'specificPlantIds',
    ] as const) {
      if (!this.isFieldVisible(field)) this.form.controls[field].markAsUntouched();
    }
    this.dateTick.update((tick) => tick + 1);
    if (this.dateWindow().blocked) {
      this.refreshDate();
      this.revealDateError(owns);
      return;
    }
    refreshCareDate(this.form.controls.executionDate, this.dateWindow());
    if (this.form.controls.executionDate.invalid) {
      this.revealDateError(owns);
      return;
    }
    const form = this.form.getRawValue();
    const date = form.executionDate instanceof Date ? formatLocalDate(form.executionDate) : null;
    const rowVersion = this.tokenOf(task);
    if (
      !date ||
      !rowVersion ||
      !form.targetScope ||
      !form.executionMethod ||
      this.form.invalid ||
      (form.customizeResources && this.resources.invalid)
    )
      return;

    const planned = extractPlannedResourcesAndSnapshot(this.resources);
    const request: ScheduleCareTaskRequestDto = {
      rowVersion,
      executionDate: date,
      executionMethod: form.executionMethod,
      targetScope: form.targetScope,
      workInstructions: form.workInstructions.trim() || undefined,
      notes: form.notes.trim() || undefined,
      ...(form.targetScope === 'Zone' || form.targetScope === 'SpecificPlants'
        ? { targetZoneId: form.targetZoneId }
        : {}),
      ...(form.targetScope === 'Row' ? { targetRowId: form.targetRowId } : {}),
      ...(form.targetScope === 'Plant' ? { targetPlantId: form.targetPlantId } : {}),
      ...(form.targetScope === 'SpecificPlants' ? { specificPlantIds: form.specificPlantIds } : {}),
      ...(form.customizeResources ? { plannedResources: planned.items } : {}),
    };

    this.busy.set(true);
    this.latestLoaded.set(false);
    this.failure.set(null);
    this.form.disable({ emitEvent: false });
    const result = await this.service.schedule(
      task.id,
      request,
      form.customizeResources ? planned.snapshot : [],
      owns,
    );
    if (!this.destroyed) {
      this.form.enable({ emitEvent: false });
      refreshCareDate(this.form.controls.executionDate, this.dateWindow());
      this.busy.set(false);
    }
    if (!owns()) return;

    if (result.ok) {
      const saved = result.value;
      if (
        saved.id !== task.id ||
        saved.status !== 'Scheduled' ||
        !saved.rowVersion ||
        saved.rowVersion === rowVersion
      ) {
        this.invalidResponse.set(true);
        this.reloadNeeded.set(true);
        return;
      }
      this.form.markAsPristine();
      this.resourcesEdited.set(false);
      this.scheduled.emit({ result: saved, request });
      return;
    }

    const error = result.error;
    if (error.kind === 'discarded') return;
    if (error.errorCode === API_ERROR_CODES.CareTask_NotFound) {
      this.unavailable.emit();
      return;
    }
    this.failure.set(error);
    if (error.kind === 'validation' && error.fieldErrors['executionDate']) {
      this.revealDateError(owns);
    }
    this.reloadNeeded.set(
      error.kind === 'conflict' || error.kind === 'invalidTransition' || error.uncertain,
    );
  }

  /**
   * Uses a reloaded token until the parent has rendered the refreshed snapshot.
   *
   * @param task - Current detail input.
   * @returns {string} Token for the next mutation.
   */
  private tokenOf(task: CareTaskDetailDto): string {
    return this.refreshedDetail()?.rowVersion ?? task.rowVersion;
  }

  /**
   * Captures the task, orchard, and authenticated owner session for asynchronous operations.
   *
   * @returns {() => boolean} Predicate checking that the initiating context remains current.
   */
  private captureOwnership(): () => boolean {
    const task = this.detail();
    const epoch = this.auth.sessionEpoch();
    return () =>
      !this.destroyed &&
      this.detail().id === task.id &&
      this.detail().status === 'PendingScheduling' &&
      this.detail().canSchedule === true &&
      this.auth.sessionEpoch() === epoch &&
      this.auth.sessionState() === 'authenticated' &&
      this.auth.currentRole() === 'OrchardOwner' &&
      this.service.orchardId() === task.memberOrchardId;
  }
}
