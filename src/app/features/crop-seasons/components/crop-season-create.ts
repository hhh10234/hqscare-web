import { CropSeasonDetailResponse } from '@api/models/crop-season-detail-response';
import { LOAD_VARIETY_LIFECYCLE_DETAIL } from '@core/crop-seasons/embedded/season-feature-loaders';
import { DatePipe, DOCUMENT, NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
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
  OnInit,
  output,
  signal,
  SimpleChanges,
  viewChild,
  Type,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { CreateCropSeasonResponse as CreateCropSeasonResponseDto } from '@api/models/create-crop-season-response';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { trackModalSubmitFocus } from '@core/notifications/modal-submit-focus';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import {
  CROP_SEASON_DATE_BOUNDS,
  CROP_SEASON_LIMITS,
} from '@core/crop-seasons/constants/crop-season.constants';
import {
  CropSeasonFailure,
  LifecycleStageOption,
  SeasonalStageOption,
  ZoneLookupOption,
} from '@core/crop-seasons/models/crop-season.model';
import {
  EMBEDDED_VARIETY_LIFECYCLE_MODAL,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { CropSeasonService } from '../services/crop-season.service';
import {
  extractGrowthStageOptions,
  extractSeasonalStageOptions,
  isDateWithinSeasonBounds,
  isEndDateOnOrAfterStart,
  toCreateCropSeasonCommand,
} from '@core/crop-seasons/utils/crop-season.util';
import { requiredTrimmedValidator } from '@core/variety-lifecycles/utils/variety-lifecycle.util';

type SeasonDateField = 'startDate' | 'endDate';
type SeasonDateValue = Date | string | null;

type CreateFormField =
  | 'seasonName'
  | 'zoneId'
  | 'varietyId'
  | 'currentLifecycleStageId'
  | 'initialSeasonalStageId'
  | SeasonDateField;

/**
 * Validates the parsed date against the supported calendar bounds.
 *
 * @param control - The date control, which keeps unparsed input as a string.
 * @returns {ValidationErrors | null} The date format or range error, if any.
 */
function validateSeasonDate(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (value === null) return null;
  if (!(value instanceof Date) || !formatLocalDate(value)) return { dateFormat: true };

  return isDateWithinSeasonBounds(
    value,
    formatLocalDate(CROP_SEASON_DATE_BOUNDS.min),
    formatLocalDate(CROP_SEASON_DATE_BOUNDS.max),
  )
    ? null
    : { dateRange: true };
}

/**
 * Create page for starting a new orchard crop season (`UC-047`) with cascading
 * `varietyId -> baselineLifecycleId -> currentLifecycleStageId -> initialSeasonalStageId`
 * selection, `CalendarDate` validation, and `dirtyNavigationGuard` support.
 */
@Component({
  selector: 'app-crop-season-create',
  imports: [
    DatePipe,
    NgTemplateOutlet,
    NgComponentOutlet,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Select,
    Skeleton,
    Tag,
    AppFormLabelComponent,
  ],
  templateUrl: './crop-season-create.html',
  styleUrl: './crop-season-create.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonCreate implements OnChanges, OnInit, HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly service = inject(CropSeasonService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly modalToast = inject(ModalActionToastService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly embeddedProtocolInjector = Injector.create({
    providers: [{ provide: EMBEDDED_VARIETY_LIFECYCLE_MODAL, useValue: true }],
    parent: this.injector,
  });

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private lifecycleLookupToken = 0;
  private submissionToken = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;
  private protocolUpdatedInModal = false;

  protected readonly limits = CROP_SEASON_LIMITS;
  protected readonly openingDay = computed(
    () => parseLocalDate(this.service.choices()?.today ?? '') ?? undefined,
  );
  protected readonly dateBounds = CROP_SEASON_DATE_BOUNDS;

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly savedSuccessfully = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly failure = signal<CropSeasonFailure | null>(null);
  private readonly maskedProtocolSelection = computed(
    () => this.failure()?.errorCode === API_ERROR_CODES.VarietyLifecycle_NotFound,
  );
  protected readonly protocolReloadRequired = computed(
    () => this.maskedProtocolSelection() || this.failure()?.kind === 'conflict',
  );

  /** The host provides the latest persisted setup and row version. */
  readonly editSeason = input<CropSeasonDetailResponse | null>(null);
  readonly reloading = input(false);
  readonly updated = output<void>();
  readonly reloadRequested = output<void>();
  protected readonly stale = signal(false);
  readonly busy = this.saving.asReadonly();
  /** Hides the standalone header when the caller owns the dialog. */
  readonly embeddedModal = input(false);
  /** Optional variety UUID prefill when launched from a protocol detail modal flow. */
  readonly prefillVarietyId = input<string | null>(null);
  readonly prefillOrchardId = input<string | null>(null);
  readonly prefillLifecycleId = input<string | null>(null);
  /** Emitted with the created crop season response when hosted inside a modal dialog. */
  readonly completed = output<CreateCropSeasonResponseDto>();
  /** Emitted when the user cancels creation inside a modal dialog. */
  readonly cancelled = output<void>();

  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly varietySelect = viewChild<Select>('varietySelect');
  private readonly growthStageSelect = viewChild<Select>('growthStageSelect');
  private readonly seasonalStageSelect = viewChild<Select>('seasonalStageSelect');
  private readonly submitButton = viewChild<Button, ElementRef<HTMLElement>>('submitButton', {
    read: ElementRef,
  });

  private readonly loadedBaseline = signal<{
    orchardId: string;
    protocol: VarietyLifecycleDetailDto;
  } | null>(null);
  protected readonly baselineLifecycle = computed(() => {
    const baseline = this.loadedBaseline();
    return baseline &&
      baseline.orchardId === this.service.orchardId() &&
      !this.maskedProtocolSelection()
      ? baseline.protocol
      : null;
  });
  protected readonly lifecycleLoading = signal(false);
  protected readonly lifecycleNotFoundVarietyId = signal<string | null>(null);
  protected readonly lifecycleError = signal<CropSeasonFailure | null>(null);
  protected readonly selectedVarietyId = signal<string | null>(null);
  protected readonly selectedGrowthStageId = signal<string | null>(null);
  protected readonly startDateDraft = signal<Date | null>(null);
  protected readonly protocolDetailModalId = signal<string | null>(null);
  protected readonly protocolDetailComponent = signal<Type<unknown> | null>(null);

  protected readonly onProtocolModalUpdated = (): void => {
    this.protocolUpdatedInModal = true;
  };

  /**
   * Lazily loads the protocol detail and opens it inside a modal.
   *
   * @param id - Target lifecycle template UUID.
   * @returns {Promise<void>} Completes once the component chunk loads and modal opens.
   */
  protected async openProtocolDetailModal(id: string): Promise<void> {
    if (!isRecordId(id)) {
      return;
    }
    if (this.protocolDetailComponent() === null) {
      const component = await this.injector.get(LOAD_VARIETY_LIFECYCLE_DETAIL)();
      if (this.destroyed) {
        return;
      }
      this.protocolDetailComponent.set(component);
    }
    this.protocolUpdatedInModal = false;
    this.protocolDetailModalId.set(id);
  }

  /**
   * Closes the protocol detail modal and refreshes baseline adoption status if edited/acknowledged.
   *
   * @returns {void}
   */
  protected closeProtocolDetailModal(): void {
    this.protocolDetailModalId.set(null);
    if (this.protocolUpdatedInModal) {
      this.protocolUpdatedInModal = false;
      const vid = this.selectedVarietyId();
      if (vid && isRecordId(vid)) {
        void this.lookupBaselineLifecycle(vid);
      }
    }
  }

  /**
   * Validates the optional end date and compares it with a valid start date.
   *
   * @param control - End date reactive form control.
   * @returns {ValidationErrors | null} The date format, range or order error, if any.
   */
  private readonly endDateAfterStartValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const dateError = validateSeasonDate(control);
    const endValue: unknown = control.value;
    if (dateError || !(endValue instanceof Date)) return dateError;

    const start = this.form.controls.startDate;
    const startValue = start.valid && start.value instanceof Date ? start.value : null;
    return isEndDateOnOrAfterStart(startValue, endValue) ? null : { invalidDates: true };
  };

  protected readonly form = this.fb.group({
    seasonName: this.fb.control('', [
      requiredTrimmedValidator,
      Validators.maxLength(CROP_SEASON_LIMITS.seasonNameMaxLength),
    ]),
    zoneId: new FormControl<string | null>(null, { validators: [Validators.required] }),
    varietyId: new FormControl<string | null>(null, { validators: [Validators.required] }),
    currentLifecycleStageId: new FormControl<string | null>(null, {
      validators: [Validators.required],
    }),
    initialSeasonalStageId: new FormControl<string | null>(null, {
      validators: [Validators.required],
    }),
    startDate: new FormControl<SeasonDateValue>(null, {
      validators: [
        Validators.required,
        validateSeasonDate,
        (control) => {
          const day = this.service.choices()?.today;
          return !this.editSeason() &&
            day &&
            control.value instanceof Date &&
            formatLocalDate(control.value) !== day
            ? { openingDay: true }
            : null;
        },
      ],
    }),
    endDate: new FormControl<SeasonDateValue>(null, {
      validators: [this.endDateAfterStartValidator],
    }),
  });

  /** Selected stage for schedule preview. */
  protected readonly initialId = toSignal(this.form.controls.initialSeasonalStageId.valueChanges);
  protected readonly firstStage = computed(() =>
    this.baselineLifecycle()
      ?.stages?.find((l) => l.id === this.selectedGrowthStageId())
      ?.seasonalStages?.find((s) => s.id === this.initialId()),
  );
  protected readonly dates = signal<Record<string, string>>({});
  protected readonly reviews = signal<Record<string, string>>({});
  protected readonly estimate = signal({ kg: 0, from: '', to: '' });
  private readonly requestId = crypto.randomUUID();
  protected readonly selectedZoneId = toSignal(this.form.controls.zoneId.valueChanges, {
    initialValue: this.form.controls.zoneId.value,
  });

  /**
   * Updates `zoneId` when picked from the map modal, marking the field touched/dirty and clearing errors.
   *
   * @param zoneId - Selected zone UUID or null.
   */
  protected onZonePickedFromMap(zoneId: string | null): void {
    this.form.controls.zoneId.setValue(zoneId);
    this.form.controls.zoneId.markAsDirty();
    this.form.controls.zoneId.markAsTouched();
    this.clearFieldError('zoneId');
  }

  /** Active baseline lifecycle UUID resolved from `varietyLifecyclesGetCurrentByVariety`. */
  protected readonly baselineLifecycleId = computed<string | null>(() => {
    const id = this.baselineLifecycle()?.id;
    return typeof id === 'string' && isRecordId(id) ? id : null;
  });

  /** Mutable zone options array compatible with PrimeNG Select `[options]`. */
  protected readonly zoneOptions = computed<ZoneLookupOption[]>(() => {
    const options = [...this.service.zones().options];
    const season = this.editSeason();
    if (season?.zoneId && season.zoneName && !options.some(({ id }) => id === season.zoneId)) {
      options.push({ id: season.zoneId, name: season.zoneName, label: season.zoneName });
    }
    return options;
  });

  /** Mutable variety options array compatible with PrimeNG Select `[options]`. */
  protected readonly varietyOptions = computed<VarietyLookupOption[]>(() => {
    const options = this.service
      .varieties()
      .options.filter((v) =>
        this.service
          .choices()
          ?.plants.some((p) => p.zoneId === this.selectedZoneId() && p.varietyId === v.id),
      );
    const season = this.editSeason();
    if (
      season?.varietyId &&
      season.varietyName &&
      !options.some(({ id }) => id === season.varietyId)
    ) {
      options.push({
        id: season.varietyId,
        name: season.varietyName,
        label: season.varietyName,
        fruitTypeName: '',
      });
    }
    return options;
  });

  /** Growth stage options extracted from the selected variety's active baseline lifecycle. */
  protected readonly growthStageOptions = computed<LifecycleStageOption[]>(() =>
    extractGrowthStageOptions(this.baselineLifecycle()),
  );

  /** Seasonal stage options filtered strictly to the chosen growth stage. */
  protected readonly seasonalStageOptions = computed<SeasonalStageOption[]>(() =>
    extractSeasonalStageOptions(this.baselineLifecycle(), this.selectedGrowthStageId()),
  );

  protected readonly showGrowthStage = computed(() => !!this.baselineLifecycleId());
  protected readonly showSeasonalStage = computed(() =>
    this.growthStageOptions().some(({ id }) => id === this.selectedGrowthStageId()),
  );

  /** Lower selectable bound for optional end date DatePicker matching selected startDate. */
  protected readonly endDateMinDate = computed<Date>(
    () => this.startDateDraft() ?? this.dateBounds.min,
  );

  protected readonly actionToastOwned = signal(false);
  private draftRevision = 0;

  /** Banner error message lines derived from server submission failure. */
  protected readonly bannerErrors = computed<readonly string[]>(() => {
    const err = this.failure();
    if (!err) {
      return [];
    }
    const items: string[] = [err.messageKey];
    const hiddenErrors = Object.entries(err.fieldErrors)
      .filter(([field]) => !this.isVisibleField(field))
      .map(([, message]) => message);
    for (const extra of [...err.unmappedErrors, ...hiddenErrors]) {
      if (!items.includes(extra)) {
        items.push(extra);
      }
    }
    return items;
  });

  /**
   * Checks whether a server path can be shown by a control in this draft.
   * @param field - Exact validation path.
   * @returns Whether an enabled control is rendered for the path.
   */
  private isVisibleField(field: string): boolean {
    if (field === 'currentLifecycleStageId' && !this.showGrowthStage()) return false;
    if (field === 'initialSeasonalStageId' && !this.showSeasonalStage()) return false;
    return this.form.get([field])?.enabled === true;
  }

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.draftRevision++);
    /**
     * Prompts native browser unload confirmation when unsaved crop season draft edits exist.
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
      ++this.lifecycleLookupToken;
      this.discardResolve?.(false);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    });
  }

  /**
   * Bootstraps owner orchard context and loads orchard zones and active varieties.
   *
   * @returns {void}
   */
  ngOnInit(): void {
    const season = this.editSeason();
    if (season) {
      const startDate = parseLocalDate(season.startDate);
      this.form.reset({
        seasonName: season.seasonName ?? '',
        zoneId: season.zoneId ?? null,
        varietyId: season.varietyId ?? null,
        currentLifecycleStageId: season.currentLifecycleStageId ?? null,
        initialSeasonalStageId: season.initialSeasonalStageId ?? null,
        startDate,
        endDate: parseLocalDate(season.endDate),
      });
      this.selectedVarietyId.set(season.varietyId ?? null);
      this.selectedGrowthStageId.set(season.currentLifecycleStageId ?? null);
      this.startDateDraft.set(startDate);
    }
    if (season && this.service.orchardState() === 'ready') {
      void Promise.all([this.service.ensureZones(), this.service.ensureVarieties()]);
      if (season.varietyId) void this.lookupBaselineLifecycle(season.varietyId);
    } else {
      void this.initializePage();
    }
  }

  /** Reconciles fresh season permissions and the persisted pin with an open draft. */
  ngOnChanges(changes: SimpleChanges<CropSeasonCreate>): void {
    const season = this.editSeason();
    const previous = changes.editSeason?.previousValue;
    if (!season || !previous || season.id !== previous.id || !this.owns()) return;

    this.stale.set(false);
    this.failure.set(null);
    const changedPin = season.baselineLifecycleId !== previous.baselineLifecycleId;
    const draftBaseline = this.baselineLifecycleId();
    if (changedPin) {
      this.loadedBaseline.set(null);
      this.selectedVarietyId.set(season.varietyId ?? null);
      this.selectedGrowthStageId.set(null);
      this.form.patchValue(
        {
          varietyId: season.varietyId ?? null,
          currentLifecycleStageId: null,
          initialSeasonalStageId: null,
        },
        { emitEvent: false },
      );
    }

    const varietyId = this.selectedVarietyId();
    if (varietyId) {
      void this.lookupBaselineLifecycle(
        varietyId,
        !changedPin && !!draftBaseline && draftBaseline !== previous.baselineLifecycleId,
      );
    }
  }

  /** Keeps a valid name draft if a linked record has locked the setup since it was opened. */
  draftSeasonName(): string | null {
    const name = this.form.controls.seasonName;
    return name.dirty && name.valid ? name.value : null;
  }

  /**
   * Checks whether async operations still belong to the mounted component, session epoch, and owner role.
   *
   * @returns {boolean} True when this component still owns the current session.
   */
  private owns(): boolean {
    return (
      !this.destroyed &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.sessionEpoch() === this.initialEpoch &&
      this.authService.currentRole() === 'CooperativeRepresentative'
    );
  }

  /**
   * Initializes orchard context followed by parallel zone and variety lookups.
   *
   * @returns {Promise<void>} Completes once bootstrap and initial lookups settle.
   */
  protected async initializePage(): Promise<void> {
    const prefill = this.prefillOrchardId();
    const orchardId =
      prefill && this.service.technical()
        ? await this.service.selectOrchard(prefill, false)
        : await this.service.ensureOrchardReady();
    if (!this.owns() || !orchardId) {
      return;
    }
    await Promise.all([this.service.ensureZones(), this.service.ensureVarieties()]);
    const varietyId = this.editSeason()?.varietyId;
    if (varietyId && this.service.orchardId() === orchardId) {
      await this.lookupBaselineLifecycle(varietyId);
    }
    if (!this.editSeason()) {
      this.form.controls.startDate.setValue(parseLocalDate(this.service.choices()?.today ?? ''));
      this.onDateChanged('startDate');
    }
  }

  /** Applies the variety supplied by the host when it is valid. */
  protected zoneChanged(): void {
    this.clearFieldError('zoneId');
    this.form.controls.varietyId.reset(null);
    this.onVarietyChanged(null);
    this.dates.set({});
    this.reviews.set({});
    this.applyVarietyPrefill();
  }

  /** Clears every dependent field before loading the new selection.
   * @param id Selected orchard identifier.
   */
  protected async changeOrchard(id: string): Promise<void> {
    this.form.reset();
    this.onVarietyChanged(null);
    this.dates.set({});
    this.reviews.set({});
    this.estimate.set({ kg: 0, from: '', to: '' });
    this.failure.set(null);
    if (await this.service.selectOrchard(id, false)) {
      this.form.controls.startDate.setValue(parseLocalDate(this.service.choices()?.today ?? ''));
      this.onDateChanged('startDate');
    }
  }

  /** Sets a preview date for a single obligation or review.
   * @param id Stage or action identifier.
   * @param date Vietnam calendar date.
   * @param review Whether the target is a review.
   */
  protected setDate(id: string, date: string, review = false): void {
    this.form.markAsDirty();
    (review ? this.reviews : this.dates).update((values) => ({ ...values, [id]: date }));
  }

  /** Selects the prefilled variety when present in the chosen zone. */
  private applyVarietyPrefill(): void {
    const preselectedVarietyId = (this.prefillVarietyId() ?? '').trim();
    if (
      !preselectedVarietyId ||
      !isRecordId(preselectedVarietyId) ||
      this.form.controls.varietyId.value ||
      !this.varietyOptions().some((option) => option.id === preselectedVarietyId)
    ) {
      return;
    }
    this.form.controls.varietyId.setValue(preselectedVarietyId, { emitEvent: false });
    this.form.controls.varietyId.markAsPristine();
    this.onVarietyChanged(preselectedVarietyId);
  }

  /**
   * Retries orchard context initialization after a bootstrap error.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.retryContextAndLookups();
  }

  /**
   * Retries orchard context initialization and reloads zone and variety lookups when ready.
   *
   * @returns {Promise<void>} Completes once retry settles.
   */
  private async retryContextAndLookups(): Promise<void> {
    const orchardId = await this.service.ensureOrchardReady(true);
    if (!this.owns() || !orchardId) {
      return;
    }
    await Promise.all([this.service.ensureZones(), this.service.ensureVarieties()]);
    const varietyId = this.selectedVarietyId();
    if (varietyId && this.service.orchardId() === orchardId) {
      await this.lookupBaselineLifecycle(varietyId);
    }
    if (!this.editSeason()) {
      this.form.controls.startDate.setValue(parseLocalDate(this.service.choices()?.today ?? ''));
      this.onDateChanged('startDate');
    }
  }

  /**
   * Retries loading orchard zones after a failed lookup.
   *
   * @returns {void}
   */
  protected onRetryZones(): void {
    void this.service.reloadZones();
  }

  /**
   * Retries loading active varieties after a failed lookup.
   *
   * @returns {void}
   */
  protected onRetryVarieties(): void {
    void this.service.reloadVarieties().then(() => {
      if (this.owns() && !this.editSeason()) this.applyVarietyPrefill();
    });
  }

  /**
   * Retries looking up the active baseline lifecycle for the currently selected variety.
   *
   * @returns {void}
   */
  protected onRetryBaselineLifecycle(): void {
    const varietyId = this.selectedVarietyId();
    if (varietyId && isRecordId(varietyId)) {
      void this.lookupBaselineLifecycle(varietyId);
    }
  }

  protected useCurrentProtocol(): void {
    const varietyId = this.selectedVarietyId();
    if (varietyId && this.editSeason()?.canEditSetup === true && !this.saving()) {
      void this.lookupBaselineLifecycle(varietyId, true);
    }
  }

  /**
   * Determines whether leaving this page risks losing unsaved draft input or an active creation request.
   *
   * @returns {boolean} True when route deactivation should request confirmation.
   */
  hasUnsavedChanges(): boolean {
    return this.owns() && !this.savedSuccessfully() && (this.saving() || this.form.dirty);
  }

  /**
   * Opens the discard confirmation dialog before allowing route deactivation.
   *
   * @returns {Promise<boolean>} Resolves true to discard and leave, false to stay.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.saving()) {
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
   * @param accept - True to discard draft edits and navigate away.
   * @returns {void}
   */
  protected resolveDiscard(accept: boolean): void {
    if (accept) ++this.submissionToken;
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Handles embedded modal Cancel clicks, confirming unsaved changes if the draft is dirty.
   *
   * @returns {Promise<void>} Completes once discard check settles.
   */
  async onCancelClick(): Promise<void> {
    if (
      this.saving() ||
      this.reloading() ||
      this.discardVisible() ||
      this.protocolDetailModalId()
    ) {
      return;
    }
    if (!this.hasUnsavedChanges() || (await this.confirmDiscardChanges())) {
      ++this.submissionToken;
      this.form.markAsPristine();
      this.cancelled.emit();
    }
  }

  /**
   * Handles variety selection changes, resets cascading stage controls, and fetches
   * the variety's active baseline lifecycle template (`varietyLifecyclesGetCurrentByVariety`).
   *
   * @param value - Selected variety UUID or null when cleared.
   * @returns {void}
   */
  protected onVarietyChanged(value: unknown): void {
    const normalized = typeof value === 'string' && isRecordId(value) ? value : null;
    if (normalized === this.selectedVarietyId()) return;
    const restoreFocus =
      this.growthStageSelect()?.overlayVisible ||
      this.seasonalStageSelect()?.overlayVisible ||
      this.element.nativeElement
        .querySelector('#create-growth-stage-fields')
        ?.contains(this.document.activeElement) ||
      this.element.nativeElement
        .querySelector('#create-seasonal-stage-fields')
        ?.contains(this.document.activeElement);
    this.growthStageSelect()?.hide();
    this.seasonalStageSelect()?.hide();
    if (restoreFocus) this.varietySelect()?.focus();
    this.dates.set({});
    this.reviews.set({});
    this.selectedVarietyId.set(normalized);
    this.selectedGrowthStageId.set(null);
    this.loadedBaseline.set(null);
    this.lifecycleNotFoundVarietyId.set(null);
    this.lifecycleError.set(null);

    this.form.controls.currentLifecycleStageId.reset(null, { emitEvent: false });
    this.form.controls.initialSeasonalStageId.reset(null);

    this.clearFieldError('varietyId');
    this.clearFieldError('currentLifecycleStageId');
    this.clearFieldError('initialSeasonalStageId');

    ++this.lifecycleLookupToken;
    if (normalized) {
      void this.lookupBaselineLifecycle(normalized);
    } else {
      this.lifecycleLoading.set(false);
    }
  }

  /**
   * Looks up the active lifecycle template for `varietyId` with token and session race safety.
   *
   * @param varietyId - Selected variety UUID.
   * @returns {Promise<void>} Completes once lifecycle state or missing-template guidance updates.
   */
  private async lookupBaselineLifecycle(varietyId: string, selectCurrent = false): Promise<void> {
    const orchardId = this.service.orchardId();
    if (!this.owns() || !orchardId) {
      return;
    }

    const token = ++this.lifecycleLookupToken;
    this.lifecycleLoading.set(true);
    this.lifecycleNotFoundVarietyId.set(null);
    this.lifecycleError.set(null);

    try {
      const original = this.editSeason();
      const pinned =
        !selectCurrent && original?.varietyId === varietyId ? original.baselineLifecycleId : null;
      /** @returns {boolean} Whether this lookup still owns the stage options. */
      const current = (): boolean =>
        this.owns() &&
        token === this.lifecycleLookupToken &&
        this.service.orchardId() === orchardId;
      const result = pinned
        ? await this.service.getLifecycleById(pinned, current)
        : await this.service.getCurrentLifecycleByVariety(varietyId, current);
      if (!current()) {
        return;
      }

      if (result.ok) {
        if (
          pinned
            ? result.value.id === pinned
            : result.value.canSelectForNewSeason === true &&
              (!this.prefillLifecycleId() || this.prefillLifecycleId() === result.value.id)
        ) {
          const previous = this.loadedBaseline();
          const changedBaseline =
            previous?.orchardId === orchardId && previous.protocol.id !== result.value.id;
          if (this.protocolReloadRequired()) this.failure.set(null);
          this.loadedBaseline.set({ orchardId, protocol: result.value });
          const growthId = this.selectedGrowthStageId();
          if (changedBaseline || (growthId && !this.showSeasonalStage())) {
            this.form.controls.currentLifecycleStageId.reset(null, { emitEvent: false });
            this.onGrowthStageChanged(null);
            this.form.controls.initialSeasonalStageId.reset(null);
            if (selectCurrent) this.form.markAsDirty();
          } else {
            const seasonal = this.form.controls.initialSeasonalStageId;
            if (
              seasonal.value &&
              !this.seasonalStageOptions().some(({ id }) => id === seasonal.value)
            ) {
              this.seasonalStageSelect()?.hide();
              seasonal.reset(null, { emitEvent: false });
              this.clearFieldError('initialSeasonalStageId');
            }
          }
        } else {
          this.loadedBaseline.set(null);
          this.lifecycleNotFoundVarietyId.set(varietyId);
        }
        return;
      }

      if (result.error.kind === 'discarded') {
        return;
      }

      if (result.error.kind === 'notFound') {
        this.loadedBaseline.set(null);
        this.lifecycleNotFoundVarietyId.set(varietyId);
        return;
      }

      this.lifecycleError.set(result.error);
    } finally {
      if (this.owns() && token === this.lifecycleLookupToken) {
        this.lifecycleLoading.set(false);
      }
    }
  }

  /**
   * Handles growth stage selection changes and clears any prior `initialSeasonalStageId`
   * so seasonal stage options stay strictly scoped to the selected growth stage.
   *
   * @param value - Selected growth stage UUID or null.
   * @returns {void}
   */
  protected onGrowthStageChanged(value: unknown): void {
    const normalized = typeof value === 'string' && value.length > 0 ? value : null;
    if (normalized === this.selectedGrowthStageId()) return;
    const restoreFocus =
      this.seasonalStageSelect()?.overlayVisible ||
      this.element.nativeElement
        .querySelector('#create-seasonal-stage-fields')
        ?.contains(this.document.activeElement);
    this.seasonalStageSelect()?.hide();
    if (restoreFocus) this.growthStageSelect()?.focus();
    this.dates.set({});
    this.reviews.set({});
    this.selectedGrowthStageId.set(normalized);
    this.form.controls.initialSeasonalStageId.reset(null);
    this.clearFieldError('currentLifecycleStageId');
    this.clearFieldError('initialSeasonalStageId');
  }

  /**
   * Reads native input, including paste, before submission can use the field value.
   * Keeps unparsed text visible in the picker and invalid in the form.
   *
   * @param field - Date field receiving the edit.
   * @param event - Native input event bubbling from the date picker's text box.
   */
  protected onDateInput(field: SeasonDateField, event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;

    const text = event.target.value;
    const parts = text.split('/');
    const parsedDate = parts.length === 3 ? parseLocalDate(parts.reverse().join('-')) : null;
    const value = parsedDate ?? (text || null);
    const control = this.form.controls[field];
    control.markAsDirty();
    control.setValue(value, { emitModelToViewChange: typeof value !== 'string' });
    this.onDateChanged(field);
  }

  /**
   * Clears stale server errors and refreshes the end date when the start date changes.
   *
   * @param field - Date field edited, selected or cleared.
   */
  protected onDateChanged(field: SeasonDateField): void {
    this.clearFieldError(field);
    if (field === 'startDate') {
      const start = this.form.controls.startDate;
      this.startDateDraft.set(start.valid && start.value instanceof Date ? start.value : null);
      this.form.controls.endDate.updateValueAndValidity({ emitEvent: false });
      this.clearFieldError('endDate');
    }
  }

  /**
   * Clears server field error state for a single control after user modification.
   *
   * @param field - Top-level form field identifier.
   * @returns {void}
   */
  protected clearFieldError(field: CreateFormField): void {
    const current = this.failure();
    if (!current || !Object.prototype.hasOwnProperty.call(current.fieldErrors, field)) {
      return;
    }
    const nextErrors = { ...current.fieldErrors };
    delete nextErrors[field];
    this.failure.set({
      ...current,
      fieldErrors: nextErrors,
    });
  }

  /**
   * Determines whether a form field should display error styling and `<p-message>`.
   *
   * @param field - Top-level form field name.
   * @returns {boolean} True when client validation or server error is active.
   */
  protected hasFieldError(field: CreateFormField): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Resolves the localized English error key for a form field when invalid or server-rejected.
   *
   * @param field - Top-level form field name.
   * @returns {string | null} Localized translation key or null.
   */
  protected getFieldError(field: CreateFormField): string | null {
    if (field === 'currentLifecycleStageId' && !this.showGrowthStage()) return null;
    if (field === 'initialSeasonalStageId' && !this.showSeasonalStage()) return null;
    const serverMsg = this.failure()?.fieldErrors[field];
    const ctrl = this.form.controls[field];
    if (!ctrl.invalid || (!ctrl.touched && !ctrl.dirty)) {
      return serverMsg ?? null;
    }
    if (ctrl.hasError('dateFormat')) {
      return 'Enter a valid date in dd/mm/yyyy format.';
    }
    switch (field) {
      case 'seasonName':
        return ctrl.hasError('maxlength')
          ? 'Season name must not exceed 150 characters.'
          : 'Season name is required.';
      case 'zoneId':
        return 'Zone is required.';
      case 'varietyId':
        return 'Variety is required.';
      case 'currentLifecycleStageId':
        return 'Growth stage is required.';
      case 'initialSeasonalStageId':
        return 'Initial seasonal stage is required.';
      case 'startDate':
        if (ctrl.hasError('openingDay') && !ctrl.hasError('dateRange'))
          return 'Open today in Vietnam and assign the plan immediately';
        return ctrl.hasError('dateRange')
          ? 'The start date must be between 01/01/2000 and 31/12/2100.'
          : 'Start date is required.';
      case 'endDate':
        if (ctrl.hasError('dateRange')) {
          return 'The end date must be between 01/01/2000 and 31/12/2100.';
        }
        return ctrl.hasError('invalidDates')
          ? 'Season end date must be on or after the start date.'
          : null;
    }
  }

  /**
   * Computes `aria-describedby` linking the active `<p-message>` error element ID.
   *
   * @param field - Top-level form field name.
   * @param errorId - Error DOM element ID.
   * @returns {string | null} `errorId` when error is active, else null.
   */
  protected getDescribedBy(field: CreateFormField, errorId: string): string | null {
    return this.hasFieldError(field) ? errorId : null;
  }

  /**
   * Focuses the first visible invalid edit control once the form is interactive again.
   * @returns {void}
   */
  private focusInvalidEdit(): void {
    if (!this.editSeason()) return;
    afterNextRender(
      () => {
        if (!this.owns() || this.saving() || this.reloading()) return;
        const fields: CreateFormField[] = [
          'seasonName',
          'zoneId',
          'varietyId',
          'startDate',
          'endDate',
          'currentLifecycleStageId',
          'initialSeasonalStageId',
        ];
        for (const field of fields) {
          if (!this.isVisibleField(field) || !this.hasFieldError(field)) continue;
          const control = this.element.nativeElement.querySelector<HTMLElement>(`#create-${field}`);
          if (control && !control.closest('[inert], [disabled], [aria-disabled="true"]')) {
            control.focus();
            return;
          }
        }
      },
      { injector: this.injector },
    );
  }

  /**
   * Validates the cascading form before creating or updating a season.
   * Keeps the edit draft retryable after a duplicate active season rejection.
   * Displays a localized toast and emits the created season to the host.
   * Restores interrupted submit focus after a modal error toast when the submission still owns it.
   *
   * @returns {Promise<void>} Completes once submission and navigation settle.
   */
  protected async submit(): Promise<void> {
    if (
      !this.owns() ||
      this.saving() ||
      this.reloading() ||
      this.service.saving() ||
      this.discardVisible() ||
      this.protocolDetailModalId() ||
      this.service.orchardState() !== 'ready'
    ) {
      return;
    }

    const edit = this.editSeason();
    if (
      !edit &&
      (this.baselineLifecycle()?.canSelectForNewSeason !== true || this.protocolReloadRequired())
    ) {
      return;
    }
    if (
      edit &&
      (this.savedSuccessfully() ||
        edit.canEditSetup !== true ||
        edit.status !== 'Active' ||
        !edit.id ||
        !edit.rowVersion ||
        this.lifecycleLoading() ||
        this.stale() ||
        this.lifecycleError() ||
        edit.memberOrchardId !== this.service.orchardId())
    ) {
      return;
    }
    this.submitted.set(true);
    this.actionToastOwned.set(false);
    this.failure.set(null);
    this.form.markAllAsTouched();
    this.form.controls.endDate.updateValueAndValidity({ emitEvent: false });
    if (!this.showGrowthStage()) this.form.controls.currentLifecycleStageId.markAsUntouched();
    if (!this.showSeasonalStage()) this.form.controls.initialSeasonalStageId.markAsUntouched();

    const orchardId = this.service.orchardId();
    const baselineId = this.baselineLifecycleId();
    const raw = this.form.getRawValue();

    if (edit) {
      if (!this.growthStageOptions().some(({ id }) => id === raw.currentLifecycleStageId)) {
        this.form.controls.currentLifecycleStageId.setErrors({ required: true });
      }
      if (!this.seasonalStageOptions().some(({ id }) => id === raw.initialSeasonalStageId)) {
        this.form.controls.initialSeasonalStageId.setErrors({ required: true });
      }
    }

    if (
      !orchardId ||
      !baselineId ||
      this.form.invalid ||
      !raw.zoneId ||
      !raw.varietyId ||
      !raw.currentLifecycleStageId ||
      !raw.initialSeasonalStageId ||
      !(raw.startDate instanceof Date) ||
      typeof raw.endDate === 'string'
    ) {
      this.focusInvalidEdit();
      return;
    }

    const focus = this.embeddedModal()
      ? trackModalSubmitFocus(this.submitButton()?.nativeElement, this.injector)
      : undefined;
    this.saving.set(true);
    const token = ++this.submissionToken;
    const revision = this.draftRevision;
    /** @returns Whether this response still belongs to the current form and orchard. */
    const ownsSubmission = (): boolean =>
      this.owns() &&
      this.submissionToken === token &&
      this.service.orchardId() === orchardId &&
      revision === this.draftRevision;
    try {
      const command = toCreateCropSeasonCommand(
        orchardId,
        raw.zoneId,
        raw.varietyId,
        baselineId,
        raw.currentLifecycleStageId,
        raw.initialSeasonalStageId,
        raw.seasonName,
        raw.startDate,
        raw.endDate,
      );

      if (!command.startDate) return;
      const result =
        edit?.id && edit.rowVersion
          ? await this.service.update(
              edit.id,
              {
                rowVersion: edit.rowVersion,
                seasonName: raw.seasonName.trim(),
                zoneId: raw.zoneId,
                varietyId: raw.varietyId,
                currentLifecycleStageId: raw.currentLifecycleStageId,
                initialSeasonalStageId: raw.initialSeasonalStageId,
                baselineLifecycleId: baselineId,
                startDate: command.startDate,
                endDate: command.endDate ?? null,
              },
              ownsSubmission,
            )
          : await this.service.create(
              {
                ...command,
                recipientId: this.service.recipient()?.ownerId ?? null,
                requestId: this.requestId,
                oneTimeDates: Object.fromEntries(
                  (this.firstStage()?.careActions ?? []).flatMap((a) =>
                    a.id && a.recurrence === 'OneTime'
                      ? [[a.id, this.dates()[a.id] || command.startDate || '']]
                      : [],
                  ),
                ),
                expectedReviewDates: Object.fromEntries(
                  this.seasonalStageOptions()
                    .filter((s) => this.reviews()[s.id])
                    .map((s) => [s.id, this.reviews()[s.id]]),
                ),
                expectedYieldKg: this.estimate().kg || null,
                expectedHarvestFrom: this.estimate().from || null,
                expectedHarvestTo: this.estimate().to || null,
              },
              ownsSubmission,
            );
      if (!ownsSubmission()) {
        return;
      }

      if (!result.ok) {
        if (result.error.kind !== 'discarded') {
          if (
            edit &&
            result.error.kind !== 'validation' &&
            result.error.kind !== 'activeAlreadyExists'
          ) {
            this.stale.set(true);
          }
          this.failure.set(result.error);
          const focusField =
            !!edit &&
            result.error.kind === 'validation' &&
            Object.keys(result.error.fieldErrors).some((field) => this.isVisibleField(field));
          if (focusField) this.focusInvalidEdit();
          this.actionToastOwned.set(result.handledGlobally === true);
          if (!result.handledGlobally) {
            const hidden = Object.entries(result.error.fieldErrors).find(
              ([field]) => !this.isVisibleField(field),
            );
            const key = result.error.unmappedErrors[0] ?? hidden?.[1];
            const conflict =
              result.error.kind === 'activeAlreadyExists' || result.error.kind === 'conflict';
            if (
              key ||
              conflict ||
              (this.embeddedModal() && Object.keys(result.error.fieldErrors).length === 0)
            ) {
              this.actionToastOwned.set(true);
              this.modalToast.show({
                key: key ?? result.error.messageKey,
                owns: ownsSubmission,
              });
              if (!focusField) {
                focus?.restore(() => ownsSubmission() && this.embeddedModal() && !this.saving());
              }
            }
          }
        }
        return;
      }

      this.savedSuccessfully.set(true);
      this.form.markAsPristine();

      if (edit) {
        this.updated.emit();
        return;
      }
      this.messageService?.add({
        severity: 'success',
        summary: this.translate.instant('Crop season created'),
        detail: this.translate.instant('Crop season "{{name}}" has been created.', {
          name: raw.seasonName.trim(),
        }),
      });

      if (result.value) this.completed.emit(result.value);
    } finally {
      if (this.owns()) {
        this.saving.set(false);
      }
      focus?.finish();
    }
  }
}
