import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import {
  WORKER_PORTAL_COMPLETION_NOTES_MAX_LENGTH,
  WORKER_PORTAL_MAX_COMPLETION_PHOTOS,
} from '../constants/worker-portal.constants';
import { WorkerPhotoQueueItem } from '../models/worker-portal.model';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';

/**
 * Private photo upload staging (`Idempotency-Key`, local `blob:` preview + revoke) and final task completion form (`UC-061`, `FE-WP-012`).
 */
@Component({
  selector: 'app-worker-completion-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppFormLabelComponent, Button, FormsModule, Message, Tag, Textarea, TranslatePipe],
  templateUrl: './worker-completion-panel.html',
})
export class WorkerCompletionPanel {
  readonly viewReport = output<void>();

  protected readonly facade = inject(WorkerPortalFacadeService);

  protected readonly maxPhotos = WORKER_PORTAL_MAX_COMPLETION_PHOTOS;
  protected readonly notesMaxLength = WORKER_PORTAL_COMPLETION_NOTES_MAX_LENGTH;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly photoCounterKey = '{{count}}/10 photos';

  protected readonly completionNotes = signal<string>('');
  protected readonly clientNotesError = signal<string | null>(null);

  /** Indicates whether final task completion is permitted (`status === 'InProgress'`). */
  protected readonly isWritable = computed<boolean>(
    () => this.facade.taskDetail()?.status === 'InProgress',
  );

  /** Number of successfully staged completion photos currently in queue. */
  protected readonly uploadedCount = computed<number>(
    () => this.facade.photoQueue().filter((item) => item.status === 'uploaded').length,
  );

  /** Indicates whether any staged photo upload is still in flight. */
  protected readonly hasPendingUploads = computed<boolean>(() =>
    this.facade.photoQueue().some((item) => item.status === 'uploading'),
  );

  /** Determines whether the completion submit button is enabled. */
  protected readonly canSubmitCompletion = computed<boolean>(() => {
    return (
      this.isWritable() &&
      !this.hasPendingUploads() &&
      this.uploadedCount() >= 1 &&
      this.uploadedCount() <= WORKER_PORTAL_MAX_COMPLETION_PHOTOS &&
      !this.facade.completeSubmitting() &&
      this.facade.completeCommitUnknown() === null
    );
  });

  /** Resolved error key for completion notes combining client checks and backend validation. */
  protected readonly activeNotesError = computed<string | null>(
    () =>
      this.clientNotesError() ?? this.facade.completeError()?.fieldErrors.completionNotes ?? null,
  );

  /**
   * Resolves queue photo status translation key.
   *
   * @param {WorkerPhotoQueueItem['status']} status - Queue upload status.
   * @returns {string} Localized status text key.
   */
  protected resolveQueueStatusKey(status: WorkerPhotoQueueItem['status']): string {
    if (status === 'uploaded') {
      return 'Uploaded';
    }
    if (status === 'uploading') {
      return 'Uploading...';
    }
    if (status === 'commitUnknown') {
      return 'Upload outcome unknown';
    }
    return 'Upload failed';
  }

  /**
   * Resolves PrimeNG tag severity for a queued photo upload status.
   *
   * @param {WorkerPhotoQueueItem['status']} status - Queue upload status.
   * @returns {'info' | 'success' | 'warn' | 'danger'} Tag severity.
   */
  protected resolveQueueStatusSeverity(
    status: WorkerPhotoQueueItem['status'],
  ): 'info' | 'success' | 'warn' | 'danger' {
    if (status === 'uploaded') {
      return 'success';
    }
    if (status === 'uploading') {
      return 'info';
    }
    if (status === 'commitUnknown') {
      return 'warn';
    }
    return 'danger';
  }

  /**
   * Reads selected files from the native file picker and resets the input element so identical filenames can be re-picked.
   *
   * @param {Event} event - DOM file input `change` event.
   * @returns {Promise<void>}
   */
  protected async onFilesSelected(event: Event): Promise<void> {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.files || target.files.length === 0) {
      return;
    }
    const files = Array.from(target.files);
    target.value = '';
    await this.facade.addAndUploadPhotos(files);
  }

  /**
   * Retries a failed or `CommitUnknown` photo upload while keeping `Idempotency-Key` intact when required.
   *
   * @param {string} clientId - Target queue item identifier.
   * @returns {Promise<void>}
   */
  protected async onRetryPhoto(clientId: string): Promise<void> {
    await this.facade.retryPhotoUpload(clientId);
  }

  /**
   * Removes a staged photo and immediately revokes its tracked `blob:` URL.
   *
   * @param {string} clientId - Target queue item identifier.
   * @returns {void}
   */
  protected onRemovePhoto(clientId: string): void {
    this.facade.removeQueuedPhoto(clientId);
  }

  /**
   * Updates optional completion notes draft and clears client length error.
   *
   * @param {string} value - Textarea input string.
   * @returns {void}
   */
  protected onNotesChange(value: string): void {
    this.completionNotes.set(value);
    this.clientNotesError.set(null);
  }

  /**
   * Validates completion notes (`<= 500` chars) and submits `WorkerPortal_CompleteTask`.
   *
   * @returns {Promise<void>}
   */
  protected async onSubmitCompletion(): Promise<void> {
    const trimmed = this.completionNotes().trim();
    if (trimmed.length > WORKER_PORTAL_COMPLETION_NOTES_MAX_LENGTH) {
      this.clientNotesError.set('Completion notes must not exceed 500 characters.');
      return;
    }
    this.clientNotesError.set(null);
    const completed = await this.facade.submitCompleteTask(trimmed);
    if (completed) {
      this.completionNotes.set('');
    }
  }

  /**
   * Reloads latest `WorkerTaskDetailDto` and `rowVersion` while preserving staged uploads and draft notes.
   *
   * @returns {Promise<void>}
   */
  protected async onReloadLatestVersion(): Promise<void> {
    await this.facade.refreshTaskDetail();
  }

  /**
   * Verifies server task/completion status after a `CompleteTask` `CommitUnknown` error.
   *
   * @returns {Promise<void>}
   */
  protected async onVerifyCommitUnknown(): Promise<void> {
    await this.facade.verifyAfterCompleteCommitUnknown();
  }
}
