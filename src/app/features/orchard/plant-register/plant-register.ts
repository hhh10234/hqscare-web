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
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { RegisterPlantsRegistrationMode } from '@api/models/register-plants-registration-mode';
import { RegisterPlantsResponseDto } from '@api/models/register-plants-response-dto';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { compareCalendarDates, formatLocalDate } from '@shared/utils/calendar-date.util';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import {
  PLANT_DATE_BOUNDS,
  PLANT_INITIAL_STATUS_OPTIONS,
  PLANT_LIMITS,
  PLANT_REGISTER_MODE_OPTIONS,
  PLANT_SKELETON_ROWS,
} from '../constants/plant.constants';
import { PlantingRowLookupOption } from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import {
  PlantOccupiedPositionsConfirmation,
  PlantRowPositionsSnapshot,
} from '../models/plant.model';
import { VarietyLookupOption } from '../models/variety-lifecycle.model';
import { PlantService } from '../services/plant.service';
import {
  isCalendarDateNotInFutureVietnam,
  selectedPositionIdsValidator,
  todayVietnamMaxDate,
  toRegisterPlantsRequest,
} from '../utils/plant.util';
import {
  formatCalendarDateDisplay,
  requiredTrimmedValidator,
} from '../utils/variety-lifecycle.util';

interface SelectLabeledOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Validates that a picked calendar Date is not after today's calendar date in Vietnam (`UTC+7`).
 *
 * @param control - Angular form control holding a `Date | null`.
 * @returns {ValidationErrors | null} `{ futureDate: true }` when later than today in Vietnam.
 */
function plantDateNotInFutureValidator(control: AbstractControl): ValidationErrors | null {
  const val: unknown = control.value;
  if (val === null || val === undefined) {
    return null;
  }
  if (!(val instanceof Date)) {
    return null;
  }
  return isCalendarDateNotInFutureVietnam(val) ? null : { futureDate: true };
}

/**
 * Orchard plant registration page (`UC-037`, `/orchard/plants/register`).
 * Supports `'AllEmptyInRow'` and `'SelectedPositions'` (`1..500`) registration modes,
 * query param prefill (`?zoneId=...&rowId=...&positionId=...`), conditional terminal initial status fields,
 * and `409` confirmation/replacement/stale-snapshot recovery flows.
 */
@Component({
  selector: 'app-plant-register',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    CheckboxModule,
    DatePickerModule,
    DialogModule,
    MessageModule,
    SelectModule,
    SelectButtonModule,
    SkeletonModule,
    TagModule,
    TextareaModule,
    AppFormLabelComponent,
  ],
  templateUrl: './plant-register.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class PlantRegister implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating orchard context, zone/row/variety/position lookups, and batch creation. */
  readonly service = inject(PlantService);
  /** Centralized route registry links. */
  readonly registry = ROUTES_REGISTRY;
  /** Date bounds and validation constants. */
  readonly dateBounds = PLANT_DATE_BOUNDS;
  readonly limits = PLANT_LIMITS;
  readonly skeletonRows = PLANT_SKELETON_ROWS;

  readonly plantsRoute = ROUTES_REGISTRY.orchardPlants.router;
  readonly positionBaseRoute = `${ROUTES_REGISTRY.orchardPlants.router}/positions`;
  readonly mapRoute = ROUTES_REGISTRY.orchardMap.router;

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private initialZoneId: string | null = null;
  private initialRowId: string | null = null;
  private initialPositionId: string | null = null;
  private queryPrefillApplied = false;
  private destroyed = false;
  private allowLeave = false;
  private discardResolve: ((allow: boolean) => void) | null = null;

  /** Dirty state tracked across form edits and cleared on successful registration. */
  readonly dirty = signal(false);
  readonly submitted = signal(false);
  readonly discardVisible = signal(false);

  /** Reactive selected mode and initial status mirrors for computed signals/template readability. */
  readonly selectedMode = signal<RegisterPlantsRegistrationMode>('AllEmptyInRow');
  readonly selectedInitialStatus = signal<PlantLifecycleStatus>('Active');

  /** Lookup state scoped locally to registration zone/row selection. */
  readonly rowOptions = signal<PlantingRowLookupOption[]>([]);
  readonly rowsLoading = signal(false);
  readonly rowsErrorKey = signal<string | null>(null);
  readonly positionsLoading = signal(false);
  readonly positionsErrorKey = signal<string | null>(null);
  readonly positionsSnapshot = signal<PlantRowPositionsSnapshot | null>(null);

  /** Submission banner, server field errors, `409` confirmation dialogs, and 201 summary state. */
  readonly submitErrorKey = signal<string | null>(null);
  readonly submitTraceId = signal<string | null>(null);
  readonly serverFieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly unmappedErrors = signal<readonly string[]>([]);
  readonly occupiedDialogVisible = signal(false);
  readonly occupiedConfirmation = signal<PlantOccupiedPositionsConfirmation | null>(null);
  readonly requiresReplacementPositionIds = signal<readonly string[]>([]);
  readonly registrationResult = signal<RegisterPlantsResponseDto | null>(null);

  /** Cross-control validator ensuring terminal `statusEffectiveDate` is on or after `plantingDate`. */
  private readonly effectiveAfterPlantingValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const val: unknown = control.value;
    if (!(val instanceof Date)) {
      return null;
    }
    const plantingVal = this.form?.controls.plantingDate.value;
    if (!(plantingVal instanceof Date)) {
      return null;
    }
    const effStr = formatLocalDate(val);
    const plantStr = formatLocalDate(plantingVal);
    if (!effStr || !plantStr) {
      return null;
    }
    return compareCalendarDates(effStr, plantStr) >= 0 ? null : { beforePlantingDate: true };
  };

  /** Registration reactive form enforcing mode exclusivity and initial-status rules. */
  readonly form = new FormGroup({
    mode: new FormControl<RegisterPlantsRegistrationMode>('AllEmptyInRow', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    zoneId: new FormControl<string | null>(null, [Validators.required]),
    rowId: new FormControl<string | null>({ value: null, disabled: true }, [Validators.required]),
    positionIds: new FormControl<string[]>([], { nonNullable: true }),
    varietyId: new FormControl<string | null>(null, [Validators.required]),
    plantingDate: new FormControl<Date | null>(todayVietnamMaxDate(), [
      Validators.required,
      plantDateNotInFutureValidator,
    ]),
    initialStatus: new FormControl<PlantLifecycleStatus>('Active', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    statusEffectiveDate: new FormControl<Date | null>(null),
    statusReason: new FormControl<string>('', { nonNullable: true }),
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(PLANT_LIMITS.notesMaxLength)],
    }),
  });

  /** Localized registration mode options for PrimeNG SelectButton. */
  readonly modeOptions = computed<SelectLabeledOption<RegisterPlantsRegistrationMode>[]>(() => {
    this.langTick();
    return PLANT_REGISTER_MODE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Localized initial status options for PrimeNG Select. */
  readonly initialStatusOptions = computed<SelectLabeledOption<PlantLifecycleStatus>[]>(() => {
    this.langTick();
    return PLANT_INITIAL_STATUS_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Mutable shallow copy of zone options for PrimeNG Select. */
  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);

  /** Mutable shallow copy of active variety options for PrimeNG Select. */
  readonly varietyOptions = computed<VarietyLookupOption[]>(() => [
    ...this.service.varieties().options,
  ]);

  /** Mutable shallow copy of planting row options for PrimeNG Select. */
  readonly mutableRowOptions = computed<PlantingRowLookupOption[]>(() => [...this.rowOptions()]);

  /** Maximum selectable calendar date in Vietnam (`UTC+7`). */
  readonly maxTodayDate = computed<Date>(() => todayVietnamMaxDate());

  /** Position code lookup indexed by position UUID for clear replacement messages. */
  readonly positionCodeById = computed<ReadonlyMap<string, number>>(() => {
    const map = new Map<string, number>();
    const snapshot = this.positionsSnapshot();
    if (snapshot) {
      for (const option of snapshot.options) {
        map.set(option.id, option.positionCode);
      }
    }
    return map;
  });

  /** Count of empty positions available in the currently inspected row. */
  readonly emptyPositionsCount = computed<number>(() => {
    const snapshot = this.positionsSnapshot();
    if (!snapshot) {
      return 0;
    }
    return snapshot.options.filter((opt) => !opt.hasPlant).length;
  });

  /** Selected position IDs set for fast checkbox binding. */
  readonly selectedPositionIdSet = computed<ReadonlySet<string>>(() => {
    this.selectedPositionsTick();
    return new Set(this.form.controls.positionIds.value);
  });

  private readonly selectedPositionsTick = signal(0);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.discardResolve?.(false);
      this.discardResolve = null;
    });

    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.dirty.set(true);
    });

    this.form.controls.plantingDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['plantingDate', 'statusEffectiveDate']);
      this.form.controls.statusEffectiveDate.updateValueAndValidity({ emitEvent: false });
    });

    this.form.controls.varietyId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['varietyId']);
    });

    this.form.controls.statusEffectiveDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['statusEffectiveDate']);
    });

    this.form.controls.statusReason.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['statusReason']);
    });

    this.form.controls.notes.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['notes']);
    });

    effect(() => {
      if (this.service.orchardState() === 'ready' && !this.destroyed) {
        untracked(() => {
          void this.service.ensureZones();
          void this.service.ensureVarieties();

          if (!this.queryPrefillApplied) {
            this.queryPrefillApplied = true;
            void this.applyQueryParamPrefill();
          }
        });
      }
    });
  }

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const rawZoneId = qp.get('zoneId');
    const rawRowId = qp.get('rowId');
    const rawPositionId = qp.get('positionId');

    this.initialZoneId = isValidUuid(rawZoneId) ? rawZoneId.trim() : null;
    this.initialRowId = isValidUuid(rawRowId) ? rawRowId.trim() : null;
    this.initialPositionId = isValidUuid(rawPositionId) ? rawPositionId.trim() : null;

    if (this.initialZoneId && this.initialRowId && this.initialPositionId) {
      this.selectedMode.set('SelectedPositions');
      this.form.controls.mode.setValue('SelectedPositions', { emitEvent: false });
      this.configurePositionValidators('SelectedPositions');
    }

    void this.service.ensureOrchardReady();
  }

  /**
   * Checks whether this component instance remains mounted before committing async callbacks.
   *
   * @returns {boolean} True when mounted.
   */
  private owns = (): boolean => !this.destroyed;

  /**
   * Returns true when unsaved edits or an active mutation should guard route deactivation.
   *
   * @returns {boolean} Guard check for `dirtyNavigationGuard`.
   */
  hasUnsavedChanges(): boolean {
    return this.owns() && !this.allowLeave && (this.service.saving() || this.dirty());
  }

  /**
   * Prompts the user with a confirmation modal before discarding unsaved registration draft edits.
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
   * @param accept - True to leave and discard draft edits; false to remain on page.
   * @returns {void}
   */
  resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Handles modal close events emitted when dismissing the discard confirmation dialog.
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
   * Guards browser tab closing/refreshing when uncommitted edits or in-flight saves exist.
   *
   * @param event - Browser `beforeunload` event.
   * @returns {void}
   */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * Retries resolving owner orchard context after a bootstrap error.
   *
   * @returns {Promise<void>} Resolves once retry completes.
   */
  async onRetryOrchard(): Promise<void> {
    await this.service.ensureOrchardReady(true);
  }

  /**
   * Retries loading zones lookup.
   *
   * @returns {Promise<void>} Resolves once reload finishes.
   */
  async onRetryZones(): Promise<void> {
    await this.service.reloadZones();
  }

  /**
   * Retries loading active varieties lookup.
   *
   * @returns {Promise<void>} Resolves once reload finishes.
   */
  async onRetryVarieties(): Promise<void> {
    await this.service.reloadVarieties();
  }

  /**
   * Switches between `'AllEmptyInRow'` and `'SelectedPositions'` while enforcing mutual exclusion
   * and clearing stale `409` confirmation or replacement state.
   *
   * @param mode - Selected registration mode.
   * @returns {void}
   */
  onModeChange(mode: RegisterPlantsRegistrationMode): void {
    this.selectedMode.set(mode);
    this.configurePositionValidators(mode);
    this.resetConflictWorkflowState();
    this.clearServerFieldErrors(['mode', 'zoneId', 'rowId', 'positionIds']);
  }

  /**
   * Handles zone selection changes, resets row/positions, and loads rows for the selected zone.
   *
   * @param zoneId - Newly selected zone UUID or null.
   * @returns {Promise<void>} Completes once row options settle.
   */
  async onZoneChange(zoneId: string | null): Promise<void> {
    this.form.controls.rowId.setValue(null, { emitEvent: false });
    this.setSelectedPositions([], false);
    this.rowOptions.set([]);
    this.rowsErrorKey.set(null);
    this.positionsSnapshot.set(null);
    this.positionsErrorKey.set(null);
    this.resetConflictWorkflowState();
    this.clearServerFieldErrors(['zoneId', 'rowId', 'positionIds']);

    if (!zoneId) {
      this.form.controls.rowId.disable({ emitEvent: false });
      return;
    }

    this.form.controls.rowId.enable({ emitEvent: false });
    await this.fetchRowsForZone(zoneId);
  }

  /**
   * Handles planting row selection changes and loads configured physical positions (`plantPositionsGetPositions`).
   *
   * @param rowId - Selected planting row UUID or null.
   * @returns {Promise<void>} Completes once row positions settle.
   */
  async onRowChange(rowId: string | null): Promise<void> {
    const zoneId = this.form.controls.zoneId.value;
    this.setSelectedPositions([], false);
    this.positionsSnapshot.set(null);
    this.positionsErrorKey.set(null);
    this.resetConflictWorkflowState();
    this.clearServerFieldErrors(['rowId', 'positionIds']);

    if (!zoneId || !rowId) {
      return;
    }

    await this.fetchPositionsForRow(zoneId, rowId);
  }

  /**
   * Reconfigures conditional `statusEffectiveDate` and `statusReason` validators when `initialStatus` changes.
   *
   * @param status - Selected initial lifecycle status (`'Active' | 'Dead' | 'Removed' | 'Ended'`).
   * @returns {void}
   */
  onInitialStatusChange(status: PlantLifecycleStatus): void {
    this.selectedInitialStatus.set(status);
    const effCtrl = this.form.controls.statusEffectiveDate;
    const reasonCtrl = this.form.controls.statusReason;

    if (status === 'Active') {
      effCtrl.clearValidators();
      effCtrl.setValue(null, { emitEvent: false });
      reasonCtrl.clearValidators();
      reasonCtrl.setValue('', { emitEvent: false });
    } else {
      effCtrl.setValidators([
        Validators.required,
        plantDateNotInFutureValidator,
        this.effectiveAfterPlantingValidator,
      ]);
      reasonCtrl.setValidators([
        requiredTrimmedValidator,
        Validators.maxLength(PLANT_LIMITS.reasonMaxLength),
      ]);
    }

    effCtrl.updateValueAndValidity({ emitEvent: false });
    reasonCtrl.updateValueAndValidity({ emitEvent: false });
    this.clearServerFieldErrors(['initialStatus', 'statusEffectiveDate', 'statusReason']);
  }

  /**
   * Returns true if `positionId` is currently checked in `'SelectedPositions'` mode.
   *
   * @param positionId - Plant position UUID.
   * @returns {boolean} True when selected.
   */
  isPositionSelected(positionId: string): boolean {
    return this.selectedPositionIdSet().has(positionId);
  }

  /**
   * Toggles selection state for an individual physical position checkbox.
   *
   * @param positionId - Physical position UUID.
   * @param checked - New checkbox state.
   * @returns {void}
   */
  setPositionSelected(positionId: string, checked: boolean): void {
    const current = this.form.controls.positionIds.value;
    const next = checked
      ? current.includes(positionId)
        ? current
        : [...current, positionId]
      : current.filter((id) => id !== positionId);
    this.setSelectedPositions(next, true);
  }

  /**
   * Selects all currently empty positions in the loaded row (up to `500` backend batch cap).
   *
   * @returns {void}
   */
  selectAllEmptyPositions(): void {
    const snapshot = this.positionsSnapshot();
    if (!snapshot) {
      return;
    }
    const emptyIds = snapshot.options
      .filter((opt) => !opt.hasPlant)
      .slice(0, PLANT_LIMITS.maxBatchPositions)
      .map((opt) => opt.id);
    this.setSelectedPositions(emptyIds, true);
  }

  /**
   * Clears all checked positions in `'SelectedPositions'` mode.
   *
   * @returns {void}
   */
  clearSelectedPositions(): void {
    this.setSelectedPositions([], true);
  }

  /**
   * Reloads physical row positions for the currently selected zone and row.
   *
   * @returns {Promise<void>} Completes once positions finish reloading.
   */
  async reloadCurrentRowPositions(): Promise<void> {
    const zoneId = this.form.controls.zoneId.value;
    const rowId = this.form.controls.rowId.value;
    if (!zoneId || !rowId) {
      return;
    }
    await this.fetchPositionsForRow(zoneId, rowId);
  }

  /**
   * Validates and submits the plant registration request (`UC-037`).
   * Supports both initial submission and second-pass confirmation with `confirmationSnapshotToken`.
   *
   * @param confirmRemaining - True when confirming after `409 Plant.OccupiedPositionsConfirmationRequired`.
   * @param snapshotToken - Server confirmation token emitted by `409` ProblemDetails.
   * @returns {Promise<void>} Completes once submission settles.
   */
  async submitRegister(
    confirmRemaining = false,
    snapshotToken: string | null = null,
  ): Promise<void> {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.unmappedErrors.set([]);

    if (!confirmRemaining) {
      this.occupiedDialogVisible.set(false);
      this.occupiedConfirmation.set(null);
      this.requiresReplacementPositionIds.set([]);
    }

    if (this.form.invalid || this.service.saving()) {
      return;
    }

    const raw = this.form.getRawValue();
    if (!raw.varietyId || !raw.plantingDate) {
      return;
    }

    const payload = toRegisterPlantsRequest({
      mode: raw.mode,
      zoneId: raw.zoneId,
      rowId: raw.rowId,
      positionIds: raw.positionIds,
      varietyId: raw.varietyId,
      plantingDate: raw.plantingDate,
      initialStatus: raw.initialStatus,
      statusEffectiveDate: raw.statusEffectiveDate,
      statusReason: raw.statusReason,
      notes: raw.notes,
      confirmRemaining,
      confirmationSnapshotToken: snapshotToken,
    });

    const result = await this.service.registerPlants(payload, this.owns);
    if (!this.owns()) {
      return;
    }

    if (!result.ok) {
      if (result.error.kind === 'discarded' || result.error.kind === 'orchardNotFound') {
        return;
      }

      if (
        result.error.kind === 'occupiedConfirmationRequired' &&
        result.error.occupiedConfirmation
      ) {
        this.occupiedConfirmation.set(result.error.occupiedConfirmation);
        this.occupiedDialogVisible.set(true);
        return;
      }

      if (result.error.kind === 'positionRequiresReplacement') {
        this.occupiedDialogVisible.set(false);
        this.occupiedConfirmation.set(null);
        this.requiresReplacementPositionIds.set([
          ...(result.error.requiresReplacementPositionIds ?? []),
        ]);
        this.submitErrorKey.set(result.error.messageKey);
        this.submitTraceId.set(result.error.traceId ?? null);
        return;
      }

      if (
        result.error.kind === 'staleConfirmationSnapshot' ||
        result.error.kind === 'allPositionsOccupied'
      ) {
        this.occupiedDialogVisible.set(false);
        this.occupiedConfirmation.set(null);
        this.submitErrorKey.set(result.error.messageKey);
        this.submitTraceId.set(result.error.traceId ?? null);
        await this.reloadCurrentRowPositions();
        return;
      }

      this.occupiedDialogVisible.set(false);
      this.serverFieldErrors.set(result.error.fieldErrors);
      this.unmappedErrors.set(result.error.unmappedErrors);
      this.submitErrorKey.set(result.error.messageKey);
      this.submitTraceId.set(result.error.traceId ?? null);
      return;
    }

    this.allowLeave = true;
    this.dirty.set(false);
    this.form.markAsPristine();
    this.occupiedDialogVisible.set(false);
    this.occupiedConfirmation.set(null);
    this.requiresReplacementPositionIds.set([]);
    this.registrationResult.set(result.value);
    await this.reloadCurrentRowPositions();
  }

  /**
   * Confirms skipping occupied positions and resubmits with `confirmRemaining: true`
   * and `confirmationSnapshotToken` inside the `409` confirmation modal.
   *
   * @returns {Promise<void>} Completes once confirmed registration settles.
   */
  async confirmSkipOccupied(): Promise<void> {
    const token = this.occupiedConfirmation()?.confirmationSnapshotToken ?? null;
    if (!token || this.service.saving()) {
      return;
    }
    await this.submitRegister(true, token);
  }

  /**
   * Cancels the occupied-positions confirmation dialog without resetting selected fields.
   *
   * @returns {void}
   */
  cancelSkipOccupied(): void {
    if (!this.service.saving()) {
      this.occupiedDialogVisible.set(false);
      this.occupiedConfirmation.set(null);
    }
  }

  /**
   * Syncs close gestures on the occupied-positions confirmation dialog.
   *
   * @param visible - Next dialog visibility flag.
   * @returns {void}
   */
  onOccupiedDialogVisibleChange(visible: boolean): void {
    if (!visible) {
      this.cancelSkipOccupied();
    }
  }

  /**
   * Resets the completed registration summary card to prepare another registration batch.
   *
   * @returns {void}
   */
  startAnotherRegistration(): void {
    this.registrationResult.set(null);
    this.allowLeave = false;
    this.submitted.set(false);
    this.resetConflictWorkflowState();
    this.setSelectedPositions([], false);
    this.form.controls.notes.setValue('', { emitEvent: false });
    this.form.controls.statusReason.setValue('', { emitEvent: false });
    this.form.markAsPristine();
    this.dirty.set(false);
  }

  /**
   * Resolves a localized client or server error message for a registration form field.
   *
   * @param field - Registration form control name.
   * @returns {string | null} Localized translation key or null when valid.
   */
  getFieldErrorKey(
    field:
      | 'mode'
      | 'zoneId'
      | 'rowId'
      | 'positionIds'
      | 'varietyId'
      | 'plantingDate'
      | 'initialStatus'
      | 'statusEffectiveDate'
      | 'statusReason'
      | 'notes',
  ): string | null {
    const ctrl = this.form.controls[field];
    if ((ctrl.touched || this.submitted()) && ctrl.errors) {
      if (ctrl.errors['required'] || ctrl.errors['requiredTrimmed']) {
        return this.requiredMessageFor(field);
      }
      if (ctrl.errors['futureDate']) {
        return field === 'statusEffectiveDate'
          ? 'Status effective date cannot be in the future.'
          : 'Planting date cannot be in the future.';
      }
      if (ctrl.errors['beforePlantingDate']) {
        return 'Status effective date cannot be earlier than the planting date.';
      }
      if (ctrl.errors['duplicatePositionIds']) {
        return 'Duplicate positions are not allowed.';
      }
      if (ctrl.errors['maxPositionsExceeded']) {
        return 'At most 500 positions can be registered in one request.';
      }
      if (ctrl.errors['maxlength']) {
        return field === 'statusReason'
          ? 'Status reason cannot exceed 500 characters.'
          : 'Notes cannot exceed 500 characters.';
      }
    }
    return this.serverFieldErrors()[field] ?? null;
  }

  /**
   * Resolves human-friendly `#positionCode` label for a position UUID in warning banners.
   *
   * @param positionId - Plant position UUID.
   * @returns {string} `#code` string if loaded, otherwise the UUID.
   */
  displayPositionLabel(positionId: string): string {
    const code = this.positionCodeById().get(positionId);
    return code !== undefined ? `#${code}` : positionId;
  }

  /**
   * Formats a `YYYY-MM-DD` calendar date string for UI presentation.
   *
   * @param value - ISO calendar date string or null/undefined.
   * @returns {string} Formatted date (`DD/MM/YYYY`) or `—`.
   */
  formatDate(value: string | null | undefined): string {
    return formatCalendarDateDisplay(value);
  }

  /**
   * Applies query parameter prefills (`zoneId`, `rowId`, `positionId`) once orchard context is ready
   * without marking the registration form dirty.
   *
   * @returns {Promise<void>} Completes once lookup prefilling settles.
   */
  private async applyQueryParamPrefill(): Promise<void> {
    if (!this.initialZoneId) {
      return;
    }

    this.form.controls.zoneId.setValue(this.initialZoneId, { emitEvent: false });
    this.form.controls.rowId.enable({ emitEvent: false });
    await this.fetchRowsForZone(this.initialZoneId);
    if (!this.owns() || !this.initialRowId) {
      this.form.markAsPristine();
      this.dirty.set(false);
      return;
    }

    const rowExists = this.rowOptions().some((r) => r.id === this.initialRowId);
    if (rowExists) {
      this.form.controls.rowId.setValue(this.initialRowId, { emitEvent: false });
      await this.fetchPositionsForRow(this.initialZoneId, this.initialRowId);
      if (!this.owns()) {
        return;
      }

      if (this.initialPositionId) {
        const snapshot = this.positionsSnapshot();
        const exists = snapshot?.options.some((p) => p.id === this.initialPositionId) ?? false;
        if (exists) {
          this.setSelectedPositions([this.initialPositionId], false);
        }
      }
    }

    this.form.markAsPristine();
    this.dirty.set(false);
  }

  /**
   * Loads planting rows for a zone into `rowOptions`.
   *
   * @param zoneId - Selected zone UUID.
   * @returns {Promise<void>} Completes once row options settle.
   */
  private async fetchRowsForZone(zoneId: string): Promise<void> {
    this.rowsLoading.set(true);
    this.rowsErrorKey.set(null);
    const res = await this.service.loadPlantingRows(zoneId, this.owns);
    if (!this.owns()) {
      return;
    }
    this.rowsLoading.set(false);
    if (res.ok) {
      this.rowOptions.set([...res.value]);
      return;
    }
    if (res.error.kind !== 'discarded') {
      this.rowsErrorKey.set(res.error.messageKey);
    }
  }

  /**
   * Loads physical plant positions for a zone + row into `positionsSnapshot`.
   *
   * @param zoneId - Selected zone UUID.
   * @param rowId - Selected planting row UUID.
   * @returns {Promise<void>} Completes once position snapshot settles.
   */
  private async fetchPositionsForRow(zoneId: string, rowId: string): Promise<void> {
    this.positionsLoading.set(true);
    this.positionsErrorKey.set(null);
    const res = await this.service.loadRowPositions(zoneId, rowId, this.owns);
    if (!this.owns()) {
      return;
    }
    this.positionsLoading.set(false);
    if (res.ok) {
      this.positionsSnapshot.set(res.value);
      return;
    }
    if (res.error.kind !== 'discarded') {
      this.positionsErrorKey.set(res.error.messageKey);
    }
  }

  /**
   * Updates `positionIds` validators based on whether `SelectedPositions` mode is active.
   *
   * @param mode - Active registration mode.
   * @returns {void}
   */
  private configurePositionValidators(mode: RegisterPlantsRegistrationMode): void {
    const ctrl = this.form.controls.positionIds;
    if (mode === 'SelectedPositions') {
      ctrl.setValidators([selectedPositionIdsValidator(PLANT_LIMITS.maxBatchPositions)]);
    } else {
      ctrl.clearValidators();
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Updates `positionIds` form value, emits optional user-dirty flag, and clears stale confirmation state.
   *
   * @param nextIds - Next array of selected position UUIDs.
   * @param markUserEdit - True when triggered by explicit user interaction.
   * @returns {void}
   */
  private setSelectedPositions(nextIds: string[], markUserEdit: boolean): void {
    this.form.controls.positionIds.setValue([...nextIds], { emitEvent: markUserEdit });
    if (markUserEdit) {
      this.form.controls.positionIds.markAsTouched();
      this.dirty.set(true);
    }
    this.selectedPositionsTick.update((n) => n + 1);
    this.resetConflictWorkflowState();
    this.clearServerFieldErrors(['positionIds']);
  }

  /**
   * Clears stale `409` confirmation dialogs and replacement warnings when inputs change.
   *
   * @returns {void}
   */
  private resetConflictWorkflowState(): void {
    this.occupiedDialogVisible.set(false);
    this.occupiedConfirmation.set(null);
    this.requiresReplacementPositionIds.set([]);
  }

  /**
   * Clears server field errors matching edited controls.
   *
   * @param fields - Field keys to remove from `serverFieldErrors`.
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
   * Resolves required validation translation keys per field.
   *
   * @param field - Registration control identifier.
   * @returns {string} Localized translation key.
   */
  private requiredMessageFor(field: string): string {
    switch (field) {
      case 'zoneId':
        return 'Please select a zone.';
      case 'rowId':
        return 'Please select a planting row.';
      case 'positionIds':
        return 'Please select at least one planting position.';
      case 'varietyId':
        return 'Please select a variety.';
      case 'plantingDate':
        return 'Please select a planting date.';
      case 'initialStatus':
        return 'Please select an initial status.';
      case 'statusEffectiveDate':
        return 'Please select a status effective date.';
      case 'statusReason':
        return 'Please enter a status reason.';
      default:
        return 'This field is required.';
    }
  }
}
