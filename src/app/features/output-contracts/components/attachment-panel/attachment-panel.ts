import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslatePipe } from '@ngx-translate/core';
import { AttachmentMetadataDto } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { Button } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { ContractContext } from '@app/features/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/output-contracts/services/output-contracts.service';
import {
  collectPages,
  LOOKUP_PAGE_SIZE,
} from '@app/features/output-contracts/utils/contract-format.util';
import {
  attachmentKindLabel,
  formatFileSize,
  saveBlob,
} from '@app/features/output-contracts/utils/file-download.util';

@Component({
  selector: 'app-attachment-panel',
  imports: [TranslatePipe, DatePipe, Button, Message, Tag, Tooltip],
  templateUrl: './attachment-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  protected readonly rows = signal<AttachmentMetadataDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly downloading = signal<string | null>(null);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly kindLabel = attachmentKindLabel;
  protected readonly size = formatFileSize;

  constructor() {
    effect(() => {
      this.context();
      untracked(() => void this.load());
    });
  }

  /**
   * Loads every attachment of the contract, oldest first.
   * @returns {Promise<void>} Completion of the list requests.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const id = this.context().contractId;
    this.loading.set(true);
    this.error.set(null);
    try {
      const rows = await collectPages((pageNumber) =>
        this.service.listAttachments({ id, pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
      );
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.set(rows);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Downloads one attachment and saves it under its original file name.
   * @param row - Attachment to download.
   * @returns {Promise<void>} Completion of the download.
   */
  protected async download(row: AttachmentMetadataDto): Promise<void> {
    if (this.downloading()) return;
    this.downloading.set(row.id);
    this.error.set(null);
    try {
      const blob = await this.service.downloadAttachment({
        id: this.context().contractId,
        attachmentId: row.id,
      });
      if (!this.destroy.destroyed) saveBlob(blob, row.fileName);
    } catch (error: unknown) {
      if (this.destroy.destroyed) return;
      // Blob error bodies are not parsed; a 404 means the file or its stored content is gone.
      this.error.set(
        error instanceof HttpErrorResponse && error.status === 404
          ? { key: 'This file is no longer available.', fields: {}, conflict: false }
          : featureError(error),
      );
    } finally {
      if (!this.destroy.destroyed) this.downloading.set(null);
    }
  }
}
