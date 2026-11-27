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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CropSeasonDetailDto } from '@api/models/crop-season-detail-dto';
import { CropSeasonStageDto } from '@api/models/crop-season-stage-dto';
import { ReviewStageResponseDto } from '@api/models/review-stage-response-dto';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { parseLocalDate } from '@shared/utils/calendar-date.util';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Textarea } from 'primeng/textarea';
import { merge, startWith, switchMap } from 'rxjs';
import {
  CROP_SEASON_DATE_BOUNDS,
  CROP_SEASON_LIMITS,
  STAGE_REVIEW_DECISION_OPTIONS,
} from '../constants/crop-season.constants';
import {
  CropSeasonFailure,
  NextStageOneTimePromptModel,
  StageReviewDecision,
} from '../models/crop-season.model';
import { CropSeasonService } from '../services/crop-season.service';
import {
  extractNextStageOneTimePrompts,
  findNextCropSeasonStage,
  isCalendarDateNotInFutureVietnam,
  isDateStrictlyAfter,
  isDateWithinSeasonBounds,
  toReviewStageRequest,
  todayVietnamCalendarDateCropSeason,
  todayVietnamMaxDateCropSeason,
} from '../utils/crop-season.util';

type NextStageOneTimeDatesGroup = FormGroup<Record<string, FormControl<Date | null>>>;

const EMPTY_TRANSLATION_MAP: Readonly<Record<string, string>> = {};

/**
 * Validates that a string control contains at least one non-whitespace character.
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
 * Validates that a `Date | null` control does not exceed today's calendar date in Vietnam (`UTC+7`).
 *
 * @returns {ValidatorFn} Angular validator emitting `{ futureVietnamDate: true }` when in future.
 */
function notFutureVietnamDateValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value: unknown = control.value;
    if (!(value instanceof Date)) {
      return null;
    }
    return isCalendarDateNotInFutureVietnam(value) ? null : { futureVietnamDate: true };
  };
}

/**
 * Modal dialog for reviewing the active seasonal stage with `Keep` or `Transition` decision (`UC-050`).
 * Automatically loads one-time action prompts for the next seasonal stage from the pinned baseline lifecycle.
 */
@Component({
  selector: 'app-crop-season-stage-review-dialog',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    DatePicker,
    Dialog,
    Message,
    SelectButton,
    Skeleton,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './crop-season-stage-review-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonStageReviewDialog {
  private readonly service = inject(CropSeasonService);
  private readonly authService = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = input.required<boolean>();
  readonly season = input.required<CropSeasonDetailDto>();
  readonly activeStage = input.required<CropSeasonStageDto>();
  readonly carePlanRowVersion = input<string | null>(null);

  readonly closed = output<void>();
  readonly reviewCompleted = output<ReviewStageResponseDto>();
  readonly reloadRequested = output<void>();

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private baselineGeneration = 0;
  private loadedBaselineKey: string | null = null;
  private previousVisible = false;

  protected readonly registry = ROUTES_REGISTRY;
  protected readonly dateBounds = CROP_SEASON_DATE_BOUNDS;
  protected readonly limits = CROP_SEASON_LIMITS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly submitting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly failure = signal<CropSeasonFailure | null>(null);
  protected readonly conflictDismissed = signal(false);
  protected readonly clearedServerFields = signal<ReadonlySet<string>>(new Set());
  protected readonly clearedNextOneTimeIds = signal<ReadonlySet<string>>(new Set());

  protected readonly baselineLoading = signal(false);
  protected readonly baselineLoadError = signal<CropSeasonFailure | null>(null);
  protected readonly baselinePromptError = signal<string | null>(null);
  protected readonly nextStagePrompts = signal<NextStageOneTimePromptModel | null>(null);

  protected readonly selectedDecision = signal<StageReviewDecision>('Keep');
  protected readonly reviewDateValue = signal<Date | null>(
    parseLocalDate(todayVietnamCalendarDateCropSeason()),
  );

  /** Next seasonal stage discovered after the active stage, or null when on final stage. */
  protected readonly nextCropStage = computed<CropSeasonStageDto | null>(() =>
    findNextCropSeasonStage(this.season().stages, this.activeStage().stageId ?? ''),
  );

  /** Localized options for the `Keep | Transition` decision SelectButton. */
  private readonly decisionTranslations = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() =>
        this.translate.get(STAGE_REVIEW_DECISION_OPTIONS.map((option) => option.labelKey)),
      ),
    ),
    { initialValue: EMPTY_TRANSLATION_MAP },
  );

  protected readonly decisionOptions = computed<{ value: StageReviewDecision; label: string }[]>(
    () => {
      const labels = this.decisionTranslations();
      return STAGE_REVIEW_DECISION_OPTIONS.map((opt) => ({
        value: opt.value,
        label: labels[opt.labelKey] || opt.labelKey,
      }));
    },
  );

  /** Maximum selectable review date constrained to today's calendar date in Vietnam (`UTC+7`). */
  protected readonly todayVietnamMaxDate = computed<Date>(() => todayVietnamMaxDateCropSeason());

  /** Minimum selectable `nextReviewDate` computed strictly after the chosen `reviewDate`. */
  protected readonly minNextReviewDate = computed<Date>(() => {
    const rev = this.reviewDateValue();
    if (!(rev instanceof Date)) {
      return this.dateBounds.min;
    }
    return new Date(rev.getFullYear(), rev.getMonth(), rev.getDate() + 1, 0, 0, 0, 0);
  });

  /** Minimum selectable calendar date matching `[season.startDate, season.endDate]`. */
  protected readonly seasonMinDate = computed<Date>(
    () => parseLocalDate(this.season().startDate) ?? CROP_SEASON_DATE_BOUNDS.min,
  );

  /** Maximum selectable calendar date matching `[season.startDate, season.endDate]`. */
  protected readonly seasonMaxDate = computed<Date>(
    () => parseLocalDate(this.season().endDate) ?? CROP_SEASON_DATE_BOUNDS.max,
  );

  /** Unfinished tasks deep-link query params targeting the active stage timeline (`UC-051`). */
  protected readonly unfinishedTasksQueryParams = computed<Record<string, string>>(() => {
    const params: Record<string, string> = { view: 'timeline' };
    const seasonId = this.season().id;
    const stageId = this.activeStage().stageId;
    if (seasonId) {
      params['cropSeasonId'] = seasonId;
    }
    if (stageId) {
      params['stageId'] = stageId;
    }
    return params;
  });

  /** Non-field banner lines extracted from the last submission error. */
  protected readonly bannerErrors = computed<readonly string[]>(() => {
    const err = this.failure();
    if (!err) {
      return [];
    }
    const lines = new Set<string>([err.messageKey]);
    for (const extra of err.unmappedErrors) {
      lines.add(extra);
    }
    return [...lines];
  });

  protected nextStageOneTimeDatesGroup: NextStageOneTimeDatesGroup = new FormGroup<
    Record<string, FormControl<Date | null>>
  >({});

  /** Reactive form backing `ReviewStageRequestDto` (`UC-050`). */
  protected readonly reviewForm = this.fb.group({
    reviewDate: this.fb.control<Date | null>(parseLocalDate(todayVietnamCalendarDateCropSeason()), [
      Validators.required,
      notFutureVietnamDateValidator(),
    ]),
    fieldObservations: this.fb.control<string>('', [
      trimmedRequiredValidator(),
      Validators.maxLength(CROP_SEASON_LIMITS.observationsMaxLength),
    ]),
    decision: this.fb.control<StageReviewDecision>('Keep', [Validators.required]),
    nextReviewDate: this.fb.control<Date | null>(null, [
      Validators.required,
      this.nextReviewAfterReviewValidator(),
    ]),
    reason: this.fb.control<string>('', [
      trimmedRequiredValidator(),
      Validators.maxLength(CROP_SEASON_LIMITS.reviewReasonMaxLength),
    ]),
    nextStageOneTimeDates: this.nextStageOneTimeDatesGroup,
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    this.reviewForm.controls.decision.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((decision) => {
        this.selectedDecision.set(decision);
        this.syncDecisionValidators(decision);
        if (decision === 'Transition' && this.nextCropStage() !== null) {
          this.ensureNextStageBaselineLoaded();
        }
      });

    this.reviewForm.controls.reviewDate.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((date) => {
        this.reviewDateValue.set(date);
        this.reviewForm.controls.nextReviewDate.updateValueAndValidity({ emitEvent: false });
      });

    effect(() => {
      const isVisible = this.visible();
      const seasonId = this.season().id ?? '';
      const stageId = this.activeStage().stageId ?? '';
      untracked(() => {
        if (isVisible && !this.previousVisible) {
          this.previousVisible = true;
          this.initializeDialogSession(seasonId, stageId);
        } else if (!isVisible && this.previousVisible) {
          this.previousVisible = false;
        }
      });
    });
  }

  /**
   * Checks whether navigating away would interrupt an active review request or discard entered inputs.
   *
   * @returns {boolean} True when dirty navigation confirmation should run.
   */
  hasUnsavedChanges(): boolean {
    return this.owns() && this.visible() && (this.submitting() || this.reviewForm.dirty);
  }

  /**
   * Handles PrimeNG Dialog `visibleChange` to prevent closing mid-submit.
   *
   * @param nextVisible - Requested dialog visibility boolean.
   * @returns {void}
   */
  protected onVisibleChange(nextVisible: boolean): void {
    if (!nextVisible && !this.submitting()) {
      this.reviewForm.markAsPristine();
      this.closed.emit();
    }
  }

  /**
   * Closes the dialog via the Cancel button when not submitting.
   *
   * @returns {void}
   */
  protected onCancel(): void {
    if (this.submitting()) {
      return;
    }
    this.reviewForm.markAsPristine();
    this.closed.emit();
  }

  /**
   * Retries loading next-stage baseline one-time prompts if loading previously failed (`UC-050`).
   *
   * @returns {void}
   */
  protected onRetryBaseline(): void {
    this.loadedBaselineKey = null;
    this.ensureNextStageBaselineLoaded(true);
  }

  /**
   * Requests parent crop season reload after `409 Common.ConcurrencyConflict`.
   *
   * @returns {void}
   */
  protected onReloadAfterConflict(): void {
    this.conflictDismissed.set(true);
    this.failure.set(null);
    this.reloadRequested.emit();
  }

  /**
   * Dismisses the concurrency conflict prompt while preserving user form inputs.
   *
   * @returns {void}
   */
  protected onDismissConflict(): void {
    this.conflictDismissed.set(true);
  }

  /**
   * Validates and submits the stage review (`POST /api/crop-seasons/{id}/stages/{stageId}/reviews`, `UC-050`).
   *
   * @returns {Promise<void>} Completes once submission settles or is discarded.
   */
  protected async submitReview(): Promise<void> {
    const seasonId = this.season().id;
    const stageId = this.activeStage().stageId;
    if (!this.owns() || !seasonId || !stageId || this.submitting()) {
      return;
    }

    this.submitted.set(true);
    this.reviewForm.markAllAsTouched();
    this.reviewForm.updateValueAndValidity();

    const raw = this.reviewForm.getRawValue();
    if (
      raw.decision === 'Transition' &&
      this.nextCropStage() !== null &&
      (this.baselineLoading() ||
        this.baselineLoadError() !== null ||
        this.baselinePromptError() !== null)
    ) {
      return;
    }

    if (this.reviewForm.invalid || !raw.reviewDate) {
      return;
    }

    const rowVersion = this.carePlanRowVersion() || this.season().rowVersion || '';
    if (!rowVersion) {
      this.failure.set({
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

    const generation = this.baselineGeneration;
    /**
     * Checks ownership across async stage review submission.
     *
     * @returns {boolean} True when current.
     */
    const ownsReview = (): boolean =>
      this.owns() && generation === this.baselineGeneration && this.season().id === seasonId;

    const knownNextActionIds =
      raw.decision === 'Transition'
        ? (this.nextStagePrompts()?.oneTimeActions.map((action) => action.id) ?? [])
        : [];
    const body = toReviewStageRequest({
      reviewDate: raw.reviewDate,
      fieldObservations: raw.fieldObservations,
      decision: raw.decision,
      reason: raw.reason,
      nextReviewDate: raw.decision === 'Keep' ? raw.nextReviewDate : null,
      nextStageOneTimeDates: raw.decision === 'Transition' ? raw.nextStageOneTimeDates : {},
      rowVersion,
    });

    this.submitting.set(true);
    this.failure.set(null);
    this.conflictDismissed.set(false);
    this.clearedServerFields.set(new Set());
    this.clearedNextOneTimeIds.set(new Set());

    try {
      const res = await this.service.reviewStage(
        seasonId,
        stageId,
        body,
        knownNextActionIds,
        ownsReview,
      );
      if (!ownsReview()) {
        return;
      }

      if (!res.ok) {
        if (res.error.kind !== 'discarded') {
          this.failure.set(res.error);
        }
        return;
      }

      this.reviewForm.markAsPristine();
      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Stage review saved'),
        detail: this.translate.instant('The active seasonal stage review has been recorded.'),
      });
      this.reviewCompleted.emit(res.value);
    } finally {
      if (this.owns()) {
        this.submitting.set(false);
      }
    }
  }

  /**
   * Checks whether a top-level stage review form field currently displays an error.
   *
   * @param field - Field control name.
   * @returns {boolean} True when field is invalid.
   */
  protected hasFieldError(
    field: 'reviewDate' | 'fieldObservations' | 'decision' | 'nextReviewDate' | 'reason',
  ): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Resolves localized error key for a top-level stage review form control.
   *
   * @param field - Field control name.
   * @returns {string | null} Localized translation key, or null when valid.
   */
  protected getFieldError(
    field: 'reviewDate' | 'fieldObservations' | 'decision' | 'nextReviewDate' | 'reason',
  ): string | null {
    const serverKey = this.clearedServerFields().has(field)
      ? undefined
      : this.failure()?.fieldErrors[field];
    if (serverKey) {
      return serverKey;
    }

    const ctrl = this.reviewForm.controls[field];
    if (!ctrl.invalid || (!this.submitted() && !ctrl.dirty && !ctrl.touched)) {
      return null;
    }

    if (ctrl.hasError('required')) {
      switch (field) {
        case 'reviewDate':
          return 'Select a review date.';
        case 'fieldObservations':
          return 'Enter field observations.';
        case 'decision':
          return 'Select a stage review decision.';
        case 'nextReviewDate':
          return 'Select the next review date.';
        case 'reason':
          return 'Enter a reason for keeping the current stage.';
      }
    }
    if (ctrl.hasError('futureVietnamDate')) {
      return 'Review date cannot be in the future (Vietnam time).';
    }
    if (ctrl.hasError('nextReviewNotAfterReview')) {
      return 'Next review date must be after the review date.';
    }
    if (ctrl.hasError('maxlength')) {
      return field === 'fieldObservations'
        ? 'Field observations cannot exceed 1000 characters.'
        : 'Text cannot exceed 500 characters.';
    }
    return 'Invalid value.';
  }

  /**
   * Clears cached server validation error for a top-level stage review field on user edit.
   *
   * @param field - Edited control name.
   * @returns {void}
   */
  protected clearFieldError(field: string): void {
    if (this.clearedServerFields().has(field)) {
      return;
    }
    const next = new Set(this.clearedServerFields());
    next.add(field);
    this.clearedServerFields.set(next);
  }

  /**
   * Checks whether a next-stage one-time care action date control displays a validation or server error.
   *
   * @param actionId - One-time care action UUID.
   * @returns {boolean} True when invalid.
   */
  protected hasNextOneTimeError(actionId: string): boolean {
    return this.getNextOneTimeError(actionId) !== null;
  }

  /**
   * Resolves localized error key for a next-stage one-time care action date input.
   *
   * @param actionId - One-time care action UUID.
   * @returns {string | null} Localized translation key, or null when valid.
   */
  protected getNextOneTimeError(actionId: string): string | null {
    const serverKey = this.clearedNextOneTimeIds().has(actionId)
      ? undefined
      : this.failure()?.nextStageOneTimeDateErrors?.[actionId];
    if (serverKey) {
      return serverKey;
    }

    const ctrl = this.nextStageOneTimeDatesGroup.controls[actionId];
    if (!ctrl || !ctrl.invalid || (!this.submitted() && !ctrl.dirty && !ctrl.touched)) {
      return null;
    }
    if (ctrl.hasError('required')) {
      return 'Select a date for this one-time care action.';
    }
    if (ctrl.hasError('outOfSeasonBounds')) {
      return 'Date must stay within the crop season start and end dates.';
    }
    return 'Invalid date.';
  }

  /**
   * Clears cached server validation error for a next-stage one-time care action date input on user edit.
   *
   * @param actionId - Care action UUID edited by user.
   * @returns {void}
   */
  protected clearNextOneTimeError(actionId: string): void {
    if (this.clearedNextOneTimeIds().has(actionId)) {
      return;
    }
    const next = new Set(this.clearedNextOneTimeIds());
    next.add(actionId);
    this.clearedNextOneTimeIds.set(next);
  }

  /**
   * Returns `errorId` for `aria-describedby` only while an error is actively shown.
   *
   * @param active - True when error is visible.
   * @param errorId - Error element DOM ID.
   * @returns {string | null} Element ID or null.
   */
  protected describedByWhenActive(active: boolean, errorId: string): string | null {
    return active ? errorId : null;
  }

  /**
   * Resets review dialog controls and loads next-stage prompts whenever the modal opens.
   *
   * @param seasonId - Crop season UUID.
   * @param stageId - Active crop season stage UUID.
   * @returns {void}
   */
  private initializeDialogSession(seasonId: string, stageId: string): void {
    const defaultDate = parseLocalDate(todayVietnamCalendarDateCropSeason());
    this.failure.set(null);
    this.conflictDismissed.set(false);
    this.submitted.set(false);
    this.clearedServerFields.set(new Set());
    this.clearedNextOneTimeIds.set(new Set());
    this.selectedDecision.set('Keep');
    this.reviewDateValue.set(defaultDate);

    this.reviewForm.reset(
      {
        reviewDate: defaultDate,
        fieldObservations: '',
        decision: 'Keep',
        nextReviewDate: null,
        reason: '',
      },
      { emitEvent: false },
    );
    this.syncDecisionValidators('Keep');
    this.reviewForm.markAsPristine();
    this.reviewForm.markAsUntouched();

    const key = `${seasonId}:${stageId}:${this.season().baselineLifecycleId ?? ''}`;
    if (this.nextCropStage() === null) {
      this.loadedBaselineKey = key;
      this.nextStagePrompts.set(null);
      this.baselineLoadError.set(null);
      this.baselinePromptError.set(null);
      this.rebuildNextStageOneTimeControls(null);
    } else if (key !== this.loadedBaselineKey) {
      this.ensureNextStageBaselineLoaded(true);
    }
  }

  /**
   * Fetches the pinned baseline lifecycle template to populate `nextStageOneTimeDates` for `Transition` (`UC-050`).
   *
   * @param force - When true, reloads even if previously attempted for the current stage key.
   * @returns {void}
   */
  private ensureNextStageBaselineLoaded(force = false): void {
    const season = this.season();
    const nextCrop = this.nextCropStage();
    if (!nextCrop) {
      this.nextStagePrompts.set(null);
      this.rebuildNextStageOneTimeControls(null);
      return;
    }

    const key = `${season.id ?? ''}:${this.activeStage().stageId ?? ''}:${season.baselineLifecycleId ?? ''}`;
    if (!force && key === this.loadedBaselineKey && !this.baselineLoadError()) {
      return;
    }

    const baselineId = season.baselineLifecycleId;
    if (!baselineId || !isRecordId(baselineId)) {
      this.baselinePromptError.set('Baseline lifecycle template ID is missing.');
      this.nextStagePrompts.set(null);
      this.rebuildNextStageOneTimeControls(null);
      return;
    }

    this.loadedBaselineKey = key;
    const generation = ++this.baselineGeneration;
    /**
     * Verifies ownership while loading next-stage one-time action prompts.
     *
     * @returns {boolean} True when dialog and generation match.
     */
    const ownsLoad = (): boolean =>
      this.owns() && generation === this.baselineGeneration && this.season().id === season.id;

    void (async (): Promise<void> => {
      this.baselineLoading.set(true);
      this.baselineLoadError.set(null);
      this.baselinePromptError.set(null);

      try {
        const res = await this.service.getLifecycleById(baselineId, ownsLoad);
        if (!ownsLoad()) {
          return;
        }
        if (!res.ok) {
          if (res.error.kind !== 'discarded') {
            this.baselineLoadError.set(res.error);
          }
          return;
        }

        const extracted = extractNextStageOneTimePrompts(
          res.value,
          season.currentLifecycleStageId,
          nextCrop,
        );
        if (!extracted.ok) {
          this.baselinePromptError.set(extracted.reasonKey);
          this.nextStagePrompts.set(null);
          this.rebuildNextStageOneTimeControls(null);
          return;
        }

        this.nextStagePrompts.set(extracted.value);
        this.rebuildNextStageOneTimeControls(extracted.value);
      } finally {
        if (ownsLoad()) {
          this.baselineLoading.set(false);
        }
      }
    })();
  }

  /**
   * Rebuilds dynamic `Date | null` controls inside `nextStageOneTimeDatesGroup` for the active decision.
   *
   * @param prompts - Extracted next-stage one-time prompt model, or null when unavailable/final.
   * @returns {void}
   */
  private rebuildNextStageOneTimeControls(prompts: NextStageOneTimePromptModel | null): void {
    const controls: Record<string, FormControl<Date | null>> = {};
    const isTransition = this.selectedDecision() === 'Transition';
    if (prompts) {
      for (const action of prompts.oneTimeActions) {
        controls[action.id] = this.fb.control<Date | null>(
          null,
          isTransition ? [Validators.required, this.seasonDateBoundsValidator()] : [],
        );
      }
    }
    this.nextStageOneTimeDatesGroup = this.fb.group(controls);
    this.reviewForm.setControl('nextStageOneTimeDates', this.nextStageOneTimeDatesGroup);
    this.reviewForm.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Synchronizes conditional validation rules across `Keep` and `Transition` review decisions:
   * - `'Keep'`: `nextReviewDate` required (`> reviewDate`) and `reason` required (`<= 500`).
   * - `'Transition'`: `nextReviewDate` cleared to `null`, `reason` optional (`<= 500`),
   *   and `nextStageOneTimeDates` controls required within season bounds.
   *
   * @param decision - Selected stage review decision.
   * @returns {void}
   */
  private syncDecisionValidators(decision: StageReviewDecision): void {
    const nextReviewCtrl = this.reviewForm.controls.nextReviewDate;
    const reasonCtrl = this.reviewForm.controls.reason;

    if (decision === 'Keep') {
      nextReviewCtrl.setValidators([Validators.required, this.nextReviewAfterReviewValidator()]);
      reasonCtrl.setValidators([
        trimmedRequiredValidator(),
        Validators.maxLength(CROP_SEASON_LIMITS.reviewReasonMaxLength),
      ]);
      for (const ctrl of Object.values(this.nextStageOneTimeDatesGroup.controls)) {
        ctrl.clearValidators();
        ctrl.setValue(null, { emitEvent: false });
        ctrl.updateValueAndValidity({ emitEvent: false });
      }
    } else {
      nextReviewCtrl.clearValidators();
      nextReviewCtrl.setValue(null, { emitEvent: false });
      reasonCtrl.setValidators([Validators.maxLength(CROP_SEASON_LIMITS.reviewReasonMaxLength)]);
      for (const ctrl of Object.values(this.nextStageOneTimeDatesGroup.controls)) {
        ctrl.setValidators([Validators.required, this.seasonDateBoundsValidator()]);
        ctrl.updateValueAndValidity({ emitEvent: false });
      }
    }

    nextReviewCtrl.updateValueAndValidity({ emitEvent: false });
    reasonCtrl.updateValueAndValidity({ emitEvent: false });
    this.clearFieldError('nextReviewDate');
    this.clearFieldError('reason');
  }

  /**
   * Creates a validator checking that `nextReviewDate` falls strictly after `reviewDate`.
   *
   * @returns {ValidatorFn} Angular validator emitting `{ nextReviewNotAfterReview: true }` when invalid.
   */
  private nextReviewAfterReviewValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const candidate = control.value;
      if (!(candidate instanceof Date)) {
        return null;
      }
      const reviewDate = this.reviewForm?.controls.reviewDate.value ?? null;
      return isDateStrictlyAfter(candidate, reviewDate) ? null : { nextReviewNotAfterReview: true };
    };
  }

  /**
   * Creates a validator checking that next-stage one-time care dates fall inside `[season.startDate, season.endDate]`.
   *
   * @returns {ValidatorFn} Angular validator emitting `{ outOfSeasonBounds: true }` when out of range.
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
   * Verifies that this dialog remains mounted under the original `OrchardOwner` session.
   *
   * @returns {boolean} True when current session and role own this dialog.
   */
  private owns(): boolean {
    return (
      !this.destroyed &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.sessionEpoch() === this.initialEpoch &&
      this.authService.currentRole() === 'OrchardOwner'
    );
  }
}
