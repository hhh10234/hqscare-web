import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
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
import {
  AbstractControl,
  FormControl,
  FormRecord,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  OutputContractDetailResponse as OutputContractDetailDto,
  StagedContractUploadReceipt,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Textarea } from 'primeng/textarea';
import { CONTRACT_DOCUMENT_MAX_BYTES } from '@app/features/supplies/output-contracts/components/contract-create';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { formatFileSize } from '@app/features/supplies/output-contracts/utils/file-download.util';
import {
  notBlank,
  REASON_MAX_LENGTH,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';
import {
  aboveContractQuantity,
  CompletionLine,
  defaultBuyerQuantity,
} from '../complete-contract-dialog/complete-contract-dialog';

/** How an open contract is ended: close short (UC-031 Alt 1.1) or cancel (Alt 1.2). */
export type CloseContractMode = 'closeShort' | 'cancel';

/** Maximum length of the closure reason (AMENDMENT-v0.5 §0). */
export const CLOSURE_REASON_MAX_LENGTH = REASON_MAX_LENGTH;

/**
 * Rejects a quantity above the accepted quantity of its item.
 * @param max - Accepted quantity.
 * @returns {ValidatorFn} Validator returning `exceedsAccepted`.
 */
function atMost(max: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = parseDecimal(control.value);
    return value !== null && value > max ? { exceedsAccepted: true } : null;
  };
}

@Component({
  selector: 'app-close-contract-dialog',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Textarea,
  ],
  templateUrl: './close-contract-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloseContractDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private saveAttempt = 0;
  readonly mode = input.required<CloseContractMode>();
  readonly contractId = input.required<string>();
  readonly rowVersion = input.required<string>();
  readonly lines = input.required<readonly CompletionLine[]>();
  readonly visible = model(false);
  readonly closed = output<OutputContractDetailDto>();

  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly maxReason = CLOSURE_REASON_MAX_LENGTH;
  protected readonly uploads = signal<StagedContractUploadReceipt[]>([]);
  protected readonly primaryId = signal<string | null>(null);
  protected readonly uploading = signal(false);
  protected readonly saving = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly size = formatFileSize;
  protected readonly closeShort = computed(() => this.mode() === 'closeShort');
  /** Whether a lot still awaits inspection; closing short is then rejected by the server. */
  protected readonly hasPending = computed(() => this.lines().some((line) => line.pending > 0));
  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [notBlank, Validators.maxLength(CLOSURE_REASON_MAX_LENGTH)],
  });
  protected readonly quantities = new FormRecord<FormControl<string>>({});
  protected readonly handoverDate = new FormControl<Date | null>(this.today, {
    validators: [Validators.required],
  });

  constructor() {
    // The dialog body renders while hidden, so a control must exist for every line even before opening.
    effect(() => {
      const lines = this.lines();
      const open = this.visible();
      if (open) this.saveAttempt++;
      untracked(() => (open ? this.reset(lines) : this.syncControls(lines)));
    });
  }

  protected readonly aboveContract = aboveContractQuantity;

  /**
   * Returns the buyer quantity control of a contract item.
   * @param contractItemId - Contract item UUID.
   * @returns {FormControl<string>} Quantity control.
   */
  protected quantity(contractItemId: string): FormControl<string> {
    const control = this.quantities.controls[contractItemId];
    if (!control) throw new Error('Unknown contract item.');
    return control;
  }

  /**
   * Stages selected final receipts for this contract; documents are optional when closing short.
   * @param event - File input change event.
   * @returns {Promise<void>} Completion of every upload.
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
   * Validates the form and ends the contract in the selected mode.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async submit(): Promise<void> {
    if (this.saving() || this.uploading()) return;
    this.reason.markAsTouched();
    this.quantities.markAllAsTouched();
    this.handoverDate.markAsTouched();
    if (this.reason.invalid) return;
    if (
      this.closeShort() &&
      (this.hasPending() || this.quantities.invalid || this.handoverDate.invalid)
    )
      return;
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
      const detail = this.closeShort() ? await this.sendCloseShort() : await this.sendCancel();
      if (!owns()) return;
      this.closed.emit(detail);
      this.visible.set(false);
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (
        failure?.conflict ||
        (failure &&
          extractProblemDetails(error)?.errorCode ===
            API_ERROR_CODES.OutputContract_ContractHasDeliveryLots)
      )
        this.error.set(failure);
      else if (failure)
        void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Sends the close-short request with buyer quantities and optional receipts.
   * @returns {Promise<OutputContractDetailDto>} The contract in Closed Short status.
   */
  private sendCloseShort(): Promise<OutputContractDetailDto> {
    const uploads = this.uploads();
    return this.service.closeShortContract({
      id: this.contractId(),
      body: {
        rowVersion: this.rowVersion(),
        reason: this.reason.value.trim(),
        handoverDate: formatLocalDate(this.handoverDate.value),
        buyerDeliveries: this.lines().map((line) => ({
          contractItemId: line.contractItemId,
          quantity: parseDecimal(this.quantity(line.contractItemId).value),
        })),
        finalUploadIds: uploads.map((upload) => upload.id),
        primaryFinalUploadId: uploads.length ? (this.primaryId() ?? uploads[0]?.id ?? null) : null,
        uploadRowVersions: Object.fromEntries(
          uploads.map((upload) => [upload.id, upload.rowVersion]),
        ),
      },
    });
  }

  /**
   * Sends the cancel request.
   * @returns {Promise<OutputContractDetailDto>} The contract in Cancelled status.
   */
  private sendCancel(): Promise<OutputContractDetailDto> {
    return this.service.cancelContract({
      id: this.contractId(),
      body: { rowVersion: this.rowVersion(), reason: this.reason.value.trim() },
    });
  }

  /**
   * Prefills the form each time the dialog opens: buyer quantity defaults to the accepted quantity capped at the contract quantity.
   * @param lines - Contract items with accepted totals.
   * @returns {void}
   */
  private reset(lines: readonly CompletionLine[]): void {
    for (const key of Object.keys(this.quantities.controls)) this.quantities.removeControl(key);
    for (const line of lines)
      this.quantities.addControl(line.contractItemId, this.quantityControl(line));
    this.reason.reset('');
    this.handoverDate.setValue(this.today);
    this.uploads.set([]);
    this.primaryId.set(null);
    this.uploadError.set(null);
    this.error.set(null);
  }

  /**
   * Keeps one quantity control per contract item while the dialog is closed, keeping existing values.
   * @param lines - Contract items with accepted totals.
   * @returns {void}
   */
  private syncControls(lines: readonly CompletionLine[]): void {
    const ids = new Set(lines.map((line) => line.contractItemId));
    for (const key of Object.keys(this.quantities.controls)) {
      if (!ids.has(key)) this.quantities.removeControl(key);
    }
    for (const line of lines) {
      if (!this.quantities.controls[line.contractItemId]) {
        this.quantities.addControl(line.contractItemId, this.quantityControl(line));
      }
    }
  }

  /**
   * Creates the buyer quantity control of one item, prefilled with its accepted quantity capped at the contract quantity.
   * @param line - Contract item with accepted total.
   * @returns {FormControl<string>} Quantity control.
   */
  private quantityControl(line: CompletionLine): FormControl<string> {
    return new FormControl(String(defaultBuyerQuantity(line)), {
      nonNullable: true,
      validators: [
        Validators.required,
        decimalValidator({ scale: 4, allowZero: true }),
        atMost(line.accepted),
      ],
    });
  }
}
