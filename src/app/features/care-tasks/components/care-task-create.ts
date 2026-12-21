import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  OnInit,
  output,
  type Signal,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  TouchedChangeEvent,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CareTaskExecutionMethod } from '@api/models/care-task-execution-method';
import { CareTaskTargetScope } from '@api/models/care-task-target-scope';
import { CreateCareTaskResponse as CreateCareTaskResponseDto } from '@api/models/create-care-task-response';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';
import { merge } from 'rxjs';
import { CareTaskPlannedResourcesEditor } from '@app/composition/care-tasks/care-task-planned-resources-editor';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import {
  CARE_TASK_EXECUTION_METHOD_OPTIONS,
  CARE_TASK_LIMITS,
  CARE_TASK_TARGET_SCOPE_OPTIONS,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CropSeasonLookupOption,
  CropSeasonStageLookupOption,
  ExpectedCareLookupOption,
  PlannedResourceRowErrors,
  PlantingRowLookupOption,
  PlantLookupOption,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  captureCareDate,
  careDateErrors,
  careDateWindow,
  refreshCareDate,
  vietnamMidnights,
} from '../utils/care-task-date.util';
import { CareTaskService } from '../services/care-task.service';
import {
  buildPlannedResourcesFormArray,
  extractCropSeasonStageOptions,
  extractExpectedCareOptions,
  extractPlannedResourcesAndSnapshot,
  mergeSelectedPlantOptions,
  nonEmptyUniquePlantIdsValidator,
  PlannedResourceFormGroup,
  toCreateRoutineCareTaskRequest,
} from '@core/care-tasks/utils/care-task.util';

interface SelectButtonOption<T> {
  readonly value: T;
  readonly label: string;
}

const DEPENDENT_FIELDS = [
  'cropSeasonStageId',
  'expectedCareId',
  'targetRowId',
  'targetPlantId',
  'specificPlantIds',
] as const;

type DependentField = (typeof DEPENDENT_FIELDS)[number];

/**
 * Routine orchard care task creation form (`UC-052`).
 * Coordinates cascading `CropSeason -> Stage -> ExpectedCare`, 4-mode `targetScope`
 * (`Zone | Row | Plant | SpecificPlants`), dynamic planned resource inventory rows,
 * Vietnam calendar date rules, unsaved-changes protection, and structured server validation mapping.
 */
@Component({
  selector: 'app-care-task-create',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DialogModule,
    ModalFocus,
    SelectModule,
    SelectButtonModule,
    MultiSelectModule,
    DatePickerModule,
    InputTextModule,
    TextareaModule,
    MessageModule,
    SkeletonModule,
    AppFormLabelComponent,
    CareTaskPlannedResourcesEditor,
    ZoneMapPicker,
  ],
  templateUrl: './care-task-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class CareTaskCreate implements OnInit, HasUnsavedChanges {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private submission = 0;
  protected readonly submitToastPresented = signal(false);

  /** When true, hides standalone header/back-link and emits completion instead of navigating. */
  readonly embeddedModal = input(false);
  /** Optional query-param style prefill (`cropSeasonId`, `cropSeasonStageId`, `expectedCareId`). */
  readonly prefillParams = input<Readonly<Record<string, string>> | null>(null);
  /** Emitted with the created care task response when running inside a modal dialog. */
  readonly completed = output<CreateCareTaskResponseDto>();
  /** Emitted when the user cancels task creation inside a modal dialog. */
  readonly cancelled = output<void>();

  /** Shared care task feature service managing lookups and routine creation. */
  readonly service = inject(CareTaskService);
  /** Route registry for the existing task linked to a mandatory obligation. */
  protected readonly registry = ROUTE_LINKS;
  /** Validation limits exposed for template attributes and length hints. */
  readonly limits = CARE_TASK_LIMITS;
  private readonly dateTick = signal(0);
  protected readonly dateWindow: Signal<ReturnType<typeof careDateWindow>> = computed(() => {
    this.dateTick();
    return careDateWindow(this.selectedExpectedCareId() ? this.selectedCare() : null);
  });

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;
  private allowLeave = false;
  private initialCropSeasonId: string | null = null;
  private initialCropSeasonStageId: string | null = null;
  private initialExpectedCareId: string | null = null;
  private initialSeasonApplied = false;
  private initialStagePrefillApplied = false;
  private seasonLookupToken = 0;
  private rowLookupToken = 0;
  private plantLookupToken = 0;
  private uidSeed = 0;
  private readonly dependentFieldVersions: Record<DependentField, number> = {
    cropSeasonStageId: 0,
    expectedCareId: 0,
    targetRowId: 0,
    targetPlantId: 0,
    specificPlantIds: 0,
  };

  /** Tracks whether user has interacted with the create form. */
  readonly dirty = signal(false);
  /** Tracks whether user attempted to submit so invalid untouched fields show errors. */
  readonly submitted = signal(false);
  /** Controls visibility of the discard-unsaved-changes confirmation dialog. */
  readonly discardVisible = signal(false);

  private discardResolve: ((allow: boolean) => void) | null = null;

  /** Currently chosen crop season detail DTO feeding stage and expected care dropdowns. */
  readonly selectedSeasonDetail = signal<CropSeasonDetailDto | null>(null);
  readonly seasonDetailLoading = signal(false);
  readonly seasonDetailErrorKey = signal<string | null>(null);
  readonly inactiveSeasonWarningKey = signal<string | null>(null);
  readonly selectedStageId = signal<string | null>(null);

  /** Active target scope driving conditional controls, validation, and lookups. */
  readonly selectedScope = signal<CareTaskTargetScope>('Zone');
  readonly selectedZoneId = signal<string | null>(null);
  readonly rowOptions = signal<readonly PlantingRowLookupOption[]>([]);
  readonly rowsLoading = signal(false);
  readonly rowsErrorKey = signal<string | null>(null);
  readonly rowsTruncated = signal(false);

  readonly plantOptions = signal<readonly PlantLookupOption[]>([]);
  readonly selectedPlantCache = signal<readonly PlantLookupOption[]>([]);
  readonly plantsLoading = signal(false);
  readonly plantsErrorKey = signal<string | null>(null);
  readonly plantsTruncated = signal(false);
  readonly plantSearchTerm = signal('');

  /** Structured submission error signals returned by backend ProblemDetails mapping. */
  readonly submitErrorKey = signal<string | null>(null);
  readonly submitTraceId = signal<string | null>(null);
  readonly serverFieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly serverResourceErrors = signal<PlannedResourceRowErrors>({});
  readonly unmappedErrors = signal<readonly string[]>([]);

  /** Main routine care task creation reactive form group. */
  readonly form = new FormGroup({
    cropSeasonId: new FormControl<string | null>(null, [Validators.required]),
    cropSeasonStageId: new FormControl<string | null>(null, [Validators.required]),
    expectedCareId: new FormControl<string | null>(null),
    targetScope: new FormControl<CareTaskTargetScope>('Zone', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    targetZoneId: new FormControl<string | null>(null, [Validators.required]),
    targetRowId: new FormControl<string | null>(null),
    targetPlantId: new FormControl<string | null>(null),
    specificPlantIds: new FormControl<string[]>([], { nonNullable: true }),
    executionDate: new FormControl<Date | string | null>(null, [
      Validators.required,
      (control) =>
        control.value == null ? null : careDateErrors(control.value, this.dateWindow()),
    ]),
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
      () => `res-create-${++this.uidSeed}`,
    ),
  });

  // Individual controls publish touch events even when the parent form is already touched.
  private readonly fieldEvents = toSignal(
    merge(...Object.values(this.form.controls).map((control) => control.events)),
  );

  protected readonly selectedCropSeasonId = toSignal(this.form.controls.cropSeasonId.valueChanges);

  /** Reactive target zone ID synced from `form.controls.targetZoneId` for companion map picker highlight. */
  protected readonly selectedExecutionMethod = toSignal(
    this.form.controls.executionMethod.valueChanges,
    { initialValue: this.form.controls.executionMethod.value },
  );

  readonly selectedTargetZoneId = toSignal(this.form.controls.targetZoneId.valueChanges, {
    initialValue: this.form.controls.targetZoneId.value,
  });

  private readonly selectedExpectedCareId = toSignal(
    this.form.controls.expectedCareId.valueChanges,
    {
      initialValue: this.form.controls.expectedCareId.value,
    },
  );

  private readonly selectedCare = computed(() => {
    const id = this.selectedExpectedCareId();
    const season = this.selectedSeasonDetail();
    if (!id || !season || season.id !== this.selectedCropSeasonId()) return undefined;
    const stage = season.stages?.find((item) => item.stageId === this.selectedStageId());
    return stage?.expectedCares?.find((care) => care.expectedCareId === id);
  });

  protected readonly pendingCareTaskId = computed(
    () => this.selectedCare()?.pendingCareTaskId ?? null,
  );

  /** Shallow mutable active crop season options for PrimeNG Select. */
  readonly activeSeasonOptions = computed<CropSeasonLookupOption[]>(() => [
    ...this.service.activeCropSeasons().options,
  ]);

  /** Shallow mutable stage options extracted from the selected crop season detail. */
  readonly stageOptions = computed<CropSeasonStageLookupOption[]>(() => [
    ...extractCropSeasonStageOptions(this.selectedSeasonDetail()),
  ]);

  /** Shallow mutable expected care options filtered strictly to the selected stage. */
  readonly expectedCareOptions = computed<ExpectedCareLookupOption[]>(() => [
    ...extractExpectedCareOptions(this.selectedSeasonDetail(), this.selectedStageId()),
  ]);

  /** Shallow mutable zone options for target selection and plant narrowing. */
  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);

  /** Shallow mutable planting row options for the selected zone. */
  readonly mutableRowOptions = computed<PlantingRowLookupOption[]>(() => [...this.rowOptions()]);

  /**
   * Shallow mutable plant options merging checked `SpecificPlants` selections
   * with the latest `orchardMapSearch` response so selected plants stay visible across filters.
   */
  readonly mutablePlantOptions = computed<PlantLookupOption[]>(() =>
    mergeSelectedPlantOptions(
      this.plantOptions(),
      this.selectedPlantCache(),
      this.selectedZoneId(),
    ),
  );

  /** Localized target scope SelectButton options. */
  readonly targetScopeOptions = computed<SelectButtonOption<CareTaskTargetScope>[]>(() => {
    this.langTick();
    return CARE_TASK_TARGET_SCOPE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Localized execution method SelectButton options. */
  readonly executionMethodOptions = computed<SelectButtonOption<CareTaskExecutionMethod>[]>(() => {
    this.langTick();
    return CARE_TASK_EXECUTION_METHOD_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Typed FormArray accessor passed to `<app-care-task-planned-resources-editor>`. */
  get plannedResourcesArray(): FormArray<PlannedResourceFormGroup> {
    return this.form.controls.plannedResources;
  }

  /** Readonly check whether user interaction owns mounted async responses. */
  private readonly owns = (): boolean => !this.destroyed;

  constructor() {
    vietnamMidnights()
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.dateTick.update((tick) => tick + 1);
      });
    effect(() => {
      const window = this.dateWindow();
      untracked(() => refreshCareDate(this.form.controls.executionDate, window));
    });

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.discardResolve?.(false);
      this.discardResolve = null;
    });

    this.form.controls.expectedCareId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['executionDate']);
      refreshCareDate(this.form.controls.executionDate, this.dateWindow());
    });
    this.form.controls.executionDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['executionDate']);
    });

    // The MultiSelect can report a touch after its overlay finishes closing.
    const specificPlants = this.form.controls.specificPlantIds;
    specificPlants.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (
        event instanceof TouchedChangeEvent &&
        event.touched &&
        !this.isDependentFieldVisible('specificPlantIds')
      ) {
        specificPlants.markAsUntouched();
      }
    });

    effect(() => {
      if (this.service.orchardState() === 'ready' && !this.destroyed) {
        untracked(() => {
          void this.service.ensureActiveCropSeasons();
          void this.service.ensureZones();
          void this.service.ensureInventoryItems();

          if (this.initialCropSeasonId && !this.initialSeasonApplied) {
            this.initialSeasonApplied = true;
            this.form.controls.cropSeasonId.setValue(this.initialCropSeasonId);
            void this.onCropSeasonChange(this.initialCropSeasonId, false);
          }
        });
      }
    });
  }

  /**
   * Tracks linked native edits even when the picker omits its own input event.
   * @param event - Bubbling date input event.
   */
  protected onLinkedDateInput(event: Event): void {
    if (!this.dateWindow().linked || this.form.controls.executionDate.disabled) return;
    captureCareDate(event, this.form.controls.executionDate);
    this.onFieldEdited('executionDate');
  }

  ngOnInit(): void {
    const prefill = this.prefillParams();
    const rawSeasonParam = prefill?.['cropSeasonId'];
    const rawStageParam = prefill?.['cropSeasonStageId'];
    const rawExpectedParam = prefill?.['expectedCareId'];
    if (isValidUuid(rawSeasonParam)) {
      this.initialCropSeasonId = rawSeasonParam.trim();
      if (isValidUuid(rawStageParam)) {
        this.initialCropSeasonStageId = rawStageParam.trim();
      }
      if (isValidUuid(rawExpectedParam)) {
        this.initialExpectedCareId = rawExpectedParam.trim();
      }
    }
    void this.service.ensureOrchardReady();
  }

  /**
   * Returns true when the create form holds uncommitted user edits or an active request
   * and navigation has not been confirmed.
   *
   * @returns {boolean} Guard check for `dirtyNavigationGuard`.
   */
  hasUnsavedChanges(): boolean {
    return this.owns() && !this.allowLeave && (this.service.saving() || this.dirty());
  }

  /**
   * Opens the in-app confirmation dialog before allowing router deactivation with unsaved edits.
   *
   * @returns {Promise<boolean>} Resolves true to discard changes and leave, false to stay.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.service.saving()) {
      return Promise.resolve(false);
    }
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }

  /**
   * Resolves the discard-unsaved-changes dialog and hides it.
   *
   * @param accept - True to discard draft edits and leave; false to stay on page.
   * @returns {void}
   */
  resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Handles PrimeNG dialog visibility changes when dismissed via Escape or close icon.
   *
   * @param visible - Requested next dialog visibility state.
   * @returns {void}
   */
  onDiscardVisibleChange(visible: boolean): void {
    if (!visible) {
      this.resolveDiscard(false);
    }
  }

  /**
   * Handles embedded modal Cancel clicks, prompting for unsaved edits before closing.
   *
   * @returns {Promise<void>} Completes once discard check settles.
   */
  async onCancelClick(): Promise<void> {
    if (this.service.saving()) {
      return;
    }
    if (!this.hasUnsavedChanges() || (await this.confirmDiscardChanges())) {
      this.allowLeave = true;
      this.cancelled.emit();
    }
  }

  /**
   * Prompts browser unload confirmation if the user leaves with uncommitted task changes.
   *
   * @param event - Native `beforeunload` browser event.
   * @returns {void}
   */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * Retries orchard context initialization after an orchard lookup error.
   *
   * @returns {Promise<void>} Resolves once retry completes.
   */
  async onRetryOrchard(): Promise<void> {
    await this.service.ensureOrchardReady(true);
  }

  /**
   * Retries loading active crop seasons when the lookup failed.
   *
   * @returns {Promise<void>} Resolves once active crop seasons reload.
   */
  async onRetrySeasons(): Promise<void> {
    await this.service.reloadActiveCropSeasons();
  }

  /**
   * Retries loading orchard zones when the lookup failed.
   *
   * @returns {Promise<void>} Resolves once zones reload.
   */
  async onRetryZones(): Promise<void> {
    await this.service.reloadZones();
  }

  /**
   * Retries loading active inventory items when the lookup failed.
   *
   * @returns {Promise<void>} Resolves once inventory items reload.
   */
  async onRetryInventory(): Promise<void> {
    await this.service.reloadInventoryItems();
  }

  /**
   * Marks the form dirty and clears any server validation error attached to a field.
   *
   * @param fieldName - Optional canonical form field name whose server error should be cleared.
   * @returns {void}
   */
  onFieldEdited(fieldName?: string): void {
    this.dirty.set(true);
    this.submitErrorKey.set(null);
    if (fieldName) {
      this.clearServerFieldErrors([fieldName]);
    }
  }

  /**
   * Clears planned resource server validation errors whenever rows are added, removed, or modified.
   *
   * @returns {void}
   */
  onPlannedResourcesChanged(): void {
    this.dirty.set(true);
    this.submitErrorKey.set(null);
    this.serverResourceErrors.set({});
  }

  /**
   * Handles crop season selection changes, clearing downstream stage and expected care selections
   * and loading seasonal detail for stage options.
   *
   * @param seasonId - Chosen crop season UUID or null when cleared.
   * @param fromUser - False during initial `?cropSeasonId=` prefill to keep form pristine.
   * @returns {Promise<void>} Resolves once stage metadata loads.
   */
  async onCropSeasonChange(seasonId: string | null, fromUser = true): Promise<void> {
    if (fromUser) {
      this.dirty.set(true);
      this.submitErrorKey.set(null);
      this.clearServerFieldErrors(['cropSeasonId']);
      this.initialStagePrefillApplied = true;
    }

    const token = ++this.seasonLookupToken;
    this.resetDependentFields(['cropSeasonStageId', 'expectedCareId']);
    this.selectedStageId.set(null);
    this.selectedSeasonDetail.set(null);
    this.seasonDetailErrorKey.set(null);
    this.inactiveSeasonWarningKey.set(null);

    if (!seasonId) {
      this.seasonDetailLoading.set(false);
      return;
    }

    this.seasonDetailLoading.set(true);
    /**
     * Keeps season lookup feedback within the season that requested it.
     * @returns {boolean} Whether this lookup still belongs to the active season.
     */
    const ownsSeasonLookup = (): boolean =>
      token === this.seasonLookupToken &&
      this.owns() &&
      this.form.controls.cropSeasonId.value === seasonId;
    const result = await this.service.getCropSeasonById(seasonId, ownsSeasonLookup);
    if (!ownsSeasonLookup()) {
      return;
    }

    this.seasonDetailLoading.set(false);
    if (result.ok) {
      this.selectedSeasonDetail.set(result.value);
      if (result.value.status !== 'Active') {
        this.inactiveSeasonWarningKey.set(
          'Only active crop seasons can be used to schedule routine care tasks.',
        );
      }
      if (!fromUser && !this.initialStagePrefillApplied) {
        this.initialStagePrefillApplied = true;
        if (this.initialCropSeasonStageId) {
          const matchedStage = (result.value.stages ?? []).find(
            (stage) => stage.stageId === this.initialCropSeasonStageId,
          );
          if (matchedStage) {
            this.form.controls.cropSeasonStageId.setValue(this.initialCropSeasonStageId);
            this.selectedStageId.set(this.initialCropSeasonStageId);
            if (
              this.initialExpectedCareId &&
              (matchedStage.expectedCares ?? []).some(
                (expected) => expected.expectedCareId === this.initialExpectedCareId,
              )
            ) {
              this.form.controls.expectedCareId.setValue(this.initialExpectedCareId);
            }
          }
        }
      }
      return;
    }

    if (result.error.kind !== 'discarded') {
      this.seasonDetailErrorKey.set(result.error.messageKey);
    }
  }

  /**
   * Retries loading stages and expected cares for the currently selected crop season.
   *
   * @returns {Promise<void>} Resolves once crop season detail reloads.
   */
  async onRetrySeasonDetail(): Promise<void> {
    await this.onCropSeasonChange(this.form.controls.cropSeasonId.value, false);
  }

  /**
   * Handles stage selection changes by clearing any previously selected expected care.
   *
   * @param stageId - Chosen crop season stage UUID or null.
   * @returns {void}
   */
  onStageChange(stageId: string | null): void {
    this.dirty.set(true);
    this.submitErrorKey.set(null);
    this.clearServerFieldErrors(['cropSeasonStageId']);
    this.selectedStageId.set(stageId);
    this.resetDependentFields(['expectedCareId']);
  }

  /**
   * Switches the active `targetScope` mode, resetting previous target selections,
   * reconfiguring conditional validators, and triggering initial plant search for `'Plant'` mode.
   *
   * @param scope - Chosen target scope (`Zone | Row | Plant | SpecificPlants`).
   * @returns {void}
   */
  onTargetScopeChange(scope: CareTaskTargetScope | null | undefined): void {
    if (!scope) {
      return;
    }
    this.dirty.set(true);
    this.submitErrorKey.set(null);
    this.clearServerFieldErrors(['targetScope', 'targetZoneId']);

    if (this.form.controls.targetScope.value !== scope) {
      this.form.controls.targetScope.setValue(scope, { emitEvent: false });
    }
    this.selectedScope.set(scope);
    this.selectedZoneId.set(null);
    this.form.controls.targetZoneId.reset();
    this.resetDependentFields(['targetRowId', 'targetPlantId', 'specificPlantIds']);
    this.resetTargetLookups();
    this.plantSearchTerm.set('');

    this.configureTargetValidators(scope);

    if (scope === 'Plant') {
      void this.searchPlants();
    }
  }

  /**
   * Updates `targetZoneId` when a zone is chosen or cleared via the visual map picker modal
   * and triggers dependent row/plant lookup synchronization.
   *
   * @param zoneId - Selected zone UUID or null when cleared.
   */
  onZonePickedFromMap(zoneId: string | null): void {
    this.form.controls.targetZoneId.setValue(zoneId);
    this.form.controls.targetZoneId.markAsDirty();
    this.form.controls.targetZoneId.markAsTouched();
    void this.onTargetZoneChange(zoneId);
  }

  /**
   * Handles zone selection changes inside target scope controls.
   * Loads planting rows (`Row`/`Plant`/`SpecificPlants`) and refreshes plant searches
   * while resetting cross-zone plant selections cleanly.
   *
   * @param zoneId - Selected zone UUID or null.
   * @returns {Promise<void>} Resolves once dependent row/plant lookups finish.
   */
  async onTargetZoneChange(zoneId: string | null): Promise<void> {
    this.dirty.set(true);
    this.submitErrorKey.set(null);
    this.clearServerFieldErrors(['targetZoneId']);

    this.selectedZoneId.set(zoneId);
    const scope = this.selectedScope();
    this.resetDependentFields(['targetRowId', 'targetPlantId', 'specificPlantIds']);
    this.resetTargetLookups();

    if (scope === 'Zone') {
      return;
    }

    if (scope === 'Row') {
      if (zoneId) {
        await this.loadRowsForZone(zoneId);
      }
      return;
    }

    if (scope === 'Plant') {
      await Promise.all([
        zoneId ? this.loadRowsForZone(zoneId) : Promise.resolve(),
        this.searchPlants(),
      ]);
      return;
    }

    // SpecificPlants requires targetZoneId before searching or choosing plants.
    this.plantSearchTerm.set('');
    if (zoneId) {
      await Promise.all([this.loadRowsForZone(zoneId), this.searchPlants()]);
    }
  }

  /**
   * Handles row selection changes for `'Row'`, `'Plant'`, or `'SpecificPlants'` modes.
   * Preserves checked plants in `'SpecificPlants'` across row filter changes.
   *
   * @returns {Promise<void>} Resolves once plant search updates if needed.
   */
  async onTargetRowChange(): Promise<void> {
    this.dirty.set(true);
    this.submitErrorKey.set(null);
    this.clearServerFieldErrors(['targetRowId', 'targetPlantId', 'specificPlantIds']);

    const scope = this.selectedScope();
    if (scope === 'Row') {
      return;
    }
    if (scope === 'Plant') {
      this.resetDependentFields(['targetPlantId']);
      this.plantOptions.set([]);
      await this.searchPlants();
      return;
    }
    if (scope === 'SpecificPlants' && this.form.controls.targetZoneId.value) {
      this.plantOptions.set([]);
      await this.searchPlants();
    }
  }

  /**
   * Updates the active plant search term state from the text input.
   *
   * @param value - Current search input string.
   * @returns {void}
   */
  onPlantSearchInput(value: string): void {
    this.plantSearchTerm.set(value);
  }

  /**
   * Strongly typed DOM input event handler updating `plantSearchTerm` without template casts.
   *
   * @param event - Native HTML input event.
   * @returns {void}
   */
  onPlantSearchEvent(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.onPlantSearchInput(target.value);
    }
  }

  /**
   * Executes an active plant lookup using the active zone/row filters and search term.
   *
   * @returns {Promise<void>} Resolves once active plant lookup settles.
   */
  async onSearchPlants(): Promise<void> {
    await this.searchPlants();
  }

  /**
   * Retries loading planting rows for the active zone after an error.
   *
   * @returns {Promise<void>} Resolves once row lookup settles.
   */
  async onRetryRows(): Promise<void> {
    const zoneId = this.form.controls.targetZoneId.value;
    if (zoneId) {
      await this.loadRowsForZone(zoneId);
    }
  }

  /**
   * Updates `selectedPlantCache` whenever the user changes MultiSelect `specificPlantIds`
   * so checked plants persist even across later row/search queries.
   *
   * @param selectedIds - Array of selected plant UUIDs.
   * @returns {void}
   */
  onSpecificPlantsChange(selectedIds: readonly string[]): void {
    this.dirty.set(true);
    this.submitErrorKey.set(null);
    this.clearServerFieldErrors(['specificPlantIds']);

    const combined = mergeSelectedPlantOptions(
      this.plantOptions(),
      this.selectedPlantCache(),
      this.selectedZoneId(),
    );
    const idSet = new Set(selectedIds ?? []);
    this.selectedPlantCache.set(combined.filter((opt) => idSet.has(opt.id)));
  }

  /**
   * Validates the form and submits `POST /api/care-tasks` (`UC-052`).
   * Redirects on success to `/care-tasks/:id` with optional inventory shortage warnings.
   *
   * @returns {Promise<void>} Resolves when submission and optional navigation complete.
   */
  async onSubmit(): Promise<void> {
    if (this.service.saving() || this.pendingCareTaskId()) {
      return;
    }

    this.submitted.set(true);
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.serverResourceErrors.set({});
    this.unmappedErrors.set([]);
    this.form.markAsTouched();
    this.plannedResourcesArray.markAllAsTouched();
    for (const field of DEPENDENT_FIELDS) {
      if (this.isDependentFieldVisible(field)) {
        this.form.controls[field].markAsTouched();
      }
    }

    this.dateTick.update((tick) => tick + 1);
    refreshCareDate(this.form.controls.executionDate, this.dateWindow());
    if (
      this.dateWindow().blocked ||
      this.form.invalid ||
      this.form.controls.plannedResources.invalid
    ) {
      return;
    }

    const raw = this.form.getRawValue();
    if (
      !raw.cropSeasonId ||
      !raw.cropSeasonStageId ||
      !(raw.executionDate instanceof Date) ||
      (raw.expectedCareId &&
        (raw.expectedCareId !== this.selectedCare()?.expectedCareId ||
          raw.cropSeasonStageId !== this.selectedStageId() ||
          raw.cropSeasonId !== this.selectedSeasonDetail()?.id))
    ) {
      return;
    }

    const { items, snapshot } = extractPlannedResourcesAndSnapshot(
      this.form.controls.plannedResources,
    );
    const body = toCreateRoutineCareTaskRequest({
      cropSeasonId: raw.cropSeasonId,
      cropSeasonStageId: raw.cropSeasonStageId,
      expectedCareId: raw.expectedCareId,
      targetScope: raw.targetScope,
      targetZoneId: raw.targetZoneId,
      targetRowId: raw.targetRowId,
      targetPlantId: raw.targetPlantId,
      specificPlantIds: raw.specificPlantIds,
      executionDate: raw.executionDate,
      executionMethod: raw.executionMethod,
      workInstructions: raw.workInstructions,
      notes: raw.notes,
      plannedResources: items,
    });

    const orchardId = this.service.orchardId();
    const submission = ++this.submission;
    this.submitToastPresented.set(false);
    const dependentFieldVersions = { ...this.dependentFieldVersions };
    /**
     * Keeps create completion and duplicate recovery within the original orchard.
     *
     * @returns {boolean} True while the submission still owns this view.
     */
    const ownsSubmission = (): boolean => this.owns() && this.service.orchardId() === orchardId;

    const result = await this.service.createRoutine(body, snapshot, ownsSubmission);
    if (!ownsSubmission()) {
      return;
    }

    if (!result.ok) {
      if (result.error.kind === 'discarded' || result.error.kind === 'orchardNotFound') {
        return;
      }
      const fieldErrors = { ...result.error.fieldErrors };
      if (
        raw.expectedCareId &&
        (this.form.controls.executionDate.value !== raw.executionDate ||
          this.form.controls.expectedCareId.value !== raw.expectedCareId)
      ) {
        delete fieldErrors['executionDate'];
      }
      for (const field of DEPENDENT_FIELDS) {
        if (dependentFieldVersions[field] !== this.dependentFieldVersions[field]) {
          delete fieldErrors[field];
        }
      }
      this.serverFieldErrors.set(fieldErrors);
      this.serverResourceErrors.set(result.error.resourceErrors);
      this.unmappedErrors.set(result.error.unmappedErrors);
      this.submitErrorKey.set(result.error.messageKey);
      this.submitTraceId.set(result.error.traceId ?? null);
      if (
        !result.globallyHandled &&
        (result.error.kind === 'conflict' ||
          result.error.kind === 'duplicateAssignment' ||
          this.unmappedErrors().length > 0 ||
          (Object.keys(this.serverFieldErrors()).length === 0 &&
            Object.keys(this.serverResourceErrors()).length === 0 &&
            (this.embeddedModal() || result.error.kind === 'validation')))
      ) {
        this.submitToastPresented.set(true);
        this.modalToast.show({
          key: this.unmappedErrors()[0] ?? result.error.messageKey,
          traceId: result.error.traceId,
          owns: () => ownsSubmission() && submission === this.submission,
        });
      }
      if (result.error.errorCode === API_ERROR_CODES.CareTask_ExpectedCareTaskAlreadyExists) {
        /**
         * Limits the duplicate lookup to the expected care in the original submission.
         * @returns {boolean} Whether the submitted expected care still owns the lookup.
         */
        const ownsExpectedCareLookup = (): boolean =>
          ownsSubmission() &&
          dependentFieldVersions.expectedCareId === this.dependentFieldVersions.expectedCareId &&
          this.form.controls.cropSeasonId.value === raw.cropSeasonId &&
          this.form.controls.cropSeasonStageId.value === raw.cropSeasonStageId &&
          this.form.controls.expectedCareId.value === raw.expectedCareId;
        if (ownsExpectedCareLookup()) {
          const refreshed = await this.service.getCropSeasonById(
            raw.cropSeasonId,
            ownsExpectedCareLookup,
          );
          if (refreshed.ok && ownsExpectedCareLookup()) {
            this.selectedSeasonDetail.set(refreshed.value);
          }
        }
      }
      return;
    }

    this.allowLeave = true;
    this.dirty.set(false);

    this.completed.emit(result.value);
  }

  /**
   * Resolves a localized client or server validation error translation key for a top-level control.
   *
   * @param field - Form control name.
   * @returns {string | null} Localized translation key or null when valid.
   */
  getFieldErrorKey(
    field:
      | 'cropSeasonId'
      | 'cropSeasonStageId'
      | 'expectedCareId'
      | 'targetScope'
      | 'targetZoneId'
      | 'targetRowId'
      | 'targetPlantId'
      | 'specificPlantIds'
      | 'executionDate'
      | 'executionMethod'
      | 'workInstructions'
      | 'notes',
  ): string | null {
    this.fieldEvents();
    const dependentField = DEPENDENT_FIELDS.find((key) => key === field);
    if (dependentField && !this.isDependentFieldVisible(dependentField)) {
      return null;
    }
    if (field === 'executionDate' && this.dateWindow().blocked) return this.dateWindow().blocked;
    const ctrl = this.form.controls[field];
    if ((ctrl.touched || ctrl.dirty || (!dependentField && this.submitted())) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return this.requiredMessageFor(field);
      }
      const dateError: unknown = ctrl.getError('careDate');
      if (typeof dateError === 'string') return dateError;
      if (ctrl.errors['pastDate']) {
        return 'Execution date cannot be in the past.';
      }
      if (ctrl.errors['duplicatePlantIds']) {
        return 'Each specific plant can only be selected once.';
      }
      if (ctrl.errors['maxlength']) {
        return field === 'workInstructions'
          ? 'Work instructions cannot exceed 2000 characters.'
          : 'Notes cannot exceed 1000 characters.';
      }
    }
    return this.serverFieldErrors()[field] ?? null;
  }

  /**
   * Links the rendered message to the interactive element inside a PrimeNG control.
   * @param messageKey - Visible field error, if any.
   * @param controlId - ID of the interactive control.
   * @returns {{ 'aria-invalid': boolean; 'aria-describedby': string | null }} Attributes for that element.
   */
  protected fieldErrorAria(messageKey: string | null, controlId: string) {
    return {
      'aria-invalid': !!messageKey,
      'aria-describedby': messageKey ? `${controlId}-error` : null,
    };
  }

  /**
   * Associates validation with the MultiSelect combobox through its PrimeNG 21 pass-through sections.
   * @param messageKey - Visible validation message, if any.
   * @returns {{ label: ReturnType<CareTaskCreate['fieldErrorAria']>; hiddenInput: ReturnType<CareTaskCreate['fieldErrorAria']> }} Attributes including the runtime hidden input section.
   */
  protected specificPlantsPt(messageKey: string | null) {
    const attributes = this.fieldErrorAria(messageKey, 'care-task-create-specific-plants');
    return { label: attributes, hiddenInput: attributes };
  }

  /**
   * Matches validation feedback to the active control and its prerequisite selections.
   * @param field - Dependent control rendered by the current form context.
   * @returns {boolean} Whether field validation can be shown.
   */
  private isDependentFieldVisible(field: DependentField): boolean {
    switch (field) {
      case 'cropSeasonStageId':
        return !!this.selectedCropSeasonId();
      case 'expectedCareId':
        return !!this.selectedStageId();
      case 'targetRowId':
        return this.selectedScope() === 'Row' && !!this.selectedZoneId();
      case 'targetPlantId':
        return this.selectedScope() === 'Plant';
      case 'specificPlantIds':
        return this.selectedScope() === 'SpecificPlants' && !!this.selectedZoneId();
    }
  }

  /**
   * Starts a fresh validation interaction for controls whose prerequisite changed.
   * @param fields - Controls whose values and feedback belong to the previous context.
   */
  private resetDependentFields(fields: readonly DependentField[]): void {
    this.clearServerFieldErrors(fields);
    for (const field of fields) {
      this.dependentFieldVersions[field]++;
      this.form.controls[field].reset();
    }
  }

  /** Clears options and invalidates pending lookups from the previous scope or zone. */
  private resetTargetLookups(): void {
    this.rowLookupToken++;
    this.plantLookupToken++;
    this.rowOptions.set([]);
    this.rowsLoading.set(false);
    this.rowsErrorKey.set(null);
    this.rowsTruncated.set(false);
    this.plantOptions.set([]);
    this.selectedPlantCache.set([]);
    this.plantsLoading.set(false);
    this.plantsErrorKey.set(null);
    this.plantsTruncated.set(false);
  }

  /**
   * Reconfigures target control validators whenever the active `targetScope` changes.
   *
   * @param scope - Chosen care task target scope.
   * @returns {void}
   */
  private configureTargetValidators(scope: CareTaskTargetScope): void {
    const zoneCtrl = this.form.controls.targetZoneId;
    const rowCtrl = this.form.controls.targetRowId;
    const plantCtrl = this.form.controls.targetPlantId;
    const plantsCtrl = this.form.controls.specificPlantIds;

    zoneCtrl.setValidators(
      scope === 'Zone' || scope === 'Row' || scope === 'SpecificPlants'
        ? [Validators.required]
        : [],
    );
    rowCtrl.setValidators(scope === 'Row' ? [Validators.required] : []);
    plantCtrl.setValidators(scope === 'Plant' ? [Validators.required] : []);
    plantsCtrl.setValidators(scope === 'SpecificPlants' ? [nonEmptyUniquePlantIdsValidator] : []);

    for (const ctrl of [zoneCtrl, rowCtrl, plantCtrl, plantsCtrl]) {
      ctrl.markAsPristine();
      ctrl.markAsUntouched();
      ctrl.updateValueAndValidity({ emitEvent: false });
    }
  }

  /**
   * Loads planting rows for `zoneId` with latest-request-wins race protection.
   *
   * @param zoneId - Selected zone UUID.
   * @returns {Promise<void>} Resolves once row lookup finishes.
   */
  private async loadRowsForZone(zoneId: string): Promise<void> {
    const token = ++this.rowLookupToken;
    this.rowsLoading.set(true);
    this.rowsErrorKey.set(null);
    this.rowsTruncated.set(false);

    /**
     * Keeps row lookup feedback within the zone and scope that requested it.
     * @returns {boolean} Whether this lookup still belongs to the active zone and scope.
     */
    const ownsRowLookup = (): boolean =>
      token === this.rowLookupToken &&
      this.owns() &&
      this.form.controls.targetZoneId.value === zoneId;
    const result = await this.service.loadPlantingRows(zoneId, ownsRowLookup);
    if (!ownsRowLookup()) {
      return;
    }

    this.rowsLoading.set(false);
    if (result.ok) {
      this.rowOptions.set(result.value.options);
      this.rowsTruncated.set(result.value.truncated);
      return;
    }

    if (result.error.kind !== 'discarded') {
      this.rowsErrorKey.set(result.error.messageKey);
    }
  }

  /**
   * Searches active plants (`LifecycleStatuses=['Active']`) scoped to current zone, row, and search term.
   *
   * @returns {Promise<void>} Resolves once plant lookup finishes.
   */
  private async searchPlants(): Promise<void> {
    const scope = this.selectedScope();
    const zoneId = this.form.controls.targetZoneId.value;
    if (scope !== 'Plant' && (scope !== 'SpecificPlants' || !zoneId)) {
      return;
    }

    const rowId = this.form.controls.targetRowId.value;
    const searchTerm = this.plantSearchTerm()
      .trim()
      .slice(0, CARE_TASK_LIMITS.plantSearchMaxLength);
    const token = ++this.plantLookupToken;

    this.plantsLoading.set(true);
    this.plantsErrorKey.set(null);
    this.plantsTruncated.set(false);

    /**
     * Keeps plant lookup feedback within the latest search context.
     * @returns {boolean} Whether this is the active plant search.
     */
    const ownsPlantLookup = (): boolean => token === this.plantLookupToken && this.owns();
    const result = await this.service.searchActivePlants(
      {
        zoneId,
        rowId,
        searchTerm: searchTerm.length > 0 ? searchTerm : null,
      },
      ownsPlantLookup,
    );

    if (!ownsPlantLookup()) {
      return;
    }

    this.plantsLoading.set(false);
    if (result.ok) {
      this.plantOptions.set(result.value.options);
      this.plantsTruncated.set(result.value.truncated);
      return;
    }

    if (result.error.kind !== 'discarded') {
      this.plantsErrorKey.set(result.error.messageKey);
    }
  }

  /**
   * Removes server validation error messages for edited fields so stale feedback clears cleanly.
   *
   * @param fields - Field keys to clear from `serverFieldErrors`.
   * @returns {void}
   */
  private clearServerFieldErrors(fields: readonly string[]): void {
    const current = this.serverFieldErrors();
    let changed = false;
    const next: Record<string, string> = { ...current };
    for (const field of fields) {
      if (Object.prototype.hasOwnProperty.call(next, field)) {
        delete next[field];
        changed = true;
      }
    }
    if (changed) {
      this.serverFieldErrors.set(next);
    }
  }

  /**
   * Maps a control key to its specific localized required-field translation key.
   *
   * @param field - Field identifier.
   * @returns {string} Localized English translation key.
   */
  private requiredMessageFor(field: string): string {
    switch (field) {
      case 'cropSeasonId':
        return 'Please select an active crop season.';
      case 'cropSeasonStageId':
        return 'Please select a crop season stage.';
      case 'targetZoneId':
        return 'Please select a zone.';
      case 'targetRowId':
        return 'Please select a planting row.';
      case 'targetPlantId':
        return 'Please select a plant.';
      case 'specificPlantIds':
        return 'Please select at least one plant.';
      case 'executionDate':
        return 'Please select an execution date.';
      case 'executionMethod':
        return 'Please select an execution method.';
      default:
        return 'This field is required.';
    }
  }
}
