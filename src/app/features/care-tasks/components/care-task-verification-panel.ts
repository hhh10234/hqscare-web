import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DatePipe } from '@angular/common';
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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { CareTaskCompletionRecordResponse as CareTaskCompletionRecordDto } from '@api/models/care-task-completion-record-response';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { CareTaskPhotoAttachmentResponse as CareTaskPhotoAttachmentDto } from '@api/models/care-task-photo-attachment-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { Image } from 'primeng/image';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import {
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_EXECUTION_LIMITS,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CareTaskFailure,
  PhotoBlobLoadEntry,
  PlannedResourceRowErrors,
  ResourceVerificationRowMeta,
} from '@core/care-tasks/models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import { captureCareDate, vietnamMidnights } from '../utils/care-task-date.util';
import {
  buildVerifyResourceFormGroup,
  canRequestCareTaskRework,
  canVerifyCareTask,
  formatFileSizeBytes,
  isCalendarDateNotFutureVietnam,
  toRequestReworkRequest,
  toResourceVerificationRowMeta,
  toVerifyCareTaskRequest,
  todayVietnamMinDate,
  verificationLaborCostValidator,
  VerifyResourceFormGroup,
} from '@core/care-tasks/utils/care-task.util';

/**
 * Validator enforcing required non-whitespace text and optional maximum trimmed length.
 *
 * @param maxLength - Maximum trimmed length.
 * @returns {(control: AbstractControl) => ValidationErrors | null} Angular validator function.
 */
function requiredTrimmedMaxValidator(
  maxLength: number,
): (control: AbstractControl) => ValidationErrors | null {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw: unknown = control.value;
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return { required: true };
    }
    return raw.trim().length > maxLength ? { maxlength: true } : null;
  };
}

/**
 * Checks the supported calendar and Vietnam today, leaving empty input to Validators.required.
 * @param control - Picker value or unparsed input text.
 * @returns {ValidationErrors | null} A format, range or future date error, otherwise null.
 */
function actualVerifiedDateValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (value == null || value === '') return null;
  if (
    !(value instanceof Date) ||
    !Number.isFinite(value.getTime()) ||
    value < CARE_TASK_DATE_BOUNDS.min
  ) {
    return { invalidDate: true };
  }
  return isCalendarDateNotFutureVietnam(value) ? null : { futureDate: true };
}

/**
 * Safely calls `URL.createObjectURL` for downloaded photo `Blob` instances.
 *
 * @param blob - Authenticated image `Blob`.
 * @returns {string} Object URL string or empty string when unsupported.
 */
function safeCreateBlobUrl(blob: Blob): string {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(blob);
  }
  return '';
}

/**
 * Safely calls `URL.revokeObjectURL` without throwing in constrained environments.
 *
 * @param url - Object URL previously returned by `URL.createObjectURL`.
 * @returns {void}
 */
function safeRevokeBlobUrl(url: string): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function' && url) {
    URL.revokeObjectURL(url);
  }
}

/**
 * Owner completion report viewer, private photo gallery (`Blob` URL + revocation),
 * rework request dialog, and verification/reconciliation form (`UC-058`).
 */
@Component({
  selector: 'app-care-task-verification-panel',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    Image,
    InputNumber,
    Message,
    Skeleton,
    Tag,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './care-task-verification-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskVerificationPanel {
  private readonly service = inject(CareTaskService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly modalToast = inject(ModalActionToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Loaded care task detail DTO including `currentCompletion`, `completionHistory`, and `resources`. */
  readonly detail = input.required<CareTaskDetailDto>();

  /** Emits localized success translation key after rework or verification succeeds. */
  readonly taskMutated = output<string>();

  /** Requests parent silent reload after conflict or status transition error. */
  readonly reloadRequested = output<void>();

  protected readonly limits = CARE_TASK_EXECUTION_LIMITS;
  protected readonly dateBounds = CARE_TASK_DATE_BOUNDS;
  protected readonly captureCareDate = captureCareDate;
  protected readonly maxVerifiedDate = signal(todayVietnamMinDate());
  protected readonly plannedResourceQtyKey = 'Planned: {{qty}} {{unit}}';

  private destroyed = false;
  private laborCostGeneration = 0;
  private trackedTaskId: string | null = null;
  private lastPrefilledLaborTaskId: string | null = null;
  private readonly activeBlobUrls = new Set<string>();

  protected readonly photoEntries = signal<Readonly<Record<string, PhotoBlobLoadEntry>>>({});

  protected readonly reworkDialogVisible = signal(false);
  protected readonly reworkSubmitted = signal(false);
  protected readonly submittingRework = signal(false);
  protected readonly reworkError = signal<CareTaskFailure | null>(null);

  protected readonly verifyPanelOpen = signal(false);
  protected readonly verifySubmitted = signal(false);
  protected readonly submittingVerify = signal(false);
  protected readonly verifyError = signal<CareTaskFailure | null>(null);
  protected readonly verifyServerResourceErrors = signal<PlannedResourceRowErrors>({});
  protected readonly verifyRowMetas = signal<readonly ResourceVerificationRowMeta[]>([]);

  readonly reworkForm = this.fb.group({
    reworkReason: this.fb.control('', [
      requiredTrimmedMaxValidator(CARE_TASK_EXECUTION_LIMITS.reworkReasonMaxLength),
    ]),
  });

  readonly verifyForm = this.fb.group({
    actualVerifiedDate: this.fb.control<Date | string | null>(null, [
      Validators.required,
      actualVerifiedDateValidator,
    ]),
    totalLaborCost: this.fb.control<number | null>(null, [verificationLaborCostValidator]),
    resourceVerifications: this.fb.array<VerifyResourceFormGroup>([]),
  });

  protected readonly currentCompletion = computed<CareTaskCompletionRecordDto | null>(
    () => this.detail().currentCompletion ?? null,
  );
  protected readonly completionHistory = computed<readonly CareTaskCompletionRecordDto[]>(
    () => this.detail().completionHistory ?? [],
  );
  protected readonly canRework = computed(() => canRequestCareTaskRework(this.detail().status));
  protected readonly canVerify = computed(() => canVerifyCareTask(this.detail().status));
  protected readonly isVisible = computed(
    () =>
      this.currentCompletion() !== null ||
      this.completionHistory().length > 0 ||
      this.canRework() ||
      this.canVerify() ||
      this.detail().status === 'Verified',
  );
  protected readonly isBusy = computed(
    () => this.submittingRework() || this.submittingVerify() || this.service.saving(),
  );

  constructor() {
    vietnamMidnights()
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.maxVerifiedDate.set(todayVietnamMinDate());
        this.verifyForm.controls.actualVerifiedDate.updateValueAndValidity();
      });

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.laborCostGeneration++;
      this.revokeAllBlobUrls();
    });

    effect(() => {
      const task = this.detail();
      const photos = this.collectUniquePhotos(task);
      untracked(() => {
        if (this.trackedTaskId !== task.id) {
          this.trackedTaskId = task.id;
          this.resetFormsAndState();
          this.lastPrefilledLaborTaskId = null;
        } else if (!canVerifyCareTask(task.status)) {
          this.closeVerificationAndRework();
        }
        this.syncPhotoBlobs(task.id, photos);
      });
    });
  }

  /**
   * Returns typed reactive `FormArray` of resource verification controls for template binding.
   *
   * @returns {FormArray<VerifyResourceFormGroup>} Resource verification form array.
   */
  get resourceVerificationRows(): FormArray<VerifyResourceFormGroup> {
    return this.verifyForm.controls.resourceVerifications;
  }

  /**
   * Returns true when an open rework modal, open verification form, or active submission holds unsaved edits.
   *
   * @returns {boolean} Unsaved work indicator for `HasUnsavedChanges`.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed) {
      return false;
    }
    if (this.submittingRework() || this.submittingVerify()) {
      return true;
    }
    if (this.reworkDialogVisible() && this.reworkForm.dirty) {
      return true;
    }
    if (this.verifyPanelOpen() && this.verifyForm.dirty) {
      return true;
    }
    return false;
  }

  /**
   * Opens the rework reason modal dialog (`Completed` tasks only).
   *
   * @returns {void}
   */
  openReworkDialog(): void {
    if (!this.canRework()) {
      return;
    }
    this.reworkSubmitted.set(false);
    this.reworkError.set(null);
    this.reworkForm.reset({ reworkReason: '' });
    this.reworkForm.markAsPristine();
    this.reworkDialogVisible.set(true);
  }

  /**
   * Synchronizes rework dialog visibility on close/Escape while blocking dismissal during submit.
   *
   * @param visible - Requested visibility boolean.
   * @returns {void}
   */
  onReworkDialogVisibleChange(visible: boolean): void {
    if (!visible && this.submittingRework()) {
      return;
    }
    this.reworkDialogVisible.set(visible);
    if (!visible) {
      this.reworkForm.markAsPristine();
      this.reworkError.set(null);
    }
  }

  /**
   * Submits `POST /api/care-tasks/{id}/rework` after validating the required trimmed reason.
   *
   * @returns {Promise<void>} Resolves once rework request completes.
   */
  async submitRework(): Promise<void> {
    const task = this.detail();
    if (!canRequestCareTaskRework(task.status) || this.isBusy()) {
      return;
    }

    this.reworkSubmitted.set(true);
    this.reworkError.set(null);
    this.reworkForm.markAllAsTouched();
    if (this.reworkForm.invalid) {
      return;
    }

    this.submittingRework.set(true);
    const capturedTaskId = task.id;
    const owns = (): boolean => !this.destroyed && this.detail().id === capturedTaskId;
    const payload = toRequestReworkRequest(
      this.reworkForm.controls.reworkReason.value,
      task.rowVersion,
    );

    const result = await this.service.reworkTask(capturedTaskId, payload, owns);
    if (!owns()) {
      return;
    }
    this.submittingRework.set(false);

    if (result.ok) {
      this.reworkDialogVisible.set(false);
      this.reworkForm.reset({ reworkReason: '' });
      this.reworkForm.markAsPristine();
      const successKey = 'Rework requested. The care task has returned to In progress.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.reworkError.set(result.error);
    if (
      !result.globallyHandled &&
      !this.shouldShowConflictReload(result.error) &&
      Object.keys(result.error.fieldErrors).length === 0
    ) {
      const failure = result.error;
      this.modalToast.show({
        key: failure.messageKey,
        traceId: failure.traceId,
        owns: () => owns() && this.reworkError() === failure && this.reworkDialogVisible(),
      });
    }
    if (result.error.kind === 'invalidTransition' || result.error.kind === 'notFound') {
      this.reloadRequested.emit();
    }
  }

  /**
   * Opens the inline verification & resource reconciliation form, initializes resource controls
   * from `detail.resources`, and loads suggested `totalLaborCost` from `CareTasks_GetLaborCost`.
   *
   * @returns {void}
   */
  openVerifyPanel(): void {
    const task = this.detail();
    if (!canVerifyCareTask(task.status)) {
      return;
    }

    this.verifySubmitted.set(false);
    this.verifyError.set(null);
    this.verifyServerResourceErrors.set({});
    this.maxVerifiedDate.set(todayVietnamMinDate());
    this.verifyForm.controls.actualVerifiedDate.reset(null);
    this.verifyForm.controls.totalLaborCost.setValue(null);

    const rows = this.verifyForm.controls.resourceVerifications;
    rows.clear();
    for (const resource of task.resources) {
      rows.push(buildVerifyResourceFormGroup(this.fb, resource));
    }
    this.verifyRowMetas.set(toResourceVerificationRowMeta(task.resources));
    this.verifyForm.markAsPristine();
    this.verifyPanelOpen.set(true);

    if (this.lastPrefilledLaborTaskId !== task.id) {
      void this.prefillSuggestedLaborCost(task.id);
    }
  }

  /**
   * Closes the verification panel and clears dirty state.
   *
   * @returns {void}
   */
  cancelVerifyPanel(): void {
    if (this.submittingVerify()) {
      return;
    }
    this.verifyPanelOpen.set(false);
    this.verifyForm.markAsPristine();
    this.verifyError.set(null);
    this.verifyServerResourceErrors.set({});
  }

  /**
   * Validates verification inputs (`actualVerifiedDate`, `totalLaborCost`, Material `actualQuantityUsed`,
   * Tool `returned + damaged + lost === planned`) and submits `POST /api/care-tasks/{id}/verify`.
   *
   * @returns {Promise<void>} Resolves once verification settles.
   */
  async submitVerify(): Promise<void> {
    const task = this.detail();
    if (!canVerifyCareTask(task.status) || this.isBusy()) {
      return;
    }

    this.verifySubmitted.set(true);
    this.verifyError.set(null);
    this.verifyServerResourceErrors.set({});
    this.verifyForm.markAllAsTouched();

    const dateControl = this.verifyForm.controls.actualVerifiedDate;
    dateControl.updateValueAndValidity();
    const actualVerifiedDate = dateControl.value;
    if (this.verifyForm.invalid || !(actualVerifiedDate instanceof Date)) {
      return;
    }

    this.submittingVerify.set(true);
    const capturedTaskId = task.id;
    const owns = (): boolean => !this.destroyed && this.detail().id === capturedTaskId;
    const rawRows = this.verifyForm.controls.resourceVerifications.getRawValue();
    const verifiedIds = rawRows.map((row) => row.inventoryItemId);
    const payload = toVerifyCareTaskRequest({
      actualVerifiedDate,
      totalLaborCost: this.verifyForm.controls.totalLaborCost.value,
      rows: rawRows,
      rowVersion: task.rowVersion,
    });

    const result = await this.service.verifyTask(capturedTaskId, payload, verifiedIds, owns);
    if (!owns()) {
      return;
    }
    this.submittingVerify.set(false);

    if (result.ok) {
      this.verifyPanelOpen.set(false);
      this.verifyForm.markAsPristine();
      this.verifyServerResourceErrors.set({});
      const successKey = 'Care task verified and completed successfully.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.verifyError.set(result.error);
    this.verifyServerResourceErrors.set(result.error.resourceErrors);
    if (result.error.kind === 'invalidTransition' || result.error.kind === 'notFound') {
      this.reloadRequested.emit();
    }
  }

  /**
   * Retries downloading a single private completion photo `Blob`.
   *
   * @param photo - Attachment DTO to reload.
   * @returns {void}
   */
  retryLoadPhoto(photo: CareTaskPhotoAttachmentDto): void {
    const existing = this.photoEntries()[photo.photoId];
    if (this.destroyed || !existing || existing.status === 'loading') {
      return;
    }
    void this.fetchPhotoBlob(this.detail().id, photo);
  }

  /**
   * Emits a reload request so parent `CareTaskDetail` refreshes the latest task `rowVersion` after conflict.
   *
   * @returns {void}
   */
  onReloadRequested(): void {
    this.reworkError.set(null);
    this.verifyError.set(null);
    this.reloadRequested.emit();
  }

  /**
   * Returns formatted byte size for photo captions.
   *
   * @param bytes - Attachment byte count.
   * @returns {string} Compact formatted byte label.
   */
  protected formatBytes(bytes: number): string {
    return formatFileSizeBytes(bytes);
  }

  /**
   * Resolves loaded `PhotoBlobLoadEntry` state for a given attachment ID.
   *
   * @param photoId - Photo attachment UUID.
   * @returns {PhotoBlobLoadEntry | undefined} Cached entry or undefined.
   */
  protected getPhotoEntry(photoId: string): PhotoBlobLoadEntry | undefined {
    return this.photoEntries()[photoId];
  }

  /**
   * Returns validation/server error key for `reworkReason`.
   *
   * @returns {string | null} Localized error translation key or null.
   */
  protected getReworkReasonError(): string | null {
    const ctrl = this.reworkForm.controls.reworkReason;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty || this.reworkSubmitted())) {
      if (ctrl.errors?.['required']) {
        return 'Rework reason is required.';
      }
      if (ctrl.errors?.['maxlength']) {
        return 'Rework reason must not exceed 500 characters.';
      }
    }
    return this.reworkError()?.fieldErrors['reworkReason'] ?? null;
  }

  /**
   * Returns validation/server error key for `actualVerifiedDate`.
   *
   * @returns {string | null} Localized error translation key or null.
   */
  protected getVerifiedDateError(): string | null {
    const ctrl = this.verifyForm.controls.actualVerifiedDate;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty || this.verifySubmitted())) {
      if (ctrl.errors?.['required']) {
        return 'Actual verified date is required.';
      }
      if (ctrl.errors?.['invalidDate']) {
        return 'Enter a valid date in dd/mm/yyyy format.';
      }
      if (ctrl.errors?.['futureDate']) {
        return 'Actual verified date cannot be in the future.';
      }
    }
    return this.verifyError()?.fieldErrors['actualVerifiedDate'] ?? null;
  }

  /**
   * Returns validation/server error key for `totalLaborCost`.
   *
   * @returns {string | null} Localized error translation key or null.
   */
  protected getTotalLaborCostError(): string | null {
    const ctrl = this.verifyForm.controls.totalLaborCost;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty || this.verifySubmitted())) {
      if (ctrl.errors?.['invalidLaborCost']) {
        return 'Total labor cost must be 0 or more with at most 2 decimal places.';
      }
    }
    return this.verifyError()?.fieldErrors['totalLaborCost'] ?? null;
  }

  /**
   * Returns client or server error key for a single row in the verification resource table.
   *
   * @param index - Row index inside `resourceVerificationRows`.
   * @returns {string | null} Localized error translation key or null.
   */
  protected getResourceRowError(index: number): string | null {
    const group = this.resourceVerificationRows.at(index);
    const itemId = group.controls.inventoryItemId.value;
    const isInteracted = group.touched || group.dirty || this.verifySubmitted();

    if (isInteracted) {
      if (group.controls.itemType.value === 'ConsumableMaterial') {
        const used = group.controls.actualQuantityUsed;
        if (used.errors?.['required']) {
          return 'Actual quantity used is required.';
        }
        if (used.errors?.['invalidQuantity']) {
          return 'Quantity must be 0 or more with at most 4 decimal places.';
        }
      } else {
        const ret = group.controls.returnedQuantity;
        const dmg = group.controls.damagedQuantity;
        const lost = group.controls.lostQuantity;
        if (ret.errors?.['required'] || dmg.errors?.['required'] || lost.errors?.['required']) {
          return 'Enter whole non-negative tool quantities.';
        }
        if (
          ret.errors?.['invalidToolQuantity'] ||
          dmg.errors?.['invalidToolQuantity'] ||
          lost.errors?.['invalidToolQuantity']
        ) {
          return 'Tool quantities must be whole numbers of 0 or more.';
        }
        if (group.hasError('toolQuantityMismatch')) {
          return 'Returned, damaged, and lost quantities must sum to the planned tool quantity.';
        }
      }
    }

    const rowErrors = this.verifyServerResourceErrors()[itemId];
    if (!rowErrors) {
      return null;
    }
    return (
      rowErrors['actualQuantityUsed'] ??
      rowErrors['returnedQuantity'] ??
      rowErrors['damagedQuantity'] ??
      rowErrors['lostQuantity'] ??
      rowErrors['_row'] ??
      null
    );
  }

  /**
   * Returns true when failure indicates concurrency conflict or invalid status transition.
   *
   * @param failure - Failure payload to inspect.
   * @returns {boolean} True when conflict reload button should show.
   */
  protected shouldShowConflictReload(failure: CareTaskFailure | null): boolean {
    return failure?.kind === 'conflict' || failure?.kind === 'invalidTransition';
  }

  /**
   * Collects unique `CareTaskPhotoAttachmentDto` entries across `currentCompletion` and `completionHistory`.
   *
   * @param task - Loaded care task detail DTO.
   * @returns {CareTaskPhotoAttachmentDto[]} Deduplicated photo attachments list.
   */
  private collectUniquePhotos(task: CareTaskDetailDto): CareTaskPhotoAttachmentDto[] {
    const seen = new Set<string>();
    const collected: CareTaskPhotoAttachmentDto[] = [];
    const records: CareTaskCompletionRecordDto[] = [];
    if (task.currentCompletion) {
      records.push(task.currentCompletion);
    }
    for (const item of task.completionHistory ?? []) {
      records.push(item);
    }
    for (const rec of records) {
      for (const photo of rec.photos) {
        if (!photo.photoId || seen.has(photo.photoId)) {
          continue;
        }
        seen.add(photo.photoId);
        collected.push(photo);
      }
    }
    return collected;
  }

  /**
   * Reconciles cached photo `blob:` URLs with the active task's attachment set,
   * revoking obsolete URLs immediately and triggering authenticated downloads for missing entries.
   *
   * @param taskId - Active care task UUID.
   * @param photos - Deduplicated target photo list.
   * @returns {void}
   */
  private syncPhotoBlobs(taskId: string, photos: readonly CareTaskPhotoAttachmentDto[]): void {
    const desiredIds = new Set(photos.map((p) => p.photoId));
    const current = this.photoEntries();
    const next: Record<string, PhotoBlobLoadEntry> = {};
    let changed = false;

    for (const [id, entry] of Object.entries(current)) {
      if (desiredIds.has(id)) {
        next[id] = entry;
      } else {
        if (entry.objectUrl) {
          this.revokeSingleBlobUrl(entry.objectUrl);
        }
        changed = true;
      }
    }

    if (changed) {
      this.photoEntries.set(next);
    }

    for (const photo of photos) {
      const existing = next[photo.photoId];
      if (!existing || (existing.status !== 'ready' && existing.status !== 'loading')) {
        void this.fetchPhotoBlob(taskId, photo);
      }
    }
  }

  /**
   * Downloads one private photo `Blob`, creates an object URL, and stores it with full cleanup tracking.
   *
   * @param taskId - Care task UUID.
   * @param photo - Photo attachment DTO.
   * @returns {Promise<void>} Resolves after applying or discarding the result.
   */
  private async fetchPhotoBlob(taskId: string, photo: CareTaskPhotoAttachmentDto): Promise<void> {
    const loading: PhotoBlobLoadEntry = {
      photoId: photo.photoId,
      status: 'loading',
      objectUrl: null,
      errorKey: null,
    };
    this.setPhotoEntry(photo.photoId, loading);

    /**
     * Retained photos keep their loading entry even when moved to history.
     * @returns {boolean} Whether this request still owns the photo on the active task.
     */
    const owns = (): boolean =>
      !this.destroyed &&
      this.detail().id === taskId &&
      this.photoEntries()[photo.photoId] === loading;

    const result = await this.service.getPhotoBlob(taskId, photo.photoId, photo.contentType, owns);

    if (!owns()) {
      return;
    }

    if (result.ok) {
      const objectUrl = safeCreateBlobUrl(result.value);
      if (objectUrl) {
        this.activeBlobUrls.add(objectUrl);
      }
      this.setPhotoEntry(photo.photoId, {
        photoId: photo.photoId,
        status: 'ready',
        objectUrl: objectUrl || null,
        errorKey: null,
      });
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.setPhotoEntry(photo.photoId, {
      photoId: photo.photoId,
      status: 'error',
      objectUrl: null,
      errorKey: result.error.messageKey,
    });
  }

  /**
   * Fetches recorded/suggested `totalLaborCost` from `CareTasks_GetLaborCost` when opening Verify,
   * prefilling the field only while the user has not edited `totalLaborCost`.
   *
   * @param taskId - Care task UUID.
   * @returns {Promise<void>} Resolves once optional prefill finishes.
   */
  private async prefillSuggestedLaborCost(taskId: string): Promise<void> {
    const gen = ++this.laborCostGeneration;
    const owns = (): boolean =>
      !this.destroyed &&
      this.laborCostGeneration === gen &&
      this.detail().id === taskId &&
      this.verifyPanelOpen();

    const result = await this.service.getLaborCost(taskId, owns);
    if (!owns() || !result.ok) {
      return;
    }
    this.lastPrefilledLaborTaskId = taskId;
    const ctrl = this.verifyForm.controls.totalLaborCost;
    if (!ctrl.dirty && ctrl.value === null && typeof result.value.totalLaborCost === 'number') {
      ctrl.setValue(result.value.totalLaborCost);
    }
  }

  /**
   * Updates one photo entry in the `photoEntries` map without mutating prior snapshots.
   *
   * @param photoId - Attachment UUID.
   * @param entry - Replacement status entry.
   * @returns {void}
   */
  private setPhotoEntry(photoId: string, entry: PhotoBlobLoadEntry): void {
    const prev = this.photoEntries()[photoId];
    if (prev?.objectUrl && prev.objectUrl !== entry.objectUrl) {
      this.revokeSingleBlobUrl(prev.objectUrl);
    }
    this.photoEntries.update((map) => ({ ...map, [photoId]: entry }));
  }

  /**
   * Revokes a single object URL and removes it from `activeBlobUrls`.
   *
   * @param url - Object URL to revoke.
   * @returns {void}
   */
  private revokeSingleBlobUrl(url: string): void {
    this.activeBlobUrls.delete(url);
    safeRevokeBlobUrl(url);
  }

  /**
   * Revokes all tracked `blob:` URLs held by this panel.
   *
   * @returns {void}
   */
  private revokeAllBlobUrls(): void {
    for (const url of this.activeBlobUrls) {
      safeRevokeBlobUrl(url);
    }
    this.activeBlobUrls.clear();
  }

  /**
   * Closes rework/verification UI forms when task status leaves `Completed`.
   *
   * @returns {void}
   */
  private closeVerificationAndRework(): void {
    this.reworkDialogVisible.set(false);
    this.verifyPanelOpen.set(false);
    this.reworkForm.markAsPristine();
    this.verifyForm.markAsPristine();
  }

  /**
   * Resets all forms, photo blob URLs, and transient flags when switching to a different task `:id`.
   *
   * @returns {void}
   */
  private resetFormsAndState(): void {
    this.laborCostGeneration++;
    this.revokeAllBlobUrls();
    this.photoEntries.set({});
    this.closeVerificationAndRework();
    this.reworkSubmitted.set(false);
    this.reworkError.set(null);
    this.verifySubmitted.set(false);
    this.verifyError.set(null);
    this.verifyServerResourceErrors.set({});
    this.verifyForm.controls.resourceVerifications.clear();
    this.verifyRowMetas.set([]);
  }

  /**
   * Emits a success toast when global `MessageService` is available.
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
