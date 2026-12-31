import { CareScheduleResponse } from '@api/models/care-schedule-response';
import { SeasonOperations } from '@core/crop-seasons/operations/season-operations';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { CropSeasonStageResponse as CropSeasonStageDto } from '@api/models/crop-season-stage-response';
import { ReviewStageResponse as ReviewStageResponseDto } from '@api/models/review-stage-response';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { AuthService } from '@core/auth/auth.service';
import { ProfileService } from '@core/profile/profile.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { parseLocalDate } from '@shared/utils/calendar-date.util';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import {
  CROP_SEASON_DATE_BOUNDS,
  CROP_SEASON_SKELETON_ROWS,
} from '@core/crop-seasons/constants/crop-season.constants';
import { CropSeasonCarePlan } from '../components/crop-season-care-plan';
import { CropSeasonExpectedYield } from '../components/crop-season-expected-yield';
import { CropSeasonProductionSummary } from './crop-season-production-summary';
import { CropSeasonStageReviewDialog } from '../components/crop-season-stage-review-dialog';
import { PhiEvidence } from './phi-evidence/phi-evidence';
import {
  ApplyCarePlanPromptModel,
  CropSeasonDetailViewState,
  CropSeasonFailure,
  CropSeasonResult,
  ProductionSummaryViewState,
} from '@core/crop-seasons/models/crop-season.model';
import { CropSeasonService } from '../services/crop-season.service';
import {
  resolveAssignedCareOwnerName,
  resolveCareScheduleStatusDisplay,
  resolveOperationalStateDisplay,
  resolveCareActionLabelKey,
} from '@core/care-tasks/utils/care-task.util';
import {
  extractApplyCarePlanPrompts,
  formatCropSeasonCalendarDate,
  isDateWithinSeasonBounds,
  resolveCareRecurrenceLabelKey,
  resolveCropSeasonStatusDisplay,
  resolveStageStatusDisplay,
  sortCropSeasonStages,
  toApplySeasonalCarePlanRequest,
} from '@core/crop-seasons/utils/crop-season.util';

type CarePlanDateControlsGroup = FormGroup<Record<string, FormControl<Date | null>>>;

/**
 * Displays crop season details (`UC-047`), seasonal stages & care plan application (`UC-048`),
 * and season production summary preview/publication (`UC-087`).
 */
@Component({
  selector: 'app-crop-season-detail',
  imports: [
    SeasonOperations,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    DatePicker,
    Dialog,
    ModalFocus,
    Message,
    Skeleton,
    Tag,
    AppFormLabelComponent,
    CropSeasonCarePlan,
    CropSeasonExpectedYield,
    CropSeasonProductionSummary,
    CropSeasonStageReviewDialog,
    PhiEvidence,
  ],
  templateUrl: './crop-season-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonDetail implements HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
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
  protected readonly scheduleStatus = resolveCareScheduleStatusDisplay;
  protected readonly scheduleState = resolveOperationalStateDisplay;
  protected readonly assignedOwnerName = resolveAssignedCareOwnerName;
  protected readonly actionLabelKey = resolveCareActionLabelKey;
  private readonly messageService = inject(MessageService);
  private readonly modalToast = inject(ModalActionToastService);
  private publishAttempt = 0;
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private loadGeneration = 0;
  private scheduleToken = 0;
  protected readonly schedule = signal<CareScheduleResponse | null>(null);
  protected readonly scheduleLoading = signal(false);
  protected readonly scheduleError = signal(false);

  /** Displays one page of technical progress for the same season and session.
   * @param page Requested page.
   */
  protected async showSchedule(page = 1): Promise<void> {
    const id = this.detail()?.id;
    if (!id || !this.owns() || !this.service.technical()) return;
    const token = ++this.scheduleToken;
    const current = () =>
      this.owns() &&
      this.service.technical() &&
      this.detail()?.id === id &&
      this.scheduleToken === token;
    this.scheduleLoading.set(true);
    this.scheduleError.set(false);
    try {
      const result = await this.service.technicalSchedule(id, page);
      if (current() && result.cropSeasonId === id) this.schedule.set(result);
    } catch {
      if (current()) this.scheduleError.set(true);
    } finally {
      if (current()) this.scheduleLoading.set(false);
    }
  }
  private discardResolve: ((accept: boolean) => void) | null = null;

  private readonly carePlanPanel = viewChild(CropSeasonCarePlan);
  private readonly stageReviewDialog = viewChild(CropSeasonStageReviewDialog);

  protected readonly registry = ROUTE_LINKS;
  protected readonly dateBounds = CROP_SEASON_DATE_BOUNDS;
  protected readonly skeletonRows = CROP_SEASON_SKELETON_ROWS;

  protected readonly routeId = signal('');
  protected readonly viewState = signal<CropSeasonDetailViewState>('loading');
  protected readonly detail = signal<CropSeasonDetailDto | null>(null);
  protected readonly loadFailure = signal<CropSeasonFailure | null>(null);
  protected readonly carePlanRefreshTick = signal(0);
  protected readonly stageReviewDialogVisible = signal(false);
  protected readonly phiModalOpen = signal(false);
  protected readonly expandedStageIds = signal<ReadonlySet<string>>(new Set());

  protected isStageExpanded(stageKey: string): boolean {
    return this.expandedStageIds().has(stageKey);
  }

  protected toggleStageExpanded(stageKey: string): void {
    this.expandedStageIds.update((current) => {
      const next = new Set(current);
      if (next.has(stageKey)) {
        next.delete(stageKey);
      } else {
        next.add(stageKey);
      }
      return next;
    });
  }

  // UC-048: Care plan application state
  protected readonly baselineLoading = signal(false);
  protected readonly baselineLoadError = signal<CropSeasonFailure | null>(null);
  protected readonly baselinePromptError = signal<string | null>(null);
  protected readonly carePlanPrompts = signal<ApplyCarePlanPromptModel | null>(null);
  protected readonly carePlanSubmitted = signal(false);
  protected readonly applyingCarePlan = signal(false);
  protected readonly applyFailure = signal<CropSeasonFailure | null>(null);
  protected readonly applyWarnings = signal<readonly string[]>([]);
  protected readonly pendingCareTaskIdsAfterWrite = signal<readonly string[]>([]);
  protected readonly conflictDismissed = signal(false);
  protected readonly discardVisible = signal(false);

  // UC-087: Season production summary state
  protected readonly summaryState = signal<ProductionSummaryViewState>('loading');
  protected readonly productionSummary = signal<SeasonProductionSummaryDto | null>(null);
  protected readonly productionPreview = signal<SeasonProductionSummaryPreviewDto | null>(null);
  protected readonly summaryError = signal<CropSeasonFailure | null>(null);
  protected readonly previewLoading = signal(false);
  protected readonly publishingSummary = signal(false);
  protected readonly publishConfirmVisible = signal(false);

  /**
   * Validator enforcing that a picked care-plan date falls inside `[detail.startDate, detail.endDate]`.
   *
   * @param control - Care plan DatePicker control.
   * @returns {ValidationErrors | null} `{ outOfSeasonBounds: true }` when outside season dates, else null.
   */
  private readonly seasonDateBoundsValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const value: unknown = control.value;
    if (!(value instanceof Date)) {
      return null;
    }
    const current = this.detail();
    return isDateWithinSeasonBounds(value, current?.startDate, current?.endDate)
      ? null
      : { outOfSeasonBounds: true };
  };

  protected oneTimeDatesGroup: CarePlanDateControlsGroup = this.fb.group<
    Record<string, FormControl<Date | null>>
  >({});
  protected expectedReviewDatesGroup: CarePlanDateControlsGroup = this.fb.group<
    Record<string, FormControl<Date | null>>
  >({});

  protected carePlanForm = this.fb.group({
    oneTimeDates: this.oneTimeDatesGroup,
    expectedReviewDates: this.expectedReviewDatesGroup,
  });

  /** Whether this crop season is currently eligible to apply a seasonal care plan (`!hasCarePlan && Active`). */
  protected readonly canApplyCarePlan = computed<boolean>(() => {
    const current = this.detail();
    return (
      this.service.technical() &&
      this.owns() &&
      current !== null &&
      current.hasCarePlan !== true &&
      current.status === 'Active'
    );
  });

  /** Sorted crop season stages for read-only display when `hasCarePlan === true`. */
  protected readonly sortedStages = computed<CropSeasonStageDto[]>(() =>
    sortCropSeasonStages(this.detail()?.stages),
  );

  /** Currently active seasonal stage eligible for `UC-050` stage review, if any. */
  protected readonly activeStage = computed<CropSeasonStageDto | null>(
    () => this.sortedStages().find((stage) => stage.status === 'Active') ?? null,
  );

  /** True when crop season is Active, has a care plan applied, and has an active stage to review (`UC-050`). */
  protected readonly canReviewActiveStage = computed<boolean>(() => {
    const current = this.detail();
    return (
      this.service.technical() &&
      this.owns() &&
      current !== null &&
      current.status === 'Active' &&
      current.hasCarePlan === true &&
      this.activeStage() !== null
    );
  });

  /** Query parameters deep-linking from crop season details to the seasonal care schedule timeline (`UC-051`). */
  protected readonly timelineQueryParams = computed<Record<string, string>>(() => {
    const params: Record<string, string> = { view: 'timeline' };
    const seasonId = this.detail()?.id ?? this.routeId();
    if (seasonId) {
      params['cropSeasonId'] = seasonId;
    }
    return params;
  });

  /** Latest `rowVersion` token preferring loaded `SeasonalCarePlanDetailDto` over cached `CropSeasonDetailDto`. */
  protected readonly carePlanRowVersion = computed<string | null>(
    () => this.carePlanPanel()?.getLatestRowVersion() ?? this.detail()?.rowVersion ?? null,
  );

  /** Lower calendar bound for `oneTimeDates` and `expectedReviewDates` DatePickers. */
  protected readonly seasonMinDate = computed<Date>(() => {
    return parseLocalDate(this.detail()?.startDate) ?? this.dateBounds.min;
  });

  /** Upper calendar bound for `oneTimeDates` and `expectedReviewDates` DatePickers. */
  protected readonly seasonMaxDate = computed<Date>(() => {
    const end = this.detail()?.endDate;
    return end ? (parseLocalDate(end) ?? this.dateBounds.max) : this.dateBounds.max;
  });

  /** Banner error message lines extracted from care plan application failure state. */
  protected readonly applyBannerErrors = computed<readonly string[]>(() => {
    const err = this.applyFailure();
    if (!err) {
      return [];
    }
    const items: string[] = [err.messageKey];
    for (const extra of err.unmappedErrors) {
      if (!items.includes(extra)) {
        items.push(extra);
      }
    }
    return items;
  });

  constructor() {
    /**
     * Prompts native browser unload confirmation when leaving while care-plan inputs have unsaved edits
     * or while a care-plan / production-summary write operation is in flight.
     *
     * @param event - Native browser beforeunload event.
     * @returns {void}
     */
    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (this.hasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.loadGeneration;
      this.discardResolve?.(false);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const nextId = params.get('id') ?? '';
      ++this.loadGeneration;
      this.routeId.set(nextId);
      this.resetAllStateForRouteChange();
      void this.loadCropSeasonData(nextId);
    });
  }

  /**
   * Checks whether this component instance still belongs to the authenticated OrchardOwner session.
   *
   * @returns {boolean} True when mounted under the original session epoch and owner role.
   */
  protected owns(): boolean {
    return (
      !this.destroyed &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.sessionEpoch() === this.initialEpoch &&
      (this.authService.currentRole() === 'OrchardOwner' ||
        this.authService.currentRole() === 'CooperativeRepresentative')
    );
  }

  /**
   * Resets care-plan and production-summary signals and reactive controls on route parameter change.
   *
   * @returns {void}
   */
  private resetAllStateForRouteChange(): void {
    this.loadFailure.set(null);
    this.detail.set(null);
    this.baselineLoading.set(false);
    this.baselineLoadError.set(null);
    this.baselinePromptError.set(null);
    this.carePlanPrompts.set(null);
    this.carePlanSubmitted.set(false);
    this.applyingCarePlan.set(false);
    this.applyFailure.set(null);
    this.applyWarnings.set([]);
    this.pendingCareTaskIdsAfterWrite.set([]);
    this.conflictDismissed.set(false);

    this.summaryState.set('loading');
    this.productionSummary.set(null);
    this.productionPreview.set(null);
    this.summaryError.set(null);
    this.previewLoading.set(false);
    this.publishingSummary.set(false);
    this.publishConfirmVisible.set(false);

    this.rebuildCarePlanForm(null);
  }

  /**
   * Rebuilds the dynamic `oneTimeDates` and `expectedReviewDates` FormGroups cleanly from prompts.
   *
   * @param prompts - Extracted baseline lifecycle prompts, or null for an empty clean form.
   * @returns {void}
   */
  private rebuildCarePlanForm(
    prompts: ApplyCarePlanPromptModel | null,
    preserveDraft = false,
  ): void {
    const draft = preserveDraft ? this.carePlanForm.getRawValue() : null;
    const oneTimeControls: Record<string, FormControl<Date | null>> = {};
    for (const action of prompts?.oneTimeActions ?? []) {
      oneTimeControls[action.id] = new FormControl<Date | null>(
        draft?.oneTimeDates[action.id] ?? null,
        {
          validators: [Validators.required, this.seasonDateBoundsValidator],
        },
      );
    }

    const reviewControls: Record<string, FormControl<Date | null>> = {};
    for (const stage of prompts?.seasonalStages ?? []) {
      reviewControls[stage.id] = new FormControl<Date | null>(
        draft?.expectedReviewDates[stage.id] ?? null,
        {
          validators: [this.seasonDateBoundsValidator],
        },
      );
    }

    this.oneTimeDatesGroup = this.fb.group(oneTimeControls);
    this.expectedReviewDatesGroup = this.fb.group(reviewControls);
    this.carePlanForm = this.fb.group({
      oneTimeDates: this.oneTimeDatesGroup,
      expectedReviewDates: this.expectedReviewDatesGroup,
    });
    this.carePlanForm.markAsPristine();
    this.carePlanForm.markAsUntouched();
    if (draft && Object.values(this.carePlanForm.getRawValue().oneTimeDates).some(Boolean)) {
      this.carePlanForm.markAsDirty();
    } else if (
      draft &&
      Object.values(this.carePlanForm.getRawValue().expectedReviewDates).some(Boolean)
    ) {
      this.carePlanForm.markAsDirty();
    }
  }

  /**
   * Loads crop season details and checks published production summary status with race-safe generation guards.
   *
   * @param id - Route crop season UUID.
   * @param options - Optional preservation flags during conflict/already-applied refresh.
   * @returns {Promise<void>} Completes once detail and summary status settle.
   */
  protected async loadCropSeasonData(
    id: string,
    options?: {
      readonly preserveApplyFailure?: boolean;
      readonly preserveWarnings?: boolean;
      readonly preservePlanDraft?: boolean;
    },
  ): Promise<void> {
    if (!this.owns()) {
      return;
    }

    if (!isRecordId(id)) {
      this.viewState.set('invalidId');
      return;
    }

    ++this.scheduleToken;
    this.schedule.set(null);
    this.scheduleLoading.set(false);
    this.scheduleError.set(false);
    const generation = this.loadGeneration;
    /**
     * Verifies that this async load still owns the mounted detail route and session.
     *
     * @returns {boolean} True when current.
     */
    const ownsLoad = (): boolean =>
      this.owns() && generation === this.loadGeneration && this.routeId() === id;

    this.viewState.set('loading');
    this.loadFailure.set(null);
    this.stageReviewDialogVisible.set(false);
    if (!options?.preserveApplyFailure) {
      this.applyFailure.set(null);
    }
    if (!options?.preserveWarnings) {
      this.applyWarnings.set([]);
    }

    const orchardId = await this.service.ensureOrchardReady(false, id);
    if (!ownsLoad()) {
      return;
    }

    if (!orchardId) {
      this.viewState.set('error');
      this.loadFailure.set({
        kind: this.service.orchardState() === 'noOrchard' ? 'orchardNotFound' : 'error',
        messageKey:
          this.service.orchardState() === 'noOrchard'
            ? 'No orchard assigned yet'
            : "Couldn't load your orchard",
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      });
      return;
    }

    const [detailResult, summaryResult] = await Promise.all([
      this.service.getById(id, ownsLoad),
      this.service.getPublishedProductionSummary(id, ownsLoad),
    ]);

    if (!ownsLoad()) {
      return;
    }

    if (!detailResult.ok) {
      if (detailResult.error.kind === 'discarded') {
        return;
      }
      this.loadFailure.set(detailResult.error);
      if (detailResult.error.kind === 'orchardNotFound') {
        this.viewState.set('orchardNotFound');
      } else if (detailResult.error.kind === 'notFound') {
        this.viewState.set('notFound');
      } else {
        this.viewState.set('error');
      }
      return;
    }

    const previous = this.detail();
    const preservePlanDraft =
      options?.preservePlanDraft === true &&
      previous?.id === detailResult.value.id &&
      previous?.baselineLifecycleId === detailResult.value.baselineLifecycleId;
    this.detail.set(detailResult.value);
    this.viewState.set('ready');
    this.applyPublishedSummaryResult(summaryResult);

    if (
      this.service.technical() &&
      detailResult.value.hasCarePlan !== true &&
      detailResult.value.status === 'Active'
    ) {
      void this.loadBaselineLifecycleForSeason(detailResult.value, generation, preservePlanDraft);
    } else {
      this.carePlanPrompts.set(null);
      this.rebuildCarePlanForm(null);
    }
  }

  /**
   * Loads the pinned baseline lifecycle template for an active crop season awaiting care plan application.
   *
   * @param season - Loaded crop season detail DTO.
   * @param generation - Route load generation token.
   * @returns {Promise<void>} Completes once baseline prompts are populated or error state is recorded.
   */
  private async loadBaselineLifecycleForSeason(
    season: CropSeasonDetailDto,
    generation: number,
    preservePlanDraft = false,
  ): Promise<void> {
    const baselineId = season.baselineLifecycleId;
    if (!baselineId || !isRecordId(baselineId)) {
      this.baselinePromptError.set('Baseline lifecycle template ID is missing.');
      return;
    }

    /**
     * Verifies ownership for baseline lifecycle fetch callbacks.
     *
     * @returns {boolean} True when mounted crop season and generation match.
     */
    const ownsBaseline = (): boolean =>
      this.owns() && generation === this.loadGeneration && this.routeId() === season.id;

    this.baselineLoading.set(true);
    this.baselineLoadError.set(null);
    this.baselinePromptError.set(null);

    try {
      const res = await this.service.getLifecycleById(baselineId, ownsBaseline);
      if (!ownsBaseline()) {
        return;
      }

      if (!res.ok) {
        if (res.error.kind !== 'discarded') {
          this.baselineLoadError.set(res.error);
        }
        return;
      }

      const extracted = extractApplyCarePlanPrompts(
        res.value,
        season.currentLifecycleStageId,
        season.initialSeasonalStageId,
      );
      if (!extracted.ok) {
        this.baselinePromptError.set(extracted.reasonKey);
        this.carePlanPrompts.set(null);
        this.rebuildCarePlanForm(null);
        return;
      }

      this.carePlanPrompts.set(extracted.value);
      this.carePlanSubmitted.set(false);
      this.rebuildCarePlanForm(extracted.value, preservePlanDraft);
    } finally {
      if (ownsBaseline()) {
        this.baselineLoading.set(false);
      }
    }
  }

  /**
   * Applies the result of `cropSeasonsGetPublishedSeasonProductionSummary` to UC-087 signals.
   * Treats `404 SeasonProductionSummary.NotFound` (`summaryNotFound`) as the normal `'unpublished'` state.
   *
   * @param result - Result returned by `CropSeasonService.getPublishedProductionSummary`.
   * @returns {void}
   */
  private applyPublishedSummaryResult(result: CropSeasonResult<SeasonProductionSummaryDto>): void {
    if (result.ok) {
      this.productionSummary.set(result.value);
      this.productionPreview.set(null);
      this.summaryError.set(null);
      this.summaryState.set('published');
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }

    if (result.error.kind === 'summaryNotFound') {
      this.productionSummary.set(null);
      this.summaryError.set(null);
      this.summaryState.set('unpublished');
      return;
    }

    this.productionSummary.set(null);
    this.summaryError.set(result.error);
    this.summaryState.set('error');
  }

  /**
   * Formats a backend calendar date string safely without timezone conversion.
   *
   * @param dateStr - Backend `YYYY-MM-DD` date string.
   * @returns {string} Formatted `dd/MM/yyyy` string or `'—'`.
   */
  protected formatCalendarDate(dateStr: string | null | undefined): string {
    return formatCropSeasonCalendarDate(dateStr);
  }

  /**
   * Resolves localized crop season status tag label and severity.
   *
   * @param status - Raw crop season status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Tag props.
   */
  protected seasonStatusTag(status: string | null | undefined) {
    return resolveCropSeasonStatusDisplay(status);
  }

  /**
   * Resolves localized crop season stage status tag label and severity.
   *
   * @param status - Raw stage status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Tag props.
   */
  protected stageStatusTag(status: string | null | undefined) {
    return resolveStageStatusDisplay(status);
  }

  /**
   * Resolves localized label key for an expected care recurrence rule.
   *
   * @param recurrence - Recurrence rule string.
   * @returns {string | null} Translation key when recurrence is present.
   */
  protected recurrenceLabel(recurrence: string | null | undefined): string | null {
    return resolveCareRecurrenceLabelKey(recurrence);
  }

  /**
   * Checks whether leaving this detail page risks losing unsaved care-plan draft dates,
   * active adjustment/review edits, or interrupting an active write request.
   *
   * @returns {boolean} True when route deactivation should request confirmation.
   */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      ((this.canApplyCarePlan() && (this.applyingCarePlan() || this.carePlanForm.dirty)) ||
        this.publishingSummary() ||
        (this.carePlanPanel()?.hasUnsavedChanges() ?? false) ||
        (this.stageReviewDialogVisible() &&
          (this.stageReviewDialog()?.hasUnsavedChanges() ?? false)))
    );
  }

  /**
   * Opens the discard confirmation modal when `dirtyNavigationGuard` triggers.
   *
   * @returns {Promise<boolean>} Resolves true to discard and leave, false to stay.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.applyingCarePlan() || this.publishingSummary()) {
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
   * @param accept - True to discard care-plan edits and navigate away.
   * @returns {void}
   */
  protected resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Retries loading the crop season detail page after an initial error.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    ++this.loadGeneration;
    void this.loadCropSeasonData(this.routeId());
  }

  /**
   * Retries loading the baseline lifecycle template inside the Apply Care Plan panel.
   *
   * @returns {void}
   */
  protected onRetryBaselineLifecycle(): void {
    const current = this.detail();
    if (current && this.canApplyCarePlan()) {
      void this.loadBaselineLifecycleForSeason(current, this.loadGeneration);
    }
  }

  /**
   * Reloads the latest crop season state after a `409 Common.ConcurrencyConflict` response.
   *
   * @returns {void}
   */
  protected reloadAfterConflict(): void {
    this.conflictDismissed.set(false);
    this.applyFailure.set(null);
    ++this.loadGeneration;
    void this.loadCropSeasonData(this.routeId(), { preservePlanDraft: true });
  }

  /**
   * Dismisses the concurrency conflict prompt while preserving draft date inputs.
   *
   * @returns {void}
   */
  protected keepDraftAfterConflict(): void {
    this.conflictDismissed.set(true);
    this.applyFailure.set(null);
  }

  /**
   * Clears server error state for a single `oneTimeDates` control after user editing.
   *
   * @param actionId - Care action UUID.
   * @returns {void}
   */
  protected clearOneTimeError(actionId: string): void {
    const current = this.applyFailure();
    if (!current || !Object.prototype.hasOwnProperty.call(current.oneTimeDateErrors, actionId)) {
      return;
    }
    const next = { ...current.oneTimeDateErrors };
    delete next[actionId];
    this.applyFailure.set({ ...current, oneTimeDateErrors: next });
  }

  /**
   * Clears server error state for a single `expectedReviewDates` control after user editing.
   *
   * @param stageId - Seasonal stage UUID.
   * @returns {void}
   */
  protected clearExpectedReviewError(stageId: string): void {
    const current = this.applyFailure();
    if (
      !current ||
      !Object.prototype.hasOwnProperty.call(current.expectedReviewDateErrors, stageId)
    ) {
      return;
    }
    const next = { ...current.expectedReviewDateErrors };
    delete next[stageId];
    this.applyFailure.set({ ...current, expectedReviewDateErrors: next });
  }

  /**
   * Evaluates whether a `oneTimeDates` control should show validation or server errors.
   *
   * @param actionId - Care action UUID.
   * @returns {boolean} True when error styling and `<p-message>` should render.
   */
  protected hasOneTimeError(actionId: string): boolean {
    if (this.getOneTimeError(actionId) !== null) {
      return true;
    }
    const ctrl = this.oneTimeDatesGroup.controls[actionId];
    return !!ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty || this.carePlanSubmitted());
  }

  /**
   * Resolves the localized English error key for a `oneTimeDates` DatePicker control.
   *
   * @param actionId - Care action UUID.
   * @returns {string | null} Localized translation key or null.
   */
  protected getOneTimeError(actionId: string): string | null {
    const serverMsg = this.applyFailure()?.oneTimeDateErrors[actionId];
    if (serverMsg) {
      return serverMsg;
    }
    const ctrl = this.oneTimeDatesGroup.controls[actionId];
    if (!ctrl || !ctrl.invalid || (!ctrl.touched && !ctrl.dirty && !this.carePlanSubmitted())) {
      return null;
    }
    if (ctrl.hasError('outOfSeasonBounds')) {
      return 'Date must fall within the crop season start and end dates.';
    }
    return 'Expected date is required for one-time care action.';
  }

  /**
   * Evaluates whether an `expectedReviewDates` control should show validation or server errors.
   *
   * @param stageId - Seasonal stage UUID.
   * @returns {boolean} True when error styling and `<p-message>` should render.
   */
  protected hasExpectedReviewError(stageId: string): boolean {
    if (this.getExpectedReviewError(stageId) !== null) {
      return true;
    }
    const ctrl = this.expectedReviewDatesGroup.controls[stageId];
    return !!ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty || this.carePlanSubmitted());
  }

  /**
   * Resolves the localized English error key for an `expectedReviewDates` DatePicker control.
   *
   * @param stageId - Seasonal stage UUID.
   * @returns {string | null} Localized translation key or null.
   */
  protected getExpectedReviewError(stageId: string): string | null {
    const serverMsg = this.applyFailure()?.expectedReviewDateErrors[stageId];
    if (serverMsg) {
      return serverMsg;
    }
    const ctrl = this.expectedReviewDatesGroup.controls[stageId];
    if (!ctrl || !ctrl.invalid || (!ctrl.touched && !ctrl.dirty && !this.carePlanSubmitted())) {
      return null;
    }
    return ctrl.hasError('outOfSeasonBounds')
      ? 'Date must fall within the crop season start and end dates.'
      : null;
  }

  /**
   * Computes `aria-describedby` referencing an active care-plan field error `<p-message>` ID.
   *
   * @param active - Whether the control currently displays an error.
   * @param errorId - Error DOM element ID.
   * @returns {string | null} `errorId` when active, else null.
   */
  protected describedByWhenActive(active: boolean, errorId: string): string | null {
    return active ? errorId : null;
  }

  /**
   * Validates and submits `POST /api/crop-seasons/{id}/care-plan` (`UC-048`),
   * renders any returned `warnings[]`, refreshes `detail` & `rowVersion`, and handles `409` conflicts.
   *
   * @returns {Promise<void>} Completes once care plan submission and detail refresh settle.
   */
  protected async submitApplyCarePlan(): Promise<void> {
    const current = this.detail();
    const prompts = this.carePlanPrompts();
    const id = this.routeId();
    if (
      !this.owns() ||
      !current ||
      !prompts ||
      !this.canApplyCarePlan() ||
      this.applyingCarePlan() ||
      !isRecordId(id)
    ) {
      return;
    }

    this.carePlanSubmitted.set(true);
    this.applyFailure.set(null);
    this.conflictDismissed.set(false);
    this.carePlanForm.markAllAsTouched();

    const rowVersion = current.rowVersion;
    if (!rowVersion || rowVersion.trim().length === 0) {
      this.applyFailure.set({
        kind: 'conflict',
        messageKey: 'Crop season concurrency token is missing. Reload the crop season.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      });
      return;
    }

    if (this.carePlanForm.invalid) {
      return;
    }

    const generation = this.loadGeneration;
    const orchardId = this.service.orchardId();
    /**
     * Checks ownership across async care-plan application and detail reload.
     *
     * @returns {boolean} True when current.
     */
    const ownsApply = (): boolean =>
      this.owns() &&
      generation === this.loadGeneration &&
      this.routeId() === id &&
      this.service.orchardId() === orchardId;

    this.applyingCarePlan.set(true);
    try {
      const raw = this.carePlanForm.getRawValue();
      const request = toApplySeasonalCarePlanRequest(
        rowVersion,
        raw.oneTimeDates,
        raw.expectedReviewDates,
      );
      const knownActionIds = prompts.oneTimeActions.map((a) => a.id);
      const knownStageIds = prompts.seasonalStages.map((s) => s.id);

      const res = await this.service.applyCarePlan(
        id,
        request,
        knownActionIds,
        knownStageIds,
        ownsApply,
      );
      if (!ownsApply()) {
        return;
      }

      if (!res.ok) {
        if (res.error.kind === 'discarded') {
          return;
        }

        if (!res.handledGlobally) {
          const key =
            res.error.kind === 'conflict' || res.error.kind === 'carePlanAlreadyApplied'
              ? 'Data conflict.'
              : res.error.unmappedErrors[0];
          if (key) this.modalToast.show({ key, owns: ownsApply });
        }
        if (res.error.kind === 'carePlanAlreadyApplied') {
          this.carePlanForm.markAsPristine();
          this.applyFailure.set(res.error);
          await this.refreshSeasonDetailOnly(id, generation);
          return;
        }
        this.applyFailure.set(res.error);
        return;
      }

      this.carePlanForm.markAsPristine();
      this.applyWarnings.set(res.value.warnings ?? []);
      this.applyFailure.set(null);
      this.pendingCareTaskIdsAfterWrite.set(
        (res.value.activeStage?.expectedCares ?? [])
          .map((care) => care.pendingCareTaskId)
          .filter(isValidUuid),
      );

      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Care plan applied'),
        detail: this.translate.instant('Seasonal care plan has been applied to this crop season.'),
      });

      await this.refreshSeasonDetailOnly(id, generation);
    } finally {
      if (ownsApply()) {
        this.applyingCarePlan.set(false);
      }
    }
  }

  /**
   * Reloads the season after its expected yield changed.
   *
   * @returns {Promise<void>} Completes once the refresh finishes or is discarded.
   */
  protected onExpectedYieldSaved(): Promise<void> {
    return this.refreshSeasonDetailOnly(this.routeId(), this.loadGeneration);
  }

  /**
   * Refreshes `cropSeasonsGetById` in place after care-plan application or `409 CarePlanAlreadyApplied`
   * while preserving warnings and production summary state.
   *
   * @param id - Crop season UUID.
   * @param generation - Route load generation token.
   * @returns {Promise<void>} Completes once refresh finishes or is discarded.
   */
  private async refreshSeasonDetailOnly(id: string, generation: number): Promise<void> {
    const orchardId = this.service.orchardId();
    /**
     * Checks ownership during in-place crop season detail refresh.
     *
     * @returns {boolean} True when current.
     */
    const ownsRefresh = (): boolean =>
      this.owns() &&
      generation === this.loadGeneration &&
      this.routeId() === id &&
      this.service.orchardId() === orchardId;

    const refreshed = await this.service.getById(id, ownsRefresh);
    if (!ownsRefresh()) {
      return;
    }
    if (refreshed.ok) {
      this.pendingCareTaskIdsAfterWrite.set([]);
      this.detail.set(refreshed.value);
      if (refreshed.value.hasCarePlan === true) {
        this.carePlanPrompts.set(null);
        this.rebuildCarePlanForm(null);
      }
    }
  }

  /**
   * Opens the stage review modal (`UC-050`) when the season is active, has a care plan, and has an active stage.
   *
   * @returns {void}
   */
  protected openStageReviewDialog(): void {
    if (this.canReviewActiveStage()) {
      this.stageReviewDialogVisible.set(true);
    }
  }

  /**
   * Closes the stage review modal without completing a stage review.
   *
   * @returns {void}
   */
  protected closeStageReviewDialog(): void {
    this.stageReviewDialogVisible.set(false);
  }

  /**
   * Refreshes `CropSeasonDetailDto` in place after an adjustment mutation or conflict reload inside `UC-049`.
   *
   * @returns {Promise<void>} Completes once season detail reload settles.
   */
  protected async onCarePlanMutated(): Promise<void> {
    const id = this.routeId();
    const generation = this.loadGeneration;
    if (!this.owns() || !isRecordId(id)) {
      return;
    }
    await this.refreshSeasonDetailOnly(id, generation);
  }

  /**
   * Handles stage review completion (`UC-050`) by closing the modal and reloading season details,
   * seasonal care plan overview, and adjustment history.
   *
   * @param result - Review receipt with any new care task IDs.
   * @returns {Promise<void>} Completes once post-review refreshes finish.
   */
  protected async onStageReviewCompleted(result: ReviewStageResponseDto): Promise<void> {
    const id = this.routeId();
    const generation = this.loadGeneration;
    if (!this.owns() || !isRecordId(id) || result.cropSeasonId !== id) {
      return;
    }
    this.stageReviewDialogVisible.set(false);
    this.pendingCareTaskIdsAfterWrite.set(
      (result.nextActivatedStage?.pendingCareTaskIds ?? []).filter(isValidUuid),
    );
    await this.refreshSeasonDetailOnly(id, generation);
    if (this.owns() && generation === this.loadGeneration && this.routeId() === id) {
      this.carePlanRefreshTick.update((count) => count + 1);
    }
  }

  /**
   * Reloads latest crop season and care plan state after `409 ConcurrencyConflict` in the stage review modal.
   *
   * @returns {Promise<void>} Completes once latest concurrency tokens are refreshed.
   */
  protected async onStageReviewReloadRequested(): Promise<void> {
    const id = this.routeId();
    const generation = this.loadGeneration;
    if (!this.owns() || !isRecordId(id)) {
      return;
    }
    await this.refreshSeasonDetailOnly(id, generation);
    if (this.owns() && generation === this.loadGeneration && this.routeId() === id) {
      this.carePlanRefreshTick.update((count) => count + 1);
    }
  }

  /**
   * Retries checking published season production summary status (`UC-087`).
   *
   * @returns {Promise<void>} Completes once status check settles.
   */
  protected async onRetryProductionSummary(): Promise<void> {
    const id = this.routeId();
    const generation = this.loadGeneration;
    if (!this.owns() || !isRecordId(id)) {
      return;
    }
    await this.reloadPublishedProductionSummary(id, generation);
  }

  /**
   * Fetches published season production summary status and updates UC-087 view state.
   *
   * @param id - Crop season UUID.
   * @param generation - Route load generation token.
   * @returns {Promise<void>} Completes once published status settles.
   */
  private async reloadPublishedProductionSummary(id: string, generation: number): Promise<void> {
    /**
     * Checks ownership during production summary status reload.
     *
     * @returns {boolean} True when current.
     */
    const ownsSummary = (): boolean =>
      this.owns() && generation === this.loadGeneration && this.routeId() === id;

    this.summaryState.set('loading');
    this.summaryError.set(null);

    const res = await this.service.getPublishedProductionSummary(id, ownsSummary);
    if (!ownsSummary()) {
      return;
    }
    this.applyPublishedSummaryResult(res);
  }

  /**
   * Requests a live preview of aggregated harvest yield and grades (`UC-087`).
   * Handles `SeasonProductionSummary.NoHarvestRecords` gracefully without crash or error toast.
   *
   * @returns {Promise<void>} Completes once preview settles.
   */
  protected async onPreviewProductionSummary(): Promise<void> {
    const id = this.routeId();
    const generation = this.loadGeneration;
    if (
      !this.owns() ||
      !isRecordId(id) ||
      this.previewLoading() ||
      this.publishingSummary() ||
      this.summaryState() !== 'unpublished'
    ) {
      return;
    }

    /**
     * Checks ownership across async production summary preview.
     *
     * @returns {boolean} True when current.
     */
    const ownsPreview = (): boolean =>
      this.owns() && generation === this.loadGeneration && this.routeId() === id;

    this.previewLoading.set(true);
    this.summaryError.set(null);
    try {
      const res = await this.service.getProductionSummaryPreview(id, ownsPreview);
      if (!ownsPreview()) {
        return;
      }

      if (res.ok) {
        this.productionPreview.set(res.value);
        return;
      }

      if (res.error.kind !== 'discarded') {
        this.productionPreview.set(null);
        this.summaryError.set(res.error);
      }
    } finally {
      if (this.owns()) {
        this.previewLoading.set(false);
      }
    }
  }

  /**
   * Opens the publish confirmation modal (`UC-087`).
   *
   * @returns {void}
   */
  protected onOpenPublishConfirm(): void {
    if (this.summaryState() === 'unpublished' && !this.publishingSummary()) {
      ++this.publishAttempt;
      this.publishConfirmVisible.set(true);
    }
  }

  /**
   * Closes the publish confirmation modal without publishing.
   *
   * @returns {void}
   */
  protected onCancelPublish(): void {
    if (!this.publishingSummary()) {
      ++this.publishAttempt;
      this.publishConfirmVisible.set(false);
    }
  }

  /**
   * Publishes the season production summary (`POST /api/crop-seasons/{cropSeasonId}/production-summary/publish`).
   * On `409 SeasonProductionSummary.AlreadyPublished`, reloads the published summary cleanly.
   *
   * @returns {Promise<void>} Completes once publish and optional reload settle.
   */
  protected async onConfirmPublish(): Promise<void> {
    const id = this.routeId();
    const generation = this.loadGeneration;
    if (
      !this.owns() ||
      this.detail()?.status === 'Cancelled' ||
      !isRecordId(id) ||
      this.publishingSummary()
    ) {
      return;
    }
    const attempt = ++this.publishAttempt;
    const orchardId = this.service.orchardId();

    /**
     * Checks ownership across async production summary publication.
     *
     * @returns {boolean} True when current.
     */
    const ownsPublish = (): boolean =>
      this.owns() &&
      generation === this.loadGeneration &&
      this.routeId() === id &&
      orchardId === this.service.orchardId() &&
      attempt === this.publishAttempt;

    this.publishingSummary.set(true);
    this.summaryError.set(null);
    try {
      const res = await this.service.publishProductionSummary(id, ownsPublish);
      if (!ownsPublish()) {
        return;
      }

      this.publishConfirmVisible.set(false);

      if (res.ok) {
        this.productionSummary.set(res.value);
        this.productionPreview.set(null);
        this.summaryError.set(null);
        this.summaryState.set('published');
        this.messageService.add({
          severity: 'success',
          summary: this.translate.instant('Production summary published'),
          detail: this.translate.instant(
            'The official season production summary has been published.',
          ),
        });
        return;
      }

      if (res.error.kind === 'discarded') {
        return;
      }

      if (res.error.kind === 'alreadyPublished') {
        this.messageService.add({
          severity: 'info',
          summary: this.translate.instant('Already published'),
          detail: this.translate.instant(res.error.messageKey),
        });
        await this.reloadPublishedProductionSummary(id, generation);
        return;
      }

      if (res.error.uncertain) {
        this.summaryError.set(res.error);
      } else if (!res.handledGlobally) {
        this.modalToast.show({
          key: res.error.messageKey,
          traceId: res.error.traceId,
          owns: ownsPublish,
        });
      }
    } finally {
      if (this.owns()) {
        this.publishingSummary.set(false);
      }
    }
  }
}
