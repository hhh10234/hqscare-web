import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { StagedContractUploadReceipt } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Textarea } from 'primeng/textarea';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { REASON_VALIDATORS } from '@app/features/supplies/output-contracts/utils/contract-format.util';
import { CONTRACT_DOCUMENT_MAX_BYTES } from '../contract-create';

/** Document chosen for removal; the kind decides where the right file goes. */
export interface RemovableDocument {
  readonly attachmentId: string;
  readonly fileName: string;
  readonly kind: 'Commercial' | 'Amendment' | 'BuyerShipment';
}

/** Takes a wrongly uploaded document out of an open contract and may put the right file in its place (UC-088). */
@Component({
  selector: 'app-remove-document-dialog',
  imports: [TranslatePipe, ReactiveFormsModule, Button, Dialog, Message, ModalFocus, Textarea],
  templateUrl: './remove-document-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoveDocumentDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private attempt = 0;
  readonly contractId = input.required<string>();
  /** Document being removed; null keeps the dialog closed. */
  readonly document = model<RemovableDocument | null>(null);
  /** Emits after the removal, or when the server says the list on screen is out of date. */
  readonly changed = output<void>();

  protected readonly replacement = signal<StagedContractUploadReceipt | null>(null);
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly form = new FormGroup({
    reason: new FormControl('', { nonNullable: true, validators: REASON_VALIDATORS }),
  });

  constructor() {
    effect(() => {
      if (!this.document()) return;
      untracked(() => {
        this.attempt++;
        this.form.reset();
        this.replacement.set(null);
        this.uploadError.set(null);
        this.error.set(null);
      });
    });
  }

  /**
   * Stages the right file, replacing the one chosen before.
   * @param event - Change event of the file input.
   * @returns {Promise<void>} Completion of the upload.
   */
  protected async upload(event: Event): Promise<void> {
    const target = event.target;
    const document = this.document();
    const file = target instanceof HTMLInputElement ? target.files?.[0] : undefined;
    if (!(target instanceof HTMLInputElement) || !file || !document) return;
    target.value = '';
    this.uploadError.set(null);
    if (file.size === 0 || file.size > CONTRACT_DOCUMENT_MAX_BYTES) {
      this.uploadError.set('Each document must be between 1 byte and 10 MB.');
      return;
    }
    const attempt = this.attempt;
    this.uploading.set(true);
    try {
      const receipt = await this.stage(document.kind, file);
      if (!this.destroy.destroyed && attempt === this.attempt) this.replacement.set(receipt);
    } catch (error: unknown) {
      const failure = featureError(error);
      if (!this.destroy.destroyed && failure) this.uploadError.set(failure.key);
    } finally {
      if (!this.destroy.destroyed) this.uploading.set(false);
    }
  }

  /**
   * Uploads a file with the purpose of the document it replaces.
   * @param kind - Kind of the removed document.
   * @param file - Selected file.
   * @returns {Promise<StagedContractUploadReceipt>} Staging receipt with ID and row version.
   */
  private stage(kind: RemovableDocument['kind'], file: File): Promise<StagedContractUploadReceipt> {
    if (kind === 'Commercial') return this.service.uploadCommercialDocument(file);
    return kind === 'Amendment'
      ? this.service.uploadAmendmentAppendix(file, this.contractId())
      : this.service.uploadShipmentDocument(file, this.contractId());
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving() && !this.uploading()) this.document.set(null);
  }

  /**
   * Validates the reason and removes the document.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async submit(): Promise<void> {
    const document = this.document();
    if (!document || this.saving() || this.uploading()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const replacement = this.replacement();
    const contractId = this.contractId();
    const attempt = this.attempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether the result still belongs to this contract and session. */
    const owns = (): boolean =>
      !this.destroy.destroyed &&
      this.attempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.contractId() === contractId;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.removeDocument({
        id: contractId,
        attachmentId: document.attachmentId,
        body: {
          reason: this.form.getRawValue().reason.trim(),
          replacementUploadId: replacement?.id ?? null,
          replacementUploadRowVersion: replacement?.rowVersion ?? null,
        },
      });
      if (!owns()) return;
      void this.modalToast.show({
        key: replacement ? 'Document replaced.' : 'Document taken out.',
        severity: 'success',
        owns,
      });
      this.document.set(null);
      this.changed.emit();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      this.error.set(failure);
      if (failure?.status === 409) this.changed.emit();
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
