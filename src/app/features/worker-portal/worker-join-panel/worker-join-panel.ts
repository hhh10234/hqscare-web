import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import {
  WORKER_PORTAL_NAME_MAX_LENGTH,
  WORKER_PORTAL_PHONE_MAX_LENGTH,
} from '../constants/worker-portal.constants';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';

/**
 * Worker self-admission and explicit rejoin request form (`UC-056` Worker, `FE-WP-007`).
 */
@Component({
  selector: 'app-worker-join-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppFormLabelComponent, Button, FormsModule, InputText, Message, TranslatePipe],
  templateUrl: './worker-join-panel.html',
})
export class WorkerJoinPanel {
  protected readonly facade = inject(WorkerPortalFacadeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly receiptCopyMessage = linkedSignal({
    source: this.facade.admissionReceiptId,
    computation: (): string | null => null,
  });

  protected readonly nameValue = signal<string>('');
  protected readonly phoneValue = signal<string>('');
  protected readonly clientNameError = signal<string | null>(null);
  protected readonly clientPhoneError = signal<string | null>(null);

  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly receiptDisplayKey = 'Admission receipt: {{receipt}}';

  /** Resolved field error for worker name combining client validation and backend `validationErrors`. */
  protected readonly activeNameError = computed<string | null>(
    () => this.clientNameError() ?? this.facade.joinError()?.fieldErrors.name ?? null,
  );

  /** Resolved field error for phone number combining client validation and backend `validationErrors`. */
  protected readonly activePhoneError = computed<string | null>(
    () => this.clientPhoneError() ?? this.facade.joinError()?.fieldErrors.phoneNumber ?? null,
  );

  /** Submit button label adapted cleanly for initial join vs explicit rejoin request. */
  protected readonly submitLabelKey = computed<string>(() =>
    this.facade.requiresExplicitRejoin() ? 'Submit rejoin request' : 'Join the task',
  );

  /**
   * Copies the displayed admission receipt and reports the result while it is current.
   * @param receipt - Admission receipt ID issued for this join session.
   * @returns {Promise<void>} Resolves after the clipboard attempt.
   */
  protected async onCopyAdmissionReceipt(receipt: string): Promise<void> {
    this.receiptCopyMessage.set(null);
    let message = 'Admission receipt copied.';
    try {
      await navigator.clipboard.writeText(receipt);
    } catch {
      message = 'Could not copy the admission receipt.';
    }
    if (!this.destroyRef.destroyed && receipt === this.facade.admissionReceiptId()) {
      this.receiptCopyMessage.set(message);
    }
  }

  /**
   * Validates trimmed worker name and phone number bounds before dispatching `JoinTask` or `CreateRejoinRequest`.
   *
   * @returns {Promise<void>}
   */
  protected async onSubmit(): Promise<void> {
    const trimmedName = this.nameValue().trim();
    const trimmedPhone = this.phoneValue().trim();

    let nameErr: string | null = null;
    if (trimmedName.length === 0) {
      nameErr = 'Worker name is required.';
    } else if (trimmedName.length > WORKER_PORTAL_NAME_MAX_LENGTH) {
      nameErr = 'Worker name must not exceed 100 characters.';
    }

    let phoneErr: string | null = null;
    if (trimmedPhone.length === 0) {
      phoneErr = 'Phone number is required.';
    } else if (trimmedPhone.length > WORKER_PORTAL_PHONE_MAX_LENGTH) {
      phoneErr = 'Phone number must not exceed 20 characters.';
    }

    this.clientNameError.set(nameErr);
    this.clientPhoneError.set(phoneErr);

    if (nameErr !== null || phoneErr !== null) {
      return;
    }

    await this.facade.submitJoin(trimmedName, trimmedPhone, this.facade.requiresExplicitRejoin());
  }

  /**
   * Updates worker name signal and clears stale client validation error.
   *
   * @param {string} value - Input value.
   * @returns {void}
   */
  protected onNameChange(value: string): void {
    this.nameValue.set(value);
    this.clientNameError.set(null);
  }

  /**
   * Updates phone number signal and clears stale client validation error.
   *
   * @param {string} value - Input value.
   * @returns {void}
   */
  protected onPhoneChange(value: string): void {
    this.phoneValue.set(value);
    this.clientPhoneError.set(null);
  }

  /**
   * Confirms idempotent retry when previous join/rejoin returned `CommitUnknown`.
   *
   * @returns {Promise<void>}
   */
  protected async onRetryCommitUnknown(): Promise<void> {
    await this.facade.retryJoinAfterCommitUnknown();
  }
}
