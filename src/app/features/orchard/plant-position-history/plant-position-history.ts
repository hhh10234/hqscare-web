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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlantDetailDto } from '@api/models/plant-detail-dto';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { PlantPositionHistoryDto } from '@api/models/plant-position-history-dto';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import {
  compareCalendarDates,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { PLANT_DATE_BOUNDS, PLANT_LIMITS, PLANT_SKELETON_ROWS } from '../constants/plant.constants';
import {
  PlantFailure,
  PlantOpenTasksConfirmation,
  PlantPositionHistoryViewState,
  PlantReplaceBranch,
} from '../models/plant.model';
import { VarietyLookupOption } from '../models/variety-lifecycle.model';
import { PlantOpenTasksDialog } from '../plant-open-tasks-dialog/plant-open-tasks-dialog';
import { PlantService } from '../services/plant.service';
import {
  isCalendarDateNotInFutureVietnam,
  resolvePlantLifecycleDisplay,
  resolvePositionReplaceBranch,
  todayVietnamMaxDate,
  toReplacePlantRequest,
} from '../utils/plant.util';
import {
  formatCalendarDateDisplay,
  requiredTrimmedValidator,
} from '../utils/variety-lifecycle.util';

/**
 * Validates that a picked calendar Date is not later than today in Vietnam (`UTC+7`).
 *
 * @param control - Form control holding `Date | null`.
 * @returns {ValidationErrors | null} `{ futureDate: true }` when later than today in Vietnam.
 */
function plantDateNotInFutureValidator(control: AbstractControl): ValidationErrors | null {
  const val: unknown = control.value;
  if (!(val instanceof Date)) {
    return null;
  }
  return isCalendarDateNotInFutureVietnam(val) ? null : { futureDate: true };
}

/**
 * Plant position occupancy history (`UC-043`) & replacement (`UC-040`) page
 * mounted at `/orchard/plants/positions/:positionId`.
 */
@Component({
  selector: 'app-plant-position-history',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TagModule,
    TextareaModule,
    AppFormLabelComponent,
    PlantOpenTasksDialog,
  ],
  templateUrl: './plant-position-history.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class PlantPositionHistory implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating orchard context, history reads, active plant detail, and replacements. */
  readonly service = inject(PlantService);
  /** Calendar bounds & character limits aligned with backend plant contracts. */
  readonly dateBounds = PLANT_DATE_BOUNDS;
  readonly limits = PLANT_LIMITS;
  readonly skeletonRows = PLANT_SKELETON_ROWS;

  /** Canonical navigation base paths. */
  readonly plantsRoute = ROUTES_REGISTRY.orchardPlants.router;
  readonly registerRoute = ROUTES_REGISTRY.orchardPlantRegister.router;

  private historyLoadToken = 0;
  private activeDetailToken = 0;
  private destroyed = false;
  private allowLeave = false;
  private discardResolve: ((allow: boolean) => void) | null = null;

  /** Route `:positionId` parameter and loaded position history DTO. */
  readonly positionId = signal<string | null>(null);
  readonly history = signal<PlantPositionHistoryDto | null>(null);
  readonly historyLoading = signal(false);
  readonly historyNotFound = signal(false);
  readonly historyError = signal<PlantFailure | null>(null);

  /** Full active occupant detail loaded quietly in Branch A to retrieve optimistic concurrency `rowVersion`. */
  readonly activePlantDetail = signal<PlantDetailDto | null>(null);
  readonly activeDetailLoading = signal(false);
  readonly activeDetailErrorKey = signal<string | null>(null);

  /** Replacement form & `409` workflow state. */
  readonly replaceExpanded = signal(false);
  readonly submitted = signal(false);
  readonly submitErrorKey = signal<string | null>(null);
  readonly submitTraceId = signal<string | null>(null);
  readonly serverFieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly unmappedErrors = signal<readonly string[]>([]);
  readonly openTasksDialogVisible = signal(false);
  readonly openTasksConfirmation = signal<PlantOpenTasksConfirmation | null>(null);
  readonly discardVisible = signal(false);

  /** Discriminated replacement workflow branch computed from position history + active plant detail. */
  readonly replaceBranch = computed<PlantReplaceBranch>(() =>
    resolvePositionReplaceBranch(this.history(), this.activePlantDetail()),
  );

  /** Composite view state driving skeleton, invalid-id, not-found, error, and ready UI. */
  readonly viewState = computed<PlantPositionHistoryViewState>(() => {
    const posId = this.positionId();
    if (!posId || !isValidUuid(posId)) {
      return 'invalidId';
    }
    const orchardState = this.service.orchardState();
    if (orchardState === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchardState === 'idle' || orchardState === 'loading') {
      return 'loading';
    }
    if (orchardState === 'noOrchard' || orchardState === 'error') {
      return 'error';
    }
    if (this.historyLoading() && this.history() === null) {
      return 'loading';
    }
    if (this.historyNotFound()) {
      return 'notFound';
    }
    if (this.historyError() !== null && this.history() === null) {
      return 'error';
    }
    return this.history() ? 'ready' : 'loading';
  });

  /** Active varieties lookup copy for PrimeNG Select. */
  readonly varietyOptions = computed<VarietyLookupOption[]>(() => [
    ...this.service.varieties().options,
  ]);

  /** Maximum allowed replacement planting date (`today` in Vietnam `UTC+7`). */
  readonly maxTodayDate = computed<Date>(() => todayVietnamMaxDate());

  /** Inclusive lower bound string (`YYYY-MM-DD`) enforced by Branch A or Branch B. */
  readonly minReplaceDateStr = computed<string | null>(() => {
    const branch = this.replaceBranch();
    if (branch.kind === 'activePlant') {
      return isValidCalendarDateString(branch.minPlantingDate) ? branch.minPlantingDate : null;
    }
    if (branch.kind === 'endedPosition') {
      return isValidCalendarDateString(branch.latestEndedEffectiveDate)
        ? branch.latestEndedEffectiveDate
        : null;
    }
    return null;
  });

  /** Inclusive DatePicker `[minDate]` corresponding to `minReplaceDateStr`. */
  readonly minReplaceDate = computed<Date>(() => {
    const str = this.minReplaceDateStr();
    return (str ? parseLocalDate(str) : null) ?? PLANT_DATE_BOUNDS.min;
  });

  /** Cross-control validator verifying `plantingDate >= minReplaceDateStr`. */
  private readonly minReplaceDateValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const val: unknown = control.value;
    if (!(val instanceof Date)) {
      return null;
    }
    const minStr = this.minReplaceDateStr();
    const pickedStr = formatLocalDate(val);
    if (!minStr || !pickedStr) {
      return null;
    }
    return compareCalendarDates(pickedStr, minStr) >= 0 ? null : { beforeMinReplaceDate: true };
  };

  /** Replacement reactive form supporting Branch A (`activePlant`) and Branch B (`endedPosition`). */
  readonly replaceForm = new FormGroup({
    varietyId: new FormControl<string | null>(null, [Validators.required]),
    plantingDate: new FormControl<Date | null>(todayVietnamMaxDate(), [
      Validators.required,
      plantDateNotInFutureValidator,
      this.minReplaceDateValidator,
    ]),
    reason: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(PLANT_LIMITS.reasonMaxLength)],
    }),
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.discardResolve?.(false);
      this.discardResolve = null;
    });

    this.replaceForm.controls.varietyId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['varietyId']);
    });
    this.replaceForm.controls.plantingDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['plantingDate']);
    });
    this.replaceForm.controls.reason.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerFieldErrors(['reason']);
    });

    effect(() => {
      const posId = this.positionId();
      const state = this.service.orchardState();
      if (state === 'ready' && posId && isValidUuid(posId) && !this.destroyed) {
        untracked(() => {
          void this.service.ensureVarieties();
          void this.loadHistory(posId, true);
        });
      }
    });
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const nextId = params.get('positionId')?.trim() ?? null;
      const prevId = this.positionId();
      this.positionId.set(nextId);

      if (prevId !== null && prevId !== nextId) {
        this.resetAllState();
      }
    });

    void this.service.ensureOrchardReady();
  }

  /**
   * Checks whether this component instance remains mounted before applying async callbacks.
   *
   * @returns {boolean} True while component is alive.
   */
  private owns = (): boolean => !this.destroyed;

  /**
   * Returns true when unsaved replacement draft values, an open confirmation modal, or an active request exist.
   *
   * @returns {boolean} Guard check for `dirtyNavigationGuard`.
   */
  hasUnsavedChanges(): boolean {
    if (!this.owns() || this.allowLeave) {
      return false;
    }
    if (this.service.saving()) {
      return true;
    }
    return (this.replaceExpanded() || this.openTasksDialogVisible()) && this.replaceForm.dirty;
  }

  /**
   * Opens the discard confirmation dialog when navigating away with unsaved replacement edits.
   *
   * @returns {Promise<boolean>} Resolves true to discard and navigate away, false to stay.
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
   * Resolves the discard confirmation dialog.
   *
   * @param accept - True to discard draft and proceed; false to remain on page.
   * @returns {void}
   */
  resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Syncs modal dismiss gestures for the unsaved-changes confirmation dialog.
   *
   * @param visible - Next dialog visibility flag.
   * @returns {void}
   */
  onDiscardVisibleChange(visible: boolean): void {
    if (!visible) {
      this.resolveDiscard(false);
    }
  }

  /**
   * Prompts browser unload confirmation if the user leaves with uncommitted replacement edits.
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
   * Retries resolving owner orchard context and reloading position history after a bootstrap error.
   *
   * @returns {Promise<void>} Completes once retry settles.
   */
  async onRetryLoad(): Promise<void> {
    const posId = this.positionId();
    const orchardId = await this.service.ensureOrchardReady(true);
    if (orchardId && posId && isValidUuid(posId)) {
      await this.loadHistory(posId, false);
    }
  }

  /**
   * Retries reloading active varieties lookup inside the replacement form.
   *
   * @returns {Promise<void>} Completes once variety reload settles.
   */
  async onRetryVarieties(): Promise<void> {
    await this.service.reloadVarieties();
  }

  /**
   * Retries fetching full detail (`rowVersion`) of the active occupant plant in Branch A.
   *
   * @returns {Promise<void>} Completes once detail reload finishes.
   */
  async onRetryActivePlantDetail(): Promise<void> {
    const activeItem = this.history()?.plants.find((p) => p.lifecycleStatus === 'Active');
    if (activeItem) {
      await this.loadActivePlantDetail(activeItem.plantId);
    }
  }

  /**
   * Expands the Replace Plant form (`UC-040`) when the position is non-empty (`plantCount > 0`).
   * Configures Branch A (`reason` required) vs Branch B (`reason` optional) validators cleanly.
   *
   * @returns {void}
   */
  openReplaceForm(): void {
    const branch = this.replaceBranch();
    if (branch.kind === 'emptyPosition') {
      return;
    }

    this.submitted.set(false);
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.unmappedErrors.set([]);
    this.openTasksConfirmation.set(null);
    this.openTasksDialogVisible.set(false);

    this.configureReasonValidator(branch.kind);
    this.replaceForm.reset({
      varietyId: null,
      plantingDate: todayVietnamMaxDate(),
      reason: '',
    });
    this.replaceForm.controls.plantingDate.updateValueAndValidity({ emitEvent: false });
    this.replaceForm.markAsPristine();
    this.replaceExpanded.set(true);
  }

  /**
   * Closes the Replace Plant panel without saving changes.
   *
   * @returns {void}
   */
  cancelReplaceForm(): void {
    if (this.service.saving()) {
      return;
    }
    this.replaceExpanded.set(false);
    this.replaceForm.markAsPristine();
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.unmappedErrors.set([]);
  }

  /**
   * Submits `POST /api/plants/positions/{positionId}/replacements` (`UC-040`).
   * Automatically handles Branch A vs Branch B tokens, `409 Plant.OpenTasksNotConfirmed` confirmation modal,
   * and `409 Plant.CurrentPlantChanged` / concurrency reload recovery.
   *
   * @param confirmedOpenTasksVersion - Optional open-tasks concurrency token confirmed by owner.
   * @returns {Promise<void>} Completes once submission and navigation/reload settle.
   */
  async submitReplace(confirmedOpenTasksVersion: string | null = null): Promise<void> {
    const posId = this.positionId();
    const branch = this.replaceBranch();
    if (!posId || !isValidUuid(posId) || branch.kind === 'emptyPosition' || this.service.saving()) {
      return;
    }

    if (branch.kind === 'activePlant' && !branch.rowVersion) {
      return;
    }

    this.configureReasonValidator(branch.kind);
    this.submitted.set(true);
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.unmappedErrors.set([]);
    this.replaceForm.markAllAsTouched();

    if (this.replaceForm.invalid) {
      return;
    }

    const raw = this.replaceForm.getRawValue();
    if (!raw.varietyId || !raw.plantingDate) {
      return;
    }

    const body =
      branch.kind === 'activePlant'
        ? toReplacePlantRequest({
            currentPlantId: branch.activePlantId,
            rowVersion: branch.rowVersion,
            varietyId: raw.varietyId,
            plantingDate: raw.plantingDate,
            reason: raw.reason,
            confirmedOpenTasksVersion,
          })
        : toReplacePlantRequest({
            currentPlantId: null,
            rowVersion: null,
            varietyId: raw.varietyId,
            plantingDate: raw.plantingDate,
            reason: raw.reason,
            confirmedOpenTasksVersion: null,
          });

    const res = await this.service.replacePlant(posId, body, this.owns);
    if (!this.owns()) {
      return;
    }

    if (!res.ok) {
      const err = res.error;
      if (err.kind === 'discarded' || err.kind === 'orchardNotFound') {
        return;
      }

      if (err.kind === 'openTasksNotConfirmed' && err.openTasksConfirmation) {
        this.openTasksConfirmation.set(err.openTasksConfirmation);
        this.openTasksDialogVisible.set(true);
        return;
      }

      this.openTasksDialogVisible.set(false);
      this.openTasksConfirmation.set(null);
      this.serverFieldErrors.set(err.fieldErrors);
      this.unmappedErrors.set(err.unmappedErrors);
      this.submitErrorKey.set(err.messageKey);
      this.submitTraceId.set(err.traceId ?? null);

      if (
        err.kind === 'currentPlantChanged' ||
        err.kind === 'conflict' ||
        err.kind === 'noPlantToReplace' ||
        err.kind === 'activePlantAlreadyExistsAtPosition'
      ) {
        await this.loadHistory(posId, true);
      }
      return;
    }

    this.allowLeave = true;
    this.replaceForm.markAsPristine();
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);

    const newPlantId = res.value.id;
    if (isValidUuid(newPlantId)) {
      await this.router.navigate([this.plantsRoute, newPlantId]);
      return;
    }
    await this.router.navigate([this.plantsRoute]);
  }

  /**
   * Handles owner confirmation from `PlantOpenTasksDialog` and resubmits Branch A replacement with token.
   *
   * @param version - Server `openTasksVersion` string.
   * @returns {Promise<void>} Completes once confirmed replacement settles.
   */
  async onOpenTasksConfirmed(version: string): Promise<void> {
    await this.submitReplace(version);
  }

  /**
   * Closes the open-tasks confirmation modal without losing replacement form draft edits.
   *
   * @returns {void}
   */
  onOpenTasksCancelled(): void {
    if (!this.service.saving()) {
      this.openTasksDialogVisible.set(false);
      this.openTasksConfirmation.set(null);
    }
  }

  /**
   * Resolves localized client or server validation error translation key for replacement form fields.
   *
   * @param field - Replacement form control name (`varietyId | plantingDate | reason`).
   * @returns {string | null} Localized translation key or null.
   */
  getFieldError(field: 'varietyId' | 'plantingDate' | 'reason'): string | null {
    const ctrl = this.replaceForm.controls[field];
    if ((ctrl.touched || this.submitted()) && ctrl.errors) {
      if (ctrl.errors['required'] || ctrl.errors['requiredTrimmed']) {
        if (field === 'varietyId') {
          return 'Please select a variety.';
        }
        return field === 'plantingDate'
          ? 'Please select a planting date.'
          : 'Please enter a replacement reason.';
      }
      if (ctrl.errors['futureDate']) {
        return 'Planting date cannot be in the future.';
      }
      if (ctrl.errors['beforeMinReplaceDate']) {
        return this.replaceBranch().kind === 'activePlant'
          ? 'Replacement planting date cannot be earlier than the current active plant planting date.'
          : 'Replacement planting date cannot be earlier than the previous plant status effective date.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Replacement reason cannot exceed 500 characters.';
      }
    }
    return this.serverFieldErrors()[field] ?? null;
  }

  /**
   * Resolves localized lifecycle display label and tag severity.
   *
   * @param status - Plant lifecycle status enum string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Display tuple.
   */
  lifecycleDisplay(status: PlantLifecycleStatus | string): {
    labelKey: string;
    severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';
  } {
    return resolvePlantLifecycleDisplay(status);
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
   * Loads `PlantPositionHistoryDto` (`UC-043`) and fetches active occupant detail when present (`UC-040` Branch A).
   *
   * @param positionId - Valid plant position UUID.
   * @param preserveExisting - Retains current timeline while refreshing in background.
   * @returns {Promise<void>} Completes once history and optional active plant detail settle.
   */
  private async loadHistory(positionId: string, preserveExisting: boolean): Promise<void> {
    const token = ++this.historyLoadToken;
    if (!preserveExisting || this.history() === null) {
      this.historyLoading.set(true);
    }
    this.historyError.set(null);
    this.historyNotFound.set(false);
    this.activeDetailErrorKey.set(null);

    const res = await this.service.getPositionHistory(positionId, this.owns);
    if (token !== this.historyLoadToken || !this.owns() || this.positionId() !== positionId) {
      return;
    }

    this.historyLoading.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded' || res.error.kind === 'orchardNotFound') {
        return;
      }
      if (res.error.kind === 'notFound') {
        this.history.set(null);
        this.historyNotFound.set(true);
        return;
      }
      this.historyError.set(res.error);
      return;
    }

    this.history.set(res.value);
    const activeItem = res.value.plants.find((p) => p.lifecycleStatus === 'Active');
    if (activeItem) {
      this.configureReasonValidator('activePlant');
      await this.loadActivePlantDetail(activeItem.plantId);
    } else {
      this.activeDetailToken++;
      this.activePlantDetail.set(null);
      this.activeDetailLoading.set(false);
      this.configureReasonValidator(res.value.plantCount === 0 ? 'emptyPosition' : 'endedPosition');
    }
    this.replaceForm.controls.plantingDate.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Loads `PlantDetailDto` for the current active plant on the position to acquire `rowVersion` & `plantingDate`.
   *
   * @param activePlantId - Active occupant plant UUID.
   * @returns {Promise<void>} Completes once detail fetch settles.
   */
  private async loadActivePlantDetail(activePlantId: string): Promise<void> {
    const token = ++this.activeDetailToken;
    this.activeDetailLoading.set(true);
    this.activeDetailErrorKey.set(null);

    const res = await this.service.getById(activePlantId, this.owns);
    if (token !== this.activeDetailToken || !this.owns()) {
      return;
    }
    this.activeDetailLoading.set(false);
    if (res.ok) {
      this.activePlantDetail.set(res.value);
      this.replaceForm.controls.plantingDate.updateValueAndValidity({ emitEvent: false });
      return;
    }
    if (res.error.kind !== 'discarded' && res.error.kind !== 'orchardNotFound') {
      this.activeDetailErrorKey.set(res.error.messageKey);
    }
  }

  /**
   * Reconfigures `reason` validators dynamically for Branch A (required) vs Branch B (optional).
   *
   * @param branchKind - Active replacement branch kind.
   * @returns {void}
   */
  private configureReasonValidator(branchKind: PlantReplaceBranch['kind']): void {
    const ctrl = this.replaceForm.controls.reason;
    if (branchKind === 'activePlant') {
      ctrl.setValidators([
        requiredTrimmedValidator,
        Validators.maxLength(PLANT_LIMITS.reasonMaxLength),
      ]);
    } else {
      ctrl.setValidators([Validators.maxLength(PLANT_LIMITS.reasonMaxLength)]);
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Resets component signals and pending request tokens when switching `:positionId` route parameters.
   *
   * @returns {void}
   */
  private resetAllState(): void {
    this.historyLoadToken++;
    this.activeDetailToken++;
    this.history.set(null);
    this.historyLoading.set(false);
    this.historyNotFound.set(false);
    this.historyError.set(null);
    this.activePlantDetail.set(null);
    this.activeDetailLoading.set(false);
    this.activeDetailErrorKey.set(null);
    this.replaceExpanded.set(false);
    this.submitted.set(false);
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.unmappedErrors.set([]);
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);
    this.allowLeave = false;
    this.replaceForm.markAsPristine();
  }

  /**
   * Removes server validation entries when the user updates matching replacement controls.
   *
   * @param fields - Field names to clear.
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
}
