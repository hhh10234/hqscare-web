import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DOCUMENT } from '@angular/common';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { CarePlanAdjustmentResponse as CarePlanAdjustmentDto } from '@api/models/care-plan-adjustment-response';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { SeasonalCarePlanDetailResponse as SeasonalCarePlanDetailDto } from '@api/models/seasonal-care-plan-detail-response';
import { SeasonalCarePlanExpectedCareItemResponse as SeasonalCarePlanExpectedCareItemDto } from '@api/models/seasonal-care-plan-expected-care-item-response';
import { AuthService } from '@core/auth/auth.service';
import { ProfileService } from '@core/profile/profile.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { parseLocalDate } from '@shared/utils/calendar-date.util';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { merge, startWith, switchMap } from 'rxjs';
import {
  CROP_SEASON_DATE_BOUNDS,
  CROP_SEASON_LIMITS,
} from '@core/crop-seasons/constants/crop-season.constants';
import {
  CarePlanAdjustmentMode,
  CarePlanAdjustmentTarget,
  CropSeasonFailure,
  SeasonalCarePlanViewState,
} from '@core/crop-seasons/models/crop-season.model';
import { CropSeasonService } from '../services/crop-season.service';
import {
  resolveAssignedCareOwnerName,
  resolveCareActionLabelKey,
} from '@core/care-tasks/utils/care-task.util';
import {
  formatCropSeasonCalendarDate,
  isCarePlanActionRecurring,
  isDateWithinSeasonBounds,
  isPositiveInteger,
  resolveAdjustmentStatusDisplay,
  toAdjustCarePlanRequest,
} from '@core/crop-seasons/utils/crop-season.util';

const ADJUST_MODE_TRANSLATION_KEYS = [
  'Change cycle interval',
  'Reschedule expected date',
  'Instructions only',
] as const;

const EMPTY_TRANSLATION_MAP: Readonly<Record<string, string>> = {};

/**
 * Validates that a string control contains non-whitespace characters.
 *
 * @returns {ValidatorFn} Angular validator emitting `{ required: true }` when blank.
 */
function trimmedRequiredValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return { required: true };
    }
    return null;
  };
}

/**
 * Validates that a numeric control contains a positive integer (`>= 1`).
 *
 * @returns {ValidatorFn} Angular validator emitting `{ positiveInteger: true }` when invalid.
 */
function positiveIntegerValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const val: unknown = control.value;
    if (val === null || val === undefined || val === '') {
      return { required: true };
    }
    return isPositiveInteger(val) ? null : { positiveInteger: true };
  };
}

/**
 * Displays the active seasonal care plan overview, expected care actions,
 * cursor-paginated adjustment history, and the 3-mode adjustment dialog (`UC-049`).
 */
@Component({
  selector: 'app-crop-season-care-plan',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    DatePicker,
    Dialog,
    ModalFocus,
    InputNumber,
    Message,
    SelectButton,
    Skeleton,
    Tag,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './crop-season-care-plan.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonCarePlan {
  private readonly modalToast = inject(ModalActionToastService);
  private adjustmentAttempt = 0;
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly adjustOneTimeDate = viewChild<DatePicker>('adjustOneTimeDate');
  protected readonly careTasksRoute = ROUTE_LINKS.orchardCareTasks.router;
  protected readonly service = inject(CropSeasonService);
  private readonly authService = inject(AuthService);
  private readonly signedInProfile = inject(ProfileService).profile;
  protected readonly ownerProfile = computed(() => {
    if (!this.service.technical()) return this.signedInProfile();
    const recipient = this.service.recipient();
    return recipient?.ownerId && recipient.ownerName
      ? { id: recipient.ownerId, fullName: recipient.ownerName }
      : null;
  });
  protected readonly assignedOwnerName = resolveAssignedCareOwnerName;
  protected readonly actionLabelKey = resolveCareActionLabelKey;
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly season = input.required<CropSeasonDetailDto>();
  readonly refreshTrigger = input<number>(0);

  readonly carePlanUpdated = output<void>();

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private loadGeneration = 0;
  private lastLoadedKey: string | null = null;

  protected readonly skeletonRows: readonly number[] = [0, 1, 2];
  protected readonly versionMismatchKey =
    'This season currently uses protocol version v{{appliedVersion}}, while the latest active cooperative version is v{{latestVersion}}.';
  protected readonly limits = CROP_SEASON_LIMITS;

  protected readonly carePlanState = signal<SeasonalCarePlanViewState>('loading');
  protected readonly carePlan = signal<SeasonalCarePlanDetailDto | null>(null);
  protected readonly carePlanError = signal<CropSeasonFailure | null>(null);

  protected readonly adjustments = signal<readonly CarePlanAdjustmentDto[]>([]);
  protected readonly adjustmentsNextCursor = signal<string | null>(null);
  protected readonly adjustmentsHasMore = signal(false);
  protected readonly adjustmentsLoading = signal(false);
  protected readonly adjustmentsLoadingMore = signal(false);
  protected readonly adjustmentsError = signal<CropSeasonFailure | null>(null);

  protected readonly adjustDialogVisible = signal(false);
  protected readonly adjustTarget = signal<CarePlanAdjustmentTarget | null>(null);
  protected readonly adjustSubmitting = signal(false);
  protected readonly adjustSubmitted = signal(false);
  protected readonly adjustFailure = signal<CropSeasonFailure | null>(null);
  protected readonly adjustmentRecovery = computed(() => {
    const failure = this.adjustFailure();
    return failure?.kind === 'conflict' ||
      failure?.uncertain ||
      failure?.errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiShorteningForbidden ||
      failure?.errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiEvidenceInsufficient
      ? failure
      : null;
  });
  protected readonly conflictDismissed = signal(false);
  protected readonly clearedServerFields = signal<ReadonlySet<string>>(new Set());
  protected readonly autoFilledRule = signal(false);
  private ruleAutoFilled = true;

  private readonly modeTranslations = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...ADJUST_MODE_TRANSLATION_KEYS])),
    ),
    { initialValue: EMPTY_TRANSLATION_MAP },
  );

  /**
   * Computes selectable adjustment modes for the active care action (`Recurring` vs `OneTime`).
   */
  protected readonly adjustModeOptions = computed<
    { value: CarePlanAdjustmentMode; label: string }[]
  >(() => {
    const target = this.adjustTarget();
    const translations = this.modeTranslations();
    const instructionsLabel = translations['Instructions only'] || 'Instructions only';
    if (target?.isRecurring) {
      return [
        {
          value: 'recurringInterval',
          label: translations['Change cycle interval'] || 'Change cycle interval',
        },
        { value: 'instructionsOnly', label: instructionsLabel },
      ];
    }
    return [
      {
        value: 'oneTimeDate',
        label: translations['Reschedule expected date'] || 'Reschedule expected date',
      },
      { value: 'instructionsOnly', label: instructionsLabel },
    ];
  });

  /** Minimum selectable calendar date matching `[season.startDate, season.endDate]`. */
  protected readonly seasonMinDate = computed<Date>(
    () => parseLocalDate(this.season().startDate) ?? CROP_SEASON_DATE_BOUNDS.min,
  );

  /** Maximum selectable calendar date matching `[season.startDate, season.endDate]`. */
  protected readonly seasonMaxDate = computed<Date>(
    () => parseLocalDate(this.season().endDate) ?? CROP_SEASON_DATE_BOUNDS.max,
  );

  /** True when season is Active and care plan has an active stage allowing adjustments. */
  protected readonly canAdjustCarePlan = computed<boolean>(
    () =>
      this.authService.currentRole() === 'CooperativeRepresentative' &&
      this.season().status === 'Active' &&
      this.carePlanState() === 'loaded' &&
      this.carePlan()?.activeStage !== null &&
      this.carePlan()?.activeStage !== undefined,
  );

  /** Lookup map resolving display action names for adjustment history rows. */
  protected readonly careActionNameMap = computed<ReadonlyMap<string, string>>(() => {
    const map = new Map<string, string>();
    for (const stage of this.season().stages ?? []) {
      for (const expected of stage.expectedCares ?? []) {
        if (expected.careActionId && expected.careType) {
          map.set(expected.careActionId, expected.careType);
        }
      }
    }
    for (const item of this.carePlan()?.expectedCares ?? []) {
      if (item.careActionId && item.actionName) {
        map.set(item.careActionId, item.actionName);
      }
    }
    return map;
  });

  protected readonly selectedMode = signal<CarePlanAdjustmentMode>('instructionsOnly');

  /** Reactive form supporting 3-mode seasonal care plan adjustments (`UC-049`). */
  protected readonly adjustForm = this.fb.group({
    mode: this.fb.control<CarePlanAdjustmentMode>('instructionsOnly'),
    newCycleIntervalDays: this.fb.control<number | null>(null),
    effectiveDate: this.fb.control<Date | null>(null),
    newOneTimeDate: this.fb.control<Date | null>(null),
    adjustedRule: this.fb.control<string>('', [
      trimmedRequiredValidator(),
      Validators.maxLength(CROP_SEASON_LIMITS.adjustedRuleMaxLength),
    ]),
    reason: this.fb.control<string>('', [
      trimmedRequiredValidator(),
      Validators.maxLength(CROP_SEASON_LIMITS.adjustmentReasonMaxLength),
    ]),
  });

  /**
   * Computes non-field form-level error lines displayed in the adjustment dialog banner.
   */
  protected readonly adjustBannerErrors = computed<readonly string[]>(() => {
    const err = this.adjustFailure();
    if (!err) {
      return [];
    }
    const messages = new Set<string>([err.messageKey]);
    for (const extra of err.unmappedErrors) {
      messages.add(extra);
    }
    for (const [field, message] of Object.entries(err.fieldErrors)) {
      if (this.clearedServerFields().has(field)) continue;
      if (
        (field === 'newCycleIntervalDays' && this.selectedMode() !== 'recurringInterval') ||
        (field === 'newOneTimeDate' && this.selectedMode() !== 'oneTimeDate')
      )
        messages.add(message);
    }
    return [...messages];
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    this.adjustForm.controls.mode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((mode) => {
        this.selectedMode.set(mode);
        this.syncModeValidators(mode);
        if (this.adjustDialogVisible()) {
          this.fillAdjustedRuleSummary(false);
        }
      });

    effect(() => {
      const seasonId = this.season().id;
      const tick = this.refreshTrigger();
      untracked(() => {
        if (!seasonId) {
          return;
        }
        const key = `${seasonId}:${tick}`;
        if (key !== this.lastLoadedKey) {
          this.lastLoadedKey = key;
          void this.reloadAll();
        }
      });
    });
  }

  /**
   * Returns the latest `rowVersion` token from the loaded seasonal care plan overview, or null.
   *
   * @returns {string | null} Concurrency token or null if care plan is not loaded.
   */
  getLatestRowVersion(): string | null {
    return this.carePlan()?.rowVersion ?? null;
  }

  /**
   * Checks whether leaving the parent detail route would discard an open, dirty, or submitting adjustment dialog.
   *
   * @returns {boolean} True when dirty navigation guard confirmation should trigger.
   */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      this.adjustDialogVisible() &&
      (this.adjustSubmitting() || this.adjustForm.dirty)
    );
  }

  /**
   * Reloads both the seasonal care plan overview and cursor-paginated adjustment history from page 1.
   *
   * @returns {Promise<void>} Completes once both reads finish or are discarded.
   */
  async reloadAll(): Promise<void> {
    const seasonId = this.season().id;
    if (!this.owns() || !seasonId) {
      return;
    }
    const generation = ++this.loadGeneration;
    await Promise.all([
      this.loadCarePlan(seasonId, generation),
      this.loadAdjustments(seasonId, null, false, generation),
    ]);
  }

  /**
   * Retries loading the seasonal care plan overview (`UC-049`).
   *
   * @returns {void}
   */
  protected onRetryCarePlan(): void {
    const seasonId = this.season().id;
    if (!this.owns() || !seasonId) {
      return;
    }
    void this.loadCarePlan(seasonId, ++this.loadGeneration);
  }

  /**
   * Retries loading the initial adjustment history page (`UC-049`).
   *
   * @returns {void}
   */
  protected onRetryAdjustments(): void {
    const seasonId = this.season().id;
    if (!this.owns() || !seasonId) {
      return;
    }
    void this.loadAdjustments(seasonId, null, false, ++this.loadGeneration);
  }

  /**
   * Appends the next cursor page of adjustment history while preserving existing records (`UC-049`).
   *
   * @returns {Promise<void>} Completes once the next page settles or is ignored.
   */
  protected async onLoadMoreAdjustments(): Promise<void> {
    const seasonId = this.season().id;
    const cursor = this.adjustmentsNextCursor();
    if (
      !this.owns() ||
      !seasonId ||
      !this.adjustmentsHasMore() ||
      !cursor ||
      this.adjustmentsLoading() ||
      this.adjustmentsLoadingMore()
    ) {
      return;
    }
    await this.loadAdjustments(seasonId, cursor, true, this.loadGeneration);
  }

  /**
   * Opens the Adjust Care Plan dialog preconfigured for a `Recurring` or `OneTime` expected care item.
   *
   * @param item - Target expected care action row from `SeasonalCarePlanDetailDto`.
   * @returns {void}
   */
  protected openAdjustDialog(item: SeasonalCarePlanExpectedCareItemDto): void {
    if (
      !this.canAdjustCarePlan() ||
      !item.careActionId ||
      item.complianceStatus === 'ExceptionPending'
    ) {
      return;
    }

    const recurring = isCarePlanActionRecurring(item);
    const target: CarePlanAdjustmentTarget = {
      careActionId: item.careActionId,
      expectedCareId: item.expectedCareId ?? '',
      actionName: item.actionName ?? '',
      isRecurring: recurring,
      expectedDate: item.expectedDate ?? '',
      cycleIntervalDays: item.cycleIntervalDays ?? null,
    };
    const defaultMode: CarePlanAdjustmentMode = recurring ? 'recurringInterval' : 'oneTimeDate';

    this.adjustTarget.set(target);
    ++this.adjustmentAttempt;
    this.adjustFailure.set(null);
    this.conflictDismissed.set(false);
    this.adjustSubmitted.set(false);
    this.clearedServerFields.set(new Set());
    this.ruleAutoFilled = true;
    this.autoFilledRule.set(false);
    this.selectedMode.set(defaultMode);

    this.adjustForm.reset(
      {
        mode: defaultMode,
        newCycleIntervalDays: recurring ? (target.cycleIntervalDays ?? null) : null,
        effectiveDate: null,
        newOneTimeDate: !recurring ? parseLocalDate(target.expectedDate) : null,
        adjustedRule: '',
        reason: '',
      },
      { emitEvent: false },
    );
    this.syncModeValidators(defaultMode);
    this.adjustForm.markAsPristine();
    this.adjustForm.markAsUntouched();
    this.adjustDialogVisible.set(true);
  }

  /**
   * Closes the adjustment dialog when no submission is currently in flight.
   *
   * @returns {void}
   */
  protected closeAdjustDialog(): void {
    if (this.adjustSubmitting()) {
      return;
    }
    this.adjustDialogVisible.set(false);
    this.adjustForm.markAsPristine();
  }

  /**
   * Handles PrimeNG Dialog `visibleChange` while guarding against closing mid-request.
   *
   * @param visible - Requested visibility state from PrimeNG Dialog.
   * @returns {void}
   */
  protected onAdjustDialogVisibleChange(visible: boolean): void {
    if (!visible) {
      this.closeAdjustDialog();
    }
  }

  /**
   * Reloads latest care plan, adjustment history, and parent crop season after a `409 ConcurrencyConflict` (`UC-049`).
   *
   * @returns {Promise<void>} Completes once latest `rowVersion` state has been fetched.
   */
  protected async reloadAfterConflict(): Promise<void> {
    if (!this.owns()) {
      return;
    }
    this.conflictDismissed.set(true);
    this.adjustFailure.set(null);
    this.carePlanUpdated.emit();
    await this.reloadAll();
  }

  /**
   * Dismisses the concurrency conflict alert so the user can retain draft inputs.
   *
   * @returns {void}
   */
  protected dismissConflictBanner(): void {
    this.conflictDismissed.set(true);
  }

  /**
   * Submits a 3-mode seasonal care plan adjustment (`POST /api/crop-seasons/{id}/care-plan/adjustments`, `UC-049`).
   *
   * @returns {Promise<void>} Completes once adjustment submission and follow-up refresh finish.
   */
  protected async submitAdjustment(): Promise<void> {
    const seasonId = this.season().id;
    const target = this.adjustTarget();
    if (!this.owns() || !seasonId || !target || this.adjustSubmitting()) {
      return;
    }

    this.adjustSubmitted.set(true);
    this.adjustForm.markAllAsTouched();
    this.adjustForm.updateValueAndValidity();
    if (this.adjustForm.invalid) {
      return;
    }

    const rowVersion = this.carePlan()?.rowVersion || this.season().rowVersion || '';
    const raw = this.adjustForm.getRawValue();
    if (!rowVersion) {
      this.adjustFailure.set({
        kind: 'conflict',
        messageKey:
          'This crop season was updated by another session. Reload the latest data before saving.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      });
      this.conflictDismissed.set(false);
      return;
    }

    const generation = this.loadGeneration;
    const attempt = ++this.adjustmentAttempt;
    const orchardId = this.service.orchardId?.();
    /**
     * Checks component, epoch, orchard, and load generation ownership across adjustment submit.
     *
     * @returns {boolean} True when still active and matching current season load.
     */
    const ownsAdjust = (): boolean =>
      this.owns() &&
      this.adjustDialogVisible() &&
      attempt === this.adjustmentAttempt &&
      generation === this.loadGeneration &&
      this.season().id === seasonId &&
      this.service.orchardId?.() === orchardId;

    const payload = toAdjustCarePlanRequest({
      careActionId: target.careActionId,
      mode: raw.mode,
      adjustedRule: raw.adjustedRule,
      reason: raw.reason,
      newCycleIntervalDays: raw.newCycleIntervalDays,
      effectiveDate: raw.effectiveDate,
      newOneTimeDate: raw.newOneTimeDate,
      rowVersion,
    });

    this.adjustSubmitting.set(true);
    this.adjustFailure.set(null);
    this.conflictDismissed.set(false);
    this.clearedServerFields.set(new Set());

    try {
      const res = await this.service.adjustCarePlan(seasonId, payload, ownsAdjust);
      if (!ownsAdjust()) {
        return;
      }

      if (!res.ok) {
        if (res.error.kind !== 'discarded') {
          this.adjustFailure.set(res.error);
          if (!res.handledGlobally && res.error.kind === 'conflict') {
            this.modalToast.show({ key: 'Data conflict.', owns: ownsAdjust });
          } else if (!res.handledGlobally && !this.adjustmentRecovery()) {
            const key = res.error.unmappedErrors[0];
            if (key || !Object.keys(res.error.fieldErrors).length) {
              this.modalToast.show({
                key: key ?? res.error.messageKey,
                traceId: res.error.traceId,
                owns: ownsAdjust,
              });
            }
          }
          if (
            res.error.errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiShorteningForbidden ||
            res.error.errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiEvidenceInsufficient
          ) {
            await this.reloadAll();
          }
        }
        return;
      }

      for (const reason of res.value.phiDecision?.reasonCodes ?? []) {
        this.messageService.add({ severity: 'warn', summary: this.translate.instant(reason) });
      }
      this.adjustForm.markAsPristine();
      this.adjustDialogVisible.set(false);
      if (res.value.approvalStatus === 'PendingExceptionReview') {
        this.messageService.add({
          severity: 'info',
          summary: this.translate.instant('PendingExceptionReview'),
          detail: this.translate.instant(
            'The original schedule stays in place pending cooperative approval.',
          ),
        });
        // A pending review still advances the season version for other actions.
        await this.reloadAll();
        return;
      }
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Care plan adjusted'),
        detail: this.translate.instant('The seasonal care plan adjustment has been saved.'),
      });

      this.carePlanUpdated.emit();
      await this.reloadAll();
    } finally {
      if (this.owns()) {
        this.adjustSubmitting.set(false);
      }
    }
  }

  /**
   * Determines whether a seasonal expected care item is recurring.
   *
   * @param item - Expected care item from `SeasonalCarePlanDetailDto`.
   * @returns {boolean} True when recurring.
   */
  protected isRecurringAction(item: SeasonalCarePlanExpectedCareItemDto): boolean {
    return isCarePlanActionRecurring(item);
  }

  /**
   * Resolves a human-readable care action name for an adjustment history row.
   *
   * @param careActionId - Care action UUID on `CarePlanAdjustmentDto`.
   * @returns {string} Action name or fallback placeholder.
   */
  protected resolveActionName(careActionId: string | undefined): string {
    if (!careActionId) {
      return '—';
    }
    return this.careActionNameMap().get(careActionId) ?? careActionId;
  }

  /**
   * Formats a backend calendar date string (`YYYY-MM-DD`) safely as `dd/MM/yyyy`.
   *
   * @param dateStr - Backend calendar date string.
   * @returns {string} Formatted date or `'—'`.
   */
  protected formatCalendarDate(dateStr: string | null | undefined): string {
    return formatCropSeasonCalendarDate(dateStr);
  }

  /**
   * Resolves localized label key and PrimeNG Tag severity for an adjustment status (`UC-049`).
   *
   * @param status - Raw adjustment status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Localized tag properties.
   */
  protected adjustmentStatusTag(status: string | null | undefined) {
    return resolveAdjustmentStatusDisplay(status);
  }

  /**
   * Checks whether an adjustment dialog control currently has a client or server error to show.
   *
   * @param field - Form field name inside `adjustForm`.
   * @returns {boolean} True when invalid state should render.
   */
  protected hasAdjustFieldError(
    field: 'newCycleIntervalDays' | 'newOneTimeDate' | 'adjustedRule' | 'reason',
  ): boolean {
    return this.getAdjustFieldError(field) !== null;
  }

  /**
   * Resolves the localized error message key for an adjustment dialog form control.
   *
   * @param field - Form field name inside `adjustForm`.
   * @returns {string | null} Localized English translation key, or null when valid.
   */
  protected getAdjustFieldError(
    field: 'newCycleIntervalDays' | 'newOneTimeDate' | 'adjustedRule' | 'reason',
  ): string | null {
    const dependent = field === 'newCycleIntervalDays' || field === 'newOneTimeDate';
    if (field === 'newCycleIntervalDays' && this.selectedMode() !== 'recurringInterval')
      return null;
    if (field === 'newOneTimeDate' && this.selectedMode() !== 'oneTimeDate') return null;
    const serverKey = this.clearedServerFields().has(field)
      ? undefined
      : this.adjustFailure()?.fieldErrors[field];
    if (serverKey) {
      return serverKey;
    }

    const ctrl = this.adjustForm.controls[field];
    if (!ctrl.invalid || (!ctrl.dirty && !ctrl.touched && (dependent || !this.adjustSubmitted()))) {
      return null;
    }

    if (ctrl.hasError('required')) {
      switch (field) {
        case 'newCycleIntervalDays':
          return 'Enter a cycle interval in days.';
        case 'newOneTimeDate':
          return 'Select a new expected date.';
        case 'adjustedRule':
          return 'Enter the adjusted care rule.';
        case 'reason':
          return 'Enter a reason for this adjustment.';
      }
    }
    if (ctrl.hasError('positiveInteger')) {
      return 'Cycle interval must be a whole number of at least 1 day.';
    }
    if (ctrl.hasError('outOfSeasonBounds')) {
      return 'Date must stay within the crop season start and end dates.';
    }
    if (ctrl.hasError('maxlength')) {
      return 'Text cannot exceed 500 characters.';
    }
    return 'Invalid value.';
  }

  protected onScheduleInputChanged(field: 'newCycleIntervalDays' | 'newOneTimeDate'): void {
    this.clearAdjustFieldError(field);
    this.fillAdjustedRuleSummary(false);
  }

  protected onAdjustedRuleManualInput(): void {
    this.ruleAutoFilled = false;
    this.autoFilledRule.set(false);
    this.clearAdjustFieldError('adjustedRule');
  }

  protected fillAdjustedRuleSummary(force: boolean): void {
    const ruleCtrl = this.adjustForm.controls.adjustedRule;
    if (!force && !this.ruleAutoFilled && ruleCtrl.value.trim().length > 0) {
      return;
    }

    const mode = this.selectedMode();
    let summary = '';
    if (mode === 'recurringInterval') {
      const days = this.adjustForm.controls.newCycleIntervalDays.value;
      if (isPositiveInteger(days)) {
        summary = this.translate.instant('Every {{days}} days', { days });
      }
    } else if (mode === 'oneTimeDate') {
      const date = this.adjustForm.controls.newOneTimeDate.value;
      if (date instanceof Date && !Number.isNaN(date.getTime())) {
        const pad = (value: number): string => String(value).padStart(2, '0');
        const formatted = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
        summary = this.translate.instant('New planned date {{date}}', { date: formatted });
      }
    }

    if (!summary) {
      return;
    }

    ruleCtrl.setValue(summary);
    ruleCtrl.markAsDirty();
    this.ruleAutoFilled = true;
    this.autoFilledRule.set(true);
    this.clearAdjustFieldError('adjustedRule');
  }

  /**
   * Marks an edited adjustment field's server error as cleared once the user modifies it.
   *
   * @param field - Form field name edited by user.
   * @returns {void}
   */
  protected clearAdjustFieldError(field: string): void {
    if (this.clearedServerFields().has(field)) {
      return;
    }
    const next = new Set(this.clearedServerFields());
    next.add(field);
    this.clearedServerFields.set(next);
  }

  /**
   * Returns an error element ID for `aria-describedby` only while a control is in an error state.
   *
   * @param active - True when control error is displayed.
   * @param errorId - DOM ID of the matching `<p-message>` element.
   * @returns {string | null} Element ID or null.
   */
  protected describedByWhenActive(active: boolean, errorId: string): string | null {
    return active ? errorId : null;
  }

  /**
   * Fetches the seasonal care plan overview via `CropSeasonService.getSeasonalCarePlan`.
   *
   * @param seasonId - Crop season UUID.
   * @param generation - Parent component load generation token.
   * @returns {Promise<void>} Completes once care plan state settles or is discarded.
   */
  private async loadCarePlan(seasonId: string, generation: number): Promise<void> {
    /**
     * Checks ownership across async care plan fetch.
     *
     * @returns {boolean} True when current.
     */
    const ownsRead = (): boolean =>
      this.owns() && generation === this.loadGeneration && this.season().id === seasonId;

    this.carePlanState.set('loading');
    this.carePlanError.set(null);

    const res = await this.service.getSeasonalCarePlan(seasonId, ownsRead);
    if (!ownsRead()) {
      return;
    }

    if (res.ok) {
      this.carePlan.set(res.value);
      this.carePlanState.set('loaded');
      return;
    }

    if (res.error.kind === 'discarded') {
      return;
    }

    this.carePlan.set(null);
    this.carePlanError.set(res.error);
    if (res.error.kind === 'readLimitExceeded') {
      this.carePlanState.set('readLimitExceeded');
    } else if (res.error.kind === 'noCarePlan' || res.error.kind === 'notFound') {
      this.carePlanState.set('noCarePlan');
    } else {
      this.carePlanState.set('error');
    }
  }

  /**
   * Loads the initial page or appends the next cursor page of adjustment history (`UC-049`).
   *
   * @param seasonId - Crop season UUID.
   * @param cursor - Opaque cursor string, or null for the first page.
   * @param append - True to append items when paging with cursor; false to replace.
   * @param generation - Parent component load generation token.
   * @returns {Promise<void>} Completes once adjustments state updates or is discarded.
   */
  private async loadAdjustments(
    seasonId: string,
    cursor: string | null,
    append: boolean,
    generation: number,
  ): Promise<void> {
    /**
     * Checks ownership across async adjustment history fetch.
     *
     * @returns {boolean} True when current.
     */
    const ownsHistory = (): boolean =>
      this.owns() && generation === this.loadGeneration && this.season().id === seasonId;

    if (append) {
      this.adjustmentsLoadingMore.set(true);
    } else {
      this.adjustmentsLoading.set(true);
    }
    this.adjustmentsError.set(null);

    try {
      const res = await this.service.getCarePlanAdjustments(
        seasonId,
        { limit: CROP_SEASON_LIMITS.adjustmentsPageLimit, cursor },
        ownsHistory,
      );
      if (!ownsHistory()) {
        return;
      }

      if (!res.ok) {
        if (res.error.kind !== 'discarded') {
          this.adjustmentsError.set(res.error);
        }
        return;
      }

      const incoming = res.value.items ?? [];
      if (append) {
        this.adjustments.update((prev) => [...prev, ...incoming]);
      } else {
        this.adjustments.set([...incoming]);
      }
      this.adjustmentsNextCursor.set(res.value.nextCursor ?? null);
      this.adjustmentsHasMore.set(Boolean(res.value.hasMore && res.value.nextCursor));
    } finally {
      if (ownsHistory()) {
        if (append) {
          this.adjustmentsLoadingMore.set(false);
        } else {
          this.adjustmentsLoading.set(false);
        }
      }
    }
  }

  /**
   * Synchronizes conditional validators and clears inactive parameters when switching adjustment modes.
   *
   * @param mode - Selected adjustment mode (`recurringInterval`, `oneTimeDate`, or `instructionsOnly`).
   * @returns {void}
   */
  private syncModeValidators(mode: CarePlanAdjustmentMode): void {
    const root = this.element.nativeElement;
    const active = this.document.activeElement;
    const restore =
      !!root.querySelector('#adjust-cycle-fields')?.contains(active) ||
      !!root.querySelector('#adjust-onetime-fields')?.contains(active) ||
      !!this.adjustOneTimeDate()?.overlayVisible;
    this.adjustOneTimeDate()?.hideOverlay();
    if (restore)
      root
        .querySelector<HTMLElement>(
          'p-selectbutton button[aria-pressed="true"], p-selectbutton button',
        )
        ?.focus();
    const cycleCtrl = this.adjustForm.controls.newCycleIntervalDays;
    const oneTimeCtrl = this.adjustForm.controls.newOneTimeDate;

    if (mode === 'recurringInterval') {
      cycleCtrl.setValidators([positiveIntegerValidator()]);
      oneTimeCtrl.clearValidators();
      oneTimeCtrl.setValue(null, { emitEvent: false });
      const targetCycle = this.adjustTarget()?.cycleIntervalDays ?? null;
      if (cycleCtrl.value === null && targetCycle !== null) {
        cycleCtrl.setValue(targetCycle, { emitEvent: false });
      }
    } else if (mode === 'oneTimeDate') {
      oneTimeCtrl.setValidators([Validators.required, this.seasonDateBoundsValidator()]);
      cycleCtrl.clearValidators();
      cycleCtrl.setValue(null, { emitEvent: false });
      const targetDate = parseLocalDate(this.adjustTarget()?.expectedDate);
      if (oneTimeCtrl.value === null && targetDate !== null) {
        oneTimeCtrl.setValue(targetDate, { emitEvent: false });
      }
    } else {
      cycleCtrl.clearValidators();
      cycleCtrl.setValue(null, { emitEvent: false });
      oneTimeCtrl.clearValidators();
      oneTimeCtrl.setValue(null, { emitEvent: false });
    }

    cycleCtrl.markAsUntouched();
    cycleCtrl.markAsPristine();
    oneTimeCtrl.markAsUntouched();
    oneTimeCtrl.markAsPristine();
    cycleCtrl.updateValueAndValidity({ emitEvent: false });
    oneTimeCtrl.updateValueAndValidity({ emitEvent: false });
    this.clearAdjustFieldError('newCycleIntervalDays');
    this.clearAdjustFieldError('newOneTimeDate');
  }

  /**
   * Creates a dynamic validator checking that picked dates fall within `[season.startDate, season.endDate]`.
   *
   * @returns {ValidatorFn} Angular validator emitting `{ outOfSeasonBounds: true }` when out of bounds.
   */
  private seasonDateBoundsValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = control.value;
      if (!(value instanceof Date)) {
        return null;
      }
      const season = this.season();
      return isDateWithinSeasonBounds(value, season.startDate, season.endDate)
        ? null
        : { outOfSeasonBounds: true };
    };
  }

  /**
   * Verifies that this embedded component stays mounted under the original authenticated `OrchardOwner` session.
   *
   * @returns {boolean} True when current session and role own this component.
   */
  private owns(): boolean {
    return (
      !this.destroyed &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.sessionEpoch() === this.initialEpoch &&
      (this.authService.currentRole() === 'OrchardOwner' ||
        this.authService.currentRole() === 'CooperativeRepresentative')
    );
  }
}
