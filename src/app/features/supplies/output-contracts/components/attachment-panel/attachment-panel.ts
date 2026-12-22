import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AttachmentMetadataResponse as AttachmentMetadataDto } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  collectPages,
  LOOKUP_PAGE_SIZE,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';
import {
  attachmentKindLabel,
  formatFileSize,
  isViewable,
  saveBlob,
  VIEW_BLOCKED_KEY,
  viewFile,
} from '@app/features/supplies/output-contracts/utils/file-download.util';

@Component({
  selector: 'app-attachment-panel',
  imports: [
    Tooltip,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    DatePipe,
    Button,
    Message,
    Tag,
  ],
  templateUrl: './attachment-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  protected readonly rows = signal<AttachmentMetadataDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly downloading = signal<string | null>(null);
  protected readonly viewing = signal<string | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly kindLabel = attachmentKindLabel;
  protected readonly size = formatFileSize;
  protected readonly viewable = isViewable;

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
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const rows = await collectPages((pageNumber) =>
        this.service.listAttachments({ id, pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
      );
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.set(rows);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        this.loadFailed.set(true);
        this.error.set(featureError(error));
      }
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Downloads one attachment and saves it under its original file name.
   * @param row - Attachment to download.
   * @returns {Promise<void>} Completion of the download.
   */
  protected download(row: AttachmentMetadataDto): Promise<void> {
    return this.open(row, this.downloading, async (load) => {
      const blob = await load();
      if (!this.destroy.destroyed) saveBlob(blob, row.fileName);
    });
  }

  /**
   * Shows one PDF or image attachment in a new tab.
   * @param row - Attachment to view.
   * @returns {Promise<void>} Completion of the request.
   */
  protected view(row: AttachmentMetadataDto): Promise<void> {
    return this.open(row, this.viewing, async (load) => {
      if (!(await viewFile(row.fileName, this.translate.instant('Loading…'), load)))
        this.error.set({ key: VIEW_BLOCKED_KEY, fields: {}, conflict: false });
    });
  }

  /**
   * Reads one attachment for a download or a view and reports a failure in the panel.
   * @param row - Attachment to read.
   * @param busy - Signal that marks the row of the running action.
   * @param use - Uses the file through the given loader.
   * @returns {Promise<void>} Completion of the action.
   */
  private async open(
    row: AttachmentMetadataDto,
    busy: WritableSignal<string | null>,
    use: (load: () => Promise<Blob>) => Promise<void>,
  ): Promise<void> {
    if (this.downloading() || this.viewing()) return;
    busy.set(row.id);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      await use(() =>
        this.service.downloadAttachment({
          id: this.context().contractId,
          attachmentId: row.id,
        }),
      );
    } catch (error: unknown) {
      if (this.destroy.destroyed) return;
      // Blob error bodies are not parsed; a 404 means the file or its stored content is gone.
      this.error.set(
        error instanceof HttpErrorResponse && error.status === 404
          ? { key: 'This file is no longer available.', fields: {}, conflict: false }
          : featureError(error),
      );
    } finally {
      if (!this.destroy.destroyed) busy.set(null);
    }
  }
}
