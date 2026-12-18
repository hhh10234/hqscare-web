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
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { ObservationItem } from '@api/models/observation-item';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import {
  INSPECTION_FINDING_DATE_BOUNDS,
  INSPECTION_FINDING_LIMITS,
} from '@app/features/orchard-management/constants/inspection-finding.constants';
import { FindingCorrectiveTaskPanel } from '../components/finding-corrective-task-panel';
import { FindingPhotoPanel } from '../components/finding-photo-panel';
import { InspectionDetail } from '@app/features/orchard-management/inspections/detail/inspection-detail';
import {
  FindingDetailViewState,
  InspectionFindingFailure,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { FindingService } from '../services/finding.service';
import {
  canModifyFinding,
  dateNotInFutureVietnamValidator,
  formatInspectionFindingDate,
  formatInspectionTargetHierarchy,
  isNonZeroUuid,
  maxVietnamTodayDate,
  optionalTrimmedMaxLengthValidator,
  requiredTrimmedMaxLengthValidator,
  resolveFindingStatusDisplay,
  resolveInspectionScopeLabelKey,
  toAddFindingObservationRequest,
  toResolveFindingRequest,
} from '@app/features/orchard-management/utils/inspection-finding.util';

/**
 * Orchard abnormal finding detail workspace (`UC-064`–`UC-066` — `/orchard-management/findings/:id`).
 * Integrates:
 * - Private finding photo gallery & upload (`FindingPhotoPanel`, max 10 photos, locked on `Resolved`).
 * - Dated observation timeline & appending (`Findings_AddObservation` with `rowVersion` OCC)
 *   plus truncation warning banners (`isObservationListTruncated` / `isCorrectiveTaskListTruncated`).
 * - Finding resolution dialog (`Findings_Resolve` using exact `resolvedDate` + `concludingObservation`).
 * - Linked corrective care tasks & creation (`FindingCorrectiveTaskPanel`, `rowVersion` sync & `shortageWarnings`).
 */
@Component({
  selector: 'app-finding-detail',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    TextareaModule,
    AppFormLabelComponent,
    FindingPhotoPanel,
    FindingCorrectiveTaskPanel,
    InspectionDetail,
  ],
  templateUrl: './finding-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class FindingDetail implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating finding detail, observations, and resolution. */
  readonly service = inject(FindingService);
  /** Centralized route registry. */
  readonly registry = ROUTE_LINKS;
  /** Validation limits. */
  readonly limits = INSPECTION_FINDING_LIMITS;
  /** Calendar bounds for PrimeNG DatePickers. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Maximum selectable observation/resolution date based on today in Vietnam (`UTC+7`). */
  readonly maxTodayDate = computed(() => maxVietnamTodayDate());

  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly truncatedObservationsKey = 'Showing {{shown}} of {{total}} observations.';

  private readonly photoPanel = viewChild(FindingPhotoPanel);
  private readonly correctiveTaskPanel = viewChild(FindingCorrectiveTaskPanel);

  /** Active inspection ID shown inside the View source inspection modal, or null when closed. */
  readonly sourceInspectionId = signal<string | null>(null);

  /** When true, hides standalone breadcrumb link and uses `findingIdInput`. */
  readonly embeddedModal = input(false);
  /** Target abnormal finding UUID when rendered inside an embedded modal dialog. */
  readonly findingIdInput = input<string | null>(null);
  /** Emitted when a photo upload, observation, resolution, or corrective task changes the finding. */
  readonly updated = output<void>();
  /** Emitted when embedded Close actions dismiss this view. */
  readonly closed = output<void>();

  private destroyed = false;
  private detailLoadToken = 0;

  /** Active route `:id` parameter. */
  readonly findingId = signal<string | null>(null);
  /** Loaded abnormal finding detail DTO. */
  readonly detail = signal<FindingDetailDto | null>(null);
  readonly loading = signal(false);
  readonly notFound = signal(false);
  readonly loadError = signal<InspectionFindingFailure | null>(null);

  /** Inline Add Observation states. */
  readonly observationSubmitted = signal(false);
  readonly submittingObservation = signal(false);
  readonly observationError = signal<InspectionFindingFailure | null>(null);
  readonly observationServerFieldErrors = signal<Readonly<Record<string, string>>>({});

  /** Resolve Finding modal dialog states. */
  readonly resolveDialogVisible = signal(false);
  readonly resolveSubmitted = signal(false);
  readonly submittingResolve = signal(false);
  readonly resolveError = signal<InspectionFindingFailure | null>(null);
  readonly resolveServerFieldErrors = signal<Readonly<Record<string, string>>>({});

  /** Discard unsaved-changes confirmation modal dialog state. */
  readonly discardVisible = signal(false);
  private discardResolve: ((allow: boolean) => void) | null = null;

  readonly observationForm = new FormGroup({
    observationDate: new FormControl<Date | null>(maxVietnamTodayDate(), [
      Validators.required,
      dateNotInFutureVietnamValidator,
    ]),
    observation: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        requiredTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.observationMaxLength),
      ],
    }),
  });

  readonly resolveForm = new FormGroup({
    resolvedDate: new FormControl<Date | null>(maxVietnamTodayDate(), [
      Validators.required,
      dateNotInFutureVietnamValidator,
    ]),
    concludingObservation: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        optionalTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.observationMaxLength),
      ],
    }),
  });

  readonly viewState = computed<FindingDetailViewState>(() => {
    const id = this.findingId();
    if (id !== null && !isNonZeroUuid(id)) {
      return 'invalidId';
    }
    if (this.service.orchardState() === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (this.loading() || id === null) {
      return 'loading';
    }
    if (this.notFound()) {
      return 'notFound';
    }
    if (this.loadError() !== null) {
      return 'error';
    }
    if (this.detail() !== null) {
      return 'ready';
    }
    return 'loading';
  });

  readonly statusDisplay = computed(() => resolveFindingStatusDisplay(this.detail()?.status));
  readonly scopeLabelKey = computed(() =>
    resolveInspectionScopeLabelKey(this.detail()?.affectedScope),
  );
  readonly targetHierarchy = computed(() => {
    const d = this.detail();
    return d ? formatInspectionTargetHierarchy(d) : '—';
  });
  readonly canModify = computed(() => canModifyFinding(this.detail()?.status));
  readonly observations = computed<readonly ObservationItem[]>(
    () => this.detail()?.observations ?? [],
  );
  readonly isObservationsTruncated = computed(() =>
    Boolean(this.detail()?.isObservationListTruncated),
  );
  readonly totalObservationCount = computed(
    () => this.detail()?.totalObservationCount ?? this.observations().length,
  );
  readonly isBusy = computed(
    () => this.submittingObservation() || this.submittingResolve() || this.service.saving(),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.resolveDiscard(false);
    });
    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const nextId = this.findingIdInput();
      untracked(() => {
        this.applyFindingId(nextId);
      });
    });
  }

  private applyFindingId(id: string | null): void {
    this.findingId.set(id);
    this.resetSubForms();
    if (id && isNonZeroUuid(id)) {
      void this.loadFinding(id, false, false);
    } else {
      this.detail.set(null);
      this.notFound.set(false);
      this.loadError.set(null);
    }
  }

  ngOnInit(): void {
    if (this.embeddedModal() || !this.route) {
      return;
    }
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.applyFindingId(params.get('id'));
    });
  }

  /**
   * Reports whether any inline observation edit, open resolve modal, queued photo upload,
   * or corrective care task form holds unsaved work (`dirtyNavigationGuard`).
   *
   * @returns {boolean} True when leaving would lose unsaved drafts or active uploads.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed) {
      return false;
    }
    if (this.submittingObservation() || this.submittingResolve()) {
      return true;
    }
    if (this.canModify() && this.observationForm.dirty) {
      return true;
    }
    if (this.resolveDialogVisible() && this.resolveForm.dirty) {
      return true;
    }
    if (this.photoPanel()?.hasUnsavedChanges()) {
      return true;
    }
    if (this.correctiveTaskPanel()?.hasUnsavedChanges()) {
      return true;
    }
    return false;
  }

  /**
   * Opens discard confirmation modal when leaving with unsaved drafts.
   *
   * @returns {Promise<boolean>} Resolves true to discard and navigate away, false to stay.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (!this.hasUnsavedChanges()) {
      return Promise.resolve(true);
    }
    if (this.discardResolve) {
      this.discardResolve(false);
      this.discardResolve = null;
    }
    this.discardVisible.set(true);
    return new Promise<boolean>((resolve) => {
      this.discardResolve = resolve;
    });
  }

  /**
   * Handles native browser `beforeunload` warning while unsaved changes exist.
   *
   * @param event - Native `BeforeUnloadEvent`.
   * @returns {void}
   */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * Synchronizes discard confirmation modal visibility with guard resolution.
   *
   * @param visible - Dialog visibility boolean.
   * @returns {void}
   */
  onDiscardVisibleChange(visible: boolean): void {
    this.discardVisible.set(visible);
    if (!visible) {
      this.resolveDiscard(false);
    }
  }

  /**
   * Resolves pending `confirmDiscardChanges()` promise and closes modal.
   *
   * @param allow - True to leave page, false to remain.
   * @returns {void}
   */
  resolveDiscard(allow: boolean): void {
    const resolver = this.discardResolve;
    this.discardResolve = null;
    this.discardVisible.set(false);
    if (resolver) {
      resolver(allow);
    }
  }

  /**
   * Retries loading finding detail after context or API error.
   *
   * @returns {void}
   */
  onRetry(): void {
    const id = this.findingId();
    if (id && isNonZeroUuid(id)) {
      void this.loadFinding(id, true, false);
    }
  }

  /**
   * Reloads latest finding details silently (preserving drafts in unaffected sub-panels).
   *
   * @returns {void}
   */
  silentReload(): void {
    const id = this.findingId();
    if (id && isNonZeroUuid(id)) {
      void this.loadFinding(id, false, true);
    }
  }

  /**
   * Immediately applies `updatedFindingRowVersion` returned by `Findings_CreateCorrectiveTask`
   * before silently reloading `FindingDetailDto` to refresh `linkedCorrectiveTasks` & `status`.
   *
   * @param updatedRowVersion - Latest `rowVersion` from `CareTaskCreatedResponseDto`.
   * @returns {void}
   */
  onCorrectiveTaskCreated(updatedRowVersion: string): void {
    if (updatedRowVersion) {
      this.detail.update((prev) => (prev ? { ...prev, rowVersion: updatedRowVersion } : prev));
    }
    this.updated.emit();
    this.silentReload();
  }

  /** Reloads finding details silently and notifies parent when a photo is uploaded. */
  protected onPhotoUploaded(): void {
    this.updated.emit();
    this.silentReload();
  }

  /**
   * Clears server field validation errors when editing observation or resolve controls.
   *
   * @param scope - Form group (`observation` or `resolve`).
   * @param fieldName - Edited field key.
   * @returns {void}
   */
  onSubFieldEdited(scope: 'observation' | 'resolve', fieldName: string): void {
    const target =
      scope === 'observation' ? this.observationServerFieldErrors : this.resolveServerFieldErrors;
    const current = target();
    if (Object.prototype.hasOwnProperty.call(current, fieldName)) {
      const next = { ...current };
      delete next[fieldName];
      target.set(next);
    }
  }

  /**
   * Resolves localized validation error key for inline Add Observation controls.
   *
   * @param fieldName - Control name (`observationDate` or `observation`).
   * @returns {string | null} Localized translation key or null.
   */
  getObservationErrorKey(fieldName: 'observationDate' | 'observation'): string | null {
    const ctrl = this.observationForm.controls[fieldName];
    if ((ctrl.touched || ctrl.dirty || this.observationSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return fieldName === 'observationDate'
          ? 'Observation date is required.'
          : 'Observation is required.';
      }
      if (ctrl.errors['futureDate']) {
        return 'Observation date cannot be in the future.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Observation must not exceed 1000 characters.';
      }
    }
    return this.observationServerFieldErrors()[fieldName] ?? null;
  }

  /**
   * Submits `POST /api/orchards/{orchardId}/findings/{findingId}/observations` (`UC-065`),
   * updating `detail.rowVersion` immediately from `updatedFindingRowVersion` before silent reload.
   *
   * @returns {Promise<void>} Completes once submission settles.
   */
  async submitObservation(): Promise<void> {
    const finding = this.detail();
    const findingId = finding?.id;
    if (!findingId || !canModifyFinding(finding.status) || this.isBusy()) {
      return;
    }

    this.observationSubmitted.set(true);
    this.observationForm.markAllAsTouched();
    this.observationError.set(null);
    this.observationServerFieldErrors.set({});

    if (this.observationForm.invalid) {
      return;
    }

    const raw = this.observationForm.getRawValue();
    if (!(raw.observationDate instanceof Date)) {
      return;
    }

    this.submittingObservation.set(true);
    const owns = (): boolean => !this.destroyed && this.detail()?.id === findingId;
    const body = toAddFindingObservationRequest({
      observationDate: raw.observationDate,
      observation: raw.observation,
      rowVersion: finding.rowVersion ?? '',
    });

    const res = await this.service.addObservation(findingId, body, owns);
    if (!owns()) {
      return;
    }
    this.submittingObservation.set(false);

    if (res.ok) {
      if (res.value.updatedFindingRowVersion) {
        this.detail.update((prev) =>
          prev
            ? { ...prev, rowVersion: res.value.updatedFindingRowVersion ?? prev.rowVersion }
            : prev,
        );
      }
      this.observationSubmitted.set(false);
      this.observationForm.reset({
        observationDate: maxVietnamTodayDate(),
        observation: '',
      });
      this.observationForm.markAsPristine();
      this.notifySuccessToast('Observation added.');
      this.updated.emit();
      this.silentReload();
      return;
    }

    if (res.error.kind === 'discarded') {
      return;
    }

    this.observationError.set(res.error);
    this.observationServerFieldErrors.set(res.error.fieldErrors);
    if (res.error.kind === 'alreadyResolved') {
      this.silentReload();
    }
  }

  /**
   * Opens the Resolve Finding modal dialog for active findings (`UC-065`).
   *
   * @returns {void}
   */
  openResolveDialog(): void {
    if (!this.canModify() || this.isBusy()) {
      return;
    }
    this.resolveSubmitted.set(false);
    this.resolveError.set(null);
    this.resolveServerFieldErrors.set({});
    this.resolveForm.reset({
      resolvedDate: maxVietnamTodayDate(),
      concludingObservation: '',
    });
    this.resolveForm.markAsPristine();
    this.resolveDialogVisible.set(true);
  }

  /**
   * Synchronizes Resolve dialog visibility (`Esc` / close icon), blocking close while submit is active.
   *
   * @param visible - Requested visibility boolean.
   * @returns {void}
   */
  onResolveDialogVisibleChange(visible: boolean): void {
    if (!visible && this.submittingResolve()) {
      return;
    }
    this.resolveDialogVisible.set(visible);
    if (!visible) {
      this.resolveForm.markAsPristine();
      this.resolveError.set(null);
      this.resolveServerFieldErrors.set({});
    }
  }

  /**
   * Resolves localized validation error key for Resolve Finding modal controls.
   *
   * @param fieldName - Control name (`resolvedDate` or `concludingObservation`).
   * @returns {string | null} Localized translation key or null.
   */
  getResolveErrorKey(fieldName: 'resolvedDate' | 'concludingObservation'): string | null {
    const ctrl = this.resolveForm.controls[fieldName];
    if ((ctrl.touched || ctrl.dirty || this.resolveSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return 'Resolved date is required.';
      }
      if (ctrl.errors['futureDate']) {
        return 'Resolved date cannot be in the future.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Observation must not exceed 1000 characters.';
      }
    }
    return this.resolveServerFieldErrors()[fieldName] ?? null;
  }

  /**
   * Submits `POST /api/orchards/{orchardId}/findings/{findingId}/resolve` (`UC-065`)
   * with `resolvedDate`, optional `concludingObservation`, and latest `rowVersion`.
   *
   * @returns {Promise<void>} Completes once resolution updates finding detail state.
   */
  async submitResolve(): Promise<void> {
    const finding = this.detail();
    const findingId = finding?.id;
    if (!findingId || !canModifyFinding(finding.status) || this.isBusy()) {
      return;
    }

    this.resolveSubmitted.set(true);
    this.resolveForm.markAllAsTouched();
    this.resolveError.set(null);
    this.resolveServerFieldErrors.set({});

    if (this.resolveForm.invalid) {
      return;
    }

    const raw = this.resolveForm.getRawValue();
    if (!(raw.resolvedDate instanceof Date)) {
      return;
    }

    this.submittingResolve.set(true);
    const owns = (): boolean => !this.destroyed && this.detail()?.id === findingId;
    const body = toResolveFindingRequest({
      resolvedDate: raw.resolvedDate,
      concludingObservation: raw.concludingObservation,
      rowVersion: finding.rowVersion ?? '',
    });

    const res = await this.service.resolve(findingId, body, owns);
    if (!owns()) {
      return;
    }
    this.submittingResolve.set(false);

    if (res.ok) {
      this.detailLoadToken++;
      this.detail.set(res.value);
      this.resolveForm.markAsPristine();
      this.resolveDialogVisible.set(false);
      this.observationForm.markAsPristine();
      this.notifySuccessToast('Finding marked as resolved.');
      this.updated.emit();
      return;
    }

    if (res.error.kind === 'discarded') {
      return;
    }

    this.resolveError.set(res.error);
    this.resolveServerFieldErrors.set(res.error.fieldErrors);
    if (res.error.kind === 'alreadyResolved') {
      this.resolveDialogVisible.set(false);
      this.silentReload();
    }
  }

  /**
   * Formats a backend calendar date (`YYYY-MM-DD`) to `dd/MM/yyyy`.
   *
   * @param dateStr - Backend calendar date string.
   * @returns {string} Formatted calendar date string.
   */
  formatDate(dateStr: string | null | undefined): string {
    return formatInspectionFindingDate(dateStr);
  }

  /**
   * Loads `FindingDetailDto` for `id`, showing skeleton only when not in silent reload mode.
   *
   * @param id - Validated finding UUID.
   * @param retryContext - Whether to force retrying orchard context bootstrap.
   * @param silent - When true, refreshes `detail` silently without wiping panels/loading state.
   * @returns {Promise<void>} Completes once state updates or discards on unmount/route change.
   */
  private async loadFinding(id: string, retryContext: boolean, silent: boolean): Promise<void> {
    const token = ++this.detailLoadToken;
    if (!silent) {
      this.loading.set(true);
      this.notFound.set(false);
      this.loadError.set(null);
    }

    const orchardId = await this.service.ensureOrchardReady(retryContext);
    if (this.destroyed || token !== this.detailLoadToken || this.findingId() !== id) {
      return;
    }

    if (!orchardId) {
      if (!silent) {
        this.loading.set(false);
        if (this.service.orchardState() !== 'orchardNotFound') {
          this.loadError.set({
            kind: 'error',
            messageKey: "Couldn't load your orchard",
            fieldErrors: {},
            resourceErrors: {},
            unmappedErrors: [],
            uncertain: true,
          });
        }
      }
      return;
    }

    const res = await this.service.getById(id, () => !this.destroyed && this.findingId() === id);
    if (this.destroyed || token !== this.detailLoadToken || this.findingId() !== id) {
      return;
    }

    if (!silent) {
      this.loading.set(false);
    }
    if (res.ok) {
      this.detail.set(res.value);
    } else if (!silent) {
      if (res.error.kind === 'notFound') {
        this.detail.set(null);
        this.notFound.set(true);
      } else if (res.error.kind !== 'discarded' && res.error.kind !== 'orchardNotFound') {
        this.detail.set(null);
        this.loadError.set(res.error);
      }
    }
  }

  /**
   * Resets observation and resolve dialog drafts when navigating between findings.
   *
   * @returns {void}
   */
  private resetSubForms(): void {
    this.observationSubmitted.set(false);
    this.observationError.set(null);
    this.observationServerFieldErrors.set({});
    this.observationForm.reset({
      observationDate: maxVietnamTodayDate(),
      observation: '',
    });
    this.observationForm.markAsPristine();

    this.resolveDialogVisible.set(false);
    this.resolveSubmitted.set(false);
    this.resolveError.set(null);
    this.resolveServerFieldErrors.set({});
    this.resolveForm.reset({
      resolvedDate: maxVietnamTodayDate(),
      concludingObservation: '',
    });
    this.resolveForm.markAsPristine();
  }

  /**
   * Emits a localized success toast notification when `MessageService` is available.
   *
   * @param messageKey - English translation key for toast detail.
   * @returns {void}
   */
  private notifySuccessToast(messageKey: string): void {
    if (!this.messageService) {
      return;
    }
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('Success'),
      detail: this.translate.instant(messageKey),
    });
  }
}
