import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { MessageService } from 'primeng/api';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { CROP_SEASON_DATE_BOUNDS, CROP_SEASON_LIMITS } from '../constants/crop-season.constants';
import {
  CropSeasonFailure,
  LifecycleStageOption,
  SeasonalStageOption,
  ZoneLookupOption,
} from '../models/crop-season.model';
import { VarietyLookupOption } from '../models/variety-lifecycle.model';
import { CropSeasonService } from '../services/crop-season.service';
import {
  extractGrowthStageOptions,
  extractSeasonalStageOptions,
  isEndDateOnOrAfterStart,
  toCreateCropSeasonCommand,
} from '../utils/crop-season.util';
import { requiredTrimmedValidator } from '../utils/variety-lifecycle.util';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';

type CreateFormField =
  | 'seasonName'
  | 'zoneId'
  | 'varietyId'
  | 'currentLifecycleStageId'
  | 'initialSeasonalStageId'
  | 'startDate'
  | 'endDate';

/**
 * Create page for starting a new orchard crop season (`UC-047`) with cascading
 * `varietyId -> baselineLifecycleId -> currentLifecycleStageId -> initialSeasonalStageId`
 * selection, `CalendarDate` validation, and `dirtyNavigationGuard` support.
 */
@Component({
  selector: 'app-crop-season-create',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    DatePicker,
    Dialog,
    InputText,
    Message,
    Select,
    Skeleton,
    Tag,
    AppFormLabelComponent,
    ZoneMapPicker,
  ],
  templateUrl: './crop-season-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonCreate implements OnInit, HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly service = inject(CropSeasonService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private readonly initialEpoch = this.authService.sessionEpoch();
  private destroyed = false;
  private lifecycleLookupToken = 0;
  private discardResolve: ((accept: boolean) => void) | null = null;

  protected readonly registry = ROUTES_REGISTRY;
  protected readonly limits = CROP_SEASON_LIMITS;
  protected readonly dateBounds = CROP_SEASON_DATE_BOUNDS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly savedSuccessfully = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly failure = signal<CropSeasonFailure | null>(null);

  protected readonly baselineLifecycle = signal<VarietyLifecycleDetailDto | null>(null);
  protected readonly lifecycleLoading = signal(false);
  protected readonly lifecycleNotFoundVarietyId = signal<string | null>(null);
  protected readonly lifecycleError = signal<CropSeasonFailure | null>(null);
  protected readonly selectedVarietyId = signal<string | null>(null);
  protected readonly selectedGrowthStageId = signal<string | null>(null);
  protected readonly startDateDraft = signal<Date | null>(null);

  /**
   * Validator enforcing that optional `endDate` is on or after `startDate` (`CalendarDate`).
   *
   * @param control - End date reactive form control.
   * @returns {ValidationErrors | null} `{ invalidDates: true }` when `endDate < startDate`, else null.
   */
  private readonly endDateAfterStartValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const endValue: unknown = control.value;
    if (!(endValue instanceof Date)) {
      return null;
    }
    const startValue = this.form?.controls.startDate.value ?? this.startDateDraft();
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
    startDate: new FormControl<Date | null>(null, { validators: [Validators.required] }),
    endDate: new FormControl<Date | null>(null, { validators: [this.endDateAfterStartValidator] }),
  });

  /** Reactive zone ID synced from `form.controls.zoneId` for companion map picker highlight. */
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
  protected readonly zoneOptions = computed<ZoneLookupOption[]>(() => [
    ...this.service.zones().options,
  ]);

  /** Mutable variety options array compatible with PrimeNG Select `[options]`. */
  protected readonly varietyOptions = computed<VarietyLookupOption[]>(() => [
    ...this.service.varieties().options,
  ]);

  /** Growth stage options extracted from the selected variety's active baseline lifecycle. */
  protected readonly growthStageOptions = computed<LifecycleStageOption[]>(() =>
    extractGrowthStageOptions(this.baselineLifecycle()),
  );

  /** Seasonal stage options filtered strictly to the chosen growth stage. */
  protected readonly seasonalStageOptions = computed<SeasonalStageOption[]>(() =>
    extractSeasonalStageOptions(this.baselineLifecycle(), this.selectedGrowthStageId()),
  );

  /** Lower selectable bound for optional end date DatePicker matching selected startDate. */
  protected readonly endDateMinDate = computed<Date>(
    () => this.startDateDraft() ?? this.dateBounds.min,
  );

  /** Banner error message lines derived from server submission failure. */
  protected readonly bannerErrors = computed<readonly string[]>(() => {
    const err = this.failure();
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
    void this.initializePage();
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
      this.authService.currentRole() === 'OrchardOwner'
    );
  }

  /**
   * Initializes orchard context followed by parallel zone and variety lookups.
   *
   * @returns {Promise<void>} Completes once bootstrap and initial lookups settle.
   */
  protected async initializePage(): Promise<void> {
    const orchardId = await this.service.ensureOrchardReady();
    if (!this.owns() || !orchardId) {
      return;
    }
    await Promise.all([this.service.ensureZones(), this.service.ensureVarieties()]);
    this.applyVarietyQueryParam();
  }

  private applyVarietyQueryParam(): void {
    const preselectedVarietyId = this.route?.snapshot.queryParamMap.get('varietyId')?.trim() ?? '';
    if (
      !preselectedVarietyId ||
      !isRecordId(preselectedVarietyId) ||
      this.form.controls.varietyId.value ||
      !this.service.varieties().options.some((option) => option.id === preselectedVarietyId)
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
    this.applyVarietyQueryParam();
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
      if (this.owns()) {
        this.applyVarietyQueryParam();
      }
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
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /**
   * Handles variety selection changes, resets cascading stage controls, and fetches
   * the variety's active baseline lifecycle template (`varietyLifecyclesGetCurrentByVariety`).
   *
   * @param value - Selected variety UUID or null when cleared.
   * @returns {void}
   */
  protected onVarietyChanged(value: unknown): void {
    const normalized = typeof value === 'string' && value.length > 0 ? value : null;
    this.selectedVarietyId.set(normalized);
    this.selectedGrowthStageId.set(null);
    this.baselineLifecycle.set(null);
    this.lifecycleNotFoundVarietyId.set(null);
    this.lifecycleError.set(null);

    this.form.controls.currentLifecycleStageId.setValue(null, { emitEvent: false });
    this.form.controls.initialSeasonalStageId.setValue(null, { emitEvent: false });
    this.form.controls.currentLifecycleStageId.markAsUntouched();
    this.form.controls.initialSeasonalStageId.markAsUntouched();

    this.clearFieldError('varietyId');
    this.clearFieldError('currentLifecycleStageId');
    this.clearFieldError('initialSeasonalStageId');

    ++this.lifecycleLookupToken;
    if (normalized && isRecordId(normalized)) {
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
  private async lookupBaselineLifecycle(varietyId: string): Promise<void> {
    if (!this.owns()) {
      return;
    }

    const token = ++this.lifecycleLookupToken;
    this.lifecycleLoading.set(true);
    this.lifecycleNotFoundVarietyId.set(null);
    this.lifecycleError.set(null);

    try {
      const result = await this.service.getCurrentLifecycleByVariety(
        varietyId,
        () => this.owns() && token === this.lifecycleLookupToken,
      );
      if (!this.owns() || token !== this.lifecycleLookupToken) {
        return;
      }

      if (result.ok) {
        if (result.value.status === 'Published') {
          this.baselineLifecycle.set(result.value);
        } else {
          this.lifecycleNotFoundVarietyId.set(varietyId);
        }
        return;
      }

      if (result.error.kind === 'discarded') {
        return;
      }

      if (result.error.kind === 'notFound') {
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
    this.selectedGrowthStageId.set(normalized);
    this.form.controls.initialSeasonalStageId.setValue(null, { emitEvent: false });
    this.form.controls.initialSeasonalStageId.markAsUntouched();
    this.clearFieldError('currentLifecycleStageId');
    this.clearFieldError('initialSeasonalStageId');
  }

  /**
   * Synchronizes `endDate` minDate and validity whenever `startDate` changes.
   *
   * @returns {void}
   */
  protected onStartDateChanged(): void {
    this.startDateDraft.set(this.form.controls.startDate.value);
    this.form.controls.endDate.updateValueAndValidity({ emitEvent: false });
    this.clearFieldError('startDate');
    this.clearFieldError('endDate');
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
    if (this.getFieldError(field) !== null) {
      return true;
    }
    const ctrl = this.form.controls[field];
    return ctrl.invalid && (ctrl.touched || ctrl.dirty || this.submitted());
  }

  /**
   * Resolves the localized English error key for a form field when invalid or server-rejected.
   *
   * @param field - Top-level form field name.
   * @returns {string | null} Localized translation key or null.
   */
  protected getFieldError(field: CreateFormField): string | null {
    const serverMsg = this.failure()?.fieldErrors[field];
    if (serverMsg) {
      return serverMsg;
    }
    const ctrl = this.form.controls[field];
    if (!ctrl.invalid || (!ctrl.touched && !ctrl.dirty && !this.submitted())) {
      return null;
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
        return 'Start date is required.';
      case 'endDate':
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
   * Validates the cascading creation form and submits `POST /api/crop-seasons`.
   * Displays localized toast on success and navigates to `/orchard/crop-seasons/:newId`.
   *
   * @returns {Promise<void>} Completes once submission and navigation settle.
   */
  protected async submit(): Promise<void> {
    if (!this.owns() || this.saving() || this.service.orchardState() !== 'ready') {
      return;
    }

    this.submitted.set(true);
    this.failure.set(null);
    this.form.markAllAsTouched();

    const orchardId = this.service.orchardId();
    const baselineId = this.baselineLifecycleId();
    const raw = this.form.getRawValue();

    if (
      !orchardId ||
      !baselineId ||
      this.form.invalid ||
      !raw.zoneId ||
      !raw.varietyId ||
      !raw.currentLifecycleStageId ||
      !raw.initialSeasonalStageId ||
      !raw.startDate
    ) {
      return;
    }

    this.saving.set(true);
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

      const result = await this.service.create(command, () => this.owns());
      if (!this.owns()) {
        return;
      }

      if (!result.ok) {
        if (result.error.kind !== 'discarded') {
          this.failure.set(result.error);
        }
        return;
      }

      this.savedSuccessfully.set(true);
      this.form.markAsPristine();

      this.messageService.add({
        severity: 'success',
        summary: this.translate.instant('Crop season created'),
        detail: this.translate.instant('Crop season "{{name}}" has been created.', {
          name: raw.seasonName.trim(),
        }),
      });

      const createdId = result.value.id;
      if (createdId && isRecordId(createdId)) {
        const detailUrl = this.registry.orchardCropSeasonDetail.router.replace(
          ':id',
          encodeURIComponent(createdId),
        );
        await this.router.navigateByUrl(detailUrl);
      } else {
        await this.router.navigateByUrl(this.registry.orchardCropSeasons.router);
      }
    } finally {
      if (this.owns()) {
        this.saving.set(false);
      }
    }
  }
}
