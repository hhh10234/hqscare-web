import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { CareTaskDetailDto } from '@api/models/care-task-detail-dto';
import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CareTaskTargetScope } from '@api/models/care-task-target-scope';
import { CreateCareTaskResponseDto } from '@api/models/create-care-task-response-dto';
import { ScheduleCareTaskRequestDto } from '@api/models/schedule-care-task-request-dto';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { merge } from 'rxjs';
import { CareTaskPlannedResourcesEditor } from '../care-task-planned-resources-editor/care-task-planned-resources-editor';
import {
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_EXECUTION_METHOD_OPTIONS,
  CARE_TASK_LIMITS,
  CARE_TASK_TARGET_SCOPE_OPTIONS,
} from '../constants/care-task.constants';
import {
  CareTaskFailure,
  PlantingRowLookupOption,
  PlantLookupOption,
} from '../models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import {
  extractPlannedResourcesAndSnapshot,
  isCalendarDateNotInPastVietnam,
  mergeSelectedPlantOptions,
  nonEmptyUniquePlantIdsValidator,
  PlannedResourceFormGroup,
  todayVietnamMinDate,
} from '../utils/care-task.util';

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
export class CareTaskSchedulePanel {
  protected readonly service = inject(CareTaskService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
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
  protected readonly minDate = computed(() => todayVietnamMinDate());
  protected readonly maxDate = CARE_TASK_DATE_BOUNDS.max;
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly failure = signal<CareTaskFailure | null>(null);
  protected readonly reloadNeeded = signal(false);
  protected readonly latestLoaded = signal(false);
  protected readonly invalidResponse = signal(false);
  protected readonly lookupBusy = signal(false);
  protected readonly lookupError = signal<string | null>(null);
  protected readonly lookupMore = signal(false);
  protected readonly rows = signal<PlantingRowLookupOption[]>([]);
  protected readonly plants = signal<PlantLookupOption[]>([]);
  private readonly resourcesEdited = signal(false);
  private readonly refreshedToken = signal<{ previous: string; latest: string } | null>(null);

  protected readonly resources = this.fb.array<PlannedResourceFormGroup>([]);
  protected readonly form = new FormGroup({
    executionDate: new FormControl<Date | null>(null, [
      Validators.required,
      (control) =>
        control.value instanceof Date && !isCalendarDateNotInPastVietnam(control.value)
          ? { pastDate: true }
          : null,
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
    const controls = this.form.controls;
    controls.targetScope.valueChanges.pipe(takeUntilDestroyed()).subscribe((scope) => {
      controls.targetZoneId.setValidators(scope ? Validators.required : null);
      controls.targetRowId.setValidators(scope === 'Row' ? Validators.required : null);
      controls.targetPlantId.setValidators(scope === 'Plant' ? Validators.required : null);
      controls.specificPlantIds.setValidators(
        scope === 'SpecificPlants' ? nonEmptyUniquePlantIdsValidator : null,
      );
      controls.targetZoneId.reset();
    });
    controls.targetZoneId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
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
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.clearValidation());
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
    const control = this.form.controls[field];
    const remote = this.failure()?.fieldErrors[field];
    if (remote) return remote;
    if (!this.submitted() && !control.touched && !control.dirty) return null;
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
        ...this.form.controls.specificPlantIds.value,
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
    if (latest.status !== 'PendingScheduling' || !latest.canSchedule) return;
    if (this.failure()?.kind === 'conflict' && latest.rowVersion === this.tokenOf(task)) return;

    this.refreshedToken.set({ previous: task.rowVersion, latest: latest.rowVersion });
    this.failure.set(null);
    this.reloadNeeded.set(false);
    this.invalidResponse.set(false);
    this.latestLoaded.set(true);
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
    this.form.controls.executionDate.updateValueAndValidity({ emitEvent: false });
    const form = this.form.getRawValue();
    const date = formatLocalDate(form.executionDate);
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
    const loaded = this.refreshedToken();
    return loaded?.previous === task.rowVersion ? loaded.latest : task.rowVersion;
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
