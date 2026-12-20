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
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { FindingPhotoItemResponse as FindingPhotoItemDto } from '@api/models/finding-photo-item-response';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ImageModule } from 'primeng/image';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '@core/care-tasks/constants/care-task.constants';
import { INSPECTION_FINDING_LIMITS } from '@app/features/orchard-management/constants/inspection-finding.constants';
import {
  FindingPhotoBlobEntry,
  FindingPhotoUploadItem,
  InspectionFindingFailure,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { FindingService } from '../services/finding.service';
import {
  formatFileSizeBytes,
  generatePhotoIdempotencyKey,
  validatePhotoUploadFile,
} from '@core/care-tasks/utils/care-task.util';
import {
  canModifyFinding,
  canUploadFindingPhoto,
  remainingFindingPhotoSlots,
} from '@app/features/orchard-management/utils/inspection-finding.util';

/**
 * Safely calls `URL.createObjectURL` for image `File` or `Blob` instances.
 *
 * @param media - Image `File` or downloaded `Blob`.
 * @returns {string} Created `blob:` object URL or empty string when unsupported.
 */
function safeCreateObjectUrl(media: Blob): string {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(media);
  }
  return '';
}

/**
 * Safely calls `URL.revokeObjectURL` without throwing in constrained headless environments.
 *
 * @param url - Object URL previously returned by `URL.createObjectURL`.
 * @returns {void}
 */
function safeRevokeObjectUrl(url: string): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function' && url) {
    URL.revokeObjectURL(url);
  }
}

/**
 * Private abnormal finding photo gallery & upload workspace (`UC-064`) embedded inside `FindingDetail`:
 * - Downloads authenticated private images (`Findings_GetPhoto` `$Jpeg | $Png | $Webp`) as `Blob`
 *   with automatic `URL.revokeObjectURL` cleanup on unmount / finding change.
 * - Supports multi-file JPEG/PNG/WEBP `<= 10 MB` upload with `Idempotency-Key` UUIDv4,
 *   enforcing maximum 10 photos per finding and read-only lock when `status === 'Resolved'`.
 */
@Component({
  selector: 'app-finding-photo-panel',
  imports: [
    DatePipe,
    TranslatePipe,
    ButtonModule,
    ImageModule,
    MessageModule,
    SkeletonModule,
    TagModule,
  ],
  templateUrl: './finding-photo-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FindingPhotoPanel {
  private readonly service = inject(FindingService);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  /** Loaded finding detail DTO including `id`, `status`, and `photos[]`. */
  readonly detail = input.required<FindingDetailDto>();

  /** Emits whenever a photo upload succeeds so parent can silently reload `detail`. */
  readonly photoUploaded = output<void>();

  /** Requests full reload when backend reports `AlreadyResolved` or concurrency mismatch. */
  readonly reloadRequested = output<void>();

  protected readonly limits = INSPECTION_FINDING_LIMITS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly photoCountKey = '{{count}}/10 photos';

  private destroyed = false;
  private photoLoadGeneration = 0;
  private uploadGeneration = 0;
  private uidSeed = 0;
  private trackedFindingId: string | null = null;
  private readonly activeRemoteBlobUrls = new Set<string>();
  private readonly activeUploadPreviewUrls = new Set<string>();

  protected readonly photoEntries = signal<Readonly<Record<string, FindingPhotoBlobEntry>>>({});
  protected readonly uploadQueue = signal<readonly FindingPhotoUploadItem[]>([]);
  protected readonly pickerErrorKeys = signal<readonly string[]>([]);
  protected readonly panelError = signal<InspectionFindingFailure | null>(null);

  protected readonly existingPhotos = computed<readonly FindingPhotoItemDto[]>(
    () => this.detail().photos ?? [],
  );
  protected readonly isResolved = computed(() => !canModifyFinding(this.detail().status));
  protected readonly remainingSlots = computed(() =>
    remainingFindingPhotoSlots(this.existingPhotos().length, this.uploadQueue().length),
  );
  protected readonly canUpload = computed(() =>
    canUploadFindingPhoto(
      this.detail().status,
      this.existingPhotos().length + this.uploadQueue().length,
    ),
  );
  protected readonly hasUploadingItems = computed(() =>
    this.uploadQueue().some((item) => item.status === 'uploading'),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.photoLoadGeneration++;
      this.uploadGeneration++;
      this.revokeAllRemoteBlobUrls();
      this.revokeAllUploadPreviewUrls();
    });

    effect(() => {
      const finding = this.detail();
      const findingId = finding.id ?? null;
      const photos = finding.photos ?? [];
      const active = canModifyFinding(finding.status);

      untracked(() => {
        if (this.trackedFindingId !== null && this.trackedFindingId !== findingId) {
          this.resetForNewFinding(findingId);
        } else {
          this.trackedFindingId = findingId;
        }

        if (!active) {
          this.clearUploadQueue();
          this.pickerErrorKeys.set([]);
        } else {
          this.pruneSyncedUploads(photos);
        }

        if (findingId) {
          this.syncRemotePhotoBlobs(findingId, photos);
        }
      });
    });
  }

  /**
   * Reports whether an in-flight upload or unresolved failed upload draft exists
   * so `FindingDetail` can protect against accidental navigation loss.
   *
   * @returns {boolean} True when active or failed upload items remain in queue.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed || this.isResolved()) {
      return false;
    }
    return this.hasUploadingItems() || this.uploadQueue().some((item) => item.status === 'error');
  }

  /**
   * Handles file selection from `<input type="file">`, validating size/MIME rules and remaining
   * 10-photo cap before staging preview URLs and starting uploads.
   *
   * @param event - DOM file input change event.
   * @returns {void}
   */
  onFilesSelected(event: Event): void {
    const inputEl = event.target instanceof HTMLInputElement ? event.target : null;
    const files = inputEl?.files ? Array.from(inputEl.files) : [];
    if (inputEl) {
      inputEl.value = '';
    }

    const finding = this.detail();
    const findingId = finding.id;
    if (files.length === 0 || !findingId || this.isResolved()) {
      return;
    }

    this.panelError.set(null);
    const errors: string[] = [];
    let slots = remainingFindingPhotoSlots(this.existingPhotos().length, this.uploadQueue().length);

    if (slots <= 0) {
      this.pickerErrorKeys.set(['Maximum limit of 10 photos per finding has been reached.']);
      return;
    }

    const added: FindingPhotoUploadItem[] = [];
    for (const file of files) {
      if (slots <= 0) {
        if (
          !errors.includes(
            'Some selected photos were skipped because a finding allows at most 10 photos.',
          )
        ) {
          errors.push(
            'Some selected photos were skipped because a finding allows at most 10 photos.',
          );
        }
        continue;
      }

      const check = validatePhotoUploadFile(file);
      if (!check.valid) {
        if (!errors.includes(check.errorKey)) {
          errors.push(check.errorKey);
        }
        continue;
      }

      const previewUrl = safeCreateObjectUrl(file);
      if (previewUrl) {
        this.activeUploadPreviewUrls.add(previewUrl);
      }

      added.push({
        uid: `finding-photo-${++this.uidSeed}`,
        file,
        fileName: file.name,
        fileSize: file.size,
        contentType: check.contentType,
        localPreviewUrl: previewUrl,
        idempotencyKey: generatePhotoIdempotencyKey(),
        status: 'uploading',
        attachmentId: null,
        errorKey: null,
        rotateIdempotencyKeyOnRetry: false,
      });
      slots--;
    }

    this.pickerErrorKeys.set(errors);
    if (added.length === 0) {
      return;
    }

    this.uploadQueue.update((prev) => [...prev, ...added]);
    const uploadGen = this.uploadGeneration;
    for (const item of added) {
      void this.performPhotoUpload(findingId, item.uid, uploadGen);
    }
  }

  /**
   * Retries a failed photo upload item, rotating `Idempotency-Key` only after `410` or `422`.
   *
   * @param uid - Queue item client UID.
   * @returns {void}
   */
  retryUpload(uid: string): void {
    const findingId = this.detail().id;
    const item = this.uploadQueue().find((entry) => entry.uid === uid);
    if (!findingId || !item || item.status !== 'error' || this.isResolved()) {
      return;
    }

    const nextKey = item.rotateIdempotencyKeyOnRetry
      ? generatePhotoIdempotencyKey()
      : item.idempotencyKey;

    this.uploadQueue.update((queue) =>
      queue.map((entry) =>
        entry.uid === uid
          ? {
              ...entry,
              status: 'uploading',
              idempotencyKey: nextKey,
              errorKey: null,
              rotateIdempotencyKeyOnRetry: false,
            }
          : entry,
      ),
    );

    void this.performPhotoUpload(findingId, uid, this.uploadGeneration);
  }

  /**
   * Removes a queued/failed upload item and revokes its local `blob:` preview URL.
   *
   * @param uid - Queue item client UID.
   * @returns {void}
   */
  removeQueuedItem(uid: string): void {
    const target = this.uploadQueue().find((entry) => entry.uid === uid);
    if (!target || target.status === 'uploading') {
      return;
    }
    this.revokeUploadPreviewUrl(target.localPreviewUrl);
    this.uploadQueue.update((queue) => queue.filter((entry) => entry.uid !== uid));
  }

  /**
   * Retries downloading a single remote private finding photo `Blob` (`Findings_GetPhoto`).
   *
   * @param photo - Remote `FindingPhotoItemDto` metadata.
   * @returns {void}
   */
  retryLoadPhoto(photo: FindingPhotoItemDto): void {
    const findingId = this.detail().id;
    if (!findingId || !photo.id) {
      return;
    }
    void this.fetchRemotePhotoBlob(findingId, photo, this.photoLoadGeneration);
  }

  /**
   * Emits a reload request to parent `FindingDetail`.
   *
   * @returns {void}
   */
  onReloadRequested(): void {
    this.reloadRequested.emit();
  }

  /**
   * Looks up reactive Blob fetch entry for a remote photo ID.
   *
   * @param photoId - Photo UUID.
   * @returns {FindingPhotoBlobEntry | undefined} Load status entry or undefined.
   */
  getPhotoEntry(photoId: string | undefined): FindingPhotoBlobEntry | undefined {
    if (!photoId) {
      return undefined;
    }
    return this.photoEntries()[photoId];
  }

  /**
   * Formats byte counts into compact UI labels (`B`, `KB`, `MB`).
   *
   * @param bytes - File byte size.
   * @returns {string} Formatted file size label.
   */
  formatBytes(bytes: number | null | undefined): string {
    return formatFileSizeBytes(bytes);
  }

  /**
   * Executes one multipart upload attempt for `uid` and handles idempotency key rotation or `AlreadyResolved`.
   *
   * @param findingId - Finding UUID.
   * @param uid - Local queue item UID.
   * @param expectedGen - Upload generation token captured when queued.
   * @returns {Promise<void>} Completes once queue item updates and reload notification fires.
   */
  private async performPhotoUpload(
    findingId: string,
    uid: string,
    expectedGen: number,
  ): Promise<void> {
    const currentItem = this.uploadQueue().find((entry) => entry.uid === uid);
    if (!currentItem) {
      return;
    }

    const owns = (): boolean =>
      !this.destroyed &&
      this.uploadGeneration === expectedGen &&
      this.detail().id === findingId &&
      canModifyFinding(this.detail().status);

    const res = await this.service.uploadPhoto(
      findingId,
      currentItem.file,
      currentItem.idempotencyKey,
      owns,
    );
    if (!owns()) {
      return;
    }

    if (res.ok) {
      this.uploadQueue.update((queue) =>
        queue.map((entry) =>
          entry.uid === uid
            ? {
                ...entry,
                status: 'uploaded',
                attachmentId: res.value.id,
                errorKey: null,
              }
            : entry,
        ),
      );
      this.notifySuccessToast('Photo uploaded.');
      this.photoUploaded.emit();
      return;
    }

    if (res.error.kind === 'discarded') {
      return;
    }

    if (res.error.kind === 'alreadyResolved') {
      this.panelError.set(res.error);
      this.clearUploadQueue();
      this.reloadRequested.emit();
      return;
    }

    if (
      res.error.kind === 'tooManyPhotos' ||
      res.error.errorCode === API_ERROR_CODES.Finding_TooManyPhotos
    ) {
      this.panelError.set(res.error);
    }

    const shouldRotate =
      res.error.errorCode === CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseExpired ||
      res.error.errorCode === CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.IdempotencyKeyPayloadMismatch;

    this.uploadQueue.update((queue) =>
      queue.map((entry) =>
        entry.uid === uid
          ? {
              ...entry,
              status: 'error',
              errorKey: res.error.messageKey,
              rotateIdempotencyKeyOnRetry: shouldRotate,
            }
          : entry,
      ),
    );
  }

  /**
   * Synchronizes remote `Blob` photo entries against `detail().photos`, revoking removed entries
   * and loading any uncached photos without cancelling healthy concurrent fetches.
   *
   * @param findingId - Active finding UUID.
   * @param photos - Latest saved `FindingPhotoItemDto[]` from `FindingDetailDto`.
   * @returns {void}
   */
  private syncRemotePhotoBlobs(findingId: string, photos: readonly FindingPhotoItemDto[]): void {
    const validIds = new Set(
      photos.map((p) => p.id).filter((id): id is string => typeof id === 'string' && id.length > 0),
    );
    const current = this.photoEntries();
    const next: Record<string, FindingPhotoBlobEntry> = {};
    let changed = false;

    for (const [photoId, entry] of Object.entries(current)) {
      if (validIds.has(photoId)) {
        next[photoId] = entry;
      } else {
        if (entry.objectUrl) {
          this.revokeRemoteBlobUrl(entry.objectUrl);
        }
        changed = true;
      }
    }

    if (changed) {
      this.photoEntries.set(next);
    }

    const gen = this.photoLoadGeneration;
    for (const photo of photos) {
      if (!photo.id) {
        continue;
      }
      const existing = next[photo.id];
      if (!existing || (existing.status !== 'ready' && existing.status !== 'loading')) {
        void this.fetchRemotePhotoBlob(findingId, photo, gen);
      }
    }
  }

  /**
   * Fetches one private finding photo `Blob` (`Findings_GetPhoto`), creates a tracked object URL,
   * and records error fallback keys on failure.
   *
   * @param findingId - Finding UUID.
   * @param photo - Photo attachment DTO.
   * @param expectedGen - Photo load generation captured prior to `await`.
   * @returns {Promise<void>} Completes once entry updates or discards cleanly.
   */
  private async fetchRemotePhotoBlob(
    findingId: string,
    photo: FindingPhotoItemDto,
    expectedGen: number,
  ): Promise<void> {
    const photoId = photo.id;
    if (!photoId) {
      return;
    }

    this.setRemotePhotoEntry(photoId, {
      photoId,
      status: 'loading',
      objectUrl: null,
      errorKey: null,
    });

    const owns = (): boolean =>
      !this.destroyed && this.photoLoadGeneration === expectedGen && this.detail().id === findingId;

    const result = await this.service.getPhotoBlob(findingId, photoId, photo.contentType, owns);
    if (!owns()) {
      return;
    }

    if (result.ok) {
      const objectUrl = safeCreateObjectUrl(result.value);
      if (objectUrl) {
        this.activeRemoteBlobUrls.add(objectUrl);
      }
      this.setRemotePhotoEntry(photoId, {
        photoId,
        status: 'ready',
        objectUrl: objectUrl || null,
        errorKey: null,
      });
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }

    this.setRemotePhotoEntry(photoId, {
      photoId,
      status: 'error',
      objectUrl: null,
      errorKey: result.error.messageKey,
    });
  }

  /**
   * Prunes uploaded queue drafts once parent `detail().photos` contains their server `id`.
   *
   * @param photos - Refreshed remote photos array.
   * @returns {void}
   */
  private pruneSyncedUploads(photos: readonly FindingPhotoItemDto[]): void {
    const syncedIds = new Set(photos.map((p) => p.id).filter((id): id is string => Boolean(id)));
    const queue = this.uploadQueue();
    const keep: FindingPhotoUploadItem[] = [];
    let removed = false;

    for (const item of queue) {
      if (item.status === 'uploaded' && item.attachmentId && syncedIds.has(item.attachmentId)) {
        this.revokeUploadPreviewUrl(item.localPreviewUrl);
        removed = true;
      } else {
        keep.push(item);
      }
    }

    if (removed) {
      this.uploadQueue.set(keep);
    }
  }

  /**
   * Updates a single remote photo map entry and revokes superseded object URLs.
   *
   * @param photoId - Attachment UUID.
   * @param entry - Replacement Blob load state entry.
   * @returns {void}
   */
  private setRemotePhotoEntry(photoId: string, entry: FindingPhotoBlobEntry): void {
    const prev = this.photoEntries()[photoId];
    if (prev?.objectUrl && prev.objectUrl !== entry.objectUrl) {
      this.revokeRemoteBlobUrl(prev.objectUrl);
    }
    this.photoEntries.update((map) => ({ ...map, [photoId]: entry }));
  }

  /**
   * Revokes a single remote photo object URL and untacks it.
   *
   * @param url - Remote object URL to revoke.
   * @returns {void}
   */
  private revokeRemoteBlobUrl(url: string): void {
    this.activeRemoteBlobUrls.delete(url);
    safeRevokeObjectUrl(url);
  }

  /**
   * Revokes all tracked remote photo `blob:` object URLs.
   *
   * @returns {void}
   */
  private revokeAllRemoteBlobUrls(): void {
    for (const url of this.activeRemoteBlobUrls) {
      safeRevokeObjectUrl(url);
    }
    this.activeRemoteBlobUrls.clear();
  }

  /**
   * Revokes a single local upload preview `blob:` object URL.
   *
   * @param url - Local upload preview URL to revoke.
   * @returns {void}
   */
  private revokeUploadPreviewUrl(url: string): void {
    this.activeUploadPreviewUrls.delete(url);
    safeRevokeObjectUrl(url);
  }

  /**
   * Revokes all tracked local upload preview `blob:` URLs.
   *
   * @returns {void}
   */
  private revokeAllUploadPreviewUrls(): void {
    for (const url of this.activeUploadPreviewUrls) {
      safeRevokeObjectUrl(url);
    }
    this.activeUploadPreviewUrls.clear();
  }

  /**
   * Clears upload queue drafts and revokes their local preview URLs.
   *
   * @returns {void}
   */
  private clearUploadQueue(): void {
    this.revokeAllUploadPreviewUrls();
    this.uploadQueue.set([]);
  }

  /**
   * Resets all cached photo blobs and upload drafts when navigating to a different finding ID.
   *
   * @param nextFindingId - Newly tracked finding UUID.
   * @returns {void}
   */
  private resetForNewFinding(nextFindingId: string | null): void {
    this.trackedFindingId = nextFindingId;
    this.photoLoadGeneration++;
    this.uploadGeneration++;
    this.revokeAllRemoteBlobUrls();
    this.photoEntries.set({});
    this.clearUploadQueue();
    this.pickerErrorKeys.set([]);
    this.panelError.set(null);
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
