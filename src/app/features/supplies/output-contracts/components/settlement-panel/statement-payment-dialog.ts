import { DecimalPipe } from '@angular/common';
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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  SettlementPaymentMethod,
  SettlementStatementResponse as SettlementStatementDto,
  StagedContractUploadReceipt,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { RadioButton } from 'primeng/radiobutton';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { notBlank } from '@app/features/supplies/output-contracts/utils/contract-format.util';
import { CONTRACT_DOCUMENT_MAX_BYTES } from '../contract-create';

/** Records that the cooperative paid a confirmed statement (UC-099). */
@Component({
  selector: 'app-statement-payment-dialog',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    ModalFocus,
    RadioButton,
  ],
  templateUrl: './statement-payment-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatementPaymentDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private saveAttempt = 0;
  readonly context = input.required<ContractContext>();
  /** Statement being paid; null keeps the dialog closed. */
  readonly statement = model<SettlementStatementDto | null>(null);
  /** Emits after the payment was recorded or refused because the statement changed. */
  readonly changed = output<void>();

  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly receipt = signal<StagedContractUploadReceipt | null>(null);
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  /** The payment cannot be earlier than the day the statement was issued. */
  protected readonly minDate = computed(() => {
    const issuedAt = this.statement()?.issuedAt;
    return issuedAt ? new Date(new Date(issuedAt).setHours(0, 0, 0, 0)) : null;
  });
  protected readonly methods: readonly {
    value: NonNullable<SettlementPaymentMethod>;
    label: string;
  }[] = [
    { value: 'BankTransfer', label: 'Bank transfer' },
    { value: 'Cash', label: 'Cash' },
  ];
  protected readonly form = new FormGroup({
    paymentDate: new FormControl<Date | null>(this.today, Validators.required),
    method: new FormControl<NonNullable<SettlementPaymentMethod>>('BankTransfer', {
      nonNullable: true,
      validators: Validators.required,
    }),
    reference: new FormControl('', {
      nonNullable: true,
      validators: [notBlank, Validators.maxLength(100)],
    }),
  });

  constructor() {
    effect(() => {
      if (!this.statement()) return;
      untracked(() => {
        this.saveAttempt++;
        this.form.reset({ paymentDate: this.today, method: 'BankTransfer', reference: '' });
        this.receipt.set(null);
        this.uploadError.set(null);
        this.error.set(null);
      });
    });
  }

  /**
   * Stages the payment receipt, replacing the one chosen before.
   * @param event - Change event of the file input.
   * @returns {Promise<void>} Completion of the upload.
   */
  protected async upload(event: Event): Promise<void> {
    const input = event.target;
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    if (!(input instanceof HTMLInputElement) || !file) return;
    input.value = '';
    this.uploadError.set(null);
    if (file.size === 0 || file.size > CONTRACT_DOCUMENT_MAX_BYTES) {
      this.uploadError.set('Each document must be between 1 byte and 10 MB.');
      return;
    }
    this.uploading.set(true);
    try {
      const receipt = await this.service.uploadPaymentReceipt(file, this.context().contractId);
      if (!this.destroy.destroyed) this.receipt.set(receipt);
    } catch (error: unknown) {
      const failure = featureError(error);
      if (!this.destroy.destroyed && failure) this.uploadError.set(failure.key);
    } finally {
      if (!this.destroy.destroyed) this.uploading.set(false);
    }
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving() && !this.uploading()) this.statement.set(null);
  }

  /**
   * Validates and records the payment.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async submit(): Promise<void> {
    const statement = this.statement();
    if (!statement || this.saving() || this.uploading()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const receipt = this.receipt();
    const contractId = this.context().contractId;
    const attempt = ++this.saveAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether the result still belongs to this contract and session. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.saveAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === contractId;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.recordPayment({
        id: contractId,
        statementId: statement.id,
        body: {
          rowVersion: statement.rowVersion,
          paymentDate: formatLocalDate(value.paymentDate),
          method: value.method,
          reference: value.reference.trim(),
          receiptUploadId: receipt?.id ?? null,
          receiptUploadRowVersion: receipt?.rowVersion ?? null,
        },
      });
      if (!ownsScope()) return;
      void this.modalToast.show({
        key: 'Payment recorded. The orchard has been notified.',
        severity: 'success',
        owns: ownsScope,
      });
      this.statement.set(null);
      this.changed.emit();
    } catch (error: unknown) {
      if (ownsScope()) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
