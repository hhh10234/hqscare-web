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
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Image } from 'primeng/image';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import {
  CARE_TASK_EXECUTION_LIMITS,
  CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES,
} from '@core/care-tasks/constants/care-task.constants';
import { CareTaskFailure, PhotoUploadDraftItem } from '@core/care-tasks/models/care-task.model';
import { CareTaskService } from '../services/care-task.service';
import {
  canCompleteCareTask,
  canStartCareTask,
  formatFileSizeBytes,
  generatePhotoIdempotencyKey,
  toCompleteCareTaskRequest,
  validatePhotoUploadFile,
} from '@core/care-tasks/utils/care-task.util';

/**
 * Validator enforcing maximum trimmed length on optional completion notes (`<= 500` chars).
 *
 * @param maxLength - Maximum trimmed character count.
 * @returns {(control: AbstractControl) => ValidationErrors | null} Angular validator function.
 */
function trimmedMaxLengthValidator(
  maxLength: number,
): (control: AbstractControl) => ValidationErrors | null {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw: unknown = control.value;
    if (typeof raw !== 'string') {
      return null;
    }
    return raw.trim().length > maxLength ? { maxlength: true } : null;
  };
}

/**
 * Safely calls `URL.revokeObjectURL` without throwing in headless or constrained test environments.
 *
 * @param url - Object URL created via `URL.createObjectURL`.
 * @returns {void}
 */
function safeRevokeObjectUrl(url: string): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function' && url) {
    URL.revokeObjectURL(url);
  }
}

/**
 * Safely creates a local preview object URL from a `File` when supported by the runtime.
 *
 * @param file - Image `File` selected by the user.
 * @returns {string} Created `blob:` URL or empty string when unsupported.
 */
function safeCreateObjectUrl(file: File): string {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(file);
  }
  return '';
}

/**
 * Owner care task execution workspace embedded in `CareTaskDetail` (`UC-057`):
 * - `POST /api/care-tasks/{id}/start` (`Scheduled` -> `InProgress`)
 * - `POST /api/care-tasks/{id}/photos` (`multipart/form-data`, client JPEG/PNG/WEBP + size guard, UUIDv4 `Idempotency-Key`)
 * - `POST /api/care-tasks/{id}/complete` (`1..10` staged photos + optional notes `<= 500`)
 */
@Component({
  selector: 'app-care-task-execution-panel',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    Image,
    Message,
    Tag,
    Textarea,
    AppFormLabelComponent,
  ],
  templateUrl: './care-task-execution-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskExecutionPanel {
  private readonly service = inject(CareTaskService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  /** Current loaded care task detail DTO from parent `CareTaskDetail`. */
  readonly detail = input.required<CareTaskDetailDto>();

  /** Emits localized English success key whenever a lifecycle execution mutation succeeds. */
  readonly taskMutated = output<string>();

  /** Requests silent detail reload on concurrency conflict or status transition mismatch. */
  readonly reloadRequested = output<void>();

  protected readonly limits = CARE_TASK_EXECUTION_LIMITS;
  protected readonly photoSelectionHintKey =
    'JPEG, PNG, or WEBP up to 10 MB each ({{count}}/10 selected)';
  protected readonly uploadedReadyKey = '{{uploaded}} ready to submit';

  private destroyed = false;
  private generation = 0;
  private uidSeed = 0;
  private readonly draftKey = computed(() => {
    const { id, rowVersion, status, executionMethod } = this.detail();
    return JSON.stringify([id, rowVersion, status, executionMethod]);
  });
  private trackedKey: string | null = null;
  private readonly activePreviewUrls = new Set<string>();

  protected readonly submittingStart = signal(false);
  protected readonly submittingComplete = signal(false);
  protected readonly actionError = signal<CareTaskFailure | null>(null);
  protected readonly pickerErrorKeys = signal<readonly string[]>([]);
  protected readonly stagedPhotos = signal<readonly PhotoUploadDraftItem[]>([]);
  protected readonly completionSubmitted = signal(false);
  protected readonly serverFieldErrors = signal<Readonly<Record<string, string>>>({});

  readonly completionForm = this.fb.group({
    completionNotes: this.fb.control('', [
      trimmedMaxLengthValidator(CARE_TASK_EXECUTION_LIMITS.completionNotesMaxLength),
    ]),
  });

  protected readonly canStart = computed(() => canStartCareTask(this.detail().status));
  protected readonly canComplete = computed(
    () => this.detail().executionMethod === 'Personal' && canCompleteCareTask(this.detail().status),
  );
  protected readonly isVisible = computed(() => this.canStart() || this.canComplete());
  protected readonly isBusy = computed(
    () => this.submittingStart() || this.submittingComplete() || this.service.saving(),
  );
  protected readonly hasUploadingPhotos = computed(() =>
    this.stagedPhotos().some((item) => item.status === 'uploading'),
  );
  protected readonly uploadedAttachmentIds = computed(() =>
    this.stagedPhotos()
      .filter(
        (item): item is PhotoUploadDraftItem & { attachmentId: string } =>
          item.status === 'uploaded' && item.attachmentId !== null,
      )
      .map((item) => item.attachmentId),
  );
  protected readonly remainingPhotoSlots = computed(() =>
    Math.max(0, CARE_TASK_EXECUTION_LIMITS.photoMaxCount - this.stagedPhotos().length),
  );
  protected readonly showWorkerHint = computed(() => this.detail().executionMethod === 'Worker');

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.generation++;
      this.revokeAllPreviewUrls();
    });

    effect(() => {
      const key = this.draftKey();
      untracked(() => {
        if (this.trackedKey !== null && this.trackedKey !== key) {
          this.resetExecutionDraftState();
        }
        this.trackedKey = key;
      });
    });
  }

  /**
   * Checks that the current input still owns the staged work, even before the reset effect runs.
   * @returns {boolean} Whether actions can use this draft.
   */
  private ownsDraft(): boolean {
    return !this.destroyed && this.trackedKey === this.draftKey();
  }

  /**
   * Reports whether staged photos, active uploads, in-flight submissions, or dirty notes
   * require confirmation before navigating away.
   *
   * @returns {boolean} True when unsaved execution work is active.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed) {
      return false;
    }
    if (this.submittingStart() || this.submittingComplete() || this.hasUploadingPhotos()) {
      return true;
    }
    if (this.canComplete() && (this.stagedPhotos().length > 0 || this.completionForm.dirty)) {
      return true;
    }
    return false;
  }

  /**
   * Transitions the current `Scheduled` care task to `InProgress` (`POST /api/care-tasks/{id}/start`).
   *
   * @returns {Promise<void>} Resolves once transition settles and parent reload notification fires.
   */
  async onStartTask(): Promise<void> {
    const task = this.detail();
    if (!this.ownsDraft() || !canStartCareTask(task.status) || this.isBusy()) {
      return;
    }

    this.submittingStart.set(true);
    this.actionError.set(null);

    const capturedTaskId = task.id;
    const generation = this.generation;
    const owns = (): boolean => this.ownsDraft() && generation === this.generation;
    const result = await this.service.startTask(capturedTaskId, task.rowVersion, owns);

    if (!owns()) {
      return;
    }
    this.submittingStart.set(false);

    if (result.ok) {
      const successKey = 'Care task started and is now in progress.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.actionError.set(result.error);
    if (result.error.kind === 'invalidTransition' || result.error.kind === 'notFound') {
      this.reloadRequested.emit();
    }
  }

  /**
   * Validates selected image files (`JPEG | PNG | WEBP`, `<= 10 MB`, `<= 10` total photos),
   * creates local `blob:` thumbnail previews, and uploads each valid file with UUIDv4 `Idempotency-Key`.
   *
   * @param event - Native file input `change` event.
   * @returns {void}
   */
  onPhotoFilesSelected(event: Event): void {
    const input = event.target instanceof HTMLInputElement ? event.target : null;
    const files = input?.files ? Array.from(input.files) : [];
    if (input) {
      input.value = '';
    }
    if (
      !this.ownsDraft() ||
      files.length === 0 ||
      !this.canComplete() ||
      this.submittingComplete()
    ) {
      return;
    }

    this.pickerErrorKeys.set([]);
    this.actionError.set(null);
    this.clearServerFieldError('photoAttachmentIds');

    const errors: string[] = [];
    const newDrafts: PhotoUploadDraftItem[] = [];
    let remaining = this.remainingPhotoSlots();

    for (const file of files) {
      const validation = validatePhotoUploadFile(file);
      if (!validation.valid) {
        if (!errors.includes(validation.errorKey)) {
          errors.push(validation.errorKey);
        }
        continue;
      }

      if (remaining <= 0) {
        const limitKey = 'You can attach at most 10 completion photos.';
        if (!errors.includes(limitKey)) {
          errors.push(limitKey);
        }
        continue;
      }

      const previewUrl = safeCreateObjectUrl(file);
      if (previewUrl) {
        this.activePreviewUrls.add(previewUrl);
      }

      remaining--;
      newDrafts.push({
        uid: `exec-photo-${++this.uidSeed}`,
        file,
        fileName: file.name,
        fileSize: file.size,
        contentType: validation.contentType,
        localPreviewUrl: previewUrl,
        idempotencyKey: generatePhotoIdempotencyKey(),
        status: 'uploading',
        attachmentId: null,
        errorKey: null,
        rotateIdempotencyKeyOnRetry: false,
      });
    }

    if (errors.length > 0) {
      this.pickerErrorKeys.set(errors);
    }

    if (newDrafts.length === 0) {
      return;
    }

    this.stagedPhotos.update((prev) => [...prev, ...newDrafts]);
    const taskId = this.detail().id;
    for (const draft of newDrafts) {
      void this.performPhotoUpload(taskId, draft.uid);
    }
  }

  /**
   * Retries a failed staged photo upload, preserving its UUIDv4 `Idempotency-Key`
   * unless `410 LeaseExpired` or `422 IdempotencyKeyPayloadMismatch` required key rotation.
   *
   * @param uid - Client staged photo draft UID.
   * @returns {void}
   */
  retryPhotoUpload(uid: string): void {
    if (!this.ownsDraft() || !this.canComplete()) return;
    const existing = this.stagedPhotos().find((item) => item.uid === uid);
    if (!existing || existing.status !== 'error' || this.submittingComplete()) {
      return;
    }

    const nextKey = existing.rotateIdempotencyKeyOnRetry
      ? generatePhotoIdempotencyKey()
      : existing.idempotencyKey;

    this.stagedPhotos.update((items) =>
      items.map((item) =>
        item.uid === uid
          ? {
              ...item,
              status: 'uploading',
              errorKey: null,
              idempotencyKey: nextKey,
              rotateIdempotencyKeyOnRetry: false,
            }
          : item,
      ),
    );

    void this.performPhotoUpload(this.detail().id, uid);
  }

  /**
   * Removes a staged completion photo from the queue and immediately revokes its local `blob:` URL.
   *
   * @param uid - Client staged photo draft UID.
   * @returns {void}
   */
  removeStagedPhoto(uid: string): void {
    if (!this.ownsDraft() || !this.canComplete()) return;
    const target = this.stagedPhotos().find((item) => item.uid === uid);
    if (!target) {
      return;
    }
    this.stagedPhotos.update((items) => items.filter((item) => item.uid !== uid));
    this.revokePreviewUrl(target.localPreviewUrl);
  }

  /**
   * Validates staged photo count (`1..10`) and completion notes, then submits `POST /api/care-tasks/{id}/complete`.
   *
   * @returns {Promise<void>} Resolves once completion settles and resets staged draft state on success.
   */
  async submitCompletion(): Promise<void> {
    const task = this.detail();
    if (!this.ownsDraft() || !this.canComplete() || this.isBusy() || this.hasUploadingPhotos()) {
      return;
    }

    this.completionSubmitted.set(true);
    this.actionError.set(null);
    this.serverFieldErrors.set({});
    this.completionForm.markAllAsTouched();

    const attachmentIds = this.uploadedAttachmentIds();
    if (
      this.completionForm.invalid ||
      attachmentIds.length < CARE_TASK_EXECUTION_LIMITS.photoMinCount ||
      attachmentIds.length > CARE_TASK_EXECUTION_LIMITS.photoMaxCount
    ) {
      return;
    }

    this.submittingComplete.set(true);
    const capturedTaskId = task.id;
    const generation = this.generation;
    const owns = (): boolean => this.ownsDraft() && generation === this.generation;
    const payload = toCompleteCareTaskRequest(
      attachmentIds,
      this.completionForm.controls.completionNotes.value,
      task.rowVersion,
    );

    const result = await this.service.completeTask(capturedTaskId, payload, owns);
    if (!owns()) {
      return;
    }
    this.submittingComplete.set(false);

    if (result.ok) {
      this.resetExecutionDraftState();
      const successKey = 'Care task completion report submitted for verification.';
      this.notifySuccessToast(successKey);
      this.taskMutated.emit(successKey);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }
    this.actionError.set(result.error);
    this.serverFieldErrors.set(result.error.fieldErrors);
    if (result.error.kind === 'invalidTransition' || result.error.kind === 'notFound') {
      this.reloadRequested.emit();
    }
  }

  /**
   * Emits a reload request so parent `CareTaskDetail` refreshes the latest task `rowVersion` after conflict.
   *
   * @returns {void}
   */
  onReloadRequested(): void {
    this.actionError.set(null);
    this.reloadRequested.emit();
  }

  /**
   * Formats file byte sizes for photo queue rows (`B`, `KB`, `MB`).
   *
   * @param bytes - File byte size.
   * @returns {string} Compact formatted file size.
   */
  protected formatBytes(bytes: number): string {
    return formatFileSizeBytes(bytes);
  }

  /**
   * Returns localized photo count/attachment validation error key when completion is submitted without `1..10` photos.
   *
   * @returns {string | null} Localized error key or null when valid.
   */
  protected getPhotosValidationError(): string | null {
    const serverErr = this.serverFieldErrors()['photoAttachmentIds'];
    if (serverErr) {
      return serverErr;
    }
    if (!this.completionSubmitted()) {
      return null;
    }
    const count = this.uploadedAttachmentIds().length;
    if (count < CARE_TASK_EXECUTION_LIMITS.photoMinCount) {
      return 'Upload at least one completion photo (maximum 10).';
    }
    if (count > CARE_TASK_EXECUTION_LIMITS.photoMaxCount) {
      return 'You can attach at most 10 completion photos.';
    }
    return null;
  }

  /**
   * Returns localized validation error key for `completionNotes`.
   *
   * @returns {string | null} Localized error key or null when valid.
   */
  protected getNotesError(): string | null {
    const ctrl = this.completionForm.controls.completionNotes;
    if (ctrl.invalid && (ctrl.touched || ctrl.dirty || this.completionSubmitted())) {
      if (ctrl.errors?.['maxlength']) {
        return 'Completion notes must not exceed 500 characters.';
      }
    }
    return this.serverFieldErrors()['completionNotes'] ?? null;
  }

  /**
   * Returns true when action failure indicates an optimistic concurrency conflict or stale status transition.
   *
   * @returns {boolean} True when conflict reload CTA should display.
   */
  protected showConflictReloadButton(): boolean {
    const kind = this.actionError()?.kind;
    return kind === 'conflict' || kind === 'invalidTransition';
  }

  /**
   * Executes one photo upload request for a staged draft item while guarding active task ID and queue generation.
   *
   * @param taskId - Captured care task UUID.
   * @param uid - Staged photo draft UID.
   * @returns {Promise<void>} Resolves once upload status settles on the queue item.
   */
  private async performPhotoUpload(taskId: string, uid: string): Promise<void> {
    if (!this.ownsDraft() || !this.canComplete() || this.detail().id !== taskId) return;
    const capturedGen = this.generation;
    const item = this.stagedPhotos().find((entry) => entry.uid === uid);
    if (!item) {
      return;
    }

    const owns = (): boolean =>
      this.ownsDraft() &&
      capturedGen === this.generation &&
      this.detail().id === taskId &&
      this.stagedPhotos().some((entry) => entry.uid === uid);

    const result = await this.service.uploadPhoto(taskId, item.file, item.idempotencyKey, owns);
    if (!owns()) {
      return;
    }

    if (result.ok) {
      this.stagedPhotos.update((items) =>
        items.map((entry) =>
          entry.uid === uid
            ? {
                ...entry,
                status: 'uploaded',
                attachmentId: result.value.id,
                errorKey: null,
                rotateIdempotencyKeyOnRetry: false,
              }
            : entry,
        ),
      );
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }

    const mustRotateKey =
      result.error.errorCode === CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseExpired ||
      result.error.errorCode ===
        CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.IdempotencyKeyPayloadMismatch;

    this.stagedPhotos.update((items) =>
      items.map((entry) =>
        entry.uid === uid
          ? {
              ...entry,
              status: 'error',
              attachmentId: null,
              errorKey: result.error.messageKey,
              rotateIdempotencyKeyOnRetry: mustRotateKey,
            }
          : entry,
      ),
    );
  }

  /**
   * Emits a PrimeNG success toast when global `MessageService` is available.
   *
   * @param messageKey - English translation key for success summary.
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

  /**
   * Removes a single key from `serverFieldErrors`.
   *
   * @param field - Field name to clear.
   * @returns {void}
   */
  private clearServerFieldError(field: string): void {
    const current = this.serverFieldErrors();
    if (!Object.prototype.hasOwnProperty.call(current, field)) {
      return;
    }
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(current)) {
      if (k !== field) {
        next[k] = v;
      }
    }
    this.serverFieldErrors.set(next);
  }

  /**
   * Revokes a single tracked `blob:` URL and deletes it from the active preview registry.
   *
   * @param url - Object URL to release.
   * @returns {void}
   */
  private revokePreviewUrl(url: string): void {
    if (!url) {
      return;
    }
    this.activePreviewUrls.delete(url);
    safeRevokeObjectUrl(url);
  }

  /**
   * Revokes all tracked `blob:` preview URLs across current staged photos.
   *
   * @returns {void}
   */
  private revokeAllPreviewUrls(): void {
    for (const url of this.activePreviewUrls) {
      safeRevokeObjectUrl(url);
    }
    this.activePreviewUrls.clear();
  }

  /**
   * Clears staged photo drafts, revokes object URLs, and resets execution form/error state.
   *
   * @returns {void}
   */
  private resetExecutionDraftState(): void {
    this.generation++;
    this.revokeAllPreviewUrls();
    this.stagedPhotos.set([]);
    this.pickerErrorKeys.set([]);
    this.actionError.set(null);
    this.serverFieldErrors.set({});
    this.completionSubmitted.set(false);
    this.completionForm.reset({ completionNotes: '' });
    this.completionForm.markAsPristine();
    this.submittingStart.set(false);
    this.submittingComplete.set(false);
  }
}
