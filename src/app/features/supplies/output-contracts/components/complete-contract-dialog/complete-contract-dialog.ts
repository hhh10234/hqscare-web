import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  OutputContractDetailResponse as OutputContractDetailDto,
  StagedContractUploadReceipt,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { CONTRACT_DOCUMENT_MAX_BYTES } from '../contract-create';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { formatFileSize } from '@app/features/supplies/output-contracts/utils/file-download.util';

/** One contract item as shown when the contract is ended. */
export interface CompletionLine {
  readonly contractItemId: string;
  readonly label: string;
  readonly unit: string;
  readonly required: number;
  /** Delivery tolerance in percent (GBR-147). */
  readonly tolerance: number;
  /** Shipped to the buyer minus what the buyer returned. */
  readonly shipped: number;
  readonly pending: number;
}

/**
 * Whether an item is still below the quantity the contract can be completed with (GBR-147).
 * @param line - Contract item with its net shipped quantity.
 * @returns {boolean} True when more has to be shipped.
 */
export function isShort(line: Pick<CompletionLine, 'required' | 'tolerance' | 'shipped'>): boolean {
  return line.shipped * 100 < line.required * (100 - line.tolerance);
}

@Component({
  selector: 'app-complete-contract-dialog',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    Message,
    Tag,
  ],
  templateUrl: './complete-contract-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompleteContractDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private saveAttempt = 0;
  readonly contractId = input.required<string>();
  readonly rowVersion = input.required<string>();
  /** Day the contract was signed; the handover cannot be earlier. */
  readonly signingDate = input<string | null>(null);
  readonly lines = input.required<readonly CompletionLine[]>();
  readonly visible = model(false);
  readonly completed = output<OutputContractDetailDto>();
  /** MSG-93: the contract cannot be completed, so the user switches to closing it short. */
  readonly closeShortRequested = output<void>();

  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly uploads = signal<StagedContractUploadReceipt[]>([]);
  protected readonly primaryId = signal<string | null>(null);
  protected readonly uploading = signal(false);
  protected readonly saving = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly size = formatFileSize;
  protected readonly minHandoverDate = computed(() => parseLocalDate(this.signingDate()));
  protected readonly handoverDate = new FormControl<Date | null>(this.today, {
    validators: [Validators.required],
  });
  protected readonly short = isShort;
  protected readonly hasPending = computed(() => this.lines().some((line) => line.pending > 0));
  protected readonly hasShortItems = computed(() => this.lines().some(isShort));

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      this.saveAttempt++;
      untracked(() => this.reset());
    });
  }

  /**
   * Clears the form each time the dialog opens.
   * @returns {void}
   */
  private reset(): void {
    this.handoverDate.setValue(this.today);
    this.uploads.set([]);
    this.primaryId.set(null);
    this.uploadError.set(null);
    this.error.set(null);
  }

  /**
   * Stages the selected receipts one by one; the first one becomes primary by default.
   * @param event - Change event of the file input.
   * @returns {Promise<void>} Completion of all uploads.
   */
  protected async upload(event: Event): Promise<void> {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.files) return;
    const files = Array.from(input.files);
    input.value = '';
    this.uploadError.set(null);
    this.uploading.set(true);
    try {
      for (const file of files) {
        if (file.size === 0 || file.size > CONTRACT_DOCUMENT_MAX_BYTES) {
          this.uploadError.set('Each document must be between 1 byte and 10 MB.');
          continue;
        }
        try {
          const receipt = await this.service.uploadFinalReceipt(file, this.contractId());
          if (this.destroy.destroyed) return;
          this.uploads.update((list) => [...list, receipt]);
          if (!this.primaryId()) this.primaryId.set(receipt.id);
        } catch (error: unknown) {
          const failure = featureError(error);
          if (failure) this.uploadError.set(failure.key);
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.uploading.set(false);
    }
  }

  /**
   * Drops a staged receipt; the server expires unclaimed uploads.
   * @param id - Staging receipt ID.
   * @returns {void}
   */
  protected removeUpload(id: string): void {
    this.uploads.update((list) => list.filter((upload) => upload.id !== id));
    if (this.primaryId() === id) this.primaryId.set(this.uploads()[0]?.id ?? null);
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving() && !this.uploading()) this.visible.set(false);
  }

  /**
   * Validates and completes the contract with one final handover.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async submit(): Promise<void> {
    if (this.saving() || this.uploading()) return;
    this.handoverDate.markAsTouched();
    const uploads = this.uploads();
    if (!uploads.length) {
      this.uploadError.set('Attach at least one final delivery receipt.');
      return;
    }
    if (this.handoverDate.invalid || this.hasPending() || this.hasShortItems()) return;
    const contractId = this.contractId();
    const attempt = ++this.saveAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether the write still belongs to the current dialog. */
    const owns = (): boolean =>
      !this.destroy.destroyed &&
      this.saveAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.visible() &&
      this.contractId() === contractId;
    this.saving.set(true);
    this.error.set(null);
    try {
      const detail = await this.service.completeContract({
        id: this.contractId(),
        body: {
          rowVersion: this.rowVersion(),
          handoverDate: formatLocalDate(this.handoverDate.value),
          finalUploadIds: uploads.map((upload) => upload.id),
          primaryFinalUploadId: this.primaryId() ?? uploads[0]?.id ?? null,
          uploadRowVersions: Object.fromEntries(
            uploads.map((upload) => [upload.id, upload.rowVersion]),
          ),
        },
      });
      if (!owns()) return;
      this.completed.emit(detail);
      this.visible.set(false);
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure?.conflict) this.error.set(failure);
      else if (failure)
        void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
