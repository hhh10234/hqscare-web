import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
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
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { PlantDetailResponse as PlantDetailDto } from '@api/models/plant-detail-response';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { PlantLocationResponse as PlantLocationDto } from '@api/models/plant-location-response';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import {
  compareCalendarDates,
  formatLocalDate,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SelectModule, SelectPassThrough } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import {
  PLANT_CHANGE_STATUS_OPTIONS,
  PLANT_DATE_BOUNDS,
  PLANT_LIMITS,
  PLANT_SKELETON_ROWS,
} from '../constants/plant.constants';
import {
  PlantDetailViewState,
  PlantFailure,
  PlantOpenTasksConfirmation,
} from '../models/plant.model';
import { VarietyLookupOption } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { PlantOpenTasksDialog } from '../components/plant-open-tasks-dialog';
import { OrchardMapDeepLinkService } from '@app/features/orchard-management/orchard-map/services/orchard-map-deep-link.service';
import { PlantService } from '../services/plant.service';
import {
  resolveCareTaskStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveTargetScopeLabelKey,
} from '@core/care-tasks/utils/care-task.util';
import {
  formatPlantZoneRowLabel,
  isCalendarDateNotInFutureVietnam,
  isPlantTerminalLocked,
  mergePlantVarietyOptions,
  resolveFindingStatusLabelKey,
  resolveInspectionOutcomeLabelKey,
  resolvePlantLifecycleDisplay,
  todayVietnamMaxDate,
  toChangePlantStatusRequest,
  toUpdatePlantInformationRequest,
} from '../utils/plant.util';
import {
  formatCalendarDateDisplay,
  requiredTrimmedValidator,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';

interface SelectLabeledOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Validates that a picked calendar `Date` is not after today in Vietnam (`UTC+7`).
 *
 * @param control - Form control holding `Date | null`.
 * @returns {ValidationErrors | null} `{ futureDate: true }` if date is after today in Vietnam.
 */
function plantDateNotInFutureValidator(control: AbstractControl): ValidationErrors | null {
  const val: unknown = control.value;
  if (!(val instanceof Date)) {
    return null;
  }
  return isCalendarDateNotInFutureVietnam(val) ? null : { futureDate: true };
}

/**
 * Orchard plant detail, edit metadata (`UC-038`), and status transition (`UC-039`) page (`/orchard-management/plants/:id`).
 */
@Component({
  selector: 'app-plant-detail',
  imports: [
    Tooltip,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    ModalFocus,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TagModule,
    TextareaModule,
    AppFormLabelComponent,
    PlantOpenTasksDialog,
  ],
  templateUrl: './plant-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class PlantDetail implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly deepLinkService = inject(OrchardMapDeepLinkService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);

  /** Feature service coordinating orchard context, variety lookup, reads, and plant mutations. */
  readonly service = inject(PlantService);
  /** Validation limits & DatePicker bounds aligned with backend contracts. */
  readonly limits = PLANT_LIMITS;
  readonly dateBounds = PLANT_DATE_BOUNDS;
  readonly skeletonRows = PLANT_SKELETON_ROWS;
  readonly editVarietySelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'plant-edit-variety-filter', name: 'plantEditVarietyFilter' } },
  };

  /** Canonical base navigation paths. */
  readonly plantsRoute = ROUTE_LINKS.orchardPlants.router;
  readonly careTasksRoute = ROUTE_LINKS.orchardCareTasks.router;

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private detailLoadToken = 0;
  private destroyed = false;
  private discardResolve: ((allow: boolean) => void) | null = null;

  /** Route `:id` param and loaded plant detail signals. */
  readonly plantId = signal<string | null>(null);
  readonly detail = signal<PlantDetailDto | null>(null);
  readonly detailLoading = signal(false);
  readonly detailNotFound = signal(false);
  readonly detailError = signal<PlantFailure | null>(null);

  /** UI sub-panels and confirmation modal visibility flags. */
  readonly editMode = signal(false);
  readonly statusDialogVisible = signal(false);
  readonly openTasksDialogVisible = signal(false);
  readonly openTasksConfirmation = signal<PlantOpenTasksConfirmation | null>(null);
  readonly discardVisible = signal(false);
  readonly activeTab = signal('statusHistory');

  /** Page banners and optimistic concurrency prompt states. */
  readonly actionSuccessKey = signal<string | null>(null);
  readonly actionErrorKey = signal<string | null>(null);
  readonly actionTraceId = signal<string | null>(null);
  readonly conflictSource = signal<'edit' | 'status' | null>(null);

  /** Edit Information (`UC-038`) form error state. */
  readonly editSubmitted = signal(false);
  readonly editErrorKey = signal<string | null>(null);
  readonly editTraceId = signal<string | null>(null);
  readonly editServerFieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly editUnmappedErrors = signal<readonly string[]>([]);

  /** Change Status (`UC-039`) form error state. */
  private statusAttempt = 0;
  readonly statusSubmitted = signal(false);
  readonly statusServerFieldErrors = signal<Readonly<Record<string, string>>>({});

  /** Cross-validator checking `effectiveDate >= detail.plantingDate`. */
  private readonly effectiveDateBoundsValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const val: unknown = control.value;
    if (!(val instanceof Date)) {
      return null;
    }
    const plantingDateStr = this.detail()?.plantingDate;
    const effStr = formatLocalDate(val);
    if (!plantingDateStr || !effStr) {
      return null;
    }
    return compareCalendarDates(effStr, plantingDateStr) >= 0 ? null : { beforePlantingDate: true };
  };

  /** Edit Information reactive form (`UC-038`). */
  readonly editForm = new FormGroup({
    varietyId: new FormControl<string | null>(null, [Validators.required]),
    plantingDate: new FormControl<Date | null>(null, [
      Validators.required,
      plantDateNotInFutureValidator,
    ]),
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(PLANT_LIMITS.notesMaxLength)],
    }),
  });

  /** Change Status reactive form (`UC-039`, `newStatus` strictly `'Dead' | 'Removed'`). */
  readonly statusForm = new FormGroup({
    newStatus: new FormControl<Extract<PlantLifecycleStatus, 'Dead' | 'Removed'>>('Dead', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    effectiveDate: new FormControl<Date | null>(null, [
      Validators.required,
      plantDateNotInFutureValidator,
      this.effectiveDateBoundsValidator,
    ]),
    reason: new FormControl<string>('', {
      nonNullable: true,
      validators: [requiredTrimmedValidator, Validators.maxLength(PLANT_LIMITS.reasonMaxLength)],
    }),
  });

  /** Composite detail page state resolving parameter, orchard context, and load states. */
  readonly viewState = computed<PlantDetailViewState>(() => {
    const id = this.plantId();
    if (!id || !isValidUuid(id)) {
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
    if (this.detailLoading() && this.detail() === null) {
      return 'loading';
    }
    if (this.detailNotFound()) {
      return 'notFound';
    }
    if (this.detailError() !== null && this.detail() === null) {
      return 'error';
    }
    return this.detail() ? 'ready' : 'loading';
  });

  /** True when loaded plant is terminal (`isEnded || lifecycleStatus !== 'Active'`) locking all mutations. */
  readonly isTerminalLocked = computed<boolean>(() => isPlantTerminalLocked(this.detail()));

  /** Shallow mutable variety options merging active catalog with retired current variety if absent. */
  readonly editVarietyOptions = computed<VarietyLookupOption[]>(() =>
    mergePlantVarietyOptions(this.service.varieties().options, this.detail()),
  );

  /** Localized strict `'Dead' | 'Removed'` options for Change Status modal (`UC-039`). */
  readonly changeStatusOptions = computed<
    SelectLabeledOption<Extract<PlantLifecycleStatus, 'Dead' | 'Removed'>>[]
  >(() => {
    this.langTick();
    return PLANT_CHANGE_STATUS_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Maximum allowed calendar date (`today` in Vietnam `UTC+7`). */
  readonly maxTodayDate = computed<Date>(() => todayVietnamMaxDate());

  /** Minimum allowed effective date for status transition (`detail.plantingDate`). */
  readonly minStatusEffectiveDate = computed<Date>(() => {
    const raw = this.detail()?.plantingDate;
    return (raw ? parseLocalDate(raw) : null) ?? PLANT_DATE_BOUNDS.min;
  });

  /** Preserves the order of status entries, which have no server-side ID. */
  protected readonly statusHistoryRows = computed(() =>
    (this.detail()?.statusHistory ?? []).map((entry, historyIndex) => ({ ...entry, historyIndex })),
  );

  /** Combined historical tasks (routine care + corrective) for linked history rendering. */
  readonly allLinkedTasks = computed(() => {
    const linked = this.detail()?.linkedHistory;
    if (!linked) {
      return [];
    }
    return [...linked.careTasks, ...linked.correctiveTasks];
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.discardResolve?.(false);
      this.discardResolve = null;
    });

    this.editForm.controls.varietyId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerErrors(this.editServerFieldErrors, ['varietyId']);
    });
    this.editForm.controls.plantingDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerErrors(this.editServerFieldErrors, ['plantingDate']);
    });
    this.editForm.controls.notes.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerErrors(this.editServerFieldErrors, ['notes']);
    });

    this.statusForm.controls.newStatus.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerErrors(this.statusServerFieldErrors, ['newStatus']);
    });
    this.statusForm.controls.effectiveDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerErrors(this.statusServerFieldErrors, ['effectiveDate']);
    });
    this.statusForm.controls.reason.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.clearServerErrors(this.statusServerFieldErrors, ['reason']);
    });

    effect(() => {
      const id = this.plantId();
      const state = this.service.orchardState();
      if (state === 'ready' && id && isValidUuid(id) && !this.destroyed) {
        untracked(() => {
          void this.service.ensureVarieties();
          void this.loadDetail(id, true);
        });
      }
    });
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const nextId = params.get('id')?.trim() ?? null;
      const prevId = this.plantId();
      this.plantId.set(nextId);

      if (prevId !== null && prevId !== nextId) {
        this.resetAllState();
      }
    });

    void this.service.ensureOrchardReady();
  }

  /**
   * Checks whether this component instance remains mounted for async safety.
   *
   * @returns {boolean} True while component is alive.
   */
  private owns = (): boolean => !this.destroyed;

  /**
   * Returns true if edit/status drafts or in-flight mutations exist before leaving this route.
   *
   * @returns {boolean} Guard check for `dirtyNavigationGuard`.
   */
  hasUnsavedChanges(): boolean {
    if (!this.owns()) {
      return false;
    }
    if (this.service.saving()) {
      return true;
    }
    if (this.editMode() && this.editForm.dirty) {
      return true;
    }
    if ((this.statusDialogVisible() || this.openTasksDialogVisible()) && this.statusForm.dirty) {
      return true;
    }
    return false;
  }

  /**
   * Prompts the owner before discarding unsaved metadata edits or status-change drafts.
   *
   * @returns {Promise<boolean>} Resolves true to discard and navigate away, false to remain.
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
   * Resolves the discard-changes confirmation modal.
   *
   * @param accept - True to leave page and discard changes; false to stay.
   * @returns {void}
   */
  resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Handles modal visibility updates when dismissing the discard prompt.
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
   * Prevents accidental browser tab navigation when uncommitted edits or saves are active.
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
   * Retries resolving orchard context and reloading plant details after a load failure.
   *
   * @returns {Promise<void>} Completes once context/detail reload settles.
   */
  async onRetryLoad(): Promise<void> {
    this.clearActionBanners();
    const id = this.plantId();
    const orchardId = await this.service.ensureOrchardReady(true);
    if (orchardId && id && isValidUuid(id)) {
      await this.loadDetail(id, false);
    }
  }

  /**
   * Retries reloading active varieties lookup inside the edit form.
   *
   * @returns {Promise<void>} Completes once reload finishes.
   */
  async onRetryVarieties(): Promise<void> {
    await this.service.reloadVarieties();
  }

  /**
   * Opens inline Edit Information panel (`UC-038`) populated from the latest loaded `PlantDetailDto`.
   * Ignored when the plant has reached a terminal status.
   *
   * @returns {void}
   */
  openEditPanel(): void {
    const current = this.detail();
    if (!current || this.isTerminalLocked()) {
      return;
    }

    this.clearActionBanners();
    this.editSubmitted.set(false);
    this.editErrorKey.set(null);
    this.editTraceId.set(null);
    this.editServerFieldErrors.set({});
    this.editUnmappedErrors.set([]);

    this.editForm.reset({
      varietyId: current.varietyId,
      plantingDate: parseLocalDate(current.plantingDate),
      notes: current.notes ?? '',
    });
    this.editForm.markAsPristine();
    this.editMode.set(true);
  }

  /**
   * Cancels inline Edit Information without committing draft values.
   *
   * @returns {void}
   */
  cancelEdit(): void {
    if (this.service.saving()) {
      return;
    }
    this.editMode.set(false);
    this.editForm.markAsPristine();
    this.editErrorKey.set(null);
    this.editTraceId.set(null);
    this.editServerFieldErrors.set({});
    this.editUnmappedErrors.set([]);
  }

  /**
   * Submits `PUT /api/plants/{id}` (`UC-038`) with optimistic concurrency `rowVersion`.
   *
   * @returns {Promise<void>} Completes once update and background detail sync finish.
   */
  async submitEdit(): Promise<void> {
    const current = this.detail();
    if (!current || this.isTerminalLocked() || this.service.saving()) {
      return;
    }

    this.editSubmitted.set(true);
    this.editErrorKey.set(null);
    this.editTraceId.set(null);
    this.editServerFieldErrors.set({});
    this.editUnmappedErrors.set([]);
    this.conflictSource.set(null);
    this.editForm.markAllAsTouched();

    if (this.editForm.invalid) {
      return;
    }

    const raw = this.editForm.getRawValue();
    if (!raw.varietyId || !raw.plantingDate) {
      return;
    }

    const body = toUpdatePlantInformationRequest({
      varietyId: raw.varietyId,
      plantingDate: raw.plantingDate,
      notes: raw.notes,
      rowVersion: current.rowVersion,
    });

    const res = await this.service.updateInformation(current.id, body, this.owns);
    if (!this.owns()) {
      return;
    }

    if (!res.ok) {
      const err = res.error;
      if (err.kind === 'discarded' || err.kind === 'orchardNotFound') {
        return;
      }
      if (err.kind === 'conflict') {
        this.conflictSource.set('edit');
        this.actionErrorKey.set(err.messageKey);
        this.actionTraceId.set(err.traceId ?? null);
        return;
      }
      if (err.kind === 'cannotChangeTerminalPlant') {
        this.editMode.set(false);
        this.editForm.markAsPristine();
        this.actionErrorKey.set(err.messageKey);
        this.actionTraceId.set(err.traceId ?? null);
        await this.reloadQuietly(current.id);
        return;
      }

      this.editServerFieldErrors.set(err.fieldErrors);
      this.editUnmappedErrors.set(err.unmappedErrors);
      this.editErrorKey.set(err.messageKey);
      this.editTraceId.set(err.traceId ?? null);
      return;
    }

    this.editForm.markAsPristine();
    this.editMode.set(false);
    this.detail.update((d) =>
      d
        ? {
            ...d,
            varietyId: res.value.varietyId ?? d.varietyId,
            plantingDate: res.value.plantingDate ?? d.plantingDate,
            notes: res.value.notes !== undefined ? res.value.notes : d.notes,
            rowVersion: res.value.rowVersion ?? d.rowVersion,
          }
        : d,
    );
    this.actionErrorKey.set(null);
    this.actionTraceId.set(null);
    this.actionSuccessKey.set('Plant information updated.');
    await this.reloadQuietly(current.id);
  }

  /**
   * Opens the Change Status modal dialog (`UC-039`, strictly restricted to `'Dead' | 'Removed'`).
   *
   * @returns {void}
   */
  openStatusDialog(): void {
    const current = this.detail();
    if (!current || this.isTerminalLocked()) {
      return;
    }

    this.clearActionBanners();
    this.statusSubmitted.set(false);
    this.statusServerFieldErrors.set({});
    this.openTasksConfirmation.set(null);
    this.openTasksDialogVisible.set(false);

    this.statusForm.reset({
      newStatus: 'Dead',
      effectiveDate: todayVietnamMaxDate(),
      reason: '',
    });
    this.statusForm.controls.effectiveDate.updateValueAndValidity({ emitEvent: false });
    this.statusForm.markAsPristine();
    this.statusAttempt++;
    this.statusDialogVisible.set(true);
  }

  /**
   * Synchronizes Change Status dialog close gestures when not actively saving.
   *
   * @param visible - Next dialog visibility flag.
   * @returns {void}
   */
  onStatusDialogVisibleChange(visible: boolean): void {
    if (!visible && this.service.saving()) {
      return;
    }
    if (!visible) {
      this.statusDialogVisible.set(false);
      if (!this.openTasksDialogVisible()) {
        this.statusForm.markAsPristine();
        this.statusServerFieldErrors.set({});
      }
    } else {
      this.statusDialogVisible.set(true);
    }
  }

  /**
   * Submits `POST /api/plants/{id}/status-changes` (`UC-039`).
   * Opens `PlantOpenTasksDialog` cleanly on `409 Plant.OpenTasksNotConfirmed` while keeping form draft intact.
   *
   * @param confirmedOpenTasksVersion - Optional open-tasks concurrency token confirmed by owner.
   * @returns {Promise<void>} Completes once mutation and detail refresh settle.
   */
  async submitStatusChange(confirmedOpenTasksVersion: string | null = null): Promise<void> {
    const current = this.detail();
    if (!current || this.isTerminalLocked() || this.service.saving()) {
      return;
    }

    this.statusSubmitted.set(true);
    this.statusServerFieldErrors.set({});
    this.conflictSource.set(null);
    this.statusForm.markAllAsTouched();

    if (this.statusForm.invalid) {
      return;
    }

    const raw = this.statusForm.getRawValue();
    if (!raw.effectiveDate) {
      return;
    }

    const body = toChangePlantStatusRequest({
      newStatus: raw.newStatus,
      effectiveDate: raw.effectiveDate,
      reason: raw.reason,
      rowVersion: current.rowVersion,
      confirmedOpenTasksVersion,
    });

    const orchardId = this.service.orchardId();
    const attempt = ++this.statusAttempt;
    /** @returns Whether this modal action still belongs to the active view. */
    const ownsStatus = () =>
      this.owns() &&
      this.detail()?.id === current.id &&
      this.service.orchardId() === orchardId &&
      attempt === this.statusAttempt;
    const res = await this.service.changeStatus(current.id, body, ownsStatus);
    if (!ownsStatus()) {
      return;
    }

    if (!res.ok) {
      const err = res.error;
      if (err.kind === 'discarded' || err.kind === 'orchardNotFound') {
        return;
      }

      if (err.kind === 'openTasksNotConfirmed' && err.openTasksConfirmation) {
        this.statusDialogVisible.set(false);
        this.openTasksConfirmation.set(err.openTasksConfirmation);
        this.openTasksDialogVisible.set(true);
        return;
      }

      this.openTasksDialogVisible.set(false);
      this.openTasksConfirmation.set(null);

      if (err.kind === 'conflict') {
        this.statusDialogVisible.set(false);
        this.conflictSource.set('status');
        this.actionErrorKey.set(err.messageKey);
        this.actionTraceId.set(err.traceId ?? null);
        return;
      }

      if (err.kind === 'cannotChangeTerminalPlant') {
        this.statusDialogVisible.set(false);
        this.statusForm.markAsPristine();
        if (!res.globallyHandled) {
          this.modalToast.show({ key: err.messageKey, traceId: err.traceId, owns: ownsStatus });
        }
        await this.reloadQuietly(current.id);
        return;
      }

      this.statusDialogVisible.set(true);
      this.statusServerFieldErrors.set(err.fieldErrors);
      if (!res.globallyHandled && Object.keys(err.fieldErrors).length === 0) {
        this.modalToast.show({
          key: err.messageKey,
          traceId: err.traceId,
          owns: () => ownsStatus() && this.statusDialogVisible(),
        });
      }
      return;
    }

    this.statusForm.markAsPristine();
    this.statusDialogVisible.set(false);
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);
    this.actionErrorKey.set(null);
    this.actionTraceId.set(null);
    this.modalToast.show({ key: 'Plant status updated.', severity: 'success', owns: ownsStatus });
    await this.reloadQuietly(current.id);
  }

  /**
   * Stages an ephemeral history intent for this plant's physical position and navigates
   * into `/orchard-management/orchard-map?mode=positions` without encoding entity IDs into URL parameters.
   *
   * @param {string} positionId - Plant position UUID.
   * @param {string | null} [zoneId] - Parent zone UUID.
   * @param {string | null} [rowId] - Parent planting row UUID.
   * @returns {Promise<void>} Completes once navigation settles.
   */
  async openPositionOnMap(
    positionId: string,
    zoneId?: string | null,
    rowId?: string | null,
  ): Promise<void> {
    this.deepLinkService.setIntent({
      subView: 'history',
      zoneId: zoneId ?? null,
      rowId: rowId ?? null,
      positionId,
    });
    await this.router.navigate([ROUTE_LINKS.orchardMap.router], {
      queryParams: { mode: 'positions' },
    });
  }

  /**
   * Handles owner confirmation from `PlantOpenTasksDialog` and resubmits `changeStatus` with token.
   *
   * @param version - Server `openTasksVersion` string.
   * @returns {Promise<void>} Completes once confirmed status change finishes.
   */
  async onOpenTasksConfirmed(version: string): Promise<void> {
    await this.submitStatusChange(version);
  }

  /**
   * Cancels the open-tasks confirmation dialog and restores the Change Status dialog with draft values intact.
   *
   * @returns {void}
   */
  onOpenTasksCancelled(): void {
    if (this.service.saving()) {
      return;
    }
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);
    this.statusDialogVisible.set(true);
  }

  /**
   * Discards conflicting draft values and reloads latest `PlantDetailDto` after a `409 ConcurrencyConflict`.
   *
   * @returns {Promise<void>} Completes once latest data loads.
   */
  async reloadLatestAfterConflict(): Promise<void> {
    const id = this.plantId();
    if (!id || !isValidUuid(id)) {
      return;
    }
    this.conflictSource.set(null);
    this.actionErrorKey.set(null);
    this.actionTraceId.set(null);
    this.editMode.set(false);
    this.statusDialogVisible.set(false);
    this.openTasksDialogVisible.set(false);
    this.editForm.markAsPristine();
    this.statusForm.markAsPristine();
    await this.loadDetail(id, false);
  }

  /**
   * Dismisses the concurrency conflict banner so the user can keep editing or review their draft.
   *
   * @returns {void}
   */
  dismissConflictBanner(): void {
    const source = this.conflictSource();
    this.conflictSource.set(null);
    this.actionErrorKey.set(null);
    this.actionTraceId.set(null);
    if (source === 'status') {
      this.statusDialogVisible.set(true);
    }
  }

  /**
   * Resolves localized client or server validation error translation key for Edit Information fields.
   *
   * @param field - Edit form field name.
   * @returns {string | null} Localized translation key or null.
   */
  getEditFieldError(field: 'varietyId' | 'plantingDate' | 'notes'): string | null {
    const ctrl = this.editForm.controls[field];
    if ((ctrl.touched || this.editSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return field === 'varietyId'
          ? 'Please select a variety.'
          : 'Please select a planting date.';
      }
      if (ctrl.errors['futureDate']) {
        return 'Planting date cannot be in the future.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Notes cannot exceed 500 characters.';
      }
    }
    return this.editServerFieldErrors()[field] ?? null;
  }

  /**
   * Resolves localized client or server validation error translation key for Change Status modal fields.
   *
   * @param field - Status change form field name.
   * @returns {string | null} Localized translation key or null.
   */
  getStatusFieldError(field: 'newStatus' | 'effectiveDate' | 'reason'): string | null {
    const ctrl = this.statusForm.controls[field];
    if ((ctrl.touched || this.statusSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required'] || ctrl.errors['requiredTrimmed']) {
        if (field === 'newStatus') {
          return 'Please select a new status.';
        }
        return field === 'effectiveDate'
          ? 'Please select a status effective date.'
          : 'Please enter a status reason.';
      }
      if (ctrl.errors['futureDate']) {
        return 'Status effective date cannot be in the future.';
      }
      if (ctrl.errors['beforePlantingDate']) {
        return 'Status effective date cannot be earlier than the planting date.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Status reason cannot exceed 500 characters.';
      }
    }
    return this.statusServerFieldErrors()[field] ?? null;
  }

  /**
   * Resolves localized lifecycle display label and tag severity.
   *
   * @param status - Plant lifecycle status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Display tuple.
   */
  lifecycleDisplay(status: PlantLifecycleStatus | string): {
    labelKey: string;
    severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';
  } {
    return resolvePlantLifecycleDisplay(status);
  }

  /**
   * Resolves localized care task type tag metadata for linked history tables.
   *
   * @param taskType - Raw care task type string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Display tuple.
   */
  taskTypeDisplay(taskType: string): {
    labelKey: string;
    severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';
  } {
    return resolveCareTaskTypeDisplay(taskType);
  }

  /**
   * Resolves localized care task status tag metadata for linked history tables.
   *
   * @param status - Raw care task status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Display tuple.
   */
  taskStatusDisplay(status: string): {
    labelKey: string;
    severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';
  } {
    return resolveCareTaskStatusDisplay(status);
  }

  /**
   * Resolves localized care task target scope label key for linked history tables.
   *
   * @param scope - Target scope enum string.
   * @returns {string} Localized translation key.
   */
  taskTargetScopeLabelKey(scope: string): string {
    return resolveTargetScopeLabelKey(scope);
  }

  /**
   * Resolves localized translation key for linked finding statuses.
   *
   * @param status - Finding status string.
   * @returns {string} Localized translation key.
   */
  findingStatusLabelKey(status: string): string {
    return resolveFindingStatusLabelKey(status);
  }

  /**
   * Resolves localized translation key for linked inspection outcomes.
   *
   * @param outcome - Inspection outcome string.
   * @returns {string} Localized translation key.
   */
  inspectionOutcomeLabelKey(outcome: string): string {
    return resolveInspectionOutcomeLabelKey(outcome);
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
   * Formats a plant location summary with fallback to zone/row display names when codes are empty.
   *
   * @param loc - Plant location metadata from `PlantDetailDto`.
   * @returns {string} Combined location summary (`'ZA / R1 · #3'` or `'Trồng cam / Cam lọa 1 · #3'`).
   */
  formatLocationSummary(loc: PlantLocationDto): string {
    const zr = formatPlantZoneRowLabel(loc);
    return zr ? `${zr} · #${loc.positionCode}` : `#${loc.positionCode}`;
  }

  /**
   * Updates active detail history tab cleanly when PrimeNG Tabs emits a value change.
   *
   * @param value - Tab panel key emitted by `<p-tabs>`.
   * @returns {void}
   */
  onTabChange(value: string | number | undefined): void {
    if (typeof value === 'string' && value.length > 0) {
      this.activeTab.set(value);
    }
  }

  /**
   * Fetches full plant detail payload via `PlantService.getById` with token race protection.
   *
   * @param id - Valid plant UUID.
   * @param preserveExisting - Retains rendered detail snapshot while refreshing.
   * @returns {Promise<void>} Completes once load settles.
   */
  private async loadDetail(id: string, preserveExisting: boolean): Promise<void> {
    const token = ++this.detailLoadToken;
    if (!preserveExisting || this.detail() === null) {
      this.detailLoading.set(true);
    }
    this.detailError.set(null);
    this.detailNotFound.set(false);

    const res = await this.service.getById(id, this.owns);
    if (token !== this.detailLoadToken || !this.owns() || this.plantId() !== id) {
      return;
    }

    this.detailLoading.set(false);
    if (res.ok) {
      this.detail.set(res.value);
      this.detailError.set(null);
      this.detailNotFound.set(false);
      return;
    }

    if (res.error.kind === 'discarded' || res.error.kind === 'orchardNotFound') {
      return;
    }
    if (res.error.kind === 'notFound') {
      this.detail.set(null);
      this.detailNotFound.set(true);
      return;
    }
    this.detailError.set(res.error);
  }

  /**
   * Quietly reloads `PlantDetailDto` after mutations to sync history logs, `rowVersion`, and `isEnded`.
   *
   * @param id - Valid plant UUID.
   * @returns {Promise<void>} Completes once background sync finishes.
   */
  private async reloadQuietly(id: string): Promise<void> {
    const token = ++this.detailLoadToken;
    const res = await this.service.getById(id, this.owns);
    if (token !== this.detailLoadToken || !this.owns() || this.plantId() !== id) {
      return;
    }
    if (res.ok) {
      this.detail.set(res.value);
      return;
    }
    if (res.error.kind === 'notFound') {
      this.detail.set(null);
      this.detailNotFound.set(true);
    }
  }

  /**
   * Clears all page-level detail/dialog/banner state when navigating between sibling `:id` plant pages.
   *
   * @returns {void}
   */
  private resetAllState(): void {
    this.detailLoadToken++;
    this.detail.set(null);
    this.detailLoading.set(false);
    this.detailNotFound.set(false);
    this.detailError.set(null);
    this.editMode.set(false);
    this.statusDialogVisible.set(false);
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);
    this.editForm.markAsPristine();
    this.statusForm.markAsPristine();
    this.clearActionBanners();
  }

  /**
   * Clears success, error, and concurrency conflict banners.
   *
   * @returns {void}
   */
  private clearActionBanners(): void {
    this.actionSuccessKey.set(null);
    this.actionErrorKey.set(null);
    this.actionTraceId.set(null);
    this.conflictSource.set(null);
  }

  /**
   * Removes server validation entries for controls modified by the user.
   *
   * @param target - Signal holding server field error dictionary.
   * @param fields - Modified field names to delete.
   * @returns {void}
   */
  private clearServerErrors(
    target: ReturnType<typeof signal<Readonly<Record<string, string>>>>,
    fields: readonly string[],
  ): void {
    const current = target();
    let changed = false;
    const next: Record<string, string> = { ...current };
    for (const field of fields) {
      if (Object.prototype.hasOwnProperty.call(next, field)) {
        delete next[field];
        changed = true;
      }
    }
    if (changed) {
      target.set(next);
    }
  }
}
