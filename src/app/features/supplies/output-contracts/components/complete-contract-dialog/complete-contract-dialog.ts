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
import { CONTRACT_DOCUMENT_MAX_BYTES } from '../contract-create';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { formatFileSize } from '@app/features/supplies/output-contracts/utils/file-download.util';

/** One contract item as shown in the completion form. */
export interface CompletionLine {
  readonly contractItemId: string;
  readonly label: string;
  readonly unit: string;
  readonly required: number;
  readonly accepted: number;
  readonly pending: number;
}

/**
 * Default quantity handed to the buyer: the accepted quantity, capped at the contract quantity
 * because surplus is kept by the cooperative unless the user enters it on purpose.
 * @param line - Contract item with required and accepted totals.
 * @returns {number} Prefilled buyer quantity.
 */
export function defaultBuyerQuantity(line: Pick<CompletionLine, 'accepted' | 'required'>): number {
  return Math.min(line.accepted, line.required);
}

/**
 * Tells whether an entered buyer quantity is above the contract quantity of its item.
 * @param value - Raw input value.
 * @param required - Contract quantity of the item.
 * @returns {boolean} True when the parsed value exceeds the contract quantity.
 */
export function aboveContractQuantity(value: string, required: number): boolean {
  const parsed = parseDecimal(value);
  return parsed !== null && parsed > required;
}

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
  selector: 'app-complete-contract-dialog',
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
  protected readonly quantities = new FormRecord<FormControl<string>>({});
  protected readonly handoverDate = new FormControl<Date | null>(this.today, {
    validators: [Validators.required],
  });
  protected readonly hasPending = computed(() => this.lines().some((line) => line.pending > 0));
  protected readonly hasShortItems = computed(() =>
    this.lines().some((line) => line.accepted < line.required),
  );

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      this.saveAttempt++;
      const lines = this.lines();
      untracked(() => this.reset(lines));
    });
  }

  /**
   * Builds a validated non-nullable quantity control prefilled with the default buyer quantity.
   * @param line - Contract item with required and accepted totals.
   * @returns {FormControl<string>} Configured quantity form control.
   */
  private buildQuantityControl(line: CompletionLine): FormControl<string> {
    const accepted = line.accepted;
    return new FormControl(String(defaultBuyerQuantity(line)), {
      nonNullable: true,
      validators: [
        Validators.required,
        decimalValidator({ scale: 4, allowZero: true }),
        atMost(accepted),
      ],
    });
  }

  /**
   * Prefills the form each time the dialog opens: buyer quantity defaults to the accepted quantity capped at the contract quantity.
   * @param lines - Contract items with accepted totals.
   * @returns {void}
   */
  private reset(lines: readonly CompletionLine[]): void {
    const validIds = new Set(lines.map((line) => line.contractItemId));
    for (const key of Object.keys(this.quantities.controls)) {
      if (!validIds.has(key)) this.quantities.removeControl(key);
    }
    for (const line of lines) {
      const existing = this.quantities.controls[line.contractItemId];
      if (existing) {
        existing.setValidators([
          Validators.required,
          decimalValidator({ scale: 4, allowZero: true }),
          atMost(line.accepted),
        ]);
        existing.reset(String(defaultBuyerQuantity(line)));
        existing.updateValueAndValidity({ emitEvent: false });
      } else {
        this.quantities.addControl(line.contractItemId, this.buildQuantityControl(line));
      }
    }
    this.handoverDate.setValue(this.today);
    this.uploads.set([]);
    this.primaryId.set(null);
    this.uploadError.set(null);
    this.error.set(null);
  }

  protected readonly aboveContract = aboveContractQuantity;

  /**
   * Returns the quantity control of a contract item, lazily registering it if present in `lines()`.
   * @param contractItemId - Contract item UUID.
   * @returns {FormControl<string>} Quantity control.
   */
  protected quantity(contractItemId: string): FormControl<string> {
    const existing = this.quantities.controls[contractItemId];
    if (existing) return existing;
    const line = this.lines().find((item) => item.contractItemId === contractItemId);
    if (!line) throw new Error('Unknown contract item.');
    const created = this.buildQuantityControl(line);
    this.quantities.addControl(contractItemId, created);
    return created;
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
    this.quantities.markAllAsTouched();
    this.handoverDate.markAsTouched();
    const uploads = this.uploads();
    if (!uploads.length) {
      this.uploadError.set('Attach at least one final delivery receipt.');
      return;
    }
    if (this.quantities.invalid || this.handoverDate.invalid) return;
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
          buyerDeliveries: this.lines().map((line) => ({
            contractItemId: line.contractItemId,
            quantity: parseDecimal(this.quantity(line.contractItemId).value),
          })),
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
